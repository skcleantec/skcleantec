import { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import { isMisoAutoMessageResult } from '../../lib/misoMessagePresets.js';
import {
  MISO_CLAIM_TTL_MS,
  decideMisoAutoMessageClaim,
  decideMisoAutoMessageRecord,
} from './misoAutoMessage.logic.js';

const CHAT_ID_MAX = 128;
const TITLE_MAX = 200;
const SUMMARY_MAX = 4000;
const ERROR_MAX = 2000;
const CHAT_LIST_MAX = 200;

export function parseMisoChatId(raw: unknown): string {
  if (typeof raw !== 'string') throw new Error('CHAT_REQUIRED');
  const chatId = raw.trim();
  if (!chatId || chatId.length > CHAT_ID_MAX || chatId.includes(',')) throw new Error('CHAT_REQUIRED');
  return chatId;
}

export function parseMisoChatIdList(raw: unknown): string[] {
  if (typeof raw !== 'string' || !raw.trim()) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const part of raw.split(',')) {
    const chatId = part.trim();
    if (!chatId || chatId.length > CHAT_ID_MAX || seen.has(chatId)) continue;
    seen.add(chatId);
    out.push(chatId);
    if (out.length >= CHAT_LIST_MAX) break;
  }
  return out;
}

function clip(raw: unknown, max: number): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().slice(0, max);
}

function isUniqueConflict(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

async function presetIdForBrand(
  tenantId: string,
  operatingCompanyId: string,
  raw: unknown,
): Promise<string | null> {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const preset = await prisma.telecrmMisoMessagePreset.findFirst({
    where: { id: raw.trim(), tenantId, operatingCompanyId },
    select: { id: true },
  });
  return preset?.id ?? null;
}

export async function listMisoSentChatIds(tenantId: string, operatingCompanyId: string, chatIds: string[]) {
  if (!chatIds.length) return { chatIds: [] as string[] };
  const rows = await prisma.telecrmMisoAutoMessageLog.findMany({
    where: {
      tenantId,
      operatingCompanyId,
      result: 'sent',
      chatId: { in: chatIds },
    },
    select: { chatId: true },
  });
  const sent = new Set(rows.map((row) => row.chatId));
  return { chatIds: chatIds.filter((id) => sent.has(id)) };
}

export async function recordMisoAutoMessage(input: {
  tenantId: string;
  userId: string;
  operatingCompanyId: string;
  chatId: unknown;
  title: unknown;
  serviceSummary: unknown;
  presetId: unknown;
  result: unknown;
  error: unknown;
}) {
  const chatId = parseMisoChatId(input.chatId);
  if (!isMisoAutoMessageResult(input.result)) throw new Error('INVALID_RESULT');
  const result = input.result;
  const presetId = await presetIdForBrand(input.tenantId, input.operatingCompanyId, input.presetId);
  const already = await prisma.telecrmMisoAutoMessageLog.findFirst({
    where: { tenantId: input.tenantId, operatingCompanyId: input.operatingCompanyId, chatId, result: 'sent' },
    select: { id: true },
  });
  const decision = decideMisoAutoMessageRecord({ result, alreadySent: !!already });
  if (!decision.ok) throw new Error(decision.code);
  try {
    const row = await prisma.telecrmMisoAutoMessageLog.create({
      data: {
        tenantId: input.tenantId,
        operatingCompanyId: input.operatingCompanyId,
        chatId,
        title: clip(input.title, TITLE_MAX),
        serviceSummary: clip(input.serviceSummary, SUMMARY_MAX),
        presetId,
        result,
        error: clip(input.error, ERROR_MAX) || null,
        userId: input.userId,
      },
    });
    return {
      id: row.id,
      operatingCompanyId: row.operatingCompanyId,
      chatId: row.chatId,
      title: row.title,
      serviceSummary: row.serviceSummary,
      presetId: row.presetId,
      result,
      error: row.error,
      createdAt: row.createdAt.toISOString(),
    };
  } catch (error) {
    if (result === 'sent' && isUniqueConflict(error)) throw new Error('ALREADY_SENT');
    throw error;
  }
}

export async function claimMisoAutoMessage(input: {
  tenantId: string;
  userId: string;
  operatingCompanyId: string;
  chatId: unknown;
  now?: Date;
}) {
  const chatId = parseMisoChatId(input.chatId);
  const now = input.now ?? new Date();
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const claimedAt = await prisma.$transaction(async (tx) => {
        const sent = await tx.telecrmMisoAutoMessageLog.findFirst({
          where: {
            tenantId: input.tenantId,
            operatingCompanyId: input.operatingCompanyId,
            chatId,
            result: 'sent',
          },
          select: { id: true },
        });
        const claim = await tx.telecrmMisoAutoMessageClaim.findFirst({
          where: { tenantId: input.tenantId, operatingCompanyId: input.operatingCompanyId, chatId },
        });
        const decision = decideMisoAutoMessageClaim({
          alreadySent: !!sent,
          claim: claim ? { userId: claim.userId, claimedAt: claim.claimedAt } : null,
          actorUserId: input.userId,
          now,
        });
        if (!decision.ok) throw new Error(decision.code);
        if (!claim) {
          const created = await tx.telecrmMisoAutoMessageClaim.create({
            data: {
              tenantId: input.tenantId,
              operatingCompanyId: input.operatingCompanyId,
              chatId,
              userId: input.userId,
              claimedAt: now,
            },
          });
          return created.claimedAt;
        }
        const cutoff = new Date(now.getTime() - MISO_CLAIM_TTL_MS);
        const updated = await tx.telecrmMisoAutoMessageClaim.updateMany({
          where: {
            id: claim.id,
            tenantId: input.tenantId,
            operatingCompanyId: input.operatingCompanyId,
            OR: [{ userId: input.userId }, { claimedAt: { lte: cutoff } }],
          },
          data: { userId: input.userId, claimedAt: now },
        });
        if (updated.count !== 1) throw new Error('CLAIMED');
        return now;
      });
      return {
        ok: true as const,
        operatingCompanyId: input.operatingCompanyId,
        chatId,
        claimedAt: claimedAt.toISOString(),
      };
    } catch (error) {
      if (isUniqueConflict(error) && attempt === 0) continue;
      throw error;
    }
  }
  throw new Error('CLAIMED');
}

/**
 * 텔레CRM 고객 갖고오기 — 브랜드 상담사가 같이 보는 접촉 대상 목록.
 * 예약된 고객은 보낸 견적에 남은 숨고 채팅 번호로 접수·부재보류가 이어진 경우만 뺀다.
 */
import type { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import { mobileQuoteChatKey } from './telecrmMobileQuote.logic.js';

export type CustomerFetchConfig = {
  include: string[];
  exclude: string[];
  photo: boolean;
  unread: boolean;
  limit: number;
  skipBooked: boolean;
  skipDoneAgain: boolean;
};

export type CustomerFetchItemDto = {
  id: string;
  chatId: string;
  customerName: string | null;
  preview: string | null;
  region: string | null;
  timeText: string | null;
  matched: string[];
  status: 'todo' | 'done';
  seq: number;
  isNew: boolean;
  doneAt: string | null;
  doneByName: string | null;
};

export type CustomerFetchState = {
  config: CustomerFetchConfig;
  items: CustomerFetchItemDto[];
  lastScanAt: string | null;
  lastScanCount: number | null;
  added?: number;
};

export type CustomerFetchScanRow = {
  chatId: string;
  customerName: string | null;
  preview: string | null;
  region: string | null;
  timeText: string | null;
  matched: string[];
};

/** 목록에 반영하기 전의 한 줄. 테스트가 이 모양만 본다. */
export type CustomerFetchPlanItem = {
  chatId: string;
  customerName: string | null;
  preview: string | null;
  region: string | null;
  timeText: string | null;
  matched: string[];
  status: 'todo' | 'done';
  seq: number;
  isNew: boolean;
  doneAt: string | null;
  doneById: string | null;
  doneByName: string | null;
};

export const DEFAULT_CUSTOMER_FETCH_CONFIG: CustomerFetchConfig = {
  include: [],
  exclude: [],
  photo: false,
  unread: false,
  limit: 200,
  skipBooked: true,
  skipDoneAgain: true,
};

/** 부재·보류를 「예약됨」으로 보는 접수 상태와 같다. 취소·대기·보류는 빠진다. */
const BOOKED_INQUIRY_STATUSES = [
  'DEPOSIT_PENDING',
  'DEPOSIT_COMPLETED',
  'ORDER_FORM_PENDING',
  'RECEIVED',
  'ASSIGNED',
  'IN_PROGRESS',
  'COMPLETED',
  'CS_PROCESSING',
] as const;

const ITEM_CAP = 1000;

function clip(raw: unknown, max: number): string {
  return String(raw ?? '').trim().slice(0, max);
}

function wordList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const text = clip(item, 40);
    if (!text || seen.has(text)) continue;
    seen.add(text);
    out.push(text);
    if (out.length >= 60) break;
  }
  return out;
}

export function normalizeCustomerFetchConfig(raw: unknown): CustomerFetchConfig {
  const body = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const limit = Number(body.limit);
  return {
    include: wordList(body.include),
    exclude: wordList(body.exclude),
    photo: body.photo === true,
    unread: body.unread === true,
    limit: limit === 100 || limit === 500 ? limit : 200,
    skipBooked: body.skipBooked !== false,
    skipDoneAgain: body.skipDoneAgain !== false,
  };
}

function asMatched(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((item) => clip(item, 40)).filter(Boolean).slice(0, 20);
}

function previewSame(left: string | null, right: string | null): boolean {
  return (left ?? '') === (right ?? '');
}

/**
 * 스캔 한 번을 목록에 반영한다. DB를 치지 않는다.
 * 새 줄·되살린 줄은 맨 아래(seq 가 가장 큼). todo 는 미리보기만 바꾼다.
 */
export function planCustomerFetchScan(input: {
  items: CustomerFetchPlanItem[];
  rows: CustomerFetchScanRow[];
  skipDoneAgain: boolean;
  skipBooked: boolean;
  bookedChatIds: ReadonlySet<string>;
}): { items: CustomerFetchPlanItem[]; added: number } {
  const next = input.items.map((item) => ({ ...item, isNew: false, matched: [...item.matched] }));
  const byChat = new Map(next.map((item) => [item.chatId, item]));
  let maxSeq = next.reduce((max, item) => Math.max(max, item.seq), 0);
  let added = 0;
  const seen = new Set<string>();
  for (const row of input.rows) {
    if (!row.chatId || seen.has(row.chatId)) continue;
    seen.add(row.chatId);
    const booked = input.skipBooked && input.bookedChatIds.has(row.chatId);
    const current = byChat.get(row.chatId);
    if (!current) {
      if (booked) continue;
      maxSeq += 1;
      const created: CustomerFetchPlanItem = {
        chatId: row.chatId,
        customerName: row.customerName,
        preview: row.preview,
        region: row.region,
        timeText: row.timeText,
        matched: [...row.matched],
        status: 'todo',
        seq: maxSeq,
        isNew: true,
        doneAt: null,
        doneById: null,
        doneByName: null,
      };
      next.push(created);
      byChat.set(row.chatId, created);
      added += 1;
      continue;
    }
    if (current.status === 'todo') {
      current.preview = row.preview;
      current.timeText = row.timeText;
      current.matched = [...row.matched];
      continue;
    }
    if (input.skipDoneAgain && previewSame(current.preview, row.preview)) continue;
    if (booked) continue;
    maxSeq += 1;
    current.status = 'todo';
    current.isNew = true;
    current.doneAt = null;
    current.doneById = null;
    current.doneByName = null;
    current.preview = row.preview;
    current.timeText = row.timeText;
    current.matched = [...row.matched];
    current.customerName = row.customerName;
    current.region = row.region;
    current.seq = maxSeq;
    added += 1;
  }
  return { items: next, added };
}

function brandWhere(tenantId: string, operatingCompanyId: string | null): { tenantId: string; operatingCompanyId: string | null } {
  return { tenantId, operatingCompanyId };
}

function toDto(row: {
  id: string;
  chatId: string;
  customerName: string | null;
  preview: string | null;
  region: string | null;
  timeText: string | null;
  matched: Prisma.JsonValue;
  status: string;
  seq: number;
  isNew: boolean;
  doneAt: Date | null;
  doneByName: string | null;
}): CustomerFetchItemDto {
  return {
    id: row.id,
    chatId: row.chatId,
    customerName: row.customerName,
    preview: row.preview,
    region: row.region,
    timeText: row.timeText,
    matched: asMatched(row.matched),
    status: row.status === 'done' ? 'done' : 'todo',
    seq: row.seq,
    isNew: row.isNew,
    doneAt: row.doneAt ? row.doneAt.toISOString() : null,
    doneByName: row.doneByName,
  };
}

async function readState(tenantId: string, operatingCompanyId: string | null, added?: number): Promise<CustomerFetchState> {
  const where = brandWhere(tenantId, operatingCompanyId);
  const [configRow, items] = await Promise.all([
    prisma.telecrmCustomerFetchConfig.findFirst({ where }),
    prisma.telecrmCustomerFetchItem.findMany({
      where,
      orderBy: [{ seq: 'asc' }, { createdAt: 'asc' }],
      take: ITEM_CAP,
    }),
  ]);
  const config = configRow ? normalizeCustomerFetchConfig(configRow.config) : DEFAULT_CUSTOMER_FETCH_CONFIG;
  return {
    config,
    items: items.map(toDto),
    lastScanAt: configRow?.lastScanAt ? configRow.lastScanAt.toISOString() : null,
    lastScanCount: configRow?.lastScanCount ?? null,
    ...(added != null ? { added } : {}),
  };
}

export async function assertCustomerFetchBrand(tenantId: string, raw: unknown): Promise<string | null> {
  if (raw == null || raw === '') return null;
  const id = clip(raw, 80);
  if (!id) return null;
  const brand = await prisma.operatingCompany.findFirst({ where: { id, tenantId }, select: { id: true } });
  if (!brand) {
    const error = new Error('작업 브랜드를 찾지 못했어요.');
    (error as Error & { status?: number }).status = 400;
    throw error;
  }
  return brand.id;
}

export async function getCustomerFetchState(tenantId: string, operatingCompanyId: string | null): Promise<CustomerFetchState> {
  return readState(tenantId, operatingCompanyId);
}

export async function saveCustomerFetchConfig(
  tenantId: string,
  operatingCompanyId: string | null,
  raw: unknown,
): Promise<CustomerFetchState> {
  const config = normalizeCustomerFetchConfig(raw);
  const where = brandWhere(tenantId, operatingCompanyId);
  const existing = await prisma.telecrmCustomerFetchConfig.findFirst({ where, select: { id: true } });
  if (existing) {
    await prisma.telecrmCustomerFetchConfig.update({
      where: { id: existing.id },
      data: { config: config as unknown as Prisma.InputJsonValue },
    });
  } else {
    await prisma.telecrmCustomerFetchConfig.create({
      data: {
        tenantId,
        operatingCompanyId,
        config: config as unknown as Prisma.InputJsonValue,
      },
    });
  }
  return readState(tenantId, operatingCompanyId);
}

/**
 * 숨고 채팅 번호가 보낸 견적의 채팅 열쇠로 접수에 이어져 있고, 그 접수가 예약된 상태면 그 채팅 번호.
 * 이어진 기록이 없으면 빈 집합 — 이름으로는 찾지 않는다.
 */
export async function bookedCustomerFetchChatIds(
  tenantId: string,
  operatingCompanyId: string | null,
  chatIds: string[],
): Promise<Set<string>> {
  const keyToChats = new Map<string, string[]>();
  for (const chatId of chatIds) {
    const key = mobileQuoteChatKey('soomgo', chatId);
    if (!key) continue;
    const list = keyToChats.get(key) ?? [];
    list.push(chatId);
    keyToChats.set(key, list);
  }
  if (keyToChats.size === 0) return new Set();
  const quotes = await prisma.telecrmConsultationQuote.findMany({
    where: {
      tenantId,
      ...(operatingCompanyId ? { operatingCompanyId } : {}),
      phone: { in: [...keyToChats.keys()] },
      OR: [{ inquiryId: { not: null } }, { followupId: { not: null } }],
    },
    select: { phone: true, inquiryId: true, followupId: true },
  });
  if (quotes.length === 0) return new Set();
  const followupIds = [...new Set(quotes.map((row) => row.followupId).filter((id): id is string => Boolean(id)))];
  const followups = followupIds.length
    ? await prisma.orderFollowup.findMany({
        where: { tenantId, id: { in: followupIds } },
        select: { id: true, inquiryId: true },
      })
    : [];
  const followupInquiry = new Map(followups.map((row) => [row.id, row.inquiryId]));
  const inquiryIds = new Set<string>();
  for (const quote of quotes) {
    if (quote.inquiryId) inquiryIds.add(quote.inquiryId);
    const via = quote.followupId ? followupInquiry.get(quote.followupId) : null;
    if (via) inquiryIds.add(via);
  }
  if (inquiryIds.size === 0) return new Set();
  const bookedInquiries = await prisma.inquiry.findMany({
    where: { tenantId, id: { in: [...inquiryIds] }, status: { in: [...BOOKED_INQUIRY_STATUSES] } },
    select: { id: true },
  });
  const bookedIds = new Set(bookedInquiries.map((row) => row.id));
  const out = new Set<string>();
  for (const quote of quotes) {
    const inquiryId = quote.inquiryId || (quote.followupId ? followupInquiry.get(quote.followupId) : null);
    if (!inquiryId || !bookedIds.has(inquiryId)) continue;
    for (const chatId of keyToChats.get(quote.phone) ?? []) out.add(chatId);
  }
  return out;
}

export function parseCustomerFetchRows(raw: unknown): CustomerFetchScanRow[] | string {
  if (!Array.isArray(raw)) return '가져온 고객 목록이 비어 있어요.';
  if (raw.length > 1500) return '한 번에 너무 많이 가져왔어요. 나눠서 다시 해 주세요.';
  const rows: CustomerFetchScanRow[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') return '고객 한 줄의 모양이 이상해요.';
    const rec = item as Record<string, unknown>;
    const chatId = clip(rec.chatId, 64);
    if (!chatId) return '고객을 구분할 번호가 없는 줄이 있어요.';
    rows.push({
      chatId,
      customerName: clip(rec.customerName, 120) || null,
      preview: typeof rec.preview === 'string' ? rec.preview.slice(0, 4000) : null,
      region: clip(rec.region, 120) || null,
      timeText: clip(rec.timeText, 40) || null,
      matched: asMatched(rec.matched),
    });
  }
  return rows;
}

export async function applyCustomerFetchScan(
  tenantId: string,
  operatingCompanyId: string | null,
  scanned: number,
  rows: CustomerFetchScanRow[],
): Promise<CustomerFetchState> {
  const where = brandWhere(tenantId, operatingCompanyId);
  const configRow = await prisma.telecrmCustomerFetchConfig.findFirst({ where });
  const config = configRow ? normalizeCustomerFetchConfig(configRow.config) : DEFAULT_CUSTOMER_FETCH_CONFIG;
  let booked = new Set<string>();
  if (config.skipBooked) {
    try {
      booked = await bookedCustomerFetchChatIds(tenantId, operatingCompanyId, rows.map((row) => row.chatId));
    } catch (error) {
      console.warn(
        '[customer-fetch] 예약된 고객 걸러내기를 건너뜀',
        error instanceof Error ? error.message : error,
      );
      booked = new Set();
    }
  }
  const existing = await prisma.telecrmCustomerFetchItem.findMany({ where, orderBy: { seq: 'asc' } });
  const planned = planCustomerFetchScan({
    items: existing.map((row) => ({
      chatId: row.chatId,
      customerName: row.customerName,
      preview: row.preview,
      region: row.region,
      timeText: row.timeText,
      matched: asMatched(row.matched),
      status: row.status === 'done' ? 'done' : 'todo',
      seq: row.seq,
      isNew: row.isNew,
      doneAt: row.doneAt ? row.doneAt.toISOString() : null,
      doneById: row.doneById,
      doneByName: row.doneByName,
    })),
    rows,
    skipDoneAgain: config.skipDoneAgain,
    skipBooked: config.skipBooked,
    bookedChatIds: booked,
  });
  const byChat = new Map(existing.map((row) => [row.chatId, row]));
  await prisma.$transaction(async (tx) => {
    if (existing.length > 0) {
      await tx.telecrmCustomerFetchItem.updateMany({ where, data: { isNew: false } });
    }
    for (const item of planned.items) {
      const prev = byChat.get(item.chatId);
      const data = {
        customerName: item.customerName,
        preview: item.preview,
        region: item.region,
        timeText: item.timeText,
        matched: item.matched as unknown as Prisma.InputJsonValue,
        status: item.status,
        seq: item.seq,
        isNew: item.isNew,
        doneAt: item.doneAt ? new Date(item.doneAt) : null,
        doneById: item.doneById,
        doneByName: item.doneByName,
      };
      if (prev) {
        await tx.telecrmCustomerFetchItem.update({ where: { id: prev.id }, data });
      } else {
        await tx.telecrmCustomerFetchItem.create({
          data: { tenantId, operatingCompanyId, chatId: item.chatId, ...data },
        });
      }
    }
    const scanData = { lastScanAt: new Date(), lastScanCount: scanned, config: config as unknown as Prisma.InputJsonValue };
    if (configRow) await tx.telecrmCustomerFetchConfig.update({ where: { id: configRow.id }, data: scanData });
    else await tx.telecrmCustomerFetchConfig.create({ data: { tenantId, operatingCompanyId, ...scanData } });
  });
  return readState(tenantId, operatingCompanyId, planned.added);
}

export async function setCustomerFetchItemStatus(
  tenantId: string,
  id: string,
  status: 'todo' | 'done',
  actor: { id: string; name: string | null },
): Promise<CustomerFetchState> {
  const row = await prisma.telecrmCustomerFetchItem.findFirst({ where: { id, tenantId }, select: { id: true, operatingCompanyId: true } });
  if (!row) {
    const error = new Error('목록에서 그 고객을 찾지 못했어요.');
    (error as Error & { status?: number }).status = 404;
    throw error;
  }
  await prisma.telecrmCustomerFetchItem.update({
    where: { id: row.id },
    data:
      status === 'done'
        ? { status: 'done', doneAt: new Date(), doneById: actor.id, doneByName: actor.name, isNew: false }
        : { status: 'todo', doneAt: null, doneById: null, doneByName: null },
  });
  return readState(tenantId, row.operatingCompanyId);
}

export async function deleteCustomerFetchItems(
  tenantId: string,
  operatingCompanyId: string | null,
  ids: string[],
): Promise<CustomerFetchState> {
  const unique = [...new Set(ids.map((id) => id.trim()).filter(Boolean))].slice(0, 1000);
  if (unique.length === 0) {
    const error = new Error('뺄 고객을 골라 주세요.');
    (error as Error & { status?: number }).status = 400;
    throw error;
  }
  await prisma.telecrmCustomerFetchItem.deleteMany({
    where: { ...brandWhere(tenantId, operatingCompanyId), id: { in: unique } },
  });
  return readState(tenantId, operatingCompanyId);
}

export async function clearCustomerFetch(
  tenantId: string,
  operatingCompanyId: string | null,
  scope: 'done' | 'all',
): Promise<CustomerFetchState> {
  await prisma.telecrmCustomerFetchItem.deleteMany({
    where: { ...brandWhere(tenantId, operatingCompanyId), ...(scope === 'done' ? { status: 'done' } : {}) },
  });
  return readState(tenantId, operatingCompanyId);
}

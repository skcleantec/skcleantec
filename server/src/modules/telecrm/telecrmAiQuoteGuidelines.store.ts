/** 텔레CRM AI 견적 — 규칙으로 못 바꾸는 말(지침) 저장·읽기. 견적 계산 때마다 DB를 치지 않게 잠깐 기억 */
import { prisma } from '../../lib/prisma.js';
import type { TelecrmAiQuoteGuidelineDto } from '../../lib/telecrmQuoteCrewLearning.js';

const CACHE_MS = 60 * 1000;

type CachedGuideline = {
  id: string;
  operatingCompanyId: string | null;
  text: string;
  summary: string;
  sortOrder: number;
};

const cache = new Map<string, { at: number; rows: CachedGuideline[] }>();

export function invalidateTelecrmAiQuoteGuidelines(tenantId: string): void {
  cache.delete(tenantId);
}

function summaryOf(text: string, summary?: string | null): string {
  const given = summary?.replace(/\s+/g, ' ').trim();
  if (given) return given.slice(0, 200);
  return text.replace(/\s+/g, ' ').trim().slice(0, 200) || '지침';
}

function serialize(row: {
  id: string;
  operatingCompanyId: string | null;
  text: string;
  summary: string;
  isActive: boolean;
  sortOrder: number;
  createdByName: string | null;
  createdAt: Date;
}): TelecrmAiQuoteGuidelineDto {
  return {
    id: row.id,
    operatingCompanyId: row.operatingCompanyId,
    text: row.text,
    summary: row.summary,
    isActive: row.isActive,
    sortOrder: row.sortOrder,
    createdByName: row.createdByName,
    createdAt: row.createdAt.toISOString(),
  };
}

/** 켜져 있는 지침. 브랜드를 주면 그 브랜드와 공통(null)만 */
export async function loadActiveTelecrmAiQuoteGuidelines(
  tenantId: string,
  operatingCompanyId?: string | null,
): Promise<CachedGuideline[]> {
  const hit = cache.get(tenantId);
  let rows = hit && Date.now() - hit.at < CACHE_MS ? hit.rows : null;
  if (!rows) {
    try {
      const found = await prisma.telecrmAiQuoteGuideline.findMany({
        where: { tenantId, isActive: true },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
        select: { id: true, operatingCompanyId: true, text: true, summary: true, sortOrder: true },
      });
      rows = found;
      cache.set(tenantId, { at: Date.now(), rows });
    } catch (e) {
      console.error('[telecrm-ai-quote] guidelines load failed', e instanceof Error ? e.message : e);
      return [];
    }
  }
  const brand = operatingCompanyId?.trim() || null;
  if (!brand) return rows;
  return rows.filter((row) => row.operatingCompanyId == null || row.operatingCompanyId === brand);
}

export async function listTelecrmAiQuoteGuidelines(
  tenantId: string,
  operatingCompanyId?: string | null,
): Promise<TelecrmAiQuoteGuidelineDto[]> {
  const brand = operatingCompanyId?.trim() || null;
  const rows = await prisma.telecrmAiQuoteGuideline.findMany({
    where: brand
      ? { tenantId, OR: [{ operatingCompanyId: null }, { operatingCompanyId: brand }] }
      : { tenantId },
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
  });
  return rows.map(serialize);
}

export async function createTelecrmAiQuoteGuideline(
  tenantId: string,
  input: {
    text: string;
    summary?: string | null;
    operatingCompanyId?: string | null;
    createdById: string | null;
    createdByName: string | null;
  },
): Promise<TelecrmAiQuoteGuidelineDto> {
  const text = input.text.trim().slice(0, 4000);
  const last = await prisma.telecrmAiQuoteGuideline.findFirst({
    where: { tenantId },
    orderBy: { sortOrder: 'desc' },
    select: { sortOrder: true },
  });
  const row = await prisma.telecrmAiQuoteGuideline.create({
    data: {
      tenantId,
      operatingCompanyId: input.operatingCompanyId?.trim() || null,
      text,
      summary: summaryOf(text, input.summary),
      sortOrder: (last?.sortOrder ?? 0) + 10,
      createdById: input.createdById,
      createdByName: input.createdByName?.slice(0, 120) ?? null,
    },
  });
  invalidateTelecrmAiQuoteGuidelines(tenantId);
  return serialize(row);
}

export async function updateTelecrmAiQuoteGuideline(
  tenantId: string,
  id: string,
  patch: { text?: string; isActive?: boolean; sortOrder?: number; summary?: string | null },
): Promise<TelecrmAiQuoteGuidelineDto | null> {
  const found = await prisma.telecrmAiQuoteGuideline.findFirst({ where: { id, tenantId }, select: { id: true } });
  if (!found) return null;
  const text = typeof patch.text === 'string' ? patch.text.trim().slice(0, 4000) : undefined;
  const row = await prisma.telecrmAiQuoteGuideline.update({
    where: { id },
    data: {
      ...(text ? { text, summary: summaryOf(text, patch.summary) } : {}),
      ...(typeof patch.isActive === 'boolean' ? { isActive: patch.isActive } : {}),
      ...(typeof patch.sortOrder === 'number' && Number.isFinite(patch.sortOrder) ? { sortOrder: Math.round(patch.sortOrder) } : {}),
    },
  });
  invalidateTelecrmAiQuoteGuidelines(tenantId);
  return serialize(row);
}

export async function deleteTelecrmAiQuoteGuideline(tenantId: string, id: string): Promise<boolean> {
  const res = await prisma.telecrmAiQuoteGuideline.deleteMany({ where: { id, tenantId } });
  invalidateTelecrmAiQuoteGuidelines(tenantId);
  return res.count > 0;
}

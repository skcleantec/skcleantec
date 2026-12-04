import type { PrismaClient } from '@prisma/client';

/** 발주서 대기 접수 미리 채우기에 더하는 유입경로·CRM 견적 총액. */
export type PendingInquiryCrmPrefill = {
  source: string | null;
  crmQuoteTotalWon: number | null;
};

/**
 * 견적 payload 총액은 `grandTotalWon`(원).
 * 없거나 숫자가 아니면 null. 소수점은 원 단위로 버린다.
 */
export function crmQuoteTotalWonFromPayload(payload: unknown): number | null {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
  const raw = (payload as { grandTotalWon?: unknown }).grandTotalWon;
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw < 0) return null;
    return Math.floor(raw);
  }
  if (typeof raw === 'string') {
    const n = Number(raw.replace(/,/g, '').trim());
    if (!Number.isFinite(n) || n < 0) return null;
    return Math.floor(n);
  }
  return null;
}

export function pendingInquiryCrmPrefill(input: {
  source: string | null | undefined;
  quotePayload: unknown | null;
}): PendingInquiryCrmPrefill {
  const source = typeof input.source === 'string' ? input.source : null;
  if (input.quotePayload == null) return { source, crmQuoteTotalWon: null };
  return { source, crmQuoteTotalWon: crmQuoteTotalWonFromPayload(input.quotePayload) };
}

export function attachPendingInquiryCrm<T extends object>(
  mapped: T,
  crm: PendingInquiryCrmPrefill,
): T & PendingInquiryCrmPrefill {
  return { ...mapped, source: crm.source, crmQuoteTotalWon: crm.crmQuoteTotalWon };
}

/** 그 접수에 연결된 견적 중 가장 최근(수정 시각, 같으면 만든 시각) 총액. 없으면 null. */
export async function loadPendingInquiryCrmPrefill(
  db: PrismaClient,
  tenantId: string,
  inquiryId: string,
  source: string | null | undefined,
): Promise<PendingInquiryCrmPrefill> {
  const row = await db.telecrmConsultationQuote.findFirst({
    where: { tenantId, inquiryId },
    orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }],
    select: { payload: true },
  });
  return pendingInquiryCrmPrefill({ source, quotePayload: row?.payload ?? null });
}

/** 미소 새 방 자동 메시지 — DB 없이 판정. 서버 쿼리도 이 규칙과 같게 둔다. */

export const MISO_CLAIM_TTL_MS = 5 * 60 * 1000;

export type MisoAutoMessageResult = 'sent' | 'failed' | 'skipped';

export type MisoClaimDecision =
  | { ok: true; action: 'create' | 'refresh' }
  | { ok: false; code: 'ALREADY_SENT' | 'CLAIMED' };

export function decideMisoAutoMessageClaim(input: {
  alreadySent: boolean;
  claim: { userId: string; claimedAt: Date } | null;
  actorUserId: string;
  now: Date;
  ttlMs?: number;
}): MisoClaimDecision {
  if (input.alreadySent) return { ok: false, code: 'ALREADY_SENT' };
  const ttl = input.ttlMs ?? MISO_CLAIM_TTL_MS;
  if (!input.claim) return { ok: true, action: 'create' };
  const age = input.now.getTime() - input.claim.claimedAt.getTime();
  const heldByOther = input.claim.userId !== input.actorUserId && age < ttl;
  if (heldByOther) return { ok: false, code: 'CLAIMED' };
  return { ok: true, action: 'refresh' };
}

export function decideMisoAutoMessageRecord(input: {
  result: MisoAutoMessageResult;
  alreadySent: boolean;
}): { ok: true } | { ok: false; code: 'ALREADY_SENT' } {
  if (input.result === 'sent' && input.alreadySent) return { ok: false, code: 'ALREADY_SENT' };
  return { ok: true };
}

export type MisoSentLogRef = {
  tenantId: string;
  operatingCompanyId: string;
  chatId: string;
  result: MisoAutoMessageResult;
};

/** 요청한 방 가운데, 그 업체·그 브랜드에서 sent 인 chatId 만. */
export function misoSentChatIds(
  rows: MisoSentLogRef[],
  query: { tenantId: string; operatingCompanyId: string; chatIds: string[] },
): string[] {
  const want = new Set(query.chatIds);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const row of rows) {
    if (row.result !== 'sent') continue;
    if (row.tenantId !== query.tenantId) continue;
    if (row.operatingCompanyId !== query.operatingCompanyId) continue;
    if (!want.has(row.chatId) || seen.has(row.chatId)) continue;
    seen.add(row.chatId);
    out.push(row.chatId);
  }
  return out;
}

export type MisoPresetScope = 'work' | 'shared' | 'personal';

export function misoPresetVisible(
  row: { tenantId: string; operatingCompanyId: string; ownerUserId: string | null },
  query: { tenantId: string; operatingCompanyId: string; userId: string; scope: MisoPresetScope },
): boolean {
  if (row.tenantId !== query.tenantId) return false;
  if (row.operatingCompanyId !== query.operatingCompanyId) return false;
  if (query.scope === 'shared') return row.ownerUserId == null;
  if (query.scope === 'personal') return row.ownerUserId === query.userId;
  return row.ownerUserId == null || row.ownerUserId === query.userId;
}

export function misoClaimExpired(claimedAt: Date, now: Date, ttlMs = MISO_CLAIM_TTL_MS): boolean {
  return now.getTime() - claimedAt.getTime() >= ttlMs;
}

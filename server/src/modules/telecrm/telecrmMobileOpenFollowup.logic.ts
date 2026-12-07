export const MOBILE_OPEN_FOLLOWUP_DEDUPE_MS = 5000;

export type TelecrmMobileOpenFollowupPayload = {
  type: 'telecrm:mobile-open';
  phone: string;
  followupId: string;
  inquiryId: string | null;
  operatingCompanyId: string | null;
  customerName: string;
};

export function mobileOpenFollowupPhone(raw: string | null | undefined): string {
  return (raw ?? '').replace(/\D/g, '');
}

export function mobileOpenFollowupDedupeKey(tenantId: string, userId: string, followupId: string): string {
  return `${tenantId}:${userId}:${followupId}`;
}

/** 같은 사용자·같은 부재 건을 5초 안에 다시 열지 않는다. true 이면 이번에 보낸다. */
export function claimMobileOpenFollowup(
  seen: Map<string, number>,
  key: { tenantId: string; userId: string; followupId: string },
  nowMs: number,
): boolean {
  const id = mobileOpenFollowupDedupeKey(key.tenantId, key.userId, key.followupId);
  const last = seen.get(id);
  if (last != null && nowMs - last < MOBILE_OPEN_FOLLOWUP_DEDUPE_MS) return false;
  seen.set(id, nowMs);
  return true;
}

export function buildMobileOpenFollowupPayload(input: {
  customerPhone: string | null | undefined;
  followupId: string;
  inquiryId: string | null | undefined;
  operatingCompanyId: string | null | undefined;
  customerName: string | null | undefined;
}): TelecrmMobileOpenFollowupPayload {
  const inquiryId = input.inquiryId?.trim() ? input.inquiryId.trim() : null;
  const operatingCompanyId = input.operatingCompanyId?.trim() ? input.operatingCompanyId.trim() : null;
  return {
    type: 'telecrm:mobile-open',
    phone: mobileOpenFollowupPhone(input.customerPhone),
    followupId: input.followupId,
    inquiryId,
    operatingCompanyId,
    customerName: input.customerName?.trim() ?? '',
  };
}

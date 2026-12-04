import type { Prisma } from '@prisma/client';

/** 부재보류 목록 쿼리 `platform`. 이 두 값만 받는다. */
export type OrderFollowupPlatform = 'soomgo' | 'miso';

/**
 * 유입경로 카탈로그 기본값과 저장된 값은 「숨고」「미소」다.
 * 업체가 「숨고(광고)」처럼 붙여 써도 걸리도록 글자 포함으로 맞춘다.
 */
export const ORDER_FOLLOWUP_PLATFORM_NEEDLE: Record<OrderFollowupPlatform, string> = {
  soomgo: '숨고',
  miso: '미소',
};

export function parseOrderFollowupPlatform(raw: unknown): OrderFollowupPlatform | null {
  if (raw === 'soomgo' || raw === 'miso') return raw;
  return null;
}

/** leadSource 또는 연결된 접수의 source 중 하나라도 플랫폼 글자가 있으면 포함한다. */
export function orderFollowupPlatformWhere(
  platform: OrderFollowupPlatform,
): Prisma.OrderFollowupWhereInput {
  const needle = ORDER_FOLLOWUP_PLATFORM_NEEDLE[platform];
  return {
    OR: [
      { leadSource: { contains: needle } },
      { inquiry: { is: { source: { contains: needle } } } },
    ],
  };
}

export function followupMatchesPlatform(input: {
  leadSource?: string | null;
  inquirySource?: string | null;
  platform: OrderFollowupPlatform | null;
}): boolean {
  if (!input.platform) return true;
  const needle = ORDER_FOLLOWUP_PLATFORM_NEEDLE[input.platform];
  const lead = input.leadSource ?? '';
  const inquirySource = input.inquirySource ?? '';
  return lead.includes(needle) || inquirySource.includes(needle);
}

/** 다른 목록 조건(AND·OR·골드DB 등)은 그대로 두고 플랫폼 조건만 더한다. 없는 값·다른 값은 무시. */
export function appendOrderFollowupPlatformFilter(
  where: Prisma.OrderFollowupWhereInput,
  raw: unknown,
): void {
  const platform = parseOrderFollowupPlatform(raw);
  if (!platform) return;
  const prev = where.AND == null ? [] : Array.isArray(where.AND) ? [...where.AND] : [where.AND];
  where.AND = [...prev, orderFollowupPlatformWhere(platform)];
}

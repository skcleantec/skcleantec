import type { Prisma } from '@prisma/client';

/** 목록 칸. LINKED_ANY 는 자동 연결(AUTO_LINKED)과 직접 연결(LINKED)을 함께 고른다. */
export const BANK_DEPOSIT_LIST_STATUSES = [
  'AUTO_LINKED',
  'NEEDS_REVIEW',
  'LINKED',
  'IGNORED',
  'CANCELLED',
  'LINKED_ANY',
] as const;

export function isBankDepositListStatus(value: string): boolean {
  return (BANK_DEPOSIT_LIST_STATUSES as readonly string[]).includes(value);
}

export type DepositListFilter = {
  tenantId: string;
  range: { gte: Date; lte: Date };
  status: string | null;
  kind: string | null;
  operatingCompanyId: string | null;
  q: string | null;
};

/** 위 칸 숫자(counts). 기간·브랜드만. 상태·종류·검색은 빼 둔다. */
export function depositListBaseWhere(input: DepositListFilter): Prisma.BankDepositWhereInput {
  return {
    tenantId: input.tenantId,
    depositedAt: { gte: input.range.gte, lte: input.range.lte },
    ...(input.operatingCompanyId ? { operatingCompanyId: input.operatingCompanyId } : {}),
  };
}

/** 목록 items 와 total 이 같이 쓰는 조건. */
export function depositListItemWhere(input: DepositListFilter): Prisma.BankDepositWhereInput {
  const q = input.q?.trim() ?? '';
  return {
    ...depositListBaseWhere(input),
    ...depositListStatusWhere(input.status),
    ...(input.kind ? { linkedKind: input.kind } : {}),
    ...(q ? depositListSearchWhere(input.tenantId, q) : {}),
  };
}

export function depositListStatusWhere(status: string | null): Prisma.BankDepositWhereInput {
  if (!status) return {};
  if (status === 'LINKED_ANY') return { status: { in: ['AUTO_LINKED', 'LINKED'] } };
  return { status };
}

/**
 * 검색어에서 금액만 뽑는다.
 * 「50,000원」처럼 구분자만 있으면 그 금액, 이름 안에 네 자리 이상 숫자가 있으면 그 숫자.
 */
export function depositSearchAmountWon(q: string): number | null {
  const compact = q.replace(/[\s,，원₩]/g, '');
  const fromCompact = positiveWon(compact);
  if (fromCompact != null && /^\d{1,10}$/.test(compact)) return fromCompact;
  const digits = q.replace(/\D/g, '');
  if (digits.length < 4 || digits.length > 10) return null;
  return positiveWon(digits);
}

function positiveWon(digits: string): number | null {
  if (!/^\d+$/.test(digits)) return null;
  const n = Number(digits);
  if (!Number.isSafeInteger(n) || n <= 0 || n > 2_000_000_000) return null;
  return n;
}

function depositListSearchWhere(tenantId: string, q: string): Prisma.BankDepositWhereInput {
  const name = { contains: q, mode: 'insensitive' as const };
  const or: Prisma.BankDepositWhereInput[] = [
    { depositorName: name },
    { linkedInquiry: { is: { tenantId, customerName: name } } },
    { linkedFollowup: { is: { tenantId, customerName: name } } },
  ];
  const amountWon = depositSearchAmountWon(q);
  if (amountWon != null) or.push({ amountWon });
  return { OR: or };
}

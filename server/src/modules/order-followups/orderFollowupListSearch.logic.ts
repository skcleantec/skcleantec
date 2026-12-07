import type { Prisma } from '@prisma/client';

const EMPTY_FOLLOWUP_ID = '00000000-0000-0000-0000-000000000000';

export type FollowupListSearch = {
  /** 공백을 뺀 검색어. 이름·닉네임은 이 글자가 포함되면 된다. */
  text: string;
  /** 숫자만 4자리 이상일 때만. 끝 4자리가 아니라 이 숫자 전체가 번호 안에 있어야 한다. */
  phoneDigits: string | null;
};

export function buildFollowupListSearch(raw: string): FollowupListSearch | null {
  const text = raw.replace(/\s+/g, '');
  if (!text) return null;
  const digits = text.replace(/\D/g, '');
  return {
    text,
    phoneDigits: digits.length >= 4 ? digits : null,
  };
}

/** q 가 있으면 예전 customerName·phone 조건은 같이 AND 로 걸지 않는다. */
export function followupListLegacyTextFilters(input: {
  q: string;
  customerName: string;
  phone: string;
}): { customerName: string; phoneDigits: string } {
  if (buildFollowupListSearch(input.q)) {
    return { customerName: '', phoneDigits: '' };
  }
  return {
    customerName: input.customerName.trim(),
    phoneDigits: input.phone.replace(/\D/g, ''),
  };
}

function compact(raw: string): string {
  return raw.replace(/\s+/g, '').toLowerCase();
}

export function followupRowMatchesListSearch(
  row: {
    customerName: string;
    nickname?: string | null;
    customerPhone: string;
    customerPhone2?: string | null;
  },
  q: string,
): boolean {
  const search = buildFollowupListSearch(q);
  if (!search) return true;
  const needle = compact(search.text);
  const name = compact(row.customerName);
  const nickname = compact(row.nickname ?? '');
  if (name.includes(needle) || nickname.includes(needle)) return true;
  if (!search.phoneDigits) return false;
  return [row.customerPhone, row.customerPhone2 ?? ''].some((phone) =>
    phone.replace(/\D/g, '').includes(search.phoneDigits!),
  );
}

export function appendFollowupListSearchFilter(
  where: Prisma.OrderFollowupWhereInput,
  matchedIds: readonly string[],
): void {
  const prev = where.AND == null ? [] : Array.isArray(where.AND) ? [...where.AND] : [where.AND];
  where.AND = [
    ...prev,
    { id: { in: matchedIds.length > 0 ? [...matchedIds] : [EMPTY_FOLLOWUP_ID] } },
  ];
}

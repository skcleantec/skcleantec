import { misoStatusLabel, type MisoCustomerKind } from './misoCustomerStatus.logic.js';

export const SOOMGO_CUSTOMER_LOOKUP_LIMIT = 50;
const SOOMGO_LEAD_NEEDLE = '숨고';

export type SoomgoLookupInput = {
  chatId: string;
  nickname: string;
  region?: string;
};

export type SoomgoCustomerMatch = {
  chatId: string;
  /** 찾은 접수·부재보류 줄 id — CRM 이 이름 검색 없이 그 줄을 바로 불러오게 */
  id: string;
  kind: MisoCustomerKind;
  status: string;
  statusLabel: string;
  customerPhone: boolean;
};

export type SoomgoCustomerStoredRow = {
  id: string;
  tenantId: string;
  operatingCompanyId: string;
  status: string;
  nickname: string | null;
  customerPhone: string | null;
  customerPhone2: string | null;
  address: string | null;
  addressDetail: string | null;
  leadSource: string | null;
  updatedAt: Date;
  /** 이 기록에 묶인 채팅방(sg:…) — 다른 방에 묶인 기록은 닉네임만 같다고 같은 고객으로 보지 않는다 */
  chatKey?: string | null;
};

/** 공백을 빼고 소문자로. 비교에만 쓴다. */
export function soomgoNicknameKey(raw: string | null | undefined): string {
  return (raw ?? '').replace(/\s+/g, '').toLowerCase();
}

/**
 * 방 번호만으로는 같은 고객이라 하지 않는다 — 그 방의 숨고 닉네임이 기록의 닉네임·고객명 가운데 하나와 같아야 한다.
 * (다른 고객을 접수란에 올린 채 저장해 방 번호가 엉뚱한 기록에 붙은 일이 있었다)
 */
export function soomgoRoomNameMatches(
  roomNickname: string | null | undefined,
  names: ReadonlyArray<string | null | undefined>,
): boolean {
  const key = soomgoNicknameKey(roomNickname);
  if (key.length < 2) return false;
  return names.some((name) => soomgoNicknameKey(name) === key);
}

/** 닉네임만으로 찾을 때 — 이미 다른 방에 묶인 기록은 뺀다(방 번호가 없거나 같은 방인 기록만) */
export function soomgoRowUsableForChat(row: { chatKey?: string | null }, chatKey: string): boolean {
  const own = (row.chatKey ?? '').trim();
  return !own || !own.startsWith('sg:') || !chatKey || own === chatKey;
}

export function parseSoomgoCustomerLookupRows(body: unknown): { rows: SoomgoLookupInput[] } | { error: string } {
  const raw = body && typeof body === 'object' ? (body as { rows?: unknown }).rows : undefined;
  if (!Array.isArray(raw)) return { error: 'rows 배열이 필요합니다.' };
  if (raw.length === 0) return { error: '조회할 채팅을 하나 이상 넣어 주세요.' };
  if (raw.length > SOOMGO_CUSTOMER_LOOKUP_LIMIT) {
    return { error: '채팅은 한 번에 50개까지 조회할 수 있습니다.' };
  }
  const rows: SoomgoLookupInput[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') return { error: '채팅 형식이 올바르지 않습니다.' };
    const rec = item as { chatId?: unknown; nickname?: unknown; region?: unknown };
    const chatId = typeof rec.chatId === 'string' ? rec.chatId.trim() : '';
    const nickname = typeof rec.nickname === 'string' ? rec.nickname.trim() : '';
    const region = typeof rec.region === 'string' ? rec.region.trim() : '';
    if (!chatId || chatId.length > 80) return { error: '채팅 번호 형식이 올바르지 않습니다.' };
    if (nickname.length > 80 || region.length > 120) return { error: '닉네임 또는 지역이 너무 깁니다.' };
    if (seen.has(chatId)) continue;
    seen.add(chatId);
    if (soomgoNicknameKey(nickname).length < 2) continue;
    rows.push({ chatId, nickname, ...(region ? { region } : {}) });
  }
  return { rows };
}

function hasPhone(row: SoomgoCustomerStoredRow): boolean {
  return Boolean(row.customerPhone?.trim() || row.customerPhone2?.trim());
}

function newer(a: SoomgoCustomerStoredRow, b: SoomgoCustomerStoredRow): boolean {
  const at = a.updatedAt.getTime();
  const bt = b.updatedAt.getTime();
  if (at !== bt) return at > bt;
  return a.id > b.id;
}

function newest(rows: SoomgoCustomerStoredRow[]): SoomgoCustomerStoredRow | undefined {
  return rows.reduce<SoomgoCustomerStoredRow | undefined>((best, row) => {
    if (!best || newer(row, best)) return row;
    return best;
  }, undefined);
}

/** 지역 문구가 주소(상세 포함)에 있으면 참. 공백은 빼고 비교한다. */
export function addressContainsRegion(
  address: string | null | undefined,
  addressDetail: string | null | undefined,
  region: string | undefined,
): boolean {
  const needle = soomgoNicknameKey(region);
  if (!needle) return false;
  const hay = soomgoNicknameKey(`${address ?? ''}${addressDetail ?? ''}`);
  if (hay.includes(needle)) return true;
  const tokens = (region ?? '')
    .split(/\s+/)
    .map((part) => part.trim())
    .filter((part) => part.length >= 2);
  if (tokens.length < 2) return false;
  const raw = `${address ?? ''} ${addressDetail ?? ''}`.toLowerCase();
  return tokens.every((part) => raw.includes(part.toLowerCase()));
}

function eligible(
  rows: SoomgoCustomerStoredRow[],
  tenantId: string,
  operatingCompanyId: string,
  nicknameKey: string,
): SoomgoCustomerStoredRow[] {
  return rows.filter(
    (row) =>
      row.tenantId === tenantId &&
      row.operatingCompanyId === operatingCompanyId &&
      (row.leadSource ?? '').includes(SOOMGO_LEAD_NEEDLE) &&
      soomgoNicknameKey(row.nickname) === nicknameKey,
  );
}

function pickAmong(rows: SoomgoCustomerStoredRow[], region: string | undefined): SoomgoCustomerStoredRow | undefined {
  if (rows.length === 0) return undefined;
  const wanted = (region ?? '').trim();
  if (rows.length === 1 || !wanted) return newest(rows);
  const inRegion = rows.filter((row) => addressContainsRegion(row.address, row.addressDetail, wanted));
  return newest(inRegion.length > 0 ? inRegion : rows);
}

export function toMatch(chatId: string, kind: MisoCustomerKind, row: SoomgoCustomerStoredRow): SoomgoCustomerMatch {
  return {
    chatId,
    id: row.id,
    kind,
    status: row.status,
    statusLabel: misoStatusLabel(kind, row.status),
    customerPhone: hasPhone(row),
  };
}

/**
 * 같은 업체·같은 브랜드·숨고 유입·같은 닉네임.
 * 동명이인이면 지역이 주소에 있는 쪽, 그래도 여럿이면 최근 것.
 * 접수가 있으면 접수를 우선한다. 짧은 닉네임은 호출 전에 빠진다.
 */
export function lookupSoomgoCustomersFromRows(input: {
  tenantId: string;
  operatingCompanyId: string;
  rows: readonly SoomgoLookupInput[];
  inquiries: readonly SoomgoCustomerStoredRow[];
  followups: readonly SoomgoCustomerStoredRow[];
}): SoomgoCustomerMatch[] {
  const out: SoomgoCustomerMatch[] = [];
  for (const row of input.rows) {
    const key = soomgoNicknameKey(row.nickname);
    if (key.length < 2) continue;
    const inquiries = eligible([...input.inquiries], input.tenantId, input.operatingCompanyId, key);
    const inquiry = pickAmong(inquiries, row.region);
    if (inquiry) {
      out.push(toMatch(row.chatId, 'inquiry', inquiry));
      continue;
    }
    const followups = eligible([...input.followups], input.tenantId, input.operatingCompanyId, key);
    const followup = pickAmong(followups, row.region);
    if (followup) out.push(toMatch(row.chatId, 'followup', followup));
  }
  return out;
}

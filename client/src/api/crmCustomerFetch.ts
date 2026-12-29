/** 텔레CRM 「고객 갖고오기」 — 숨고 목록을 훑어 뽑아 둔 접촉 대상 목록 (브랜드 상담사들이 같이 본다) */
const API = '/api/crm/customer-fetch';

export type CustomerFetchConfig = {
  /** 이 말·이모지가 하나라도 있으면 갖고온다 */
  include: string[];
  /** 이 말이 있으면 뺀다 */
  exclude: string[];
  /** 「사진을 보냈습니다」 방도 갖고온다 */
  photo: boolean;
  /** 안 읽은 방도 갖고온다 */
  unread: boolean;
  /** 한 번에 훑을 방 수 */
  limit: number;
  /** 이미 서비스 접수(예약)된 고객은 뺀다 */
  skipBooked: boolean;
  /** 접촉 완료한 사람은 새 말이 오기 전까지 다시 넣지 않는다 */
  skipDoneAgain: boolean;
};

export type CustomerFetchItem = {
  id: string;
  chatId: string;
  customerName: string | null;
  preview: string | null;
  region: string | null;
  timeText: string | null;
  matched: string[];
  status: 'todo' | 'done';
  /** 화면 상태 — 누가 잡은 지 30분이 안 됐으면 working */
  state: 'todo' | 'working' | 'done';
  seq: number;
  isNew: boolean;
  doneAt: string | null;
  doneByName: string | null;
  /** 완료된 까닭 — manual(손으로) | followup(부재·보류 저장) | inquiry(접수) */
  doneKind: string | null;
  claimedByName: string | null;
  claimedAt: string | null;
  claimedByMe: boolean;
  /** 마지막 접촉 — call | sms | soomgo | quote */
  touchKind: string | null;
  touchAt: string | null;
  touchByName: string | null;
};

export type CustomerFetchClaimResult =
  | { claimed: true; state: CustomerFetchState }
  | { claimed: false; holderName: string | null; holderAt: string | null; state: CustomerFetchState };

export type CustomerFetchTouchKind = 'open' | 'call' | 'sms' | 'soomgo' | 'quote';

export type CustomerFetchState = {
  config: CustomerFetchConfig;
  items: CustomerFetchItem[];
  lastScanAt: string | null;
  lastScanCount: number | null;
  /** 스캔 답에만 — 이번에 새로 들어간 사람 수 */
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

export const DEFAULT_CUSTOMER_FETCH_CONFIG: CustomerFetchConfig = {
  include: [],
  exclude: [],
  photo: false,
  unread: false,
  limit: 200,
  skipBooked: true,
  skipDoneAgain: true,
};

async function call<T>(token: string, path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...(init?.headers ?? {}) },
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(data.error || '고객 갖고오기를 처리하지 못했어요.');
  return data as T;
}

const q = (operatingCompanyId: string | null) => (operatingCompanyId ? `?operatingCompanyId=${encodeURIComponent(operatingCompanyId)}` : '');

export function getCustomerFetch(token: string, operatingCompanyId: string | null) {
  return call<CustomerFetchState>(token, q(operatingCompanyId));
}
export function saveCustomerFetchConfig(token: string, operatingCompanyId: string | null, config: CustomerFetchConfig) {
  return call<CustomerFetchState>(token, '/config', { method: 'PUT', body: JSON.stringify({ operatingCompanyId, config }) });
}
export function submitCustomerFetchScan(token: string, operatingCompanyId: string | null, scanned: number, rows: CustomerFetchScanRow[]) {
  return call<CustomerFetchState>(token, '/scan', { method: 'POST', body: JSON.stringify({ operatingCompanyId, scanned, rows }) });
}
export function setCustomerFetchItemStatus(token: string, id: string, status: 'todo' | 'done') {
  return call<CustomerFetchState>(token, `/items/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify({ status }) });
}
/** 「열기」 — 내 이름으로 잡는다. 남이 잡아 둔 줄이면 claimed:false 와 잡은 사람이 온다 */
export function claimCustomerFetchItem(token: string, id: string, force = false) {
  return call<CustomerFetchClaimResult>(token, `/items/${encodeURIComponent(id)}/claim`, { method: 'POST', body: JSON.stringify({ force }) });
}
/** 「놓기」 — 내가 잡은 줄을 남은 목록으로 */
export function releaseCustomerFetchItem(token: string, id: string) {
  return call<CustomerFetchState>(token, `/items/${encodeURIComponent(id)}/release`, { method: 'POST', body: '{}' });
}
/** 목록 밖에서 그 고객을 열었거나 전화·문자·메시지·견적을 보냈을 때 */
export function touchCustomerFetch(token: string, operatingCompanyId: string | null, chatId: string, kind: CustomerFetchTouchKind) {
  return call<{ matched: boolean; heldByName: string | null; heldAt: string | null }>(token, '/touch', {
    method: 'POST',
    body: JSON.stringify({ operatingCompanyId, chatId, kind }),
  });
}
export function deleteCustomerFetchItems(token: string, operatingCompanyId: string | null, ids: string[]) {
  return call<CustomerFetchState>(token, '/items/delete', { method: 'POST', body: JSON.stringify({ operatingCompanyId, ids }) });
}
export function clearCustomerFetch(token: string, operatingCompanyId: string | null, scope: 'done' | 'all') {
  return call<CustomerFetchState>(token, '/clear', { method: 'POST', body: JSON.stringify({ operatingCompanyId, scope }) });
}

/**
 * 비교용으로 다듬기 — 같은 이모지도 「모양 고르기」 표시(U+FE0F 등)가 붙었다 안 붙었다 해서
 * ☎️ 를 넣어도 목록의 ☎ 와 다르다고 나온다. 그 표시와 띄어쓰기 차이를 없애고 비교한다.
 */
export function normForMatch(s: string): string {
  return s.replace(/[\uFE0E\uFE0F\u200D]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
}

/** 숨고 목록 한 줄 */
export type SoomgoListRow = { chatId: string; customerName?: string | null; preview?: string | null; region?: string | null; timeText?: string | null; unreadCount?: number; /** 그림으로 그려진 이모지(글자로는 안 읽히는 것) */ emoji?: string | null; /** 그 줄에 보이는 글 전부 */ rowText?: string | null };

/** 목록 한 줄이 조건에 걸리는지 — 걸린 말들을 돌려준다(없으면 빈 배열) */
export function matchCustomerFetchRow(row: SoomgoListRow, config: CustomerFetchConfig): string[] {
  const text = normForMatch([row.customerName, row.preview, row.region, row.emoji, row.rowText].filter(Boolean).join(' '));
  if (config.exclude.some((w) => normForMatch(w) && text.includes(normForMatch(w)))) return [];
  const hit = config.include.map((w) => w.trim()).filter((w) => normForMatch(w) && text.includes(normForMatch(w)));
  if (config.photo && /사진|이미지/.test(`${row.preview ?? ''} ${row.rowText ?? ''}`)) hit.push('📷 사진 보냄');
  if (config.unread && (row.unreadCount ?? 0) > 0) hit.push('안 읽음');
  return Array.from(new Set(hit));
}

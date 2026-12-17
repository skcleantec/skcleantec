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
  seq: number;
  isNew: boolean;
  doneAt: string | null;
  doneByName: string | null;
};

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
export function deleteCustomerFetchItems(token: string, operatingCompanyId: string | null, ids: string[]) {
  return call<CustomerFetchState>(token, '/items/delete', { method: 'POST', body: JSON.stringify({ operatingCompanyId, ids }) });
}
export function clearCustomerFetch(token: string, operatingCompanyId: string | null, scope: 'done' | 'all') {
  return call<CustomerFetchState>(token, '/clear', { method: 'POST', body: JSON.stringify({ operatingCompanyId, scope }) });
}

/** 숨고 목록 한 줄 */
export type SoomgoListRow = { chatId: string; customerName?: string | null; preview?: string | null; region?: string | null; timeText?: string | null; unreadCount?: number };

/** 목록 한 줄이 조건에 걸리는지 — 걸린 말들을 돌려준다(없으면 빈 배열) */
export function matchCustomerFetchRow(row: SoomgoListRow, config: CustomerFetchConfig): string[] {
  const text = [row.customerName, row.preview, row.region].filter(Boolean).join(' ').toLowerCase();
  if (config.exclude.some((w) => w.trim() && text.includes(w.trim().toLowerCase()))) return [];
  const hit = config.include.map((w) => w.trim()).filter((w) => w && text.includes(w.toLowerCase()));
  if (config.photo && /사진|이미지/.test(row.preview ?? '')) hit.push('📷 사진 보냄');
  if (config.unread && (row.unreadCount ?? 0) > 0) hit.push('안 읽음');
  return Array.from(new Set(hit));
}

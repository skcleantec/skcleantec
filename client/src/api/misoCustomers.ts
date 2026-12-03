import { crmWorkBrandQueryString } from '../utils/crmWorkBrandQuery';

const API = '/api/crm/miso-customers';

export type MisoCustomerKind = 'followup' | 'inquiry';

export type MisoCustomerRecord = {
  customerId: string;
  kind: MisoCustomerKind;
  id: string;
  status: string;
  statusLabel: string;
  customerName: string;
  customerPhone?: string;
  updatedAt: string;
};

export type MisoPlatformStatus = 'OTHER_COMPANY_HIRED' | 'CONTRACT_CONFIRMED';

export type MisoPlatformStatusResult = {
  changed: boolean;
  conflict: boolean;
  records: MisoCustomerRecord[];
};

async function parseJson<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error ?? '요청에 실패했습니다.');
  return data;
}

function authHeaders(token: string): HeadersInit {
  return { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
}

/** 미소 고객번호 여러 개의 청소비서 저장 상태. 없는 번호는 빠진다. */
export function lookupMisoCustomers(
  token: string,
  customerIds: string[],
  operatingCompanyId?: string | null,
): Promise<{ customers: MisoCustomerRecord[] }> {
  return fetch(`${API}/lookup${crmWorkBrandQueryString(operatingCompanyId)}`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({ customerIds }),
  }).then((res) => parseJson(res));
}

export type MisoAutobotMark = {
  word?: string;
  kind?: string;
  at?: number;
};

export type MisoMarkWriteItem = {
  id: string;
  name: string;
  hired: boolean;
  contract: boolean;
  word?: string;
};

/** 오토봇에 저장된 미소 딱지. 없는 업체·키 없음이면 marks 는 빈 객체다. */
export function getMisoMarks(
  token: string,
  operatingCompanyId?: string | null,
): Promise<{ ok: true; marks: Record<string, MisoAutobotMark> }> {
  return fetch(`${API}/marks${crmWorkBrandQueryString(operatingCompanyId)}`, {
    headers: { Authorization: `Bearer ${token}` },
  }).then((res) => parseJson(res));
}

/** 오토봇 딱지를 저장한다. 화면에서는 아직 부르지 않는다. */
export function postMisoMarks(
  token: string,
  items: MisoMarkWriteItem[],
  operatingCompanyId?: string | null,
): Promise<{ ok: true }> {
  return fetch(`${API}/marks${crmWorkBrandQueryString(operatingCompanyId)}`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({ items }),
  }).then((res) => parseJson(res));
}

/** 미소 방 안내를 부재·보류에 반영한다. 계약 확정은 기록만 돌려준다. */
export function applyMisoPlatformStatus(
  token: string,
  customerId: string,
  body: { status: MisoPlatformStatus; noticeText?: string },
  operatingCompanyId?: string | null,
): Promise<MisoPlatformStatusResult> {
  return fetch(
    `${API}/${encodeURIComponent(customerId)}/platform-status${crmWorkBrandQueryString(operatingCompanyId)}`,
    {
      method: 'POST',
      headers: authHeaders(token),
      body: JSON.stringify(body),
    },
  ).then((res) => parseJson(res));
}

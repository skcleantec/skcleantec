import { crmWorkBrandQueryString } from '../utils/crmWorkBrandQuery';

const API = '/api/crm/soomgo-customers';

export type SoomgoCustomerMatch = {
  chatId: string;
  /** 찾은 줄 id (서버 2026-12-07~). 예전 서버면 없다 */
  id?: string;
  kind: 'followup' | 'inquiry';
  status: string;
  statusLabel: string;
  /** 청소비서에 전화번호가 있는지만 */
  customerPhone: boolean;
};

/** 숨고 채팅방(닉네임·지역)이 청소비서에 저장된 고객인지 — 없는 방은 빠진다 */
export async function lookupSoomgoCustomers(
  token: string,
  rows: { chatId: string; nickname: string; region?: string | null }[],
  operatingCompanyId?: string | null,
): Promise<{ customers: SoomgoCustomerMatch[] }> {
  const res = await fetch(`${API}/lookup${crmWorkBrandQueryString(operatingCompanyId)}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      rows: rows.map((r) => ({ chatId: r.chatId, nickname: r.nickname, ...(r.region ? { region: r.region } : {}) })),
    }),
  });
  const data = (await res.json().catch(() => ({}))) as { customers?: SoomgoCustomerMatch[]; error?: string };
  if (!res.ok) throw new Error(data.error ?? '숨고 고객 상태를 불러오지 못했습니다.');
  return { customers: data.customers ?? [] };
}

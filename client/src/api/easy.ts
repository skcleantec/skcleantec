import { API, apiErrorMessage } from './apiPrefix';

/** 간편 화면(1인 사업자) — server/src/modules/easy-mode 와 짝 */
export type EasyJob = {
  id: string;
  name: string;
  phone: string | null;
  address: string | null;
  areaPyeong: number | null;
  roomCount: number | null;
  bathroomCount: number | null;
  propertyType: string | null;
  date: string | null;
  slot: string | null;
  timeDetail: string | null;
  total: number;
  deposit: number;
  balance: number;
  done: boolean;
  received: boolean;
  waitingForm: boolean;
  assigned: boolean;
  note: string | null;
  form: {
    id: string;
    token: string;
    submitted: boolean;
    reviewPaybackToken: string | null;
    totalAmount: number;
    depositAmount: number;
    balanceAmount: number;
    optionNote: string | null;
    preferredDate: string | null;
    preferredTime: string | null;
    preferredTimeDetail: string | null;
    operatingCompanyId: string | null;
    brandSlug: string | null;
    brandName: string | null;
    hasExtraWorks: boolean;
  } | null;
};

export type EasyHome = {
  today: string;
  jobs: EasyJob[];
  nextDate: string | null;
  nextJobs: EasyJob[];
  waiting: EasyJob[];
  unpaid: EasyJob[];
  todayReceived: number;
};
export type EasyAlert = { id: string; kind: 'form' | 'call'; at: string; jobId: string; name: string; date: string | null; slot: string | null };
export type EasyPlanInfo = {
  plan: string;
  planLabel: string;
  canChange: boolean;
  cardAvailable: boolean;
  trialDays: number | null;
  plans: { id: string; label: string; monthlyKrw: number; chargeKrw: number }[];
  bank: { bankName: string | null; accountNumber: string | null; accountHolder: string | null };
  pending: { id: string; plan: string; createdAt: string } | null;
};
export type EasyMonth = { ym: string; today: string; jobs: EasyJob[] };
export type EasyMoney = {
  today: string;
  months: { ym: string; received: number }[];
  todayReceived: number;
  unpaid: EasyJob[];
  unpaidTotal: number;
};

async function call<T>(token: string, path: string, init?: { method: string; body: unknown }): Promise<T> {
  const res = await fetch(`${API}/easy${path}`, {
    method: init?.method ?? 'GET',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    ...(init ? { body: JSON.stringify(init.body) } : {}),
  });
  if (!res.ok) throw new Error(await apiErrorMessage(res, '불러오지 못했어요.'));
  return res.json() as Promise<T>;
}

export const getEasyHome = (t: string) => call<EasyHome>(t, '/home');
export const getEasyMonth = (t: string, ym: string) => call<EasyMonth>(t, `/month?ym=${ym}`);
export const getEasyMoney = (t: string) => call<EasyMoney>(t, '/money');
export const getEasyJob = (t: string, id: string) => call<EasyJob>(t, `/jobs/${id}`);
export const getEasyBookingDefaults = (t: string) => call<{ leadSource: string | null }>(t, '/booking-defaults');
export const searchEasyCustomers = (t: string, q: string) =>
  call<{ items: EasyJob[] }>(t, `/customers?q=${encodeURIComponent(q)}`);
export const setEasyBalanceReceived = (t: string, id: string, received: boolean) =>
  call<EasyJob>(t, `/jobs/${id}/balance`, { method: 'POST', body: { received } });
/** 고객이 아직 안 낸 발주서에 바뀐 날짜·금액을 옮긴다 */
export const syncEasyForm = (t: string, id: string) =>
  call<{ ok: boolean }>(t, `/jobs/${id}/sync-form`, { method: 'POST', body: {} });
export const setEasyUiMode = (t: string, mode: 'simple' | 'full') =>
  call<{ mode: string }>(t, '/mode', { method: 'PUT', body: { mode } });
export const getEasyAlerts = (t: string) => call<{ today: string; items: EasyAlert[] }>(t, '/alerts');
export const getEasyPlan = (t: string) => call<EasyPlanInfo>(t, '/plan');
/** 카드 결제창 주소. 카드번호는 결제창에서만 넣는다. */
export const openEasyPlanCard = (t: string, plan: string) =>
  call<{ redirectUrl: string; chargeKrw: number }>(t, '/plan/card-window', { method: 'POST', body: { plan } });

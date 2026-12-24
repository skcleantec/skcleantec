import type { OrderFollowupStatus } from '../constants/orderFollowupStatus';
import { API } from './apiPrefix';

function headers(token: string): HeadersInit {
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
}

async function readError(res: Response): Promise<string> {
  const ct = res.headers.get('content-type') ?? '';
  if (ct.includes('application/json')) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (typeof data.error === 'string' && data.error.trim()) return data.error;
  } else {
    const text = await res.text().catch(() => '');
    if (text.trim()) return text.trim().slice(0, 200);
  }
  return res.statusText?.trim() ? `${res.status} ${res.statusText}` : '요청에 실패했습니다.';
}

export interface OrderFollowupUserBrief {
  id: string;
  name: string;
  email: string;
  role: string;
}

export type OrderFollowupDatePreset = 'today' | 'all' | 'month' | 'day';

export interface OrderFollowupInquiryBrief {
  id: string;
  inquiryNumber: string | null;
  customerName: string;
  source?: string | null;
}

export interface OrderFollowupItem {
  id: string;
  /** 영업 브랜드 */
  operatingCompanyId?: string | null;
  inquiryId: string | null;
  inquiry: OrderFollowupInquiryBrief | null;
  customerName: string;
  nickname: string | null;
  customerPhone: string;
  customerPhone2?: string | null;
  status: OrderFollowupStatus;
  deferCount: number;
  goldDb: boolean;
  memo: string | null;
  /** 입주청소 희망일 YYYY-MM-DD (선택, 구 API는 없을 수 있음) */
  preferredMoveInCleaningDate?: string | null;
  address?: string | null;
  areaPyeong?: number | null;
  roomCount?: number | null;
  bathroomCount?: number | null;
  balconyCount?: number | null;
  isOneRoom?: boolean;
  oneRoomLoft?: boolean | null;
  oneRoomSlidingPartition?: boolean | null;
  structureBalconyNonExpanded?: boolean | null;
  structurePartitionWall?: boolean | null;
  structureOutdoorTerrace?: boolean | null;
  nextContactAt: string | null;
  depositReceivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy: OrderFollowupUserBrief;
  handledBy: OrderFollowupUserBrief | null;
  leadSource?: string | null;
  /** 로그인한 사람(또는 관리자가 고른 마케터)의 진행 중 가망 표시 */
  myHotMark?: OrderFollowupHotMark | null;
  /** 관리자가 다른 마케터 목록을 볼 때는 결과 버튼을 숨긴다 */
  myHotMarkEditable?: boolean;
  /** 다른 브랜드에 같은 고객으로 열린 건 */
  otherBrands?: OrderFollowupOtherBrand[];
  /** 접수 목록에 이미 있는 고객이면 채워진다(목록을 읽는 순간 대조) */
  booking?: OrderFollowupBooking | null;
}

export type OrderFollowupBookingReason = 'phone' | 'linked' | 'name' | 'address' | 'region' | 'building' | 'structure' | 'date';

export interface OrderFollowupBooking {
  /** past: 예전에 이용이 끝난 고객(막지 않고 알려만 준다) */
  level: 'booked' | 'suspect' | 'otherBrand' | 'past';
  reasons: OrderFollowupBookingReason[];
  inquiryId: string;
  inquiryNumber?: string | null;
  status?: string | null;
  preferredDate?: string | null;
  operatingCompanyId?: string | null;
  operatingCompanyName?: string | null;
  marketerName?: string | null;
}

export interface OrderFollowupOtherBrand {
  operatingCompanyId: string;
  brandName: string;
  followupId: string;
  status: OrderFollowupStatus;
}

export interface OrderFollowupCandidate {
  id: string;
  customerName: string;
  nickname: string | null;
  customerPhone: string;
  customerPhone2: string | null;
  status: OrderFollowupStatus;
  deferCount: number;
  handlerName: string | null;
  createdAt: string;
  memoPreview: string | null;
}

export interface OrderFollowupHotMark {
  reason: string;
  memo: string | null;
  nextContactAt: string | null;
  contactTries: number;
}

export interface OrderFollowupHotSummary {
  today: number;
  overdue: number;
  open: number;
}

export interface OrderFollowupLogItem {
  id: string;
  followupId: string;
  action: string;
  detail: string | null;
  createdAt: string;
  actor: OrderFollowupUserBrief;
}

export async function listOrderFollowups(
  token: string,
  opts?: {
    includeFulfilled?: boolean;
    status?: OrderFollowupStatus | '';
    customerName?: string;
    /** 골드DB 표시된 행만 */
    goldDbOnly?: boolean;
    /** 내 가망 표시만. 관리자는 hotUserId로 다른 마케터 */
    hotOnly?: boolean;
    hotUserId?: string;
    /** 등록일(createdAt) 기준 — 접수 목록과 동일 KST 구간 (`preferredDatePreset`이 지정되면 무시됨) */
    datePreset?: OrderFollowupDatePreset;
    month?: string;
    day?: string;
    fromYmd?: string;
    toYmd?: string;
    kstHour?: number;
    opsDrill?: boolean;
    /** 입주청소 희망일(YYYY-MM-DD) 기간 — 지정 시 등록일 필터는 적용되지 않음 */
    preferredDatePreset?: OrderFollowupDatePreset;
    preferredMonth?: string;
    preferredDay?: string;
    /** 해당 접수에 연결된 부재현황만 */
    inquiryId?: string;
    /** CRM — 연락처 끝 4자리 이상 일치 */
    phone?: string;
    /** CRM 작업 브랜드 */
    operatingCompanyId?: string;
    /** 접수 미연결 행만 + 고객명(2자 이상) — 기존 행을 접수에 붙일 때 검색 */
    missingInquiryLink?: boolean;
    /** 1이면 같은 브랜드 예약 확정 고객도 목록에 포함한다. 없으면 목록에서만 뺀다 */
    includeBooked?: boolean;
    /** 1이면 이번 페이지 안에서만 의심(suspect) 줄을 앞으로 */
    suspectFirst?: boolean;
    /** 유입 플랫폼 — 숨고·미소 */
    platform?: 'soomgo' | 'miso';
    limit?: number;
    offset?: number;
  }
): Promise<{ items: OrderFollowupItem[]; total: number; /** 이번 페이지에서 숨긴 같은 브랜드 예약 확정 수 */ hiddenBookedCount: number }> {
  const q = new URLSearchParams();
  if (opts?.includeFulfilled) q.set('includeFulfilled', '1');
  if (opts?.status) q.set('status', opts.status);
  if (opts?.customerName?.trim()) q.set('customerName', opts.customerName.trim());
  if (opts?.goldDbOnly) q.set('goldDbOnly', '1');
  if (opts?.hotOnly) q.set('hotOnly', '1');
  if (opts?.hotUserId?.trim()) q.set('hotUserId', opts.hotUserId.trim());
  if (opts?.inquiryId?.trim()) q.set('inquiryId', opts.inquiryId.trim());
  if (opts?.phone?.trim()) q.set('phone', opts.phone.trim());
  if (opts?.operatingCompanyId?.trim()) q.set('operatingCompanyId', opts.operatingCompanyId.trim());
  if (opts?.missingInquiryLink) q.set('missingInquiryLink', '1');
  if (opts?.includeBooked) q.set('includeBooked', '1');
  if (opts?.suspectFirst) q.set('suspectFirst', '1');
  if (opts?.platform) q.set('platform', opts.platform);
  if (opts?.limit != null) q.set('limit', String(opts.limit));
  if (opts?.offset != null) q.set('offset', String(opts.offset));
  if (opts?.fromYmd?.trim() && opts?.toYmd?.trim()) {
    q.set('fromYmd', opts.fromYmd.trim());
    q.set('toYmd', opts.toYmd.trim());
  }
  if (opts?.kstHour != null && opts.kstHour >= 0 && opts.kstHour <= 23) {
    q.set('kstHour', String(opts.kstHour));
  }
  if (opts?.opsDrill) q.set('opsDrill', '1');
  const prefPreset = opts?.preferredDatePreset;
  const usePreferred = prefPreset && prefPreset !== 'all';
  if (usePreferred) {
    q.set('preferredDatePreset', prefPreset);
    if (prefPreset === 'month' && opts?.preferredMonth?.trim())
      q.set('preferredMonth', opts.preferredMonth.trim());
    if (prefPreset === 'day' && opts?.preferredDay?.trim())
      q.set('preferredDay', opts.preferredDay.trim());
  } else if (opts?.datePreset && opts.datePreset !== 'all') {
    q.set('datePreset', opts.datePreset);
    if (opts.datePreset === 'month' && opts.month?.trim()) q.set('month', opts.month.trim());
    if (opts.datePreset === 'day' && opts.day?.trim()) q.set('day', opts.day.trim());
  }
  const qs = q.toString();
  const res = await fetch(`${API}/order-followups${qs ? `?${qs}` : ''}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(await readError(res));
  return res.json();
}

export async function findSimilarOrderFollowups(
  token: string,
  body: {
    customerName?: string;
    nickname?: string | null;
    leadSource?: string | null;
    customerPhone?: string;
    customerPhone2?: string | null;
    operatingCompanyId?: string;
  },
): Promise<{ items: OrderFollowupCandidate[] }> {
  const res = await fetch(`${API}/order-followups/similar`, {
    method: 'POST',
    headers: headers(token),
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(await readError(res));
  return res.json();
}

/** 부재·보류 저장 전 — 이미 서비스 접수에 있는 고객인지 (저장하지 않음) */
export async function checkOrderFollowupBooking(
  token: string,
  body: {
    customerName?: string;
    nickname?: string | null;
    customerPhone?: string;
    customerPhone2?: string | null;
    address?: string | null;
    memo?: string | null;
    areaPyeong?: number | null;
    roomCount?: number | null;
    bathroomCount?: number | null;
    isOneRoom?: boolean | null;
    preferredMoveInCleaningDate?: string | null;
    leadSource?: string | null;
    operatingCompanyId?: string;
    /** 숨고 채팅방 / 미소 고객 번호(sg:… / miso:…) — 같은 방으로 이미 접수된 고객인지 본다 */
    chatKey?: string;
  },
): Promise<{ booking: OrderFollowupBooking | null }> {
  const res = await fetch(`${API}/order-followups/booking-check`, {
    method: 'POST',
    headers: headers(token),
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(await readError(res));
  return res.json();
}

export async function fetchOrderFollowup(
  token: string,
  id: string,
): Promise<{ item: OrderFollowupItem }> {
  const res = await fetch(`${API}/order-followups/${encodeURIComponent(id)}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(await readError(res));
  return res.json();
}

export async function createOrderFollowup(
  token: string,
  body: {
    customerName: string;
    /** 선택: 고객을 구분하기 쉬운 닉네임·별명 */
    nickname?: string | null;
    /** 비우면 저장 시 빈 문자열(미입력) */
    customerPhone?: string;
    customerPhone2?: string | null;
    /** 숨고 채팅방 / 미소 고객 번호(sg:… / miso:…) — 같은 방 고객은 한 건으로 묶인다 */
    chatKey?: string;
    status?: OrderFollowupStatus;
    memo?: string | null;
    nextContactAt?: string | null;
    /** 입주청소 희망일 YYYY-MM-DD (선택) */
    preferredMoveInCleaningDate?: string | null;
    address?: string | null;
    areaPyeong?: number | null;
    roomCount?: number | null;
    bathroomCount?: number | null;
    balconyCount?: number | null;
    isOneRoom?: boolean;
    oneRoomLoft?: boolean | null;
    oneRoomSlidingPartition?: boolean | null;
    structureBalconyNonExpanded?: boolean | null;
    structurePartitionWall?: boolean | null;
    structureOutdoorTerrace?: boolean | null;
    goldDb?: boolean;
    inquiryId?: string;
    operatingCompanyId?: string;
    leadSource?: string;
    strictLeadSource?: boolean;
    /** 열려 있는 부재·보류에 덮어쓸 때 */
    targetFollowupId?: string;
  }
): Promise<{
  item: OrderFollowupItem;
  /** 같은 연락처의 열린 부재·보류에 합쳐짐 */
  deduped?: boolean;
  registeredAt?: string | null;
  handlerName?: string | null;
}> {
  const res = await fetch(`${API}/order-followups`, {
    method: 'POST',
    headers: headers(token),
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(await readError(res));
  return res.json();
}

export async function patchOrderFollowup(
  token: string,
  id: string,
  body: {
    /** 편집 시 고객명 수정 */
    customerName?: string;
    /** 편집 시 연락처 수정 */
    customerPhone?: string;
    customerPhone2?: string | null;
    /** 편집 시 닉네임 수정 (`null`·빈 문자열로 제거 가능) */
    nickname?: string | null;
    status?: OrderFollowupStatus;
    memo?: string | null;
    nextContactAt?: string | null;
    /** 입주청소 희망일 YYYY-MM-DD (선택·비우면 제거) */
    preferredMoveInCleaningDate?: string | null;
    address?: string | null;
    areaPyeong?: number | null;
    roomCount?: number | null;
    bathroomCount?: number | null;
    balconyCount?: number | null;
    goldDb?: boolean;
    /** `null` 이면 접수 연결 해제 */
    inquiryId?: string | null;
  }
): Promise<{ item: OrderFollowupItem }> {
  const res = await fetch(`${API}/order-followups/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: headers(token),
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(await readError(res));
  return res.json();
}

export async function deferOrderFollowup(
  token: string,
  id: string,
  note?: string
): Promise<{ item: OrderFollowupItem }> {
  const res = await fetch(`${API}/order-followups/${encodeURIComponent(id)}/defer`, {
    method: 'POST',
    headers: headers(token),
    body: JSON.stringify({ note: note ?? '' }),
  });
  if (!res.ok) throw new Error(await readError(res));
  return res.json();
}

export async function deleteOrderFollowup(
  token: string,
  id: string,
  password: string
): Promise<{ ok: true }> {
  const res = await fetch(`${API}/order-followups/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: headers(token),
    body: JSON.stringify({ password }),
  });
  if (!res.ok) throw new Error(await readError(res));
  return res.json();
}

export async function listOrderFollowupLogs(
  token: string,
  id: string
): Promise<{ items: OrderFollowupLogItem[] }> {
  const res = await fetch(`${API}/order-followups/${encodeURIComponent(id)}/logs`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(await readError(res));
  return res.json();
}

export interface OrderFollowupCallNoteItem {
  id: string;
  phone: string;
  body: string;
  inquiryId: string | null;
  createdAt: string;
  author: OrderFollowupUserBrief;
}

export async function fetchOrderFollowupCallNotes(
  token: string,
  opts: { phone: string; phone2?: string | null; limit?: number },
): Promise<{ items: OrderFollowupCallNoteItem[] }> {
  const q = new URLSearchParams();
  q.set('phone', opts.phone.replace(/\D/g, ''));
  if (opts.phone2?.replace(/\D/g, '').length) {
    q.set('phone2', opts.phone2.replace(/\D/g, ''));
  }
  if (opts.limit != null) q.set('limit', String(opts.limit));
  const res = await fetch(`${API}/order-followups/call-notes?${q}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(await readError(res));
  return res.json();
}

export async function fetchOrderFollowupHotSummary(token: string): Promise<OrderFollowupHotSummary> {
  const res = await fetch(`${API}/order-followups/hot-summary`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(await readError(res));
  return res.json();
}

export async function saveOrderFollowupHotMark(
  token: string,
  id: string,
  body: { reason: string; memo?: string | null; nextContactAt?: string | null },
): Promise<{ myHotMark: OrderFollowupHotMark }> {
  const res = await fetch(`${API}/order-followups/${encodeURIComponent(id)}/hot-mark`, {
    method: 'PUT',
    headers: headers(token),
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(await readError(res));
  return res.json();
}

export async function deleteOrderFollowupHotMark(token: string, id: string): Promise<{ ok: true }> {
  const res = await fetch(`${API}/order-followups/${encodeURIComponent(id)}/hot-mark`, {
    method: 'DELETE',
    headers: headers(token),
  });
  if (!res.ok) throw new Error(await readError(res));
  return res.json();
}

export async function recordOrderFollowupHotResult(
  token: string,
  id: string,
  body: { result: 'BOOKED' | 'NO_ANSWER' | 'THINKING' | 'DROPPED'; nextContactAt?: string },
): Promise<{ myHotMark: OrderFollowupHotMark | null; outcome?: string }> {
  const res = await fetch(`${API}/order-followups/${encodeURIComponent(id)}/hot-mark/result`, {
    method: 'POST',
    headers: headers(token),
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(await readError(res));
  return res.json();
}

/** 관리자 — 같은 브랜드에서 이름·닉네임이나 번호가 같은 열린 부재·보류 묶음 */
export async function listOrderFollowupDuplicates(
  token: string,
  opts: { operatingCompanyId: string; limit?: number; offset?: number },
): Promise<{ total: number; items: Array<{ rows: OrderFollowupCandidate[] }> }> {
  const q = new URLSearchParams({ operatingCompanyId: opts.operatingCompanyId });
  if (opts.limit != null) q.set('limit', String(opts.limit));
  if (opts.offset != null) q.set('offset', String(opts.offset));
  const res = await fetch(`${API}/order-followups/duplicates?${q.toString()}`, { headers: headers(token) });
  if (!res.ok) throw new Error(await readError(res));
  return res.json();
}

/** 관리자 — 고른 줄들을 남길 줄 하나로 합친다. 되돌릴 수 없다 */
export async function mergeOrderFollowups(
  token: string,
  body: { keepId: string; mergeIds: string[] },
): Promise<{ item: OrderFollowupItem; mergedIds: string[] }> {
  const res = await fetch(`${API}/order-followups/merge`, {
    method: 'POST',
    headers: headers(token),
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(await readError(res));
  return res.json();
}

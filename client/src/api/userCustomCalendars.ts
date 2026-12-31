import { API } from './apiPrefix';
import { linkMovedInquiries } from '../utils/customCalendarMatch';

export interface UserCustomCalendarItem {
  id: string;
  userId: string;
  name: string;
  /** 연결된 테넌트 서비스 권역 id */
  serviceZoneId: string | null;
  /** 시 단위 문자열 배열 */
  regions: string[];
  /** 타업체 캘린더용 대상 업체 id 배열 */
  externalCompanyIds: string[];
  /** 파트너 캘린더용 연결 테넌트 id 배열 */
  partnerTenantIds: string[];
  /** 체크 시 전체 캘린더에서 숨기고 이 캘린더에서만 표시 */
  isolateFromGlobal: boolean;
  /** 체크 시 지역 배지 집계에서 배정 완료 건 제외 */
  hideAssignedInRegionBadge: boolean;
  colorKey: string;
  sortOrder: number;
  /** 수동 포함된 접수 id */
  pinnedInquiryIds: string[];
  /** 「옮기기」로 이 캘린더에 온 접수 id (pinnedInquiryIds 에도 들어 있음) */
  movedInquiryIds: string[];
  /** 다른 지역별 캘린더로 옮겨져 여기서는 숨기는 접수 id — 화면에서 계산(linkMovedInquiries) */
  movedAwayInquiryIds: string[];
  /** 담당 팀장 id — 있으면 이 캘린더 자리 = 휴무 아닌 담당 팀장 수 × 오전·오후(권역보다 우선) */
  leaderIds: string[];
  /** 담당 그룹(권역) id — 그 그룹 팀장이 자동으로 담당 팀장에 들어감 */
  leaderZoneIds: string[];
  createdAt: string;
  updatedAt: string;
}

const EXT_COMPANY_PREFIX = '@e:';
const PARTNER_TENANT_PREFIX = '@p:';
const ISOLATE_FLAG = '@x:1';
const REGION_BADGE_UNASSIGNED_ONLY_FLAG = '@r:unassigned-only';

function decodeCalendarRegions(rawRegions: string[]): {
  regions: string[];
  externalCompanyIds: string[];
  partnerTenantIds: string[];
  isolateFromGlobal: boolean;
  hideAssignedInRegionBadge: boolean;
} {
  const regions: string[] = [];
  const externalCompanyIds: string[] = [];
  const partnerTenantIds: string[] = [];
  let isolateFromGlobal = false;
  let hideAssignedInRegionBadge = false;
  for (const raw of rawRegions) {
    if (typeof raw !== 'string') continue;
    const v = raw.trim();
    if (!v) continue;
    if (v === ISOLATE_FLAG) {
      isolateFromGlobal = true;
      continue;
    }
    if (v === REGION_BADGE_UNASSIGNED_ONLY_FLAG) {
      hideAssignedInRegionBadge = true;
      continue;
    }
    if (v.startsWith(EXT_COMPANY_PREFIX)) {
      const id = v.slice(EXT_COMPANY_PREFIX.length).trim();
      if (id) externalCompanyIds.push(id);
      continue;
    }
    if (v.startsWith(PARTNER_TENANT_PREFIX)) {
      const id = v.slice(PARTNER_TENANT_PREFIX.length).trim();
      if (id) partnerTenantIds.push(id);
      continue;
    }
    regions.push(v);
  }
  return {
    regions,
    externalCompanyIds: Array.from(new Set(externalCompanyIds)),
    partnerTenantIds: Array.from(new Set(partnerTenantIds)),
    isolateFromGlobal,
    hideAssignedInRegionBadge,
  };
}

function encodeCalendarRegions(input: {
  regions?: string[];
  externalCompanyIds?: string[];
  partnerTenantIds?: string[];
  isolateFromGlobal?: boolean;
  hideAssignedInRegionBadge?: boolean;
}): string[] {
  const out: string[] = [];
  for (const r of input.regions ?? []) {
    const v = String(r ?? '').trim();
    if (!v) continue;
    out.push(v);
  }
  for (const id of input.externalCompanyIds ?? []) {
    const v = String(id ?? '').trim();
    if (!v) continue;
    out.push(`${EXT_COMPANY_PREFIX}${v}`);
  }
  for (const id of input.partnerTenantIds ?? []) {
    const v = String(id ?? '').trim();
    if (!v) continue;
    out.push(`${PARTNER_TENANT_PREFIX}${v}`);
  }
  if (input.isolateFromGlobal) out.push(ISOLATE_FLAG);
  if (input.hideAssignedInRegionBadge) out.push(REGION_BADGE_UNASSIGNED_ONLY_FLAG);
  return Array.from(new Set(out));
}

function headers(token: string, json = false): HeadersInit {
  const h: Record<string, string> = { Authorization: `Bearer ${token}` };
  if (json) h['Content-Type'] = 'application/json';
  return h;
}

function normalize(raw: unknown): UserCustomCalendarItem {
  const r = raw as Partial<UserCustomCalendarItem> & {
    regions?: unknown;
    pinnedInquiryIds?: unknown;
    movedInquiryIds?: unknown;
    leaderIds?: unknown;
    leaderZoneIds?: unknown;
  };
  const rawRegions = Array.isArray(r.regions)
    ? r.regions.filter((x): x is string => typeof x === 'string')
    : [];
  const decoded = decodeCalendarRegions(rawRegions);
  const pinnedInquiryIds = Array.isArray(r.pinnedInquiryIds)
    ? r.pinnedInquiryIds.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
    : [];
  return {
    id: String(r.id ?? ''),
    userId: String(r.userId ?? ''),
    name: String(r.name ?? ''),
    serviceZoneId: typeof r.serviceZoneId === 'string' && r.serviceZoneId.trim() ? r.serviceZoneId.trim() : null,
    regions: decoded.regions,
    externalCompanyIds: decoded.externalCompanyIds,
    partnerTenantIds: decoded.partnerTenantIds,
    isolateFromGlobal: decoded.isolateFromGlobal,
    hideAssignedInRegionBadge: decoded.hideAssignedInRegionBadge,
    colorKey: String(r.colorKey ?? 'teal'),
    sortOrder: Number(r.sortOrder ?? 0),
    pinnedInquiryIds: Array.from(new Set(pinnedInquiryIds)),
    movedInquiryIds: Array.isArray(r.movedInquiryIds)
      ? r.movedInquiryIds.filter((x): x is string => typeof x === 'string' && x.length > 0)
      : [],
    movedAwayInquiryIds: [],
    leaderIds: Array.isArray(r.leaderIds)
      ? Array.from(new Set(r.leaderIds.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)))
      : [],
    leaderZoneIds: Array.isArray(r.leaderZoneIds)
      ? Array.from(new Set(r.leaderZoneIds.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)))
      : [],
    createdAt: String(r.createdAt ?? ''),
    updatedAt: String(r.updatedAt ?? ''),
  };
}

export async function getUserCustomCalendars(token: string): Promise<UserCustomCalendarItem[]> {
  const res = await fetch(`${API}/user-custom-calendars`, { headers: headers(token) });
  if (!res.ok) throw new Error('캘린더 목록을 불러오지 못했습니다.');
  const body = (await res.json()) as { items?: unknown[] };
  return linkMovedInquiries((body.items ?? []).map(normalize));
}

/** 실패 응답에서 서버가 내려준 원문을 최대한 복원 */
async function readError(res: Response, fallback: string): Promise<string> {
  const text = await res.text().catch(() => '');
  if (!text) return `${fallback} (${res.status})`;
  try {
    const body = JSON.parse(text) as { error?: string };
    if (body && typeof body.error === 'string' && body.error) return body.error;
  } catch {
    // JSON 아님 → 본문 앞부분만 표시
  }
  const snippet = text.replace(/\s+/g, ' ').slice(0, 200);
  return `${fallback} (${res.status}) ${snippet}`.trim();
}

export async function createUserCustomCalendar(
  token: string,
  input: {
    name: string;
    regions: string[];
    externalCompanyIds?: string[];
    partnerTenantIds?: string[];
    isolateFromGlobal?: boolean;
    hideAssignedInRegionBadge?: boolean;
    colorKey?: string;
    serviceZoneId?: string | null;
    leaderIds?: string[];
    leaderZoneIds?: string[];
  }
): Promise<UserCustomCalendarItem> {
  const res = await fetch(`${API}/user-custom-calendars`, {
    method: 'POST',
    headers: headers(token, true),
    body: JSON.stringify({
      name: input.name,
      regions: encodeCalendarRegions(input),
      colorKey: input.colorKey,
      ...(input.serviceZoneId !== undefined ? { serviceZoneId: input.serviceZoneId } : {}),
      ...(input.leaderIds !== undefined ? { leaderIds: input.leaderIds } : {}),
      ...(input.leaderZoneIds !== undefined ? { leaderZoneIds: input.leaderZoneIds } : {}),
    }),
  });
  if (!res.ok) throw new Error(await readError(res, '캘린더를 만들지 못했습니다.'));
  const body = (await res.json().catch(() => ({}))) as { item?: unknown };
  return normalize(body.item);
}

export async function updateUserCustomCalendar(
  token: string,
  id: string,
  input: Partial<{
    name: string;
    regions: string[];
    externalCompanyIds: string[];
    partnerTenantIds: string[];
    isolateFromGlobal: boolean;
    hideAssignedInRegionBadge: boolean;
    colorKey: string;
    sortOrder: number;
    serviceZoneId: string | null;
    leaderIds: string[];
    leaderZoneIds: string[];
  }>
): Promise<UserCustomCalendarItem> {
  const payload: Record<string, unknown> = {};
  if (input.name !== undefined) payload.name = input.name;
  if (input.colorKey !== undefined) payload.colorKey = input.colorKey;
  if (input.sortOrder !== undefined) payload.sortOrder = input.sortOrder;
  if (input.serviceZoneId !== undefined) payload.serviceZoneId = input.serviceZoneId;
  if (input.leaderIds !== undefined) payload.leaderIds = input.leaderIds;
  if (input.leaderZoneIds !== undefined) payload.leaderZoneIds = input.leaderZoneIds;
  if (
    input.regions !== undefined ||
    input.externalCompanyIds !== undefined ||
    input.partnerTenantIds !== undefined ||
    input.isolateFromGlobal !== undefined ||
    input.hideAssignedInRegionBadge !== undefined
  ) {
    payload.regions = encodeCalendarRegions({
      regions: input.regions ?? [],
      externalCompanyIds: input.externalCompanyIds ?? [],
      partnerTenantIds: input.partnerTenantIds ?? [],
      isolateFromGlobal: input.isolateFromGlobal ?? false,
      hideAssignedInRegionBadge: input.hideAssignedInRegionBadge ?? false,
    });
  }
  const res = await fetch(`${API}/user-custom-calendars/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: headers(token, true),
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await readError(res, '캘린더를 수정하지 못했습니다.'));
  const body = (await res.json().catch(() => ({}))) as { item?: unknown };
  return normalize(body.item);
}

/** 표시 순서 저장 — 위에서부터 보일 순서대로 id */
export async function saveUserCustomCalendarOrder(
  token: string,
  ids: string[],
): Promise<UserCustomCalendarItem[]> {
  const res = await fetch(`${API}/user-custom-calendars/order`, {
    method: 'PUT',
    headers: headers(token, true),
    body: JSON.stringify({ ids }),
  });
  if (!res.ok) throw new Error(await readError(res, '캘린더 순서를 저장하지 못했습니다.'));
  const body = (await res.json().catch(() => ({}))) as { items?: unknown };
  if (!Array.isArray(body.items)) throw new Error('캘린더 순서를 저장하지 못했습니다.');
  return linkMovedInquiries(body.items.map(normalize));
}

/** 삭제 — 본인 비밀번호 확인 필수 */
export async function deleteUserCustomCalendar(
  token: string,
  id: string,
  password: string
): Promise<void> {
  const res = await fetch(`${API}/user-custom-calendars/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: headers(token, true),
    body: JSON.stringify({ password }),
  });
  if (!res.ok) throw new Error(await readError(res, '캘린더를 삭제하지 못했습니다.'));
}

export async function pinInquiryToCustomCalendar(
  token: string,
  calendarId: string,
  inquiryId: string,
): Promise<UserCustomCalendarItem> {
  const res = await fetch(
    `${API}/user-custom-calendars/${encodeURIComponent(calendarId)}/pins`,
    {
      method: 'POST',
      headers: headers(token, true),
      body: JSON.stringify({ inquiryId }),
    },
  );
  if (!res.ok) throw new Error(await readError(res, '캘린더에 포함하지 못했습니다.'));
  const body = (await res.json().catch(() => ({}))) as { item?: unknown };
  return normalize(body.item);
}

export async function unpinInquiryFromCustomCalendar(
  token: string,
  calendarId: string,
  inquiryId: string,
): Promise<UserCustomCalendarItem> {
  const res = await fetch(
    `${API}/user-custom-calendars/${encodeURIComponent(calendarId)}/pins/${encodeURIComponent(inquiryId)}`,
    {
      method: 'DELETE',
      headers: headers(token),
    },
  );
  if (!res.ok) throw new Error(await readError(res, '캘린더 포함을 해제하지 못했습니다.'));
  const body = (await res.json().catch(() => ({}))) as { item?: unknown };
  return normalize(body.item);
}

async function readMovedList(res: Response, fallback: string): Promise<UserCustomCalendarItem[]> {
  if (!res.ok) throw new Error(await readError(res, fallback));
  const body = (await res.json().catch(() => ({}))) as { items?: unknown };
  if (!Array.isArray(body.items)) throw new Error(fallback);
  return linkMovedInquiries(body.items.map(normalize));
}

/** 지역별 캘린더로 옮기기 — 다른 지역별 캘린더에서는 빠진다. 바뀐 전체 목록을 돌려준다 */
export async function moveInquiryToCustomCalendar(
  token: string,
  calendarId: string,
  inquiryId: string,
): Promise<UserCustomCalendarItem[]> {
  const res = await fetch(`${API}/user-custom-calendars/${encodeURIComponent(calendarId)}/move`, {
    method: 'POST',
    headers: headers(token, true),
    body: JSON.stringify({ inquiryId }),
  });
  return readMovedList(res, '캘린더를 옮기지 못했습니다.');
}

/** 옮기기 되돌리기 — 주소 기준 캘린더로 */
export async function undoMoveInquiry(token: string, inquiryId: string): Promise<UserCustomCalendarItem[]> {
  const res = await fetch(`${API}/user-custom-calendars/moves/${encodeURIComponent(inquiryId)}`, {
    method: 'DELETE',
    headers: headers(token),
  });
  return readMovedList(res, '되돌리지 못했습니다.');
}

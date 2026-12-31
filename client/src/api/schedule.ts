import { API } from './apiPrefix';
import type { TenantInquiryShareMeta } from './tenantInquiryShare';
import type { MoveInTiming } from '@shared/orderFormMoveInTiming';

export type { TenantInquiryShareMeta };

function headers(token: string) {
  return {
    Authorization: `Bearer ${token}`,
  };
}

export interface InquiryChangeLogEntry {
  id: string;
  createdAt: string;
  lines: unknown;
  actorId?: string | null;
  /** PATCH 저장 시 로그인한 관리자·마케터 */
  actor?: { id: string; name: string } | null;
}

export interface ScheduleItem {
  id: string;
  /** 화면 전용 — 「옮기기」로 옮겨 둔 맞춤 캘린더 이름(스케줄 목록 표시) */
  movedToCalendarName?: string | null;
  inquiryNumber?: string | null;
  customerName: string;
  nickname?: string | null;
  customerPhone: string;
  /** 승인된 카드결재가 있으면 1건. 없으면 빈 배열. */
  cardPayments?: { id: string }[];
  customerPhone2?: string | null;
  address: string;
  addressDetail: string | null;
  /** 서버·상세 동기화 시 저장된 지오코딩 캐시(스케줄 맵 등에서 재사용) */
  addressGeoLat?: number | null;
  addressGeoLng?: number | null;
  addressGeoQuery?: string | null;
  areaPyeong: number | null;
  areaBasis?: string | null;
  /** 전용면적 기준 시 참고 제곱미터 */
  exclusiveAreaSqm?: number | null;
  propertyType?: string | null;
  isOneRoom?: boolean | null;
  oneTwoRoomKind?: 'ONE' | 'TWO' | null;
  oneRoomLoft?: boolean | null;
  oneRoomSlidingPartition?: boolean | null;
  structureBalconyNonExpanded?: boolean | null;
  structurePartitionWall?: boolean | null;
  structureOutdoorTerrace?: boolean | null;
  roomCount: number | null;
  bathroomCount: number | null;
  balconyCount: number | null;
  kitchenCount?: number | null;
  preferredDate: string | null;
  preferredTime: string | null;
  /** 사이청소만: 오전/오후 확정. 미확정 null */
  betweenScheduleSlot?: string | null;
  preferredTimeDetail?: string | null;
  status: string;
  source?: string | null;
  intakeChannel?: string | null;
  memo?: string | null;
  /** 스케줄 목록 전용 짧은 메모(특이사항·발주서 메모와 별개) */
  scheduleMemo?: string | null;
  /** 상담·참고용 마케터 메모 — 팀장·타업체와 공유 */
  consultationMemo?: string | null;
  /** 내부 고객 등급 — 마케터·관리자 API만 */
  internalCustomerTone?: 'GOOD' | 'NORMAL' | 'BAD' | 'SEVERE' | 'ELDERLY' | null;
  claimMemo?: string | null;
  callAttempt?: number | null;
  buildingType?: string | null;
  moveInTiming?: MoveInTiming | null;
  moveInDate?: string | null;
  moveInDateUndecided?: boolean;
  specialNotes?: string | null;
  /** 전문 시공 옵션 id 배열(JSON) */
  professionalOptionIds?: unknown;
  /** 고객 추가 시공 선택 — 마케터 금액 확정 대기 */
  profOptionsAmountReviewPending?: boolean;
  /** 전문 시공 옵션 금액 확정 완료 */
  profOptionsAmountReviewCompleted?: boolean;
  /** 정산용(접수 건). 없으면 orderForm 금액으로 표시만 보조 */
  serviceTotalAmount?: number | null;
  serviceDepositAmount?: number | null;
  serviceBalanceAmount?: number | null;
  /** 현장 투입 팀원 수(관리자 입력) */
  crewMemberCount?: number | null;
  /** 팀원 수기(예: 김,태) */
  crewMemberNote?: string | null;
  /** 타업체 담당 시 받는 수수료(원) */
  externalTransferFee?: number | null;
  operatingCompanyId?: string | null;
  operatingCompany?: {
    id: string;
    name: string;
    slug: string;
    isActive?: boolean;
    badgeColorKey?: string | null;
  } | null;
  createdBy?: { id: string; name: string } | null;
  /** 협업 마케터(기록용) — 집계·광고비와 무관 */
  collaborationMarketer?: { id: string; name: string } | null;
  orderForm?: {
    id: string;
    /** 고객 발주서 링크 토큰 — 접수 수정에서 고객 화면 미리보기 */
    token?: string;
    totalAmount: number;
    depositAmount: number;
    balanceAmount: number;
    baseAmount?: number | null;
    extraWorks?: Array<{ name: string; amountWon: number }> | null;
    submittedAt?: string | null;
    customerSpecialNotes?: string | null;
    /** 마케터 선입력 — 고객 제출 전 원/투룸 등 스케줄 표시 fallback */
    prefillAnswers?: Record<string, unknown> | null;
    /** 동적 발주서 추가 항목 답변 {fieldKey: value} */
    customerAnswers?: Record<string, unknown> | null;
    customerSubmissionSnapshot?: unknown;
    /** 발주서 양식(카테고리) — 배지·추가정보 라벨 */
    template?: {
      id: string;
      title: string;
      icon: string | null;
      isDefault?: boolean;
      renderMode?: 'STANDARD' | 'TEMPLATE';
      fields?: Array<{ fieldKey: string; label: string }>;
    } | null;
    createdBy?: { id: string; name: string };
  } | null;
  /** 목록·상세 API — 발주서 고객 첨부 사진 건수 */
  orderFormPhotoCount?: number;
  /** 이 접수가 따르는 발주서 양식 — 접수수정 칸 표시 */
  intakeFormProfile?: import('@shared/inquiryFormProfile').InquiryIntakeFormProfile | null;
  assignments: Array<{
    sortOrder?: number;
    noCrewMembers?: boolean;
    teamLeader: {
      id: string;
      name: string;
      role?: string;
      phone?: string | null;
      externalCompany?: { id: string; name: string } | null;
    };
  }>;
  crewLeaderAssignments?: Array<{
    crewMemberName: string;
    teamLeaderId: string;
    sortOrder?: number;
  }>;
  /** 팀장 해피콜 완료 시각 (ISO) */
  happyCallCompletedAt?: string | null;
  changeLogs?: InquiryChangeLogEntry[];
  /** 인천 주안 기준 직선거리(km) */
  distanceFromJuanKm?: number | null;
  /** 추가 시공 금액이 1원 이상인 기록이 있음 */
  hasExtraWork?: boolean;
  /** 파트너 접수 연계 — 송신·수신 배지용 */
  tenantShare?: TenantInquiryShareMeta | null;
  /** 정보공유(DB 마켓) 판매 상태 */
  dbListing?: import('./dbMarketplace').InquiryDbListingMeta | null;
  /** 정보공유 구매(인계) — 구매 업체 접수 수정 안내 */
  marketplaceHandoffAsBuyer?: {
    sellerTenantName: string;
    buyerTotalFee: number;
  } | null;
  /** 과거 현장 추가 금액(InquiryExtraCharge). 신규 추가결재는 additionalReceipts */
  extraCharges?: Array<{
    id: string;
    description: string;
    amount: number;
    sortOrder?: number;
    createdBy?: { id: string; name: string } | null;
    createdAt?: string;
    updatedAt?: string;
  }>;
  /** 추가결재 — 일반 금액과 분리 · 별도 정산 */
  additionalReceipts?: Array<{
    id: string;
    description: string;
    amount: number;
    settlementChannel?: 'COMPANY_DEPOSIT' | 'FIELD_RECEIVED';
    sortOrder?: number;
    createdBy?: { id: string; name: string } | null;
    createdAt?: string;
    updatedAt?: string;
  }>;
}

/**
 * @param options.lite `false`이면 이전과 동일한 풀 include(발주서 금액·추가정산·긴 본문 필드 포함). 기본 `true`는 목록 전용으로 응답·DB 조인을 줄임.
 */
export async function getSchedule(
  token: string,
  start: string,
  end: string,
  options?: { lite?: boolean }
): Promise<{ items: ScheduleItem[] }> {
  const useLite = options?.lite !== false;
  const q = new URLSearchParams({ start, end });
  if (useLite) q.set('lite', '1');
  const res = await fetch(`${API}/schedule?${q.toString()}`, { headers: headers(token) });
  if (!res.ok) throw new Error('스케줄을 불러올 수 없습니다.');
  return res.json();
}

/** 관리자: 해당일 일정 마감(범위별 잔여 슬롯·TO 조정) */
export async function postScheduleDayClosure(
  token: string,
  date: string,
  scope: 'FULL' | 'MORNING' | 'AFTERNOON' = 'FULL'
): Promise<void> {
  const res = await fetch(`${API}/schedule/closures`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ date, scope }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || '일정 마감 처리에 실패했습니다.');
  }
}

export async function deleteScheduleDayClosure(token: string, date: string): Promise<void> {
  const q = new URLSearchParams({ date }).toString();
  const res = await fetch(`${API}/schedule/closures?${q}`, {
    method: 'DELETE',
    headers: headers(token),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || '일정 마감 해제에 실패했습니다.');
  }
}

export interface DayAvailabilityLeaderRow {
  id: string;
  name: string;
  hasUserDayOff: boolean;
  morningAvailable: boolean;
  afternoonAvailable: boolean;
  note: string | null;
  hasOverride: boolean;
}

export interface DayAvailabilityMemberRow {
  id: string;
  name: string;
  hasTeamMemberDayOff: boolean;
  available: boolean;
  note: string | null;
  hasOverride: boolean;
}

export interface DayAvailabilityResponse {
  date: string;
  closureScope: 'FULL' | 'MORNING' | 'AFTERNOON' | null;
  teamLeaders: DayAvailabilityLeaderRow[];
  teamMembers: DayAvailabilityMemberRow[];
  summary: {
    morningWorkingCount: number;
    afternoonWorkingCount: number;
    crewAvailable: number;
  };
}

export async function getDayAvailability(token: string, date: string): Promise<DayAvailabilityResponse> {
  const q = new URLSearchParams({ date }).toString();
  const res = await fetch(`${API}/schedule/day-availability?${q}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || '가용 인원을 불러올 수 없습니다.');
  }
  return res.json();
}

export async function putDayAvailability(
  token: string,
  payload: {
    date: string;
    leaders: Array<{
      teamLeaderId: string;
      morningAvailable: boolean;
      afternoonAvailable: boolean;
      note?: string | null;
    }>;
    members: Array<{
      teamMemberId: string;
      available: boolean;
      note?: string | null;
    }>;
  }
): Promise<void> {
  const res = await fetch(`${API}/schedule/day-availability`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || '가용 인원 저장에 실패했습니다.');
  }
}

export type ScheduleDayStaffMemoDto = {
  date: string;
  body: string;
  updatedAt: string | null;
  updatedBy: { id: string; name: string } | null;
};

/** 스케줄 접수 검색 결과 (GET /schedule/search) */
export type ScheduleSearchHit = {
  id: string;
  inquiryNumber?: string | null;
  customerName: string;
  nickname?: string | null;
  customerPhone: string;
  address: string;
  addressDetail: string | null;
  preferredDate: string | null;
  preferredTime: string | null;
  status: string;
  scheduleMemo?: string | null;
};

export async function searchScheduleInquiries(
  token: string,
  q: string,
  options?: { limit?: number },
): Promise<{ items: ScheduleSearchHit[] }> {
  const params = new URLSearchParams({ q: q.trim() });
  if (options?.limit != null) params.set('limit', String(options.limit));
  const res = await fetch(`${API}/schedule/search?${params.toString()}`, {
    headers: headers(token),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || '접수 검색에 실패했습니다.');
  }
  return res.json();
}

export async function getScheduleDayStaffMemo(
  token: string,
  date: string,
): Promise<ScheduleDayStaffMemoDto> {
  const q = new URLSearchParams({ date }).toString();
  const res = await fetch(`${API}/schedule/day-memo?${q}`, {
    headers: headers(token),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || '당일 메모를 불러올 수 없습니다.');
  }
  return res.json();
}

export async function putScheduleDayStaffMemo(
  token: string,
  payload: { date: string; body: string },
): Promise<ScheduleDayStaffMemoDto> {
  const res = await fetch(`${API}/schedule/day-memo`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      ...headers(token),
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || '당일 메모 저장에 실패했습니다.');
  }
  return res.json();
}

export type ScheduleStaffNoticeBoardDto = {
  body: string;
  /** 포스트잇 세로 높이(px). 관리자가 저장한 값을 모두 같이 본다. */
  bodyHeightPx: number;
  updatedAt: string | null;
  updatedBy: { id: string; name: string } | null;
};

export async function getScheduleStaffNoticeBoard(token: string): Promise<ScheduleStaffNoticeBoardDto> {
  const res = await fetch(`${API}/schedule/notice-board`, {
    headers: headers(token),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || '공유 메모를 불러올 수 없습니다.');
  }
  return res.json();
}

export async function putScheduleStaffNoticeBoardHeight(
  token: string,
  heightPx: number,
): Promise<ScheduleStaffNoticeBoardDto> {
  const res = await fetch(`${API}/schedule/notice-board/height`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      ...headers(token),
    },
    body: JSON.stringify({ heightPx }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || '공유 메모 높이 저장에 실패했습니다.');
  }
  return res.json();
}

export async function putScheduleStaffNoticeBoard(
  token: string,
  payload: { body: string },
): Promise<ScheduleStaffNoticeBoardDto> {
  const res = await fetch(`${API}/schedule/notice-board`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      ...headers(token),
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || '공유 메모 저장에 실패했습니다.');
  }
  return res.json();
}

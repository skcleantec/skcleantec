import { API } from './apiPrefix';
import { relayCustomerChangeNotice } from './customerChangeNotice';
import type { InquiryIntakeFormProfile, PublishedIntakeTemplateOption } from '@shared/inquiryFormProfile';

export type InquiryIntakeFormProfilePayload = InquiryIntakeFormProfile & {
  publishedTemplates: PublishedIntakeTemplateOption[];
};

function headers(token: string) {
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

export type MarketerOverviewTodayTotals = {
  received: number;
  absent: number;
  hold: number;
  requested: number;
};

export type MarketerOverviewResponse = {
  monthKey: string;
  periodKind: 'month' | 'range';
  periodFrom: string;
  periodTo: string;
  todayYmd: string;
  yesterdayYmd?: string;
  todayTotals: MarketerOverviewTodayTotals;
  marketers: Array<{
    marketerId: string;
    name: string;
    loginId: string;
    role: 'MARKETER' | 'ADMIN';
    monthCount: number;
    todayCount: number;
    monthCollaborationCount: number;
    todayCollaborationCount: number;
    todayAbsentCount: number;
    todayHoldCount: number;
    todayRequestedCount: number;
    /** 기간 전체(취소 포함)·취소·실제(전체 − 취소) — 접수일 기준 */
    periodTotalCount?: number;
    periodCancelCount?: number;
    periodActualCount?: number;
    yesterdayActualCount?: number;
    yesterdayCancelCount?: number;
    todayActualCount?: number;
    todayCancelCount?: number;
  }>;
};

/** 마케터 집계 목록 구분 — 전체(취소 포함)·취소·실제 */
export type MarketerStatsKind = 'all' | 'cancel' | 'actual';

/** 마케터별 이번 달·고른 달·날짜 구간 예약완료(RECEIVED) 건수 — 서비스접수 목록과 동일(접수일 KST) */
export async function getMarketerOverview(
  token: string,
  query?: { month?: string; from?: string; to?: string },
): Promise<MarketerOverviewResponse> {
  const q = new URLSearchParams();
  if (query?.from?.trim() && query?.to?.trim()) {
    q.set('from', query.from.trim());
    q.set('to', query.to.trim());
  } else if (query?.month?.trim()) {
    q.set('month', query.month.trim());
  }
  const suffix = q.toString() ? `?${q}` : '';
  const res = await fetch(`${API}/inquiries/marketer-overview${suffix}`, {
    headers: headers(token),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    const fromServer = typeof body.error === 'string' && body.error.trim() ? body.error.trim() : null;
    if (fromServer) throw new Error(fromServer);
    throw new Error(`마케터별 집계를 불러올 수 없습니다. (HTTP ${res.status})`);
  }
  return res.json() as Promise<MarketerOverviewResponse>;
}

export type MarketerDailyOverviewResponse = {
  marketerId: string;
  marketerName: string;
  monthKey: string;
  daysInMonth: number;
  dailyCounts: number[];
  monthTotal: number;
};

/** 마케터별 월간 일별 예약완료 건수 (접수일 KST, 서비스접수와 동일) */
export async function getMarketerDailyOverview(
  token: string,
  params: { marketerId: string; month: string }
): Promise<MarketerDailyOverviewResponse> {
  const q = new URLSearchParams({
    marketerId: params.marketerId,
    month: params.month,
  });
  const res = await fetch(`${API}/inquiries/marketer-daily-overview?${q}`, {
    headers: headers(token),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    const fromServer = typeof body.error === 'string' && body.error.trim() ? body.error.trim() : null;
    if (fromServer) throw new Error(fromServer);
    throw new Error(`일별 접수 집계를 불러올 수 없습니다. (HTTP ${res.status})`);
  }
  return res.json() as Promise<MarketerDailyOverviewResponse>;
}

export async function getInquiries(
  token: string,
  params?: {
    status?: string;
    search?: string;
    /** 접수일(createdAt) 기준 — today: 당일(KST), all: 제한 없음, month: month(YYYY-MM), day: day(YYYY-MM-DD) */
    datePreset?: 'today' | 'all' | 'month' | 'day';
    month?: string;
    day?: string;
    /** 관리자만: 해당 사용자 기준 접수(또는 발주서 작성자). `__unassigned__`는 미지정만 */
    createdById?: string;
    /** 마케터 일별 집계와 동일 기준(KST 하루). createdById와 함께 사용 */
    marketerStatsDay?: string;
    /** 마케터 기간 집계와 동일 기준(KST 포함). createdById와 함께 사용 */
    marketerStatsFrom?: string;
    marketerStatsTo?: string;
    /** 집계 구분(전체·취소·실제). 비우면 예약완료만 */
    marketerStatsKind?: MarketerStatsKind | '';
    /** 협업 마케터 집계 drill-down — collaborationStatsDay와 함께 */
    collaborationMarketerId?: string;
    collaborationStatsDay?: string;
    collaborationStatsFrom?: string;
    collaborationStatsTo?: string;
    /** 배정 팀장. `__unassigned__`는 미배정만 */
    teamLeaderId?: string;
    /** 영업 브랜드(Operating Company) UUID */
    operatingCompanyId?: string;
    /** 유입 플랫폼(Inquiry.source) — 카탈로그 label과 exact match */
    source?: string;
    /** 예약일(희망일) 월 단위 YYYY-MM, KST */
    scheduleMonth?: string;
    /** 예약일(희망일) 하루 YYYY-MM-DD, KST (scheduleMonth보다 우선) */
    scheduleDay?: string;
    /** 예약일 구간 YYYY-MM-DD, KST (하루·월보다 우선) */
    scheduleFrom?: string;
    scheduleTo?: string;
    /** 관리자: 현장 검수 상태 NONE|IN_PROGRESS|COMPLETED|VOID */
    inspectionStatus?: string;
    fromYmd?: string;
    toYmd?: string;
    kstHour?: number;
    statusEvent?: string;
    limit?: number;
    offset?: number;
    /** 목록 정렬 — 미제출 pin 아래 tier 정렬 (기본 createdAt desc) */
    sortBy?: 'createdAt' | 'preferredDate' | 'status';
    sortDir?: 'asc' | 'desc';
  }
) {
  const q = new URLSearchParams();
  if (params?.status) q.set('status', params.status);
  if (params?.search) q.set('search', params.search);
  if (params?.fromYmd?.trim() && params?.toYmd?.trim()) {
    q.set('fromYmd', params.fromYmd.trim());
    q.set('toYmd', params.toYmd.trim());
  } else if (params?.datePreset) q.set('datePreset', params.datePreset);
  if (params?.month) q.set('month', params.month);
  if (params?.day) q.set('day', params.day);
  if (params?.marketerStatsFrom?.trim() && params?.marketerStatsTo?.trim()) {
    q.set('marketerStatsFrom', params.marketerStatsFrom.trim());
    q.set('marketerStatsTo', params.marketerStatsTo.trim());
  }
  if (params?.collaborationStatsFrom?.trim() && params?.collaborationStatsTo?.trim()) {
    q.set('collaborationStatsFrom', params.collaborationStatsFrom.trim());
    q.set('collaborationStatsTo', params.collaborationStatsTo.trim());
  }
  if (params?.scheduleFrom?.trim() && params?.scheduleTo?.trim()) {
    q.set('scheduleFrom', params.scheduleFrom.trim());
    q.set('scheduleTo', params.scheduleTo.trim());
  }
  if (params?.kstHour != null && params.kstHour >= 0 && params.kstHour <= 23) {
    q.set('kstHour', String(params.kstHour));
  }
  if (params?.statusEvent?.trim()) q.set('statusEvent', params.statusEvent.trim());
  if (params?.limit != null) q.set('limit', String(params.limit));
  if (params?.offset != null) q.set('offset', String(params.offset));
  if (params?.createdById) q.set('createdById', params.createdById);
  if (params?.marketerStatsDay) q.set('marketerStatsDay', params.marketerStatsDay);
  if (params?.marketerStatsKind) q.set('marketerStatsKind', params.marketerStatsKind);
  if (params?.collaborationMarketerId) q.set('collaborationMarketerId', params.collaborationMarketerId);
  if (params?.collaborationStatsDay) q.set('collaborationStatsDay', params.collaborationStatsDay);
  if (params?.teamLeaderId) q.set('teamLeaderId', params.teamLeaderId);
  if (params?.operatingCompanyId) q.set('operatingCompanyId', params.operatingCompanyId);
  if (params?.source?.trim()) q.set('source', params.source.trim());
  if (params?.scheduleMonth) q.set('scheduleMonth', params.scheduleMonth);
  if (params?.scheduleDay) q.set('scheduleDay', params.scheduleDay);
  if (params?.inspectionStatus) q.set('inspectionStatus', params.inspectionStatus);
  if (params?.sortBy) q.set('sortBy', params.sortBy);
  if (params?.sortDir) q.set('sortDir', params.sortDir);
  const qs = q.toString();
  const res = await fetch(`${API}/inquiries${qs ? `?${qs}` : ''}`, {
    headers: headers(token),
  });
  if (!res.ok) throw new Error('문의 목록을 불러올 수 없습니다.');
  return res.json();
}

export async function getInquiryIntakeFormProfile(
  token: string,
  opts?: { inquiryId?: string | null; templateId?: string | null },
): Promise<InquiryIntakeFormProfilePayload> {
  const q = new URLSearchParams();
  const inquiryId = opts?.inquiryId?.trim();
  const templateId = opts?.templateId?.trim();
  if (inquiryId) q.set('inquiryId', inquiryId);
  if (templateId) q.set('templateId', templateId);
  const qs = q.toString();
  const res = await fetch(`${API}/inquiries/intake-form-profile${qs ? `?${qs}` : ''}`, {
    headers: headers(token),
  });
  if (!res.ok) throw new Error('발주서 양식을 불러올 수 없습니다.');
  const data = (await res.json()) as InquiryIntakeFormProfile & {
    publishedTemplates?: PublishedIntakeTemplateOption[];
  };
  return { ...data, publishedTemplates: data.publishedTemplates ?? [] };
}

/** 단일 접수 (목록 항목과 동일 형태) — 딥링크 등 */
export async function getInquiry(token: string, id: string): Promise<Record<string, unknown>> {
  const res = await fetch(`${API}/inquiries/${encodeURIComponent(id)}`, {
    headers: headers(token),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || '문의를 불러올 수 없습니다.');
  }
  return res.json();
}

export async function updateInquiry(
  token: string,
  id: string,
  data: Record<string, unknown>
) {
  const res = await fetch(`${API}/inquiries/${id}`, {
    method: 'PATCH',
    headers: headers(token),
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || '수정에 실패했습니다.');
  }
  const json = await res.json();
  // 고객에게 알릴 변경이면 「변경 알림톡 보낼까요?」 확인창 (CustomerChangeNoticeHost)
  relayCustomerChangeNotice(json);
  return json;
}

/** 고객 선택 전문 시공 옵션 — 표준가·청구가 미리보기 */
export type ProfOptionAmountLinePreview = {
  optionId: string;
  label: string;
  quantity: number;
  standardUnitAmount: number;
  standardAmount: number;
  description: string;
  requiresManualAmount: boolean;
  alreadyApplied: boolean;
  appliedAmount: number | null;
};

export async function getInquiryProfOptionAmountLines(
  token: string,
  inquiryId: string,
): Promise<{ lines: ProfOptionAmountLinePreview[] }> {
  const res = await fetch(
    `${API}/inquiries/${encodeURIComponent(inquiryId)}/prof-option-amount-lines`,
    { headers: headers(token) },
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || '옵션 금액 미리보기에 실패했습니다.');
  }
  return res.json();
}

export type ApplyProfOptionAmountsResult = {
  createdCount: number;
  skippedCount: number;
  unpricedLabels: string[];
  profOptionsAmountReviewPending: boolean;
  profOptionsAmountReviewCompleted: boolean;
  createdAdditionalReceipts: Array<{
    id: string;
    inquiryId: string;
    description: string;
    amount: number;
    settlementChannel: string;
    sortOrder: number;
    createdAt: string;
    updatedAt: string;
    createdBy: { id: string; name: string } | null;
  }>;
};

/** 고객 선택 전문 시공 옵션 단가 → 접수 추가결재 반영 */
export async function applyInquiryProfOptionAmounts(
  token: string,
  inquiryId: string,
  lines?: Array<{ optionId: string; amount: number }>,
): Promise<ApplyProfOptionAmountsResult> {
  const res = await fetch(`${API}/inquiries/${encodeURIComponent(inquiryId)}/apply-prof-option-amounts`, {
    method: 'POST',
    headers: headers(token),
    body: JSON.stringify(lines?.length ? { lines } : {}),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || '옵션 금액 반영에 실패했습니다.');
  }
  return res.json();
}

/** 같은 예약일(KST) 접수 간 자사 팀장 1쌍 교환 — 상세 form과 동일 응답 */
export async function swapInquiryLeaderWithPartner(
  token: string,
  inquiryId: string,
  params: {
    partnerInquiryId: string;
    myLeaderId?: string;
    partnerLeaderId?: string;
  }
): Promise<Record<string, unknown>> {
  const res = await fetch(
    `${API}/inquiries/${encodeURIComponent(inquiryId)}/swap-leader-with-partner`,
    {
      method: 'POST',
      headers: headers(token),
      body: JSON.stringify(params),
    }
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || '팀장 맞바꿈에 실패했습니다.');
  }
  return res.json();
}

/** 같은 예약일(KST) 접수 간 팀원 이름 교환 — 상세 form과 동일 응답 */
export async function swapInquiryCrewWithPartner(
  token: string,
  inquiryId: string,
  params: {
    partnerInquiryId: string;
    myCrewName?: string;
    partnerCrewName?: string;
  }
): Promise<Record<string, unknown>> {
  const res = await fetch(
    `${API}/inquiries/${encodeURIComponent(inquiryId)}/swap-crew-with-partner`,
    {
      method: 'POST',
      headers: headers(token),
      body: JSON.stringify(params),
    }
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || '팀원 맞바꿈에 실패했습니다.');
  }
  return res.json();
}

/** 관리자 전용 — 비밀번호 확인 후 접수 휴지통 이동 */
export async function deleteInquiry(token: string, id: string, password: string): Promise<void> {
  const res = await fetch(`${API}/inquiries/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: headers(token),
    body: JSON.stringify({ password }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error((data as { error?: string }).error || '삭제에 실패했습니다.');
  }
}

/** 관리자 전용 — 접수일(createdAt) KST 해당 일 전체 삭제 */
export async function bulkDeleteInquiriesByDay(
  token: string,
  day: string,
  password: string
): Promise<{ deleted: number }> {
  const res = await fetch(`${API}/inquiries/admin/bulk-delete-by-day`, {
    method: 'POST',
    headers: headers(token),
    body: JSON.stringify({ day, password }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || '삭제에 실패했습니다.');
  }
  return data as { deleted: number };
}

/** 관리자 전용 — 접수일(createdAt) KST 해당 월 전체 삭제 */
export async function bulkDeleteInquiriesByMonth(
  token: string,
  month: string,
  password: string
): Promise<{ deleted: number }> {
  const res = await fetch(`${API}/inquiries/admin/bulk-delete-by-month`, {
    method: 'POST',
    headers: headers(token),
    body: JSON.stringify({ month, password }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || '삭제에 실패했습니다.');
  }
  return data as { deleted: number };
}

export type InquiryNaviDestination = {
  lat: number;
  lng: number;
  name: string;
  address: string;
  tmapAppRoutesUrl?: string | null;
};

/** 우리 업체 접수 현장 좌표 — TMAP 길안내. 배정 불필요 */
export async function postInquiryNaviDestination(
  token: string,
  inquiryId: string,
): Promise<InquiryNaviDestination> {
  const res = await fetch(`${API}/inquiries/${encodeURIComponent(inquiryId)}/navi-destination`, {
    method: 'POST',
    headers: headers(token),
  });
  const body = (await res.json().catch(() => ({}))) as { error?: string } & Partial<InquiryNaviDestination>;
  if (!res.ok) {
    throw new Error(body.error || '현장 위치를 찾지 못했습니다.');
  }
  if (
    typeof body.lat !== 'number' ||
    typeof body.lng !== 'number' ||
    typeof body.name !== 'string' ||
    typeof body.address !== 'string'
  ) {
    throw new Error('현장 위치를 찾지 못했습니다.');
  }
  return {
    lat: body.lat,
    lng: body.lng,
    name: body.name,
    address: body.address,
    tmapAppRoutesUrl: typeof body.tmapAppRoutesUrl === 'string' ? body.tmapAppRoutesUrl : null,
  };
}

export async function createInquiry(token: string, data: Record<string, unknown>) {
  const res = await fetch(`${API}/inquiries`, {
    method: 'POST',
    headers: headers(token),
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || '등록에 실패했습니다.');
  }
  return res.json();
}

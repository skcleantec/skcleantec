import { API } from './apiPrefix';
import type { MarketerAdminLevel } from '@shared/marketerAdminLevel';
import type { UserOperatingCompanySummary } from './operatingCompanies';

function headers(token: string) {
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

export interface UserItem {
  id: string;
  email: string;
  name: string;
  phone: string | null;
  role?: string;
  externalCompanyId?: string | null;
  externalCompanyName?: string | null;
  /** yyyy-mm-dd — 입사일(포함) */
  hireDate?: string | null;
  /** yyyy-mm-dd — 퇴사일(미포함) */
  resignationDate?: string | null;
  /** 팀장만: 본인 휴무일 등록·삭제 허용(관리자 설정) */
  allowSelfDayOffEdit?: boolean;
  /** 팀장만: 현금영수증 발행 허용 */
  cashbillIssueEnabled?: boolean;
  /** 마케터만: NONE | LIMITED(일부) | FULL(전체) */
  marketerAdminLevel?: MarketerAdminLevel;
  /** @deprecated marketerAdminLevel 사용 */
  hasAdminPrivileges?: boolean;
  /** 팀장·마케터·사무직: 월 급여표용 고정 월급(원). 미설정 시 표에서 제외 또는 0 처리는 서버·화면 규칙 따름 */
  payrollMonthlySalary?: number | null;
  /** 팀장·마케터·사무직: 매월 급여 지급일(1–31). 미설정 시 월 급여표에서 말일 등 기본 규칙 */
  payrollPayDay?: number | null;
  /** 고객 대면용 사원증 이미지 URL (관리자 Cloudinary 업로드) */
  staffIdCardUrl?: string | null;
  /** 팀장만: 일반 정산 방식 */
  teamLeaderGeneralSettlementMode?: 'FIXED_PER_JOB_WON' | 'PERCENT_OF_GENERAL_SERVICE_BPS' | null;
  /** 팀장만: 건당 원 또는 일반 서비스 금액 대비 만분율(예 1500=15%) */
  teamLeaderGeneralSettlementValue?: number | null;
  /** 팀장만: 추가결재 정산 시 회사 몫 만분율(0~10000). null이면 운영 기본값으로 해석 가능 */
  teamLeaderAdditionalReceiptCompanyShareBps?: number | null;
  /** 추가 시공 비율(만분율). null이면 따로 계산하지 않음 */
  teamLeaderExtraWorkShareBps?: number | null;
  /** 마케터 추가 시공 수당 비율(만분율). null이면 지급하지 않음 */
  marketerExtraWorkBonusBps?: number | null;
  /** scope=management · 팀장·마케터 */
  operatingCompanies?: UserOperatingCompanySummary[];
  /** 팀장 — 담당 서비스 권역 */
  serviceZones?: Array<{ id: string; name: string }>;
  homeAddress?: string | null;
  homeAddressDetail?: string | null;
  jobsPerDay?: number | null;
  sizePolicy?: 'UNRESTRICTED' | 'ONE_ROOM_ONLY' | 'ONE_AND_TWO' | 'EXCLUDE_ONE_AND_TWO' | null;
}

export type TeamLeaderGeneralSettlementModeApi =
  | 'FIXED_PER_JOB_WON'
  | 'PERCENT_OF_GENERAL_SERVICE_BPS';

/** @deprecated UserItem 사용 */
export type TeamLeader = UserItem;

export type GetUsersOptions = {
  /** 관리자 전용: 재직 필터 없이 전체 활성 목록 */
  scope?: 'management';
  /** 드롭다운용: 해당 KST 날짜에 재직 중인 사람만 (기본: 오늘) */
  employedOn?: string;
  /** scope=management 일 때 — active(기본) | resigned | all */
  employmentStatus?: 'active' | 'resigned' | 'all';
};

export function formatAssignableUserLabel(u: UserItem): string {
  if (u.role === 'EXTERNAL_PARTNER') {
    return u.externalCompanyName
      ? `[타업체] ${u.externalCompanyName} (${u.name})`
      : `[타업체] ${u.name}`;
  }
  if (u.role === 'TEAM_LEADER' && u.operatingCompanies?.length) {
    const primary = u.operatingCompanies.find((oc) => oc.isPrimary) ?? u.operatingCompanies[0];
    if (primary?.name) return `${u.name} · ${primary.name}`;
  }
  return u.name;
}

export type AssignableScheduleUsersResponse = {
  items: UserItem[];
  policy: {
    assignmentMode: 'strict' | 'relaxed';
    teamLeaderListMode: 'own_brands_only' | 'tenant_all_read';
  };
};

/** 스케줄·접수 분배 드롭다운: 팀장 + 타업체 (strict 시 operatingCompanyId 로 팀장 필터) */
export async function getAssignableScheduleUsers(
  token: string,
  opts?: { employedOn?: string; operatingCompanyId?: string; serviceZoneId?: string },
): Promise<AssignableScheduleUsersResponse> {
  const q = new URLSearchParams();
  if (opts?.employedOn) q.set('employedOn', opts.employedOn);
  if (opts?.operatingCompanyId?.trim()) q.set('operatingCompanyId', opts.operatingCompanyId.trim());
  if (opts?.serviceZoneId?.trim()) q.set('serviceZoneId', opts.serviceZoneId.trim());
  const qs = q.toString();
  const res = await fetch(`${API}/users/assignable-schedule${qs ? `?${qs}` : ''}`, {
    headers: headers(token),
  });
  if (!res.ok) throw new Error('배정 가능 목록을 불러올 수 없습니다.');
  return res.json() as Promise<AssignableScheduleUsersResponse>;
}

export async function getUsers(
  token: string,
  role: 'TEAM_LEADER' | 'MARKETER' | 'OFFICE_STAFF' | 'EXTERNAL_PARTNER' | 'ADMIN' = 'TEAM_LEADER',
  opts?: GetUsersOptions
): Promise<UserItem[]> {
  const params = new URLSearchParams({ role });
  if (opts?.scope === 'management') params.set('scope', 'management');
  if (opts?.employedOn) params.set('employedOn', opts.employedOn);
  if (opts?.employmentStatus) params.set('employmentStatus', opts.employmentStatus);
  const res = await fetch(`${API}/users?${params}`, { headers: headers(token) });
  if (!res.ok) throw new Error('목록을 불러올 수 없습니다.');
  return res.json();
}

/** 접수 등록자 선택용 — 활성 마케터 + 업무 관리자(ADMIN). 개발용 team-preview 계정은 서버에서 제외 */
export async function getInquiryCreatorOptions(token: string): Promise<UserItem[]> {
  const [marketers, admins] = await Promise.all([
    getUsers(token, 'MARKETER'),
    getUsers(token, 'ADMIN'),
  ]);
  const byName = (a: UserItem, b: UserItem) => a.name.localeCompare(b.name, 'ko');
  return [...marketers, ...admins].sort(byName);
}

/** @deprecated getUsers 사용 — 팀장 목록은 예약일 기준 재직자만 쓰려면 employedOn 전달 */
export async function getTeamLeaders(token: string, employedOn?: string): Promise<UserItem[]> {
  return getUsers(token, 'TEAM_LEADER', employedOn ? { employedOn } : undefined);
}

export async function createUser(
  token: string,
  data: {
    email: string;
    password: string;
    name: string;
    phone?: string;
    role: 'TEAM_LEADER' | 'MARKETER' | 'OFFICE_STAFF';
    /** 등록 시 선택 — 마케터·팀장 월 급여표 반영 */
    payrollMonthlySalary?: number | null;
    payrollPayDay?: number | null;
    /** 최고 관리자만 — yyyy-mm-dd 또는 빈 문자열로 미설정 */
    hireDate?: string | null;
    /** 팀장만 — 건당 정산·일반 서비스 비율 */
    teamLeaderGeneralSettlementMode?: TeamLeaderGeneralSettlementModeApi | null;
    teamLeaderGeneralSettlementValue?: number | null;
    teamLeaderAdditionalReceiptCompanyShareBps?: number | null;
    /** 추가 시공 비율(만분율). null이면 따로 계산하지 않음 */
    teamLeaderExtraWorkShareBps?: number | null;
    /** 마케터 추가 시공 수당 비율(만분율). null이면 지급하지 않음 */
    marketerExtraWorkBonusBps?: number | null;
    operatingCompanyIds?: string[];
    primaryOperatingCompanyId?: string;
    serviceZoneIds?: string[];
    homeAddress?: string | null;
    homeAddressDetail?: string | null;
    jobsPerDay?: number;
    sizePolicy?: UserItem['sizePolicy'];
  }
): Promise<UserItem> {
  const res = await fetch(`${API}/users`, {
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

/** @deprecated createUser 사용 */
export async function createTeamLeader(
  token: string,
  data: { email: string; password: string; name: string; phone?: string }
): Promise<UserItem> {
  return createUser(token, { ...data, role: 'TEAM_LEADER' });
}

export async function updateUser(
  token: string,
  id: string,
  data: {
    email?: string;
    name?: string;
    phone?: string | null;
    /** 비우면 비밀번호는 그대로 둡니다. */
    password?: string;
    /** 최고 관리자만 — yyyy-mm-dd 또는 빈 문자열로 비움 */
    hireDate?: string | null;
    resignationDate?: string | null;
    allowSelfDayOffEdit?: boolean;
    cashbillIssueEnabled?: boolean;
    marketerAdminLevel?: MarketerAdminLevel;
    hasAdminPrivileges?: boolean;
    payrollMonthlySalary?: number | null;
    payrollPayDay?: number | null;
    teamLeaderGeneralSettlementMode?: TeamLeaderGeneralSettlementModeApi | null;
    teamLeaderGeneralSettlementValue?: number | null;
    teamLeaderAdditionalReceiptCompanyShareBps?: number | null;
    /** 추가 시공 비율(만분율). null이면 따로 계산하지 않음 */
    teamLeaderExtraWorkShareBps?: number | null;
    /** 마케터 추가 시공 수당 비율(만분율). null이면 지급하지 않음 */
    marketerExtraWorkBonusBps?: number | null;
    operatingCompanyIds?: string[];
    primaryOperatingCompanyId?: string;
    serviceZoneIds?: string[];
    homeAddress?: string | null;
    homeAddressDetail?: string | null;
    jobsPerDay?: number;
    sizePolicy?: UserItem['sizePolicy'];
  }
): Promise<UserItem> {
  const res = await fetch(`${API}/users/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: headers(token),
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || '수정에 실패했습니다.');
  }
  return res.json();
}

/** 활성 팀장 전원의 본인 휴무일 등록 허용 일괄 설정 */
export async function bulkSetTeamLeaderAllowSelfDayOffEdit(
  token: string,
  enabled: boolean
): Promise<{ ok: boolean; updated: number }> {
  const res = await fetch(`${API}/users/team-leaders/day-off-self-edit`, {
    method: 'POST',
    headers: headers(token),
    body: JSON.stringify({ enabled }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || '일괄 설정에 실패했습니다.');
  }
  return res.json();
}

export async function getTeamLeaderHouseholdDepositPolicy(
  token: string,
): Promise<{ asTeamIncome: boolean }> {
  const res = await fetch(`${API}/users/team-leaders/household-deposit-policy`, {
    headers: headers(token),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || '설정을 불러올 수 없습니다.');
  }
  return res.json() as Promise<{ asTeamIncome: boolean }>;
}

export async function setTeamLeaderHouseholdDepositPolicy(
  token: string,
  asTeamIncome: boolean,
): Promise<{ ok: boolean; asTeamIncome: boolean }> {
  const res = await fetch(`${API}/users/team-leaders/household-deposit-policy`, {
    method: 'POST',
    headers: headers(token),
    body: JSON.stringify({ asTeamIncome }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || '저장에 실패했습니다.');
  }
  return res.json() as Promise<{ ok: boolean; asTeamIncome: boolean }>;
}

export async function deleteUser(token: string, id: string): Promise<void> {
  const res = await fetch(`${API}/users/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: headers(token),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || '삭제에 실패했습니다.');
  }
}

/** 관리자: 팀장·마케터 사원증 이미지 업로드 */
export async function uploadUserStaffIdCard(
  token: string,
  userId: string,
  file: File
): Promise<{ staffIdCardUrl: string }> {
  const fd = new FormData();
  fd.append('image', file);
  const res = await fetch(`${API}/users/${encodeURIComponent(userId)}/staff-id-card`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: fd,
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || `업로드에 실패했습니다. (HTTP ${res.status})`);
  }
  const data = (await res.json().catch(() => null)) as { staffIdCardUrl?: string } | null;
  if (!data?.staffIdCardUrl) {
    throw new Error('업로드 응답이 올바르지 않습니다.');
  }
  return { staffIdCardUrl: data.staffIdCardUrl };
}

/** 관리자: 팀장·마케터 사원증 이미지 삭제 */
export async function deleteUserStaffIdCard(token: string, userId: string): Promise<void> {
  const res = await fetch(`${API}/users/${encodeURIComponent(userId)}/staff-id-card`, {
    method: 'DELETE',
    headers: headers(token),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || '삭제에 실패했습니다.');
  }
}

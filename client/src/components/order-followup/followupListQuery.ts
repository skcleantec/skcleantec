import type { OrderFollowupDatePreset, OrderFollowupItem } from '../../api/orderFollowups';
import { listOrderFollowups } from '../../api/orderFollowups';
import type { OrderFollowupStatus } from '../../constants/orderFollowupStatus';

export type FollowupListDateBasis = 'createdAt' | 'preferredMoveIn';
/** 'all' 업체 전체 · 'work' 지금 작업 브랜드 · 그 밖의 값은 특정 브랜드 id */
export type FollowupBrandScope = 'all' | 'work' | (string & {});
/** 유입 플랫폼 — '' 전체 */
export type FollowupPlatform = '' | 'soomgo' | 'miso';

export type FollowupListFilterState = {
  listDateBasis: FollowupListDateBasis;
  datePreset: OrderFollowupDatePreset;
  dateMonthKey: string;
  dateDayKey: string;
  filterStatus: OrderFollowupStatus | '';
  filterCustomerName: string;
  filterGoldDbOnly: boolean;
  filterHotOnly: boolean;
  hotUserId: string;
  brandScope: FollowupBrandScope;
  phoneLock: boolean;
  /** 유입 플랫폼(숨고·미소) — 접수 전 부재·보류의 유입경로 또는 연결 접수의 유입경로 */
  platform?: FollowupPlatform;
  /** 같은 브랜드로 이미 예약 확정된 고객도 보이기 (기본은 숨김) */
  showBooked?: boolean;
};

export type FollowupListQueryOpts = {
  filters: FollowupListFilterState;
  operatingCompanyId?: string | null;
  crmPhone?: string;
  listPage: number;
  listPageSize: number;
  /** 관리자만 다른 마케터 가망 목록 */
  allowHotUser?: boolean;
};

type ListOrderFollowupsOpts = NonNullable<Parameters<typeof listOrderFollowups>[1]>;

/** 관리 부재·보류 · CRM 드로어 공통 — listOrderFollowups opts */
export function buildFollowupListQuery(opts: FollowupListQueryOpts): ListOrderFollowupsOpts {
  const { filters, operatingCompanyId, crmPhone, listPage, listPageSize, allowHotUser } = opts;
  const phoneDigits = (crmPhone ?? '').replace(/\D/g, '');
  const usePhone = filters.phoneLock && phoneDigits.length >= 4;

  const query: ListOrderFollowupsOpts = {
    status: filters.filterStatus || undefined,
    customerName: filters.filterCustomerName.trim() || undefined,
    goldDbOnly: filters.filterGoldDbOnly || undefined,
    hotOnly: filters.filterHotOnly || undefined,
    hotUserId: filters.filterHotOnly && allowHotUser ? filters.hotUserId || undefined : undefined,
    limit: listPageSize,
    offset: (listPage - 1) * listPageSize,
    includeBooked: filters.showBooked || undefined,
    // 「이미 접수된 고객일 수 있음」 줄은 맨 위로 모아 한 번에 정리하게
    suspectFirst: true,
  };
  if (filters.platform) query.platform = filters.platform;

  if (filters.brandScope === 'work') {
    if (operatingCompanyId?.trim()) query.operatingCompanyId = operatingCompanyId.trim();
  } else if (filters.brandScope && filters.brandScope !== 'all') {
    query.operatingCompanyId = filters.brandScope;
  }

  if (usePhone) {
    query.phone = phoneDigits;
    query.datePreset = 'all';
  } else if (filters.datePreset !== 'all') {
    if (filters.listDateBasis === 'preferredMoveIn') {
      query.preferredDatePreset = filters.datePreset;
      if (filters.datePreset === 'month') query.preferredMonth = filters.dateMonthKey;
      if (filters.datePreset === 'day') query.preferredDay = filters.dateDayKey;
    } else {
      query.datePreset = filters.datePreset;
      if (filters.datePreset === 'month') query.month = filters.dateMonthKey;
      if (filters.datePreset === 'day') query.day = filters.dateDayKey;
    }
  }

  return query;
}

export function followupListFilterKey(filters: FollowupListFilterState): string {
  return JSON.stringify(filters);
}

export function followupListQueryKey(
  filters: FollowupListFilterState,
  listPage: number,
  listPageSize: number,
): string {
  return `${followupListFilterKey(filters)}\0${listPage}\0${listPageSize}`;
}

export type FollowupListQueryResult = { items: OrderFollowupItem[]; total: number };

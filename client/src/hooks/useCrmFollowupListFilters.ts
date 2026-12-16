import { useCallback, useMemo, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { OrderFollowupDatePreset } from '../api/orderFollowups';
import type { OrderFollowupStatus } from '../constants/orderFollowupStatus';
import {
  type FollowupBrandScope,
  type FollowupListDateBasis,
  type FollowupListFilterState,
  type FollowupPlatform,
  followupListFilterKey,
} from '../components/order-followup/followupListQuery';
import { kstTodayYmd } from '../utils/dateFormat';
import { usePaginatedListQuery } from './usePaginatedListQuery';

const VALID_STATUS = new Set<OrderFollowupStatus>(['REQUESTED', 'ABSENT', 'ON_HOLD', 'CHAT', 'CONSULT_DONE']);

function parseDateBasis(raw: string | null): FollowupListDateBasis {
  return raw === 'preferredMoveIn' ? 'preferredMoveIn' : 'createdAt';
}

function parseDatePreset(raw: string | null): OrderFollowupDatePreset {
  if (raw === 'all' || raw === 'month' || raw === 'day') return raw;
  return 'today';
}

function parseBrandScope(raw: string | null): FollowupBrandScope {
  const v = raw?.trim() ?? '';
  if (!v || v === 'all') return 'all';
  return v;
}

function parsePlatform(raw: string | null): FollowupPlatform {
  return raw === 'soomgo' || raw === 'miso' ? raw : '';
}

function parseStatus(raw: string | null): OrderFollowupStatus | '' {
  if (raw && VALID_STATUS.has(raw as OrderFollowupStatus)) return raw as OrderFollowupStatus;
  return '';
}

export function parseCrmFollowupListFilters(searchParams: URLSearchParams): FollowupListFilterState {
  const today = kstTodayYmd();
  return {
    listDateBasis: parseDateBasis(searchParams.get('fuDateBasis')),
    datePreset: parseDatePreset(searchParams.get('fuDatePreset')),
    dateMonthKey: searchParams.get('fuMonth')?.trim() || today.slice(0, 7),
    dateDayKey: searchParams.get('fuDay')?.trim() || today,
    filterStatus: parseStatus(searchParams.get('fuStatus')),
    filterCustomerName: searchParams.get('fuCustomerName')?.trim() ?? '',
    filterGoldDbOnly: searchParams.get('fuGoldDb') === '1',
    filterHotOnly: searchParams.get('fuHot') === '1',
    hotUserId: searchParams.get('fuHotUser')?.trim() ?? '',
    brandScope: parseBrandScope(searchParams.get('fuBrand')),
    phoneLock: searchParams.get('fuPhoneLock') === '1',
    platform: parsePlatform(searchParams.get('fuPlatform')),
    showBooked: searchParams.get('fuBooked') === '1',
  };
}

function writeCrmFollowupListFilters(next: URLSearchParams, filters: FollowupListFilterState) {
  if (filters.listDateBasis === 'createdAt') next.delete('fuDateBasis');
  else next.set('fuDateBasis', filters.listDateBasis);

  if (filters.datePreset === 'today') next.delete('fuDatePreset');
  else next.set('fuDatePreset', filters.datePreset);

  if (filters.datePreset === 'month') next.set('fuMonth', filters.dateMonthKey);
  else next.delete('fuMonth');

  if (filters.datePreset === 'day') next.set('fuDay', filters.dateDayKey);
  else next.delete('fuDay');

  if (filters.filterStatus) next.set('fuStatus', filters.filterStatus);
  else next.delete('fuStatus');

  if (filters.filterCustomerName.trim()) next.set('fuCustomerName', filters.filterCustomerName.trim());
  else next.delete('fuCustomerName');

  if (filters.filterGoldDbOnly) next.set('fuGoldDb', '1');
  else next.delete('fuGoldDb');

  if (filters.filterHotOnly) next.set('fuHot', '1');
  else next.delete('fuHot');

  if (filters.showBooked) next.set('fuBooked', '1');
  else next.delete('fuBooked');

  if (filters.filterHotOnly && filters.hotUserId) next.set('fuHotUser', filters.hotUserId);
  else next.delete('fuHotUser');

  if (filters.brandScope && filters.brandScope !== 'all') next.set('fuBrand', filters.brandScope);
  else next.delete('fuBrand');

  if (filters.phoneLock) next.set('fuPhoneLock', '1');
  else next.delete('fuPhoneLock');

  if (filters.platform) next.set('fuPlatform', filters.platform);
  else next.delete('fuPlatform');
}

/** CRM 부재·보류 드로어 — 필터 state ↔ URL (`fu*`) + 페이지네이션 */
export function useCrmFollowupListFilters() {
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = useMemo(() => parseCrmFollowupListFilters(searchParams), [searchParams]);
  const listFilterKey = useMemo(() => followupListFilterKey(filters), [filters]);

  const pagination = usePaginatedListQuery(listFilterKey);

  /** 한 번 클릭에 두 가지를 바꾸면(예: 전체 + 골드DB 끄기) 주소 변경이 서로 덮어쓴다 — 같은 순간의 변경은 모아서 한 번에 쓴다 */
  const pendingPatchRef = useRef<Partial<FollowupListFilterState> | null>(null);
  const patchFilters = useCallback(
    (patch: Partial<FollowupListFilterState>) => {
      const scheduled = pendingPatchRef.current !== null;
      pendingPatchRef.current = { ...(pendingPatchRef.current ?? {}), ...patch };
      if (scheduled) return;
      queueMicrotask(() => {
        const merged = pendingPatchRef.current ?? {};
        pendingPatchRef.current = null;
        setSearchParams(
          (prev) => {
            const next = new URLSearchParams(prev);
            writeCrmFollowupListFilters(next, { ...parseCrmFollowupListFilters(prev), ...merged });
            next.delete('page');
            return next;
          },
          { replace: true },
        );
      });
    },
    [setSearchParams],
  );

  return {
    filters,
    patchFilters,
    ...pagination,
  };
}

import { useMemo, useState } from 'react';
import type { OrderFollowupDatePreset } from '../../api/orderFollowups';
import { ORDER_FOLLOWUP_STATUS_LABEL, type OrderFollowupStatus } from '../../constants/orderFollowupStatus';
import { YearMonthSelect, YmdSelect } from '../ui/DateQuerySelects';
import { HotFilterChip } from '../ui/FollowupHotMarkUi';
import { ListPaginationBar } from '../ui/ListPaginationBar';
import { SelectWithChevron } from '../ui/SelectWithChevron';
import type { InquiryListPageSize } from '../../utils/listPagination';
import type { FollowupBrandScope, FollowupListDateBasis, FollowupListFilterState, FollowupPlatform } from './followupListQuery';

const STATUS_CHIPS = [
  { value: '' as const, label: '전체' },
  // CRM 「처리 구분」과 같은 순서
  { value: 'ABSENT' as const, label: ORDER_FOLLOWUP_STATUS_LABEL.ABSENT },
  { value: 'ON_HOLD' as const, label: ORDER_FOLLOWUP_STATUS_LABEL.ON_HOLD },
  { value: 'REQUESTED' as const, label: ORDER_FOLLOWUP_STATUS_LABEL.REQUESTED },
  { value: 'CHAT' as const, label: `💬 ${ORDER_FOLLOWUP_STATUS_LABEL.CHAT}` },
  { value: 'CONSULT_DONE' as const, label: `✓ ${ORDER_FOLLOWUP_STATUS_LABEL.CONSULT_DONE}` },
];

export type FollowupBrandOption = { id: string; name: string };

function followupFilterSummary(filters: FollowupListFilterState, brandOptions: FollowupBrandOption[]): string {
  const parts: string[] = [];
  parts.push(filters.listDateBasis === 'preferredMoveIn' ? '희망일' : '등록일');
  if (filters.datePreset === 'today') parts.push('오늘');
  else if (filters.datePreset === 'all') parts.push('전체');
  else if (filters.datePreset === 'month') parts.push(`월별 ${filters.dateMonthKey}`);
  else if (filters.datePreset === 'day') parts.push(`일별 ${filters.dateDayKey}`);
  if (filters.brandScope === 'work') parts.push('작업 브랜드');
  else if (filters.brandScope && filters.brandScope !== 'all') {
    parts.push(brandOptions.find((b) => b.id === filters.brandScope)?.name ?? '브랜드');
  }
  if (filters.phoneLock) parts.push('CRM 연락처');
  if (filters.platform) parts.push(filters.platform === 'soomgo' ? '숨고' : '미소');
  if (filters.filterStatus) parts.push(ORDER_FOLLOWUP_STATUS_LABEL[filters.filterStatus]);
  if (filters.filterGoldDbOnly) parts.push('골드DB');
  if (filters.showBooked) parts.push('예약 고객 포함');
  if (filters.filterHotOnly) parts.push('내 가망');
  if (filters.filterCustomerName.trim()) parts.push(`「${filters.filterCustomerName.trim()}」`);
  return parts.join(' · ');
}

export function FollowupListFilters({
  compact = false,
  filters,
  listDateBasis,
  onListDateBasisChange,
  datePreset,
  onDatePresetChange,
  dateMonthKey,
  onDateMonthKeyChange,
  dateDayKey,
  onDateDayKeyChange,
  filterStatus,
  onFilterStatusChange,
  filterCustomerName,
  onFilterCustomerNameChange,
  filterGoldDbOnly,
  onFilterGoldDbOnlyChange,
  showBooked = false,
  onShowBookedChange,
  hiddenBookedCount = 0,
  filterHotOnly = false,
  hotCount = 0,
  onFilterHotOnlyChange,
  hotUserId = '',
  onHotUserIdChange,
  hotUserOptions = [],
  brandScope,
  onBrandScopeChange,
  showBrandScope = false,
  brandOptions = [],
  phoneLock,
  onPhoneLockChange,
  platform = '',
  onPlatformChange,
  crmPhoneAvailable = false,
  listPage,
  listPageSize,
  total,
  onPageChange,
  onPageSizeChange,
  defaultCollapsed = true,
}: {
  compact?: boolean;
  filters: FollowupListFilterState;
  listDateBasis: FollowupListDateBasis;
  onListDateBasisChange: (v: FollowupListDateBasis) => void;
  datePreset: OrderFollowupDatePreset;
  onDatePresetChange: (v: OrderFollowupDatePreset) => void;
  dateMonthKey: string;
  onDateMonthKeyChange: (v: string) => void;
  dateDayKey: string;
  onDateDayKeyChange: (v: string) => void;
  filterStatus: OrderFollowupStatus | '';
  onFilterStatusChange: (v: OrderFollowupStatus | '') => void;
  filterCustomerName: string;
  onFilterCustomerNameChange: (v: string) => void;
  filterGoldDbOnly: boolean;
  onFilterGoldDbOnlyChange: (v: boolean) => void;
  /** 같은 브랜드 예약 확정 고객(기본 숨김)을 보일지 */
  showBooked?: boolean;
  onShowBookedChange?: (v: boolean) => void;
  /** 이번 페이지에서 숨긴 예약 확정 고객 수 */
  hiddenBookedCount?: number;
  filterHotOnly?: boolean;
  hotCount?: number;
  onFilterHotOnlyChange?: (v: boolean) => void;
  hotUserId?: string;
  onHotUserIdChange?: (v: string) => void;
  hotUserOptions?: { id: string; name: string }[];
  brandScope: FollowupBrandScope;
  onBrandScopeChange: (v: FollowupBrandScope) => void;
  showBrandScope?: boolean;
  /** 브랜드가 2개 이상이면 브랜드마다 버튼을 보여 준다 */
  brandOptions?: FollowupBrandOption[];
  phoneLock: boolean;
  onPhoneLockChange: (v: boolean) => void;
  /** 유입 플랫폼 드롭다운 — 넘기면 보인다 */
  platform?: FollowupPlatform;
  onPlatformChange?: (v: FollowupPlatform) => void;
  crmPhoneAvailable?: boolean;
  listPage: number;
  listPageSize: InquiryListPageSize;
  total: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: InquiryListPageSize) => void;
  defaultCollapsed?: boolean;
}) {
  const [expanded, setExpanded] = useState(!defaultCollapsed);
  const summary = useMemo(() => followupFilterSummary(filters, brandOptions), [filters, brandOptions]);

  const segBtn = (active: boolean) =>
    `rounded-md px-2 py-0.5 text-[11px] font-semibold transition-all ${
      active ? 'bg-slate-800 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-50'
    }`;

  const chipBtn = (active: boolean) =>
    `rounded-full border px-2 py-0.5 text-[11px] font-semibold touch-manipulation transition-all ${
      active
        ? 'border-slate-800 bg-slate-900 text-white'
        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
    }`;

  return (
    <div className={`rounded-xl border border-slate-200/80 bg-slate-50/60 ${compact ? 'p-1.5' : 'p-3'}`}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
          aria-expanded={expanded}
        >
          <span className="text-slate-400" aria-hidden>
            {expanded ? '▼' : '▶'}
          </span>
          필터
        </button>
        {!expanded ? (
          <span className="min-w-0 flex-1 truncate text-[11px] text-slate-600" title={summary}>
            {summary}
          </span>
        ) : null}
        <div className={expanded ? 'ml-auto' : ''}>
          <ListPaginationBar
            mode="summary"
            page={listPage}
            pageSize={listPageSize}
            total={total}
            onPageChange={onPageChange}
            onPageSizeChange={onPageSizeChange}
          />
        </div>
      </div>

      {expanded ? (
        <div className="mt-1.5 space-y-1.5 border-t border-slate-200/60 pt-1.5">
          <div className="flex flex-wrap items-center gap-1 min-w-0">
            <div className="inline-flex shrink-0 rounded-lg border border-slate-200 overflow-hidden bg-white p-0.5">
              <button type="button" onClick={() => onListDateBasisChange('createdAt')} className={segBtn(listDateBasis === 'createdAt')}>
                등록일
              </button>
              <button type="button" onClick={() => onListDateBasisChange('preferredMoveIn')} className={segBtn(listDateBasis === 'preferredMoveIn')}>
                희망일
              </button>
            </div>
            <div className="inline-flex shrink-0 rounded-lg border border-slate-200 overflow-hidden bg-white p-0.5">
              {(['today', 'all', 'month', 'day'] as const).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  disabled={phoneLock}
                  onClick={() => {
                    onDatePresetChange(preset);
                    if (preset === 'all') onFilterGoldDbOnlyChange(false);
                  }}
                  className={`${segBtn(datePreset === preset)} disabled:opacity-40`}
                >
                  {preset === 'today' ? '오늘' : preset === 'all' ? '전체' : preset === 'month' ? '월별' : '일별'}
                </button>
              ))}
            </div>
            {datePreset === 'month' ? (
              <YearMonthSelect value={dateMonthKey} onChange={onDateMonthKeyChange} idPrefix="crm-fu-month" className="items-center" />
            ) : null}
            {datePreset === 'day' ? (
              <YmdSelect value={dateDayKey} onChange={onDateDayKeyChange} idPrefix="crm-fu-day" className="items-center" />
            ) : null}
            {showBrandScope && brandOptions.length >= 2 ? (
              <div className="inline-flex shrink-0 flex-wrap rounded-lg border border-slate-200 overflow-hidden bg-white p-0.5">
                <button type="button" onClick={() => onBrandScopeChange('all')} className={segBtn(brandScope === 'all')}>
                  전체 브랜드
                </button>
                {brandOptions.map((b) => (
                  <button key={b.id} type="button" onClick={() => onBrandScopeChange(b.id)} className={segBtn(brandScope === b.id)}>
                    {b.name}
                  </button>
                ))}
              </div>
            ) : showBrandScope && brandOptions.length === 0 ? (
              <div className="inline-flex shrink-0 rounded-lg border border-slate-200 overflow-hidden bg-white p-0.5">
                <button type="button" onClick={() => onBrandScopeChange('all')} className={segBtn(brandScope === 'all')}>
                  업체 전체
                </button>
                <button type="button" onClick={() => onBrandScopeChange('work')} className={segBtn(brandScope === 'work')}>
                  작업 브랜드
                </button>
              </div>
            ) : null}
            {crmPhoneAvailable ? (
              <button
                type="button"
                onClick={() => onPhoneLockChange(!phoneLock)}
                className={`${chipBtn(phoneLock)} border-sky-200 ${
                  phoneLock ? 'bg-sky-700 text-white border-sky-700' : 'text-sky-800 hover:bg-sky-50'
                }`}
              >
                CRM 연락처만
              </button>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-1 min-w-0">
            {onPlatformChange ? (
              <SelectWithChevron
                aria-label="유입 플랫폼"
                value={platform}
                onChange={(event) => onPlatformChange(event.target.value as FollowupPlatform)}
                className={`h-7 rounded-lg border px-2 text-[12px] ${
                  platform ? 'border-slate-900 bg-slate-900 font-semibold text-white' : 'border-slate-200 bg-white text-slate-800'
                }`}
                wrapperClassName="w-28 shrink-0"
              >
                <option value="">전체 플랫폼</option>
                <option value="soomgo">숨고</option>
                <option value="miso">미소</option>
              </SelectWithChevron>
            ) : null}
            <input
              type="text"
              value={filterCustomerName}
              onChange={(e) => onFilterCustomerNameChange(e.target.value)}
              placeholder="고객명 검색"
              className="min-w-[8rem] flex-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[12px] text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
            />
            {filterCustomerName.trim() ? (
              <button
                type="button"
                onClick={() => onFilterCustomerNameChange('')}
                className="shrink-0 rounded-md border border-slate-200 bg-white px-1.5 py-1 text-[11px] text-slate-600 hover:bg-slate-50"
              >
                초기화
              </button>
            ) : null}
            {onFilterHotOnlyChange ? (
              <HotFilterChip active={filterHotOnly} count={hotCount} onClick={() => onFilterHotOnlyChange(!filterHotOnly)} />
            ) : null}
            {filterHotOnly && hotUserOptions.length > 0 && onHotUserIdChange ? (
              <SelectWithChevron
                aria-label="마케터 선택"
                value={hotUserId}
                onChange={(event) => onHotUserIdChange(event.target.value)}
                className="h-7 rounded-lg border border-slate-200 bg-white px-2 text-fluid-2xs text-slate-800"
                wrapperClassName="w-36"
              >
                <option value="">내 가망</option>
                {hotUserOptions.map((user) => (
                  <option key={user.id} value={user.id}>
                    {user.name}
                  </option>
                ))}
              </SelectWithChevron>
            ) : null}
            <button
              type="button"
              onClick={() => onFilterGoldDbOnlyChange(!filterGoldDbOnly)}
              className={`${chipBtn(filterGoldDbOnly)} ${
                filterGoldDbOnly
                  ? 'border-amber-500 bg-amber-50 text-amber-800'
                  : 'border-amber-200 text-amber-700 hover:bg-amber-50'
              }`}
            >
              골드DB만
            </button>
            {onShowBookedChange ? (
              <button
                type="button"
                onClick={() => onShowBookedChange(!showBooked)}
                title={showBooked ? '같은 브랜드로 이미 예약 확정된 고객도 보이는 중' : '같은 브랜드로 이미 예약 확정된 고객은 숨겨요 (누르면 보임)'}
                className={`${chipBtn(showBooked)} ${
                  showBooked
                    ? 'border-rose-400 bg-rose-50 text-rose-800'
                    : 'border-slate-200 text-slate-500 hover:bg-slate-50'
                }`}
              >
                {showBooked ? '예약 고객 보는 중' : '예약 고객 숨김'}
                {!showBooked && hiddenBookedCount > 0 ? (
                  <span className="ml-1 rounded-full bg-rose-100 px-1.5 text-[10px] font-bold text-rose-700">{hiddenBookedCount}</span>
                ) : null}
              </button>
            ) : null}
            {STATUS_CHIPS.map((c) => (
              <button
                key={String(c.value)}
                type="button"
                onClick={() => {
                  const next = c.value === filterStatus && c.value !== '' ? '' : c.value;
                  onFilterStatusChange(next);
                  if (next === '') onFilterGoldDbOnlyChange(false);
                }}
                className={chipBtn((c.value === '' && filterStatus === '') || c.value === filterStatus)}
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

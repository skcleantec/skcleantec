import { useState, useEffect, useCallback, useMemo, useRef, useLayoutEffect, Fragment, type ReactNode } from 'react';
import { useTenantPropertyTypeOptions } from '../../hooks/useTenantPropertyTypeOptions';
import { useStaffAppScrollPreserve } from '../../hooks/useStaffAppScrollPreserve';
import { useModalScrollKeyboardAvoidance } from '../../hooks/useMobileInputVisibility';
import { beginListRefresh, shouldShowListBlockingLoading } from '../../utils/listRefreshDisplay';
import {
  sortInquiryListRows,
  parseInquiryListSortQuery,
  defaultInquiryListSortDir,
  DEFAULT_INQUIRY_LIST_SORT,
  inquiryListSortTier,
  type InquiryListSortField,
  type InquiryListSortOptions,
} from '@shared/inquiryListSort';
import {
  inquiryListPinTierStyle,
  inquiryListRowUsesHappyCallTone,
  INQUIRY_LIST_PIN_TIER_LABELS,
} from '../../utils/inquiryListPinTierStyle';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { createPortal, flushSync } from 'react-dom';
import {
  getInquiries,
  getInquiry,
  getInquiryIntakeFormProfile,
  getMarketerOverview,
  updateInquiry,
  deleteInquiry,
  type MarketerOverviewResponse,
  type MarketerStatsKind,
} from '../../api/inquiries';
import type { InquiryIntakeFormProfile } from '@shared/inquiryFormProfile';
import { getScheduleStats, type ScheduleStatsByDate } from '../../api/dayoffs';
import {
  forceMatchOrderFormToInquiry,
  getForceMatchOrderFormCandidates,
  type ForceMatchOrderFormCandidate,
} from '../../api/orderform';
import { InquiryDayRangeFields } from '../../components/admin/InquiryDayRangeFields';
import { formatInquiryDaySpan, isInquiryYmd, normalizeInquiryDayRange } from '../../utils/inquiryDayRange';
import { InquiryQuickPasteTriggerButton } from '../../components/inquiry/InquiryQuickPasteTriggerButton';
import { InquiryRegisterMenu } from '../../components/inquiry/InquiryRegisterMenu';
import { ScheduleQuickPasteModal } from '../../components/schedule/ScheduleQuickPasteModal';
import { ScheduleInquiryDetailModal } from '../../components/admin/ScheduleInquiryDetailModal';
import { InquiryCustomerCallButton } from '../../components/admin/InquiryCustomerCallButton';
import { InquiryHelpModal } from '../../components/admin/inquiry-help/InquiryHelpModal';
import { InquiryHelpTrigger } from '../../components/admin/inquiry-help/InquiryHelpTrigger';
import { PageTitleWithFavorite } from '../../components/layout/NavFavoritePageTitle';
import { AdminInquiriesMobileInlineMenuButton } from '../../components/layout/AdminInquiriesMobileSubNav';
import { listServiceZones, type ServiceZoneItem } from '../../api/serviceZones';
import { getUserCustomCalendars, type UserCustomCalendarItem } from '../../api/userCustomCalendars';
import { CustomerNameWithInternalTone } from '../../components/admin/CustomerNameWithInternalTone';
import { InternalCustomerToneRadio } from '../../components/admin/InternalCustomerToneRadio';
import {
  ProfOptionsAmountReviewBadge,
  ProfOptionsAmountReviewCompletedBadge,
} from '../../components/inquiry/ProfOptionsAmountReviewNotice';
import {
  DEFAULT_INTERNAL_CUSTOMER_TONE,
  normalizeInternalCustomerTone,
  type InternalCustomerTone,
} from '../../constants/internalCustomerTone';
import { OperatingCompanyBadge } from '../../components/admin/OperatingCompanyBadge';
import { ReceiptIssuedBadges, inquiryHasIssuedCashbill, inquiryHasIssuedTaxInvoice } from '../../components/cashbill/CashbillDoneMark';
import { TenantInquiryShareBadge } from '../../components/admin/TenantInquiryShareBadge';
import { isActiveNativePartnerShareSource } from '../../utils/tenantShareSettlement';
import { externalTransferFeeForInquiryPatch } from '../../utils/inquiryPatchExternalFee';
import {
  MSG_PARTNER_SHARE_BLOCKS_EXTERNAL,
  partnerShareBlocksExternal,
} from '../../utils/inquiryExternalPartnerShareMutex';
import { InquiryDbMarketplaceBadge } from '../../components/admin/InquiryDbMarketplaceBadge';
import type { OrderFormListSnapshot } from '@shared/orderFormListSnapshot';
import { listOperatingCompanies, type OperatingCompanyItem } from '../../api/operatingCompanies';
import { assignDistinctBrandColors } from '../../utils/operatingCompanyBadgeColors';
import { InquiryListDisplaySettingsModal } from '../../components/admin/inquiries/InquiryListDisplaySettingsModal';
import { fetchInquiryListDisplay, saveInquiryListDisplay } from '../../api/inquiryListDisplay';
import {
  DEFAULT_INQUIRY_LIST_DISPLAY,
  matchInquiryRegionRule,
  normalizeInquiryColumnOrder,
  type InquiryListDisplaySettings,
} from '@shared/inquiryListDisplay';
import { amountTextClass, regionRowBg, regionTextClass, sourceChipClass } from '../../utils/inquiryListHighlight';
import { listInquiryLeadSources } from '../../api/inquiryLeadSources';
import { PreferredDateCalendarModal } from '../../components/admin/PreferredDateCalendarModal';
import {
  InquiryListFieldQuickEditModal,
  type InquiryListQuickEditField,
} from '../../components/admin/InquiryListFieldQuickEditModal';
import { InquiryListSortTh } from '../../components/admin/InquiryListSortTh';
import { AdminListIntakeModal, type AdminListIntakeResult } from '../../components/admin/AdminListIntakeModal';
import { ModalCloseButton } from '../../components/admin/ModalCloseButton';
import { MarketerDailyInquiryModal } from '../../components/admin/MarketerDailyInquiryModal';
import { ConfirmPasswordModal } from '../../components/admin/ConfirmPasswordModal';
import { SyncHorizontalScroll } from '../../components/ui/SyncHorizontalScroll';
import { HelpTooltip } from '../../components/ui/HelpTooltip';
import { YearMonthSelect, YmdSelect } from '../../components/ui/DateQuerySelects';
import {
  formatAssignableUserLabel,
  getAssignableScheduleUsers,
  getInquiryCreatorOptions,
  type UserItem,
} from '../../api/users';
import { formatStaffAttributionLabel } from '@shared/staffAttributionLabel';
import { resolveMarketerOperationalAdminFromMe, hasStaffPermission, canDeleteInquiryFromMe } from '../../utils/staffAdminAccess';
import { getToken } from '../../stores/auth';
import { toast } from '../../components/ui/Toast';
import { useAdminStaffSession } from '../../hooks/useAdminStaffSession';
import { useDebouncedCallback } from '../../utils/debounceCallback';
import { useStaffTenantSlugForLinks } from '../../hooks/useStaffTenantSlugForLinks';
import { useOrderFormBrandCustomerLinkConfigs } from '../../hooks/useOrderFormBrandCustomerLinkConfigs';
import { useProfessionalOptionsCatalog } from '../../hooks/useProfessionalOptionsCatalog';
import { InquiryMarketerDailyButton } from '../../components/inquiries/inquiriesUiParts';
import { Button } from '../../components/ui/Button';
import { OneRoomKindSticker, TwoRoomSticker } from '../../components/ui/PropertyTypeSticker';
import { OneRoomStructureChips } from '../../components/ui/OneRoomStructureChips';
import { nextOneTwoRoomFields, parseOneTwoRoomKind } from '../../components/admin/inquiry-edit/oneTwoRoomKind';
import { confirmDialog } from '../../components/ui/Toast';
import { ActiveFilters, FilterBar, FilterSearch, FilterSegment, FilterSelect } from '../../components/ui/FilterBar';
import { AddressSearch } from '../../components/forms/AddressSearch';
import { useOrderFormTimeSlotLabels } from '../../hooks/useOrderFormTimeSlotLabels';
import { buildStaffInquiryTimeSlotSelectOptions } from '../../utils/staffInquiryTimeSlotOptions';
import {
  ORDER_BUILDING_TYPE_OPTIONS,
} from '../../constants/orderFormBuilding';
import {
  validateMoveInTimingFields,
  type MoveInTiming,
} from '@shared/orderFormMoveInTiming';
import { inquiryMoveInEditFormFields } from '../../utils/orderFormMoveInDisplay';
import { MoveInTimingFieldGroup } from '../../components/orderform/MoveInTimingFieldGroup';
import type { InquiryChangeLogEntry } from '../../api/schedule';
import { getSchedule } from '../../api/schedule';
import { InquiryChangeHistoryBlock } from '../../components/admin/InquiryChangeHistoryBlock';
import { InquiryCleaningPhotosPanel } from '../../components/inquiry/InquiryCleaningPhotosPanel';
import { AdminInspectionPanel } from '../../components/inquiry-inspection/AdminInspectionPanel';
import { InspectionProgressBadge } from '../../components/inquiry-inspection/InspectionProgressBadge';
import { AdminOrderFormPhotosPanel } from '../../components/inquiry/AdminOrderFormPhotosPanel';
import { InquirySettlementPanel } from '../../components/inquiry/InquirySettlementPanel';
import { InquiryBankDepositsNote } from '../../components/bank-deposit/InquiryBankDepositsNote';
import { uploadAdminCleaningPhotos } from '../../api/inquiryCleaningPhotos';
import { useInboxRealtime } from '../../hooks/useInboxRealtime';
import { useHasTenantFeature, useTenantCapabilities } from '../../hooks/useTenantCapabilities';
import { useSkCleantecOpsUi } from '../../hooks/useSkCleantecOpsUi';
import { useVisibilityInterval } from '../../hooks/useVisibilityInterval';
import { useIsLgUp } from '../../hooks/useMediaQuery';
import { InquiryEmptyStartHint } from '../../components/admin/start-guide/InquiryEmptyStartHint';
import { getPoolTeamMembers, getCrewLeaderMemberSpacing, type TeamMemberItem } from '../../api/teams';
import { mergeCrewPickPoolWithSelections } from '../../utils/crewPickPool';
import { resolveTeamLeaderIdForCrewSpacing } from '../../utils/crewLeaderSpacing';
import { parseCrewMemberNoteToNames } from '../../utils/crewMemberNote';
import {
  applyCrewFieldsToInquiryPatch,
  initSoloTeamLeaderIdsFromAssignments,
  SOLO_LEADER_CREW_LABEL,
  toggleSoloTeamLeaderId,
} from '../../utils/inquiryNoCrewMembers';
import {
  buildLeaderCrewFormFieldsFromInquiry,
  defaultLeaderCrewSet,
} from '../../utils/leaderCrewSets';
import {
  applyLeaderCrewSetsToEditForm,
  InquiryLeaderCrewSetsEditor,
} from '../../components/admin/inquiry-edit/InquiryLeaderCrewSetsEditor';
import { formatDateCompactWithWeekday, formatPreferredDateInputYmd } from '../../utils/dateFormat';
import { opsDrillBannerLabel } from '../../utils/opsDrillDown';
import {
  addressListShortSiGu,
  formatInquiryLeadPlatformLabel,
  inquiryEditFormAddress,
  inquiryListAddressFull,
  isInquirySourceHiddenFromUi,
  phoneListOneLine,
} from '../../utils/inquiryListDisplay';
import { shouldShowInquiryLeadPlatform } from '@shared/inquiryIntakeChannel';
import { InquiryIntakeMetaLabels } from '../../components/inquiry/InquiryIntakeMetaLabels';
import { isRealCustomerAddress } from '@shared/orderFormPendingAddress';
import {
  formatInquiryAreaKoLine,
  formatInquiryListAreaOrServiceLabel,
  inquiryAreaEditFormStringsFromItem,
} from '../../utils/inquiryAreaDisplay';
import {
  orderFormServiceKindListLabel,
  resolveOrderFormServiceKind,
} from '@shared/orderFormServiceKind';
import { happyCallRowTone } from '../../utils/happyCall';
import { detectOneRoomFromNotes } from '../../utils/orderFormOneRoom';
import {
  effectiveAdminTeamSpecialNotes,
  effectiveCustomerOrderNotes,
} from '../../utils/inquirySpecialNotesDisplay';
import {
  inquiryListHasCustomerSpecialNotes,
  inquiryListHasOrderFormPhotos,
} from '../../utils/inquiryListAttachmentFlags';
import { inquiryDepositPresence } from '../../utils/inquiryDepositDisplay';
import { copyTextToClipboard } from '../../utils/clipboard';
import { ListPaginationBar } from '../../components/ui/ListPaginationBar';
import {
  clampListPage,
  INQUIRY_LIST_DEFAULT_PAGE_SIZE,
  parseInquiryListPageSize,
  parseListPage,
  type InquiryListPageSize,
} from '../../utils/listPagination';
import {
  buildOrderFormCustomerMessage,
  customerLinkMsgConfigForBrand,
  getOrderFormPublicUrl,
  labelOrderFormIssuer,
  normalizeMsgConfigForEditor,
  orderFormBrandFromOperatingCompany,
} from '../../utils/orderFormCustomerCopy';

const AREA_BASIS_EDIT = ['공급', '전용'] as const;

function formatRoomInfo(
  r: number | null,
  b: number | null,
  v: number | null,
  k?: number | null
) {
  const parts: string[] = [];
  if (r != null) parts.push(`${r}방`);
  if (b != null) parts.push(`${b}화`);
  if (v != null) parts.push(`${v}베`);
  if (k != null) parts.push(`${k}주`);
  return parts.length ? parts.join(' ') : '-';
}

/** 접수일 필터용 — 서버와 동일하게 한국 날짜 */
function kstMonthKeyNow(): string {
  return new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' }).slice(0, 7);
}

function kstTodayYmd(): string {
  return new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' }).slice(0, 10);
}

function formatMonthKeyLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return monthKey;
  return `${y}년 ${m}월`;
}

function overviewPeriodHeading(periodKind: 'month' | 'range', monthKey: string): string {
  if (periodKind === 'range') return '기간';
  if (monthKey === kstTodayYmd().slice(0, 7)) return '이번 달';
  const month = Number(monthKey.slice(5, 7));
  return month ? `${month}월` : '이번 달';
}

/** YYYY-MM-DD가 속한 달의 1일~말일 (YYYY-MM-DD) */
function monthRangeFromYmd(ymd: string): { start: string; end: string } {
  const y = Number(ymd.slice(0, 4));
  const mo = Number(ymd.slice(5, 7));
  const lastDay = new Date(y, mo, 0).getDate();
  const m = String(mo).padStart(2, '0');
  return {
    start: `${y}-${m}-01`,
    end: `${y}-${m}-${String(lastDay).padStart(2, '0')}`,
  };
}

function CirclePlusIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      aria-hidden
    >
      <circle cx="12" cy="12" r="10" />
      <path d="M12 8v8M8 12h8" />
    </svg>
  );
}

const STATUS_LABELS: Record<string, string> = {
  PENDING: '대기',
  RECEIVED: '예약완료',
  DEPOSIT_PENDING: '입금대기',
  DEPOSIT_COMPLETED: '입금완료',
  ORDER_FORM_PENDING: '미제출',
  ASSIGNED: '분배완료',
  IN_PROGRESS: '진행중',
  COMPLETED: '완료',
  ON_HOLD: '보류',
  CANCELLED: '취소',
  CANCEL_CONFIRMED: '취소확인',
  CS_PROCESSING: 'C/S 처리중',
};

const STATUS_QUICK_PICKER_ORDER = [
  'PENDING',
  'DEPOSIT_PENDING',
  'DEPOSIT_COMPLETED',
  'ORDER_FORM_PENDING',
  'RECEIVED',
  'CANCELLED',
  'CANCEL_CONFIRMED',
  'ON_HOLD',
  'CS_PROCESSING',
] as const;

const STATUS_ICON_MAP: Record<string, string> = {
  PENDING: '🕒',
  RECEIVED: '📝',
  DEPOSIT_PENDING: '💰',
  DEPOSIT_COMPLETED: '✅',
  ORDER_FORM_PENDING: '🔗',
  ASSIGNED: '📌',
  IN_PROGRESS: '🚚',
  COMPLETED: '🏁',
  ON_HOLD: '⏸️',
  CANCELLED: '🛑',
  CANCEL_CONFIRMED: '✅',
  CS_PROCESSING: '🛠️',
};
const STATUS_FILTER_VALUES = [
  'PENDING',
  'RECEIVED',
  'DEPOSIT_PENDING',
  'DEPOSIT_COMPLETED',
  'ORDER_FORM_PENDING',
  'ASSIGNED',
  'IN_PROGRESS',
  'COMPLETED',
  'ON_HOLD',
  'CANCELLED',
  'CS_PROCESSING',
] as const;

function isCancelConfirmed(item: Pick<InquiryItem, 'status' | 'happyCallCompletedAt'>): boolean {
  return item.status === 'CANCELLED' && Boolean(item.happyCallCompletedAt);
}

function statusValueForPicker(item: Pick<InquiryItem, 'status' | 'happyCallCompletedAt'>): string {
  if (isCancelConfirmed(item)) return 'CANCEL_CONFIRMED';
  return item.status;
}

/** 상태 칩 네 가지 색 — 확인할 것 주황 · 진행 중 연파랑 · 배정·끝남 남색 · 멈춤 회색 (디자인 기준 v4) */
const STATUS_CHIP_CHECK = 'bg-[#FFE9DD] text-[#8F2D05] hover:bg-[#FFDCC9]';
const STATUS_CHIP_TONE_DEFAULT = 'bg-easy-pick2 text-easy-navy hover:bg-easy-pick';
const STATUS_CHIP_DONE = 'bg-easy-navy text-white hover:bg-slate-800';
const STATUS_CHIP_STOP = 'bg-slate-200 text-slate-700 hover:bg-slate-300';
const STATUS_CHIP_TONE: Record<string, string> = {
  PENDING: STATUS_CHIP_CHECK,
  DEPOSIT_PENDING: STATUS_CHIP_CHECK,
  ORDER_FORM_PENDING: STATUS_CHIP_CHECK,
  ON_HOLD: STATUS_CHIP_CHECK,
  CS_PROCESSING: STATUS_CHIP_CHECK,
  ASSIGNED: STATUS_CHIP_DONE,
  COMPLETED: STATUS_CHIP_DONE,
  CANCELLED: STATUS_CHIP_STOP,
  CANCEL_CONFIRMED: STATUS_CHIP_STOP,
};

function StatusQuickPicker({
  value,
  onChange,
  disabled,
  compact = false,
}: {
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
  compact?: boolean;
}) {
  const label = STATUS_LABELS[value] ?? value;
  const tone = STATUS_CHIP_TONE[value] ?? STATUS_CHIP_TONE_DEFAULT;
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number } | null>(null);

  const syncMenuPos = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const menuW = 176;
    const menuMaxH = 256;
    let top = r.bottom + 4;
    if (top + menuMaxH > window.innerHeight - 8) {
      top = Math.max(8, r.top - menuMaxH - 4);
    }
    let left = r.left;
    left = Math.min(left, window.innerWidth - menuW - 8);
    left = Math.max(8, left);
    setMenuPos({ top, left });
  }, []);

  useLayoutEffect(() => {
    if (!open) {
      setMenuPos(null);
      return;
    }
    syncMenuPos();
    window.addEventListener('resize', syncMenuPos);
    window.addEventListener('scroll', syncMenuPos, true);
    return () => {
      window.removeEventListener('resize', syncMenuPos);
      window.removeEventListener('scroll', syncMenuPos, true);
    };
  }, [open, syncMenuPos]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onPointer = (e: MouseEvent) => {
      const t = e.target as Node;
      if (triggerRef.current?.contains(t) || menuRef.current?.contains(t)) return;
      setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onPointer);
    };
  }, [open]);

  const triggerClass = compact
    ? 'px-2 py-1 text-fluid-2xs xl:text-fluid-xs'
    : 'px-3 py-1.5 text-fluid-xs';

  if (disabled) {
    return (
      <div
        className={`inline-flex max-w-full items-center rounded-full font-bold ${tone} ${triggerClass}`}
      >
        <span className="flex items-center gap-1 whitespace-nowrap">
          <span className="whitespace-nowrap">{label}</span>
        </span>
      </div>
    );
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={open}
        aria-haspopup="listbox"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className={`inline-flex max-w-full list-none cursor-pointer items-center gap-1 rounded-full font-bold transition focus:outline-none focus:ring-2 focus:ring-slate-400 ${tone} ${triggerClass}`}
      >
        <span className="min-w-0 truncate whitespace-nowrap">{label}</span>
        <span aria-hidden>
          ▾
        </span>
      </button>
      {open && menuPos
        ? createPortal(
            <div
              ref={menuRef}
              role="listbox"
              className="fixed z-[180] max-h-64 w-44 overflow-y-auto rounded-xl border border-slate-200/60 bg-white p-1.5 shadow-xl shadow-slate-100/40"
              style={{ top: menuPos.top, left: menuPos.left }}
              onClick={(e) => e.stopPropagation()}
            >
              {STATUS_QUICK_PICKER_ORDER.map((nextValue) => (
                <button
                  key={nextValue}
                  type="button"
                  role="option"
                  aria-selected={value === nextValue}
                  onClick={(e) => {
                    e.stopPropagation();
                    onChange(nextValue);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center gap-1 rounded-lg px-1.5 py-1 text-left text-fluid-2xs transition-colors ${
                    value === nextValue ? 'bg-slate-900 text-white font-medium' : 'text-slate-700 hover:bg-slate-50'
                  }`}
                  title={STATUS_LABELS[nextValue] ?? nextValue}
                >
                  <span aria-hidden>{STATUS_ICON_MAP[nextValue] ?? '🏷️'}</span>
                  <span className="whitespace-nowrap">{STATUS_LABELS[nextValue] ?? nextValue}</span>
                </button>
              ))}
            </div>,
            document.body
          )
        : null}
    </>
  );
}

/** PC 목록 — 셀 클릭으로 예약일·시간·평수 빠른 수정 */
function InquiryListQuickEditTrigger({
  label,
  onClick,
  children,
  className = '',
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className={`w-full min-w-0 rounded px-0.5 py-0.5 text-inherit transition-colors hover:bg-blue-50/90 hover:ring-1 hover:ring-blue-200/80 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${className}`}
      title={`${label} — 클릭하여 수정`}
    >
      {children}
    </button>
  );
}

interface InquiryItem {
  id: string;
  /** KST 일자 기준 10자리 숫자 접수번호 (구 데이터는 null 가능) */
  inquiryNumber?: string | null;
  customerName: string;
  internalCustomerTone?: InternalCustomerTone | null;
  nickname?: string | null;
  customerPhone: string;
  customerPhone2?: string | null;
  address: string;
  addressDetail: string | null;
  areaPyeong: number | null;
  areaBasis?: string | null;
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
  kitchenCount: number | null;
  preferredDate: string | null;
  preferredTime: string | null;
  preferredTimeDetail?: string | null;
  betweenScheduleSlot?: string | null;
  status: string;
  source: string | null;
  intakeChannel?: string | null;
  memo: string | null;
  /** 수기(간편) 등록 제목(리스트용) */
  scheduleMemo?: string | null;
  /** 상담·참고 마케터 메모 */
  consultationMemo?: string | null;
  claimMemo: string | null;
  buildingType: string | null;
  moveInTiming?: MoveInTiming | null;
  moveInDate: string | null;
  moveInDateUndecided?: boolean | null;
  specialNotes: string | null;
  callAttempt?: number | null;
  createdAt: string;
  operatingCompanyId?: string | null;
  operatingCompany?: {
    id: string;
    name: string;
    slug: string;
    displayName?: string;
    isActive?: boolean;
    badgeColorKey?: string | null;
  } | null;
  assignments: Array<{
    sortOrder?: number;
    noCrewMembers?: boolean;
    teamLeader: {
      id: string;
      name: string;
      role?: string;
      externalCompany?: { id: string; name: string } | null;
    };
  }>;
  crewMemberCount?: number | null;
  crewMemberNote?: string | null;
  crewLeaderAssignments?: Array<{
    crewMemberName: string;
    teamLeaderId: string;
    sortOrder?: number;
  }>;
  externalTransferFee?: number | null;
  tenantShare?: import('../../api/tenantInquiryShare').TenantInquiryShareMeta | null;
  dbListing?: import('../../api/dbMarketplace').InquiryDbListingMeta | null;
  /** 접수를 등록한 마케터(개별 접수·POST 시 설정) */
  createdBy?: { id: string; name: string; phone?: string | null } | null;
  /** 협업 마케터(기록용) */
  collaborationMarketer?: { id: string; name: string } | null;
  orderForm?: {
    id?: string;
    token?: string;
    reviewPaybackToken?: string | null;
    totalAmount?: number | null;
    depositAmount?: number | null;
    balanceAmount?: number | null;
    /** 고객 제출 시각 — null이면 발주서 목록과 같이 미제출 */
    submittedAt?: string | null;
    /** 발주서 「고객 특이사항」란(관리자·팀 공유 specialNotes와 별도) */
    customerSpecialNotes?: string | null;
    customerSubmissionSnapshot?: unknown;
    template?: {
      id: string;
      title: string;
      icon: string | null;
      isDefault?: boolean;
    } | null;
    createdBy: { id: string; name: string; phone?: string | null; role: string };
  } | null;
  /** 발주서 추가 항목 중 목록 노출 대상 — 제출 시 스냅샷 */
  orderFormListSnapshot?: OrderFormListSnapshot | null;
  serviceTotalAmount?: number | null;
  serviceDepositAmount?: number | null;
  serviceBalanceAmount?: number | null;
  /** 고객 추가 시공 선택 — 마케터 금액 확정 대기 */
  profOptionsAmountReviewPending?: boolean;
  /** 전문 시공 옵션 금액 확정 완료 */
  profOptionsAmountReviewCompleted?: boolean;
  extraCharges?: Array<{
    id: string;
    description: string;
    amount: number;
    sortOrder?: number;
    createdAt?: string;
    updatedAt?: string;
    createdBy?: { id: string; name: string } | null;
  }>;
  additionalReceipts?: Array<{
    id: string;
    description: string;
    amount: number;
    settlementChannel?: 'COMPANY_DEPOSIT' | 'FIELD_RECEIVED';
    sortOrder?: number;
    createdAt?: string;
    updatedAt?: string;
    createdBy?: { id: string; name: string } | null;
  }>;
  changeLogs?: InquiryChangeLogEntry[];
  /** 팀장 해피콜 완료 시각 */
  happyCallCompletedAt?: string | null;
  cashBillIssues?: { id: string }[];
  taxInvoiceIssues?: { id: string }[];
  /** 인천 주안 기준 직선거리(km), 서버가 주소 지오코딩 캐시로 계산 */
  distanceFromJuanKm?: number | null;
  /** 목록 API — 현장 검수 진행률 요약 */
  inspectionSummary?: import('../../api/inquiryInspection').InspectionListSummary | null;
  /** 목록·상세 API — 발주서 고객 첨부 사진 건수 */
  orderFormPhotoCount?: number;
}

/** 발주서 링크 발급됨·고객 미제출 — 툴팁·배정 안내 */
function isInquiryLinkedOrderFormPendingSubmit(item: InquiryItem): boolean {
  if (item.status === 'ORDER_FORM_PENDING') return true;
  return Boolean(
    item.orderForm?.id &&
      !item.orderForm.submittedAt &&
      (item.status === 'PENDING' || item.status === 'DEPOSIT_COMPLETED')
  );
}

function inquiryListStatusBadgeText(item: InquiryItem): string {
  return STATUS_LABELS[statusValueForPicker(item)] ?? item.status;
}

function InquiryProfOptionsReviewListBadge({ item }: { item: InquiryItem }) {
  if (item.profOptionsAmountReviewPending) return <ProfOptionsAmountReviewBadge />;
  if (item.profOptionsAmountReviewCompleted) return <ProfOptionsAmountReviewCompletedBadge />;
  return null;
}

/** 모바일 카드 목록 — pin tier·해피콜 강조 */
function inquiryMobileCardShellClass(
  item: InquiryItem,
  prevItem?: InquiryItem | null,
  isSoloOperator = false,
): string {
  const pinStyle = inquiryListPinTierStyle(item);
  const isOnHold = item.status === 'ON_HOLD';
  const hasAssignment = item.assignments.length > 0 || isSoloOperator;
  const hcTone =
    inquiryListRowUsesHappyCallTone(item) && !isOnHold
      ? happyCallRowTone(
          new Date(),
          item.status,
          item.preferredDate,
          item.happyCallCompletedAt,
          hasAssignment,
          item.createdAt,
        )
      : ('none' as const);
  const base =
    'rounded-lg lg:rounded-2xl border text-left outline-none transition-all duration-200 focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-blue-400 touch-manipulation shadow-sm lg:shadow-md lg:shadow-slate-100/40 lg:hover:scale-[1.01] lg:hover:shadow-lg overflow-hidden';
  const tierChanged =
    prevItem != null && inquiryListSortTier(prevItem) !== pinStyle.tier && pinStyle.isPinned;
  const groupGap = tierChanged ? pinStyle.groupTop : '';
  if (pinStyle.isPinned) return `${base} ${pinStyle.mobileCard} ${groupGap}`;
  if (isOnHold) return `${base} border-amber-400 bg-amber-50/50 ring-1 ring-amber-200/30`;
  if (hcTone === 'overdue') return `${base} border-red-200 bg-red-50/60`;
  if (hcTone === 'pending') return `${base} border-amber-200 bg-amber-50/60`;
  return `${base} ${pinStyle.mobileCard}`;
}

function inquiryListPinRowTitle(item: InquiryItem): string {
  if (isInquiryLinkedOrderFormPendingSubmit(item)) {
    return '발주서 링크 발급됨 · 고객 미제출(제출 시 접수) · 목록 상단 고정 · 행을 누르면 상세보기';
  }
  const tier = inquiryListSortTier(item);
  if (tier === 1) return '입금완료 · 목록 상단 고정 · 행을 누르면 상세보기';
  if (tier === 2) return '입금대기 · 목록 상단 고정 · 행을 누르면 상세보기';
  if (tier === 3) return '대기 · 목록 상단 고정 · 행을 누르면 상세보기';
  return '행을 누르면 상세보기';
}

/** PC·모바일 접수 목록 행 작업 버튼 */
const INQUIRY_LIST_ACTION_BTN =
  'inline-flex shrink-0 items-center rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold leading-tight shadow-sm transition-colors hover:bg-slate-50 disabled:opacity-50 xl:px-2.5 xl:text-fluid-2xs';

function formatDistanceFromJuan(item: InquiryItem): string {
  const km = item.distanceFromJuanKm;
  if (km == null || !Number.isFinite(km)) return '—';
  return `${km}km`;
}

function formatCrewNoteDisplay(note: string, crewCount?: number | null): string {
  const tokens = note
    .split(/[,·/|]/g)
    .map((x) => x.trim())
    .filter(Boolean);
  if (tokens.length > 1) return tokens.join('/');
  // Legacy fallback: occasionally two picked names were persisted without separators (e.g. "쁘이토니").
  if ((crewCount ?? 0) === 2 && tokens.length === 1) {
    const raw = tokens[0];
    if (/^[가-힣A-Za-z]+$/.test(raw) && raw.length >= 4 && raw.length % 2 === 0) {
      const mid = raw.length / 2;
      return `${raw.slice(0, mid)}/${raw.slice(mid)}`;
    }
  }
  return tokens[0] ?? '';
}

function formatInquiryTeamSummary(item: InquiryItem): string {
  const crewN = item.crewMemberCount ?? 0;
  const names = item.assignments
    .map((a) => {
      const u = a.teamLeader;
      if (u.role === 'EXTERNAL_PARTNER') {
        return u.externalCompany?.name ? `[타업체] ${u.externalCompany.name}` : `[타업체] ${u.name}`;
      }
      const solo = a.noCrewMembers ? `(${SOLO_LEADER_CREW_LABEL})` : '';
      return `${u.name}${solo}`;
    })
    .join('/');
  const parts: string[] = [];
  parts.push(names || '미배정');
  parts.push(`팀원${crewN}명`);
  if (item.crewMemberNote?.trim()) parts.push(formatCrewNoteDisplay(item.crewMemberNote.trim(), crewN));
  return parts.join('/');
}

function inquiryListServiceKindLabel(item: InquiryItem): string {
  return orderFormServiceKindListLabel(
    resolveOrderFormServiceKind(item.orderForm?.template ?? null),
  );
}

/** 모바일 카드: 면적·방(값 있을 때만) + 팀 요약, `- · -` 방지 */
function formatInquiryMobileSpecsTail(item: InquiryItem, oneRoomLabel = '원룸'): string {
  const segs: string[] = [];
  const area = formatInquiryListAreaOrServiceLabel(item, { oneRoomLabel });
  if (area !== '—' && area !== '-') segs.push(area);
  const rooms = formatRoomInfo(item.roomCount, item.bathroomCount, item.balconyCount, item.kitchenCount);
  if (rooms !== '-') segs.push(rooms);
  segs.push(formatInquiryTeamSummary(item));
  return segs.join('/');
}

/** 목록·상세: 접수자 표시 — Inquiry.createdBy 우선, 구데이터는 발주서 작성자 */
function inquiryMarketerLabel(item: InquiryItem): string {
  return item.createdBy?.name ?? item.orderForm?.createdBy?.name ?? '-';
}

function inquiryCollaborationMarketerName(item: InquiryItem): string | null {
  const name = item.collaborationMarketer?.name?.trim();
  return name || null;
}

/** 서비스접수 목록 접수자 열 — 담당 마케터 + (있으면) 다음 줄에 협업 마케터 */
function InquiryListMarketerDisplay({ item }: { item: InquiryItem }) {
  const primary = inquiryMarketerLabel(item);
  const collab = inquiryCollaborationMarketerName(item);
  if (!collab) return <>{primary}</>;
  return (
    <div className="flex min-w-0 max-w-full flex-col items-center leading-tight">
      <span className="max-w-full truncate" title={primary}>
        {primary}
      </span>
      <span className="max-w-full truncate text-[7px] leading-tight text-slate-400 xl:text-[8px]" title={`협업 ${collab}`}>
        협업 {collab}
      </span>
    </div>
  );
}

const CREATED_BY_FILTER_UNASSIGNED = '__unassigned__';
const INQUIRY_DATE_PRESET_OPTIONS = [
  ['today', '당일'],
  ['all', '전체'],
  ['month', '월별'],
  ['day', '날짜'],
] as const;
const TEAM_LEADER_FILTER_UNASSIGNED = '__unassigned__';
const INQUIRY_MOBILE_CARD_LIST_CLASS = 'flex flex-col gap-1.5 p-1.5 sm:gap-2 sm:p-2 lg:gap-3 lg:p-3';

function labelForMarketerFilter(
  filterId: string,
  me: { id: string; name: string; email?: string; role?: string } | null,
  marketerList: UserItem[]
): string {
  if (!filterId) return '';
  if (filterId === CREATED_BY_FILTER_UNASSIGNED) return '미지정';
  const fromList = marketerList.find((u) => u.id === filterId);
  if (fromList) {
    return formatStaffAttributionLabel({
      name: fromList.name,
      loginId: fromList.email,
      role: fromList.role,
    });
  }
  if (me && filterId === me.id) {
    return formatStaffAttributionLabel({
      name: me.name,
      loginId: me.email ?? '',
      role: me.role ?? 'ADMIN',
    });
  }
  return filterId;
}

function effectiveInquiryAmounts(it: InquiryItem) {
  return {
    total: it.serviceTotalAmount ?? it.orderForm?.totalAmount ?? null,
    deposit: it.serviceDepositAmount ?? it.orderForm?.depositAmount ?? null,
    balance: it.serviceBalanceAmount ?? it.orderForm?.balanceAmount ?? null,
  };
}

/** 타업체 배정과 자사 팀장이 동시에 있던 접수는 타업체 한 명만 유지 (타업체는 정산에서만 지정·변경). */
function initialTeamLeaderIdsForEdit(assignments: InquiryItem['assignments']): string[] {
  if (!assignments || assignments.length === 0) return [''];
  const ext = assignments.find((a) => a.teamLeader.role === 'EXTERNAL_PARTNER');
  if (ext) return [ext.teamLeader.id];
  return assignments.map((a) => a.teamLeader.id);
}

function patchInquiryProfReviewInList(
  items: InquiryItem[],
  inquiryId: string,
  patch: Pick<
    InquiryItem,
    'profOptionsAmountReviewPending' | 'profOptionsAmountReviewCompleted' | 'additionalReceipts'
  >,
  sort: InquiryListSortOptions = DEFAULT_INQUIRY_LIST_SORT,
): InquiryItem[] {
  return sortInquiryListRows(
    items.map((it) =>
      it.id === inquiryId
        ? {
            ...it,
            profOptionsAmountReviewPending: patch.profOptionsAmountReviewPending ?? false,
            profOptionsAmountReviewCompleted: patch.profOptionsAmountReviewCompleted ?? false,
            additionalReceipts: patch.additionalReceipts ?? it.additionalReceipts,
          }
        : it,
    ),
    sort,
  );
}

const INQUIRY_MOBILE_CARD_BODY_CLASS = 'cursor-pointer px-2 pt-2 pb-1.5 sm:px-3 sm:pt-3 sm:pb-2';

const INQUIRY_MOBILE_CARD_FOOTER_CLASS =
  'border-t border-slate-100 bg-slate-50/60 px-2 py-1.5 sm:px-3 sm:py-2';

function InquiryListAttachmentOx({
  yes,
  shortLabel,
}: {
  yes: boolean;
  shortLabel: string;
}) {
  return (
    <span
      className={`inline-flex min-w-[1.125rem] items-center justify-center rounded px-0.5 py-px text-[11px] font-bold tabular-nums xl:min-w-[1.25rem] xl:text-fluid-2xs ${
        yes ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-400'
      }`}
      title={`${shortLabel}: ${yes ? '있음' : '없음'}`}
    >
      {yes ? 'O' : 'X'}
    </span>
  );
}

function InquiryListDepositMark({ item }: { item: InquiryItem }) {
  const presence = inquiryDepositPresence(item);
  if (presence === 'unknown') {
    return (
      <span
        className="inline-flex min-w-[1.125rem] items-center justify-center text-[11px] text-slate-300 xl:text-fluid-2xs"
        title="예약금 미정"
      >
        —
      </span>
    );
  }
  return (
    <InquiryListAttachmentOx yes={presence === 'yes'} shortLabel="예약금" />
  );
}

/**
 * 주소창의 현재 검색 조건. react-router 의 setSearchParams(prev => …) 의 prev 는
 * 마지막 화면 그릴 때 값이라, 한 번에 여러 곳에서 바꾸면 앞의 변경(검색어 등)이 지워짐 → 항상 실제 주소 기준으로 고침.
 */
function currentUrlSearchParams(): URLSearchParams {
  return new URLSearchParams(typeof window !== 'undefined' ? window.location.search : '');
}

export function AdminInquiriesPage() {
  const token = getToken();
  const { labels: orderFormTimeSlotLabels, shortLabelFor: shortTimeSlotLabelForTenant } = useOrderFormTimeSlotLabels();
  const { enabled: skOpsUi, oneRoomLabel } = useSkCleantecOpsUi();
  const staffTenantSlug = useStaffTenantSlugForLinks(token);
  const { map: brandMsgConfigMap, tenantFallback: brandMsgTenantFallback, loading: brandMsgConfigLoading } =
    useOrderFormBrandCustomerLinkConfigs(token);
  const brandMsgTenantFallbackResolved = useMemo(
    () =>
      brandMsgTenantFallback ??
      normalizeMsgConfigForEditor({
        formTitle: '',
        priceLabel: '',
        reviewEventText: '',
        footerNotice1: '',
        footerNotice2: '',
        infoContent: null,
        infoLinkText: null,
        submitSuccessTitle: null,
        submitSuccessBody: null,
      }),
    [brandMsgTenantFallback],
  );
  const hasInspectionModule = useHasTenantFeature('mod_inspection');
  const hasExternalCo = useHasTenantFeature('mod_external_co');
  const { features: tenantFeatures } = useTenantCapabilities();
  const isSoloOperator = tenantFeatures != null && !tenantFeatures.includes('core_assignments');
  const [quickPasteOpen, setQuickPasteOpen] = useState(false);
  const [inquiryHelpOpen, setInquiryHelpOpen] = useState(false);
  const isLgUp = useIsLgUp();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const opsDrillParams = useMemo(() => {
    const from = searchParams.get('fromYmd')?.trim();
    const to = searchParams.get('toYmd')?.trim();
    const kh = searchParams.get('kstHour');
    const hour = kh != null ? parseInt(kh, 10) : NaN;
    const statusEvent = searchParams.get('statusEvent')?.trim();
    if (from && to && Number.isFinite(hour) && hour >= 0 && hour <= 23) {
      return { fromYmd: from, toYmd: to, kstHour: hour, statusEvent: statusEvent || undefined };
    }
    return null;
  }, [searchParams]);
  const [items, setItems] = useState<InquiryItem[]>([]);
  const [total, setTotal] = useState(0);
  const [listPage, setListPage] = useState(() => parseListPage(searchParams.get('page')));
  const [listPageSize, setListPageSize] = useState<InquiryListPageSize>(() =>
    parseInquiryListPageSize(searchParams.get('pageSize'))
  );
  const listSort = useMemo(
    () => parseInquiryListSortQuery(searchParams.get('sortBy'), searchParams.get('sortDir')),
    [searchParams],
  );
  const [loading, setLoading] = useState(true);
  const { preserveScroll, scrollToTop } = useStaffAppScrollPreserve();
  const [statusFilter, setStatusFilter] = useState<string>(() => {
    const st = searchParams.get('status');
    if (st && (STATUS_FILTER_VALUES as readonly string[]).includes(st)) return st;
    return '';
  });
  const [statusFilterOpen, setStatusFilterOpen] = useState(false);
  const appliedSearchQuery = searchParams.get('q') ?? '';
  const [searchInput, setSearchInput] = useState(() => searchParams.get('q') ?? '');
  const [teamLeaders, setTeamLeaders] = useState<UserItem[]>([]);
  const [listDisplay, setListDisplay] = useState<InquiryListDisplaySettings>(DEFAULT_INQUIRY_LIST_DISPLAY);
  const [listDisplayCanEdit, setListDisplayCanEdit] = useState(false);
  /** 마케터별 접수 집계 펼침 — PC는 제목 옆 숫자, 모바일은 접힌 한 줄에서 연다 */
  const [overviewOpen, setOverviewOpen] = useState(false);
  const [listDisplayOpen, setListDisplayOpen] = useState(false);
  const [listDisplaySaving, setListDisplaySaving] = useState(false);
  const listTableWidthRem = (hasInspectionModule ? 90 : 84) + 12;
  /** 목록 칸 — 보기 설정의 순서대로, 숨긴 칸은 빼고 남은 칸 비율을 다시 맞춘다 */
  const listColumns = useMemo(() => {
    const pct: Record<string, number> = hasInspectionModule
      ? {
          createdAt: 7, marketer: 4, service: 4, source: 4, customer: 11, phone: 8, address: 10, area: 7,
          preferredDate: 6, timeDistance: 6, status: 6, deposit: 3, notes: 3, photos: 3, inspection: 5, leader: 7, actions: 13,
        }
      : {
          createdAt: 8, marketer: 4, service: 4, source: 4, customer: 11, phone: 8, address: 10, area: 7,
          preferredDate: 7, timeDistance: 6, status: 7, deposit: 3, notes: 3, photos: 3, inspection: 0, leader: 8, actions: 11,
        };
    const hidden = new Set<string>(listDisplay.hiddenColumns);
    const middle = normalizeInquiryColumnOrder(listDisplay.columnOrder).filter(
      (k) => !hidden.has(k) && (k !== 'inspection' || hasInspectionModule),
    );
    const keys: string[] = ['createdAt', ...middle, 'actions'];
    const visible = keys.map((key) => ({ key, pct: pct[key] ?? 4 }));
    const visPct = visible.reduce((acc, c) => acc + c.pct, 0) || 100;
    const pad = listDisplay.density === 'compact' ? '0px' : listDisplay.density === 'relaxed' ? '0.4rem' : '';
    const densityCss = pad
      ? `table[data-inq-list-table] > tbody > tr > td{padding-top:${pad};padding-bottom:${pad}}`
      : '';
    return { keys, visible, scale: 100 / visPct, widthRatio: Math.max(0.55, visPct / 100), hideCss: densityCss };
  }, [hasInspectionModule, listDisplay.hiddenColumns, listDisplay.columnOrder, listDisplay.density]);
  const listSoonCutoff = useMemo(() => {
    if (!listDisplay.soonDays) return null;
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return { from: d.getTime(), to: d.getTime() + listDisplay.soonDays * 86400000 + 86399999 };
  }, [listDisplay.soonDays]);
  const [serviceZones, setServiceZones] = useState<ServiceZoneItem[]>([]);
  const [customCalendars, setCustomCalendars] = useState<UserCustomCalendarItem[]>([]);
  const [listQuickEdit, setListQuickEdit] = useState<{
    field: InquiryListQuickEditField;
    item: InquiryItem;
  } | null>(null);
  const [editItem, setEditItem] = useState<InquiryItem | null>(null);
  const [editIntakeProfile, setEditIntakeProfile] = useState<InquiryIntakeFormProfile | null>(null);
  const inquiryListEditScrollRef = useRef<HTMLDivElement>(null);
  const { onFieldFocus: onInquiryListEditFieldFocus } = useModalScrollKeyboardAvoidance(
    inquiryListEditScrollRef,
    Boolean(editItem && !token),
  );
  /** 상세 API 로드 중 — 목록 행으로 모달을 먼저 띄우지 않음(금액 설정 패널 깜빡임 방지) */
  const [editOpeningId, setEditOpeningId] = useState<string | null>(null);
  const [inquiryEditPreferredCalOpen, setInquiryEditPreferredCalOpen] = useState(false);
  const [expandedTextarea, setExpandedTextarea] = useState<'specialNotes' | 'memo' | null>(null);
  const [editForm, setEditForm] = useState({
    customerName: '',
    nickname: '',
    customerPhone: '',
    address: '',
    addressDetail: '',
    roomCount: '',
    bathroomCount: '',
    balconyCount: '',
    preferredDate: '',
    preferredTime: '',
    preferredTimeDetail: '',
    memo: '',
    teamLeaderIds: [''] as string[],
    leaderCrewSets: [defaultLeaderCrewSet()],
    crewMemberCount: 0 as number,
    /** 등록 팀원 목록에서 선택한 이름들(슬롯 순서 유지). 저장 시 `/`로 합쳐 crewMemberNote로 전송. */
    crewMemberNames: [] as string[],
    crewMemberLeaderIds: [] as string[],
    soloTeamLeaderIds: [] as string[],
    status: '',
    customerPhone2: '',
    propertyType: '',
    isOneRoom: false,
    oneTwoRoomKind: null as 'ONE' | 'TWO' | null,
    areaBasis: '',
    areaPyeong: '',
    exclusiveAreaSqm: '',
    buildingType: '',
    moveInTiming: '' as MoveInTiming | '',
    moveInDate: '',
    moveInDateUndecided: false,
    specialNotes: '',
    kitchenCount: '',
    amountTotal: '',
    amountDeposit: '',
    amountBalance: '',
    externalTransferFee: '',
    createdById: '',
    internalCustomerTone: DEFAULT_INTERNAL_CUSTOMER_TONE as InternalCustomerTone,
  });
  const editPropertyTypeChoices = useTenantPropertyTypeOptions(editForm.propertyType);
  const [claimItem, setClaimItem] = useState<InquiryItem | null>(null);
  const [claimMemo, setClaimMemo] = useState('');
  const [claimPhotoFiles, setClaimPhotoFiles] = useState<File[]>([]);
  const claimPhotoInputRef = useRef<HTMLInputElement>(null);
  const statusFilterPanelRef = useRef<HTMLDivElement | null>(null);
  /** 구데이터: 고객 특이사항만 접수 specialNotes에 있음 — 저장 시 빈 관리자 메모로 덮어쓰지 않도록 PATCH에서 specialNotes 제외 */
  const omitSpecialNotesIfLegacyUnchangedRef = useRef(false);
  const [assigningId, setAssigningId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [orderForceMatchOpen, setOrderForceMatchOpen] = useState(false);
  const [orderForceMatchQuery, setOrderForceMatchQuery] = useState('');
  const [orderForceMatchLoading, setOrderForceMatchLoading] = useState(false);
  const [orderForceMatchError, setOrderForceMatchError] = useState<string | null>(null);
  const [orderForceMatchApplyingId, setOrderForceMatchApplyingId] = useState<string | null>(null);
  const [orderForceMatchBump, setOrderForceMatchBump] = useState(0);
  const [orderForceMatchCandidates, setOrderForceMatchCandidates] = useState<
    ForceMatchOrderFormCandidate[]
  >([]);
  /** 접수 목록 — 부재현황과 동일 취지의 전화·상태별 신규 (부재/보류 → 부재현황, 입금대기/완료 → 이 목록) */
  const [listIntakeOpen, setListIntakeOpen] = useState(false);
  const [listIntakeEditInquiryId, setListIntakeEditInquiryId] = useState<string | null>(null);
  const [listIntakeEditSeed, setListIntakeEditSeed] = useState<{
    customerName: string;
    nickname: string;
    customerPhone: string;
    memo: string;
    depositPending: boolean;
  } | null>(null);
  /** 전화·상태별 신규 직후 목록 재조회(필터가 동일해도 한 번 더) */
  const [inquiryListBump, setInquiryListBump] = useState(0);
  const [marketerQuickOpen, setMarketerQuickOpen] = useState(false);
  const [marketerQuickValue, setMarketerQuickValue] = useState('');
  /**
   * 접수일(createdAt) 기준.
   * - 메뉴로만 들어오면 URL에 없음 → 당일(today).
   * - 대시보드 등 `?datePreset=` 딥링크는 그대로 반영.
   * - 고객명·검색어가 있으면 아래 effect에서 전체(all)로 바꾸고, 지우면 직전 필터 복원.
   */
  const [datePreset, setDatePreset] = useState<'today' | 'all' | 'month' | 'day'>(() => {
    const dp = searchParams.get('datePreset');
    if (dp === 'today' || dp === 'all' || dp === 'month' || dp === 'day') return dp;
    return 'today';
  });
  const [monthKey, setMonthKey] = useState(() => {
    const m = searchParams.get('month');
    if (m && /^\d{4}-\d{2}$/.test(m)) return m;
    return kstMonthKeyNow();
  });
  /** 날짜 지정(YYYY-MM-DD, KST 하루). 기간 필터의 시작일과 같게 둔다. */
  const [dayKey, setDayKey] = useState(() => {
    const d = searchParams.get('dayFrom') || searchParams.get('day');
    if (d && isInquiryYmd(d)) return d;
    return kstTodayYmd();
  });
  const [dayFrom, setDayFrom] = useState(() => {
    const rawFrom = searchParams.get('dayFrom') || searchParams.get('day') || '';
    const rawTo = searchParams.get('dayTo') || searchParams.get('dayFrom') || searchParams.get('day') || '';
    return normalizeInquiryDayRange(rawFrom, rawTo, kstTodayYmd()).from;
  });
  const [dayTo, setDayTo] = useState(() => {
    const rawFrom = searchParams.get('dayFrom') || searchParams.get('day') || '';
    const rawTo = searchParams.get('dayTo') || searchParams.get('dayFrom') || searchParams.get('day') || '';
    return normalizeInquiryDayRange(rawFrom, rawTo, kstTodayYmd()).to;
  });
  const [dayRangeClamped, setDayRangeClamped] = useState(false);
  const [dateBasis, setDateBasis] = useState<'createdAt' | 'preferredDate'>('createdAt');
  /** 검색 적용 전 날짜 필터 — 검색 해제 시 복원 */
  const datePresetBeforeSearchRef = useRef<'today' | 'all' | 'month' | 'day' | null>(null);
  /** 스케줄과 동일한 신규 접수 모달 — 예약일(YYYY-MM-DD) */
  const [createInquiryModalDate, setCreateInquiryModalDate] = useState<string | null>(null);
  const {
    catalog: profCatalog,
    loadError: profCatalogLoadError,
    loading: profCatalogLoading,
    refetch: refetchProfCatalog,
  } = useProfessionalOptionsCatalog(token);
  const [scheduleStatsForModal, setScheduleStatsForModal] = useState<Record<string, ScheduleStatsByDate>>({});
  const [marketerOverview, setMarketerOverview] = useState<MarketerOverviewResponse | null>(null);
  const [marketerOverviewLoading, setMarketerOverviewLoading] = useState(() => Boolean(getToken()));
  const [marketerOverviewError, setMarketerOverviewError] = useState<string | null>(null);
  const [marketerDailyModal, setMarketerDailyModal] = useState<{
    marketerId: string;
    marketerName: string;
  } | null>(null);
  const { ready, staffMe, role, userId, userName, userPhone, userEmail } = useAdminStaffSession();
  const operationalAdmin = useMemo(
    () => resolveMarketerOperationalAdminFromMe(staffMe),
    [staffMe],
  );
  const me = useMemo(() => {
    if (!ready || !userId || !role || !userName) return null;
    return {
      id: userId,
      role,
      name: userName,
      phone: userPhone ?? null,
      email: userEmail ?? undefined,
      marketerPermissions: staffMe?.marketerPermissions ?? null,
    };
  }, [ready, userId, role, userName, userPhone, userEmail, staffMe?.marketerPermissions]);
  const timeSlotOptions = useMemo(
    () =>
      buildStaffInquiryTimeSlotSelectOptions(
        orderFormTimeSlotLabels,
        me?.role,
        editForm.preferredTime,
        editIntakeProfile?.preferredTimeOptions,
      ),
    [orderFormTimeSlotLabels, me?.role, editForm.preferredTime, editIntakeProfile?.preferredTimeOptions],
  );
  const canDeleteInquiry = canDeleteInquiryFromMe(staffMe);
  const canEditMarketerField = hasStaffPermission(staffMe, 'inquiry.edit.marketer');
  const [marketers, setMarketers] = useState<UserItem[]>([]);
  /** 관리자만: 빈 값이면 전체 마케터 */
  const [marketerFilterId, setMarketerFilterId] = useState(
    () => searchParams.get('createdById') ?? ''
  );
  /** 마케터 일별 집계와 동일 기준 목록 필터(KST YYYY-MM-DD). 비우면 일반 접수일 필터 */
  const [marketerStatsDay, setMarketerStatsDay] = useState(() => {
    const msd = searchParams.get('marketerStatsDay');
    if (msd && /^\d{4}-\d{2}-\d{2}$/.test(msd)) return msd;
    return '';
  });
  /** 마케터 집계 구분(전체·취소·실제) — 집계 표 숫자를 눌렀을 때만 쓰임. 비면 예약완료만 */
  const [marketerStatsKind, setMarketerStatsKind] = useState<MarketerStatsKind | ''>(() => {
    const k = searchParams.get('marketerStatsKind');
    return k === 'all' || k === 'cancel' || k === 'actual' ? k : '';
  });
  const [collaborationFilterId, setCollaborationFilterId] = useState(
    () => searchParams.get('collaborationMarketerId') ?? '',
  );
  const [collaborationStatsDay, setCollaborationStatsDay] = useState(() => {
    const csd = searchParams.get('collaborationStatsDay');
    if (csd && /^\d{4}-\d{2}-\d{2}$/.test(csd)) return csd;
    return '';
  });
  const [marketerStatsFrom, setMarketerStatsFrom] = useState(() => {
    const from = searchParams.get('marketerStatsFrom') ?? '';
    return isInquiryYmd(from) ? from : '';
  });
  const [marketerStatsTo, setMarketerStatsTo] = useState(() => {
    const to = searchParams.get('marketerStatsTo') ?? '';
    return isInquiryYmd(to) ? to : '';
  });
  const [collaborationStatsFrom, setCollaborationStatsFrom] = useState(() => {
    const from = searchParams.get('collaborationStatsFrom') ?? '';
    return isInquiryYmd(from) ? from : '';
  });
  const [collaborationStatsTo, setCollaborationStatsTo] = useState(() => {
    const to = searchParams.get('collaborationStatsTo') ?? '';
    return isInquiryYmd(to) ? to : '';
  });
  /** 빈 값이면 전체, 미배정·특정 팀장 */
  const [teamLeaderFilterId, setTeamLeaderFilterId] = useState('');
  /** 관리자: 현장 검수 상태 필터 NONE|IN_PROGRESS|COMPLETED|VOID */
  const [inspectionStatusFilter, setInspectionStatusFilter] = useState(
    () => searchParams.get('inspectionStatus') ?? '',
  );
  const [operatingCompanyFilterId, setOperatingCompanyFilterId] = useState(
    () => searchParams.get('operatingCompanyId') ?? ''
  );
  const [sourceFilterId, setSourceFilterId] = useState(() => searchParams.get('source') ?? '');
  const [leadSourceFilterOptions, setLeadSourceFilterOptions] = useState<
    Array<{ id: string; label: string }>
  >([]);
  const [operatingCompanies, setOperatingCompanies] = useState<OperatingCompanyItem[]>([]);
  /** 접수 목록 브랜드 배지 — 브랜드마다 서로 다른 진한 색 */
  /** 목록 보기 설정(보이는 칸·브랜드 색·지역 강조·추천 강조) — 업체 공용, 관리자만 저장 */
  useEffect(() => {
    const t = getToken();
    if (!t) return;
    let alive = true;
    void fetchInquiryListDisplay(t).then((r) => {
      if (!alive) return;
      setListDisplay(r.settings);
      setListDisplayCanEdit(r.canEdit);
    });
    return () => {
      alive = false;
    };
  }, []);
  const handleSaveListDisplay = useCallback(async (next: InquiryListDisplaySettings) => {
    const t = getToken();
    if (!t) return;
    setListDisplaySaving(true);
    try {
      const saved = await saveInquiryListDisplay(t, next);
      setListDisplay(saved);
      setListDisplayOpen(false);
      toast.success('목록 보기 설정을 저장했어요.');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '설정을 저장하지 못했어요.');
    } finally {
      setListDisplaySaving(false);
    }
  }, []);
  /** 지역 강조 추천 — 지금 목록 주소에서 많이 나온 시·구 */
  const listRegionSuggestions = useMemo(() => {
    const cnt = new Map<string, number>();
    for (const it of items) {
      const k = addressListShortSiGu(it.address)?.trim();
      if (k && k !== '-' && k.length <= 20) cnt.set(k, (cnt.get(k) ?? 0) + 1);
    }
    return [...cnt.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k);
  }, [items]);
  const listSourceOptions = useMemo(() => {
    const set = new Set<string>();
    for (const it of items) {
      if (!isInquirySourceHiddenFromUi(it.source)) set.add(formatInquiryLeadPlatformLabel(it.source));
    }
    return [...set].filter(Boolean).sort((a, b) => a.localeCompare(b, 'ko'));
  }, [items]);
  const listDisplayBrands = useMemo(() => {
    const sorted = [...operatingCompanies].sort(
      (a, b) => Number(b.isActive) - Number(a.isActive) || a.sortOrder - b.sortOrder,
    );
    const auto = assignDistinctBrandColors(
      sorted.map((c) => ({ id: c.id, badgeColorKey: c.config?.branding?.badgeColorKey ?? null })),
    );
    return sorted.map((c) => ({ id: c.id, name: c.name, autoKey: auto.get(c.id) ?? null }));
  }, [operatingCompanies]);
  const brandVividMap = useMemo(
    () =>
      assignDistinctBrandColors(
        [...operatingCompanies]
          .sort((a, b) => Number(b.isActive) - Number(a.isActive) || a.sortOrder - b.sortOrder)
          .map((c) => ({ id: c.id, badgeColorKey: listDisplay.brandColors[c.id] ?? c.config?.branding?.badgeColorKey ?? null })),
      ),
    [operatingCompanies, listDisplay.brandColors],
  );
  const brandVividColor = useCallback(
    (company: { id?: string | null } | null | undefined) => (company?.id ? brandVividMap.get(company.id) ?? null : null),
    [brandVividMap],
  );
  const [deleteTarget, setDeleteTarget] = useState<InquiryItem | null>(null);
  /** 미제출 행 — 고객 메시지·링크·새 창(접수 목록 통합 모달) */
  const [orderCustomerPreview, setOrderCustomerPreview] = useState<null | {
    inquiry: InquiryItem;
    order: {
      token: string;
      reviewPaybackToken?: string | null;
      customerName: string;
      totalAmount: number;
      depositAmount: number;
      balanceAmount: number;
      preferredDate: string | null;
      preferredTime: string | null;
      preferredTimeDetail: string | null;
      optionNote: string | null;
      createdBy?: { id: string; name: string; role: string } | null;
    };
  }>(null);

  /** 편집 모달의 "투입 팀원 선택" 드롭다운에 쓰일 등록된 팀원 목록 */
  const [poolTeamMembers, setPoolTeamMembers] = useState<TeamMemberItem[]>([]);
  const [crewSpacingByMemberName, setCrewSpacingByMemberName] = useState<Record<string, number | null>>({});
  /** 편집 중 예약일 기준, 다른 접수에 이미 배정된 팀원 이름 집합 (음영 처리용) */
  const [occupiedCrewNamesByDate, setOccupiedCrewNamesByDate] = useState<Set<string>>(new Set());

  const leaderOptionsForRow = useMemo(() => {
    return (rowIndex: number) => {
      const curId = editForm.leaderCrewSets[rowIndex]?.teamLeaderId ?? '';
      const otherSelected = new Set(
        editForm.leaderCrewSets
          .filter((_, i) => i !== rowIndex)
          .map((s) => s.teamLeaderId.trim())
          .filter(Boolean),
      );
      const base = teamLeaders.filter((t) => t.role !== 'EXTERNAL_PARTNER');
      const allowed = base.filter((t) => !otherSelected.has(t.id) || t.id === curId);
      const cur = teamLeaders.find((t) => t.id === curId);
      if (curId && cur && !allowed.some((t) => t.id === curId)) {
        if (cur.role === 'EXTERNAL_PARTNER') return allowed;
        return [...allowed, cur];
      }
      return allowed;
    };
  }, [teamLeaders, editForm.leaderCrewSets]);

  const resolvedExternalLeadId = useMemo(() => {
    for (const id of editForm.teamLeaderIds) {
      const u = teamLeaders.find((t) => t.id === id);
      if (!id.trim()) continue;
      if (u?.role === 'EXTERNAL_PARTNER') return id;
    }
    return '';
  }, [editForm.teamLeaderIds, teamLeaders]);

  const activeNativePartnerShareSource = useMemo(
    () => isActiveNativePartnerShareSource(editItem?.tenantShare),
    [editItem?.tenantShare],
  );

  const externalBlockedByPartnerShare = useMemo(
    () => partnerShareBlocksExternal(editItem?.tenantShare),
    [editItem?.tenantShare],
  );

  const externalPartnerOptions = useMemo(
    () =>
      teamLeaders
        .filter((t) => t.role === 'EXTERNAL_PARTNER')
        .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'ko')),
    [teamLeaders]
  );

  const filterableTeamLeaders = useMemo(
    () =>
      hasExternalCo ? teamLeaders : teamLeaders.filter((t) => t.role !== 'EXTERNAL_PARTNER'),
    [teamLeaders, hasExternalCo],
  );

  const crewPickOptions = useMemo(
    () => mergeCrewPickPoolWithSelections(poolTeamMembers, editForm.crewMemberNames),
    [poolTeamMembers, editForm.crewMemberNames]
  );

  useEffect(() => {
    if (!statusFilterOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (!statusFilterPanelRef.current?.contains(target)) {
        setStatusFilterOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [statusFilterOpen]);

  useEffect(() => {
    setSearchInput(appliedSearchQuery);
  }, [appliedSearchQuery]);

  useEffect(() => {
    const pd = searchParams.get('preferredDate');
    if (!pd || !/^\d{4}-\d{2}-\d{2}$/.test(pd)) return;
    setCreateInquiryModalDate(pd);
    navigate('/admin/inquiries', { replace: true });
  }, [searchParams, navigate]);

  useEffect(() => {
    if (!token || !createInquiryModalDate) {
      setScheduleStatsForModal({});
      return;
    }
    const { start, end } = monthRangeFromYmd(createInquiryModalDate);
    getScheduleStats(token, start, end)
      .then((r) => setScheduleStatsForModal(r.byDate))
      .catch(() => setScheduleStatsForModal({}));
  }, [token, createInquiryModalDate]);


  /** URL의 목록 필터 — page·pageSize 변경만으로는 실행하지 않음 */
  const urlListFilterSig = useMemo(
    () =>
      [
        searchParams.get('datePreset') ?? '',
        searchParams.get('month') ?? '',
        searchParams.get('day') ?? '',
        searchParams.get('dayFrom') ?? '',
        searchParams.get('dayTo') ?? '',
        searchParams.get('status') ?? '',
        searchParams.get('createdById') ?? '',
        searchParams.get('marketerStatsDay') ?? '',
        searchParams.get('marketerStatsKind') ?? '',
        searchParams.get('marketerStatsFrom') ?? '',
        searchParams.get('marketerStatsTo') ?? '',
        searchParams.get('collaborationMarketerId') ?? '',
        searchParams.get('collaborationStatsDay') ?? '',
        searchParams.get('collaborationStatsFrom') ?? '',
        searchParams.get('collaborationStatsTo') ?? '',
      ].join('\0'),
    [searchParams]
  );
  const prevUrlListFilterSigRef = useRef<string | null>(null);
  useEffect(() => {
    if (prevUrlListFilterSigRef.current === urlListFilterSig) return;
    const isFirst = prevUrlListFilterSigRef.current === null;
    prevUrlListFilterSigRef.current = urlListFilterSig;

    const dp = searchParams.get('datePreset');
    const m = searchParams.get('month');
    const day = searchParams.get('day');
    const dayFromParam = searchParams.get('dayFrom');
    const dayToParam = searchParams.get('dayTo');
    const st = searchParams.get('status');
    if (dp === 'today' || dp === 'all' || dp === 'month' || dp === 'day') {
      setDatePreset(dp);
    } else if (!searchParams.has('datePreset')) {
      setDatePreset('today');
    }
    if (m && /^\d{4}-\d{2}$/.test(m)) {
      setMonthKey(m);
    }
    if ((dayFromParam && isInquiryYmd(dayFromParam)) || (dayToParam && isInquiryYmd(dayToParam)) || (day && isInquiryYmd(day))) {
      const span = normalizeInquiryDayRange(dayFromParam || day || '', dayToParam || dayFromParam || day || '', kstTodayYmd());
      setDayFrom(span.from);
      setDayTo(span.to);
      setDayKey(span.from);
      setDayRangeClamped(span.clamped);
    } else if (day && /^\d{4}-\d{2}-\d{2}$/.test(day)) {
      setDayKey(day);
    }
    if (st && (STATUS_FILTER_VALUES as readonly string[]).includes(st)) {
      setStatusFilter(st);
    } else if (!isFirst && searchParams.has('status') && !st) {
      setStatusFilter('');
    }
    if (searchParams.has('createdById')) {
      setMarketerFilterId(searchParams.get('createdById') ?? '');
    } else if (!isFirst) {
      setMarketerFilterId('');
    }
    const msd = searchParams.get('marketerStatsDay') ?? '';
    if (msd && /^\d{4}-\d{2}-\d{2}$/.test(msd)) {
      setMarketerStatsDay(msd);
      setDateBasis('createdAt');
    } else if (!isFirst) {
      setMarketerStatsDay('');
    }
    const statsKind = searchParams.get('marketerStatsKind');
    if (statsKind === 'all' || statsKind === 'cancel' || statsKind === 'actual') setMarketerStatsKind(statsKind);
    else if (!isFirst) setMarketerStatsKind('');
    const statsFrom = searchParams.get('marketerStatsFrom') ?? '';
    const statsTo = searchParams.get('marketerStatsTo') ?? '';
    if (isInquiryYmd(statsFrom) && isInquiryYmd(statsTo)) {
      const span = normalizeInquiryDayRange(statsFrom, statsTo, kstTodayYmd());
      setMarketerStatsFrom(span.from);
      setMarketerStatsTo(span.to);
      setDateBasis('createdAt');
    } else if (!isFirst) {
      setMarketerStatsFrom('');
      setMarketerStatsTo('');
    }
    if (searchParams.has('collaborationMarketerId')) {
      setCollaborationFilterId(searchParams.get('collaborationMarketerId') ?? '');
    } else if (!isFirst) {
      setCollaborationFilterId('');
    }
    const csd = searchParams.get('collaborationStatsDay') ?? '';
    if (csd && /^\d{4}-\d{2}-\d{2}$/.test(csd)) {
      setCollaborationStatsDay(csd);
      setDateBasis('createdAt');
    } else if (!isFirst) {
      setCollaborationStatsDay('');
    }
    const collabFrom = searchParams.get('collaborationStatsFrom') ?? '';
    const collabTo = searchParams.get('collaborationStatsTo') ?? '';
    if (isInquiryYmd(collabFrom) && isInquiryYmd(collabTo)) {
      const span = normalizeInquiryDayRange(collabFrom, collabTo, kstTodayYmd());
      setCollaborationStatsFrom(span.from);
      setCollaborationStatsTo(span.to);
      setDateBasis('createdAt');
    } else if (!isFirst) {
      setCollaborationStatsFrom('');
      setCollaborationStatsTo('');
    }
  }, [urlListFilterSig, searchParams]);

  useEffect(() => {
    if (!editItem) setInquiryEditPreferredCalOpen(false);
  }, [editItem]);

  useEffect(() => {
    if (!editItem || !token) {
      setEditIntakeProfile(null);
      return;
    }
    let cancelled = false;
    void getInquiryIntakeFormProfile(token, { inquiryId: editItem.id })
      .then((profile) => {
        if (!cancelled) setEditIntakeProfile(profile);
      })
      .catch(() => {
        if (!cancelled) setEditIntakeProfile(null);
      });
    return () => {
      cancelled = true;
    };
  }, [token, editItem?.id]);

  // 편집 모달: 예약일·집계 모드에 맞춰 가용 팀원 풀을 로드한다(active만).
  useEffect(() => {
    if (!editItem || !token) {
      return;
    }
    const fromForm = editForm.preferredDate?.trim().slice(0, 10) ?? '';
    const fromItem = formatPreferredDateInputYmd(editItem.preferredDate);
    const ymd = /^\d{4}-\d{2}-\d{2}$/.test(fromForm) ? fromForm : fromItem || undefined;
    getPoolTeamMembers(token, ymd)
      .then((r) => setPoolTeamMembers((r.items ?? []).filter((m) => m.isActive)))
      .catch(() => setPoolTeamMembers([]));
  }, [editItem, token, editForm.preferredDate, editItem?.preferredDate]);

  useEffect(() => {
    const ymd = editForm.preferredDate?.trim().slice(0, 10) ?? '';
    const leaderId = resolveTeamLeaderIdForCrewSpacing(editForm.teamLeaderIds, teamLeaders);
    if (!token || !leaderId || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) {
      setCrewSpacingByMemberName({});
      return;
    }
    let cancelled = false;
    getCrewLeaderMemberSpacing(token, { teamLeaderId: leaderId, preferredDate: ymd })
      .then((r) => {
        if (cancelled) return;
        setCrewSpacingByMemberName(r.spacingByMemberName ?? {});
      })
      .catch(() => {
        if (!cancelled) setCrewSpacingByMemberName({});
      });
    return () => {
      cancelled = true;
    };
  }, [token, editForm.preferredDate, editForm.teamLeaderIds, teamLeaders]);

  // 편집 중인 예약일 기준으로, 다른 접수에 이미 배정된 팀원 이름을 모아 음영 처리에 쓴다.
  useEffect(() => {
    if (!editItem || !token) {
      setOccupiedCrewNamesByDate(new Set());
      return;
    }
    const fromForm = editForm.preferredDate?.trim().slice(0, 10) ?? '';
    const fromItem = formatPreferredDateInputYmd(editItem.preferredDate);
    const ymd = /^\d{4}-\d{2}-\d{2}$/.test(fromForm) ? fromForm : fromItem;
    if (!ymd) {
      setOccupiedCrewNamesByDate(new Set());
      return;
    }
    let cancelled = false;
    getSchedule(token, ymd, ymd)
      .then((r) => {
        if (cancelled) return;
        const set = new Set<string>();
        for (const it of r.items ?? []) {
          if (editItem && it.id === editItem.id) continue;
          const raw = (it.crewMemberNote ?? '').trim();
          if (!raw) continue;
          for (const n of parseCrewMemberNoteToNames(raw)) set.add(n);
        }
        setOccupiedCrewNamesByDate(set);
      })
      .catch(() => {
        if (!cancelled) setOccupiedCrewNamesByDate(new Set());
      });
    return () => {
      cancelled = true;
    };
  }, [editItem, token, editForm.preferredDate, editItem?.preferredDate]);

  useEffect(() => {
    if (!token || (me?.role !== 'ADMIN' && me?.role !== 'MARKETER')) {
      setMarketers([]);
      return;
    }
    getInquiryCreatorOptions(token)
      .then(setMarketers)
      .catch(() => setMarketers([]));
  }, [token, me?.role]);

  useEffect(() => {
    if (!token) {
      setOperatingCompanies([]);
      return;
    }
    listOperatingCompanies(token)
      .then((res) => setOperatingCompanies(res.items))
      .catch(() => setOperatingCompanies([]));
  }, [token]);

  useEffect(() => {
    if (!token) {
      setLeadSourceFilterOptions([]);
      return;
    }
    listInquiryLeadSources(token)
      .then((res) => setLeadSourceFilterOptions(res.items.map((o) => ({ id: o.id, label: o.label }))))
      .catch(() => setLeadSourceFilterOptions([]));
  }, [token]);

  useEffect(() => {
    // 주소창의 「지금」 값을 기준으로 고침 — 같은 순간 다른 변경(검색어 등)을 지우지 않게
    const next = currentUrlSearchParams();
    const v = operatingCompanyFilterId.trim();
    if ((next.get('operatingCompanyId') ?? '') === v) return;
    if (v) next.set('operatingCompanyId', v);
    else next.delete('operatingCompanyId');
    setSearchParams(next, { replace: true });
  }, [operatingCompanyFilterId, setSearchParams]);

  useEffect(() => {
    const next = currentUrlSearchParams();
    const v = sourceFilterId.trim();
    if ((next.get('source') ?? '') === v) return;
    if (v) next.set('source', v);
    else next.delete('source');
    setSearchParams(next, { replace: true });
  }, [sourceFilterId, setSearchParams]);
  /** 집계 표 합계 줄 — 전체·취소·실제·어제·오늘·협업(기간) */
  const overviewTotals = useMemo(() => {
    const t = { total: 0, cancel: 0, actual: 0, yesterday: 0, today: 0, collab: 0 };
    for (const m of marketerOverview?.marketers ?? []) {
      t.total += m.periodTotalCount ?? m.monthCount;
      t.cancel += m.periodCancelCount ?? 0;
      t.actual += m.periodActualCount ?? m.monthCount;
      t.yesterday += m.yesterdayActualCount ?? 0;
      t.today += m.todayActualCount ?? m.todayCount;
      t.collab += m.monthCollaborationCount;
    }
    return t;
  }, [marketerOverview]);
  const overviewYesterdayYmd = useMemo(() => {
    if (marketerOverview?.yesterdayYmd) return marketerOverview.yesterdayYmd;
    const d = new Date(`${marketerOverview?.todayYmd ?? kstTodayYmd()}T12:00:00+09:00`);
    d.setUTCDate(d.getUTCDate() - 1);
    return d.toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' }).slice(0, 10);
  }, [marketerOverview]);

  const loadMarketerOverview = useCallback(
    async (opts?: { silent?: boolean }) => {
      const silent = opts?.silent === true;
      if (!token) {
        setMarketerOverview(null);
        setMarketerOverviewError(null);
        setMarketerOverviewLoading(false);
        return;
      }
      if (!silent) {
        setMarketerOverviewLoading(true);
        setMarketerOverviewError(null);
      }
      try {
        const span = datePreset === 'day' ? normalizeInquiryDayRange(dayFrom, dayTo, kstTodayYmd()) : null;
        const data = await getMarketerOverview(
          token,
          datePreset === 'month'
            ? { month: monthKey }
            : span
              ? { from: span.from, to: span.to }
              : undefined,
        );
        setMarketerOverview(data);
        setMarketerOverviewError(null);
      } catch (e) {
        if (!silent) {
          setMarketerOverview(null);
          setMarketerOverviewError(e instanceof Error ? e.message : '집계를 불러오지 못했습니다.');
        }
      } finally {
        if (!silent) setMarketerOverviewLoading(false);
      }
    },
    [token, datePreset, monthKey, dayFrom, dayTo]
  );

  /** 마케터 집계는 목록보다 무거움 — 첫 목록 로드 이후에만 자동 요청(목록 체감 속도 우선) */
  const marketerOverviewAfterListRef = useRef(false);
  const inquiryListReqRef = useRef(0);
  const loadMarketerOverviewRef = useRef(loadMarketerOverview);
  loadMarketerOverviewRef.current = loadMarketerOverview;
  useEffect(() => {
    marketerOverviewAfterListRef.current = false;
  }, [token]);
  const overviewPeriodKey =
    datePreset === 'month' ? `m:${monthKey}` : datePreset === 'day' ? `d:${dayFrom}:${dayTo}` : 'current';
  useEffect(() => {
    if (!token || !marketerOverviewAfterListRef.current) return;
    void loadMarketerOverview();
  }, [token, overviewPeriodKey, loadMarketerOverview]);

  const refresh = (showLoading = false): Promise<void> => {
    if (!token) return Promise.resolve();
    beginListRefresh({
      showLoading,
      itemCount: items.length,
      setLoading,
      preserveScroll,
    });
    /** 예약일 기준일 때는 접수일(datePreset)과 AND 되면 목록이 비거나 줄어들어 고객이 "사라진 것처럼" 보이므로 API에는 접수일 구간을 넣지 않는다. */
    const apiDatePreset: 'today' | 'all' | 'month' | 'day' =
      dateBasis === 'preferredDate' ? 'all' : datePreset;
    const params: {
      status?: string;
      search?: string;
      datePreset: 'today' | 'all' | 'month' | 'day';
      month?: string;
      day?: string;
      fromYmd?: string;
      toYmd?: string;
      kstHour?: number;
      statusEvent?: string;
      createdById?: string;
      marketerStatsDay?: string;
      marketerStatsKind?: MarketerStatsKind | '';
      marketerStatsFrom?: string;
      marketerStatsTo?: string;
      collaborationMarketerId?: string;
      collaborationStatsDay?: string;
      collaborationStatsFrom?: string;
      collaborationStatsTo?: string;
      scheduleFrom?: string;
      scheduleTo?: string;
      teamLeaderId?: string;
      operatingCompanyId?: string;
      source?: string;
      scheduleMonth?: string;
      scheduleDay?: string;
      inspectionStatus?: string;
      limit?: number;
      offset?: number;
      sortBy?: 'createdAt' | 'preferredDate' | 'status';
      sortDir?: 'asc' | 'desc';
    } = { datePreset: apiDatePreset };
    if (opsDrillParams) {
      params.fromYmd = opsDrillParams.fromYmd;
      params.toYmd = opsDrillParams.toYmd;
      params.kstHour = opsDrillParams.kstHour;
      if (opsDrillParams.statusEvent) params.statusEvent = opsDrillParams.statusEvent;
    } else if (dateBasis === 'createdAt') {
      if (datePreset === 'month') params.month = monthKey;
      if (datePreset === 'day') {
        const span = normalizeInquiryDayRange(dayFrom, dayTo, kstTodayYmd());
        params.fromYmd = span.from;
        params.toYmd = span.to;
      }
    } else {
      if (datePreset === 'today') params.scheduleDay = kstTodayYmd();
      if (datePreset === 'month') params.scheduleMonth = monthKey;
      if (datePreset === 'day') {
        const span = normalizeInquiryDayRange(dayFrom, dayTo, kstTodayYmd());
        params.scheduleFrom = span.from;
        params.scheduleTo = span.to;
      }
    }
    if (statusFilter) params.status = statusFilter;
    if (appliedSearchQuery.trim()) params.search = appliedSearchQuery.trim();
    if ((me?.role === 'ADMIN' || me?.role === 'MARKETER') && marketerFilterId.trim()) {
      params.createdById = marketerFilterId.trim();
      if (marketerStatsDay.trim()) {
        params.marketerStatsDay = marketerStatsDay.trim();
        if (marketerStatsKind) params.marketerStatsKind = marketerStatsKind;
      } else if (isInquiryYmd(marketerStatsFrom) && isInquiryYmd(marketerStatsTo)) {
        params.marketerStatsFrom = marketerStatsFrom;
        params.marketerStatsTo = marketerStatsTo;
        if (marketerStatsKind) params.marketerStatsKind = marketerStatsKind;
      }
    }
    if ((me?.role === 'ADMIN' || me?.role === 'MARKETER') && collaborationFilterId.trim()) {
      params.collaborationMarketerId = collaborationFilterId.trim();
      if (collaborationStatsDay.trim()) {
        params.collaborationStatsDay = collaborationStatsDay.trim();
      } else if (isInquiryYmd(collaborationStatsFrom) && isInquiryYmd(collaborationStatsTo)) {
        params.collaborationStatsFrom = collaborationStatsFrom;
        params.collaborationStatsTo = collaborationStatsTo;
      }
    }
    if (teamLeaderFilterId.trim()) {
      params.teamLeaderId = teamLeaderFilterId.trim();
    }
    if (operatingCompanyFilterId.trim()) {
      params.operatingCompanyId = operatingCompanyFilterId.trim();
    }
    if (sourceFilterId.trim()) {
      params.source = sourceFilterId.trim();
    }
    if (me?.role === 'ADMIN' && hasInspectionModule && inspectionStatusFilter.trim()) {
      params.inspectionStatus = inspectionStatusFilter.trim();
    }
    params.limit = listPageSize;
    params.offset = (listPage - 1) * listPageSize;
    if (
      listSort.field !== DEFAULT_INQUIRY_LIST_SORT.field ||
      listSort.dir !== DEFAULT_INQUIRY_LIST_SORT.dir
    ) {
      params.sortBy = listSort.field;
      params.sortDir = listSort.dir;
    }
    const reqId = ++inquiryListReqRef.current;
    return getInquiries(token, params)
      .then((res: { items: InquiryItem[]; total: number }) => {
        if (reqId !== inquiryListReqRef.current) return;
        setItems(sortInquiryListRows(res.items, listSort));
        setTotal(res.total);
        setApiError(null);
      })
      .catch((err) => {
        if (reqId !== inquiryListReqRef.current) return;
        setItems([]);
        setTotal(0);
        setApiError(err instanceof Error ? err.message : '서버에 연결할 수 없습니다.');
      })
      .finally(() => {
        if (reqId !== inquiryListReqRef.current) return;
        setLoading(false);
        if (!marketerOverviewAfterListRef.current) {
          marketerOverviewAfterListRef.current = true;
          void loadMarketerOverviewRef.current();
        }
      });
  };

  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;
  const lastInquiriesSilentRefreshRef = useRef(0);
  const refreshInquiriesSilent = useCallback(() => {
    const now = Date.now();
    if (now - lastInquiriesSilentRefreshRef.current < 4000) return;
    lastInquiriesSilentRefreshRef.current = now;
    refreshRef.current(false);
  }, []);
  /** 마케터 집계는 비용이 커서 목록 새로고침마다 돌리지 않고, WS 수신 시 최대 30초에 한 번만 무음 갱신 */
  const lastOverviewRefreshRef = useRef(0);
  const refreshMarketerOverviewThrottled = useCallback(() => {
    const now = Date.now();
    if (now - lastOverviewRefreshRef.current < 30000) return;
    lastOverviewRefreshRef.current = now;
    void loadMarketerOverview({ silent: true });
  }, [loadMarketerOverview]);
  /** 팀 미팅 시각 등 접수 변경 WS → 목록 무음 재조회 (AdminLayout 배지와 별개 리스너) */
  const handleInboxRefresh = useCallback(() => {
    refreshInquiriesSilent();
    refreshMarketerOverviewThrottled();
  }, [refreshInquiriesSilent, refreshMarketerOverviewThrottled]);
  const debouncedInboxRefresh = useDebouncedCallback(handleInboxRefresh, 400);
  const { connected: inquiriesListWsConnected } = useInboxRealtime(token, debouncedInboxRefresh, Boolean(token));
  useVisibilityInterval(refreshInquiriesSilent, token && !inquiriesListWsConnected ? 25000 : 0);

  const openListIntakeModal = useCallback(() => {
    setListIntakeEditInquiryId(null);
    setListIntakeEditSeed(null);
    setListIntakeOpen(true);
  }, []);

  const handleListIntakeCommitted = (result: AdminListIntakeResult) => {
    if (result.kind === 'absent_or_hold') {
      navigate('/admin/inquiries/followup');
      return;
    }
    refresh(true);
  };

  const openListIntakeEditModal = (item: InquiryItem) => {
    setListIntakeEditInquiryId(item.id);
    setListIntakeEditSeed({
      customerName: item.customerName ?? '',
      nickname: item.nickname ?? '',
      customerPhone: item.customerPhone ?? '',
      memo: item.memo ?? '',
      depositPending: item.status === 'DEPOSIT_PENDING',
    });
    setListIntakeOpen(true);
  };

  useEffect(() => {
    if (!token) return;
    getAssignableScheduleUsers(token)
      .then((r) => setTeamLeaders(r.items))
      .catch(() => setTeamLeaders([]));
    void listServiceZones(token)
      .then(setServiceZones)
      .catch(() => setServiceZones([]));
    void getUserCustomCalendars(token)
      .then(setCustomCalendars)
      .catch(() => setCustomCalendars([]));
  }, [token]);

  const patchInquiryListSearchParams = useCallback(
    (patch: (next: URLSearchParams) => void) => {
      const next = currentUrlSearchParams();
      patch(next);
      next.delete('page');
      setSearchParams(next, { replace: true });
    },
    [setSearchParams]
  );

  const handleListSort = useCallback(
    (field: InquiryListSortField) => {
      setListPage(1);
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          const cur = parseInquiryListSortQuery(prev.get('sortBy'), prev.get('sortDir'));
          const dir =
            cur.field === field ? (cur.dir === 'asc' ? 'desc' : 'asc') : defaultInquiryListSortDir(field);
          if (field === DEFAULT_INQUIRY_LIST_SORT.field && dir === DEFAULT_INQUIRY_LIST_SORT.dir) {
            next.delete('sortBy');
            next.delete('sortDir');
          } else {
            next.set('sortBy', field);
            next.set('sortDir', dir);
          }
          next.delete('page');
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const applyMarketerStatsListFilter = useCallback(
    (marketerId: string, dayYmd: string, kind: MarketerStatsKind | '' = '') => {
      const statusForKind = kind === 'cancel' ? 'CANCELLED' : kind ? '' : 'RECEIVED';
      flushSync(() => {
        setMarketerFilterId(marketerId);
        setMarketerStatsKind(kind);
        setMarketerStatsDay(dayYmd);
        setMarketerStatsFrom('');
        setMarketerStatsTo('');
        setCollaborationFilterId('');
        setCollaborationStatsDay('');
        setCollaborationStatsFrom('');
        setCollaborationStatsTo('');
        setDateBasis('createdAt');
        setDatePreset('day');
        setDayKey(dayYmd);
        setDayFrom(dayYmd);
        setDayTo(dayYmd);
        setDayRangeClamped(false);
        setStatusFilter(statusForKind);
        setSearchInput('');
        setInquiryListBump((n) => n + 1);
      });
      patchInquiryListSearchParams((next) => {
        next.set('datePreset', 'day');
        next.set('day', dayYmd);
        next.set('dayFrom', dayYmd);
        next.set('dayTo', dayYmd);
        if (statusForKind) next.set('status', statusForKind);
        else next.delete('status');
        if (kind) next.set('marketerStatsKind', kind);
        else next.delete('marketerStatsKind');
        next.set('createdById', marketerId);
        next.set('marketerStatsDay', dayYmd);
        next.delete('marketerStatsFrom');
        next.delete('marketerStatsTo');
        next.delete('month');
        next.delete('q');
        next.delete('collaborationMarketerId');
        next.delete('collaborationStatsDay');
      });
    },
    [patchInquiryListSearchParams]
  );

  const applyCollaborationStatsListFilter = useCallback(
    (marketerId: string, dayYmd: string) => {
      flushSync(() => {
        setCollaborationFilterId(marketerId);
        setCollaborationStatsDay(dayYmd);
        setCollaborationStatsFrom('');
        setCollaborationStatsTo('');
        setMarketerFilterId('');
        setMarketerStatsDay('');
        setMarketerStatsFrom('');
        setMarketerStatsTo('');
        setDateBasis('createdAt');
        setDatePreset('day');
        setDayKey(dayYmd);
        setDayFrom(dayYmd);
        setDayTo(dayYmd);
        setDayRangeClamped(false);
        setStatusFilter('RECEIVED');
        setSearchInput('');
        setInquiryListBump((n) => n + 1);
      });
      patchInquiryListSearchParams((next) => {
        next.set('datePreset', 'day');
        next.set('day', dayYmd);
        next.set('dayFrom', dayYmd);
        next.set('dayTo', dayYmd);
        next.set('status', 'RECEIVED');
        next.set('collaborationMarketerId', marketerId);
        next.set('collaborationStatsDay', dayYmd);
        next.delete('collaborationStatsFrom');
        next.delete('collaborationStatsTo');
        next.delete('month');
        next.delete('q');
        next.delete('createdById');
        next.delete('marketerStatsDay');
      });
    },
    [patchInquiryListSearchParams]
  );

  const applyMarketerStatsRangeFilter = useCallback(
    (marketerId: string, fromYmd: string, toYmd: string, kind: MarketerStatsKind | '' = '') => {
      const span = normalizeInquiryDayRange(fromYmd, toYmd, kstTodayYmd());
      const statusForKind = kind === 'cancel' ? 'CANCELLED' : kind ? '' : 'RECEIVED';
      flushSync(() => {
        setMarketerFilterId(marketerId);
        setMarketerStatsKind(kind);
        setMarketerStatsDay('');
        setMarketerStatsFrom(span.from);
        setMarketerStatsTo(span.to);
        setCollaborationFilterId('');
        setCollaborationStatsDay('');
        setCollaborationStatsFrom('');
        setCollaborationStatsTo('');
        setDateBasis('createdAt');
        setDatePreset('day');
        setDayKey(span.from);
        setDayFrom(span.from);
        setDayTo(span.to);
        setDayRangeClamped(span.clamped);
        setStatusFilter(statusForKind);
        setSearchInput('');
        setInquiryListBump((n) => n + 1);
      });
      patchInquiryListSearchParams((next) => {
        next.set('datePreset', 'day');
        next.set('dayFrom', span.from);
        next.set('dayTo', span.to);
        next.set('day', span.from);
        if (statusForKind) next.set('status', statusForKind);
        else next.delete('status');
        if (kind) next.set('marketerStatsKind', kind);
        else next.delete('marketerStatsKind');
        next.set('createdById', marketerId);
        next.set('marketerStatsFrom', span.from);
        next.set('marketerStatsTo', span.to);
        next.delete('marketerStatsDay');
        next.delete('month');
        next.delete('q');
        next.delete('collaborationMarketerId');
        next.delete('collaborationStatsDay');
        next.delete('collaborationStatsFrom');
        next.delete('collaborationStatsTo');
      });
    },
    [patchInquiryListSearchParams],
  );

  const applyCollaborationStatsRangeFilter = useCallback(
    (marketerId: string, fromYmd: string, toYmd: string) => {
      const span = normalizeInquiryDayRange(fromYmd, toYmd, kstTodayYmd());
      flushSync(() => {
        setCollaborationFilterId(marketerId);
        setCollaborationStatsDay('');
        setCollaborationStatsFrom(span.from);
        setCollaborationStatsTo(span.to);
        setMarketerFilterId('');
        setMarketerStatsDay('');
        setMarketerStatsFrom('');
        setMarketerStatsTo('');
        setDateBasis('createdAt');
        setDatePreset('day');
        setDayKey(span.from);
        setDayFrom(span.from);
        setDayTo(span.to);
        setDayRangeClamped(span.clamped);
        setStatusFilter('RECEIVED');
        setSearchInput('');
        setInquiryListBump((n) => n + 1);
      });
      patchInquiryListSearchParams((next) => {
        next.set('datePreset', 'day');
        next.set('dayFrom', span.from);
        next.set('dayTo', span.to);
        next.set('day', span.from);
        next.set('status', 'RECEIVED');
        next.set('collaborationMarketerId', marketerId);
        next.set('collaborationStatsFrom', span.from);
        next.set('collaborationStatsTo', span.to);
        next.delete('collaborationStatsDay');
        next.delete('month');
        next.delete('q');
        next.delete('createdById');
        next.delete('marketerStatsDay');
        next.delete('marketerStatsFrom');
        next.delete('marketerStatsTo');
      });
    },
    [patchInquiryListSearchParams],
  );

  const applyDayRange = useCallback(
    (nextFrom: string, nextTo: string) => {
      const span = normalizeInquiryDayRange(nextFrom, nextTo, kstTodayYmd());
      setMarketerStatsDay('');
      setMarketerStatsFrom('');
      setMarketerStatsTo('');
      setCollaborationStatsDay('');
      setCollaborationStatsFrom('');
      setCollaborationStatsTo('');
      setDayFrom(span.from);
      setDayTo(span.to);
      setDayKey(span.from);
      setDayRangeClamped(span.clamped);
      patchInquiryListSearchParams((next) => {
        next.set('datePreset', 'day');
        next.set('dayFrom', span.from);
        next.set('dayTo', span.to);
        next.set('day', span.from);
        next.delete('month');
        next.delete('marketerStatsDay');
        next.delete('marketerStatsFrom');
        next.delete('marketerStatsTo');
        next.delete('collaborationStatsDay');
        next.delete('collaborationStatsFrom');
        next.delete('collaborationStatsTo');
      });
    },
    [patchInquiryListSearchParams],
  );

  const applyDatePreset = useCallback(
    (preset: 'today' | 'all' | 'month' | 'day') => {
      setMarketerStatsDay('');
      setMarketerStatsFrom('');
      setMarketerStatsTo('');
      setCollaborationStatsDay('');
      setCollaborationStatsFrom('');
      setCollaborationStatsTo('');
      setDatePreset(preset);
      datePresetBeforeSearchRef.current = null;
      patchInquiryListSearchParams((next) => {
        next.set('datePreset', preset);
        next.delete('marketerStatsDay');
        next.delete('marketerStatsFrom');
        next.delete('marketerStatsTo');
        next.delete('collaborationStatsDay');
        next.delete('collaborationStatsFrom');
        next.delete('collaborationStatsTo');
        next.delete('q');
        if (preset === 'month') {
          next.set('month', monthKey);
          next.delete('day');
          next.delete('dayFrom');
          next.delete('dayTo');
        } else if (preset === 'day') {
          const span = normalizeInquiryDayRange(dayFrom, dayTo, kstTodayYmd());
          next.set('day', span.from);
          next.set('dayFrom', span.from);
          next.set('dayTo', span.to);
          next.delete('month');
        } else {
          next.delete('month');
          next.delete('day');
          next.delete('dayFrom');
          next.delete('dayTo');
        }
      });
    },
    [patchInquiryListSearchParams, monthKey, dayFrom, dayTo]
  );

  const applySearchQuery = useCallback(
    (raw: string) => {
      const q = raw.trim();
      if (q) {
        if (!appliedSearchQuery.trim() && datePreset !== 'all') {
          datePresetBeforeSearchRef.current = datePreset;
        }
        setMarketerStatsDay('');
        setDatePreset('all');
        patchInquiryListSearchParams((next) => {
          next.set('q', q);
          next.set('datePreset', 'all');
          next.delete('month');
          next.delete('day');
          next.delete('marketerStatsDay');
        });
        return;
      }
      patchInquiryListSearchParams((next) => {
        next.delete('q');
      });
      const restore = datePresetBeforeSearchRef.current;
      datePresetBeforeSearchRef.current = null;
      if (restore && datePreset === 'all') {
        applyDatePreset(restore);
      }
    },
    [appliedSearchQuery, datePreset, applyDatePreset, patchInquiryListSearchParams]
  );

  const syncListPaginationUrl = useCallback(
    (page: number, pageSize: InquiryListPageSize) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (page <= 1) next.delete('page');
          else next.set('page', String(page));
          if (pageSize === INQUIRY_LIST_DEFAULT_PAGE_SIZE) next.delete('pageSize');
          else next.set('pageSize', String(pageSize));
          return next;
        },
        { replace: true }
      );
    },
    [setSearchParams]
  );

  const handleListPageChange = useCallback(
    (page: number) => {
      setListPage(page);
      syncListPaginationUrl(page, listPageSize);
    },
    [listPageSize, syncListPaginationUrl]
  );

  const handleListPageSizeChange = useCallback(
    (pageSize: InquiryListPageSize) => {
      setListPageSize(pageSize);
      setListPage(1);
      syncListPaginationUrl(1, pageSize);
    },
    [syncListPaginationUrl]
  );

  const listFilterKey = useMemo(
    () =>
      [
        statusFilter,
        appliedSearchQuery,
        dateBasis,
        datePreset,
        monthKey,
        dayKey,
        dayFrom,
        dayTo,
        marketerFilterId,
        marketerStatsDay,
        marketerStatsKind,
        marketerStatsFrom,
        marketerStatsTo,
        collaborationFilterId,
        collaborationStatsDay,
        collaborationStatsFrom,
        collaborationStatsTo,
        teamLeaderFilterId,
        operatingCompanyFilterId,
        sourceFilterId,
        inspectionStatusFilter,
        inquiryListBump,
        listSort.field,
        listSort.dir,
      ].join('\0'),
    [
      statusFilter,
      appliedSearchQuery,
      dateBasis,
      datePreset,
      monthKey,
      dayKey,
      dayFrom,
      dayTo,
      marketerFilterId,
      marketerStatsDay,
      marketerStatsKind,
      marketerStatsFrom,
      marketerStatsTo,
      collaborationFilterId,
      collaborationStatsDay,
      collaborationStatsFrom,
      collaborationStatsTo,
      teamLeaderFilterId,
      operatingCompanyFilterId,
      sourceFilterId,
      inspectionStatusFilter,
      inquiryListBump,
      listSort.field,
      listSort.dir,
    ]
  );
  const prevListFilterKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (prevListFilterKeyRef.current === null) {
      prevListFilterKeyRef.current = listFilterKey;
      return;
    }
    if (prevListFilterKeyRef.current === listFilterKey) return;
    prevListFilterKeyRef.current = listFilterKey;
    setListPage(1);
    // 주소창의 「지금」 값에서 page 만 뺌 — 예전 값으로 덮어써서 검색어(q)가 사라지던 문제 수정
    const next = currentUrlSearchParams();
    if (!next.has('page')) return;
    next.delete('page');
    setSearchParams(next, { replace: true });
  }, [listFilterKey, setSearchParams]);

  const listQueryKey = useMemo(
    () => `${listFilterKey}\0${listPage}\0${listPageSize}`,
    [listFilterKey, listPage, listPageSize]
  );
  const prevListQueryKeyRef = useRef<string | null>(null);

  useEffect(() => {
    setListPage((p) => clampListPage(p, total, listPageSize));
  }, [total, listPageSize]);

  useEffect(() => {
    if (!token || !ready) return;
    const prev = prevListQueryKeyRef.current;
    prevListQueryKeyRef.current = listQueryKey;
    if (prev !== null && prev !== listQueryKey) {
      scrollToTop();
    }
    refresh(true);
  }, [token, listQueryKey, ready]);

  const handleAssign = async (inquiryId: string, teamLeaderId: string) => {
    if (!token || !teamLeaderId) return;
    const row = items.find((i) => i.id === inquiryId);
    if (
      row?.status === 'PENDING' ||
      row?.status === 'DEPOSIT_COMPLETED' ||
      row?.status === 'ORDER_FORM_PENDING'
    ) {
      alert('대기·입금완료·미제출(발주서 고객 작성 대기)인 건은 분배할 수 없습니다.');
      return;
    }
    if (row?.status === 'DEPOSIT_PENDING') {
      alert('입금대기인 건은 분배할 수 없습니다. 입금 완료 후 발주서 생성·대기 전환 뒤 진행하세요.');
      return;
    }
    setAssigningId(inquiryId);
    try {
      await updateInquiry(token, inquiryId, { teamLeaderIds: [teamLeaderId] });
      refresh(true);
    } catch (err) {
      alert(err instanceof Error ? err.message : '분배에 실패했습니다.');
    } finally {
      setAssigningId(null);
    }
  };

  const applyEditState = (item: InquiryItem) => {
    setEditItem(item);
    const notesCtx = { specialNotes: item.specialNotes, orderForm: item.orderForm };
    omitSpecialNotesIfLegacyUnchangedRef.current =
      effectiveCustomerOrderNotes(notesCtx).trim() !== '' &&
      effectiveAdminTeamSpecialNotes(notesCtx) === '';
    const a = effectiveInquiryAmounts(item);
    const leaderIds = initialTeamLeaderIdsForEdit(item.assignments);
    const soloIds = initSoloTeamLeaderIdsFromAssignments(item.assignments);
    const leaderCrew = buildLeaderCrewFormFieldsFromInquiry({
      teamLeaderIds: leaderIds,
      soloTeamLeaderIds: soloIds,
      crewMemberNote: item.crewMemberNote,
      crewMemberCount: item.crewMemberCount,
      crewLeaderAssignments: item.crewLeaderAssignments,
    });
    setEditForm({
      customerName: item.customerName,
      nickname: item.nickname || '',
      customerPhone: item.customerPhone,
      address: inquiryEditFormAddress(item.address),
      addressDetail: item.addressDetail || '',
      roomCount: item.roomCount != null ? String(item.roomCount) : '',
      bathroomCount: item.bathroomCount != null ? String(item.bathroomCount) : '',
      balconyCount: item.balconyCount != null ? String(item.balconyCount) : '',
      preferredDate: item.preferredDate ? item.preferredDate.slice(0, 10) : '',
      preferredTime: item.preferredTime || '',
      preferredTimeDetail: item.preferredTimeDetail || '',
      memo: item.memo || '',
      ...leaderCrew,
      status: item.status,
      customerPhone2: item.customerPhone2 || '',
      propertyType: item.propertyType || '',
      isOneRoom:
        Boolean(item.isOneRoom) ||
        detectOneRoomFromNotes(
          effectiveCustomerOrderNotes({ specialNotes: item.specialNotes, orderForm: item.orderForm }),
        ),
      oneTwoRoomKind: parseOneTwoRoomKind(item.oneTwoRoomKind),
      areaBasis: item.areaBasis || '',
      ...inquiryAreaEditFormStringsFromItem(item),
      buildingType: item.buildingType || '',
      ...inquiryMoveInEditFormFields(item),
      specialNotes: effectiveAdminTeamSpecialNotes(notesCtx),
      kitchenCount: item.kitchenCount != null ? String(item.kitchenCount) : '',
      amountTotal: a.total != null ? String(a.total) : '',
      amountDeposit: a.deposit != null ? String(a.deposit) : '',
      amountBalance: a.balance != null ? String(a.balance) : '',
      externalTransferFee:
        item.externalTransferFee != null ? String(item.externalTransferFee) : '',
      createdById: item.createdBy?.id ?? '',
      internalCustomerTone: normalizeInternalCustomerTone(item.internalCustomerTone),
    });
  };

  const syncListRowProfReviewFromDetail = (inquiry: InquiryItem) => {
    setItems((prev) =>
      patchInquiryProfReviewInList(prev, inquiry.id, {
        profOptionsAmountReviewPending: inquiry.profOptionsAmountReviewPending,
        profOptionsAmountReviewCompleted: inquiry.profOptionsAmountReviewCompleted,
        additionalReceipts: inquiry.additionalReceipts,
      }, listSort),
    );
  };

  /** @param opts.hydrated true — 이미 GET /inquiries/:id 상세(배지·추가결재 포함) */
  const openEdit = (item: InquiryItem, opts?: { hydrated?: boolean }) => {
    if (opts?.hydrated || !token) {
      applyEditState(item);
      if (opts?.hydrated) syncListRowProfReviewFromDetail(item);
      return;
    }
    setEditOpeningId(item.id);
    void (async () => {
      try {
        const raw = await getInquiry(token, item.id);
        const inquiry = raw as unknown as InquiryItem;
        applyEditState(inquiry);
        syncListRowProfReviewFromDetail(inquiry);
      } catch {
        applyEditState(item);
      } finally {
        setEditOpeningId(null);
      }
    })();
  };

  useEffect(() => {
    if (!editItem) {
      setOrderForceMatchOpen(false);
      setOrderForceMatchQuery('');
      setOrderForceMatchLoading(false);
      setOrderForceMatchError(null);
      setOrderForceMatchApplyingId(null);
      setOrderForceMatchCandidates([]);
      setOrderForceMatchBump(0);
      return;
    }
  }, [editItem]);

  useEffect(() => {
    if (!orderForceMatchOpen || !token || !editItem) return;
    let cancelled = false;
    const q = orderForceMatchQuery.trim();
    setOrderForceMatchLoading(true);
    setOrderForceMatchError(null);
    void getForceMatchOrderFormCandidates(token, {
      query: q || editItem.customerName || editItem.customerPhone,
      limit: 30,
    })
      .then((r) => {
        if (cancelled) return;
        setOrderForceMatchCandidates(r.items);
      })
      .catch((e) => {
        if (cancelled) return;
        setOrderForceMatchCandidates([]);
        setOrderForceMatchError(
          e instanceof Error ? e.message : '강제 매칭 후보를 불러오지 못했습니다.'
        );
      })
      .finally(() => {
        if (!cancelled) setOrderForceMatchLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [orderForceMatchOpen, orderForceMatchQuery, token, editItem, orderForceMatchBump]);

  const handleForceMatchOrderForm = async (orderFormId: string) => {
    if (!token || !editItem) return;
    const ok = await confirmDialog({
      title: '발주서를 강제 매칭할까요?',
      body: '선택한 제출 완료 발주서를 이 접수에 매칭하고, 발주서 고객 작성 정보를 현재 접수에 반영합니다.',
      confirmLabel: '매칭',
    });
    if (!ok) return;
    setOrderForceMatchApplyingId(orderFormId);
    setSaving(true);
    try {
      const out = await forceMatchOrderFormToInquiry(token, orderFormId, editItem.id);
      if (out.sourceInquiryId && out.sourceInquiryId !== editItem.id) {
        alert(
          `강제 매칭이 완료되었습니다.\n기존 발주서 연결 접수(${out.sourceInquiryId})가 별도로 남아 있으니 중복 여부를 확인해 정리해 주세요.`
        );
      } else {
        alert('강제 매칭이 완료되었습니다. 접수 정보와 상태를 새로고침합니다.');
      }
      await refresh(true);
      const raw = await getInquiry(token, editItem.id);
      const updated = raw as unknown as InquiryItem;
      openEdit(updated, { hydrated: true });
      setOrderForceMatchOpen(false);
    } catch (e) {
      alert(e instanceof Error ? e.message : '강제 매칭에 실패했습니다.');
    } finally {
      setSaving(false);
      setOrderForceMatchApplyingId(null);
    }
  };

  /** C/S 관리 등에서 `/admin/inquiries?openInquiry=` 로 접근 시 접수 상세 모달 */
  const openInquiryId = searchParams.get('openInquiry');
  useEffect(() => {
    if (!openInquiryId || !token) return;
    let cancelled = false;
    (async () => {
      try {
        const raw = await getInquiry(token, openInquiryId);
        if (cancelled) return;
        openEdit(raw as unknown as InquiryItem, { hydrated: true });
        navigate('/admin/inquiries', { replace: true });
      } catch {
        if (!cancelled) navigate('/admin/inquiries', { replace: true });
      }
    })();
    return () => {
      cancelled = true;
    };
    // openEdit는 매 렌더마다 갱신되므로 의존성에서 제외(한 번만 딥링크 처리)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- openInquiryId만 트리거
  }, [openInquiryId, token]);

  const openClaim = (item: InquiryItem) => {
    setClaimItem(item);
    setClaimMemo(item.claimMemo || '');
    setClaimPhotoFiles([]);
  };

  const closeClaimModal = () => {
    setClaimItem(null);
    setClaimPhotoFiles([]);
  };

  const handleSaveClaim = async () => {
    if (!token || !claimItem) return;
    setSaving(true);
    const filesSnapshot = [...claimPhotoFiles];
    try {
      await updateInquiry(token, claimItem.id, {
        claimMemo: claimMemo || null,
        status: 'CS_PROCESSING',
      });
      setClaimPhotoFiles([]);
      if (filesSnapshot.length > 0) {
        try {
          await uploadAdminCleaningPhotos(token, claimItem.id, filesSnapshot, 'CLAIM');
        } catch (e) {
          alert(
            e instanceof Error
              ? `클레임은 저장되었으나 사진 업로드에 실패했습니다.\n${e.message}`
              : '클레임은 저장되었으나 사진 업로드에 실패했습니다.'
          );
        }
      }
      closeClaimModal();
      refresh(true);
    } catch (err) {
      alert(err instanceof Error ? err.message : '저장에 실패했습니다.');
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (inquiryId: string, newStatus: string) => {
    if (!token) return;
    const isCancelConfirm = newStatus === 'CANCEL_CONFIRMED';
    const requestStatus = isCancelConfirm ? 'CANCELLED' : newStatus;
    if (requestStatus === 'CANCELLED' && !isCancelConfirm) {
      if (!(await confirmDialog({ title: '이 접수를 취소할까요?', confirmLabel: '접수 취소', danger: true }))) {
        return;
      }
    }
    if (
      isCancelConfirm &&
      !(await confirmDialog({ title: '취소확인 처리할까요?', body: '목록 상단 고정이 해제됩니다.', confirmLabel: '취소확인' }))
    ) {
      return;
    }
    setSaving(true);
    try {
      await updateInquiry(token, inquiryId, {
        status: requestStatus,
        happyCallCompletedAt: isCancelConfirm ? new Date().toISOString() : requestStatus === 'CANCELLED' ? null : undefined,
      });
      refresh(true);
    } catch (err) {
      alert(err instanceof Error ? err.message : '상태 변경에 실패했습니다.');
    } finally {
      setSaving(false);
    }
  };

  const handleCancelInquiry = async (item: InquiryItem) => {
    if (!token || item.status === 'CANCELLED') return;
    if (!(await confirmDialog({ title: '이 접수를 취소할까요?', confirmLabel: '접수 취소', danger: true }))) return;
    setSaving(true);
    try {
      await updateInquiry(token, item.id, { status: 'CANCELLED', happyCallCompletedAt: null });
      refresh(true);
    } catch (err) {
      alert(err instanceof Error ? err.message : '취소 처리에 실패했습니다.');
    } finally {
      setSaving(false);
    }
  };

  const closeOrderCustomerPreviewModal = () => {
    setOrderCustomerPreview(null);
  };

  const openOrderCustomerShareModal = (item: InquiryItem) => {
    const tk = item.orderForm?.token?.trim();
    if (!tk) {
      alert('발주서 토큰이 없습니다. 발주서를 먼저 발급해 주세요.');
      return;
    }
    const { total, deposit, balance } = effectiveInquiryAmounts(item);
    if (total == null || deposit == null || balance == null) {
      alert('금액 정보가 없어 메시지를 만들 수 없습니다. 접수 상세에서 금액을 확인해 주세요.');
      return;
    }
    setOrderCustomerPreview({
      inquiry: item,
      order: {
        token: tk,
        reviewPaybackToken: item.orderForm?.reviewPaybackToken ?? null,
        customerName: item.customerName,
        totalAmount: total,
        depositAmount: deposit,
        balanceAmount: balance,
        preferredDate: item.preferredDate,
        preferredTime: item.preferredTime,
        preferredTimeDetail: item.preferredTimeDetail ?? null,
        optionNote: null,
        createdBy: item.orderForm?.createdBy
          ? {
              id: item.orderForm.createdBy.id,
              name: item.orderForm.createdBy.name,
              role: item.orderForm.createdBy.role,
            }
          : null,
      },
    });
  };

  const resolveOrderCustomerPreviewMsgConfig = useCallback(
    (operatingCompanyId?: string | null) =>
      customerLinkMsgConfigForBrand(
        brandMsgConfigMap,
        operatingCompanyId,
        brandMsgTenantFallbackResolved,
      ),
    [brandMsgConfigMap, brandMsgTenantFallbackResolved],
  );

  const openOrderFormNewTab = (item: InquiryItem) => {
    const tk = item.orderForm?.token?.trim();
    if (!tk) {
      alert('발주서 토큰이 없어 새 창을 열 수 없습니다. 접수 상세에서 발주서 연결을 확인해 주세요.');
      return;
    }
    window.open(
      getOrderFormPublicUrl(
        tk,
        undefined,
        staffTenantSlug || null,
        orderFormBrandFromOperatingCompany(item.operatingCompany).brandSlug,
      ),
      '_blank',
      'noopener',
    );
  };

  const orderCustomerSharePreviewContent = useMemo(() => {
    if (!orderCustomerPreview) return null;
    const { brandSlug, brandDisplayName } = orderFormBrandFromOperatingCompany(
      orderCustomerPreview.inquiry.operatingCompany,
    );
    return {
      message: buildOrderFormCustomerMessage(
        resolveOrderCustomerPreviewMsgConfig(orderCustomerPreview.inquiry.operatingCompany?.id),
        orderCustomerPreview.order,
        undefined,
        staffTenantSlug || null,
        brandSlug,
        brandDisplayName,
      ),
      url: getOrderFormPublicUrl(
        orderCustomerPreview.order.token,
        undefined,
        staffTenantSlug || null,
        brandSlug,
      ),
    };
  }, [orderCustomerPreview, resolveOrderCustomerPreviewMsgConfig, staffTenantSlug]);

  const copyClipboardWithAlert = async (text: string) => {
    const ok = await copyTextToClipboard(text);
    alert(
      ok
        ? '클립보드에 복사했습니다.'
        : '복사에 실패했습니다. 화면의 텍스트를 직접 선택해 복사해 주세요.',
    );
  };

  const handleCopyOrderCustomerShareMessage = async () => {
    if (!orderCustomerSharePreviewContent) return;
    if (brandMsgConfigLoading) {
      alert('폼 설정을 불러오는 중입니다. 잠시 후 다시 시도해 주세요.');
      return;
    }
    await copyClipboardWithAlert(orderCustomerSharePreviewContent.message);
  };

  const handleCopyOrderCustomerShareLink = async () => {
    if (!orderCustomerSharePreviewContent) return;
    await copyClipboardWithAlert(orderCustomerSharePreviewContent.url);
  };

  const renderOrderFormPendingRowActions = (item: InquiryItem) => (
    <>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          openOrderCustomerShareModal(item);
        }}
        className={`${INQUIRY_LIST_ACTION_BTN} text-blue-700`}
      >
        고객 발송
      </button>
      {canDeleteInquiry ? (
        <button
          type="button"
          onClick={() => setDeleteTarget(item)}
          className={`${INQUIRY_LIST_ACTION_BTN} text-red-600`}
        >
          삭제
        </button>
      ) : null}
    </>
  );

  const handleSaveEdit = async () => {
    if (!editItem) return;
    if (!token) {
      alert('로그인이 필요합니다.');
      return;
    }
    setSaving(true);
    try {
      const parseWon = (s: string) => {
        const t = s.replace(/,/g, '').trim();
        if (t === '') return null;
        const n = parseInt(t, 10);
        if (Number.isNaN(n) || n < 0) {
          throw new Error('금액은 0 이상 정수로 입력해주세요.');
        }
        return n;
      };
      if (!editForm.customerName.trim()) {
        alert('성함을 입력해주세요.');
        setSaving(false);
        return;
      }
      if (!editForm.customerPhone.trim()) {
        alert('연락처를 입력해주세요.');
        setSaving(false);
        return;
      }
      if (!isRealCustomerAddress(editForm.address)) {
        alert('주소를 입력해 주세요.');
        setSaving(false);
        return;
      }
      const moveInErr = validateMoveInTimingFields(
        {
          moveInTiming: editForm.moveInTiming || null,
          moveInDate: editForm.moveInDate,
          moveInDateUndecided: editForm.moveInDateUndecided,
        },
        { requireTiming: true },
      );
      if (moveInErr) {
        alert(moveInErr);
        setSaving(false);
        return;
      }
      const patch: Record<string, unknown> = {
        customerName: editForm.customerName.trim(),
        nickname: editForm.nickname.trim() || null,
        customerPhone: editForm.customerPhone.trim(),
        address: editForm.address.trim(),
        addressDetail: editForm.addressDetail.trim() || null,
        preferredDate: editForm.preferredDate || null,
        preferredTime: editForm.preferredTime.trim(),
        preferredTimeDetail: editForm.preferredTimeDetail.trim(),
        memo: editForm.memo || null,
        status: editForm.status || undefined,
        customerPhone2: editForm.customerPhone2.trim(),
        propertyType: editForm.propertyType.trim(),
        isOneRoom: editForm.isOneRoom,
        oneTwoRoomKind: editForm.isOneRoom ? editForm.oneTwoRoomKind : null,
        areaBasis: editForm.areaBasis.trim(),
        buildingType: editForm.buildingType.trim(),
        moveInTiming: editForm.moveInTiming || null,
        moveInDateUndecided: editForm.moveInDateUndecided,
        moveInDate: editForm.moveInDateUndecided ? null : editForm.moveInDate.trim() || null,
        specialNotes: editForm.specialNotes.trim(),
        serviceTotalAmount: parseWon(editForm.amountTotal),
        serviceDepositAmount: parseWon(editForm.amountDeposit),
        serviceBalanceAmount: parseWon(editForm.amountBalance),
        internalCustomerTone: editForm.internalCustomerTone,
      };
      const extFee = externalTransferFeeForInquiryPatch(
        editForm.externalTransferFee,
        editItem.externalTransferFee,
      );
      if (extFee !== undefined) patch.externalTransferFee = extFee;
      if (omitSpecialNotesIfLegacyUnchangedRef.current && editForm.specialNotes.trim() === '') {
        delete patch.specialNotes;
      }
      // 운영 권한(LIMITED·FULL) 또는 ADMIN만 createdById 전송 — NONE 마케터는 키 자체를 보내지 않음
      if (me?.role === 'ADMIN' || canEditMarketerField) {
        patch.createdById = editForm.createdById || null;
      }
      const basisTrim = editForm.areaBasis.trim();
      if (basisTrim === '공급') {
        const ap = editForm.areaPyeong.trim();
        if (ap === '') {
          alert('공급면적(분양평수)을 평 단위로 입력해 주세요.');
          setSaving(false);
          return;
        }
        const py = parseFloat(ap.replace(/,/g, ''));
        if (Number.isNaN(py) || py <= 0) {
          alert('분양평수(평)는 양수 숫자로 입력해 주세요.');
          setSaving(false);
          return;
        }
        patch.areaPyeong = py;
        patch.exclusiveAreaSqm = null;
      } else if (basisTrim === '전용') {
        const ap = editForm.areaPyeong.trim();
        if (ap === '') {
          alert('전용면적(실제 내 집 공간)을 평 단위로 입력해 주세요.');
          setSaving(false);
          return;
        }
        const py = parseFloat(ap.replace(/,/g, ''));
        if (Number.isNaN(py) || py <= 0) {
          alert('전용면적(평)은 양수 숫자로 입력해 주세요.');
          setSaving(false);
          return;
        }
        patch.areaPyeong = py;
        patch.exclusiveAreaSqm = null;
      } else {
        if (editForm.areaPyeong.trim() !== '') {
          patch.areaPyeong = parseFloat(editForm.areaPyeong.replace(/,/g, ''));
        }
        const es = editForm.exclusiveAreaSqm.trim();
        if (es === '') patch.exclusiveAreaSqm = null;
        else {
          const ex = parseFloat(es.replace(/,/g, ''));
          if (Number.isNaN(ex) || ex <= 0) {
            alert('전용 면적(㎡)은 양수 숫자로 입력해 주세요.');
            setSaving(false);
            return;
          }
          patch.exclusiveAreaSqm = ex;
        }
      }
      if (editForm.kitchenCount.trim() === '') {
        patch.kitchenCount = null;
      } else {
        const kc = parseInt(editForm.kitchenCount, 10);
        if (Number.isNaN(kc)) {
          alert('주방 개수는 숫자로 입력해주세요.');
          setSaving(false);
          return;
        }
        patch.kitchenCount = kc;
      }
      const rc = editForm.roomCount.trim();
      patch.roomCount = rc === '' ? null : parseInt(rc, 10);
      if (patch.roomCount !== null && Number.isNaN(patch.roomCount as number)) {
        alert('방 개수는 숫자로 입력해주세요.');
        setSaving(false);
        return;
      }
      const bc = editForm.bathroomCount.trim();
      patch.bathroomCount = bc === '' ? null : parseInt(bc, 10);
      if (patch.bathroomCount !== null && Number.isNaN(patch.bathroomCount as number)) {
        alert('화장실 개수는 숫자로 입력해주세요.');
        setSaving(false);
        return;
      }
      const vc = editForm.balconyCount.trim();
      patch.balconyCount = vc === '' ? null : parseInt(vc, 10);
      if (patch.balconyCount !== null && Number.isNaN(patch.balconyCount as number)) {
        alert('베란다 개수는 숫자로 입력해주세요.');
        setSaving(false);
        return;
      }
      const leaderIdsForSave = resolvedExternalLeadId
        ? [resolvedExternalLeadId]
        : editForm.teamLeaderIds.filter((lid) => lid.trim() !== '');
      if (activeNativePartnerShareSource && resolvedExternalLeadId) {
        alert(MSG_PARTNER_SHARE_BLOCKS_EXTERNAL);
        setSaving(false);
        return;
      }
      const externalFeeRaw = editForm.externalTransferFee.replace(/,/g, '').trim();
      if (activeNativePartnerShareSource && externalFeeRaw !== '') {
        alert(MSG_PARTNER_SHARE_BLOCKS_EXTERNAL);
        setSaving(false);
        return;
      }
      if (
        leaderIdsForSave.length > 0 &&
        (editForm.status === 'PENDING' ||
          editForm.status === 'DEPOSIT_PENDING' ||
          editForm.status === 'DEPOSIT_COMPLETED' ||
          editForm.status === 'ORDER_FORM_PENDING' ||
          editForm.status === 'ON_HOLD')
      ) {
        alert('대기·입금대기·입금완료·미제출·보류 상태인 건에는 분배할 수 없습니다.');
        setSaving(false);
        return;
      }
      if (editForm.status === 'CANCELLED' && editItem.status !== 'CANCELLED') {
        if (!(await confirmDialog({ title: '이 접수를 취소할까요?', confirmLabel: '접수 취소', danger: true }))) {
          setSaving(false);
          return;
        }
      }
      try {
        applyCrewFieldsToInquiryPatch(patch, {
          teamLeaderIds: editForm.teamLeaderIds,
          soloTeamLeaderIds: editForm.soloTeamLeaderIds,
          crewMemberCount: editForm.crewMemberCount,
          crewMemberNames: editForm.crewMemberNames,
          crewMemberLeaderIds: editForm.crewMemberLeaderIds,
          externalTeamLeaderId: resolvedExternalLeadId,
        });
      } catch (err) {
        alert(err instanceof Error ? err.message : '팀원 정보를 확인해주세요.');
        setSaving(false);
        return;
      }
      patch.teamLeaderIds = leaderIdsForSave;
      /** 화면 표시 금액(service* ?? 발주서)과 같으면 PATCH에서 제외 — 금액 확정 대기 플래그 오해제 방지 */
      {
        const effTotal = editItem.serviceTotalAmount ?? editItem.orderForm?.totalAmount ?? null;
        const effDeposit = editItem.serviceDepositAmount ?? editItem.orderForm?.depositAmount ?? null;
        const effBalance = editItem.serviceBalanceAmount ?? editItem.orderForm?.balanceAmount ?? null;
        if (patch.serviceTotalAmount === effTotal) delete patch.serviceTotalAmount;
        if (patch.serviceDepositAmount === effDeposit) delete patch.serviceDepositAmount;
        if (patch.serviceBalanceAmount === effBalance) delete patch.serviceBalanceAmount;
      }
      await updateInquiry(token, editItem.id, patch);
      setEditItem(null);
      refresh(true);
    } catch (err) {
      alert(err instanceof Error ? err.message : '수정에 실패했습니다.');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickMarketerSave = async () => {
    if (!editItem || !token) return;
    setSaving(true);
    try {
      await updateInquiry(token, editItem.id, { createdById: marketerQuickValue || null });
      setEditForm((p) => ({ ...p, createdById: marketerQuickValue || '' }));
      setEditItem((prev) =>
        prev
          ? {
              ...prev,
              createdById: marketerQuickValue || null,
              createdBy:
                marketerQuickValue === ''
                  ? null
                  : marketerQuickValue === me?.id
                    ? { id: me.id, name: me.name, phone: me.phone ?? null }
                    : (() => {
                        const m = marketers.find((x) => x.id === marketerQuickValue);
                        if (!m) return prev.createdBy ?? null;
                        return { id: m.id, name: m.name, phone: m.phone };
                      })(),
            }
          : prev
      );
      setMarketerQuickOpen(false);
      refresh(true);
    } catch (err) {
      alert(err instanceof Error ? err.message : '담당 마케터 변경에 실패했습니다.');
    } finally {
      setSaving(false);
    }
  };

  /** 걸린 필터 칩 — 칩 ✕는 기존 「… 필터 해제」 버튼과 같은 동작 */
  const inquiryActiveFilterChips: { key: string; label: string; onRemove: () => void }[] = [];
  if ((me?.role === 'ADMIN' || me?.role === 'MARKETER') && marketerFilterId) {
    inquiryActiveFilterChips.push({
      key: 'marketer',
      label: `접수자: ${labelForMarketerFilter(marketerFilterId, me, marketers)}`,
      onRemove: () => {
        setMarketerStatsDay('');
        setMarketerFilterId('');
        patchInquiryListSearchParams((next) => {
          next.delete('createdById');
          next.delete('marketerStatsDay');
        });
      },
    });
  }
  if (marketerStatsDay) {
    inquiryActiveFilterChips.push({
      key: 'marketerStats',
      label:
        marketerStatsKind === 'cancel'
          ? '집계: 취소'
          : marketerStatsKind === 'actual'
            ? '집계: 실제'
            : marketerStatsKind === 'all'
              ? '집계: 전체'
              : '확정 집계',
      onRemove: () => {
        setMarketerStatsDay('');
        patchInquiryListSearchParams((next) => next.delete('marketerStatsDay'));
      },
    });
  }
  if (collaborationStatsDay) {
    inquiryActiveFilterChips.push({
      key: 'collaborationStats',
      label: '협업 집계',
      onRemove: () => {
        setCollaborationStatsDay('');
        setCollaborationFilterId('');
        patchInquiryListSearchParams((next) => {
          next.delete('collaborationStatsDay');
          next.delete('collaborationMarketerId');
        });
      },
    });
  }
  if (teamLeaderFilterId) {
    const tl = filterableTeamLeaders.find((t) => t.id === teamLeaderFilterId);
    inquiryActiveFilterChips.push({
      key: 'teamLeader',
      label: `${hasExternalCo ? '팀장·타업체' : '팀장'}: ${teamLeaderFilterId === TEAM_LEADER_FILTER_UNASSIGNED ? '미배정' : tl ? formatAssignableUserLabel(tl) : '선택됨'}`,
      onRemove: () => setTeamLeaderFilterId(''),
    });
  }
  if (operatingCompanyFilterId) {
    const oc = operatingCompanies.find((o) => o.id === operatingCompanyFilterId);
    inquiryActiveFilterChips.push({
      key: 'brand',
      label: `브랜드: ${oc?.name ?? '선택됨'}`,
      onRemove: () => setOperatingCompanyFilterId(''),
    });
  }
  if (statusFilter) {
    inquiryActiveFilterChips.push({
      key: 'status',
      label: `상태: ${STATUS_LABELS[statusFilter] ?? statusFilter}`,
      onRemove: () => {
        setMarketerStatsDay('');
        setStatusFilter('');
        patchInquiryListSearchParams((next) => {
          next.delete('status');
          next.delete('marketerStatsDay');
          next.delete('q');
        });
      },
    });
  }
  if (sourceFilterId) {
    inquiryActiveFilterChips.push({
      key: 'source',
      label: `유입: ${formatInquiryLeadPlatformLabel(sourceFilterId)}`,
      onRemove: () => setSourceFilterId(''),
    });
  }
  if (me?.role === 'ADMIN' && hasInspectionModule && inspectionStatusFilter) {
    inquiryActiveFilterChips.push({
      key: 'inspection',
      label: `현장검수: ${({ NONE: '없음', IN_PROGRESS: '진행중', COMPLETED: '완료', VOID: '무효' } as Record<string, string>)[inspectionStatusFilter] ?? inspectionStatusFilter}`,
      onRemove: () => {
        setInspectionStatusFilter('');
        patchInquiryListSearchParams((next) => next.delete('inspectionStatus'));
      },
    });
  }
  const inquiryFilterActiveCount =
    inquiryActiveFilterChips.filter((c) => c.key !== 'marketerStats' && c.key !== 'collaborationStats').length +
    (dateBasis !== 'createdAt' ? 1 : 0);

  const overviewSummaryText = marketerOverview ? (
    <>
      {marketerOverview.periodKind === 'range'
        ? formatInquiryDaySpan(marketerOverview.periodFrom, marketerOverview.periodTo)
        : formatMonthKeyLabel(marketerOverview.monthKey)}{' '}
      전체 <b className="text-slate-900">{overviewTotals.total}</b> · 취소{' '}
      <b className="text-[#8F2D05]">{overviewTotals.cancel}</b> · 실제 <b className="text-slate-900">{overviewTotals.actual}</b>
    </>
  ) : null;

  return (
    <div className="min-w-0 space-y-2 lg:space-y-3">
      <div className="flex flex-col gap-1.5 lg:gap-2">
        <div className="flex min-w-0 items-center justify-between gap-2 lg:flex-wrap">
          <div className="flex min-w-0 flex-1 items-center lg:basis-[14rem] gap-1.5 lg:gap-2">
            <AdminInquiriesMobileInlineMenuButton />
            <PageTitleWithFavorite label="서비스접수">
              <h1 className="text-fluid-xl font-extrabold text-slate-900">서비스접수</h1>
            </PageTitleWithFavorite>
            <InquiryHelpTrigger className="shrink-0" onClick={() => setInquiryHelpOpen(true)} />
            <HelpTooltip
              className="shrink-0 max-lg:hidden"
              text={`목록 상단 고정(날짜·상태 필터와 무관): ${INQUIRY_LIST_PIN_TIER_LABELS[0]}(분홍) · ${INQUIRY_LIST_PIN_TIER_LABELS[1]}(초록) · ${INQUIRY_LIST_PIN_TIER_LABELS[2]}(하늘) · ${INQUIRY_LIST_PIN_TIER_LABELS[3]}(노랑) 건은 줄 색으로 구분해 맨 위에 둡니다.`}
            />
            {marketerOverview ? (
              <button
                type="button"
                aria-expanded={overviewOpen}
                title="마케터별 접수 집계 펼치기·접기"
                onClick={() => setOverviewOpen((v) => !v)}
                className="hidden h-8 min-w-0 shrink items-center gap-1 truncate rounded-lg px-2 text-fluid-xs text-slate-600 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 lg:inline-flex"
              >
                <span className="truncate">{overviewSummaryText}</span>
                <span aria-hidden>{overviewOpen ? '▴' : '▾'}</span>
              </button>
            ) : null}
          </div>
            {token && (
              <div className="flex shrink-0 items-center justify-end gap-1.5 sm:gap-2">
                <InquiryRegisterMenu
                  className="order-last lg:hidden"
                  onAi={() => setQuickPasteOpen(true)}
                  onManual={() => setCreateInquiryModalDate(kstTodayYmd())}
                  onGeneral={openListIntakeModal}
                />
                <InquiryQuickPasteTriggerButton
                  size="responsive-compact"
                  className="max-lg:hidden"
                  onClick={() => setQuickPasteOpen(true)}
                />
                <Button
                  size="md"
                  variant="secondary"
                  className="max-lg:hidden"
                  onClick={() => setCreateInquiryModalDate(kstTodayYmd())}
                  title="수동접수 (스케줄 상세 폼)"
                >
                  <CirclePlusIcon className="h-4 w-4" />
                  수동접수
                </Button>
                <Button
                  size="md"
                  variant="primary"
                  className="max-lg:hidden"
                  onClick={openListIntakeModal}
                  title="일반 워크플로우(부재/보류/입금)로 신규 등록"
                >
                  일반 등록
                </Button>
                <button
                  type="button"
                  onClick={() => setListDisplayOpen(true)}
                  title="목록 보기 설정 — 보이는 칸·브랜드 색·지역 강조"
                  aria-label="목록 보기 설정"
                  className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-fluid-xs font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
                >
                  <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M10.3 4.3c.4-1.7 2.9-1.7 3.4 0a1.7 1.7 0 002.6 1.1c1.5-.9 3.3.8 2.4 2.4a1.7 1.7 0 001 2.6c1.8.4 1.8 2.9 0 3.4a1.7 1.7 0 00-1 2.6c.9 1.5-.9 3.3-2.4 2.4a1.7 1.7 0 00-2.6 1c-.4 1.8-2.9 1.8-3.4 0a1.7 1.7 0 00-2.6-1c-1.5.9-3.3-.9-2.4-2.4a1.7 1.7 0 00-1-2.6c-1.8-.4-1.8-2.9 0-3.4a1.7 1.7 0 001-2.6c-.9-1.5.9-3.3 2.4-2.4a1.7 1.7 0 002.6-1.1z" />
                    <circle cx="12" cy="12" r="3" />
                  </svg>
                  <span className="max-lg:hidden">설정</span>
                </button>
              </div>
            )}
          </div>
        <div className="flex flex-col gap-2" data-staff-list-filter>
          <FilterBar
            period={(
              <>
                <FilterSegment
                  label="기간"
                  mobileSelect
                  value={datePreset}
                  options={INQUIRY_DATE_PRESET_OPTIONS}
                  onChange={(preset) => applyDatePreset(preset)}
                />
                {datePreset === 'month' && (
                  <YearMonthSelect
                    value={monthKey}
                    onChange={(v) => {
                      setMarketerStatsDay('');
                      setMarketerStatsFrom('');
                      setMarketerStatsTo('');
                      setCollaborationStatsDay('');
                      setCollaborationStatsFrom('');
                      setCollaborationStatsTo('');
                      setMonthKey(v);
                      patchInquiryListSearchParams((next) => {
                        next.set('datePreset', 'month');
                        next.set('month', v);
                        next.delete('day');
                        next.delete('dayFrom');
                        next.delete('dayTo');
                        next.delete('marketerStatsDay');
                        next.delete('marketerStatsFrom');
                        next.delete('marketerStatsTo');
                        next.delete('collaborationStatsDay');
                        next.delete('collaborationStatsFrom');
                        next.delete('collaborationStatsTo');
                      });
                    }}
                    idPrefix="inq-created-month"
                    compact
                  />
                )}
                {datePreset === 'day' && (
                  <>
                    <InquiryDayRangeFields from={dayFrom} to={dayTo} onChange={applyDayRange} />
                    {dayRangeClamped ? (
                      <span className="text-fluid-2xs text-amber-700">최대 366일까지 맞췄습니다.</span>
                    ) : null}
                  </>
                )}
              </>
            )}
            search={(
              <FilterSearch
                value={searchInput}
                placeholder="고객명·연락처·접수번호 검색"
                onSearch={(v) => {
                  setSearchInput(v);
                  applySearchQuery(v);
                }}
              />
            )}
            activeCount={inquiryFilterActiveCount}
            more={(
              <>
                <FilterSelect
                  label="유입"
                  value={sourceFilterId}
                  onChange={(v) => setSourceFilterId(v)}
                  options={[
                    ['', '전체'],
                    ...(sourceFilterId && !leadSourceFilterOptions.some((o) => o.label === sourceFilterId)
                      ? [[sourceFilterId, `${formatInquiryLeadPlatformLabel(sourceFilterId)} (기존)`] as const]
                      : []),
                    ...leadSourceFilterOptions.map((o) => [o.label, o.label] as const),
                  ]}
                />
                {me?.role === 'ADMIN' && hasInspectionModule ? (
                  <FilterSelect
                    label="현장검수"
                    value={inspectionStatusFilter}
                    onChange={(v) => {
                      setInspectionStatusFilter(v);
                      patchInquiryListSearchParams((next) => {
                        if (v) next.set('inspectionStatus', v);
                        else next.delete('inspectionStatus');
                      });
                    }}
                    options={[
                      ['', '전체'],
                      ['NONE', '없음'],
                      ['IN_PROGRESS', '진행중'],
                      ['COMPLETED', '완료'],
                      ['VOID', '무효'],
                    ]}
                  />
                ) : null}
              </>
            )}
            chips={(
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 lg:gap-2">
                <ActiveFilters
                  items={inquiryActiveFilterChips}
                  onClearAll={inquiryActiveFilterChips.length > 1 ? () => inquiryActiveFilterChips.forEach((c) => c.onRemove()) : undefined}
                />
                {marketerOverview || marketerOverviewError ? (
                  <button
                    type="button"
                    aria-expanded={overviewOpen}
                    title="마케터별 접수 집계 펼치기·접기"
                    onClick={() => setOverviewOpen((v) => !v)}
                    className="inline-flex min-h-9 min-w-0 flex-1 basis-0 items-center gap-1 text-left text-fluid-2xs text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 lg:hidden"
                  >
                    <span className="truncate">{overviewSummaryText ?? '마케터별 집계를 못 불러왔습니다'}</span>
                    <span aria-hidden>{overviewOpen ? '▴' : '▾'}</span>
                  </button>
                ) : null}
                <div className="ml-auto flex min-w-0 shrink-0 flex-wrap items-center justify-end">
                  <ListPaginationBar
                    mode="summary"
                    shortOnMobile
                    page={listPage}
                    pageSize={listPageSize}
                    total={total}
                    onPageChange={handleListPageChange}
                    onPageSizeChange={handleListPageSizeChange}
                    compact
                  />
                </div>
              </div>
            )}
          >
            <span className="inline-flex items-center gap-1">
              <FilterSelect
                label="기준"
                value={dateBasis}
                defaultValue="createdAt"
                onChange={(v) => {
                  setMarketerStatsDay('');
                  setMarketerStatsFrom('');
                  setMarketerStatsTo('');
                  setCollaborationStatsDay('');
                  setCollaborationStatsFrom('');
                  setCollaborationStatsTo('');
                  setDateBasis(v as 'createdAt' | 'preferredDate');
                  patchInquiryListSearchParams((next) => {
                    next.delete('marketerStatsDay');
                    next.delete('marketerStatsFrom');
                    next.delete('marketerStatsTo');
                    next.delete('collaborationStatsDay');
                    next.delete('collaborationStatsFrom');
                    next.delete('collaborationStatsTo');
                  });
                }}
                options={[
                  ['createdAt', '접수일'],
                  ['preferredDate', '예약일'],
                ]}
              />
              <HelpTooltip text="접수일 기준 또는 예약일 기준으로 날짜 필터를 적용합니다." />
            </span>
            {me?.role === 'ADMIN' || me?.role === 'MARKETER' ? (
              <FilterSelect
                label="접수자"
                value={marketerFilterId}
                onChange={(v) => {
                  setMarketerStatsDay('');
                  setMarketerFilterId(v);
                  patchInquiryListSearchParams((next) => {
                    next.delete('marketerStatsDay');
                    if (v) next.set('createdById', v);
                    else next.delete('createdById');
                  });
                }}
                options={[
                  ['', '전체'],
                  [CREATED_BY_FILTER_UNASSIGNED, '미지정'],
                  ...(me && !marketers.some((u) => u.id === me.id)
                    ? [[me.id, formatStaffAttributionLabel({ name: me.name, loginId: me.email ?? '', role: me.role ?? 'ADMIN' })] as const]
                    : []),
                  ...marketers.map((m) => [m.id, formatStaffAttributionLabel({ name: m.name, loginId: m.email, role: m.role })] as const),
                ]}
              />
            ) : null}
            <FilterSelect
              label={hasExternalCo ? '팀장·타업체' : '팀장'}
              value={teamLeaderFilterId}
              onChange={(v) => setTeamLeaderFilterId(v)}
              options={[
                ['', '전체'],
                [TEAM_LEADER_FILTER_UNASSIGNED, '미배정'],
                ...filterableTeamLeaders.map((t) => [t.id, formatAssignableUserLabel(t)] as const),
              ]}
            />
            {operatingCompanies.length > 0 ? (
              <FilterSelect
                label="브랜드"
                value={operatingCompanyFilterId}
                onChange={(v) => setOperatingCompanyFilterId(v)}
                options={[
                  ['', '전체'],
                  ...operatingCompanies.map((oc) => [oc.id, `${oc.name}${!oc.isActive ? ' (비활성)' : ''}`] as const),
                ]}
              />
            ) : null}
            <FilterSelect
              label="상태"
              value={statusFilter}
              onChange={(v) => {
                setMarketerStatsDay('');
                setStatusFilter(v);
                patchInquiryListSearchParams((next) => {
                  if (v) next.set('status', v);
                  else next.delete('status');
                  next.delete('marketerStatsDay');
                  next.delete('q');
                });
              }}
              options={[
                ['', '전체'],
                ...STATUS_FILTER_VALUES.map((value) => [value, STATUS_LABELS[value] ?? value] as const),
              ]}
            />
          </FilterBar>
          <details
            open={overviewOpen}
            onToggle={(e) => setOverviewOpen(e.currentTarget.open)}
            className={`overflow-hidden rounded-xl border border-slate-200 bg-white [&_summary::-webkit-details-marker]:hidden ${overviewOpen ? '' : 'hidden'}`}
          >
            <summary className="flex min-h-9 cursor-pointer select-none items-center gap-1 px-3 py-1.5 text-fluid-2xs hover:bg-slate-50">
              <span className="shrink-0 whitespace-nowrap font-medium text-slate-800">마케터별 접수 집계</span>
              {marketerOverview && (
                <span className="min-w-0 truncate text-slate-500">
                  · {marketerOverview.periodKind === 'range'
                    ? formatInquiryDaySpan(marketerOverview.periodFrom, marketerOverview.periodTo)
                    : formatMonthKeyLabel(marketerOverview.monthKey)}{' '}
                  · 오늘 {marketerOverview.todayYmd}
                  · 전체 {overviewTotals.total} ·{' '}
                  <span className="font-semibold text-red-600">취소 {overviewTotals.cancel}</span> · 실제{' '}
                  {overviewTotals.actual}
                  · 부재 {marketerOverview.todayTotals.absent} · 보류 {marketerOverview.todayTotals.hold} · 요청{' '}
                  {marketerOverview.todayTotals.requested}
                </span>
              )}
              <HelpTooltip
                text="전체·취소·실제는 고른 달(또는 기간)에 접수한 건 기준입니다. 전체는 취소 포함, 실제는 전체에서 취소를 뺀 숫자입니다. 어제·오늘은 그날 접수한 건의 실제 숫자이고, 그날 취소가 있으면 옆에 빨갛게 보입니다. 부재·보류·요청은 오늘입니다. 숫자를 누르면 아래 목록이 그 조건으로 걸러지고, 행을 누르면 오늘 목록이 열립니다. 목록을 예약일로 봐도 이 숫자는 접수일 기준입니다."
                className="shrink-0"
              />
              <span className="ml-auto shrink-0 text-slate-500" aria-hidden>
                ▾
              </span>
            </summary>
            <div className="border-t border-slate-200 px-2 py-1.5">
            {marketerOverviewLoading ? (
              <p className="text-fluid-2xs text-slate-500">집계를 불러오는 중...</p>
            ) : marketerOverviewError ? (
              <div className="text-fluid-2xs">
                <p className="text-red-600">{marketerOverviewError}</p>
                <button
                  type="button"
                  onClick={() => void loadMarketerOverview()}
                  className="mt-1 text-fluid-2xs text-slate-700 underline hover:text-slate-900"
                >
                  다시 시도
                </button>
              </div>
            ) : marketerOverview ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] border-separate border-spacing-0 border-y-2 border-slate-900 text-fluid-xs">
                  <thead>
                    <tr className="bg-slate-50 text-slate-700">
                      <th className="border-b border-slate-900 px-2 py-1.5 text-left font-semibold">이름</th>
                      <th className="whitespace-nowrap border-b border-l border-slate-900 border-l-slate-200 px-1.5 py-1.5 text-center font-semibold">
                        전체
                        <span className="block text-[11px] font-medium text-slate-600">{overviewPeriodHeading(marketerOverview.periodKind, marketerOverview.monthKey)}</span>
                      </th>
                      <th className="whitespace-nowrap border-b border-slate-900 bg-red-50 px-1.5 py-1.5 text-center font-semibold text-red-600">
                        취소
                        <span className="block text-[11px] font-medium text-red-700">{overviewPeriodHeading(marketerOverview.periodKind, marketerOverview.monthKey)}</span>
                      </th>
                      <th className="whitespace-nowrap border-b border-r border-slate-900 border-r-slate-300 bg-blue-50 px-1.5 py-1.5 text-center font-semibold text-slate-900">
                        실제
                        <span className="block text-[11px] font-medium text-slate-600">전체 − 취소</span>
                      </th>
                      <th className="whitespace-nowrap border-b border-slate-900 px-1.5 py-1.5 text-center font-semibold">
                        어제
                        <span className="block text-[11px] font-medium text-slate-600">{overviewYesterdayYmd.slice(5).replace('-', '.')}</span>
                      </th>
                      <th className="whitespace-nowrap border-b border-r border-slate-900 border-r-slate-300 px-1.5 py-1.5 text-center font-semibold">
                        오늘
                        <span className="block text-[11px] font-medium text-slate-600">{marketerOverview.todayYmd.slice(5).replace('-', '.')}</span>
                      </th>
                      <th
                        className="whitespace-nowrap border-b border-slate-900 px-1.5 py-1.5 text-center font-medium text-slate-600"
                        title="협업 — 기간 · 오늘"
                      >
                        협업
                      </th>
                      <th className="whitespace-nowrap border-b border-slate-900 px-1.5 py-1.5 text-center font-medium text-slate-600">부재</th>
                      <th className="whitespace-nowrap border-b border-slate-900 px-1.5 py-1.5 text-center font-medium text-slate-600">보류</th>
                      <th className="whitespace-nowrap border-b border-slate-900 px-1.5 py-1.5 text-center font-medium text-slate-600">요청</th>
                      <th className="w-14 whitespace-nowrap border-b border-slate-900 px-1.5 py-1.5 text-center font-medium text-slate-600">일별</th>
                    </tr>
                  </thead>
                  <tbody className="text-slate-800">
                    {marketerOverview.marketers.map((m) => (
                      <tr
                        key={m.marketerId}
                        role={me?.role === 'ADMIN' || me?.role === 'MARKETER' ? 'button' : undefined}
                        tabIndex={me?.role === 'ADMIN' || me?.role === 'MARKETER' ? 0 : undefined}
                        onClick={() => {
                          if (me?.role === 'ADMIN' || me?.role === 'MARKETER') {
                            applyMarketerStatsListFilter(
                              m.marketerId,
                              marketerOverview?.todayYmd ?? kstTodayYmd(),
                              'actual',
                            );
                          }
                        }}
                        onKeyDown={(e) => {
                          if (me?.role !== 'ADMIN' && me?.role !== 'MARKETER') return;
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            applyMarketerStatsListFilter(
                              m.marketerId,
                              marketerOverview?.todayYmd ?? kstTodayYmd(),
                              'actual',
                            );
                          }
                        }}
                        className={`${
                          me?.role === 'ADMIN' || me?.role === 'MARKETER'
                            ? 'cursor-pointer hover:bg-slate-100 focus-visible:outline focus-visible:ring-2 focus-visible:ring-slate-400'
                            : ''
                        } ${
                          marketerFilterId === m.marketerId && (marketerStatsDay || (marketerStatsFrom && marketerStatsTo))
                            ? 'bg-blue-50/80'
                            : collaborationFilterId === m.marketerId &&
                                (collaborationStatsDay || (collaborationStatsFrom && collaborationStatsTo))
                              ? 'bg-violet-50/80'
                              : ''
                        }`}
                        title={
                          me?.role === 'ADMIN' || me?.role === 'MARKETER'
                            ? '행 클릭: 오늘 접수 목록 · 숫자: 그 조건의 목록 · 협업 앞 숫자: 그 기간 협업'
                            : undefined
                        }
                      >
                        <td className="border-b border-slate-100 px-2 py-1.5 font-medium">
                          {formatStaffAttributionLabel({
                            name: m.name,
                            loginId: m.loginId,
                            role: m.role,
                          })}
                        </td>
                        <td className="border-b border-l border-slate-100 border-l-slate-200 px-1.5 py-1.5 text-center tabular-nums">
                          <button
                            type="button"
                            disabled={me?.role !== 'ADMIN' && me?.role !== 'MARKETER'}
                            title="이 기간에 접수한 전체 목록(취소 포함)"
                            onClick={(e) => {
                              e.stopPropagation();
                              applyMarketerStatsRangeFilter(m.marketerId, marketerOverview.periodFrom, marketerOverview.periodTo, 'all');
                            }}
                            className="tabular-nums hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:no-underline"
                          >
                            {m.periodTotalCount ?? m.monthCount}
                          </button>
                        </td>
                        <td className="border-b border-slate-100 bg-red-50 px-1.5 py-1.5 text-center tabular-nums">
                          <button
                            type="button"
                            disabled={me?.role !== 'ADMIN' && me?.role !== 'MARKETER'}
                            title="이 기간 접수 중 취소된 목록"
                            onClick={(e) => {
                              e.stopPropagation();
                              applyMarketerStatsRangeFilter(m.marketerId, marketerOverview.periodFrom, marketerOverview.periodTo, 'cancel');
                            }}
                            className={`tabular-nums hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:no-underline${(m.periodCancelCount ?? 0) > 0 ? ' font-bold text-red-600' : ' text-slate-500'}`}
                          >
                            {m.periodCancelCount ?? 0}
                          </button>
                        </td>
                        <td className="border-b border-r border-slate-100 border-r-slate-300 bg-blue-50 px-1.5 py-1.5 text-center font-bold tabular-nums">
                          <button
                            type="button"
                            disabled={me?.role !== 'ADMIN' && me?.role !== 'MARKETER'}
                            title="이 기간 접수 중 취소를 뺀 목록"
                            onClick={(e) => {
                              e.stopPropagation();
                              applyMarketerStatsRangeFilter(m.marketerId, marketerOverview.periodFrom, marketerOverview.periodTo, 'actual');
                            }}
                            className="tabular-nums hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:no-underline"
                          >
                            {m.periodActualCount ?? m.monthCount}
                          </button>
                        </td>
                        <td className="border-b border-slate-100 px-1.5 py-1.5 text-center tabular-nums">
                          <button
                            type="button"
                            disabled={me?.role !== 'ADMIN' && me?.role !== 'MARKETER'}
                            title="어제 접수한 목록"
                            onClick={(e) => {
                              e.stopPropagation();
                              applyMarketerStatsListFilter(m.marketerId, overviewYesterdayYmd, 'actual');
                            }}
                            className="tabular-nums hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:no-underline"
                          >
                            {m.yesterdayActualCount ?? 0}
                          </button>
                          {(m.yesterdayCancelCount ?? 0) > 0 ? (
                            <span className="ml-1 text-[11px] font-bold text-red-600">취소 {m.yesterdayCancelCount}</span>
                          ) : null}
                        </td>
                        <td className="border-b border-r border-slate-100 border-r-slate-300 px-1.5 py-1.5 text-center tabular-nums">
                          <button
                            type="button"
                            disabled={me?.role !== 'ADMIN' && me?.role !== 'MARKETER'}
                            title="오늘 접수한 목록"
                            onClick={(e) => {
                              e.stopPropagation();
                              applyMarketerStatsListFilter(m.marketerId, marketerOverview.todayYmd, 'actual');
                            }}
                            className="tabular-nums hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:no-underline"
                          >
                            {m.todayActualCount ?? m.todayCount}
                          </button>
                          {(m.todayCancelCount ?? 0) > 0 ? (
                            <span className="ml-1 text-[11px] font-bold text-red-600">취소 {m.todayCancelCount}</span>
                          ) : null}
                        </td>
                        <td
                          className={`border-b border-slate-100 px-1.5 py-1.5 text-center tabular-nums text-slate-600 ${
                            me?.role === 'ADMIN' || me?.role === 'MARKETER'
                              ? 'cursor-pointer hover:bg-violet-100/80'
                              : ''
                          }`}
                          title="앞 숫자: 이 기간 협업 목록 · 뒤 숫자와 칸: 오늘 협업 목록"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (me?.role === 'ADMIN' || me?.role === 'MARKETER') {
                              applyCollaborationStatsListFilter(
                                m.marketerId,
                                marketerOverview?.todayYmd ?? kstTodayYmd(),
                              );
                            }
                          }}
                          onKeyDown={(e) => {
                            if (me?.role !== 'ADMIN' && me?.role !== 'MARKETER') return;
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              e.stopPropagation();
                              applyCollaborationStatsListFilter(
                                m.marketerId,
                                marketerOverview?.todayYmd ?? kstTodayYmd(),
                              );
                            }
                          }}
                          role={
                            me?.role === 'ADMIN' || me?.role === 'MARKETER' ? 'button' : undefined
                          }
                          tabIndex={me?.role === 'ADMIN' || me?.role === 'MARKETER' ? 0 : undefined}
                        >
                          <button
                            type="button"
                            disabled={me?.role !== 'ADMIN' && me?.role !== 'MARKETER'}
                            title="이 기간의 협업 목록"
                            onClick={(e) => {
                              e.stopPropagation();
                              applyCollaborationStatsRangeFilter(
                                m.marketerId,
                                marketerOverview.periodFrom,
                                marketerOverview.periodTo,
                              );
                            }}
                            className="tabular-nums hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 disabled:no-underline"
                          >
                            {m.monthCollaborationCount}
                          </button>
                          {' · '}
                          {m.todayCollaborationCount}
                        </td>
                        <td className="border-b border-slate-100 px-1.5 py-1.5 text-center tabular-nums text-slate-600">{m.todayAbsentCount}</td>
                        <td className="border-b border-slate-100 px-1.5 py-1.5 text-center tabular-nums text-slate-600">{m.todayHoldCount}</td>
                        <td className="border-b border-slate-100 px-1.5 py-1.5 text-center tabular-nums text-slate-600">{m.todayRequestedCount}</td>
                        <td className="border-b border-slate-100 px-1.5 py-1.5 text-center">
                          <InquiryMarketerDailyButton
                            onClick={(e) => {
                              e.stopPropagation();
                              setMarketerDailyModal({
                                marketerId: m.marketerId,
                                marketerName: m.name,
                              });
                            }}
                            title={`${m.name} 일별 접수 건수`}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-50 font-bold text-slate-900">
                      <td className="border-t border-slate-900 px-2 py-1.5">합계</td>
                      <td className="border-l border-t border-slate-900 border-l-slate-200 px-1.5 py-1.5 text-center tabular-nums">{overviewTotals.total}</td>
                      <td className="border-t border-slate-900 bg-red-100 px-1.5 py-1.5 text-center tabular-nums text-red-600">{overviewTotals.cancel}</td>
                      <td className="border-r border-t border-slate-900 border-r-slate-300 bg-blue-100 px-1.5 py-1.5 text-center tabular-nums">{overviewTotals.actual}</td>
                      <td className="border-t border-slate-900 px-1.5 py-1.5 text-center tabular-nums">{overviewTotals.yesterday}</td>
                      <td className="border-r border-t border-slate-900 border-r-slate-300 px-1.5 py-1.5 text-center tabular-nums">{overviewTotals.today}</td>
                      <td className="border-t border-slate-900 px-1.5 py-1.5 text-center tabular-nums text-slate-600">{overviewTotals.collab}</td>
                      <td className="border-t border-slate-900 px-1.5 py-1.5 text-center tabular-nums text-slate-600">{marketerOverview.todayTotals.absent}</td>
                      <td className="border-t border-slate-900 px-1.5 py-1.5 text-center tabular-nums text-slate-600">{marketerOverview.todayTotals.hold}</td>
                      <td className="border-t border-slate-900 px-1.5 py-1.5 text-center tabular-nums text-slate-600">{marketerOverview.todayTotals.requested}</td>
                      <td className="border-t border-slate-900 px-1.5 py-1.5" />
                    </tr>
                  </tfoot>
                </table>
              </div>
            ) : (
              <p className="text-fluid-2xs text-slate-500">집계 데이터가 없습니다.</p>
            )}
            </div>
          </details>
        </div>
      </div>

      {opsDrillParams ? (
        <p className="mb-1.5 rounded-lg border border-indigo-100 bg-indigo-50/70 px-2 py-1 text-fluid-2xs text-indigo-900 lg:mb-3 lg:px-3 lg:py-2 lg:text-fluid-xs">
          대시보드 시간대 필터:{' '}
          {opsDrillBannerLabel({
            fromYmd: opsDrillParams.fromYmd,
            toYmd: opsDrillParams.toYmd,
            kstHour: String(opsDrillParams.kstHour),
            label: opsDrillParams.statusEvent === 'RECEIVED' ? '접수 전환' : undefined,
          })}
        </p>
      ) : null}

      {apiError && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-lg text-red-700 text-fluid-sm">
          {apiError} (서버가 실행 중인지 확인하세요.)
        </div>
      )}

      <div className="brand-board min-w-0 overflow-x-hidden rounded-xl border border-slate-200/60 bg-white shadow-sm lg:rounded-2xl">
        {shouldShowListBlockingLoading(loading, items.length) ? (
          <div className="p-8 text-center text-slate-500 text-fluid-sm">로딩 중...</div>
        ) : items.length === 0 ? (
          <div className="p-8 text-center text-slate-500 text-fluid-sm">
            등록된 문의가 없습니다.
            <InquiryEmptyStartHint />
          </div>
        ) : (
          <>
            {!isLgUp ? (
            <>
            <div
              className={`${INQUIRY_MOBILE_CARD_LIST_CLASS}${editItem ? ' pointer-events-none' : ''}`}
              aria-hidden={editItem ? true : undefined}
            >
              {items.map((item, idx) => {
                const addrFull = inquiryListAddressFull(item.address, item.addressDetail);
                const addrShort = addressListShortSiGu(item.address);
                const mobileSpecsTail = formatInquiryMobileSpecsTail(item, oneRoomLabel);
                const collabMarketer = inquiryCollaborationMarketerName(item);
                const prevItem = idx > 0 ? items[idx - 1]! : null;
                return (
                  <div key={item.id} className={inquiryMobileCardShellClass(item, prevItem, isSoloOperator)}>
                    <div
                      className={`${INQUIRY_MOBILE_CARD_BODY_CLASS} flex items-start gap-1.5 sm:gap-2`}
                    >
                      <div
                        role="button"
                        tabIndex={0}
                        aria-label={`${item.customerName} 상세`}
                        onClick={() => openEdit(item)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            openEdit(item);
                          }
                        }}
                        className="min-w-0 flex-1 cursor-pointer"
                      >
                      <div className="flex items-start gap-1.5 sm:gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1 sm:gap-2">
                            <CustomerNameWithInternalTone
                              name={item.customerName}
                              tone={item.internalCustomerTone}
                              viewerRole={me?.role}
                              nameClassName="truncate text-fluid-xs font-semibold text-slate-900 sm:text-fluid-sm"
                            />
                            {item.claimMemo ? (
                              <span className="shrink-0 text-orange-600" title={item.claimMemo} aria-label="클레임">
                                ●
                              </span>
                            ) : null}
                            {item.inquiryNumber ? (
                              <span className="shrink-0 rounded bg-slate-900 px-1.5 py-0.5 font-mono text-fluid-2xs tabular-nums text-white">
                                {item.inquiryNumber}
                              </span>
                            ) : null}
                            <OperatingCompanyBadge company={item.operatingCompany} vividColorKey={brandVividColor(item.operatingCompany)} />
                      {item.tenantShare ? (
                        <TenantInquiryShareBadge share={item.tenantShare} compact />
                      ) : null}
                      {item.dbListing ? (
                        <InquiryDbMarketplaceBadge dbListing={item.dbListing} iconOnly />
                      ) : null}
                            <InquiryProfOptionsReviewListBadge item={item} />
                            <span
                              className={`shrink-0 rounded-full px-1.5 py-0.5 text-fluid-2xs font-semibold ring-1 ${
                                inquiryListServiceKindLabel(item) === '에어컨'
                                  ? 'bg-sky-100 text-sky-900 ring-sky-200/80'
                                  : 'bg-slate-100 text-slate-600 ring-slate-200'
                              }`}
                            >
                              {inquiryListServiceKindLabel(item)}
                            </span>
                            {!isInquirySourceHiddenFromUi(item.source) &&
                            shouldShowInquiryLeadPlatform(item.source) ? (
                              <span className="shrink-0 rounded-full bg-violet-50 px-1.5 py-0.5 text-fluid-2xs font-medium text-violet-800 ring-1 ring-violet-200/80">
                                {formatInquiryLeadPlatformLabel(item.source)}
                              </span>
                            ) : null}
                          </div>
                          {item.scheduleMemo?.trim() ? (
                            <p
                              className="mt-0.5 line-clamp-1 text-fluid-2xs text-slate-700 sm:mt-1 sm:text-fluid-xs"
                              title={item.scheduleMemo}
                            >
                              {item.scheduleMemo}
                            </p>
                          ) : null}
                          <p
                            className="mt-0.5 line-clamp-2 text-fluid-2xs leading-snug text-slate-500 sm:mt-1 sm:text-fluid-xs"
                            title={`접수 ${formatDateCompactWithWeekday(item.createdAt)} · ${inquiryMarketerLabel(item)}${collabMarketer ? ` · 협업 ${collabMarketer}` : ''} · ${mobileSpecsTail}`}
                          >
                            접수 {formatDateCompactWithWeekday(item.createdAt)} · {inquiryMarketerLabel(item)}
                            {collabMarketer ? (
                              <span className="text-slate-400"> · 협업 {collabMarketer}</span>
                            ) : null}
                            <span className="inline-flex min-w-0 max-w-full flex-wrap items-baseline gap-x-1 text-slate-600">
                              <span className="shrink-0 whitespace-nowrap break-keep">
                                · {mobileSpecsTail}
                              </span>
                              <OneRoomStructureChips
                                compact
                                className="min-w-0 max-w-[8rem]"
                                isOneRoom={item.isOneRoom}
                                oneRoomLoft={item.oneRoomLoft}
                                oneRoomSlidingPartition={item.oneRoomSlidingPartition}
                                structureBalconyNonExpanded={item.structureBalconyNonExpanded}
                                structurePartitionWall={item.structurePartitionWall}
                                structureOutdoorTerrace={item.structureOutdoorTerrace}
                                createdAt={item.createdAt}
                              />
                            </span>
                          </p>
                          <p className="mt-0.5 line-clamp-1 text-fluid-2xs leading-snug text-slate-600 sm:mt-1 sm:line-clamp-2 sm:text-fluid-xs" title={addrFull}>
                            <span className={regionTextClass(matchInquiryRegionRule(item.address, listDisplay.regionRules))}>{addrShort}</span>
                          </p>
                        </div>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1 text-fluid-2xs text-slate-700 sm:mt-2 sm:gap-2 sm:text-fluid-xs">
                        <span className="tabular-nums text-slate-800">
                          예약 {item.preferredDate ? formatDateCompactWithWeekday(item.preferredDate) : '—'}
                        </span>
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-fluid-2xs font-medium text-slate-800">
                          {item.preferredTime ? shortTimeSlotLabelForTenant(item.preferredTime) : '시간 미정'} · 주안{' '}
                          {formatDistanceFromJuan(item)}
                        </span>
                        <span
                          className={`rounded-md px-2 py-0.5 text-fluid-2xs font-medium ${
                            isInquiryLinkedOrderFormPendingSubmit(item)
                              ? 'bg-slate-100 text-slate-500 ring-1 ring-slate-200'
                              : 'bg-slate-200 text-slate-800'
                          }`}
                          title={
                            isInquiryLinkedOrderFormPendingSubmit(item)
                              ? `접수 상태: ${STATUS_LABELS[item.status] ?? item.status} · 발주서 고객 미제출`
                              : undefined
                          }
                        >
                            {inquiryListStatusBadgeText(item)}
                            </span>
                        <span
                          className="inline-flex items-center gap-0.5 rounded-md bg-slate-50 px-2 py-0.5 text-fluid-2xs text-slate-600 ring-1 ring-slate-200/80"
                          title="예약금 있음 O · 없음 X · 미정 —"
                        >
                          예약금 <InquiryListDepositMark item={item} />
                        </span>
                        <span
                          className="inline-flex items-center gap-1 rounded-md bg-slate-50 px-2 py-0.5 text-fluid-2xs text-slate-600 ring-1 ring-slate-200/80"
                          title="고객 발주 특이사항 · 발주서 첨부 사진"
                        >
                          특이사항{' '}
                          <InquiryListAttachmentOx
                            yes={inquiryListHasCustomerSpecialNotes(item)}
                            shortLabel="특이사항"
                          />
                          <span className="text-slate-300">·</span>
                          사진첨부{' '}
                          <InquiryListAttachmentOx
                            yes={inquiryListHasOrderFormPhotos(item.orderFormPhotoCount)}
                            shortLabel="사진첨부"
                          />
                        </span>
                          </div>
                      </div>
                      <InquiryCustomerCallButton
                        phone={item.customerPhone}
                        customerName={item.customerName}
                        disabled={Boolean(editItem)}
                        className="shrink-0 self-start rounded-lg bg-slate-900 px-2 py-1 text-center text-fluid-2xs font-semibold text-white hover:bg-slate-800 active:scale-[0.97] sm:rounded-xl sm:px-3.5 sm:py-2 sm:text-fluid-xs lg:hover:scale-[1.03] transition-all duration-200"
                      />
                    </div>
                    <div
                      className={INQUIRY_MOBILE_CARD_FOOTER_CLASS}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="grid w-full min-w-0 grid-cols-2 gap-2 sm:gap-3">
                        <div className="flex min-w-0 items-center gap-1 sm:gap-2">
                          <span className="w-7 shrink-0 text-left text-[11px] font-semibold leading-tight text-slate-500 sm:w-8 sm:text-fluid-2xs">
                            상태
                          </span>
                          <StatusQuickPicker
                            value={statusValueForPicker(item)}
                            onChange={(next) => handleStatusChange(item.id, next)}
                            disabled={saving}
                            compact
                          />
                        </div>
                        <div className="flex min-w-0 items-center gap-1 sm:gap-2">
                          <span className="w-7 shrink-0 text-left text-[11px] font-semibold leading-tight text-slate-500 sm:w-8 sm:text-fluid-2xs">
                            배정
                          </span>
                          <select
                            value={item.assignments[0]?.teamLeader?.id ?? ''}
                            onChange={(e) => {
                              const v = e.target.value;
                              if (v) void handleAssign(item.id, v);
                            }}
                            disabled={
                              assigningId === item.id ||
                              item.status === 'PENDING' ||
                              item.status === 'DEPOSIT_PENDING' ||
                              item.status === 'DEPOSIT_COMPLETED' ||
                              item.status === 'ORDER_FORM_PENDING' ||
                              item.status === 'ON_HOLD'
                            }
                            title={
                              isInquiryLinkedOrderFormPendingSubmit(item)
                                ? '발주서 링크는 발급됐으나 고객 미제출입니다. 고객이 제출하면 분배할 수 있습니다.'
                                : item.status === 'PENDING' || item.status === 'DEPOSIT_COMPLETED'
                                  ? '대기·입금완료 건은 발주서 연결·고객 제출 후 분배할 수 있습니다.'
                                  : item.status === 'DEPOSIT_PENDING'
                                    ? '입금대기 건은 입금 완료·발주서 생성 후 분배할 수 있습니다.'
                                    : item.status === 'ON_HOLD'
                                      ? '보류 건에는 분배할 수 없습니다.'
                                      : undefined
                            }
                            className="min-h-8 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] font-medium text-slate-700 focus:border-slate-300 focus:outline-none focus:ring-2 focus:ring-slate-900/10 sm:min-h-[34px] sm:px-2 sm:py-1 sm:text-fluid-2xs md:text-fluid-xs"
                          >
                            <option value="">미배정</option>
                            {filterableTeamLeaders.map((tl) => (
                              <option key={tl.id} value={tl.id}>
                                {formatAssignableUserLabel(tl)}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1 border-t border-slate-100 pt-1 sm:mt-2 sm:gap-1.5 sm:pt-2">
                        {item.status === 'DEPOSIT_PENDING' ? (
                          <>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleStatusChange(item.id, 'DEPOSIT_COMPLETED');
                              }}
                              disabled={saving}
                              className={`${INQUIRY_LIST_ACTION_BTN} text-sky-700`}
                            >
                              입금완료
                            </button>
                            <button
                              type="button"
                              onClick={() => openEdit(item)}
                              className={`${INQUIRY_LIST_ACTION_BTN} text-blue-600`}
                            >
                              메모
                            </button>
                            {canDeleteInquiry && (
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(item)}
                                className={`${INQUIRY_LIST_ACTION_BTN} text-red-600`}
                              >
                                삭제
                              </button>
                            )}
                          </>
                        ) : item.status === 'ORDER_FORM_PENDING' ? (
                          renderOrderFormPendingRowActions(item)
                        ) : item.status === 'DEPOSIT_COMPLETED' ? (
                          <>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                navigate(
                                  `/admin/inquiries/order-issue?pendingInquiryId=${encodeURIComponent(item.id)}`
                                );
                              }}
                              className={`${INQUIRY_LIST_ACTION_BTN} text-blue-700`}
                            >
                              발주서
                            </button>
                            <button
                              type="button"
                              onClick={() => openListIntakeEditModal(item)}
                              className={`${INQUIRY_LIST_ACTION_BTN} text-blue-600`}
                            >
                              수정
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCancelInquiry(item)}
                              disabled={saving}
                              className={`${INQUIRY_LIST_ACTION_BTN} text-slate-700`}
                            >
                              취소
                            </button>
                            {canDeleteInquiry && (
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(item)}
                                className={`${INQUIRY_LIST_ACTION_BTN} text-red-600`}
                              >
                                삭제
                              </button>
                            )}
                          </>
                        ) : (
                          <>
                            {(item.status === 'PENDING' || item.status === 'DEPOSIT_COMPLETED') && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  navigate(
                                    `/admin/inquiries/order-issue?pendingInquiryId=${encodeURIComponent(item.id)}`
                                  );
                                }}
                                className={`${INQUIRY_LIST_ACTION_BTN} text-blue-700`}
                              >
                                발주서 생성
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openEdit(item)}
                              className={`${INQUIRY_LIST_ACTION_BTN} text-blue-600`}
                            >
                              상세보기
                            </button>
                            <button
                              type="button"
                              onClick={() => openClaim(item)}
                              className={`${INQUIRY_LIST_ACTION_BTN} text-orange-600`}
                            >
                              클레임
                            </button>
                            {item.status !== 'CANCELLED' && (
                              <button
                                type="button"
                                onClick={() => handleCancelInquiry(item)}
                                disabled={saving}
                                className={`${INQUIRY_LIST_ACTION_BTN} text-slate-700`}
                              >
                                취소
                              </button>
                            )}
                            {canDeleteInquiry && (
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(item)}
                                className={`${INQUIRY_LIST_ACTION_BTN} text-red-600`}
                              >
                                삭제
                              </button>
                            )}
                            {item.status === 'CS_PROCESSING' && (
                              <button
                                type="button"
                                onClick={() => handleStatusChange(item.id, 'COMPLETED')}
                                disabled={saving}
                                className={`${INQUIRY_LIST_ACTION_BTN} text-green-600`}
                              >
                                완료
                              </button>
                            )}
                          </>
                        )}
                      </div>
                      </div>
                    </div>
                );
              })}
            </div>
            </>
            ) : null}

            {isLgUp ? (
            <div className="min-w-0 overflow-x-hidden">
            <SyncHorizontalScroll className="min-w-0 w-full">
            {listColumns.hideCss ? <style>{listColumns.hideCss}</style> : null}
            <table
              className="table-fixed border-collapse text-fluid-2xs xl:text-fluid-xs 2xl:text-fluid-sm max-w-none"
              data-inq-list-table
              style={{ width: `${listTableWidthRem * listColumns.widthRatio}rem`, minWidth: `${listTableWidthRem * listColumns.widthRatio}rem` }}
            >
              <colgroup>
                {listColumns.visible.map((c) => (
                  <col key={c.key} style={{ width: `${c.pct * listColumns.scale}%` }} />
                ))}
              </colgroup>
              <thead>
                <tr className="bg-slate-50/85 border-b border-slate-200/60">
                  {(() => {
                    const headCells: Record<string, ReactNode> = {
                      createdAt: (
                        <Fragment key="createdAt">
                          <InquiryListSortTh
                            label="접수일"
                            field="createdAt"
                            activeField={listSort.field}
                            activeDir={listSort.dir}
                            onSort={handleListSort}
                            className="sticky left-0 z-10 border-r border-slate-200/60 bg-slate-50/90 px-1 py-1.5 text-center text-fluid-2xs font-semibold xl:px-1.5 2xl:text-fluid-xs"
                          />
                        </Fragment>
                      ),
                      marketer: (
                        <Fragment key="marketer">
                          <th className="px-0.5 py-1.5 text-center text-[11px] font-semibold leading-tight text-slate-500 xl:px-1 2xl:text-fluid-xs">접수자</th>
                        </Fragment>
                      ),
                      service: (
                        <Fragment key="service">
                          <th className="px-0.5 py-1.5 text-center text-[11px] font-semibold leading-tight text-slate-500 xl:px-1 2xl:text-fluid-xs">서비스</th>
                        </Fragment>
                      ),
                      source: (
                        <Fragment key="source">
                          <th className="px-0.5 py-1.5 text-center text-[11px] font-semibold leading-tight text-slate-500 xl:px-1 2xl:text-fluid-xs">유입</th>
                        </Fragment>
                      ),
                      customer: (
                        <Fragment key="customer">
                          <th className="px-1 py-1.5 text-center text-fluid-2xs font-semibold text-slate-500 xl:px-1.5 2xl:text-fluid-xs">고객</th>
                        </Fragment>
                      ),
                      phone: (
                        <Fragment key="phone">
                          <th className="px-1 py-1.5 text-center text-fluid-2xs font-semibold text-slate-500 xl:px-1.5 2xl:text-fluid-xs">연락처</th>
                        </Fragment>
                      ),
                      address: (
                        <Fragment key="address">
                          <th className="px-1 py-1.5 text-center text-fluid-2xs font-semibold text-slate-500 xl:px-1.5 2xl:text-fluid-xs">주소</th>
                        </Fragment>
                      ),
                      area: (
                        <Fragment key="area">
                          <th className="px-0.5 py-1.5 text-center text-[11px] font-semibold leading-tight text-slate-500 xl:px-1 2xl:text-[12px]">
                            평수
                          </th>
                        </Fragment>
                      ),
                      preferredDate: (
                        <Fragment key="preferredDate">
                          <InquiryListSortTh
                            label="예약일"
                            field="preferredDate"
                            activeField={listSort.field}
                            activeDir={listSort.dir}
                            onSort={handleListSort}
                            className="px-1 py-1.5 text-center text-fluid-2xs font-semibold xl:px-1.5 2xl:text-fluid-xs"
                          />
                        </Fragment>
                      ),
                      timeDistance: (
                        <Fragment key="timeDistance">
                          <th
                            className="px-1 py-1.5 text-center text-fluid-2xs font-semibold text-slate-500 xl:px-1.5 2xl:text-fluid-xs"
                            title="희망 시간대 · 인천 주안 기준 직선거리"
                          >
                            시간·거리
                          </th>
                        </Fragment>
                      ),
                      status: (
                        <Fragment key="status">
                          <InquiryListSortTh
                            label="상태"
                            field="status"
                            activeField={listSort.field}
                            activeDir={listSort.dir}
                            onSort={handleListSort}
                            className="px-1 py-1.5 text-center text-fluid-2xs font-semibold xl:px-1.5 2xl:text-fluid-xs"
                          />
                        </Fragment>
                      ),
                      deposit: (
                        <Fragment key="deposit">
                          <th
                            className="px-0.5 py-1.5 text-center text-[11px] font-semibold leading-tight text-slate-500 xl:px-1 2xl:text-fluid-xs"
                            title="예약금 있음 O · 없음 X · 미정 —"
                          >
                            예약금
                          </th>
                        </Fragment>
                      ),
                      notes: (
                        <Fragment key="notes">
                          <th
                            className="px-0.5 py-1.5 text-center text-[11px] font-semibold leading-tight text-slate-500 xl:px-1 2xl:text-fluid-xs"
                            title="고객 발주 특이사항"
                          >
                            <span className="line-clamp-2 break-keep leading-tight">특이사항</span>
                          </th>
                        </Fragment>
                      ),
                      photos: (
                        <Fragment key="photos">
                          <th
                            className="px-0.5 py-1.5 text-center text-[11px] font-semibold leading-tight text-slate-500 xl:px-1 2xl:text-fluid-xs"
                            title="발주서 고객 첨부 사진"
                          >
                            <span className="line-clamp-2 break-keep leading-tight">사진첨부</span>
                          </th>
                        </Fragment>
                      ),
                      inspection: (
                        <Fragment key="inspection">
                          {hasInspectionModule ? (
                            <th className="px-1 py-1.5 text-center text-fluid-2xs font-semibold text-slate-500 xl:px-1.5 2xl:text-fluid-xs">현장검수</th>
                          ) : null}
                        </Fragment>
                      ),
                      leader: (
                        <Fragment key="leader">
                          <th className="px-1 py-1.5 text-center text-fluid-2xs font-semibold text-slate-500 xl:px-1.5 2xl:text-fluid-xs">팀장</th>
                        </Fragment>
                      ),
                      actions: (
                        <Fragment key="actions">
                          <th className="px-1 py-1.5 text-center text-fluid-2xs font-semibold text-slate-500 xl:px-1.5 2xl:text-fluid-xs">작업</th>
                        </Fragment>
                      ),
                    };
                    return listColumns.keys.map((k) => headCells[k]);
                  })()}
                </tr>
              </thead>
              <tbody>
                {items.map((item, idx) => {
                  const pinStyle = inquiryListPinTierStyle(item);
                  const prevItem = idx > 0 ? items[idx - 1]! : null;
                  const tierGroupTop =
                    pinStyle.isPinned &&
                    prevItem != null &&
                    inquiryListSortTier(prevItem) !== pinStyle.tier
                      ? pinStyle.groupTop
                      : '';
                  const pBorder = pinStyle.pBorder;
                  const hcTone =
                    inquiryListRowUsesHappyCallTone(item)
                      ? happyCallRowTone(
                          new Date(),
                          item.status,
                          item.preferredDate,
                          item.happyCallCompletedAt,
                          item.assignments.length > 0 || isSoloOperator,
                          item.createdAt,
                        )
                      : ('none' as const);
                  const rowBg = pinStyle.isPinned
                    ? pinStyle.rowBg
                    : hcTone === 'overdue'
                      ? 'bg-red-50/60'
                      : hcTone === 'pending'
                        ? 'bg-amber-50/50'
                        : '';
                  const stickyBg = pinStyle.isPinned
                    ? pinStyle.stickyBg
                    : hcTone === 'overdue'
                      ? 'bg-red-50/60'
                      : hcTone === 'pending'
                        ? 'bg-amber-50/50'
                        : pinStyle.stickyBg;
                  const stickyHover = pinStyle.isPinned
                    ? pinStyle.stickyHover
                    : hcTone === 'overdue'
                      ? 'group-hover:bg-red-100/40'
                      : hcTone === 'pending'
                        ? 'group-hover:bg-amber-100/45'
                        : pinStyle.stickyHover;
                  const stickyR = pinStyle.stickyR;
                  const rowHover = pinStyle.isPinned
                    ? pinStyle.rowHover
                    : hcTone === 'overdue'
                      ? 'hover:bg-red-100/50'
                      : hcTone === 'pending'
                        ? 'hover:bg-amber-100/40'
                        : pinStyle.rowHover;
                  const phoneLine = phoneListOneLine(item.customerPhone);
                  const regionRule = matchInquiryRegionRule(item.address, listDisplay.regionRules);
                  const regionRowCls = !pinStyle.isPinned && hcTone === 'none' ? regionRowBg(regionRule) : '';
                  const preferredMs = item.preferredDate ? new Date(item.preferredDate).getTime() : NaN;
                  const dateSoon =
                    listSoonCutoff != null &&
                    Number.isFinite(preferredMs) &&
                    preferredMs >= listSoonCutoff.from &&
                    preferredMs <= listSoonCutoff.to &&
                    item.status !== 'COMPLETED' &&
                    item.status !== 'CANCELLED' &&
                    item.status !== 'CANCEL_CONFIRMED';
                  const leaderMissing =
                    listDisplay.highlightUnassignedLeader &&
                    !isSoloOperator &&
                    item.status === 'RECEIVED' &&
                    item.assignments.length === 0;
                  const notesHot = listDisplay.highlightNotes && inquiryListHasCustomerSpecialNotes(item);
                  const sourceLabel = !isInquirySourceHiddenFromUi(item.source) ? formatInquiryLeadPlatformLabel(item.source) : '—';
                  const sourceColor = listDisplay.sourceColors[sourceLabel] ?? null;
                  const itemTotalWon = item.serviceTotalAmount ?? item.orderForm?.totalAmount ?? null;
                  const amountHot =
                    listDisplay.amountRule.minWon > 0 && itemTotalWon != null && itemTotalWon >= listDisplay.amountRule.minWon;
                  return (
                  <tr
                    key={item.id}
                    className={`cursor-pointer group active:bg-slate-100 ${rowBg} ${regionRowCls} ${rowHover} ${tierGroupTop}`}
                    onClick={() => openEdit(item)}
                    title={inquiryListPinRowTitle(item)}
                  >
                    {(() => {
                      const rowCells: Record<string, ReactNode> = {
                        createdAt: (
                          <Fragment key="createdAt">
                            <td
                              className={`sticky left-0 z-10 min-w-0 align-middle px-1 py-0.5 text-slate-700 xl:px-1.5 ${stickyBg} ${stickyR} ${pBorder} ${pinStyle.stickyLeft} ${stickyHover}`}
                            >
                              <span className="block leading-tight tabular-nums text-fluid-2xs xl:text-fluid-xs">
                                {formatDateCompactWithWeekday(item.createdAt)}
                              </span>
                              {item.inquiryNumber ? (
                                <span className="mt-0.5 block truncate text-fluid-2xs tabular-nums text-slate-500 xl:text-fluid-xs">
                                  {item.inquiryNumber}
                                </span>
                              ) : null}
                              {item.operatingCompany ? (
                                <span className="mt-0.5 block">
                                  <OperatingCompanyBadge company={item.operatingCompany} vividColorKey={brandVividColor(item.operatingCompany)} />
                                </span>
                              ) : null}
                              {item.tenantShare ? (
                                <span className="mt-0.5 block">
                                  <TenantInquiryShareBadge share={item.tenantShare} compact />
                                </span>
                              ) : null}
                              {item.dbListing ? (
                                <span className="mt-0.5 block">
                                  <InquiryDbMarketplaceBadge dbListing={item.dbListing} iconOnly />
                                </span>
                              ) : null}
                            </td>
                          </Fragment>
                        ),
                        marketer: (
                          <Fragment key="marketer">
                            <td
                              className={`min-w-0 px-0.5 py-0.5 align-middle text-center text-[9px] leading-snug text-slate-600 break-keep whitespace-normal xl:text-[11px] ${pBorder}`}
                            >
                              <InquiryListMarketerDisplay item={item} />
                            </td>
                          </Fragment>
                        ),
                        service: (
                          <Fragment key="service">
                            <td
                              className={`min-w-0 px-0.5 py-0.5 align-middle text-center text-[11px] font-medium leading-tight xl:text-fluid-2xs ${pBorder} ${
                                inquiryListServiceKindLabel(item) === '에어컨'
                                  ? 'text-sky-800'
                                  : 'text-slate-600'
                              }`}
                            >
                              {inquiryListServiceKindLabel(item)}
                            </td>
                          </Fragment>
                        ),
                        source: (
                          <Fragment key="source">
                            <td
                              className={`min-w-0 truncate px-0.5 py-0.5 align-middle text-center text-[11px] leading-tight text-slate-600 xl:px-1 xl:text-fluid-2xs ${pBorder}`}
                              title={formatInquiryLeadPlatformLabel(item.source)}
                            >
                              <span className={sourceChipClass(sourceColor)}>{sourceLabel}</span>
                            </td>
                          </Fragment>
                        ),
                        customer: (
                          <Fragment key="customer">
                            <td
                              className={`min-w-0 px-1 py-0.5 align-middle text-center text-fluid-2xs xl:px-1.5 xl:text-fluid-xs ${pBorder}`}
                              title={`${item.customerName}${item.claimMemo ? ' (클레임)' : ''}${amountHot ? ` · 총 ${itemTotalWon!.toLocaleString('ko-KR')}원` : ''}`}
                            >
                              <div className="mx-auto flex min-w-0 max-w-full flex-col items-center leading-snug">
                                <div className="inline-flex min-w-0 max-w-full flex-wrap items-center justify-center gap-x-0.5 gap-y-0">
                                  <CustomerNameWithInternalTone
                                    name={item.customerName}
                                    tone={item.internalCustomerTone}
                                    viewerRole={me?.role}
                                    nameClassName={`break-keep font-medium ${amountHot ? amountTextClass(listDisplay.amountRule.color, listDisplay.amountRule.bold) : 'text-slate-900'}`}
                                  />
                                  {amountHot ? (
                                    <span className="shrink-0" aria-label="큰 금액">
                                      💰
                                    </span>
                                  ) : null}
                                  {item.claimMemo ? (
                                    <span className="shrink-0 text-orange-600" title={item.claimMemo}>
                                      ●
                                    </span>
                                  ) : null}
                                </div>
                                {item.scheduleMemo?.trim() ? (
                                  <div
                                    className="mt-0.5 max-w-full break-keep text-fluid-2xs font-normal leading-snug text-slate-500"
                                    title={item.scheduleMemo}
                                  >
                                    {item.scheduleMemo}
                                  </div>
                                ) : null}
                              </div>
                            </td>
                          </Fragment>
                        ),
                        phone: (
                          <Fragment key="phone">
                            <td
                              className={`min-w-0 whitespace-nowrap px-1 py-0.5 align-middle text-center text-fluid-2xs tabular-nums text-slate-700 xl:px-1.5 xl:text-fluid-xs ${pBorder}`}
                              title={item.customerPhone}
                            >
                              {phoneLine}
                            </td>
                          </Fragment>
                        ),
                        address: (
                          <Fragment key="address">
                            <td
                              className={`min-w-0 px-1 py-0.5 align-middle text-center text-fluid-2xs leading-snug text-slate-600 xl:px-1.5 xl:text-fluid-xs ${pBorder}`}
                              title={inquiryListAddressFull(item.address, item.addressDetail)}
                            >
                              <span className={`block break-keep ${regionTextClass(regionRule)}`}>{addressListShortSiGu(item.address)}</span>
                            </td>
                          </Fragment>
                        ),
                        area: (
                          <Fragment key="area">
                            <td
                              className={`min-w-[6.75rem] px-0.5 py-0.5 align-middle text-center text-[11px] leading-tight tabular-nums text-slate-600 xl:min-w-[7.5rem] xl:px-1 xl:py-0.5 2xl:text-[12px] ${pBorder}`}
                              onClick={(e) => e.stopPropagation()}
                            >
                              <InquiryListQuickEditTrigger
                                label="평수·방"
                                onClick={() => setListQuickEdit({ field: 'area', item })}
                              >
                                <span
                                  className="flex w-full flex-col items-center justify-center gap-0 leading-tight"
                                  title={formatInquiryAreaKoLine(item)}
                                >
                                  {/* 1줄: 평수·원/투룸 — 말줄임 금지 */}
                                  <span className="whitespace-nowrap break-keep">
                                    {formatInquiryListAreaOrServiceLabel(item, { oneRoomLabel })}
                                  </span>
                                  {/* 2줄: 구조 compact 만 말줄임 */}
                                  <OneRoomStructureChips
                                    compact
                                    className="max-w-full"
                                    isOneRoom={item.isOneRoom}
                                    oneRoomLoft={item.oneRoomLoft}
                                    oneRoomSlidingPartition={item.oneRoomSlidingPartition}
                                    structureBalconyNonExpanded={item.structureBalconyNonExpanded}
                                    structurePartitionWall={item.structurePartitionWall}
                                    structureOutdoorTerrace={item.structureOutdoorTerrace}
                                    createdAt={item.createdAt}
                                  />
                                </span>
                              </InquiryListQuickEditTrigger>
                            </td>
                          </Fragment>
                        ),
                        preferredDate: (
                          <Fragment key="preferredDate">
                            <td
                              className={`min-w-0 truncate px-1 py-0.5 align-middle text-center xl:px-1.5 ${dateSoon ? 'bg-red-50 font-bold text-red-700' : 'text-slate-600'} ${pBorder}`}
                              onClick={(e) => e.stopPropagation()}
                              title={dateSoon ? `예약일이 ${listDisplay.soonDays}일 안이에요` : undefined}
                            >
                              <InquiryListQuickEditTrigger
                                label="예약일"
                                onClick={() => setListQuickEdit({ field: 'date', item })}
                              >
                                <span className="block leading-tight tabular-nums text-fluid-2xs xl:text-fluid-xs">
                                  {formatDateCompactWithWeekday(item.preferredDate)}
                                </span>
                              </InquiryListQuickEditTrigger>
                            </td>
                          </Fragment>
                        ),
                        timeDistance: (
                          <Fragment key="timeDistance">
                            <td
                              className={`min-w-0 truncate px-1 py-0.5 align-middle text-center text-slate-600 xl:px-1.5 ${pBorder}`}
                              onClick={(e) => e.stopPropagation()}
                            >
                              <InquiryListQuickEditTrigger
                                label="시간"
                                onClick={() => setListQuickEdit({ field: 'time', item })}
                                className="block"
                              >
                                <span className="block leading-tight text-fluid-2xs xl:text-fluid-xs">
                                  {item.preferredTime ? shortTimeSlotLabelForTenant(item.preferredTime) : '-'}
                                </span>
                                <span className="mt-0.5 block truncate text-fluid-2xs tabular-nums text-slate-500 pointer-events-none">
                                  {formatDistanceFromJuan(item)}
                                </span>
                              </InquiryListQuickEditTrigger>
                            </td>
                          </Fragment>
                        ),
                        status: (
                          <Fragment key="status">
                            <td className={`min-w-0 px-1 py-0.5 align-middle text-center xl:px-1.5 ${pBorder}`} onClick={(e) => e.stopPropagation()}>
                              <StatusQuickPicker
                                value={item.status}
                                onChange={(next) => handleStatusChange(item.id, next)}
                                disabled={saving}
                                compact
                              />
                              {isInquiryLinkedOrderFormPendingSubmit(item) && item.status !== 'ORDER_FORM_PENDING' ? (
                                <span
                                  className="mt-0.5 block text-center text-fluid-2xs text-slate-500 xl:text-fluid-xs"
                                  title="발주서 목록과 동일: 고객 제출 전"
                                >
                                  발주서 · 미제출
                                </span>
                              ) : null}
                              {item.profOptionsAmountReviewPending || item.profOptionsAmountReviewCompleted ? (
                                <div className="mt-1 flex justify-center">
                                  <InquiryProfOptionsReviewListBadge item={item} />
                                </div>
                              ) : null}
                            </td>
                          </Fragment>
                        ),
                        deposit: (
                          <Fragment key="deposit">
                            <td
                              className={`min-w-0 px-0.5 py-0.5 align-middle text-center xl:px-1 ${pBorder}`}
                              title={
                                inquiryDepositPresence(item) === 'yes'
                                  ? '예약금 있음'
                                  : inquiryDepositPresence(item) === 'no'
                                    ? '예약금 없음'
                                    : '예약금 미정'
                              }
                            >
                              <InquiryListDepositMark item={item} />
                            </td>
                          </Fragment>
                        ),
                        notes: (
                          <Fragment key="notes">
                            <td
                              className={`min-w-0 px-0.5 py-0.5 align-middle text-center xl:px-1 ${notesHot ? 'bg-amber-100' : ''} ${pBorder}`}
                              title={
                                inquiryListHasCustomerSpecialNotes(item)
                                  ? '고객 발주 특이사항 있음'
                                  : '고객 발주 특이사항 없음'
                              }
                            >
                              <InquiryListAttachmentOx
                                yes={inquiryListHasCustomerSpecialNotes(item)}
                                shortLabel="특이사항"
                              />
                            </td>
                          </Fragment>
                        ),
                        photos: (
                          <Fragment key="photos">
                            <td
                              className={`min-w-0 px-0.5 py-0.5 align-middle text-center xl:px-1 ${pBorder}`}
                              title={
                                inquiryListHasOrderFormPhotos(item.orderFormPhotoCount)
                                  ? `발주서 첨부 사진 ${item.orderFormPhotoCount ?? 0}장`
                                  : '발주서 첨부 사진 없음'
                              }
                            >
                              <InquiryListAttachmentOx
                                yes={inquiryListHasOrderFormPhotos(item.orderFormPhotoCount)}
                                shortLabel="사진첨부"
                              />
                            </td>
                          </Fragment>
                        ),
                        inspection: (
                          <Fragment key="inspection">
                            {hasInspectionModule ? (
                              <td className={`min-w-0 px-1 py-0.5 align-middle text-center xl:px-1.5 ${pBorder}`}>
                                <InspectionProgressBadge summary={item.inspectionSummary} variant="list" />
                              </td>
                            ) : null}
                          </Fragment>
                        ),
                        leader: (
                          <Fragment key="leader">
                            <td
                              className={`min-w-0 px-1 py-0.5 align-middle xl:px-1.5 ${leaderMissing ? 'bg-red-100' : ''} ${pBorder}`}
                              onClick={(e) => e.stopPropagation()}
                              title={leaderMissing ? '접수됐는데 팀장이 아직 없어요' : undefined}
                            >
                              <select
                                value={item.assignments[0]?.teamLeader?.id ?? ''}
                                onChange={(e) => {
                                  const v = e.target.value;
                                  if (v) handleAssign(item.id, v);
                                }}
                                disabled={
                                  assigningId === item.id ||
                                  item.status === 'PENDING' ||
                                  item.status === 'DEPOSIT_PENDING' ||
                                  item.status === 'DEPOSIT_COMPLETED' ||
                                  item.status === 'ORDER_FORM_PENDING' ||
                                  item.status === 'ON_HOLD'
                                }
                                title={
                                  formatInquiryTeamSummary(item) +
                                  (isInquiryLinkedOrderFormPendingSubmit(item)
                                    ? ' · 발주서 링크는 발급됐으나 고객 미제출입니다. 고객이 제출하면 분배할 수 있습니다.'
                                    : item.status === 'PENDING' || item.status === 'DEPOSIT_COMPLETED'
                                      ? ' · 대기·입금완료 건은 발주서 연결·고객 제출 후 분배할 수 있습니다.'
                                      : item.status === 'DEPOSIT_PENDING'
                                        ? ' · 입금대기 건은 입금 완료·발주서 생성 후 분배할 수 있습니다.'
                                        : item.status === 'ON_HOLD'
                                          ? ' · 보류 건에는 분배할 수 없습니다.'
                                          : '')
                                }
                                className="w-full min-w-0 max-w-full rounded-lg border border-slate-200 px-1 py-0.5 text-fluid-2xs focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300 bg-white"
                              >
                                <option value="">미배정</option>
                                {filterableTeamLeaders.map((tl) => (
                                  <option key={tl.id} value={tl.id}>
                                    {formatAssignableUserLabel(tl)}
                                  </option>
                                ))}
                              </select>
                            </td>
                          </Fragment>
                        ),
                        actions: (
                          <Fragment key="actions">
                            <td
                              className={`min-w-0 align-middle px-1 py-0.5 xl:px-1.5 ${pBorder} ${pinStyle.stickyRight}`}
                              onClick={(e) => e.stopPropagation()}
                            >
                              <div className="flex flex-wrap content-start items-center justify-start gap-1">
                                {item.status === 'DEPOSIT_PENDING' ? (
                                  <>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        void handleStatusChange(item.id, 'DEPOSIT_COMPLETED');
                                      }}
                                      disabled={saving}
                                      className={`${INQUIRY_LIST_ACTION_BTN} text-sky-700`}
                                    >
                                      입금완료
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => openEdit(item)}
                                      className={`${INQUIRY_LIST_ACTION_BTN} text-blue-600`}
                                    >
                                      메모
                                    </button>
                                    {canDeleteInquiry && (
                                      <button
                                        type="button"
                                        onClick={() => setDeleteTarget(item)}
                                        className={`${INQUIRY_LIST_ACTION_BTN} text-red-600`}
                                      >
                                        삭제
                                      </button>
                                    )}
                                  </>
                                ) : item.status === 'ORDER_FORM_PENDING' ? (
                                  renderOrderFormPendingRowActions(item)
                                ) : item.status === 'DEPOSIT_COMPLETED' ? (
                                  <>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        navigate(
                                          `/admin/inquiries/order-issue?pendingInquiryId=${encodeURIComponent(item.id)}`
                                        );
                                      }}
                                      className={`${INQUIRY_LIST_ACTION_BTN} text-blue-700`}
                                    >
                                      발주서
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => openListIntakeEditModal(item)}
                                      className={`${INQUIRY_LIST_ACTION_BTN} text-blue-600`}
                                    >
                                      수정
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleCancelInquiry(item)}
                                      disabled={saving}
                                      className={`${INQUIRY_LIST_ACTION_BTN} text-slate-700`}
                                    >
                                      취소
                                    </button>
                                    {canDeleteInquiry && (
                                      <button
                                        type="button"
                                        onClick={() => setDeleteTarget(item)}
                                        className={`${INQUIRY_LIST_ACTION_BTN} text-red-600`}
                                      >
                                        삭제
                                      </button>
                                    )}
                                  </>
                                ) : (
                                  <>
                                    {(item.status === 'PENDING' || item.status === 'DEPOSIT_COMPLETED') && (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          navigate(
                                            `/admin/inquiries/order-issue?pendingInquiryId=${encodeURIComponent(item.id)}`
                                          );
                                        }}
                                        className={`${INQUIRY_LIST_ACTION_BTN} text-blue-700`}
                                      >
                                        발주서
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => openEdit(item)}
                                      className={`${INQUIRY_LIST_ACTION_BTN} text-blue-600`}
                                    >
                                      상세
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => openClaim(item)}
                                      className={`${INQUIRY_LIST_ACTION_BTN} text-orange-600`}
                                    >
                                      클레임
                                    </button>
                                    {item.status !== 'CANCELLED' && (
                                      <button
                                        type="button"
                                        onClick={() => handleCancelInquiry(item)}
                                        disabled={saving}
                                        className={`${INQUIRY_LIST_ACTION_BTN} text-slate-700`}
                                      >
                                        취소
                                      </button>
                                    )}
                                    {canDeleteInquiry && (
                                      <button
                                        type="button"
                                        onClick={() => setDeleteTarget(item)}
                                        className={`${INQUIRY_LIST_ACTION_BTN} text-red-600`}
                                      >
                                        삭제
                                      </button>
                                    )}
                                    {item.status === 'CS_PROCESSING' && (
                                      <button
                                        type="button"
                                        onClick={() => handleStatusChange(item.id, 'COMPLETED')}
                                        disabled={saving}
                                        className={`${INQUIRY_LIST_ACTION_BTN} text-green-600`}
                                      >
                                        완료
                                      </button>
                                    )}
                                  </>
                                )}
                              </div>
                            </td>
                          </Fragment>
                        ),
                      };
                      return listColumns.keys.map((k) => rowCells[k]);
                    })()}
                  </tr>
                  );
                })}
              </tbody>
            </table>
            </SyncHorizontalScroll>
            </div>
            ) : null}
          </>
        )}
        {!shouldShowListBlockingLoading(loading, items.length) ? (
          <>
            <div className="border-t border-slate-100 px-2 py-1.5 text-fluid-2xs text-slate-600 sm:px-4 sm:py-2 sm:text-fluid-xs">
              {collaborationStatsFrom && collaborationStatsTo ? (
                <>
                  협업 · 집계 기준 {formatInquiryDaySpan(collaborationStatsFrom, collaborationStatsTo)}
                  <span className="text-slate-500"> (예약완료·접수일·협업 마케터)</span>
                </>
              ) : collaborationStatsDay ? (
                <>
                  협업 · 집계 기준 {collaborationStatsDay}
                  <span className="text-slate-500"> (예약완료·접수일·협업 마케터)</span>
                </>
              ) : marketerStatsFrom && marketerStatsTo ? (
                <>
                  예약완료 · 집계 기준 {formatInquiryDaySpan(marketerStatsFrom, marketerStatsTo)}
                  <span className="text-slate-500"> (접수일·담당 마케터)</span>
                </>
              ) : marketerStatsDay ? (
                <>
                  예약완료 · 집계 기준 {marketerStatsDay}
                  <span className="text-slate-500"> (접수일·담당 마케터)</span>
                </>
              ) : datePreset === 'today' ? (
                '오늘 접수'
              ) : datePreset === 'month' ? (
                `${monthKey}`
              ) : datePreset === 'day' ? (
                formatInquiryDaySpan(dayFrom, dayTo)
              ) : (
                '전체 기간'
              )}
              {(me?.role === 'ADMIN' || me?.role === 'MARKETER') && marketerFilterId ? (
                <>
                  {' · '}
                  접수자: {labelForMarketerFilter(marketerFilterId, me, marketers)}
                </>
              ) : null}
              {(me?.role === 'ADMIN' || me?.role === 'MARKETER') && collaborationFilterId ? (
                <>
                  {' · '}
                  협업: {labelForMarketerFilter(collaborationFilterId, me, marketers)}
                </>
              ) : null}
              {(collaborationStatsDay || marketerStatsDay) && total >= 0 ? (
                <>
                  {' · '}
                  <span className="font-medium tabular-nums text-slate-800">{total}건</span>
                  <span className="text-slate-500"> (집계와 동일 조건)</span>
                </>
              ) : null}
              {operatingCompanyFilterId ? (
                <>
                  {' · '}
                  {(() => {
                    const oc = operatingCompanies.find((o) => o.id === operatingCompanyFilterId);
                    return oc ? (
                      <OperatingCompanyBadge
                        company={{
                          id: oc.id,
                          name: oc.name,
                          slug: oc.slug,
                          isActive: oc.isActive,
                        }}
                      />
                    ) : (
                      <span>브랜드: {operatingCompanyFilterId}</span>
                    );
                  })()}
                </>
              ) : null}
              {sourceFilterId ? (
                <>
                  {' · '}
                  유입: {formatInquiryLeadPlatformLabel(sourceFilterId)}
                </>
              ) : null}
              <span className="hidden lg:inline">
                {' '}
                · 행을 누르면 상세 · 표는 고정 비율 · 좁을 때 하단 가로 스크롤
              </span>
            </div>
            <ListPaginationBar
              mode="nav"
              page={listPage}
              pageSize={listPageSize}
              total={total}
              onPageChange={handleListPageChange}
              onPageSizeChange={handleListPageSizeChange}
              compact
            />
          </>
        ) : null}
      </div>

      {createPortal(
        <ConfirmPasswordModal
          open={!!deleteTarget}
          title={
            deleteTarget
              ? `「${deleteTarget.customerName}」 접수를 휴지통으로 이동합니다. 30일 후 자동 영구 삭제되며, 관리자 전용 → 휴지통에서 복구할 수 있습니다.`
              : ''
          }
          confirmLabel="삭제"
          onClose={() => setDeleteTarget(null)}
          onConfirm={async (password) => {
            if (!token || !deleteTarget) return;
            await deleteInquiry(token, deleteTarget.id, password);
            refresh(true);
          }}
        />,
        document.body
      )}

      {orderCustomerPreview &&
        createPortal(
          <div
            className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-black/40"
            role="presentation"
            onClick={() => closeOrderCustomerPreviewModal()}
          >
            <div
              className="relative flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-lg bg-white shadow-xl"
              role="dialog"
              aria-modal="true"
              aria-labelledby="inquiry-order-preview-modal-title"
              onClick={(e) => e.stopPropagation()}
            >
              <ModalCloseButton onClick={() => closeOrderCustomerPreviewModal()} />
              <div className="shrink-0 border-b border-slate-200 px-4 pb-3 pt-4 pr-14">
                <h2 id="inquiry-order-preview-modal-title" className="text-lg font-semibold text-slate-900">
                  고객 발송 · 발주서
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  {orderCustomerPreview.order.customerName} · 총액{' '}
                  {orderCustomerPreview.order.totalAmount.toLocaleString('ko-KR')}원
                  {orderCustomerPreview.order.createdBy ? (
                    <span className="mt-0.5 block text-[12px] text-slate-500">
                      담당: {labelOrderFormIssuer(orderCustomerPreview.order.createdBy)}
                    </span>
                  ) : null}
                </p>
              </div>
              <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
                <section>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <h3 className="text-fluid-sm font-semibold text-slate-800">발송용 메시지</h3>
                    <button
                      type="button"
                      onClick={() => void handleCopyOrderCustomerShareMessage()}
                      disabled={brandMsgConfigLoading || !orderCustomerSharePreviewContent}
                      className="shrink-0 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-fluid-2xs font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50"
                    >
                      메시지 복사
                    </button>
                  </div>
                  {brandMsgConfigLoading ? (
                    <p className="text-sm text-slate-600">불러오는 중…</p>
                  ) : (
                    <pre className="max-h-48 overflow-y-auto whitespace-pre-wrap break-words rounded border border-slate-200 bg-slate-50 p-3 font-sans text-sm text-slate-800">
                      {orderCustomerSharePreviewContent?.message ?? ''}
                    </pre>
                  )}
                </section>
                <section>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <h3 className="text-fluid-sm font-semibold text-slate-800">발주서 링크</h3>
                    <button
                      type="button"
                      onClick={() => void handleCopyOrderCustomerShareLink()}
                      disabled={!orderCustomerSharePreviewContent}
                      className="shrink-0 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-fluid-2xs font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50"
                    >
                      링크 복사
                    </button>
                  </div>
                  <textarea
                    readOnly
                    rows={3}
                    className="w-full resize-none rounded border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900"
                    value={orderCustomerSharePreviewContent?.url ?? ''}
                    onFocus={(e) => e.target.select()}
                  />
                </section>
              </div>
              <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-slate-200 px-4 py-3">
                <button
                  type="button"
                  onClick={() => openOrderFormNewTab(orderCustomerPreview.inquiry)}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2"
                >
                  새 창에서 열기
                </button>
                <button
                  type="button"
                  onClick={() => closeOrderCustomerPreviewModal()}
                  className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2"
                >
                  닫기
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      <PreferredDateCalendarModal
        open={inquiryEditPreferredCalOpen}
        onClose={() => setInquiryEditPreferredCalOpen(false)}
        token={token ?? ''}
        initialYmd={editForm.preferredDate}
        onSelect={(ymd) => setEditForm((p) => ({ ...p, preferredDate: ymd }))}
      />

      <InquiryListFieldQuickEditModal
        open={listQuickEdit != null}
        field={listQuickEdit?.field ?? null}
        item={listQuickEdit?.item ?? null}
        token={token}
        staffRole={me?.role}
        onClose={() => setListQuickEdit(null)}
        onSaved={() => refresh(false)}
      />

      {/* 클레임·상세 모달은 body로 포털 (AdminLayout main overflow 등에 잘리지 않도록) */}
      {claimItem &&
        createPortal(
          <div className="fixed inset-0 z-[200] flex items-start justify-center overflow-y-auto overscroll-y-contain bg-black/40 px-4 py-6 sm:py-10 pt-[max(1.5rem,env(safe-area-inset-top))]">
            <div className="relative my-auto w-full max-w-md shrink-0 rounded-lg bg-white p-6 shadow-xl">
              <ModalCloseButton onClick={closeClaimModal} />
              <h2 className="text-lg font-semibold text-slate-800 mb-4 pr-10">
                C/S 등록 - {claimItem.customerName}
              </h2>
              <p className="text-fluid-xs text-slate-500 mb-2">클레임 내용을 입력하면 상태가 C/S 처리중으로 변경됩니다.</p>
              <textarea
                value={claimMemo}
                onChange={(e) => setClaimMemo(e.target.value)}
                rows={4}
                placeholder="고객 클레임 내용을 입력하세요"
                className="w-full px-3 py-2 border border-slate-300 rounded text-fluid-sm mb-4"
              />
              <div className="mb-4 rounded-lg border border-slate-200 bg-slate-50/80 px-3 py-3">
                <p className="text-fluid-xs font-medium text-slate-800 mb-1">클레임 사진 (선택)</p>
                <p className="text-fluid-2xs text-slate-500 mb-2">
                  최대 20장 · JPG·PNG 등 (서버에 Cloudinary 설정이 있어야 업로드됩니다)
                </p>
                <input
                  ref={claimPhotoInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  multiple
                  className="sr-only"
                  disabled={saving}
                  onChange={(e) => {
                    const list = e.target.files;
                    e.target.value = '';
                    const raw = Array.from(list ?? []).filter((f) => f.type.startsWith('image/'));
                    if (raw.length === 0) return;
                    setClaimPhotoFiles((prev) => [...prev, ...raw].slice(0, 20));
                  }}
                />
                <button
                  type="button"
                  disabled={saving || claimPhotoFiles.length >= 20}
                  onClick={() => claimPhotoInputRef.current?.click()}
                  className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 text-fluid-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50 touch-manipulation"
                >
                  사진 추가 ({claimPhotoFiles.length}/20)
                </button>
                {claimPhotoFiles.length > 0 && (
                  <ul className="mt-2 max-h-32 overflow-y-auto space-y-1 text-fluid-xs text-slate-700">
                    {claimPhotoFiles.map((f, i) => (
                      <li
                        key={`${i}-${f.name}-${f.size}-${f.lastModified}`}
                        className="flex items-center justify-between gap-2 min-w-0"
                      >
                        <span className="truncate" title={f.name}>
                          {f.name}
                        </span>
                        <button
                          type="button"
                          disabled={saving}
                          className="shrink-0 text-red-600 hover:underline disabled:opacity-50"
                          onClick={() => setClaimPhotoFiles((prev) => prev.filter((_, j) => j !== i))}
                        >
                          제거
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleSaveClaim}
                  disabled={saving}
                  className="px-4 py-2 bg-orange-600 text-white rounded text-fluid-sm font-medium hover:bg-orange-700 disabled:opacity-50"
                >
                  {saving ? '저장 중...' : 'C/S 등록'}
                </button>
                <button
                  type="button"
                  onClick={closeClaimModal}
                  className="px-4 py-2 border border-slate-300 rounded text-fluid-sm font-medium hover:bg-slate-50"
                >
                  취소
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {editItem &&
        !token &&
        createPortal(
          <div
            className="modal-mobile-safe-overlay fixed inset-0 z-[500] flex flex-col justify-end p-0 sm:flex-row sm:items-center sm:justify-center sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="inquiry-edit-title"
          >
            <div className="absolute inset-0 bg-black/40" aria-hidden />
            <div
              className="modal-mobile-fullscreen-panel relative z-10 flex max-w-2xl flex-col rounded-t-2xl bg-white shadow-xl sm:h-auto sm:max-h-[min(92dvh,880px)] sm:flex-none sm:rounded-lg"
              onClick={(e) => e.stopPropagation()}
            >
            <div className="relative shrink-0 border-b border-slate-100 px-5 pt-4 pb-3 sm:px-6 sm:pt-5">
            <ModalCloseButton onClick={() => setEditItem(null)} />
            <h2 id="inquiry-edit-title" className="text-lg font-semibold text-slate-800 mb-1 pr-10 sm:pr-12">
              접수 수정
              {editItem.inquiryNumber ? (
                <span className="ml-2 text-fluid-sm font-normal text-slate-500 tabular-nums">
                  · {editItem.inquiryNumber}
                </span>
              ) : null}
            </h2>
            <p className="text-fluid-sm text-slate-500 mb-4">필요한 항목을 바로 수정한 뒤 저장하세요.</p>
            {inquiryHasIssuedCashbill(editItem) || inquiryHasIssuedTaxInvoice(editItem) ? (
              <div className="mb-3 flex flex-wrap items-center gap-1.5">
                <ReceiptIssuedBadges cash={inquiryHasIssuedCashbill(editItem)} tax={inquiryHasIssuedTaxInvoice(editItem)} />
              </div>
            ) : null}

            <div className="flex flex-wrap gap-x-4 gap-y-1 text-fluid-xs text-slate-500 border-b border-slate-100 pb-3 mb-4">
              {editItem.inquiryNumber ? (
                <span className="font-medium text-slate-700 tabular-nums">접수번호 {editItem.inquiryNumber}</span>
              ) : null}
              {!isInquirySourceHiddenFromUi(editItem.source) ? (
                <InquiryIntakeMetaLabels
                  source={editItem.source}
                  intakeChannel={editItem.intakeChannel}
                  orderFormSubmitted={Boolean(editItem.orderForm?.submittedAt)}
                />
              ) : null}
              {(editItem.createdBy?.name || editItem.orderForm?.createdBy?.name || canEditMarketerField) && (
                canEditMarketerField ? (
                  <button
                    type="button"
                    className="underline underline-offset-2 text-blue-700 hover:text-blue-900"
                    onClick={() => {
                      setMarketerQuickValue(editItem.createdBy?.id ?? '');
                      setMarketerQuickOpen(true);
                    }}
                  >
                    접수자(마케터): {inquiryMarketerLabel(editItem)}
                  </button>
                ) : (
                  <span>접수자(마케터): {inquiryMarketerLabel(editItem)}</span>
                )
              )}
              {editItem.callAttempt != null && <span>통화 시도: {editItem.callAttempt}</span>}
              {editItem.claimMemo?.trim() && (
                <span className="text-orange-700 font-medium">클레임 등록됨</span>
              )}
            </div>

            </div>

            <div
              ref={inquiryListEditScrollRef}
              onFocusCapture={onInquiryListEditFieldFocus}
              className="modal-form-scroll-surface min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-5 py-3 sm:px-6"
            >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3">
              <div className="sm:col-span-2">
                <label className="block text-fluid-sm text-slate-600 mb-1">상태</label>
                <select
                  value={editForm.status}
                  onChange={(e) => setEditForm((p) => ({ ...p, status: e.target.value }))}
                  className="w-full max-w-xs px-3 py-2 border border-slate-300 rounded text-fluid-sm"
                >
                  {Object.entries(STATUS_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
                {isInquiryLinkedOrderFormPendingSubmit(editItem) ? (
                  <p className="mt-1.5 text-fluid-xs text-slate-500">
                    발주서 <span className="font-medium text-slate-600">미제출</span>
                    {' — '}
                    고객이 제출하면 접수 상태로 바뀝니다.
                  </p>
                ) : null}
              </div>
              <div className="sm:col-span-2 rounded-lg border border-blue-100 bg-blue-50/60 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-fluid-sm font-semibold text-blue-900">제출 완료 발주서 강제 매칭</p>
                  <button
                    type="button"
                    onClick={() => setOrderForceMatchOpen((p) => !p)}
                    className="rounded border border-blue-300 bg-white px-2.5 py-1 text-fluid-xs font-medium text-blue-800 hover:bg-blue-50"
                  >
                    {orderForceMatchOpen ? '닫기' : '열기'}
                  </button>
                </div>
                <p className="mt-1 text-fluid-xs text-blue-900/80">
                  고객이 이미 발주서를 제출했는데 접수와 연결이 누락된 경우, 제출 완료 발주서를 선택해 정보를 이 접수에 강제로 반영합니다.
                </p>
                {orderForceMatchOpen ? (
                  <div className="mt-2 space-y-2">
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <input
                        value={orderForceMatchQuery}
                        onChange={(e) => setOrderForceMatchQuery(e.target.value)}
                        placeholder="고객명/연락처/토큰 검색"
                        className="min-w-0 flex-1 rounded border border-blue-200 bg-white px-3 py-2 text-fluid-sm"
                      />
                      <button
                        type="button"
                        onClick={() => setOrderForceMatchBump((v) => v + 1)}
                        className="rounded border border-blue-300 bg-white px-3 py-2 text-fluid-sm font-medium text-blue-800 hover:bg-blue-50"
                      >
                        새로고침
                      </button>
                    </div>
                    {orderForceMatchError ? (
                      <p className="text-fluid-xs text-red-600">{orderForceMatchError}</p>
                    ) : null}
                    {orderForceMatchLoading ? (
                      <p className="text-fluid-xs text-slate-600">후보를 불러오는 중…</p>
                    ) : orderForceMatchCandidates.length === 0 ? (
                      <p className="text-fluid-xs text-slate-600">제출 완료 발주서 후보가 없습니다.</p>
                    ) : (
                      <div className="max-h-44 overflow-y-auto rounded border border-blue-100 bg-white">
                        {orderForceMatchCandidates.map((cand) => (
                          <div
                            key={cand.id}
                            className="flex flex-col gap-2 border-b border-blue-50 px-3 py-2 last:border-b-0 sm:flex-row sm:items-center sm:justify-between"
                          >
                            <div className="min-w-0">
                              <p className="truncate text-fluid-sm font-medium text-slate-900">
                                {cand.customerName} {cand.customerPhone ? `· ${cand.customerPhone}` : ''}
                              </p>
                              <p className="text-fluid-2xs text-slate-600">
                                제출: {cand.submittedAt ? cand.submittedAt.slice(0, 16).replace('T', ' ') : '-'}
                                {cand.linkedInquiry
                                  ? ` · 현재연결: ${STATUS_LABELS[cand.linkedInquiry.status] ?? cand.linkedInquiry.status}${cand.linkedInquiry.inquiryNumber ? ` (#${cand.linkedInquiry.inquiryNumber})` : ''}`
                                  : ' · 현재연결: 없음'}
                              </p>
                            </div>
                            <button
                              type="button"
                              disabled={Boolean(orderForceMatchApplyingId) || saving}
                              onClick={() => void handleForceMatchOrderForm(cand.id)}
                              className="shrink-0 rounded border border-blue-500 bg-blue-600 px-2.5 py-1 text-fluid-xs font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                            >
                              {orderForceMatchApplyingId === cand.id ? '매칭 중…' : '이 접수에 강제 매칭'}
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ) : null}
              </div>
              <div>
                <label className="block text-fluid-sm text-slate-600 mb-1">성함</label>
                <input
                  value={editForm.customerName}
                  onChange={(e) => setEditForm((p) => ({ ...p, customerName: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-300 rounded text-fluid-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <InternalCustomerToneRadio
                  value={editForm.internalCustomerTone}
                  onChange={(v) => setEditForm((p) => ({ ...p, internalCustomerTone: v }))}
                  name="inquiryEditInternalCustomerTone"
                />
              </div>
              <div>
                <label className="block text-fluid-sm text-slate-600 mb-1">닉네임 (선택)</label>
                <input
                  value={editForm.nickname}
                  onChange={(e) => setEditForm((p) => ({ ...p, nickname: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-300 rounded text-fluid-sm"
                  placeholder="예: 숨고 닉네임"
                />
              </div>
              <div>
                <label className="block text-fluid-sm text-slate-600 mb-1">연락처</label>
                <input
                  value={editForm.customerPhone}
                  onChange={(e) => setEditForm((p) => ({ ...p, customerPhone: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-300 rounded text-fluid-sm"
                  inputMode="tel"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-fluid-sm text-slate-600 mb-1">주소</label>
                <AddressSearch
                  value={editForm.address}
                  onChange={(addr) => setEditForm((p) => ({ ...p, address: addr }))}
                  placeholder="주소 검색"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-fluid-sm text-slate-600 mb-1">상세주소</label>
                <input
                  value={editForm.addressDetail}
                  onChange={(e) => setEditForm((p) => ({ ...p, addressDetail: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-300 rounded text-fluid-sm"
                  placeholder="동·호수"
                />
              </div>
              <div>
                <label className="block text-fluid-sm text-slate-600 mb-1">보조 연락처</label>
                <input
                  value={editForm.customerPhone2}
                  onChange={(e) => setEditForm((p) => ({ ...p, customerPhone2: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-300 rounded text-fluid-sm"
                  placeholder="비우면 저장 시 비움"
                />
              </div>
              <div>
                <label className="block text-fluid-sm text-slate-600 mb-1">건축물 유형</label>
                <select
                  value={editForm.propertyType}
                  onChange={(e) => setEditForm((p) => ({ ...p, propertyType: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-300 rounded text-fluid-sm"
                >
                  <option value="">선택</option>
                  {editPropertyTypeChoices.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                {skOpsUi ? (
                  <div className="flex flex-nowrap items-center gap-x-3 text-fluid-sm text-slate-800 max-sm:flex-wrap">
                    <label className="flex shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap">
                      <input
                        type="checkbox"
                        className="rounded-lg border-slate-300"
                        checked={editForm.isOneRoom}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setEditForm((p) => ({ ...p, ...nextOneTwoRoomFields(p, 'parent', checked) }));
                        }}
                      />
                      {oneRoomLabel}
                    </label>
                    <label className="flex shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap">
                      <input
                        type="checkbox"
                        className="rounded-lg border-slate-300"
                        checked={editForm.oneTwoRoomKind === 'ONE'}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setEditForm((p) => ({ ...p, ...nextOneTwoRoomFields(p, 'ONE', checked) }));
                        }}
                      />
                      원룸
                      <OneRoomKindSticker />
                    </label>
                    <label className="flex shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap">
                      <input
                        type="checkbox"
                        className="rounded-lg border-slate-300"
                        checked={editForm.oneTwoRoomKind === 'TWO'}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setEditForm((p) => ({ ...p, ...nextOneTwoRoomFields(p, 'TWO', checked) }));
                        }}
                      />
                      투룸
                      <TwoRoomSticker />
                    </label>
                  </div>
                ) : (
                  <label className="flex cursor-pointer items-center gap-2 text-fluid-sm text-slate-800">
                    <input
                      type="checkbox"
                      className="rounded border-slate-300"
                      checked={editForm.isOneRoom}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setEditForm((p) => ({ ...p, ...nextOneTwoRoomFields(p, 'parent', checked) }));
                      }}
                    />
                    원룸 (체크 시 고객 발주서 특이사항에 「에어컨,냉장고,세탁기 포함」 반영)
                  </label>
                )}
              </div>
              <div>
                <label className="block text-fluid-sm text-slate-600 mb-1">면적 기준</label>
                <select
                  value={editForm.areaBasis}
                  onChange={(e) => {
                    const v = e.target.value;
                    setEditForm((p) => ({
                      ...p,
                      areaBasis: v,
                      exclusiveAreaSqm: v === '공급' || v === '전용' ? '' : p.exclusiveAreaSqm,
                      areaPyeong:
                        v === '공급' || v === '전용' ? (v === p.areaBasis ? p.areaPyeong : '') : p.areaPyeong,
                    }));
                  }}
                  className="w-full px-3 py-2 border border-slate-300 rounded text-fluid-sm"
                >
                  <option value="">선택</option>
                  {AREA_BASIS_EDIT.map((v) => (
                    <option key={v} value={v}>{v === '공급' ? '공급면적 (분양평수)' : '전용면적 (실제 내 집 공간)'}</option>
                  ))}
                </select>
              </div>
              {editForm.areaBasis === '공급' ? (
                <div>
                  <label className="block text-fluid-sm text-slate-600 mb-1">분양평수 (평)</label>
                  <input
                    value={editForm.areaPyeong}
                    onChange={(e) => setEditForm((p) => ({ ...p, areaPyeong: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-300 rounded text-fluid-sm tabular-nums"
                    placeholder="예: 32"
                    inputMode="decimal"
                  />
                </div>
              ) : null}
              {editForm.areaBasis === '전용' ? (
                <div>
                  <label className="block text-fluid-sm text-slate-600 mb-1">전용면적 (평)</label>
                  <input
                    value={editForm.areaPyeong}
                    onChange={(e) => setEditForm((p) => ({ ...p, areaPyeong: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-300 rounded text-fluid-sm tabular-nums"
                    placeholder="예: 25.5"
                    inputMode="decimal"
                  />
                </div>
              ) : null}
              {editForm.areaBasis !== '공급' && editForm.areaBasis !== '전용' ? (
                <div>
                  <label className="block text-fluid-sm text-slate-600 mb-1">평수 (숫자·레거시)</label>
                  <input
                    value={editForm.areaPyeong}
                    onChange={(e) => setEditForm((p) => ({ ...p, areaPyeong: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-300 rounded text-fluid-sm"
                    placeholder="면적 기준 선택 후 입력"
                  />
                </div>
              ) : null}
              <div className="sm:col-span-2 grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-fluid-sm text-slate-600 mb-1">방</label>
                  <input
                    type="number"
                    min={0}
                    value={editForm.roomCount}
                    onChange={(e) => setEditForm((p) => ({ ...p, roomCount: e.target.value }))}
                    className="w-full px-2 py-2 border border-slate-300 rounded text-fluid-sm text-center"
                  />
                </div>
                <div>
                  <label className="block text-fluid-sm text-slate-600 mb-1">화</label>
                  <input
                    type="number"
                    min={0}
                    value={editForm.bathroomCount}
                    onChange={(e) => setEditForm((p) => ({ ...p, bathroomCount: e.target.value }))}
                    className="w-full px-2 py-2 border border-slate-300 rounded text-fluid-sm text-center"
                  />
                </div>
                <div>
                  <label className="block text-fluid-sm text-slate-600 mb-1">베</label>
                  <input
                    type="number"
                    min={0}
                    value={editForm.balconyCount}
                    onChange={(e) => setEditForm((p) => ({ ...p, balconyCount: e.target.value }))}
                    className="w-full px-2 py-2 border border-slate-300 rounded text-fluid-sm text-center"
                  />
                </div>
                <div>
                  <label className="block text-fluid-sm text-slate-600 mb-1">주방</label>
                  <input
                    type="number"
                    min={0}
                    value={editForm.kitchenCount}
                    onChange={(e) => setEditForm((p) => ({ ...p, kitchenCount: e.target.value }))}
                    className="w-full px-2 py-2 border border-slate-300 rounded text-fluid-sm text-center"
                    placeholder="비움"
                  />
                </div>
              </div>
              <div className="sm:col-span-2 space-y-4">
                {/* 예약일시 그룹 */}
                <div className="rounded-xl border border-sky-100 bg-sky-50/40 p-3 sm:p-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3">
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="block text-fluid-sm font-semibold text-slate-700">예약일 (청소 희망일)</label>
                        <button
                          type="button"
                          disabled={!token}
                          onClick={() => setInquiryEditPreferredCalOpen(true)}
                          className="text-[13px] font-medium text-blue-600 hover:text-blue-800 disabled:opacity-50"
                        >
                          달력·분배 가능일 &rarr;
                        </button>
                      </div>
                      <div className="flex items-stretch gap-2">
                        <YmdSelect
                          value={editForm.preferredDate}
                          onChange={(v) => setEditForm((p) => ({ ...p, preferredDate: v }))}
                          idPrefix="inq-edit-pref"
                          allowEmpty
                          emitOnCompleteOnly
                          compact
                          className="flex-1 min-w-0"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-fluid-sm font-semibold text-slate-700 mb-1.5">
                        희망 시간대 및 시각
                        <HelpTooltip
                          className="ml-1 align-middle"
                          text="종일은 관리자·마케터만 선택할 수 있습니다. 하루 한 건만 수행하며 오전·오후 TO를 모두 사용합니다."
                        />
                      </label>
                      <div className="flex items-stretch gap-2">
                        <select
                          value={editForm.preferredTime}
                          onChange={(e) => setEditForm((p) => ({ ...p, preferredTime: e.target.value }))}
                          className="w-1/2 min-w-0 rounded border border-gray-300 bg-white px-1 py-0.5 text-fluid-2xs text-slate-900"
                        >
                          <option value="">선택 안 함</option>
                          {timeSlotOptions.map((o) => (
                            <option key={o.value} value={o.value}>{o.label}</option>
                          ))}
                        </select>
                        <input
                          value={editForm.preferredTimeDetail}
                          onChange={(e) => setEditForm((p) => ({ ...p, preferredTimeDetail: e.target.value }))}
                          className="w-1/2 min-w-0 rounded border border-gray-300 bg-white px-2 py-0.5 text-fluid-2xs text-slate-900"
                          placeholder="구체적 시각 (예: 10:30)"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* 이사 & 현장 정보 그룹 */}
                <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-3 sm:p-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3">
                    <div>
                      <label className="block text-fluid-sm font-semibold text-slate-700 mb-1.5">
                        이사 구분 · 날짜
                        <span className="text-red-500 ml-1">*</span>
                      </label>
                      <MoveInTimingFieldGroup
                        moveInTiming={editForm.moveInTiming}
                        moveInDate={editForm.moveInDate}
                        moveInDateUndecided={editForm.moveInDateUndecided}
                        onTimingChange={(timing) =>
                          setEditForm((p) => ({
                            ...p,
                            moveInTiming: timing,
                            ...(timing === 'NOT_APPLICABLE'
                              ? { moveInDate: '', moveInDateUndecided: false }
                              : timing === 'SAME_DAY'
                                ? { moveInDateUndecided: false }
                                : {}),
                          }))
                        }
                        onDateChange={(v) => setEditForm((p) => ({ ...p, moveInDate: v }))}
                        onUndecidedChange={(c) =>
                          setEditForm((p) => ({
                            ...p,
                            moveInDateUndecided: c,
                            ...(c ? { moveInDate: '' } : {}),
                          }))
                        }
                        idPrefix="inq-edit"
                        compact
                        undecidedLabel="미정 (추후 확정)"
                      />
                    </div>

                    <div>
                      <label className="block text-fluid-sm font-semibold text-slate-700 mb-1.5">신축/구축/인테리어/거주</label>
                      <select
                        value={editForm.buildingType}
                        onChange={(e) => {
                          const v = e.target.value;
                          setEditForm((p) => ({
                            ...p,
                            buildingType: v,
                          }));
                        }}
                        className="w-full min-w-0 rounded border border-gray-300 bg-white px-1 py-0.5 text-fluid-2xs text-slate-900"
                      >
                        <option value="">선택 안 함</option>
                        {ORDER_BUILDING_TYPE_OPTIONS.map((o) => (
                          <option key={o.value} value={o.value}>{o.label}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                {/* 특이사항 */}
                <div className="space-y-3 pt-1">
                  {editItem &&
                  effectiveCustomerOrderNotes({
                    specialNotes: editItem.specialNotes,
                    orderForm: editItem.orderForm,
                  }).trim() !== '' ? (
                    <div>
                      <label className="block text-fluid-sm font-semibold text-slate-700 mb-1.5">
                        고객 발주서 특이사항 (읽기 전용)
                      </label>
                      <div className="min-h-[2.5rem] whitespace-pre-wrap break-words rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-fluid-sm text-slate-700">
                        {effectiveCustomerOrderNotes({
                          specialNotes: editItem.specialNotes,
                          orderForm: editItem.orderForm,
                        })}
                      </div>
                      <p className="mt-1.5 text-[13px] text-slate-500">
                        고객이 발주서 11항에 작성한 내용입니다. 서식·금액 등은 발주서 본문에서 확인하세요.
                      </p>
                    </div>
                  ) : null}
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block text-fluid-sm font-semibold text-slate-700">
                        특이사항 (관리자·팀장 공유)
                      </label>
                      <button
                        type="button"
                        onClick={() => setExpandedTextarea('specialNotes')}
                        className="text-[13px] font-medium text-blue-600 hover:text-blue-800"
                      >
                        크게보기 &rarr;
                      </button>
                    </div>
                    <textarea
                      value={editForm.specialNotes}
                      onChange={(e) => setEditForm((p) => ({ ...p, specialNotes: e.target.value }))}
                      className="h-[182px] min-h-[182px] w-full resize-y rounded-md border border-slate-300 px-3 py-2 text-fluid-sm"
                      placeholder="현장·일정 전달, 내부 공유 메모 등 (팀장 화면에도 표시)"
                    />
                  </div>
                </div>
              </div>

              <div className="sm:col-span-2 p-3 bg-amber-50 border border-amber-100 rounded text-fluid-xs text-amber-900">
                정산·내역 출력용 금액(원). 비우면 해당 항목은 비움 처리됩니다.
                {(() => {
                  const fromOrderFormOnly =
                    editItem.serviceTotalAmount == null &&
                    editItem.serviceDepositAmount == null &&
                    editItem.serviceBalanceAmount == null &&
                    editItem.orderForm &&
                    (editItem.orderForm.totalAmount != null ||
                      editItem.orderForm.depositAmount != null ||
                      editItem.orderForm.balanceAmount != null);
                  return fromOrderFormOnly ? (
                    <span className="block mt-1 text-amber-950/90">
                      발주서 금액을 표시 중입니다. 저장하면 접수 건에 고정됩니다.
                    </span>
                  ) : null;
                })()}
              </div>
              <div className="sm:col-span-2">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3 text-sm">
                  <div className="sm:col-span-2">
                    <label className="block text-fluid-sm text-slate-600 mb-1">총액 (원)</label>
                    <input
                      value={editForm.amountTotal}
                      onChange={(e) => setEditForm((p) => ({ ...p, amountTotal: e.target.value }))}
                      className="w-full px-3 py-2 border border-slate-300 rounded text-fluid-sm"
                      placeholder="예: 500000"
                      inputMode="numeric"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:col-span-2 sm:gap-x-4">
                    <div className="min-w-0">
                      <label className="block text-fluid-sm text-slate-600 mb-1">예약금 (원)</label>
                      <input
                        value={editForm.amountDeposit}
                        onChange={(e) => setEditForm((p) => ({ ...p, amountDeposit: e.target.value }))}
                        className="w-full min-w-0 px-2 py-2 sm:px-3 border border-slate-300 rounded text-fluid-sm tabular-nums"
                        placeholder="예: 100000"
                        inputMode="numeric"
                      />
                    </div>
                    <div className="min-w-0">
                      <label className="block text-fluid-sm text-slate-600 mb-1">잔금 (원)</label>
                      <input
                        value={editForm.amountBalance}
                        onChange={(e) => setEditForm((p) => ({ ...p, amountBalance: e.target.value }))}
                        className="w-full min-w-0 px-2 py-2 sm:px-3 border border-slate-300 rounded text-fluid-sm tabular-nums"
                        placeholder="예: 400000"
                        inputMode="numeric"
                      />
                    </div>
                  </div>
                  {hasExternalCo ? (
                  <>
                  <div className="sm:col-span-2">
                    <label className="block text-fluid-sm text-slate-600 mb-1">타업체 담당</label>
                    <select
                      value={resolvedExternalLeadId}
                      disabled={
                        externalBlockedByPartnerShare ||
                        editForm.status === 'PENDING' ||
                        editForm.status === 'DEPOSIT_PENDING' ||
                        editForm.status === 'DEPOSIT_COMPLETED' ||
                        editForm.status === 'ORDER_FORM_PENDING' ||
                        editForm.status === 'ON_HOLD'
                      }
                      onChange={(e) => {
                        const v = e.target.value;
                        setEditForm((p) => {
                          if (v === '') {
                            const keep = p.teamLeaderIds.filter((id) => {
                              const u = teamLeaders.find((x) => x.id === id);
                              return id.trim() !== '' && u?.role !== 'EXTERNAL_PARTNER';
                            });
                            return { ...p, teamLeaderIds: keep.length > 0 ? keep : [''] };
                          }
                          return { ...p, teamLeaderIds: [v] };
                        });
                      }}
                      className="w-full px-3 py-2 border border-slate-300 rounded bg-white text-fluid-sm disabled:bg-slate-100"
                      aria-describedby="inq-edit-settlement-external-hint"
                    >
                      <option value="">선택 안 함 (자사 팀장만)</option>
                      {externalPartnerOptions.map((u) => (
                        <option key={u.id} value={u.id}>
                          {formatAssignableUserLabel(u)}
                        </option>
                      ))}
                    </select>
                    <p id="inq-edit-settlement-external-hint" className="text-[12px] text-slate-500 mt-1">
                      {externalBlockedByPartnerShare
                        ? '파트너 연계 중에는 타업체 담당을 지정할 수 없습니다. 연계를 취소한 뒤 선택하세요.'
                        : '타업체를 선택하면 자사 팀장·파트너 연계와 동시에 지정할 수 없습니다. 수수료는 아래 입력란에만 해당합니다.'}
                    </p>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-fluid-sm text-slate-600 mb-1">수수료 (원)</label>
                    <input
                      value={editForm.externalTransferFee}
                      disabled={externalBlockedByPartnerShare}
                      onChange={(e) => setEditForm((p) => ({ ...p, externalTransferFee: e.target.value }))}
                      className="w-full px-3 py-2 border border-slate-300 rounded text-fluid-sm"
                      placeholder="비우면 미입력"
                      inputMode="numeric"
                    />
                    <p className="text-fluid-xs text-slate-500 mt-1">
                      {externalBlockedByPartnerShare
                        ? '파트너 연계 중에는 타업체 수수료를 입력할 수 없습니다.'
                        : '타업체 담당으로 분배된 건에 대해 받는 수수료 (파트너 연계와 둘 중 하나만 선택)'}
                    </p>
                  </div>
                  </>
                  ) : null}
                </div>
              </div>
              <div className="sm:col-span-2">
                <InquiryBankDepositsNote token={token} inquiryId={editItem.id} className="mb-2" />
                <InquirySettlementPanel
                  inquiryId={editItem.id}
                  token={token}
                  mode="admin"
                  readOnly
                  serviceTotalAmount={
                    editItem.serviceTotalAmount ?? editItem.orderForm?.totalAmount ?? null
                  }
                  serviceDepositAmount={
                    editItem.serviceDepositAmount ?? editItem.orderForm?.depositAmount ?? null
                  }
                  serviceBalanceAmount={
                    editItem.serviceBalanceAmount ?? editItem.orderForm?.balanceAmount ?? null
                  }
                  initialExtraCharges={editItem.extraCharges}
                  initialAdditionalReceipts={editItem.additionalReceipts}
                  onChanged={() => {
                    refresh(false);
                  }}
                />
              </div>
              <div className="sm:col-span-2 space-y-2">
                <label className="block text-fluid-sm text-slate-600 mb-1">
                  담당 팀장 · 팀원
                  <HelpTooltip
                    className="ml-1 align-middle"
                    text={
                      hasExternalCo
                        ? '타업체 분배는 위쪽 《타업체 담당》에서 선택합니다. 자사 팀장은 팀장·팀원 세트로 여러 명 지정할 수 있습니다.'
                        : '팀장을 추가하면 해당 팀장의 팀원 인원·선택란이 함께 생깁니다. 「팀장 단독 · 크루 없음」으로 크루 없이 나갈 팀장을 지정할 수 있습니다.'
                    }
                  />
                </label>
                {hasExternalCo && resolvedExternalLeadId ? (
                  <div
                    className="rounded-lg border border-amber-200 bg-amber-50/90 px-3 py-2.5 text-fluid-sm text-amber-950"
                    role="status"
                  >
                    <span className="font-medium">타업체 담당 지정됨</span>
                    {' — '}
                    자사 팀장은 함께 지정할 수 없습니다. 담당 변경은 위쪽 《타업체 담당》에서 하세요.
                    {(() => {
                      const u = teamLeaders.find((t) => t.id === resolvedExternalLeadId);
                      return u ? (
                        <>
                          <span className="mt-1 block text-xs text-amber-900/95">
                            선택: {formatAssignableUserLabel(u)}
                          </span>
                          <label className="mt-2 inline-flex items-center gap-1.5 text-fluid-xs text-amber-950">
                            <input
                              type="checkbox"
                              className="h-3.5 w-3.5 rounded border-amber-300"
                              checked={editForm.soloTeamLeaderIds.includes(resolvedExternalLeadId)}
                              onChange={(e) =>
                                setEditForm((p) => ({
                                  ...p,
                                  soloTeamLeaderIds: toggleSoloTeamLeaderId(
                                    p.soloTeamLeaderIds,
                                    resolvedExternalLeadId,
                                    e.target.checked,
                                  ),
                                }))
                              }
                            />
                            {SOLO_LEADER_CREW_LABEL}
                          </label>
                        </>
                      ) : null;
                    })()}
                  </div>
                ) : (
                  <InquiryLeaderCrewSetsEditor
                    sets={editForm.leaderCrewSets}
                    onSetsChange={(sets) =>
                      setEditForm((p) => applyLeaderCrewSetsToEditForm(p, sets))
                    }
                    leaderOptionsForRow={leaderOptionsForRow}
                    teamLeaderBlocked={
                      editForm.status === 'PENDING' ||
                      editForm.status === 'DEPOSIT_PENDING' ||
                      editForm.status === 'DEPOSIT_COMPLETED' ||
                      editForm.status === 'ORDER_FORM_PENDING' ||
                      editForm.status === 'ON_HOLD'
                    }
                    crewPickOptions={crewPickOptions}
                    occupiedCrewNamesByDate={occupiedCrewNamesByDate}
                    crewSpacingByMemberName={crewSpacingByMemberName}
                  />
                )}
              </div>
              <div className="sm:col-span-2">
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-fluid-sm font-semibold text-slate-700">메모 (발주서 요약·관리자 메모)</label>
                  <button
                    type="button"
                    onClick={() => setExpandedTextarea('memo')}
                    className="text-[13px] font-medium text-blue-600 hover:text-blue-800"
                  >
                    크게보기 &rarr;
                  </button>
                </div>
                <textarea
                  value={editForm.memo}
                  onChange={(e) => setEditForm((p) => ({ ...p, memo: e.target.value }))}
                  className="h-[182px] min-h-[182px] w-full resize-y rounded-md border border-slate-300 px-3 py-2 text-fluid-sm"
                  placeholder="접수 메모"
                />
              </div>
            </div>

            {editItem.claimMemo?.trim() && (
              <div className="mt-4 p-3 bg-orange-50 border border-orange-100 rounded-lg text-fluid-sm">
                <p className="text-fluid-xs font-medium text-orange-800 mb-1">클레임 내용 (참고)</p>
                <p className="text-slate-800 whitespace-pre-wrap">{editItem.claimMemo}</p>
              </div>
            )}

            {token && editItem.orderForm?.id && (
              <div className="mt-4 min-w-0 rounded-lg border border-emerald-200 bg-emerald-50/60 p-3">
                <p className="mb-2 text-fluid-xs font-semibold text-emerald-900">
                  발주서 첨부 사진 (고객 업로드)
                </p>
                <AdminOrderFormPhotosPanel orderFormId={editItem.orderForm.id} token={token} />
              </div>
            )}

            {token && hasInspectionModule && (
              <div className="mt-4 min-w-0 rounded-lg border border-slate-200 bg-white p-3">
                <p className="mb-2 text-fluid-xs font-semibold text-slate-900">현장 검수·완료</p>
                <AdminInspectionPanel inquiryId={editItem.id} token={token} />
              </div>
            )}

            {token && (
              <div className="mt-4 min-w-0 rounded-lg border border-slate-200 bg-white p-3">
                <InquiryCleaningPhotosPanel inquiryId={editItem.id} variant="admin" token={token} />
              </div>
            )}

            <details className="mt-4 border border-slate-200 rounded-lg overflow-hidden">
              <summary className="px-3 py-2 text-fluid-sm text-slate-700 bg-slate-50 cursor-pointer select-none hover:bg-slate-100">
                날짜·금액 변경 이력 보기
              </summary>
              <div className="p-3 bg-white border-t border-slate-100">
                <InquiryChangeHistoryBlock
                  logs={editItem.changeLogs}
                  className="mb-0 p-0 border-0 bg-transparent"
                  showEmptyHint
                />
              </div>
            </details>

            </div>

            <div className="relative z-20 flex shrink-0 gap-2 border-t border-slate-200 bg-white px-5 py-3 sm:px-6 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              <button
                type="button"
                onClick={() => void handleSaveEdit()}
                disabled={saving}
                className="min-h-[44px] flex-1 touch-manipulation px-4 py-2.5 bg-blue-600 text-white rounded text-fluid-sm font-medium hover:bg-blue-700 disabled:opacity-50"
              >
                {saving ? '저장 중...' : '저장'}
              </button>
              <button
                type="button"
                onClick={() => setEditItem(null)}
                className="min-h-[44px] touch-manipulation px-4 py-2.5 border border-slate-300 rounded text-fluid-sm font-medium hover:bg-slate-50"
              >
                취소
              </button>
            </div>
            </div>
          </div>,
          document.body
        )}

      {expandedTextarea && createPortal(
        <div className="fixed inset-0 z-[600] flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-2xl rounded-xl bg-white shadow-xl flex flex-col max-h-[90vh]">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <h3 className="text-fluid-sm font-semibold text-slate-800">
                {expandedTextarea === 'specialNotes' ? '특이사항 크게보기' : '메모 크게보기'}
              </h3>
              <button
                type="button"
                onClick={() => setExpandedTextarea(null)}
                className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 focus:outline-none"
              >
                <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div className="p-4 flex-1 min-h-0">
              <textarea
                value={expandedTextarea === 'specialNotes' ? editForm.specialNotes : editForm.memo}
                onChange={(e) => setEditForm((p) => ({ ...p, [expandedTextarea]: e.target.value }))}
                className="h-full min-h-[300px] w-full resize-none rounded-lg border border-slate-300 p-3 text-fluid-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                placeholder={expandedTextarea === 'specialNotes' ? "현장·일정 전달, 내부 공유 메모 등 (팀장 화면에도 표시)" : "접수 메모"}
              />
            </div>
            <div className="border-t border-slate-200 px-4 py-3 text-right bg-slate-50 rounded-b-xl">
              <button
                type="button"
                onClick={() => setExpandedTextarea(null)}
                className="rounded-lg bg-slate-900 px-4 py-2 text-fluid-sm font-medium text-white hover:bg-slate-800"
              >
                닫기
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {editOpeningId ? (
        <div
          className="fixed inset-0 z-[490] flex items-center justify-center bg-black/15"
          role="status"
          aria-live="polite"
          aria-label="접수 상세 불러오는 중"
        >
          <span className="rounded-xl bg-white px-4 py-2.5 text-fluid-sm font-medium text-slate-800 shadow-lg">
            접수 상세 불러오는 중…
          </span>
        </div>
      ) : null}

      {editItem && token && !editOpeningId && (
        <ScheduleInquiryDetailModal
          mode="edit"
          token={token}
          item={editItem as unknown as import('../../api/schedule').ScheduleItem}
          teamLeaders={teamLeaders}
          professionalCatalog={profCatalog}
          professionalCatalogLoading={profCatalogLoading}
          professionalCatalogLoadError={profCatalogLoadError}
          onRefetchProfessionalCatalog={refetchProfCatalog}
          currentUserRole={me?.role ?? null}
          currentUserOperationalAdmin={operationalAdmin}
          currentUserCanEditMarketer={canEditMarketerField}
          currentUserCanDeleteInquiry={canDeleteInquiry}
          marketerOptions={marketers}
          meUser={
            me
              ? { id: me.id, role: me.role, name: me.name, email: me.email }
              : null
          }
          onClose={() => setEditItem(null)}
          onSaved={() => {
            refresh(true);
            setEditItem(null);
          }}
          onInquiryRefresh={async () => {
            if (!token || !editItem) return;
            try {
              const raw = await getInquiry(token, editItem.id);
              const inquiry = raw as unknown as InquiryItem;
              openEdit(inquiry, { hydrated: true });
              await refresh(false);
            } catch {
              await refresh(false);
            }
          }}
          onProfOptionsApplied={async (result) => {
            if (!editItem) return;
            const mergedArc = [...(editItem.additionalReceipts ?? [])];
            const arcIds = new Set(mergedArc.map((r) => r.id));
            for (const row of result.createdAdditionalReceipts) {
              if (arcIds.has(row.id)) continue;
              mergedArc.push({
                id: row.id,
                description: row.description,
                amount: row.amount,
                settlementChannel:
                  row.settlementChannel === 'FIELD_RECEIVED' ? 'FIELD_RECEIVED' : 'COMPANY_DEPOSIT',
                sortOrder: row.sortOrder,
                createdAt: row.createdAt,
                updatedAt: row.updatedAt,
                createdBy: row.createdBy,
              });
            }
            const patched: InquiryItem = {
              ...editItem,
              profOptionsAmountReviewPending: result.profOptionsAmountReviewPending,
              profOptionsAmountReviewCompleted: result.profOptionsAmountReviewCompleted,
              additionalReceipts: mergedArc,
            };
            setEditItem(patched);
            setItems((prev) =>
              patchInquiryProfReviewInList(prev, editItem.id, {
                profOptionsAmountReviewPending: result.profOptionsAmountReviewPending,
                profOptionsAmountReviewCompleted: result.profOptionsAmountReviewCompleted,
                additionalReceipts: mergedArc,
              }, listSort),
            );
          }}
          serviceZones={serviceZones}
          customCalendars={customCalendars}
          onCustomCalendarsChange={setCustomCalendars}
          teamLeaderAssignmentSurface="inquiry-list"
        />
      )}

      {token && (
        <AdminListIntakeModal
          open={listIntakeOpen}
          token={token}
          editMode={Boolean(listIntakeEditInquiryId)}
          editInquiryId={listIntakeEditInquiryId}
          editSeed={listIntakeEditSeed}
          onClose={() => {
            setListIntakeOpen(false);
            setListIntakeEditInquiryId(null);
            setListIntakeEditSeed(null);
          }}
          onCommitted={handleListIntakeCommitted}
        />
      )}

      {createInquiryModalDate && token && (
        <ScheduleInquiryDetailModal
          mode="create"
          token={token}
          initialPreferredDate={createInquiryModalDate}
          teamLeaders={teamLeaders}
          professionalCatalog={profCatalog}
          professionalCatalogLoading={profCatalogLoading}
          professionalCatalogLoadError={profCatalogLoadError}
          onRefetchProfessionalCatalog={refetchProfCatalog}
          scheduleStatsByDate={scheduleStatsForModal}
          currentUserRole={me?.role ?? null}
          currentUserOperationalAdmin={operationalAdmin}
          currentUserCanEditMarketer={canEditMarketerField}
          currentUserCanDeleteInquiry={canDeleteInquiry}
          marketerOptions={marketers}
          meUser={me}
          onClose={() => setCreateInquiryModalDate(null)}
          onSaved={() => {
            setCreateInquiryModalDate(null);
            refresh(true);
          }}
        />
      )}

      <MarketerDailyInquiryModal
        open={marketerDailyModal != null}
        onClose={() => setMarketerDailyModal(null)}
        authToken={token}
        marketerId={marketerDailyModal?.marketerId ?? null}
        marketerName={marketerDailyModal?.marketerName ?? ''}
        initialMonthKey={
          datePreset === 'month'
            ? monthKey
            : marketerOverview?.periodFrom?.slice(0, 7) || marketerOverview?.monthKey || kstTodayYmd().slice(0, 7)
        }
        onDayClick={(dayYmd) => {
          if (!marketerDailyModal) return;
          applyMarketerStatsListFilter(marketerDailyModal.marketerId, dayYmd);
          setMarketerDailyModal(null);
        }}
      />

      {marketerQuickOpen &&
        editItem &&
        createPortal(
          <div className="fixed inset-0 z-[560] flex items-center justify-center bg-black/35 p-4">
            <div className="w-full max-w-sm rounded-xl bg-white shadow-xl">
              <div className="border-b border-slate-100 px-4 py-3 text-fluid-sm font-semibold text-slate-900">
                담당 마케터 변경
              </div>
              <div className="space-y-3 px-4 py-4">
                <p className="text-fluid-xs text-slate-600">{editItem.customerName} 접수</p>
                <select
                  value={marketerQuickValue}
                  onChange={(e) => setMarketerQuickValue(e.target.value)}
                  className="w-full rounded border border-slate-300 bg-white px-3 py-2 text-fluid-sm"
                >
                  <option value="">미지정</option>
                  {me ? <option value={me.id}>관리자 ({me.name})</option> : null}
                  {marketers.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex gap-2 border-t border-slate-100 px-4 py-3">
                <button
                  type="button"
                  onClick={handleQuickMarketerSave}
                  disabled={saving}
                  className="min-h-[40px] flex-1 rounded bg-blue-600 px-3 py-2 text-fluid-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  저장
                </button>
                <button
                  type="button"
                  onClick={() => setMarketerQuickOpen(false)}
                  className="min-h-[40px] rounded border border-slate-300 px-3 py-2 text-fluid-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  취소
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {token ? (
        <ScheduleQuickPasteModal
          open={quickPasteOpen}
          onClose={() => setQuickPasteOpen(false)}
          onSaved={() => {
            setQuickPasteOpen(false);
            refresh(true);
          }}
          token={token}
        />
      ) : null}
      <InquiryHelpModal open={inquiryHelpOpen} onClose={() => setInquiryHelpOpen(false)} />
      <InquiryListDisplaySettingsModal
        open={listDisplayOpen}
        initial={listDisplay}
        canEdit={listDisplayCanEdit}
        brands={listDisplayBrands}
        regionSuggestions={listRegionSuggestions}
        sourceOptions={listSourceOptions}
        hasInspectionModule={hasInspectionModule}
        saving={listDisplaySaving}
        onSave={(next) => void handleSaveListDisplay(next)}
        onClose={() => setListDisplayOpen(false)}
      />
    </div>
  );
}

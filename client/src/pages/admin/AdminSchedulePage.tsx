import { ScheduleSlotLeaderBoard } from '../../components/admin/ScheduleSlotLeaderBoard';
import { useRememberedState } from '../../hooks/useRememberedState';
import { useState, useEffect, useCallback, useRef, useMemo, lazy, Suspense, type ReactNode } from 'react';
import { useStaffAppScrollPreserve } from '../../hooks/useStaffAppScrollPreserve';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useInboxRealtime, useChangeLogRealtime } from '../../hooks/useInboxRealtime';
import { useVisibilityInterval } from '../../hooks/useVisibilityInterval';
import {
  getSchedule,
  postScheduleDayClosure,
  deleteScheduleDayClosure,
  type ScheduleItem,
} from '../../api/schedule';
import {
  getUserCustomCalendars,
  createUserCustomCalendar,
  updateUserCustomCalendar,
  deleteUserCustomCalendar,
  saveUserCustomCalendarOrder,
  type UserCustomCalendarItem,
} from '../../api/userCustomCalendars';
import { listServiceZones, type ServiceZoneItem } from '../../api/serviceZones';
import { Tag } from '../../components/ui/StatusChip';
import { matchesCustomCalendarFilter, movedCalendarOfInquiry } from '../../utils/customCalendarMatch';
import {
  customCalendarTabRow,
  filterItemsByCustomCalendars,
  hasActiveCustomCalendarFilter,
  isCompanyTabCalendar,
  isPartnerTabCalendar,
  isPureRegionCalendar,
  splitCustomCalendarsByTabRow,
} from '../../utils/customCalendarClassification';
import { inquiryHasNoDeposit } from '../../utils/inquiryDepositDisplay';
import { NoDepositIcon } from '../../components/ui/NoDepositIcon';
import { ExtraWorkAmountIcon } from '../../components/ui/ExtraWorkAmountIcon';
import type { CustomCalendarCreateFocus } from '../../components/admin/CustomCalendarCreateModal';
import { computeRegionalDaySlotStats } from '../../utils/regionalSlotStats';
import { leaderIdsOfCalendar, scopeDayStatsToLeaders } from '../../utils/calendarLeaderScope';
import { isActiveScheduleItem, inquiryBelongsOnRegionalCalendar } from '../../utils/scheduleSlotOccupancy';
import { customCalendarColorTokens } from '../../constants/customCalendarColors';
import { ConfirmPasswordModal } from '../../components/admin/ConfirmPasswordModal';
import { ScheduleDayStaffMemoPanel } from '../../components/admin/ScheduleDayStaffMemoPanel';
import { ScheduleStaffNoticeBoardPanel } from '../../components/admin/ScheduleStaffNoticeBoardPanel';
import { resolveEffectiveStaffAdminFromMe, resolveMarketerOperationalAdminFromMe, hasStaffPermission, canDeleteInquiryFromMe } from '../../utils/staffAdminAccess';
import { useAdminStaffSession } from '../../hooks/useAdminStaffSession';
import { runWhenIdle } from '../../utils/deferWhenIdle';
import { openScheduleMonth, readScheduleMonthCache, writeScheduleMonthCache } from '../../utils/scheduleMonthCache';
import { getScheduleStats, type ScheduleStatsByDate, type AsCsScheduleListItem } from '../../api/dayoffs';
import {
  getAssignableScheduleUsers,
  getInquiryCreatorOptions,
  getUsers,
  type UserItem,
} from '../../api/users';
import { kstTodayYmd } from '../../utils/dateFormat';
import { InquiryQuickPasteTriggerButton } from '../../components/inquiry/InquiryQuickPasteTriggerButton';
import { formatInquiryListAreaOrServiceLabel } from '../../utils/inquiryAreaDisplay';
import { isAirconOrderFormTemplate } from '@shared/orderFormServiceKind';
import { type ProfessionalSpecialtyOptionDto } from '../../api/orderform';
import { useProfessionalOptionsCatalog } from '../../hooks/useProfessionalOptionsCatalog';
import { getInquiry } from '../../api/inquiries';
import { getToken } from '../../stores/auth';
import { listSelectableExternalCompanies } from '../../api/externalCompanies';
import { isPublicHoliday } from '../../utils/holidays';
import { isSonEomneungNal, SON_EOMNEUNG_NAL_HELP } from '../../utils/sonEomneungNal';
import { SonEomneungNalIcon } from '../../components/schedule/SonEomneungNalIcon';
import { ScheduleCustomCalendarSidebar } from '../../components/admin/ScheduleCustomCalendarSidebar';
import {
  ScheduleCustomCalendarMobileMenuButton,
  ScheduleCustomCalendarMobileSheet,
} from '../../components/admin/ScheduleCustomCalendarMobileSheet';
import { ScheduleInquirySearchPanel } from '../../components/admin/ScheduleInquirySearchPanel';
import { ScheduleQuickPasteModal } from '../../components/schedule/ScheduleQuickPasteModal';
import { ScheduleOrderIssueModal } from '../../components/schedule/ScheduleOrderIssueModal';
import { Z_ABOVE_MOBILE_FLOATING_MENU } from '../../components/layout/MobileFloatingMenuButton';
import { OperatingCompanyBadge } from '../../components/admin/OperatingCompanyBadge';
import {
  ScheduleListDisplayContext,
  useLoadScheduleListDisplay,
  useScheduleListDisplay,
} from '../../components/admin/schedule/ScheduleListDisplayContext';
import { matchInquiryRegionRule } from '@shared/inquiryListDisplay';
import { amountTextClass, regionRowBgStrong, regionTextClass } from '../../utils/inquiryListHighlight';
import { TenantInquiryShareBadge } from '../../components/admin/TenantInquiryShareBadge';
import { InquiryDbMarketplaceBadge } from '../../components/admin/InquiryDbMarketplaceBadge';
import {
  ScheduleCloseDayButton,
  ScheduleReleaseDayButton,
  ScheduleToolbarButton,
  scheduleSlotBadgeClass,
  scheduleStaffAdjustButtonClass,
  scheduleLeaderAdjustButtonClass,
  scheduleMapButtonClass,
} from '../../components/schedule/scheduleUiParts';
import { LineMdIcon } from '../../components/ui/LineMdIcon';
import { setScheduleDetailInquiryIdForOrderFab } from '../../utils/adminScheduleOrderFab';
import { ProfessionalOptionDots } from '../../components/admin/ProfessionalOptionDots';
import { PropertyTypeSticker } from '../../components/ui/PropertyTypeSticker';
import { CardPaymentDoneMark, inquiryHasApprovedCardPayment } from '../../components/card-payment/CardPaymentDoneMark';
import { scheduleListOneRoomPhrase } from '../../components/admin/inquiry-edit/oneTwoRoomKind';
import { useSkCleantecOpsUi } from '../../hooks/useSkCleantecOpsUi';
import { SkCleantecScheduleOneRoomIndicator } from '../../components/admin/SkCleantecScheduleOneRoomIndicator';
import { SkCleantecScheduleLargeAreaIndicator } from '../../components/admin/SkCleantecScheduleLargeAreaIndicator';
import { shouldShowSkOneRoomTaegeuk, scheduleItemIsOneRoom } from '../../utils/scheduleOneRoomDisplay';
import { shouldShowSkLargeAreaCalendarIndicator } from '../../utils/scheduleLargeAreaDisplay';
import {
  formatDateCompactWithWeekday,
  formatPreferredDateInputYmd,
  weekdayKoFromYmd,
} from '../../utils/dateFormat';
import { getScheduleTimeBucket, isCoordinationTime, isSideCleaningTime } from '../../utils/scheduleTimeBucket';
import { formatScheduleLeaderSummary } from '../../utils/scheduleAssigneeDisplay';
import { listTenantPartnerships, type TenantPartnershipItem } from '../../api/tenantPartners';
import { useHasTenantFeature, useTenantCapabilities } from '../../hooks/useTenantCapabilities';
import { HelpTooltip } from '../../components/ui/HelpTooltip';
import { ScheduleHelpModal } from '../../components/admin/schedule-help/ScheduleHelpModal';
import { ScheduleHelpTrigger } from '../../components/admin/schedule-help/ScheduleHelpTrigger';
import { AiDispatchLaunchButton } from '../../components/admin/ai-dispatch/AiDispatchLaunchButton';
import { ScheduleLegendItems } from '../../components/admin/schedule-help/ScheduleLegendItems';
import {
  SCHEDULE_MARKETPLACE_SECTION_HELP,
  SCHEDULE_UNASSIGNED_SECTION_HELP,
} from '../../components/admin/schedule-help/scheduleHelpShared';
import { PageTitleWithFavorite } from '../../components/layout/NavFavoritePageTitle';
import { StaffWorkflowGuideBar } from '../../components/admin/workflow-guide/StaffWorkflowGuideBar';
import { happyCallRowTone, isHappyCallEligible } from '../../utils/happyCall';
import { isManualIntakeInquiry } from '../../utils/manualIntakeInquiry';
import { inquiryPrimaryCustomerLabel } from '../../utils/inquiryListDisplay';
import { CustomerNameWithInternalTone } from '../../components/admin/CustomerNameWithInternalTone';
import {
  buildLeaderMorningAssignmentCounts,
  buildLeaderAfternoonAssignmentCounts,
  buildLeaderSlotAssignmentCountMapsForDayItems,
  scheduleItemHasLeaderWithSingleSlotAssignmentOnDay,
  SCHEDULE_ALL_DAY_HIGHLIGHT_CLASS,
  SCHEDULE_LEADER_SINGLE_SLOT_BADGE_CLASS,
  SCHEDULE_LEADER_SINGLE_SLOT_HIGHLIGHT_CLASS,
} from '../../utils/scheduleLeaderDayAssignmentBalance';
import {
  SCHEDULE_LIST_CARD_BORDER_BASE,
  SCHEDULE_LIST_CARD_CANCELLED,
  SCHEDULE_LIST_CARD_COORD_PULSE,
  SCHEDULE_LIST_CARD_ON_HOLD_BG,
  SCHEDULE_LIST_CARD_ON_HOLD_RING,
  SCHEDULE_LIST_CARD_PRE_ORDER_RING,
  SCHEDULE_LIST_CARD_SK_ONE_ROOM,
  scheduleListCardSlotBgTint,
  scheduleListCardSlotLeftBorder,
  type ScheduleListCardBucket,
} from '../../components/admin/schedule-help/scheduleListColorLegend';

const ScheduleInquiryDetailModal = lazy(() =>
  import('../../components/admin/ScheduleInquiryDetailModal').then((m) => ({
    default: m.ScheduleInquiryDetailModal,
  })),
);
const ScheduleInquiryMemoModal = lazy(() =>
  import('../../components/admin/ScheduleInquiryMemoModal').then((m) => ({
    default: m.ScheduleInquiryMemoModal,
  })),
);
const CustomCalendarCreateModal = lazy(() =>
  import('../../components/admin/CustomCalendarCreateModal').then((m) => ({
    default: m.CustomCalendarCreateModal,
  })),
);
const ScheduleDayAssignmentSummaryModal = lazy(() =>
  import('../../components/admin/ScheduleDayAssignmentSummaryModal').then((m) => ({
    default: m.ScheduleDayAssignmentSummaryModal,
  })),
);
const ScheduleDaySlotToAdjustModal = lazy(() =>
  import('../../components/admin/ScheduleDaySlotToAdjustModal').then((m) => ({
    default: m.ScheduleDaySlotToAdjustModal,
  })),
);
const ScheduleDayTeamLeaderAdjustModal = lazy(() =>
  import('../../components/admin/ScheduleDayTeamLeaderAdjustModal').then((m) => ({
    default: m.ScheduleDayTeamLeaderAdjustModal,
  })),
);
const ScheduleDayAvailabilityModal = lazy(() =>
  import('../../components/admin/ScheduleDayAvailabilityModal').then((m) => ({
    default: m.ScheduleDayAvailabilityModal,
  })),
);
const ScheduleDayMapModal = lazy(() =>
  import('../../components/admin/ScheduleDayMapModal').then((m) => ({
    default: m.ScheduleDayMapModal,
  })),
);

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

const CS_AS_STATUS_LABEL: Record<string, string> = {
  RECEIVED: '접수',
  PROCESSING: '처리중',
  DONE: '완료',
};

function groupScheduleItemsByKstDate(items: ScheduleItem[]) {
  return items.reduce<Record<string, ScheduleItem[]>>((acc, item) => {
    const key = item.preferredDate
      ? formatPreferredDateInputYmd(item.preferredDate) || 'no-date'
      : 'no-date';
    if (!acc[key]) acc[key] = [];
    acc[key].push(item);
    return acc;
  }, {});
}

/** 데이터 로드 직후: 달력에서 우측 목록이 비지 않도록 기본 선택 */
function pickDefaultSelectedDate(
  year: number,
  month: number,
  byDate: Record<string, ScheduleItem[]>
): string | null {
  const keys = Object.keys(byDate).filter((k) => k !== 'no-date').sort();
  if (keys.length === 0) return null;
  const now = new Date();
  if (now.getFullYear() === year && now.getMonth() + 1 === month) {
    const d = String(now.getDate()).padStart(2, '0');
    const m = String(month).padStart(2, '0');
    const todayKey = `${year}-${m}-${d}`;
    if ((byDate[todayKey]?.length ?? 0) > 0) return todayKey;
  }
  return keys[0] ?? null;
}

function toDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getMonthRange(year: number, month: number) {
  const start = new Date(year, month - 1, 1);
  const end = new Date(year, month, 0);
  return {
    start: toDateKey(start),
    end: toDateKey(end),
  };
}

/** 주소 문자열에서 행정구역 시·구(또는 군)까지만 추출 */
function shortSiGuFromAddress(address: string): string {
  const parts = address.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '';
  const acc: string[] = [];
  for (const p of parts) {
    acc.push(p);
    if (p.length >= 2 && /(?:구|군)$/.test(p)) break;
  }
  if (acc.length >= 1 && /(?:구|군)$/.test(acc[acc.length - 1]!)) {
    return acc.join(' ');
  }
  return parts.slice(0, Math.min(2, parts.length)).join(' ');
}

function getCalendarDays(year: number, month: number) {
  const first = new Date(year, month - 1, 1);
  const last = new Date(year, month, 0);
  const startPad = first.getDay();
  const daysInMonth = last.getDate();
  const days: (number | null)[] = [];
  for (let i = 0; i < startPad; i++) days.push(null);
  for (let d = 1; d <= daysInMonth; d++) days.push(d);
  const remainder = days.length % 7;
  if (remainder > 0) {
    for (let i = 0; i < 7 - remainder; i++) days.push(null);
  }
  return days;
}

/** 우측 일정 목록: 타업체 배정 건은 자사 오전·오후와 섞이지 않도록 별도 구역으로 묶음 */
function inquiryHasExternalAssignment(item: ScheduleItem): boolean {
  return item.assignments.some((a) => a.teamLeader.role === 'EXTERNAL_PARTNER');
}

/** 송신 파트너 연계(활성) — 타업체와 같이 미배정이 아닌 별도 구역 */
function inquiryHasActivePartnerShareSource(item: ScheduleItem): boolean {
  return item.tenantShare?.role === 'SOURCE' && item.tenantShare?.syncStatus === 'ACTIVE';
}

function inquiryHasDbMarketplaceListing(item: ScheduleItem): boolean {
  return item.dbListing != null;
}

function inquiryCountsAsUnassignedOwn(item: ScheduleItem): boolean {
  return (
    !inquiryHasDbMarketplaceListing(item) &&
    !inquiryHasExternalAssignment(item) &&
    !inquiryHasTeamLeaderAssignment(item) &&
    !inquiryHasActivePartnerShareSource(item)
  );
}

function inquiryCountsAsOwnTeamAssignment(item: ScheduleItem): boolean {
  return (
    !inquiryHasDbMarketplaceListing(item) &&
    !inquiryHasExternalAssignment(item) &&
    inquiryHasTeamLeaderAssignment(item) &&
    !inquiryHasActivePartnerShareSource(item)
  );
}

/** 정보공유(준비~인계 완료) 자사 접수 — 타업체·파트너 구역과 겹치지 않는 건만 별도 표시 */
function inquiryCountsAsDbMarketplaceOwnSchedule(item: ScheduleItem): boolean {
  return (
    inquiryHasDbMarketplaceListing(item) &&
    !inquiryHasExternalAssignment(item) &&
    !inquiryHasActivePartnerShareSource(item)
  );
}

function inquiryHasTeamLeaderAssignment(item: ScheduleItem): boolean {
  return (item.assignments?.length ?? 0) > 0;
}

/** 타업체 배정 중 DB 업체가 연결된 경우(우측 일정에서 업체별 접기 묶음용) */
function primaryLinkedExternalCompany(item: ScheduleItem): { id: string; label: string } | null {
  for (const a of item.assignments ?? []) {
    if (a.teamLeader.role !== 'EXTERNAL_PARTNER') continue;
    const id = a.teamLeader.externalCompany?.id?.trim() ?? '';
    if (!id) continue;
    const name = a.teamLeader.externalCompany?.name?.trim();
    const label = name || a.teamLeader.name?.trim() || id;
    return { id, label };
  }
  return null;
}

function inquiryHasExternalCompanyLinked(item: ScheduleItem): boolean {
  return primaryLinkedExternalCompany(item) !== null;
}

function sortScheduleItemsByCustomer(items: ScheduleItem[]): ScheduleItem[] {
  return [...items].sort((a, b) => {
    const byName = a.customerName.localeCompare(b.customerName, 'ko');
    if (byName !== 0) return byName;
    return a.id.localeCompare(b.id);
  });
}

type ExternalCompanyDayBucket = {
  companyId: string;
  label: string;
  allday: ScheduleItem[];
  morning: ScheduleItem[];
  afternoon: ScheduleItem[];
  other: ScheduleItem[];
};

function buildLinkedExternalCompanyBuckets(
  allday: ScheduleItem[],
  morning: ScheduleItem[],
  afternoon: ScheduleItem[],
  other: ScheduleItem[],
): ExternalCompanyDayBucket[] {
  const map = new Map<string, ExternalCompanyDayBucket>();
  const touch = (slot: 'allday' | 'morning' | 'afternoon' | 'other', item: ScheduleItem) => {
    const co = primaryLinkedExternalCompany(item);
    if (!co) return;
    let b = map.get(co.id);
    if (!b) {
      b = { companyId: co.id, label: co.label, allday: [], morning: [], afternoon: [], other: [] };
      map.set(co.id, b);
    }
    b[slot].push(item);
  };
  for (const item of allday) touch('allday', item);
  for (const item of morning) touch('morning', item);
  for (const item of afternoon) touch('afternoon', item);
  for (const item of other) touch('other', item);
  const out = Array.from(map.values());
  out.sort((a, b) => {
    const byLabel = a.label.localeCompare(b.label, 'ko');
    if (byLabel !== 0) return byLabel;
    return a.companyId.localeCompare(b.companyId);
  });
  for (const b of out) {
    b.allday = sortScheduleItemsByCustomer(b.allday);
    b.morning = sortScheduleItemsByCustomer(b.morning);
    b.afternoon = sortScheduleItemsByCustomer(b.afternoon);
    b.other = sortScheduleItemsByCustomer(b.other);
  }
  return out;
}

/** 서버가 접수 DB 좌표로 계산해 내려주는 주안 기준 직선거리(km) */
function scheduleItemDistanceKmLabel(item: ScheduleItem): string | null {
  const km = item.distanceFromJuanKm;
  if (km == null || !Number.isFinite(km)) return null;
  return `${km}km`;
}

/** 접수 등록자(마케터 등). 없으면 발주서 작성자 이름 */
function scheduleItemIntakeMarketerName(item: ScheduleItem): string | null {
  const fromInquiry = item.createdBy?.name?.trim();
  if (fromInquiry) return fromInquiry;
  const fromOrderForm = item.orderForm?.createdBy?.name?.trim();
  if (fromOrderForm) return fromOrderForm;
  return null;
}

/** 담당 + 협업 마케터 표시(스케줄 일별 목록) */
function scheduleItemIntakeMarketerDisplay(item: ScheduleItem): string | null {
  const primary = scheduleItemIntakeMarketerName(item);
  const collab = item.collaborationMarketer?.name?.trim();
  if (!primary && !collab) return null;
  if (!collab) return primary;
  if (!primary) return `협업 ${collab}`;
  return `${primary} · 협업 ${collab}`;
}

function ScheduleDayListItem({
  item,
  profCatalog,
  onPick,
  onOpenMemo,
  leaderMorningAssignmentCountsForDay,
  leaderAfternoonAssignmentCountsForDay,
  viewerRole,
  oneRoomLabel = '원룸',
  skOneRoomHighlight = false,
}: {
  item: ScheduleItem;
  profCatalog: ProfessionalSpecialtyOptionDto[];
  onPick: () => void;
  onOpenMemo: () => void;
  /** 선택한 날짜의 팀장별 오전 배정 건수(이번 달 목록 기준). 없으면 강조 생략 */
  leaderMorningAssignmentCountsForDay?: Map<string, number>;
  /** 같은 날 오후 배정 건수 — 오전·오후 겸임 팀장은 회색 강조 제외 */
  leaderAfternoonAssignmentCountsForDay?: Map<string, number>;
  viewerRole?: string | null;
  oneRoomLabel?: string;
  /** SK — 접수 내역에서 원/투룸만 강조 */
  skOneRoomHighlight?: boolean;
}) {
  const isOneRoomItem = scheduleItemIsOneRoom(item);
  const emphasizeOneRoomInList = skOneRoomHighlight && isOneRoomItem;
  const isExternalIntake = isManualIntakeInquiry(item.source);
  const isPreOrder =
    item.status === 'PENDING' ||
    item.status === 'DEPOSIT_COMPLETED' ||
    item.status === 'ORDER_FORM_PENDING';
  const isOnHold = item.status === 'ON_HOLD';
  const isCancelled = item.status === 'CANCELLED';
  const bucket = getScheduleTimeBucket(item);
  const isSide = isSideCleaningTime(item.preferredTime);
  const isCoord = isCoordinationTime(item.preferredTime);
  const isCoordUnconfirmed = isCoord && bucket === 'other';
  const isAllDay = bucket === 'allday';
  const slotBucket: ScheduleListCardBucket =
    bucket === 'allday'
      ? 'allday'
      : bucket === 'morning'
        ? 'morning'
        : bucket === 'afternoon'
          ? 'afternoon'
          : 'other';
  const slotLeftBorder = scheduleListCardSlotLeftBorder(slotBucket);
  const slotBgTint = scheduleListCardSlotBgTint(slotBucket);
  /** 사이청소는 오전·오후로 분류돼도 배지는 항상 「사이」(보라) 유지 */
  const slotBadgeClass = scheduleSlotBadgeClass(
    bucket === 'allday'
      ? 'allday'
      : bucket === 'morning'
        ? 'morning'
        : bucket === 'afternoon'
          ? 'afternoon'
          : 'other',
    isSide,
    isCoord,
  );
  const slotLabelShort = isAllDay
    ? '종일'
    : isCoord
      ? '조율'
      : isSide
        ? '사이'
        : bucket === 'morning'
          ? '오전'
          : bucket === 'afternoon'
            ? '오후'
            : '기타';
  const leaderNamesJoined = formatScheduleLeaderSummary(item);
  const crewN = item.crewMemberCount ?? 0;
  const crewNote = item.crewMemberNote?.trim() ?? '';
  const scheduleMemoLine = item.scheduleMemo?.trim() ?? '';
  const hasScheduleMemo = Boolean(scheduleMemoLine);
  const distanceLabel = scheduleItemDistanceKmLabel(item);
  const intakeMarketerName = scheduleItemIntakeMarketerDisplay(item);
  const primaryCustomerLabel = inquiryPrimaryCustomerLabel(item);
  const showScheduleMemoBadge =
    Boolean(scheduleMemoLine) && scheduleMemoLine !== primaryCustomerLabel;
  const phoneForExtra =
    item.customerPhone?.trim() &&
    primaryCustomerLabel !== item.customerPhone.trim()
      ? item.customerPhone.trim()
      : '';
  const { features: tenantFeatures } = useTenantCapabilities();
  const isSoloOperator = tenantFeatures != null && !tenantFeatures.includes('core_assignments');
  const hasAssignment = (item.assignments?.length ?? 0) > 0 || isSoloOperator;
  const canHappyCall = isHappyCallEligible(item.status, item.preferredDate);
  const happyTone = happyCallRowTone(
    new Date(),
    item.status,
    item.preferredDate,
    item.happyCallCompletedAt,
    hasAssignment
  );
  /** 서비스접수 목록 보기 설정 — 「스케쥴에도 적용」을 켰을 때만 */
  const listDisplay = useScheduleListDisplay();
  const regionRule = listDisplay ? matchInquiryRegionRule(item.address, listDisplay.settings.regionRules) : null;
  const regionCardBg = regionRowBgStrong(regionRule);
  const amountRule = listDisplay?.settings.amountRule;
  const itemTotalWon = item.serviceTotalAmount ?? null;
  const amountHot = amountRule != null && amountRule.minWon > 0 && itemTotalWon != null && itemTotalWon >= amountRule.minWon;
  const leaderSingleSlotAssignment =
    !isAllDay &&
    scheduleItemHasLeaderWithSingleSlotAssignmentOnDay(
      item,
      leaderMorningAssignmentCountsForDay,
      leaderAfternoonAssignmentCountsForDay,
    );

  return (
    <div
      className={`text-left w-full py-2 pl-3 pr-2 rounded-xl flex gap-2 border shadow-sm text-fluid-sm transition-all duration-200 hover:shadow-md hover:translate-y-[-0.5px] ${slotLeftBorder} ${
        isAllDay
          ? `${SCHEDULE_LIST_CARD_BORDER_BASE} ${SCHEDULE_ALL_DAY_HIGHLIGHT_CLASS}`
          : leaderSingleSlotAssignment
            ? `${SCHEDULE_LIST_CARD_BORDER_BASE} ${SCHEDULE_LEADER_SINGLE_SLOT_HIGHLIGHT_CLASS}`
            : emphasizeOneRoomInList
              ? SCHEDULE_LIST_CARD_SK_ONE_ROOM
              : `${SCHEDULE_LIST_CARD_BORDER_BASE} ${slotBgTint}`
      } ${
        isPreOrder ? SCHEDULE_LIST_CARD_PRE_ORDER_RING : ''
      } ${
        isOnHold
          ? `${SCHEDULE_LIST_CARD_ON_HOLD_RING}${!leaderSingleSlotAssignment ? ` ${SCHEDULE_LIST_CARD_ON_HOLD_BG}` : ''}`
          : ''
      } ${isCancelled ? SCHEDULE_LIST_CARD_CANCELLED : ''}${
        isCoordUnconfirmed ? ` ${SCHEDULE_LIST_CARD_COORD_PULSE}` : ''
      } ${regionCardBg}`}
    >
      <div className="shrink-0 self-center flex flex-col items-center gap-0.5">
        <span
          className={`inline-flex items-center justify-center min-w-[2.25rem] px-1.5 py-0.5 text-fluid-2xs font-bold leading-none rounded-lg ${slotBadgeClass}`}
        >
          {slotLabelShort}
        </span>
        {item.dbListing ? (
          <InquiryDbMarketplaceBadge dbListing={item.dbListing} iconOnly className="shrink-0" />
        ) : null}
        {inquiryHasNoDeposit(item) ? <NoDepositIcon /> : null}
        {item.hasExtraWork ? <ExtraWorkAmountIcon /> : null}
        {leaderSingleSlotAssignment ? (
          <span
            className={SCHEDULE_LEADER_SINGLE_SLOT_BADGE_CLASS}
            title="이 슬롯에 배정된 팀장 중, 이날 오전·오후 한쪽만 1건인 사람이 있습니다. 추가 배정을 검토하세요."
          >
            1건
          </span>
        ) : null}
      </div>
      <div className="min-w-0 flex-1 flex flex-col gap-1">
        <div className="flex items-center justify-between gap-2 min-w-0">
          <button
            type="button"
            onClick={onPick}
            className="min-w-0 flex-1 text-left font-semibold text-slate-900 inline-flex items-center gap-1.5 flex-wrap"
          >
            {/* 휴대폰 글자 크기를 키우면 옆 표시(원/투룸·베란다·브랜드)에 밀려 고객명이 사라지던 문제 — 이름은 줄지 않고 표시가 다음 줄로 */}
            <span className="min-w-0 max-w-full shrink-0 inline-flex flex-col items-start gap-0 leading-tight">
              <span className="inline-flex min-w-0 max-w-full flex-wrap items-center gap-1">
                <CustomerNameWithInternalTone
                  name={primaryCustomerLabel}
                  tone={item.internalCustomerTone}
                  viewerRole={viewerRole}
                  className="shrink-0 max-w-full"
                  nameClassName={`truncate font-bold ${
                    amountHot && amountRule ? amountTextClass(amountRule.color, true) : 'text-slate-900'
                  }`}
                />
                {amountHot ? (
                  <span className="shrink-0" title={`총 ${itemTotalWon!.toLocaleString('ko-KR')}원`} aria-label="큰 금액">
                    💰
                  </span>
                ) : null}
                <CardPaymentDoneMark paid={inquiryHasApprovedCardPayment(item)} />
                <PropertyTypeSticker
                  propertyType={item.propertyType}
                  isOneRoom={isOneRoomItem}
                  oneTwoRoomKind={item.oneTwoRoomKind === 'ONE' || item.oneTwoRoomKind === 'TWO' ? item.oneTwoRoomKind : null}
                  oneRoomLoft={item.oneRoomLoft}
                  oneRoomSlidingPartition={item.oneRoomSlidingPartition}
                  structureBalconyNonExpanded={item.structureBalconyNonExpanded}
                  structurePartitionWall={item.structurePartitionWall}
                  structureOutdoorTerrace={item.structureOutdoorTerrace}
                  oneRoomTitle={oneRoomLabel}
                  emphasizeOneRoomInList={emphasizeOneRoomInList}
                  className="shrink-0"
                />
                {isAirconOrderFormTemplate(item.orderForm?.template) ? (
                  <span className="inline-flex shrink-0 items-center rounded-full bg-sky-100 px-1.5 py-0.5 text-[9px] font-semibold text-sky-900 ring-1 ring-sky-200/80 sm:text-fluid-2xs">
                    에어컨
                  </span>
                ) : null}
              </span>
              {phoneForExtra ? (
                <span className="text-[11px] text-slate-500 tabular-nums truncate max-w-[min(100%,14rem)]">
                  {phoneForExtra}
                </span>
              ) : null}
            </span>
            {item.operatingCompany ? (
              <OperatingCompanyBadge
                company={item.operatingCompany}
                className="shrink-0"
                vividColorKey={listDisplay ? listDisplay.brandColor(item.operatingCompany.id) : null}
              />
            ) : null}
            {item.tenantShare ? (
              <TenantInquiryShareBadge share={item.tenantShare} compact className="shrink-0" />
            ) : null}
            {item.movedToCalendarName ? (
              <Tag title={`「${item.movedToCalendarName}」 캘린더로 옮긴 접수`}>옮김</Tag>
            ) : null}
            {isExternalIntake && (
              <span className="inline-flex items-center rounded border border-fuchsia-300 bg-fuchsia-50 px-1 py-px text-[9px] font-semibold text-fuchsia-800">
                수기
              </span>
            )}
            {isCancelled && (
              <span className="inline-flex items-center rounded border border-slate-400 bg-slate-100 px-1 py-px text-[9px] font-bold text-slate-800">
                취소
              </span>
            )}
            {isOnHold && (
              <span className="inline-flex items-center rounded border border-amber-500 bg-amber-100 px-1 py-px text-[9px] font-bold text-amber-950">
                ! 보류
              </span>
            )}
            {(showScheduleMemoBadge || distanceLabel || intakeMarketerName) && (
              <span className="inline-flex items-center gap-0.5 flex-nowrap shrink-0 text-[11px] sm:text-fluid-2xs font-normal">
                {distanceLabel ? (
                  <span
                    className="text-slate-400 tabular-nums leading-none shrink-0"
                    title="인천 주안 기준 직선거리"
                  >
                    {distanceLabel}
                  </span>
                ) : null}
                {intakeMarketerName ? (
                  <span
                    className="text-slate-400 leading-none shrink-0 max-w-[6rem] sm:max-w-[9rem] truncate"
                    title="접수자(담당마케터)"
                  >
                    {distanceLabel ? ' · ' : ''}
                    {intakeMarketerName}
                  </span>
                ) : null}
                {showScheduleMemoBadge ? (
                  <span
                    className="text-[9px] sm:text-[11px] leading-none font-medium text-slate-700 bg-white/80 border border-slate-200/80 rounded px-1.5 py-0.5 max-w-[min(10rem,38vw)] truncate shadow-sm"
                    title={scheduleMemoLine}
                  >
                    {scheduleMemoLine}
                  </span>
                ) : null}
              </span>
            )}
            <span className="shrink-0 inline-flex">
              <ProfessionalOptionDots rawIds={item.professionalOptionIds} catalog={profCatalog} />
            </span>
          </button>
          
          <div className="flex items-center gap-1.5 shrink-0">
            {item.happyCallCompletedAt ? (
              <span
                className="shrink-0 inline-flex items-center rounded-md border border-green-200 bg-green-50 px-1.5 py-0.5 text-[9px] font-medium text-green-700"
                title="해피콜 완료"
              >
                해피콜 완료
              </span>
            ) : canHappyCall && hasAssignment ? (
              <span
                className={`shrink-0 inline-flex items-center rounded-md px-1.5 py-0.5 text-[9px] font-medium border ${
                  happyTone === 'overdue'
                    ? 'border-red-300 bg-red-50 text-red-600'
                    : 'border-amber-200 bg-amber-50 text-amber-800'
                }`}
                title={happyTone === 'overdue' ? '해피콜 미완(마감 초과)' : '해피콜 미완'}
              >
                해피콜 미완
              </span>
            ) : null}
            {isPreOrder && (
              <span className="text-[11px] font-semibold text-red-600 shrink-0">
                {item.status === 'ORDER_FORM_PENDING'
                  ? '미제출'
                  : item.status === 'DEPOSIT_COMPLETED'
                    ? '입금완료'
                    : '대기'}
              </span>
            )}
            <button
              type="button"
              onClick={onOpenMemo}
              className={`shrink-0 px-2 py-0.5 text-[11px] font-medium rounded-md border transition-colors ${
                hasScheduleMemo
                  ? 'border-blue-300 bg-blue-50 text-blue-800 hover:bg-blue-100'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
              title="메모"
            >
              메모
            </button>
          </div>
        </div>
        <button
          type="button"
          onClick={onPick}
          className="text-left w-full text-fluid-xs text-slate-500 leading-snug truncate hover:brightness-[0.98] font-normal"
        >
          <span className={`font-semibold ${regionRule ? regionTextClass(regionRule) || 'text-slate-800' : 'text-slate-800'}`}>
            {shortSiGuFromAddress(item.address)}
          </span>
          {(() => {
            const areaStr = formatInquiryListAreaOrServiceLabel(
              {
                areaBasis: item.areaBasis,
                areaPyeong: item.areaPyeong,
                exclusiveAreaSqm: item.exclusiveAreaSqm,
                isOneRoom: isOneRoomItem,
                orderForm: item.orderForm,
              },
              {
                oneRoomLabel: scheduleListOneRoomPhrase(skOneRoomHighlight, item.oneTwoRoomKind, oneRoomLabel),
              },
            );
            return areaStr !== '—' ? ` / ${areaStr}` : '';
          })()}
          <span className="text-slate-300"> · </span>
          <span>{slotLabelShort}</span>
          <span className="text-slate-300"> · </span>
          {leaderNamesJoined ? (
            <span className="text-slate-700 font-medium">{leaderNamesJoined}</span>
          ) : (
            <span className="font-bold text-rose-600 bg-rose-50 border border-rose-200 px-1 py-px rounded">미배정</span>
          )}
          <span className="text-slate-300"> · </span>
          <span>팀원 {crewN}명</span>
          {crewNote ? (
            <>
              <span className="text-slate-300"> · </span>
              <span className="text-indigo-600">{crewNote}</span>
            </>
          ) : null}
        </button>
      </div>
    </div>
  );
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

function ChevronLeftIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <path d="M15 18l-6-6 6-6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function ChevronRightIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <path d="M9 18l6-6-6-6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function ChevronDownIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <path d="M6 9l6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** 모바일 전용 — 기본 접힘 details 헤더 한 줄 */
function MobileCollapsePanel({
  title,
  titleExtra,
  children,
  className = '',
  bodyClassName = 'px-2.5 pb-2 pt-0',
  compact = false,
}: {
  title: string;
  titleExtra?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  /** 스택 카드 안 — 여백·테두리 최소 */
  compact?: boolean;
}) {
  return (
    <details className={`group lg:hidden [&_summary::-webkit-details-marker]:hidden ${className}`}>
      <summary
        className={`flex items-center justify-between gap-2 cursor-pointer list-none touch-manipulation select-none ${
          compact ? 'px-2.5 py-1 min-h-[28px]' : 'px-2.5 py-1.5 min-h-[32px]'
        }`}
      >
        <span className="text-[12px] font-semibold leading-tight text-slate-800">{title}</span>
        <span className="flex shrink-0 items-center gap-1.5">
          {titleExtra}
          <ChevronDownIcon className="h-3.5 w-3.5 text-slate-500 transition-transform group-open:rotate-180" />
        </span>
      </summary>
      <div className={bodyClassName}>{children}</div>
    </details>
  );
}

/** 브라우저 로컬 날짜 기준 오늘 여부 */
function isTodayYmd(year: number, month: number, day: number): boolean {
  const t = new Date();
  return t.getFullYear() === year && t.getMonth() + 1 === month && t.getDate() === day;
}

function isFullDayClosure(s: ScheduleStatsByDate | undefined): boolean {
  if (!s) return false;
  if (s.closureScope === 'FULL') return true;
  if (s.closureScope === 'MORNING' || s.closureScope === 'AFTERNOON') return false;
  return Boolean(s.manualClosed);
}

function hasScheduleClosure(s: ScheduleStatsByDate | undefined): boolean {
  return Boolean(s?.closureScope) || Boolean(s?.manualClosed);
}

export function AdminSchedulePage() {
  const token = getToken();
  const scheduleListDisplay = useLoadScheduleListDisplay(token);
  const { enabled: skOpsUi, oneRoomLabel } = useSkCleantecOpsUi();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const now = new Date();
  const [year, setYear] = useRememberedState('adminSchedule.year', now.getFullYear());
  const [month, setMonth] = useRememberedState('adminSchedule.month', now.getMonth() + 1);
  const [items, setItems] = useState<ScheduleItem[]>([]);
  const itemsLengthRef = useRef(0);
  itemsLengthRef.current = items.length;
  const { preserveScroll } = useStaffAppScrollPreserve();
  const [stats, setStats] = useState<Record<string, ScheduleStatsByDate>>({});
  const [asCsByDate, setAsCsByDate] = useState<Record<string, AsCsScheduleListItem[]>>({});
  const [loading, setLoading] = useState(true);
  /** 스케줄 본문(items)은 먼저 그리고, 통계 API가 느릴 때 상단 배너만 표시 */
  const [statsLoading, setStatsLoading] = useState(false);
  /** 들고 있던 달을 먼저 보여 주는 중 — 서버에서 다시 읽은 목록이 들어와야 꺼진다 */
  const [showingCached, setShowingCachedState] = useState(false);
  const showingCachedRef = useRef(false);
  const setShowingCached = useCallback((on: boolean) => {
    showingCachedRef.current = on;
    setShowingCachedState(on);
  }, []);
  /** 최신 목록이 들어오면 열 접수 */
  const [waitingPick, setWaitingPickState] = useState<{ kind: 'detail' | 'memo'; id: string } | null>(null);
  const waitingPickRef = useRef<{ kind: 'detail' | 'memo'; id: string } | null>(null);
  const setWaitingPick = useCallback((next: { kind: 'detail' | 'memo'; id: string } | null) => {
    waitingPickRef.current = next;
    setWaitingPickState(next);
  }, []);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [detailItem, setDetailItem] = useState<ScheduleItem | null>(null);
  const [memoModalItem, setMemoModalItem] = useState<ScheduleItem | null>(null);
  /** 신규 접수 모달 — 선택한 캘린더 날짜로 예약일 고정 */
  const [createInquiryModalDate, setCreateInquiryModalDate] = useState<string | null>(null);
  const [quickPasteOpen, setQuickPasteOpen] = useState(false);
  const [scheduleHelpOpen, setScheduleHelpOpen] = useState(false);
  const [orderIssueOpen, setOrderIssueOpen] = useState(false);
  const [teamLeaders, setTeamLeaders] = useState<UserItem[]>([]);
  const [teamLeadersWithZones, setTeamLeadersWithZones] = useState<UserItem[]>([]);
  const [externalCompanies, setExternalCompanies] = useState<Array<{ id: string; name: string }>>([]);
  const [selectableExternalCompanies, setSelectableExternalCompanies] = useState<
    Array<{ id: string; name: string }>
  >([]);
  const [partnerTenants, setPartnerTenants] = useState<Array<{ id: string; name: string }>>([]);
  const hasTenantExchange = useHasTenantFeature('mod_tenant_exchange');
  const aiDispatchOn = useHasTenantFeature('mod_ai_dispatch');
  const hasExternalCo = useHasTenantFeature('mod_external_co');
  const [marketers, setMarketers] = useState<UserItem[]>([]);
  const {
    catalog: profCatalog,
    loadError: profCatalogLoadError,
    loading: profCatalogLoading,
    refetch: refetchProfCatalog,
  } = useProfessionalOptionsCatalog(token);
  const { ready, staffMe, role: meRole, userId, userName, userEmail } = useAdminStaffSession();
  const effectiveStaffAdmin = useMemo(
    () => resolveEffectiveStaffAdminFromMe(staffMe),
    [staffMe],
  );
  const operationalAdmin = useMemo(
    () => resolveMarketerOperationalAdminFromMe(staffMe),
    [staffMe],
  );
  const meUser = useMemo(() => {
    if (!ready || !userId || !userName || !meRole) return null;
    return {
      id: userId,
      name: userName,
      role: meRole,
      email: userEmail ?? undefined,
    };
  }, [ready, userId, userName, meRole, userEmail]);
  const canEditMarketerField = hasStaffPermission(staffMe, 'inquiry.edit.marketer');
  const canDeleteInquiry = canDeleteInquiryFromMe(staffMe);
  const canManageClosures = hasStaffPermission(staffMe, 'schedule.closures');
  const canManageDayAvailability = hasStaffPermission(staffMe, 'schedule.dayAvailability');
  const canManageCustomCalendar = hasStaffPermission(staffMe, 'schedule.customCalendar');
  const canEditStaffMemo = hasStaffPermission(staffMe, 'schedule.staffMemo');
  const [closureBusy, setClosureBusy] = useState(false);
  const [assignmentSummaryOpen, setAssignmentSummaryOpen] = useState(false);
  const [slotToAdjustOpen, setSlotToAdjustOpen] = useState(false);
  const [teamLeaderAdjustOpen, setTeamLeaderAdjustOpen] = useState(false);
  const [availabilityModalOpen, setAvailabilityModalOpen] = useState(false);
  const [closureModalOpen, setClosureModalOpen] = useState(false);
  const [scheduleMapOpen, setScheduleMapOpen] = useState(false);
  /** 사용자 맞춤 지역 캘린더 */
  const [customCalendars, setCustomCalendars] = useState<UserCustomCalendarItem[]>([]);
  const [customCalendarModalOpen, setCustomCalendarModalOpen] = useState(false);
  const [customCalendarCreateFocus, setCustomCalendarCreateFocus] = useState<CustomCalendarCreateFocus>('region');
  const [customCalendarEditing, setCustomCalendarEditing] = useState<UserCustomCalendarItem | null>(null);
  const [customCalendarDeleting, setCustomCalendarDeleting] = useState<UserCustomCalendarItem | null>(null);
  const [customCalendarMenuOpen, setCustomCalendarMenuOpen] = useState(false);
  const [serviceZones, setServiceZones] = useState<ServiceZoneItem[]>([]);
  const fetchGenRef = useRef(0);
  /** showLoading 요청이 silent 재조회에 밀려 loading=true 에 고착되는 것 방지 */
  const loadingFetchGenRef = useRef(0);
  const lastSilentRefreshAtRef = useRef(0);
  /** 첫 읽기가 시작되기 전에는 조용한 새로고침을 하지 않는다 — 화면을 열 때 같은 달을 두 번 읽던 것 방지 */
  const initialMonthLoadStartedRef = useRef(false);
  /** 모바일: 캘린더 가로 스와이프 — 왼쪽 다음 달, 오른쪽 전 달 (터치 종료 후 클릭 오동작 방지) */
  const calendarSwipeTouchRef = useRef<{ x: number; y: number; id: number } | null>(null);
  const calendarSwipeSuppressClickRef = useRef(false);

  useEffect(() => {
    setScheduleDetailInquiryIdForOrderFab(detailItem?.id ?? null);
    return () => setScheduleDetailInquiryIdForOrderFab(null);
  }, [detailItem?.id]);

  /**
   * 목록에서 접수 열기. 저장할 때 모든 칸을 보내므로, 먼저 보여 준 옛 내용으로는 열지 않는다
   * (그사이 다른 직원이 고친 날짜·팀장을 되돌리지 않게) — 최신 목록이 들어오는 즉시 그 내용으로 연다.
   */
  const pickListItem = useCallback(
    (kind: 'detail' | 'memo', item: ScheduleItem) => {
      if (showingCachedRef.current) {
        setWaitingPick({ kind, id: item.id });
        return;
      }
      if (kind === 'detail') setDetailItem(item);
      else setMemoModalItem(item);
    },
    [setWaitingPick],
  );
  /** 서버에서 방금 읽은 목록을 화면에 넣고, 기다리던 접수가 있으면 연다 */
  const applyFreshItems = useCallback(
    (fresh: ScheduleItem[]) => {
      setItems(fresh);
      setShowingCached(false);
      const pick = waitingPickRef.current;
      if (!pick) return;
      setWaitingPick(null);
      const item = fresh.find((x) => x.id === pick.id);
      if (!item) {
        alert('방금 날짜가 바뀌었거나 삭제된 접수입니다. 최신 일정으로 바꿨어요.');
        return;
      }
      if (pick.kind === 'detail') setDetailItem(item);
      else setMemoModalItem(item);
    },
    [setShowingCached, setWaitingPick],
  );
  const clearItemsOnError = useCallback(() => {
    setItems([]);
    setShowingCached(false);
    setWaitingPick(null);
  }, [setShowingCached, setWaitingPick]);

  /** `/admin/schedule?openInquiry=` — 정보공유·타 화면에서 스케줄 접수 상세 복원 */
  const openScheduleInquiryById = useCallback(
    async (inquiryId: string) => {
      if (!token) return;
      try {
        const raw = await getInquiry(token, inquiryId);
        setDetailItem(raw as unknown as ScheduleItem);
        const preferred = formatPreferredDateInputYmd(
          (raw as { preferredDate?: string | null }).preferredDate ?? null,
        );
        if (preferred) {
          const [y, m] = preferred.split('-').map(Number);
          if (y && m) {
            setYear(y);
            setMonth(m);
            setSelectedDate(preferred);
          }
        }
      } catch {
        /* 상세 로드 실패 시 무시 */
      }
    },
    [token],
  );

  const openInquiryId = searchParams.get('openInquiry');
  useEffect(() => {
    if (!openInquiryId || !token) return;
    let cancelled = false;
    (async () => {
      await openScheduleInquiryById(openInquiryId);
      if (!cancelled) navigate('/admin/schedule', { replace: true });
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- openInquiryId만 트리거
  }, [openInquiryId, token]);

  const fetchMonthData = useCallback(
    async (showLoading: boolean) => {
      if (!token) {
        if (showLoading) setLoading(false);
        return;
      }
      if (!showLoading && itemsLengthRef.current > 0) {
        preserveScroll();
      }
      const rid = ++fetchGenRef.current;
      const { start, end } = getMonthRange(year, month);
      const cached = readScheduleMonthCache(token, start, end);
      if (showLoading) {
        loadingFetchGenRef.current = rid;
        if (!cached) setLoading(true);
        setShowingCached(cached != null);
        setWaitingPick(null);
      }

      const finishInitialLoading = () => {
        if (showLoading && loadingFetchGenRef.current === rid) {
          setLoading(false);
        }
      };

      if (cached) {
        setItems(cached);
        const grouped = groupScheduleItemsByKstDate(cached);
        setSelectedDate((prev) => {
          if (prev != null) return prev;
          return pickDefaultSelectedDate(year, month, grouped);
        });
        if (showLoading) {
          setLoading(false);
        }
      }

      try {
        if (!showLoading) {
          setLoadError(null);
          let scheduleErr: string | null = null;
          let statsErr: string | null = null;

          // 목록과 자리 통계를 같이 부른다 — 목록을 다 받은 뒤 통계를 부르면 그만큼 늦게 뜬다
          const statsPromise = Promise.allSettled([getScheduleStats(token, start, end)]).then((r) => r[0]);
          const scheduleOutcome = await Promise.allSettled([getSchedule(token, start, end)]).then(
            (r) => r[0]
          );
          if (rid !== fetchGenRef.current) return;

          if (scheduleOutcome.status === 'fulfilled') {
            applyFreshItems(scheduleOutcome.value.items);
            writeScheduleMonthCache(token, start, end, scheduleOutcome.value.items);
            const grouped = groupScheduleItemsByKstDate(scheduleOutcome.value.items);
            setSelectedDate((prev) => {
              if (prev != null) return prev;
              return pickDefaultSelectedDate(year, month, grouped);
            });
          } else {
            clearItemsOnError();
            scheduleErr =
              scheduleOutcome.reason instanceof Error
                ? scheduleOutcome.reason.message
                : '스케줄을 불러오지 못했습니다.';
          }

          if (scheduleErr) {
            setStats({});
            setAsCsByDate({});
            setStatsLoading(false);
            setLoadError(scheduleErr);
            return;
          }

          setStatsLoading(true);
          const statsOutcome = await statsPromise;
          if (rid !== fetchGenRef.current) return;

          if (statsOutcome.status === 'fulfilled') {
            setStats(statsOutcome.value.byDate);
            setAsCsByDate(statsOutcome.value.asCsByDate ?? {});
          } else {
            setStats({});
            setAsCsByDate({});
            statsErr = '스케줄 현황(통계)을 불러오지 못했습니다. 접수 목록은 표시됩니다.';
          }
          setStatsLoading(false);

          if (rid !== fetchGenRef.current) return;
          if (statsErr) setLoadError(statsErr);
          else setLoadError(null);
          return;
        }

        setStatsLoading(false);
        setLoadError(null);

        let scheduleErr: string | null = null;
        let statsErr: string | null = null;

        const statsPromise = Promise.allSettled([getScheduleStats(token, start, end)]).then((r) => r[0]);
        const scheduleOutcome = await Promise.allSettled([openScheduleMonth(token, start, end)]).then((r) => r[0]);
        if (rid !== fetchGenRef.current) return;

        if (scheduleOutcome.status === 'fulfilled') {
          applyFreshItems(scheduleOutcome.value.items);
          writeScheduleMonthCache(token, start, end, scheduleOutcome.value.items);
          const grouped = groupScheduleItemsByKstDate(scheduleOutcome.value.items);
          setSelectedDate((prev) => {
            if (prev != null) return prev;
            return pickDefaultSelectedDate(year, month, grouped);
          });
        } else {
          clearItemsOnError();
          scheduleErr =
            scheduleOutcome.reason instanceof Error
              ? scheduleOutcome.reason.message
              : '스케줄을 불러오지 못했습니다.';
        }

        finishInitialLoading();

        if (scheduleErr) {
          setStats({});
          setAsCsByDate({});
          setStatsLoading(false);
          setLoadError(scheduleErr);
          return;
        }

        setStatsLoading(true);
        const statsOutcome = await statsPromise;
        if (rid !== fetchGenRef.current) return;

        if (statsOutcome.status === 'fulfilled') {
          setStats(statsOutcome.value.byDate);
          setAsCsByDate(statsOutcome.value.asCsByDate ?? {});
        } else {
          setStats({});
          setAsCsByDate({});
          statsErr = '스케줄 현황(통계)을 불러오지 못했습니다. 접수 목록은 표시됩니다.';
        }
        setStatsLoading(false);

        if (rid !== fetchGenRef.current) return;
        if (scheduleErr && statsErr) setLoadError(`${scheduleErr} ${statsErr}`);
        else if (scheduleErr) setLoadError(scheduleErr);
        else if (statsErr) setLoadError(statsErr);
        else setLoadError(null);
      } finally {
        finishInitialLoading();
      }
    },
    [token, year, month, preserveScroll, applyFreshItems, clearItemsOnError, setShowingCached, setWaitingPick],
  );

  const silentRefreshSchedule = useCallback(() => {
    // 안 보이는 탭은 다시 읽지 않는다 — 탭으로 돌아오면 그때 한 번 읽음(서버 부하 줄이기, 2026-12-29)
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
    if (!initialMonthLoadStartedRef.current) return;
    const now = Date.now();
    if (now - lastSilentRefreshAtRef.current < 4000) return;
    lastSilentRefreshAtRef.current = now;
    void fetchMonthData(false);
  }, [fetchMonthData]);

  const { connected: scheduleWsConnected } = useInboxRealtime(token, silentRefreshSchedule, Boolean(token));
  useChangeLogRealtime(token, silentRefreshSchedule, Boolean(token));
  useVisibilityInterval(silentRefreshSchedule, token && !scheduleWsConnected ? 20000 : 0);

  const submitClosure = useCallback(
    async (scope: 'FULL' | 'MORNING' | 'AFTERNOON') => {
      if (!token || !selectedDate) return;
      setClosureBusy(true);
      try {
        await postScheduleDayClosure(token, selectedDate, scope);
        setClosureModalOpen(false);
        await fetchMonthData(false);
      } catch (e) {
        alert(e instanceof Error ? e.message : '일정 마감 처리에 실패했습니다.');
      } finally {
        setClosureBusy(false);
      }
    },
    [token, selectedDate, fetchMonthData]
  );

  useEffect(() => {
    queueMicrotask(() => {
      initialMonthLoadStartedRef.current = true;
      lastSilentRefreshAtRef.current = Date.now();
      void fetchMonthData(true);
    });
  }, [fetchMonthData]);

  const prevYearMonthRef = useRef<{ y: number; m: number } | null>(null);
  useEffect(() => {
    const prev = prevYearMonthRef.current;
    if (prev != null && (prev.y !== year || prev.m !== month)) {
      setSelectedDate(null);
    }
    prevYearMonthRef.current = { y: year, m: month };
  }, [year, month]);

  const scheduleDateParam = searchParams.get('date');
  useEffect(() => {
    if (!scheduleDateParam || !/^\d{4}-\d{2}-\d{2}$/.test(scheduleDateParam)) return;
    const [y, m] = scheduleDateParam.split('-').map(Number);
    if (!y || !m) return;
    prevYearMonthRef.current = { y, m };
    setYear(y);
    setMonth(m);
    setSelectedDate(scheduleDateParam);
  }, [scheduleDateParam]);

  useEffect(() => {
    if (!token) {
      setTeamLeaders([]);
      return;
    }
    const ymd = createInquiryModalDate ?? selectedDate ?? kstTodayYmd();
    const load = () => {
      getAssignableScheduleUsers(token, { employedOn: ymd })
        .then((r) => setTeamLeaders(r.items))
        .catch(() => setTeamLeaders([]));
    };
    if (selectedDate || createInquiryModalDate) {
      load();
      return;
    }
    return runWhenIdle(load);
  }, [token, selectedDate, createInquiryModalDate]);

  /** 내가 만든 지역 캘린더 목록 로드 */
  const fetchCustomCalendars = useCallback(async () => {
    if (!token) {
      setCustomCalendars([]);
      return;
    }
    try {
      const list = await getUserCustomCalendars(token);
      setCustomCalendars(list);
    } catch {
      // 조용히 무시 — 탭이 안 보일 뿐 다른 기능에 영향 없음
      setCustomCalendars([]);
    }
  }, [token]);

  /** 캘린더 본문(getSchedule) 이후 — 보조 데이터는 idle에 로드 */
  useEffect(() => {
    if (!token) {
      setTeamLeadersWithZones([]);
      setExternalCompanies([]);
      setSelectableExternalCompanies([]);
      setPartnerTenants([]);
      setServiceZones([]);
      setMarketers([]);
      return;
    }
    return runWhenIdle(() => {
      getUsers(token, 'TEAM_LEADER', { scope: 'management', employmentStatus: 'active' })
        .then(setTeamLeadersWithZones)
        .catch(() =>
          // 사용자 관리 권한이 없으면 오늘 재직 팀장 목록(그룹 포함)으로
          getUsers(token, 'TEAM_LEADER')
            .then(setTeamLeadersWithZones)
            .catch(() => setTeamLeadersWithZones([])),
        );

      if (hasExternalCo) {
        getUsers(token, 'EXTERNAL_PARTNER', { scope: 'management' })
          .then((rows) => {
            const map = new Map<string, string>();
            for (const u of rows) {
              const id = u.externalCompanyId?.trim();
              const name = u.externalCompanyName?.trim();
              if (!id || !name) continue;
              if (!map.has(id)) map.set(id, name);
            }
            setExternalCompanies(Array.from(map.entries()).map(([id, name]) => ({ id, name })));
          })
          .catch(() => setExternalCompanies([]));

        listSelectableExternalCompanies(token)
          .then((r) => setSelectableExternalCompanies(r.items))
          .catch(() => setSelectableExternalCompanies([]));
      } else {
        setExternalCompanies([]);
        setSelectableExternalCompanies([]);
      }

      if (hasTenantExchange) {
        listTenantPartnerships(token)
          .then(({ items }) => {
            setPartnerTenants(
              items
                .filter((p: TenantPartnershipItem) => p.status === 'ACTIVE')
                .map((p) => ({ id: p.partner.id, name: p.partner.name })),
            );
          })
          .catch(() => setPartnerTenants([]));
      } else {
        setPartnerTenants([]);
      }

      void listServiceZones(token)
        .then(setServiceZones)
        .catch(() => setServiceZones([]));

      void fetchCustomCalendars();

      if (effectiveStaffAdmin || operationalAdmin) {
        getInquiryCreatorOptions(token)
          .then(setMarketers)
          .catch(() => setMarketers([]));
      } else {
        setMarketers([]);
      }
    });
  }, [token, effectiveStaffAdmin, operationalAdmin, fetchCustomCalendars, hasTenantExchange, hasExternalCo]);

  /**
   * 활성 맞춤 캘린더 id — URL(`customCalendarRegionId` / `customCalendarCompanyId`) 동기화.
   * 레거시 `customCalendarId`는 마이그레이션 effect에서 신규 param으로 이전한다.
   */
  const activeRegionCalendarId = useMemo(() => {
    const qs = new URLSearchParams(location.search);
    const raw = qs.get('customCalendarRegionId');
    if (!raw) return null;
    return customCalendars.some((c) => c.id === raw && isPureRegionCalendar(c)) ? raw : null;
  }, [location.search, customCalendars]);

  const activeCompanyCalendarId = useMemo(() => {
    const qs = new URLSearchParams(location.search);
    const raw = qs.get('customCalendarCompanyId');
    if (!raw) return null;
    return customCalendars.some((c) => c.id === raw && isCompanyTabCalendar(c)) ? raw : null;
  }, [location.search, customCalendars]);

  const activePartnerCalendarId = useMemo(() => {
    const qs = new URLSearchParams(location.search);
    const raw = qs.get('customCalendarPartnerId');
    if (!raw) return null;
    return customCalendars.some((c) => c.id === raw && isPartnerTabCalendar(c)) ? raw : null;
  }, [location.search, customCalendars]);

  const activeRegionCalendar = useMemo(
    () => customCalendars.find((c) => c.id === activeRegionCalendarId) ?? null,
    [customCalendars, activeRegionCalendarId],
  );

  const activeCompanyCalendar = useMemo(
    () => customCalendars.find((c) => c.id === activeCompanyCalendarId) ?? null,
    [customCalendars, activeCompanyCalendarId],
  );

  const activePartnerCalendar = useMemo(
    () => customCalendars.find((c) => c.id === activePartnerCalendarId) ?? null,
    [customCalendars, activePartnerCalendarId],
  );

  const { regionCalendars, companyCalendars, partnerCalendars } = useMemo(
    () => splitCustomCalendarsByTabRow(customCalendars),
    [customCalendars],
  );

  const externalCompanyNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of externalCompanies) map.set(c.id, c.name);
    return map;
  }, [externalCompanies]);

  const partnerTenantNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of partnerTenants) map.set(p.id, p.name);
    return map;
  }, [partnerTenants]);

  const activeServiceZoneId = activeRegionCalendar?.serviceZoneId ?? null;

  const activeServiceZoneName = useMemo(() => {
    if (!activeServiceZoneId) return null;
    return serviceZones.find((z) => z.id === activeServiceZoneId)?.name ?? null;
  }, [serviceZones, activeServiceZoneId]);

  /** 캘린더에 직접 고른 담당 팀장(있으면 권역보다 우선) */
  const calendarLeaderIdsOf = useCallback(
    (cal: UserCustomCalendarItem | null) => leaderIdsOfCalendar(cal, teamLeadersWithZones),
    [teamLeadersWithZones],
  );
  const activeCalendarLeaderIds = useMemo(
    () => calendarLeaderIdsOf(activeRegionCalendar),
    [activeRegionCalendar, calendarLeaderIdsOf],
  );
  /** 열어 둔 접수의 팀장 경고 기준 캘린더 — 「옮기기」 한 접수는 옮긴 캘린더, 아니면 지금 보는 캘린더 */
  const detailRegionCalendar = movedCalendarOfInquiry(detailItem?.id, customCalendars) ?? activeRegionCalendar;
  const detailCalendarLeaderIds = useMemo(
    () => calendarLeaderIdsOf(detailRegionCalendar),
    [detailRegionCalendar, calendarLeaderIdsOf],
  );

  /** 자리·마감 계산 기준 팀장 — 담당 팀장 지정 > 권역 팀장 */
  const zoneLeaderIds = useMemo(() => {
    if (activeCalendarLeaderIds.size > 0) return activeCalendarLeaderIds;
    if (!activeServiceZoneId) return new Set<string>();
    return new Set(
      teamLeadersWithZones
        .filter((t) => t.serviceZones?.some((z) => z.id === activeServiceZoneId))
        .map((t) => t.id),
    );
  }, [teamLeadersWithZones, activeServiceZoneId, activeCalendarLeaderIds]);

  /** 캘린더 수정 — 담당 팀장 고르기 목록 */
  const calendarLeaderOptions = useMemo(
    () =>
      teamLeadersWithZones.map((t) => ({ id: t.id, name: t.name, zoneIds: (t.serviceZones ?? []).map((z) => z.id) })),
    [teamLeadersWithZones],
  );

  /** 레거시 customCalendarId → region/company param 이전 */
  useEffect(() => {
    const qs = new URLSearchParams(location.search);
    const legacy = qs.get('customCalendarId');
    if (!legacy) return;
    if (customCalendars.length === 0) return;
    const cal = customCalendars.find((c) => c.id === legacy);
    qs.delete('customCalendarId');
    if (cal) {
      const row = customCalendarTabRow(cal);
      if (row === 'company') qs.set('customCalendarCompanyId', legacy);
      else if (row === 'partner') qs.set('customCalendarPartnerId', legacy);
      else if (row === 'region') qs.set('customCalendarRegionId', legacy);
    }
    const nextSearch = qs.toString();
    navigate(
      { pathname: location.pathname, search: nextSearch ? `?${nextSearch}` : '', hash: location.hash },
      { replace: true },
    );
  }, [customCalendars, location.search, location.pathname, location.hash, navigate]);

  /** 없어진·잘못된 id는 URL에서 자동 정리 */
  useEffect(() => {
    if (customCalendars.length === 0) return;
    const qs = new URLSearchParams(location.search);
    let changed = false;
    const regionRaw = qs.get('customCalendarRegionId');
    if (regionRaw && !customCalendars.some((c) => c.id === regionRaw && isPureRegionCalendar(c))) {
      qs.delete('customCalendarRegionId');
      changed = true;
    }
    const companyRaw = qs.get('customCalendarCompanyId');
    if (companyRaw && !customCalendars.some((c) => c.id === companyRaw && isCompanyTabCalendar(c))) {
      qs.delete('customCalendarCompanyId');
      changed = true;
    }
    const partnerRaw = qs.get('customCalendarPartnerId');
    if (partnerRaw && !customCalendars.some((c) => c.id === partnerRaw && isPartnerTabCalendar(c))) {
      qs.delete('customCalendarPartnerId');
      changed = true;
    }
    if (!changed) return;
    const nextSearch = qs.toString();
    navigate(
      { pathname: location.pathname, search: nextSearch ? `?${nextSearch}` : '', hash: location.hash },
      { replace: true },
    );
  }, [customCalendars, location.search, location.pathname, location.hash, navigate]);

  const patchCustomCalendarSearch = useCallback(
    (patch: { regionId?: string | null; companyId?: string | null; partnerId?: string | null }) => {
      const qs = new URLSearchParams(location.search);
      if (patch.regionId !== undefined) {
        if (patch.regionId) qs.set('customCalendarRegionId', patch.regionId);
        else qs.delete('customCalendarRegionId');
      }
      if (patch.companyId !== undefined) {
        if (patch.companyId) qs.set('customCalendarCompanyId', patch.companyId);
        else qs.delete('customCalendarCompanyId');
      }
      if (patch.partnerId !== undefined) {
        if (patch.partnerId) qs.set('customCalendarPartnerId', patch.partnerId);
        else qs.delete('customCalendarPartnerId');
      }
      const nextSearch = qs.toString();
      navigate(
        { pathname: location.pathname, search: nextSearch ? `?${nextSearch}` : '', hash: location.hash },
        { replace: true },
      );
    },
    [location.pathname, location.search, location.hash, navigate],
  );

  const setActiveRegionCalendarId = useCallback(
    (id: string | null) => patchCustomCalendarSearch({ regionId: id }),
    [patchCustomCalendarSearch],
  );

  const setActiveCompanyCalendarId = useCallback(
    (id: string | null) => patchCustomCalendarSearch({ companyId: id }),
    [patchCustomCalendarSearch],
  );

  const setActivePartnerCalendarId = useCallback(
    (id: string | null) => patchCustomCalendarSearch({ partnerId: id }),
    [patchCustomCalendarSearch],
  );

  const selectCustomCalendarTab = useCallback(
    (cal: UserCustomCalendarItem | null) => {
      if (!cal) {
        patchCustomCalendarSearch({ regionId: null, companyId: null, partnerId: null });
        return;
      }
      const row = customCalendarTabRow(cal);
      patchCustomCalendarSearch({
        regionId: row === 'region' ? cal.id : null,
        companyId: row === 'company' ? cal.id : null,
        partnerId: row === 'partner' ? cal.id : null,
      });
    },
    [patchCustomCalendarSearch],
  );

  const filteredItems = useMemo(
    () =>
      filterItemsByCustomCalendars(
        items,
        activeRegionCalendar,
        activeCompanyCalendar,
        customCalendars,
        activePartnerCalendar,
      ),
    [items, activeRegionCalendar, activeCompanyCalendar, activePartnerCalendar, customCalendars],
  );

  const itemsByDate = useMemo(() => groupScheduleItemsByKstDate(items), [items]);

  const byDate = groupScheduleItemsByKstDate(
    filteredItems.map((it) => {
      const moved = movedCalendarOfInquiry(it.id, customCalendars);
      return moved ? { ...it, movedToCalendarName: moved.name } : it;
    }),
  );

  const regionalSlotStatsByDate = useMemo(() => {
    if (!activeRegionCalendar || zoneLeaderIds.size === 0) return null;
    if (!activeServiceZoneId && activeCalendarLeaderIds.size === 0) return null;
    const map = new Map<
      string,
      NonNullable<ReturnType<typeof computeRegionalDaySlotStats>>
    >();
    for (const key of Object.keys(byDate)) {
      const rs = computeRegionalDaySlotStats(
        byDate[key] ?? [],
        stats[key],
        zoneLeaderIds,
        activeRegionCalendar,
      );
      if (rs) map.set(key, rs);
    }
    for (const key of Object.keys(stats)) {
      if (map.has(key)) continue;
      const rs = computeRegionalDaySlotStats([], stats[key], zoneLeaderIds, activeRegionCalendar);
      if (rs) map.set(key, rs);
    }
    return map;
  }, [activeServiceZoneId, activeCalendarLeaderIds, activeRegionCalendar, zoneLeaderIds, byDate, stats]);

  /** 날짜 상세 — 담당 팀장이 정해진 지역 캘린더에서는 그 팀장만 */
  const dayLeaderScope = activeRegionCalendar && zoneLeaderIds.size > 0 ? zoneLeaderIds : null;
  const selectedDayStats = useMemo(() => {
    const raw = selectedDate ? stats[selectedDate] : undefined;
    if (!raw || !selectedDate || !dayLeaderScope) return raw;
    return scopeDayStatsToLeaders(
      raw,
      dayLeaderScope,
      new Map(teamLeadersWithZones.map((t) => [t.id, t.name])),
      regionalSlotStatsByDate?.get(selectedDate),
    );
  }, [selectedDate, stats, dayLeaderScope, teamLeadersWithZones, regionalSlotStatsByDate]);
  /** 인원·슬롯 상세 표 — 이 캘린더 접수 + 담당 팀장이 다른 지역에서 맡은 일(비어 있음으로 잘못 보이지 않게) */
  const selectedDayBoardItems = (() => {
    if (!selectedDate) return [];
    const own = byDate[selectedDate] ?? [];
    if (!dayLeaderScope) return own;
    const seen = new Set(own.map((i) => i.id));
    return [
      ...own,
      ...(itemsByDate[selectedDate] ?? []).filter(
        (i) => !seen.has(i.id) && (i.assignments ?? []).some((a) => dayLeaderScope.has(a.teamLeader.id)),
      ),
    ];
  })();

  /** 이번 달 전체(캘린더 필터 무관) — 팀장별 예약일당 슬롯별 배정 건수(회색 강조 UI) */
  const leaderMorningAssignmentCountsByDate = useMemo(
    () => buildLeaderMorningAssignmentCounts(items),
    [items],
  );
  const leaderAfternoonAssignmentCountsByDate = useMemo(
    () => buildLeaderAfternoonAssignmentCounts(items),
    [items],
  );
  const selectedDaySlotLeaderCounts = useMemo(() => {
    if (!selectedDate) return null;
    const dayItems = itemsByDate[selectedDate] ?? [];
    return buildLeaderSlotAssignmentCountMapsForDayItems(dayItems);
  }, [itemsByDate, selectedDate]);
  const leaderMorningAssignmentCountsForSelectedDate = selectedDaySlotLeaderCounts?.morning;
  const leaderAfternoonAssignmentCountsForSelectedDate = selectedDaySlotLeaderCounts?.afternoon;
  const detailLeaderMorningAssignmentCounts = useMemo(() => {
    if (!detailItem?.preferredDate) return undefined;
    const ymd = formatPreferredDateInputYmd(detailItem.preferredDate);
    if (!ymd) return undefined;
    return leaderMorningAssignmentCountsByDate.get(ymd);
  }, [detailItem?.preferredDate, leaderMorningAssignmentCountsByDate]);
  const detailLeaderAfternoonAssignmentCounts = useMemo(() => {
    if (!detailItem?.preferredDate) return undefined;
    const ymd = formatPreferredDateInputYmd(detailItem.preferredDate);
    if (!ymd) return undefined;
    return leaderAfternoonAssignmentCountsByDate.get(ymd);
  }, [detailItem?.preferredDate, leaderAfternoonAssignmentCountsByDate]);

  /**
   * 전체 보기일 때, 각 날짜 칸 하단에 보여줄 사용자 정의 캘린더(지역·업체·파트너)별 건수.
   * - 활성 필터가 걸려 있으면 이미 필터링된 상태이므로 표시하지 않는다.
   * - 키: YMD(preferredDate 기준) → [{ calendarId, count, colorKey, name }]
   */
  const regionCountsByDate = useMemo(() => {
    const map = new Map<
      string,
      Array<{ id: string; name: string; colorKey: string; regions: string[]; count: number }>
    >();
    if (hasActiveCustomCalendarFilter(activeRegionCalendar, activeCompanyCalendar, activePartnerCalendar)) return map;
    if (customCalendars.length === 0) return map;

    for (const it of items) {
      if (!it.preferredDate || !isActiveScheduleItem(it)) continue;
      const key = formatPreferredDateInputYmd(it.preferredDate);
      if (!key) continue;
      for (const cal of customCalendars) {
        if (cal.isolateFromGlobal) continue;
        if (!matchesCustomCalendarFilter(it, cal)) continue;
        // 순수 지역 배지 — 파트너·타업체·정보공유 인계 건 제외 (지역 탭과 동일)
        if (
          isPureRegionCalendar(cal) &&
          !inquiryBelongsOnRegionalCalendar(it) &&
          !(cal.pinnedInquiryIds ?? []).includes(it.id)
        ) {
          continue;
        }
        if (
          cal.hideAssignedInRegionBadge &&
          isPureRegionCalendar(cal) &&
          inquiryHasTeamLeaderAssignment(it)
        ) {
          continue;
        }
        const arr = map.get(key) ?? [];
        const idx = arr.findIndex((x) => x.id === cal.id);
        if (idx >= 0) {
          arr[idx] = { ...arr[idx], count: arr[idx].count + 1 };
        } else {
          arr.push({
            id: cal.id,
            name: cal.name,
            colorKey: cal.colorKey,
            regions: cal.regions,
            count: 1,
          });
        }
        map.set(key, arr);
      }
    }
    // customCalendars의 표시 순서 유지
    for (const [k, arr] of map) {
      arr.sort(
        (a, b) =>
          customCalendars.findIndex((c) => c.id === a.id) -
          customCalendars.findIndex((c) => c.id === b.id)
      );
      map.set(k, arr);
    }
    return map;
  }, [items, customCalendars, activeRegionCalendar, activeCompanyCalendar, activePartnerCalendar]);

  const activeCustomCalendars = useMemo(
    () =>
      [activeRegionCalendar, activeCompanyCalendar, activePartnerCalendar].filter(
        (cal): cal is UserCustomCalendarItem => cal != null,
      ),
    [activeRegionCalendar, activeCompanyCalendar, activePartnerCalendar],
  );

  /** 이번 달에 팀장 슬롯(오전·오후)이 마이너스인 날짜 — 일정 초과 빠르게 파악용 */
  const leaderSlotDeficitKeysInMonth = useMemo(() => {
    const last = new Date(year, month, 0).getDate();
    const keys: string[] = [];
    for (let day = 1; day <= last; day++) {
      const key = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const s = stats[key];
      if (!s || isFullDayClosure(s)) continue;
      const regional = regionalSlotStatsByDate?.get(key);
      const am = regional?.assignableMorning ?? s.assignableMorning ?? 0;
      const pm = regional?.assignableAfternoonSlot ?? s.assignableAfternoonSlot ?? 0;
      if (am < 0 || pm < 0) keys.push(key);
    }
    return keys.sort((a, b) => a.localeCompare(b));
  }, [stats, year, month, regionalSlotStatsByDate]);

  const usedCustomCalendarColors = useMemo(
    () => customCalendars.map((c) => c.colorKey),
    [customCalendars]
  );

  const handleSaveCustomCalendarOrder = useCallback(
    async (ids: string[]) => {
      if (!token) return;
      setCustomCalendars(await saveUserCustomCalendarOrder(token, ids));
    },
    [token],
  );

  const openEditCustomCalendar = useCallback((cal: UserCustomCalendarItem) => {
    setCustomCalendarCreateFocus(
      isPartnerTabCalendar(cal) ? 'partner' : isCompanyTabCalendar(cal) ? 'company' : 'region',
    );
    setCustomCalendarEditing(cal);
    setCustomCalendarModalOpen(true);
  }, []);

  async function handleSubmitCustomCalendar(values: {
    name: string;
    regions: string[];
    externalCompanyIds: string[];
    partnerTenantIds: string[];
    isolateFromGlobal: boolean;
    hideAssignedInRegionBadge: boolean;
    colorKey: string;
    serviceZoneId: string | null;
    leaderIds: string[];
    leaderZoneIds: string[];
  }) {
    if (!token) return;
    if (customCalendarEditing) {
      await updateUserCustomCalendar(token, customCalendarEditing.id, values);
    } else {
      const created = await createUserCustomCalendar(token, values);
      await fetchCustomCalendars();
      const row = customCalendarTabRow(created);
      if (row === 'company') setActiveCompanyCalendarId(created.id);
      else if (row === 'partner') setActivePartnerCalendarId(created.id);
      else if (row === 'region') setActiveRegionCalendarId(created.id);
      return;
    }
    await fetchCustomCalendars();
  }

  async function handleConfirmDeleteCustomCalendar(password: string) {
    if (!token || !customCalendarDeleting) return;
    await deleteUserCustomCalendar(token, customCalendarDeleting.id, password);
    // 삭제한 캘린더가 현재 활성이면 전체로 복귀
    if (activeRegionCalendarId === customCalendarDeleting.id) {
      setActiveRegionCalendarId(null);
    }
    if (activeCompanyCalendarId === customCalendarDeleting.id) {
      setActiveCompanyCalendarId(null);
    }
    if (activePartnerCalendarId === customCalendarDeleting.id) {
      setActivePartnerCalendarId(null);
    }
    setCustomCalendarDeleting(null);
    await fetchCustomCalendars();
  }

  const calendarDays = getCalendarDays(year, month);
  const monthOptions = Array.from({ length: 12 }, (_, i) => i + 1);
  const yearOptions = Array.from({ length: 5 }, (_, i) => now.getFullYear() - 2 + i);

  const goPrevMonth = () => {
    if (month <= 1) {
      setYear((y) => y - 1);
      setMonth(12);
    } else {
      setMonth((m) => m - 1);
    }
  };
  const goNextMonth = () => {
    if (month >= 12) {
      setYear((y) => y + 1);
      setMonth(1);
    } else {
      setMonth((m) => m + 1);
    }
  };

  const calendarSwipeEnabled = () =>
    typeof window !== 'undefined' && window.matchMedia('(max-width: 1023px)').matches;

  const onCalendarSwipeTouchStart = (e: React.TouchEvent) => {
    calendarSwipeSuppressClickRef.current = false;
    if (!calendarSwipeEnabled() || e.touches.length !== 1) {
      calendarSwipeTouchRef.current = null;
      return;
    }
    const p = e.touches[0];
    calendarSwipeTouchRef.current = {
      x: p.clientX,
      y: p.clientY,
      id: p.identifier,
    };
  };

  const onCalendarSwipeTouchEnd = (e: React.TouchEvent) => {
    const start = calendarSwipeTouchRef.current;
    calendarSwipeTouchRef.current = null;
    if (!calendarSwipeEnabled() || !start) return;
    const changed = Array.from(e.changedTouches);
    const t = changed.find((c) => c.identifier === start.id) ?? changed[0];
    if (!t) return;
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    const ax = Math.abs(dx);
    const ay = Math.abs(dy);
    const minPx = 52;
    if (ax < minPx || ax < ay * 1.15) return;
    /* 왼쪽으로 스와이프(dx<0) → 다음 달, 오른쪽(dx>0) → 전 달 */
    if (dx < 0) goNextMonth();
    else goPrevMonth();
    calendarSwipeSuppressClickRef.current = true;
  };

  const openAiDispatch = () => {
    navigate(
      `/admin/schedule/ai-dispatch?date=${
        selectedDate ?? new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' }).slice(0, 10)
      }`,
    );
  };

  const getDateKey = (d: number) => {
    const m = month < 10 ? `0${month}` : `${month}`;
    const day = d < 10 ? `0${d}` : `${d}`;
    return `${year}-${m}-${day}`;
  };

  return (
    <ScheduleListDisplayContext.Provider value={scheduleListDisplay}>
    <div className="flex flex-col gap-2 lg:gap-3 min-w-0">
      <StaffWorkflowGuideBar surface="schedule" />
      <div className="flex flex-col gap-1 lg:flex-row lg:items-end lg:justify-between lg:gap-4">
        <div className="hidden lg:flex items-center gap-1.5 shrink-0">
          <PageTitleWithFavorite label="스케쥴">
            <h1 className="text-fluid-lg font-semibold text-slate-900 tracking-tight">스케쥴</h1>
          </PageTitleWithFavorite>
          <ScheduleHelpTrigger className="shrink-0" onClick={() => setScheduleHelpOpen(true)} />
        </div>
        <div className="flex flex-wrap items-center gap-1 lg:gap-2 min-w-0 w-full lg:w-auto lg:justify-end">
          <div className="flex lg:hidden items-center gap-1.5 min-w-0 shrink mr-0.5">
            <ScheduleCustomCalendarMobileMenuButton
              placement="inline"
              onClick={() => setCustomCalendarMenuOpen(true)}
              hasActiveFilter={hasActiveCustomCalendarFilter(
                activeRegionCalendar,
                activeCompanyCalendar,
                activePartnerCalendar,
              )}
            />
            <PageTitleWithFavorite label="스케쥴" compact>
              <h1 className="text-fluid-base font-semibold text-slate-900 tracking-tight leading-none truncate">
                스케쥴
              </h1>
            </PageTitleWithFavorite>
            <ScheduleHelpTrigger
              className="shrink-0 scale-90 origin-left"
              onClick={() => setScheduleHelpOpen(true)}
            />
          </div>
            <InquiryQuickPasteTriggerButton
              size="compact"
              className="hidden lg:inline-flex shrink-0 lg:min-w-[9rem]"
              onClick={() => setQuickPasteOpen(true)}
            />
            {aiDispatchOn ? (
              <AiDispatchLaunchButton
                size="compact"
                mark
                tone="dark"
                className="hidden lg:inline-flex lg:min-w-[9rem]"
                onClick={openAiDispatch}
              >
                팀장배정
              </AiDispatchLaunchButton>
            ) : null}
          <div className="inline-flex h-8 items-stretch rounded-md border border-slate-200 bg-white shadow-sm overflow-hidden lg:h-auto lg:rounded-lg shrink-0">
            <button
              type="button"
              onClick={goPrevMonth}
              className="px-1.5 text-slate-600 hover:bg-slate-50 hover:text-slate-900 border-r border-slate-200 lg:px-2.5 lg:py-2 touch-manipulation"
              aria-label="이전 달"
            >
              <ChevronLeftIcon className="w-4 h-4 lg:w-5 lg:h-5" />
            </button>
            <button
              type="button"
              onClick={goNextMonth}
              className="px-1.5 text-slate-600 hover:bg-slate-50 hover:text-slate-900 lg:px-2.5 lg:py-2 touch-manipulation"
              aria-label="다음 달"
            >
              <ChevronRightIcon className="w-4 h-4 lg:w-5 lg:h-5" />
            </button>
          </div>
          <select
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
            className="h-8 min-w-0 w-[4.5rem] shrink-0 px-1.5 py-0 border border-slate-200 rounded-md text-[12px] leading-none bg-white text-slate-800 shadow-sm focus:outline-none focus:ring-2 focus:ring-slate-300/80 lg:h-auto lg:w-auto lg:px-3 lg:py-2 lg:rounded-lg lg:text-fluid-sm"
          >
            {yearOptions.map((y) => (
              <option key={y} value={y}>
                {y}년
              </option>
            ))}
          </select>
          <select
            value={month}
            onChange={(e) => setMonth(Number(e.target.value))}
            className="h-8 min-w-0 w-[3.25rem] shrink-0 px-1.5 py-0 border border-slate-200 rounded-md text-[12px] leading-none bg-white text-slate-800 shadow-sm focus:outline-none focus:ring-2 focus:ring-slate-300/80 lg:h-auto lg:min-w-[5.5rem] lg:w-auto lg:px-3 lg:py-2 lg:rounded-lg lg:text-fluid-sm"
          >
            {monthOptions.map((m) => (
              <option key={m} value={m}>
                {m}월
              </option>
            ))}
          </select>
        </div>
      </div>

      {loadError && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-fluid-sm text-red-700">{loadError}</div>
      )}
      {/* 범례·안내 — 모바일: 접기 카드 / PC: 캘린더 왼쪽 세로 박스 */}
      {token && (meRole === 'ADMIN' || meRole === 'MARKETER') ? (
        <div className="lg:hidden mb-2">
          <ScheduleStaffNoticeBoardPanel
            token={token}
            canEdit={canEditStaffMemo}
            canResize={meRole === 'ADMIN'}
          />
        </div>
      ) : null}
      <div className="lg:hidden rounded-lg border border-slate-200 bg-slate-50/80 overflow-hidden divide-y divide-slate-200/70 shadow-sm">
          <MobileCollapsePanel title="범례 · 기호" compact className="border-0 bg-transparent shadow-none">
            <ScheduleLegendItems compact />
          </MobileCollapsePanel>
          {leaderSlotDeficitKeysInMonth.length > 0 ? (
            <MobileCollapsePanel
              compact
              title="팀장 슬롯 초과"
              titleExtra={
                <span className="rounded-full bg-rose-200 px-1.5 py-px text-[11px] font-bold tabular-nums text-rose-900">
                  {leaderSlotDeficitKeysInMonth.length}일
                </span>
              }
              className="border-0 bg-rose-50/90 text-rose-950 shadow-none"
              bodyClassName="px-2.5 pb-2 pt-0 text-[11px] leading-snug"
            >
              오전·오후 잔여(TO)가 마이너스인 날입니다. 접수를 다른 날짜로 옮기거나 배정을 조정해 주세요.{' '}
              <button
                type="button"
                className="font-medium text-rose-900 underline underline-offset-2 hover:text-rose-950"
                onClick={() => {
                  const first = leaderSlotDeficitKeysInMonth[0];
                  if (first) setSelectedDate(first);
                }}
              >
                첫 해당일로 선택
              </button>
            </MobileCollapsePanel>
          ) : null}
          <MobileCollapsePanel
            compact
            title="캘린더 셀 표시"
            className="border-0 bg-white shadow-none text-[11px] leading-snug text-slate-600"
            bodyClassName="px-2 pb-1.5 pt-0"
          >
            <div className="flex flex-wrap gap-x-2.5 gap-y-0.5">
              <span>
                <span className="font-semibold text-amber-900">오전</span>·
                <span className="font-semibold text-sky-900">오후</span> 숫자 = 잔여 슬롯
              </span>
              <span>👥 팀원 가용</span>
              {skOpsUi ? (
                <span className="inline-flex items-center gap-1 font-semibold text-slate-800">
                  <img
                    src="/assets/custom/skcleantec/taegeuk-unassigned.png"
                    alt=""
                    className="h-4 w-4 object-contain ring-1 ring-red-300/80 rounded-full"
                    aria-hidden
                  />
                  {oneRoomLabel}
                  <span className="font-normal text-slate-600">(미배정·타업체 이관 제외)</span>
                </span>
              ) : null}
              {skOpsUi ? (
                <span className="inline-flex items-center gap-1 font-semibold text-amber-900">
                  <span
                    className="inline-flex h-4 w-4 items-center justify-center rounded-sm bg-amber-100 text-[9px] font-extrabold ring-1 ring-amber-400/80"
                    aria-hidden
                  >
                    40
                  </span>
                  40평+
                  <span className="font-normal text-slate-600">(팀원 배정 미완)</span>
                </span>
              ) : null}
              <span className="font-semibold text-red-600">⚠️ 미배정</span>
              <span className="text-violet-700">⚡ 사이(미배정)</span>
              <span className="inline-flex items-center gap-1">
                <span className="h-1.5 w-1.5 rounded-full bg-rose-500" aria-hidden />
                미제출
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-1.5 w-1.5 rounded-full bg-amber-400" aria-hidden />
                보류
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-1.5 w-1.5 rounded-full bg-slate-400" aria-hidden />
                취소
              </span>
            </div>
          </MobileCollapsePanel>
        </div>

      <div className="lg:grid lg:grid-cols-[minmax(210px,260px)_minmax(0,1fr)] lg:gap-3 lg:items-start">
        <aside className="hidden lg:flex lg:flex-col lg:gap-2 lg:min-w-0">
          {token && (meRole === 'ADMIN' || meRole === 'MARKETER') ? (
            <ScheduleStaffNoticeBoardPanel
              token={token}
              canEdit={canEditStaffMemo}
              canResize={meRole === 'ADMIN'}
            />
          ) : null}
          <div className="rounded-xl border border-slate-200 bg-white p-3">
            <p className="mb-2 text-fluid-sm font-bold leading-tight text-slate-900">표시 안내</p>
            <ScheduleLegendItems compact />
          </div>
          {leaderSlotDeficitKeysInMonth.length > 0 ? (
            <div
              role="status"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-fluid-xs leading-snug text-rose-950 shadow-sm"
            >
              <span className="font-semibold">팀장 슬롯 초과</span>
              <p className="mt-1 whitespace-nowrap truncate text-[12px]">
                이번 달{' '}
                <strong className="tabular-nums">{leaderSlotDeficitKeysInMonth.length}</strong>일 · 오전·오후
                잔여(TO) 마이너스
              </p>
              <p className="mt-1 text-[12px] font-medium tabular-nums text-rose-900">
                {leaderSlotDeficitKeysInMonth.map((key, index) => {
                  const day = Number(key.split('-')[2]);
                  return (
                    <span key={key}>
                      {index > 0 ? <span className="text-rose-700/70">/</span> : null}
                      <button
                        type="button"
                        className="underline underline-offset-2 hover:text-rose-950"
                        onClick={() => setSelectedDate(key)}
                        title={formatDateCompactWithWeekday(key)}
                      >
                        {day}일
                      </button>
                    </span>
                  );
                })}
              </p>
            </div>
          ) : null}
          {token ? (
            <ScheduleInquirySearchPanel
              token={token}
              onPick={(item) => void openScheduleInquiryById(item.id)}
            />
          ) : null}
          {(regionCalendars.length > 0 || companyCalendars.length > 0 || canManageCustomCalendar) ? (
            <ScheduleCustomCalendarSidebar
              regionCalendars={regionCalendars}
              companyCalendars={companyCalendars}
              partnerCalendars={partnerCalendars}
              activeRegionCalendarId={activeRegionCalendarId}
              activeCompanyCalendarId={activeCompanyCalendarId}
              activePartnerCalendarId={activePartnerCalendarId}
              activeRegionCalendar={activeRegionCalendar}
              activeCompanyCalendar={activeCompanyCalendar}
              activePartnerCalendar={activePartnerCalendar}
              onSelectRegion={setActiveRegionCalendarId}
              onSelectCompany={setActiveCompanyCalendarId}
              onSelectPartner={setActivePartnerCalendarId}
              onAddRegion={() => {
                setCustomCalendarCreateFocus('region');
                setCustomCalendarEditing(null);
                setCustomCalendarModalOpen(true);
              }}
              onAddCompany={() => {
                setCustomCalendarCreateFocus('company');
                setCustomCalendarEditing(null);
                setCustomCalendarModalOpen(true);
              }}
              onAddPartner={() => {
                setCustomCalendarCreateFocus('partner');
                setCustomCalendarEditing(null);
                setCustomCalendarModalOpen(true);
              }}
              onEditCalendar={canManageCustomCalendar ? openEditCustomCalendar : undefined}
              onSaveOrder={canManageCustomCalendar ? handleSaveCustomCalendarOrder : undefined}
              canManage={canManageCustomCalendar}
              showPartnerRow={hasTenantExchange}
              externalCompanyNames={externalCompanyNameById}
              partnerTenantNames={partnerTenantNameById}
            />
          ) : null}
        </aside>

        <div className="min-w-0 flex flex-col gap-2 lg:gap-5">

          {/* 모바일: 캘린더 바로 위 — AI는 PC처럼 강조, 일반·발주는 보조 */}
          <div className="lg:hidden flex items-stretch gap-1">
              <InquiryQuickPasteTriggerButton
                size="row"
                onClick={() => setQuickPasteOpen(true)}
              />
            {aiDispatchOn ? (
              <AiDispatchLaunchButton size="row" mark tone="dark" onClick={openAiDispatch}>
                팀장배정
              </AiDispatchLaunchButton>
            ) : null}
            <button
              type="button"
              onClick={() => setCreateInquiryModalDate(selectedDate ?? kstTodayYmd())}
              className="min-w-0 flex-1 rounded-md border border-sky-300 bg-sky-50 px-1.5 py-1 text-center text-fluid-2xs font-medium leading-tight text-sky-950 shadow-sm touch-manipulation active:bg-sky-100 min-h-9"
            >
              일반등록
            </button>
            <button
              type="button"
              onClick={() => setOrderIssueOpen(true)}
              className="min-w-0 flex-1 rounded-md border border-amber-300 bg-amber-50 px-1.5 py-1 text-center text-fluid-2xs font-medium leading-tight text-amber-950 shadow-sm touch-manipulation active:bg-amber-100 min-h-9"
            >
              발주서발급
            </button>
          </div>

          {/* 캘린더 + 탭 (통합 카드) */}
          <div
            className={
              customCalendars.length > 0
                ? 'brand-board overflow-hidden rounded-xl border border-slate-200 shadow-sm'
                : undefined
            }
          >
            {customCalendars.length > 0 ? (
              <div className="flex items-end overflow-x-auto [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden bg-slate-100 px-1 pt-1 gap-0.5">
                <button
                  type="button"
                  onClick={() => selectCustomCalendarTab(null)}
                  className={`shrink-0 rounded-t-md border px-1.5 sm:px-2 py-0.5 text-[11px] font-medium leading-tight transition-colors whitespace-nowrap ${
                    !activeRegionCalendar && !activeCompanyCalendar && !activePartnerCalendar
                      ? 'relative z-10 -mb-px border-slate-200 border-b-white bg-white text-slate-900'
                      : 'border-transparent border-b-slate-200 bg-slate-100 text-slate-500 hover:bg-slate-50'
                  }`}
                >
                  전체
                </button>
                {customCalendars.map((cal) => {
                  const isActive =
                    activeRegionCalendarId === cal.id ||
                    activeCompanyCalendarId === cal.id ||
                    activePartnerCalendarId === cal.id;
                  const tokens = customCalendarColorTokens(cal.colorKey);
                  return (
                    <button
                      key={cal.id}
                      type="button"
                      title={cal.name}
                      onClick={() => selectCustomCalendarTab(cal)}
                      className={`shrink-0 rounded-t-md border px-1.5 sm:px-2 py-0.5 text-[11px] font-medium leading-tight transition-colors whitespace-nowrap ${
                        isActive
                          ? `${tokens.tabActive} relative z-10 -mb-px border-b-transparent`
                          : `${tokens.tabIdle} border-transparent border-b-slate-200`
                      }`}
                    >
                      <span className="sm:hidden">{cal.name.length > 2 ? cal.name.slice(0, 2) : cal.name}</span>
                      <span className="hidden sm:inline">{cal.name.length > 4 ? cal.name.slice(0, 4) : cal.name}</span>
                    </button>
                  );
                })}
              </div>
            ) : null}

          {/* 달력 그리드 — gap-px로 격자선 정리 (모바일: 왼쪽 스와이프 다음 달·오른쪽 전 달) */}
          <div className="relative">
            {loading && items.length === 0 ? (
              <div
                className="absolute inset-0 z-10 flex items-center justify-center rounded-xl bg-white/80 backdrop-blur-[1px]"
                aria-live="polite"
              >
                <span className="text-fluid-sm text-slate-500">일정 불러오는 중…</span>
              </div>
            ) : showingCached || statsLoading ? (
              /* 떠 있는 작은 표시 — 달력이 아래로 밀렸다 올라오지 않게 */
              <div className="pointer-events-none absolute inset-x-0 top-1 z-10 flex justify-center" aria-live="polite">
                <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-medium text-amber-900 shadow-sm">
                  {waitingPick
                    ? '최신 내용으로 여는 중…'
                    : showingCached
                      ? '최신 일정 확인 중…'
                      : '남은 자리 확인 중…'}
                </span>
              </div>
            ) : null}
            <div
              className={`bg-slate-200/90 p-px overflow-hidden max-lg:[touch-action:pan-y] ${
                customCalendars.length > 0 ? '' : 'brand-board rounded-xl border border-slate-200 shadow-sm'
              } ${loading && items.length > 0 ? 'opacity-70 pointer-events-none' : ''}`}
            onTouchStart={onCalendarSwipeTouchStart}
            onTouchEnd={onCalendarSwipeTouchEnd}
            onTouchCancel={() => {
              calendarSwipeTouchRef.current = null;
            }}
          >
            <div className="grid grid-cols-7 gap-px bg-slate-200/90 text-left [word-break:keep-all]">
              {WEEKDAYS.map((w, wi) => (
                <div
                  key={w}
                  className={`py-1.5 px-1 sm:py-2.5 sm:px-2.5 brand-weekday text-center text-calendar-xs font-semibold tracking-tight sm:tracking-wide bg-slate-100 min-w-0 ${
                    wi === 0 ? 'text-rose-600' : wi === 6 ? 'text-slate-600' : 'text-slate-600'
                  }`}
                >
                  {w}
                </div>
              ))}
              {calendarDays.map((d, i) => {
                if (d === null) {
                  return (
                    <div
                      key={`empty-${i}`}
                      className="min-h-[clamp(5.25rem,2.75rem+14vmin,8rem)] min-w-0 bg-slate-50/90"
                    />
                  );
                }
                const key = getDateKey(d);
                const dayItems = byDate[key] || [];
                const activeScheduleItems = dayItems.filter(
                  (it) => it.status !== 'CANCELLED' && it.status !== 'ON_HOLD'
                );
                const pendingDayCount = dayItems.filter(
                  (it) =>
                    it.status === 'PENDING' ||
                    it.status === 'DEPOSIT_COMPLETED' ||
                    it.status === 'ORDER_FORM_PENDING'
                ).length;
                const onHoldDayCount = dayItems.filter((it) => it.status === 'ON_HOLD').length;
                const cancelledDayCount = dayItems.filter((it) => it.status === 'CANCELLED').length;
                const dayStats = stats[key];
                const regionalStats = regionalSlotStatsByDate?.get(key);
                const globalMorningRem = dayStats?.assignableMorning ?? 0;
                const globalAfternoonRem = dayStats?.assignableAfternoonSlot ?? 0;
                const morningRem = regionalStats?.assignableMorning ?? globalMorningRem;
                const afternoonRem = regionalStats?.assignableAfternoonSlot ?? globalAfternoonRem;
                /** 담당 팀장을 고른 캘린더 — 자리·마감을 이 캘린더 기준으로만 본다 */
                const calendarCapMode = activeCalendarLeaderIds.size > 0 && Boolean(regionalStats);
                const regionalToLabel = calendarCapMode
                  ? '담당 팀장 기준 · '
                  : activeServiceZoneName
                    ? `${activeServiceZoneName} 권역 · `
                    : '';
                const sideOrderCount = dayStats?.sideCleaningOrderCount ?? 0;
                const sideUnconfirmed = dayStats?.sideCleaningUnconfirmedCount ?? 0;
                const coordinationOrderCount = dayStats?.coordinationOrderCount ?? 0;
                const coordinationUnconfirmed = dayStats?.coordinationUnconfirmedCount ?? 0;
                const workingCount = dayStats?.workingCount ?? 0;
                const unassignedCount = activeScheduleItems.filter(inquiryCountsAsUnassignedOwn).length;
                const skOneRoomTaegeuk = shouldShowSkOneRoomTaegeuk(activeScheduleItems);
                const skLargeAreaIndicator = shouldShowSkLargeAreaCalendarIndicator(activeScheduleItems);
                const isSelected = selectedDate === key;
                const isSaturday = i % 7 === 6;
                const isSunday = i % 7 === 0;
                const isHoliday = isPublicHoliday(year, month, d);
                const sonDay = isSonEomneungNal(year, month, d);
                const today = isTodayYmd(year, month, d);
                const hasEmptySlots =
                  workingCount > 0 &&
                  (unassignedCount > 0 ||
                    morningRem > 0 ||
                    afternoonRem > 0 ||
                    sideUnconfirmed > 0 ||
                    coordinationUnconfirmed > 0);
                const leaderSlotDeficit =
                  Boolean(dayStats) &&
                  !isFullDayClosure(dayStats) &&
                  (morningRem < 0 || afternoonRem < 0);
                const hasEmptySlotsOrDeficit =
                  hasEmptySlots || leaderSlotDeficit;
                const isSlotFull = calendarCapMode
                  ? Boolean(dayStats && isFullDayClosure(dayStats)) ||
                    (!leaderSlotDeficit && morningRem <= 0 && afternoonRem <= 0)
                  : Boolean(dayStats && isFullDayClosure(dayStats)) ||
                    (!leaderSlotDeficit && workingCount > 0 && morningRem === 0 && afternoonRem === 0);
                /** 담당 팀장 캘린더 — 한쪽만 찼을 때 */
                const halfFullLabel =
                  calendarCapMode && !isSlotFull && !leaderSlotDeficit
                    ? morningRem <= 0
                      ? '오전 마감'
                      : afternoonRem <= 0
                        ? '오후 마감'
                        : null
                    : null;
                const weekdayColor =
                  isHoliday || isSunday ? 'text-rose-600' : isSaturday ? 'text-slate-600' : 'text-slate-500';
                const dateAndWeekdayRow = (
                  <div className="flex w-full items-center justify-between min-w-0">
                    <span
                      title={sonDay ? SON_EOMNEUNG_NAL_HELP : undefined}
                      className="inline-flex items-center gap-0.5 shrink-0 min-w-0"
                    >
                      <span
                        className={
                          today
                            ? sonDay
                              ? 'inline-flex h-5 w-5 sm:h-6 sm:w-6 shrink-0 items-center justify-center rounded-full bg-teal-700 text-calendar-xs font-bold text-white shadow-sm tabular-nums ring-1 ring-teal-500/90'
                              : 'inline-flex h-5 w-5 sm:h-6 sm:w-6 shrink-0 items-center justify-center rounded-full bg-slate-900 text-calendar-xs font-bold text-white shadow-sm tabular-nums'
                            : sonDay
                              ? 'text-calendar-xs font-extrabold tabular-nums text-teal-700'
                              : 'text-calendar-xs font-bold tabular-nums text-slate-950'
                        }
                      >
                        {d}
                      </span>
                      {sonDay ? <SonEomneungNalIcon /> : null}
                    </span>
                    <span className={`text-[11px] font-semibold leading-none shrink-0 ${weekdayColor}`}>
                      {weekdayKoFromYmd(year, month, d)}
                    </span>
                  </div>
                );
                const customCalChips = (() => {
                  if (activeCustomCalendars.length > 0) {
                    const total = activeScheduleItems.length;
                    if (total <= 0) return null;
                    return activeCustomCalendars.map((cal) => {
                      const t = customCalendarColorTokens(cal.colorKey);
                      return (
                        <span
                          key={cal.id}
                          className={`inline-flex w-full max-sm:justify-center items-center gap-0.5 rounded px-1 py-px text-[9px] sm:text-[11px] font-semibold leading-none tabular-nums sm:w-auto sm:shrink-0 ${t.badge}`}
                          title={`${cal.name} — ${total}건`}
                        >
                          <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${t.dot}`} />
                          <span className="sm:hidden max-w-[1.75rem] truncate">{cal.name.slice(0, 2)}</span>
                          <span className="hidden sm:inline max-w-[3.5rem] truncate">{cal.name}</span>
                          <span className="font-bold">{total}</span>
                        </span>
                      );
                    });
                  }
                  const regionBadges = regionCountsByDate.get(key);
                  if (!regionBadges || regionBadges.length === 0) return null;
                  return regionBadges.map((b) => {
                    const t = customCalendarColorTokens(b.colorKey);
                    return (
                      <span
                        key={b.id}
                        className={`inline-flex w-full max-sm:justify-center items-center gap-0.5 rounded px-1 py-px text-[9px] sm:text-[11px] font-semibold leading-none tabular-nums sm:w-auto sm:shrink-0 ${t.badge}`}
                        title={`${b.name} · ${b.regions?.join(', ') ?? ''} — ${b.count}건`}
                      >
                        <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${t.dot}`} />
                        <span className="sm:hidden max-w-[1.75rem] truncate">{b.name.slice(0, 2)}</span>
                        <span className="hidden sm:inline max-w-[3.5rem] truncate">{b.name}</span>
                        <span className="font-bold">{b.count}</span>
                      </span>
                    );
                  });
                })();
                const pendingAccent = pendingDayCount > 0 && !isSelected;
                const onHoldAccent = onHoldDayCount > 0 && !isSelected;
                const deficitAccent = leaderSlotDeficit && !isSelected;
                const emptyAccent =
                  !isSelected &&
                  hasEmptySlotsOrDeficit &&
                  pendingDayCount === 0 &&
                  onHoldDayCount === 0 &&
                  !leaderSlotDeficit;
                const cellBg = isSelected
                  ? 'glass-calendar-cell-selected z-[1]'
                  : leaderSlotDeficit
                    ? 'glass-calendar-cell-deficit shadow-sm shadow-red-500/5'
                    : isSlotFull
                      ? 'glass-calendar-cell-full'
                      : 'glass-calendar-cell';
                return (
                  <div
                    key={key}
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      if (calendarSwipeSuppressClickRef.current) {
                        calendarSwipeSuppressClickRef.current = false;
                        return;
                      }
                      setSelectedDate(isSelected ? null : key);
                    }}
                    onKeyDown={(ev) => {
                      if (ev.key === 'Enter' || ev.key === ' ') {
                        ev.preventDefault();
                        setSelectedDate(isSelected ? null : key);
                      }
                    }}
                    className={`min-h-[clamp(5.25rem,2.75rem+14vmin,8rem)] min-w-0 px-2 py-1.5 flex flex-col cursor-pointer relative overflow-hidden text-left rounded-xl max-lg:transition-none lg:transition-all lg:duration-200 ${
                      cellBg
                    } ${deficitAccent ? 'ring-2 ring-rose-500/80 ring-inset' : ''} ${
                      pendingAccent ? 'ring-1 ring-rose-300/80 ring-inset' : ''
                    } ${
                      onHoldAccent ? 'ring-1 ring-amber-400/85 ring-inset' : ''
                    } ${emptyAccent ? 'ring-1 ring-rose-200/50 ring-inset' : ''}`}
                  >
                    <div className="flex min-w-0 items-center justify-between gap-1 w-full">{dateAndWeekdayRow}</div>
                    <div className="mt-1.5 flex flex-col gap-1 min-w-0 flex-1 min-h-0 w-full">
                      {/* AM / PM 슬롯 — 모바일: 세로 2줄(잘림 방지) / sm+: 가로 캡슐 */}
                      <div className="flex w-full min-w-0 flex-col overflow-hidden rounded-md border border-slate-200/50 font-sans leading-none tabular-nums shrink-0 sm:inline-flex sm:flex-row">
                        <div
                          className={`flex min-w-0 flex-1 items-center justify-between gap-0.5 px-1 py-0.5 sm:px-1.5 sm:py-1 text-[8px] sm:text-[11px] font-bold ${
                            morningRem < 0
                              ? 'bg-rose-50 text-rose-700'
                              : isSlotFull
                                ? 'bg-slate-100 text-slate-400'
                                : 'bg-amber-50 text-amber-900'
                          }`}
                          title={
                            regionalStats
                              ? `${regionalToLabel}오전 잔여: ${morningRem} (전체 ${globalMorningRem})`
                              : `오전 잔여: ${morningRem}`
                          }
                        >
                          <span className="shrink-0 sm:hidden">오전</span>
                          <span className="hidden shrink-0 sm:inline">AM</span>
                          <span className="shrink-0">{morningRem}</span>
                        </div>
                        <div
                          className={`flex min-w-0 flex-1 items-center justify-between gap-0.5 border-t border-slate-200/50 px-1 py-0.5 sm:border-l sm:border-t-0 sm:px-1.5 sm:py-1 text-[8px] sm:text-[11px] font-bold ${
                            afternoonRem < 0
                              ? 'bg-rose-50 text-rose-700'
                              : isSlotFull
                                ? 'bg-slate-100 text-slate-400'
                                : 'bg-sky-50 text-sky-900'
                          }`}
                          title={
                            regionalStats
                              ? `${regionalToLabel}오후 잔여: ${afternoonRem} (전체 ${globalAfternoonRem})`
                              : `오후 잔여: ${afternoonRem}`
                          }
                        >
                          <span className="shrink-0 sm:hidden">오후</span>
                          <span className="hidden shrink-0 sm:inline">PM</span>
                          <span className="shrink-0">{afternoonRem}</span>
                        </div>
                      </div>

                      {/* 가용 팀원 수 */}
                      {dayStats && dayStats.crewRemaining != null && (
                        <div
                          className="flex items-center justify-center sm:justify-between text-[9px] sm:text-[11px] font-semibold text-slate-500 leading-none shrink-0"
                          title={`휴무 ${dayStats.crewDayOffCount ?? 0}명 · 잔여 ${dayStats.crewRemaining ?? 0}명 · 표준(2명) 접수 약 ${dayStats.additionalStandardJobsByCrew ?? 0}건 가능`}
                        >
                          <span className="flex items-center gap-0.5">
                            <span className="text-[9px] sm:text-[11px]" aria-hidden>
                              👥
                            </span>
                            <span className="sm:hidden">팀원</span>
                            <span className="hidden sm:inline">팀원가용</span>
                          </span>
                          <span className="tabular-nums font-bold text-slate-700 ml-0.5 sm:ml-0">
                            {dayStats.crewRemaining}
                          </span>
                        </div>
                      )}

                      {/* SK: 팀원 행 아래 — 태극기 + 자사 배정 원/투룸(정보공유·타업체 이관 제외) */}
                      {skOpsUi && skOneRoomTaegeuk.show ? (
                        <SkCleantecScheduleOneRoomIndicator
                          count={skOneRoomTaegeuk.count}
                          unassignedCount={skOneRoomTaegeuk.unassignedOneRoomCount}
                          oneRoomLabel={oneRoomLabel}
                        />
                      ) : null}

                      {skOpsUi && skLargeAreaIndicator.show ? (
                        <SkCleantecScheduleLargeAreaIndicator count={skLargeAreaIndicator.count} />
                      ) : null}

                      {/* 미배정 & 사이청소 */}
                      {unassignedCount > 0 && (
                        <div className="flex justify-center sm:justify-between items-center text-[9px] sm:text-[11px] font-bold text-red-600 leading-none shrink-0">
                          <span className="flex items-center gap-0.5">
                            <span aria-hidden>⚠️</span>
                            <span className="sm:hidden">미배</span>
                            <span className="hidden sm:inline">미배정</span>
                          </span>
                          <span className="tabular-nums ml-0.5 sm:ml-0">{unassignedCount}</span>
                        </div>
                      )}
                      {sideOrderCount > 0 && (
                        <div className="flex justify-center sm:justify-between items-center text-[9px] sm:text-[11px] font-semibold text-violet-700 leading-none shrink-0">
                          <span className="flex items-center gap-0.5">
                            <span className="text-[9px]" aria-hidden>
                              ⚡
                            </span>
                            <span className="sm:hidden">사이</span>
                            <span className="hidden sm:inline">사이청소</span>
                          </span>
                          <span className="tabular-nums font-bold ml-0.5 sm:ml-0">{sideOrderCount}</span>
                        </div>
                      )}
                      {coordinationOrderCount > 0 && (
                        <div className="flex justify-center sm:justify-between items-center text-[9px] sm:text-[11px] font-semibold text-teal-800 leading-none shrink-0 motion-safe:animate-pulse">
                          <span className="flex items-center gap-0.5">
                            <span className="text-[9px]" aria-hidden>
                              ◇
                            </span>
                            <span>조율</span>
                          </span>
                          <span className="tabular-nums font-bold ml-0.5 sm:ml-0">{coordinationOrderCount}</span>
                        </div>
                      )}
                    </div>

                    {/* 상태별 미니 도트 표시기 (대기: 장미색, 보류: 노란색, 취소: 회색) */}
                    {(pendingDayCount > 0 || onHoldDayCount > 0 || cancelledDayCount > 0) && (
                      <div className="mt-auto pt-1 border-t border-slate-100/60 flex items-center justify-center gap-1.5 w-full shrink-0">
                        {pendingDayCount > 0 && (
                          <span
                            className="h-1.5 w-1.5 rounded-full bg-rose-500"
                            title={`대기 접수(미제출) ${pendingDayCount}건`}
                            aria-label={`대기 ${pendingDayCount}건`}
                          />
                        )}
                        {onHoldDayCount > 0 && (
                          <span
                            className="h-1.5 w-1.5 rounded-full bg-amber-400"
                            title={`보류 일정 ${onHoldDayCount}건`}
                            aria-label={`보류 ${onHoldDayCount}건`}
                          />
                        )}
                        {cancelledDayCount > 0 && (
                          <span
                            className="h-1.5 w-1.5 rounded-full bg-slate-400"
                            title={`취소 일정 ${cancelledDayCount}건`}
                            aria-label={`취소 ${cancelledDayCount}건`}
                          />
                        )}
                      </div>
                    )}

                    {customCalChips != null ? (
                      <div className="w-full min-w-0 border-t border-slate-100/60 pt-1 mt-auto">
                        <div className="grid grid-cols-2 gap-x-0.5 gap-y-0.5 sm:flex sm:flex-wrap sm:justify-end sm:gap-0.5">
                          {customCalChips}
                        </div>
                      </div>
                    ) : null}
                    {isSlotFull && (
                      <span
                        className={
                          calendarCapMode
                            ? 'mt-1 self-center rounded bg-rose-600 px-1.5 py-0.5 text-center text-[10px] font-bold text-white tracking-tight leading-none'
                            : 'mt-1 text-center text-[9px] font-semibold text-slate-500 tracking-tight leading-none'
                        }
                      >
                        마감
                      </span>
                    )}
                    {halfFullLabel ? (
                      <span className="mt-1 self-center rounded bg-rose-50 px-1.5 py-0.5 text-center text-[10px] font-bold text-rose-700 ring-1 ring-rose-200 tracking-tight leading-none">
                        {halfFullLabel}
                      </span>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>
          </div>
          </div>

          {/* 선택한 날짜의 일정 목록 + 상세 보기 */}
          {selectedDate && (
            <div className="bg-white border border-slate-200 rounded-xl p-3 sm:p-4 shadow-sm">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between sm:gap-3 mb-3">
                <h3 className="text-fluid-xs sm:text-fluid-sm font-medium text-slate-800 tabular-nums min-w-0">
                  {formatDateCompactWithWeekday(selectedDate)}{' '}
                  <span className="text-slate-600 font-normal">({(byDate[selectedDate] ?? []).filter(isActiveScheduleItem).length}건)</span>
                </h3>
                <div className="flex flex-wrap items-center justify-end gap-1 sm:justify-start sm:gap-1.5 md:gap-2 shrink-0 min-w-0 w-full sm:w-auto">
                  {token &&
                    selectedDate &&
                    (meRole === 'ADMIN' || meRole === 'MARKETER') && (
                      <ScheduleToolbarButton
                        type="button"
                        onClick={() => setSlotToAdjustOpen(true)}
                        className={scheduleStaffAdjustButtonClass}
                      >
                        인원조정
                      </ScheduleToolbarButton>
                    )}
                  {token &&
                    selectedDate &&
                    (meRole === 'ADMIN' || meRole === 'MARKETER') && (
                      <ScheduleToolbarButton
                        type="button"
                        onClick={() => setTeamLeaderAdjustOpen(true)}
                        className={scheduleLeaderAdjustButtonClass}
                      >
                        팀장조정
                      </ScheduleToolbarButton>
                    )}
                  {token && selectedDate && (
                    <button
                      type="button"
                      onClick={() => setAssignmentSummaryOpen(true)}
                      className="px-1.5 py-0.5 text-fluid-2xs sm:px-2 sm:py-1 sm:text-fluid-xs md:px-3 md:py-1.5 md:text-fluid-xs font-medium rounded border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 leading-snug whitespace-nowrap"
                    >
                      배정현황
                    </button>
                  )}
                  {token && canManageDayAvailability && (
                      <button
                        type="button"
                        onClick={() => setAvailabilityModalOpen(true)}
                        className="px-1.5 py-0.5 text-fluid-2xs sm:px-2 sm:py-1 sm:text-fluid-xs md:px-3 md:py-1.5 md:text-fluid-xs font-medium rounded border border-blue-200 bg-white text-blue-900 hover:bg-blue-50 leading-snug whitespace-nowrap"
                      >
                        가용인원
                      </button>
                  )}
                  {token && canManageClosures && selectedDate && (
                    hasScheduleClosure(stats[selectedDate]) ? (
                        <ScheduleReleaseDayButton
                          disabled={closureBusy}
                          onClick={async () => {
                            setClosureBusy(true);
                            try {
                              await deleteScheduleDayClosure(token, selectedDate);
                              await fetchMonthData(false);
                            } catch (e) {
                              alert(e instanceof Error ? e.message : '일정 마감 해제에 실패했습니다.');
                            } finally {
                              setClosureBusy(false);
                            }
                          }}
                        />
                      ) : (
                        <ScheduleCloseDayButton
                          disabled={closureBusy}
                          onClick={() => setClosureModalOpen(true)}
                        />
                      )
                  )}
                  {token && (byDate[selectedDate]?.length ?? 0) > 0 && (
                    <ScheduleToolbarButton
                      type="button"
                      onClick={() => setScheduleMapOpen(true)}
                      className={scheduleMapButtonClass}
                      title="접수건 위치 검색"
                      aria-label="접수건 위치 검색"
                    >
                      <LineMdIcon name="map-marker" className="size-5 pointer-events-none sm:size-6" />
                    </ScheduleToolbarButton>
                  )}
                  <button
                    type="button"
                    onClick={() => setCreateInquiryModalDate(selectedDate)}
                    className="inline-flex items-center justify-center shrink-0 size-[clamp(2rem,5.5vmin,2.5rem)] min-h-[32px] min-w-[32px] rounded-full border-[1.5px] border-slate-300 bg-white text-slate-700 hover:bg-slate-50 hover:border-slate-400 shadow-sm touch-manipulation sm:size-10 sm:border-2"
                    title="이 날짜로 신규 접수 (상세와 동일한 폼)"
                    aria-label="이 날짜로 신규 접수"
                  >
                    <CirclePlusIcon className="size-[clamp(0.9rem,2.8vmin,1.15rem)] sm:w-5 sm:h-5 shrink-0" />
                  </button>
                </div>
              </div>

              {token && (meRole === 'ADMIN' || meRole === 'MARKETER') ? (
                <ScheduleDayStaffMemoPanel token={token} date={selectedDate} />
              ) : null}

              {stats[selectedDate]?.closureScope === 'FULL' ||
              (stats[selectedDate]?.manualClosed && !stats[selectedDate]?.closureScope) ? (
                <p className="mb-3 text-fluid-xs text-amber-900 bg-amber-50 border border-amber-100 rounded-md px-3 py-2">
                  이 날짜는 관리자 일정마감(전체)이 적용되어 잔여 슬롯(TO)과 팀원 가용이 없는 상태로 표시됩니다.
                </p>
              ) : null}
              {stats[selectedDate]?.closureScope === 'MORNING' ? (
                <p className="mb-3 text-fluid-xs text-amber-900 bg-amber-50 border border-amber-100 rounded-md px-3 py-2">
                  이 날짜는 <strong className="font-medium">오전</strong> 일정만 마감되어 오전 잔여(TO)가 0으로 표시됩니다.
                </p>
              ) : null}
              {stats[selectedDate]?.closureScope === 'AFTERNOON' ? (
                <p className="mb-3 text-fluid-xs text-amber-900 bg-amber-50 border border-amber-100 rounded-md px-3 py-2">
                  이 날짜는 <strong className="font-medium">오후</strong> 일정만 마감되어 오후 잔여(TO)가 0으로 표시됩니다.
                </p>
              ) : null}

              {stats[selectedDate] &&
              !isFullDayClosure(stats[selectedDate]) &&
              (() => {
                const regional = selectedDate ? regionalSlotStatsByDate?.get(selectedDate) : undefined;
                const am = regional?.assignableMorning ?? stats[selectedDate].assignableMorning ?? 0;
                const aa =
                  regional?.assignableAfternoonSlot ?? stats[selectedDate].assignableAfternoonSlot ?? 0;
                return am < 0 || aa < 0;
              })() ? (
                <div
                  role="alert"
                  className="mb-3 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-fluid-xs leading-snug text-rose-950"
                >
                  <span className="font-semibold">팀장 슬롯 초과:</span> 선택한 날 분배 잔여가 부족합니다.{' '}
                  <span className="tabular-nums font-semibold text-rose-900">
                    오전{' '}
                    {(() => {
                      const regional = regionalSlotStatsByDate?.get(selectedDate);
                      return regional?.assignableMorning ?? stats[selectedDate].assignableMorning ?? 0;
                    })()}
                  </span>
                  {' · '}
                  <span className="tabular-nums font-semibold text-rose-900">
                    오후{' '}
                    {(() => {
                      const regional = regionalSlotStatsByDate?.get(selectedDate);
                      return (
                        regional?.assignableAfternoonSlot ?? stats[selectedDate].assignableAfternoonSlot ?? 0
                      );
                    })()}
                  </span>
                  {activeServiceZoneName ? (
                    <span className="block mt-1 text-rose-800/90">
                      ({activeServiceZoneName} 권역 기준)
                    </span>
                  ) : null}
                  접수 예약일·배정을 조정해 주세요.
                </div>
              ) : null}

              {/* 요약: 휴무·근무가능·오전·후 소진 (항상 표시) */}
              {selectedDayStats && (
                <div className="mb-3 p-3 bg-slate-50 rounded-lg border border-slate-100 text-fluid-sm">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div>
                      <span className="text-slate-500">휴무</span>
                      <span className="ml-1 font-medium">{selectedDayStats.offCount}인</span>
                      {selectedDayStats.offNames.length > 0 && (
                        <span className="ml-1 text-slate-600">
                          ({selectedDayStats.offNames.join(', ')})
                        </span>
                      )}
                    </div>
                    <div>
                      <span className="text-slate-500">근무가능</span>
                      <span className="ml-1 font-medium">{selectedDayStats.workingCount}명</span>
                    </div>
                    <div>
                      <span className="text-slate-500">오전 소진</span>
                      <span className="ml-1 font-medium">{selectedDayStats.morningOccupied ?? 0}건</span>
                    </div>
                    <div>
                      <span className="text-slate-500">오후 소진</span>
                      <span className="ml-1 font-medium">{selectedDayStats.afternoonOccupied ?? 0}건</span>
                    </div>
                  </div>
                  {selectedDate && (asCsByDate[selectedDate]?.length ?? 0) > 0 ? (
                    <p className="mt-2 pt-2 border-t border-slate-200 text-fluid-sm sm:text-sm font-extrabold text-red-600 tracking-tight">
                      A/S 발생{' '}
                      <span className="tabular-nums">
                        {asCsByDate[selectedDate]!.length}건
                      </span>
                    </p>
                  ) : null}
                </div>
              )}

              {selectedDayStats && (
                <details className="mb-3 rounded-lg border border-slate-200 bg-white overflow-hidden shadow-sm [&_summary::-webkit-details-marker]:hidden">
                  <summary className="flex items-center justify-between gap-2 px-3 py-2.5 text-fluid-sm font-medium text-slate-800 cursor-pointer list-none hover:bg-slate-50 active:bg-slate-100 min-h-[44px] touch-manipulation">
                    <span>인원·슬롯 상세</span>
                    <ChevronDownIcon className="w-4 h-4 text-slate-500 shrink-0 opacity-80" aria-hidden />
                  </summary>
                  <div className="px-3 pb-3 pt-0 border-t border-slate-100 bg-slate-50/90 text-fluid-sm space-y-2">
                    {(selectedDayStats.sideCleaningOrderCount ?? 0) > 0 && (
                      <div>
                        <span className="text-slate-500">사이청소 미배정</span>
                        <span className="ml-1 font-medium text-violet-800">
                          {selectedDayStats.sideCleaningOrderCount}건
                        </span>
                        {(selectedDayStats.sideCleaningUnconfirmedCount ?? 0) > 0 && (
                          <span className="ml-2 text-amber-800">
                            (일정 미확정 {selectedDayStats.sideCleaningUnconfirmedCount}건)
                          </span>
                        )}
                      </div>
                    )}
                    {(selectedDayStats.coordinationOrderCount ?? 0) > 0 && (
                      <div>
                        <span className="text-slate-500">조율 미배정</span>
                        <span className="ml-1 font-medium text-teal-800 motion-safe:animate-pulse">
                          {selectedDayStats.coordinationOrderCount}건
                        </span>
                        {(selectedDayStats.coordinationUnconfirmedCount ?? 0) > 0 && (
                          <span className="ml-2 text-teal-900">
                            (일정 미확정 {selectedDayStats.coordinationUnconfirmedCount}건)
                          </span>
                        )}
                      </div>
                    )}
                    {(() => {
                      const s = selectedDayStats;
                      const regional = regionalSlotStatsByDate?.get(selectedDate);
                      const am = regional?.assignableMorning ?? s.assignableMorning ?? 0;
                      const aa = regional?.assignableAfternoonSlot ?? s.assignableAfternoonSlot ?? 0;
                      const sum = am + aa;
                      return (
                        <div className="pt-1 border-t border-slate-200/90 text-fluid-sm">
                          <span className="text-slate-500">
                            슬롯 남은 자리(건)
                            {regional && activeServiceZoneName ? (
                              <span className="text-violet-700"> · {activeServiceZoneName} 권역</span>
                            ) : null}
                          </span>
                          <span
                            className={`ml-2 font-semibold tabular-nums ${
                              am < 0 || aa < 0 ? 'text-rose-800' : 'text-blue-800'
                            }`}
                          >
                            오전 {am} · 오후 {aa} · 합(TO) {sum}
                          </span>
                          {(am < 0 || aa < 0) ? (
                            <span className="block text-fluid-xs text-rose-800 mt-1 font-medium">
                              마이너스는 팀장 슬롯이 소진을 넘긴 상태입니다. 일정 조정을 검토해 주세요.
                            </span>
                          ) : (
                          <span className="block text-fluid-xs text-slate-500 mt-1">
                            휴무 팀장은 근무 인원에서 제외됩니다. 사이청소·조율은 확정 시 오전 또는 오후 중 하나를 사용합니다.
                          </span>
                          )}
                        </div>
                      );
                    })()}
                    <div className="border-t border-slate-200/90 pt-2">
                      <ScheduleSlotLeaderBoard
                        stats={selectedDayStats}
                        items={selectedDayBoardItems.filter((i) => i.status !== 'CANCELLED' && i.status !== 'ON_HOLD' && inquiryCountsAsOwnTeamAssignment(i))}
                        onOpen={(it) => pickListItem('detail', it)}
                      />
                    </div>
                  </div>
                </details>
              )}

              {(() => {
                const dayListAll = byDate[selectedDate] ?? [];
                const dayList = dayListAll.filter((i) => i.status !== 'CANCELLED' && i.status !== 'ON_HOLD');
                const shelfInactive = dayListAll.filter((i) => i.status === 'CANCELLED' || i.status === 'ON_HOLD');
                const alldayList = dayList.filter((i) => getScheduleTimeBucket(i) === 'allday');
                const morningList = dayList.filter((i) => getScheduleTimeBucket(i) === 'morning');
                const afternoonList = dayList.filter((i) => getScheduleTimeBucket(i) === 'afternoon');
                const otherList = dayList.filter((i) => getScheduleTimeBucket(i) === 'other');

                const alldayOwn = alldayList.filter(inquiryCountsAsOwnTeamAssignment);
                const morningOwn = morningList.filter(inquiryCountsAsOwnTeamAssignment);
                const afternoonOwn = afternoonList.filter(inquiryCountsAsOwnTeamAssignment);
                const otherOwn = otherList.filter(inquiryCountsAsOwnTeamAssignment);

                const unassignedOwnAll = dayList.filter(inquiryCountsAsUnassignedOwn);
                const unassignedOwnAllday = sortScheduleItemsByCustomer(
                  unassignedOwnAll.filter((i) => getScheduleTimeBucket(i) === 'allday'),
                );
                const unassignedOwnMorning = sortScheduleItemsByCustomer(
                  unassignedOwnAll.filter((i) => getScheduleTimeBucket(i) === 'morning')
                );
                const unassignedOwnAfternoon = sortScheduleItemsByCustomer(
                  unassignedOwnAll.filter((i) => getScheduleTimeBucket(i) === 'afternoon')
                );
                const unassignedOwnOther = sortScheduleItemsByCustomer(
                  unassignedOwnAll.filter((i) => getScheduleTimeBucket(i) === 'other')
                );
                const unassignedOwn = unassignedOwnAll;

                const marketplaceOwnAll = dayList.filter(inquiryCountsAsDbMarketplaceOwnSchedule);
                const marketplaceOwnAllday = sortScheduleItemsByCustomer(
                  marketplaceOwnAll.filter((i) => getScheduleTimeBucket(i) === 'allday'),
                );
                const marketplaceOwnMorning = sortScheduleItemsByCustomer(
                  marketplaceOwnAll.filter((i) => getScheduleTimeBucket(i) === 'morning'),
                );
                const marketplaceOwnAfternoon = sortScheduleItemsByCustomer(
                  marketplaceOwnAll.filter((i) => getScheduleTimeBucket(i) === 'afternoon'),
                );
                const marketplaceOwnOther = sortScheduleItemsByCustomer(
                  marketplaceOwnAll.filter((i) => getScheduleTimeBucket(i) === 'other'),
                );

                const alldayExt = alldayList.filter(inquiryHasExternalAssignment);
                const morningExt = morningList.filter(inquiryHasExternalAssignment);
                const afternoonExt = afternoonList.filter(inquiryHasExternalAssignment);
                const otherExt = otherList.filter(inquiryHasExternalAssignment);

                const alldayPartner = sortScheduleItemsByCustomer(
                  alldayList.filter(inquiryHasActivePartnerShareSource),
                );
                const morningPartner = sortScheduleItemsByCustomer(
                  morningList.filter(inquiryHasActivePartnerShareSource),
                );
                const afternoonPartner = sortScheduleItemsByCustomer(
                  afternoonList.filter(inquiryHasActivePartnerShareSource),
                );
                const otherPartner = sortScheduleItemsByCustomer(
                  otherList.filter(inquiryHasActivePartnerShareSource),
                );
                const partnerTotal =
                  alldayPartner.length +
                  morningPartner.length +
                  afternoonPartner.length +
                  otherPartner.length;

                const alldayExtUnassigned = alldayExt.filter((i) => !inquiryHasExternalCompanyLinked(i));
                const morningExtUnassigned = morningExt.filter((i) => !inquiryHasExternalCompanyLinked(i));
                const afternoonExtUnassigned = afternoonExt.filter((i) => !inquiryHasExternalCompanyLinked(i));
                const otherExtUnassigned = otherExt.filter((i) => !inquiryHasExternalCompanyLinked(i));

                const alldayExtUnassignedSorted = sortScheduleItemsByCustomer(alldayExtUnassigned);
                const morningExtUnassignedSorted = sortScheduleItemsByCustomer(morningExtUnassigned);
                const afternoonExtUnassignedSorted = sortScheduleItemsByCustomer(afternoonExtUnassigned);
                const otherExtUnassignedSorted = sortScheduleItemsByCustomer(otherExtUnassigned);

                const extUnassignedTotal =
                  alldayExtUnassigned.length +
                  morningExtUnassigned.length +
                  afternoonExtUnassigned.length +
                  otherExtUnassigned.length;

                const alldayExtAssigned = alldayExt.filter(inquiryHasExternalCompanyLinked);
                const morningExtAssigned = morningExt.filter(inquiryHasExternalCompanyLinked);
                const afternoonExtAssigned = afternoonExt.filter(inquiryHasExternalCompanyLinked);
                const otherExtAssigned = otherExt.filter(inquiryHasExternalCompanyLinked);

                const linkedCompanyBuckets = buildLinkedExternalCompanyBuckets(
                  alldayExtAssigned,
                  morningExtAssigned,
                  afternoonExtAssigned,
                  otherExtAssigned,
                );

                const extTotal = alldayExt.length + morningExt.length + afternoonExt.length + otherExt.length;

                return (
                  <div className="flex flex-col gap-4">
                    {unassignedOwn.length > 0 && (
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 mb-2.5 bg-rose-50 border border-rose-100 rounded-lg px-3 py-1.5 w-full">
                          <span className="h-2 w-2 rounded-full bg-rose-500 shrink-0" />
                          <span className="text-fluid-xs font-bold text-rose-950 flex-1">팀장 미배정</span>
                          <HelpTooltip className="shrink-0" text={SCHEDULE_UNASSIGNED_SECTION_HELP} />
                          <span className="text-[11px] font-bold text-rose-700 bg-rose-100/80 px-1.5 py-0.5 rounded-md tabular-nums shrink-0">{unassignedOwn.length}건</span>
                        </div>
                        <div className="flex flex-col gap-3">
                          {unassignedOwnAllday.length > 0 && (
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 mb-2 border-b border-emerald-600/70 pb-1">
                                <span className="text-fluid-xs font-bold text-emerald-950">미배정 · 종일</span>
                                <span className="text-fluid-2xs text-emerald-900/80 tabular-nums">
                                  {unassignedOwnAllday.length}건
                                </span>
                              </div>
                              <div className="flex flex-col gap-1.5">
                                {unassignedOwnAllday.map((item) => (
                                  <ScheduleDayListItem
                                    oneRoomLabel={oneRoomLabel}
                                    skOneRoomHighlight={skOpsUi}
                                    key={item.id}
                                    item={item}
                                    profCatalog={profCatalog}
                                    viewerRole={meRole}
                                    leaderMorningAssignmentCountsForDay={leaderMorningAssignmentCountsForSelectedDate}
                                    leaderAfternoonAssignmentCountsForDay={leaderAfternoonAssignmentCountsForSelectedDate}
                                    onPick={() => {
                                      setMemoModalItem(null);
                                      pickListItem('detail', item);
                                    }}
                                    onOpenMemo={() => {
                                      setDetailItem(null);
                                      pickListItem('memo', item);
                                    }}
                                  />
                                ))}
                              </div>
                            </div>
                          )}
                          {unassignedOwnMorning.length > 0 && (
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 mb-2 border-b border-amber-500/70 pb-1">
                                <span className="text-fluid-xs font-bold text-amber-950">미배정 · 오전</span>
                                <span className="text-fluid-2xs text-amber-900/80 tabular-nums">
                                  {unassignedOwnMorning.length}건
                                </span>
                              </div>
                              <div className="flex flex-col gap-1.5">
                                {unassignedOwnMorning.map((item) => (
                                  <ScheduleDayListItem
                                    oneRoomLabel={oneRoomLabel}
                                    skOneRoomHighlight={skOpsUi}
                                    key={item.id}
                                    item={item}
                                    profCatalog={profCatalog}
                                    viewerRole={meRole}
                                    leaderMorningAssignmentCountsForDay={leaderMorningAssignmentCountsForSelectedDate}
                                    leaderAfternoonAssignmentCountsForDay={leaderAfternoonAssignmentCountsForSelectedDate}
                                    onPick={() => {
                                      setMemoModalItem(null);
                                      pickListItem('detail', item);
                                    }}
                                    onOpenMemo={() => {
                                      setDetailItem(null);
                                      pickListItem('memo', item);
                                    }}
                                  />
                                ))}
                              </div>
                            </div>
                          )}
                          {unassignedOwnAfternoon.length > 0 && (
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 mb-2 border-b border-sky-600/70 pb-1">
                                <span className="text-fluid-xs font-bold text-sky-950">미배정 · 오후</span>
                                <span className="text-fluid-2xs text-sky-900/80 tabular-nums">
                                  {unassignedOwnAfternoon.length}건
                                </span>
                              </div>
                              <div className="flex flex-col gap-1.5">
                                {unassignedOwnAfternoon.map((item) => (
                                  <ScheduleDayListItem
                                    oneRoomLabel={oneRoomLabel}
                                    skOneRoomHighlight={skOpsUi}
                                    key={item.id}
                                    item={item}
                                    profCatalog={profCatalog}
                                    viewerRole={meRole}
                                    leaderMorningAssignmentCountsForDay={leaderMorningAssignmentCountsForSelectedDate}
                                    leaderAfternoonAssignmentCountsForDay={leaderAfternoonAssignmentCountsForSelectedDate}
                                    onPick={() => {
                                      setMemoModalItem(null);
                                      pickListItem('detail', item);
                                    }}
                                    onOpenMemo={() => {
                                      setDetailItem(null);
                                      pickListItem('memo', item);
                                    }}
                                  />
                                ))}
                              </div>
                            </div>
                          )}
                          {unassignedOwnOther.length > 0 && (
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 mb-2 border-b border-violet-500/70 pb-1">
                                <span className="text-fluid-xs font-bold text-violet-950">미배정 · 사이/조율 · 일정 미확정</span>
                                <span className="text-fluid-2xs text-violet-900/80 tabular-nums">
                                  {unassignedOwnOther.length}건
                                </span>
                              </div>
                              <p className="text-fluid-xs text-slate-500 mb-2 px-0.5">
                                사이청소·조율인데 오전/오후가 아직 정해지지 않았거나, 시간대가 비어 있는 접수입니다. 조율은 마지막에 배치하기 쉽도록 깜빡여 표시됩니다.
                              </p>
                              <div className="flex flex-col gap-1.5">
                                {unassignedOwnOther.map((item) => (
                                  <ScheduleDayListItem
                                    oneRoomLabel={oneRoomLabel}
                                    skOneRoomHighlight={skOpsUi}
                                    key={item.id}
                                    item={item}
                                    profCatalog={profCatalog}
                                    viewerRole={meRole}
                                    leaderMorningAssignmentCountsForDay={leaderMorningAssignmentCountsForSelectedDate}
                                    leaderAfternoonAssignmentCountsForDay={leaderAfternoonAssignmentCountsForSelectedDate}
                                    onPick={() => {
                                      setMemoModalItem(null);
                                      pickListItem('detail', item);
                                    }}
                                    onOpenMemo={() => {
                                      setDetailItem(null);
                                      pickListItem('memo', item);
                                    }}
                                  />
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                    {marketplaceOwnAll.length > 0 && (
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 mb-2.5 bg-violet-50 border border-violet-100 rounded-lg px-3 py-1.5 w-full">
                          <span className="h-2 w-2 rounded-full bg-violet-500 shrink-0" />
                          <span className="text-fluid-xs font-bold text-violet-950 flex-1">정보공유</span>
                          <HelpTooltip className="shrink-0" text={SCHEDULE_MARKETPLACE_SECTION_HELP} />
                          <span className="text-[11px] font-bold text-violet-700 bg-violet-100/80 px-1.5 py-0.5 rounded-md tabular-nums shrink-0">
                            {marketplaceOwnAll.length}건
                          </span>
                        </div>
                        <div className="flex flex-col gap-3">
                          {marketplaceOwnAllday.length > 0 && (
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 mb-2 border-b border-emerald-600/70 pb-1">
                                <span className="text-fluid-xs font-bold text-emerald-950">정보공유 · 종일</span>
                                <span className="text-fluid-2xs text-emerald-900/80 tabular-nums">
                                  {marketplaceOwnAllday.length}건
                                </span>
                              </div>
                              <div className="flex flex-col gap-1.5">
                                {marketplaceOwnAllday.map((item) => (
                                  <ScheduleDayListItem
                                    oneRoomLabel={oneRoomLabel}
                                    skOneRoomHighlight={skOpsUi}
                                    key={item.id}
                                    item={item}
                                    profCatalog={profCatalog}
                                    viewerRole={meRole}
                                    leaderMorningAssignmentCountsForDay={leaderMorningAssignmentCountsForSelectedDate}
                                    leaderAfternoonAssignmentCountsForDay={leaderAfternoonAssignmentCountsForSelectedDate}
                                    onPick={() => {
                                      setMemoModalItem(null);
                                      pickListItem('detail', item);
                                    }}
                                    onOpenMemo={() => {
                                      setDetailItem(null);
                                      pickListItem('memo', item);
                                    }}
                                  />
                                ))}
                              </div>
                            </div>
                          )}
                          {marketplaceOwnMorning.length > 0 && (
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 mb-2 border-b border-amber-500/70 pb-1">
                                <span className="text-fluid-xs font-bold text-amber-950">정보공유 · 오전</span>
                                <span className="text-fluid-2xs text-amber-900/80 tabular-nums">
                                  {marketplaceOwnMorning.length}건
                                </span>
                              </div>
                              <div className="flex flex-col gap-1.5">
                                {marketplaceOwnMorning.map((item) => (
                                  <ScheduleDayListItem
                                    oneRoomLabel={oneRoomLabel}
                                    skOneRoomHighlight={skOpsUi}
                                    key={item.id}
                                    item={item}
                                    profCatalog={profCatalog}
                                    viewerRole={meRole}
                                    leaderMorningAssignmentCountsForDay={leaderMorningAssignmentCountsForSelectedDate}
                                    leaderAfternoonAssignmentCountsForDay={leaderAfternoonAssignmentCountsForSelectedDate}
                                    onPick={() => {
                                      setMemoModalItem(null);
                                      pickListItem('detail', item);
                                    }}
                                    onOpenMemo={() => {
                                      setDetailItem(null);
                                      pickListItem('memo', item);
                                    }}
                                  />
                                ))}
                              </div>
                            </div>
                          )}
                          {marketplaceOwnAfternoon.length > 0 && (
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 mb-2 border-b border-sky-600/70 pb-1">
                                <span className="text-fluid-xs font-bold text-sky-950">정보공유 · 오후</span>
                                <span className="text-fluid-2xs text-sky-900/80 tabular-nums">
                                  {marketplaceOwnAfternoon.length}건
                                </span>
                              </div>
                              <div className="flex flex-col gap-1.5">
                                {marketplaceOwnAfternoon.map((item) => (
                                  <ScheduleDayListItem
                                    oneRoomLabel={oneRoomLabel}
                                    skOneRoomHighlight={skOpsUi}
                                    key={item.id}
                                    item={item}
                                    profCatalog={profCatalog}
                                    viewerRole={meRole}
                                    leaderMorningAssignmentCountsForDay={leaderMorningAssignmentCountsForSelectedDate}
                                    leaderAfternoonAssignmentCountsForDay={leaderAfternoonAssignmentCountsForSelectedDate}
                                    onPick={() => {
                                      setMemoModalItem(null);
                                      pickListItem('detail', item);
                                    }}
                                    onOpenMemo={() => {
                                      setDetailItem(null);
                                      pickListItem('memo', item);
                                    }}
                                  />
                                ))}
                              </div>
                            </div>
                          )}
                          {marketplaceOwnOther.length > 0 && (
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 mb-2 border-b border-violet-500/70 pb-1">
                                <span className="text-fluid-xs font-bold text-violet-950">정보공유 · 사이/조율 · 미확정</span>
                                <span className="text-fluid-2xs text-violet-900/80 tabular-nums">
                                  {marketplaceOwnOther.length}건
                                </span>
                              </div>
                              <div className="flex flex-col gap-1.5">
                                {marketplaceOwnOther.map((item) => (
                                  <ScheduleDayListItem
                                    oneRoomLabel={oneRoomLabel}
                                    skOneRoomHighlight={skOpsUi}
                                    key={item.id}
                                    item={item}
                                    profCatalog={profCatalog}
                                    viewerRole={meRole}
                                    leaderMorningAssignmentCountsForDay={leaderMorningAssignmentCountsForSelectedDate}
                                    leaderAfternoonAssignmentCountsForDay={leaderAfternoonAssignmentCountsForSelectedDate}
                                    onPick={() => {
                                      setMemoModalItem(null);
                                      pickListItem('detail', item);
                                    }}
                                    onOpenMemo={() => {
                                      setDetailItem(null);
                                      pickListItem('memo', item);
                                    }}
                                  />
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                    {alldayOwn.length > 0 && (
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 mb-2.5 bg-emerald-50 border border-emerald-100 rounded-lg px-3 py-1.5 w-full">
                          <span className="h-2 w-2 rounded-full bg-emerald-600 shrink-0" />
                          <span className="text-fluid-xs font-bold text-emerald-950 flex-1">종일 일정</span>
                          <span className="text-[11px] font-bold text-emerald-700 bg-emerald-100/80 px-1.5 py-0.5 rounded-md tabular-nums shrink-0">{alldayOwn.length}건</span>
                        </div>
                        <div className="flex flex-col gap-1.5">
                          {alldayOwn.map((item) => (
                            <ScheduleDayListItem
                              key={item.id}
                              oneRoomLabel={oneRoomLabel}
                              skOneRoomHighlight={skOpsUi}
                              item={item}
                              profCatalog={profCatalog}
                              viewerRole={meRole}
                              leaderMorningAssignmentCountsForDay={leaderMorningAssignmentCountsForSelectedDate}
                              leaderAfternoonAssignmentCountsForDay={leaderAfternoonAssignmentCountsForSelectedDate}
                              onPick={() => {
                                setMemoModalItem(null);
                                pickListItem('detail', item);
                              }}
                              onOpenMemo={() => {
                                setDetailItem(null);
                                pickListItem('memo', item);
                              }}
                            />
                          ))}
                        </div>
                      </div>
                    )}
                    {morningOwn.length > 0 && (
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 mb-2.5 bg-amber-50 border border-amber-100 rounded-lg px-3 py-1.5 w-full">
                          <span className="h-2 w-2 rounded-full bg-amber-500 shrink-0" />
                          <span className="text-fluid-xs font-bold text-amber-950 flex-1">오전 일정</span>
                          <span className="text-[11px] font-bold text-amber-700 bg-amber-100/80 px-1.5 py-0.5 rounded-md tabular-nums shrink-0">{morningOwn.length}건</span>
                        </div>
                        <div className="flex flex-col gap-1.5">
                          {morningOwn.map((item) => (
                            <ScheduleDayListItem
                              key={item.id}
                              oneRoomLabel={oneRoomLabel}
                              skOneRoomHighlight={skOpsUi}
                              item={item}
                              profCatalog={profCatalog}
                              viewerRole={meRole}
                              leaderMorningAssignmentCountsForDay={leaderMorningAssignmentCountsForSelectedDate}
                                    leaderAfternoonAssignmentCountsForDay={leaderAfternoonAssignmentCountsForSelectedDate}
                              onPick={() => {
                                setMemoModalItem(null);
                                pickListItem('detail', item);
                              }}
                              onOpenMemo={() => {
                                setDetailItem(null);
                                pickListItem('memo', item);
                              }}
                            />
                          ))}
                        </div>
                      </div>
                    )}
                    {afternoonOwn.length > 0 && (
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 mb-2.5 bg-sky-50 border border-sky-100 rounded-lg px-3 py-1.5 w-full">
                          <span className="h-2 w-2 rounded-full bg-sky-500 shrink-0" />
                          <span className="text-fluid-xs font-bold text-sky-950 flex-1">오후 일정</span>
                          <span className="text-[11px] font-bold text-sky-700 bg-sky-100/80 px-1.5 py-0.5 rounded-md tabular-nums shrink-0">{afternoonOwn.length}건</span>
                        </div>
                        <div className="flex flex-col gap-1.5">
                          {afternoonOwn.map((item) => (
                            <ScheduleDayListItem
                              key={item.id}
                              oneRoomLabel={oneRoomLabel}
                              skOneRoomHighlight={skOpsUi}
                              item={item}
                              profCatalog={profCatalog}
                              viewerRole={meRole}
                              leaderMorningAssignmentCountsForDay={leaderMorningAssignmentCountsForSelectedDate}
                                    leaderAfternoonAssignmentCountsForDay={leaderAfternoonAssignmentCountsForSelectedDate}
                              onPick={() => {
                                setMemoModalItem(null);
                                pickListItem('detail', item);
                              }}
                              onOpenMemo={() => {
                                setDetailItem(null);
                                pickListItem('memo', item);
                              }}
                            />
                          ))}
                        </div>
                      </div>
                    )}
                    {otherOwn.length > 0 && (
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 mb-2.5 bg-violet-50 border border-violet-100 rounded-lg px-3 py-1.5 w-full">
                          <span className="h-2 w-2 rounded-full bg-violet-500 shrink-0" />
                          <span className="text-fluid-xs font-bold text-violet-950 flex-1">사이 · 일정 미확정</span>
                          <span className="text-[11px] font-bold text-violet-700 bg-violet-100/80 px-1.5 py-0.5 rounded-md tabular-nums shrink-0">{otherOwn.length}건</span>
                        </div>
                        <p className="text-fluid-xs text-slate-500 mb-2 px-1">
                          사이청소·조율인데 오전/오후가 아직 정해지지 않았거나, 시간대가 비어 있는 접수입니다.
                        </p>
                        <div className="flex flex-col gap-1.5">
                          {otherOwn.map((item) => (
                            <ScheduleDayListItem
                              key={item.id}
                              oneRoomLabel={oneRoomLabel}
                              skOneRoomHighlight={skOpsUi}
                              item={item}
                              profCatalog={profCatalog}
                              viewerRole={meRole}
                              leaderMorningAssignmentCountsForDay={leaderMorningAssignmentCountsForSelectedDate}
                                    leaderAfternoonAssignmentCountsForDay={leaderAfternoonAssignmentCountsForSelectedDate}
                              onPick={() => {
                                setMemoModalItem(null);
                                pickListItem('detail', item);
                              }}
                              onOpenMemo={() => {
                                setDetailItem(null);
                                pickListItem('memo', item);
                              }}
                            />
                          ))}
                        </div>
                      </div>
                    )}

                    {partnerTotal > 0 && (
                      <details
                        key={`partner-${selectedDate ?? 'day'}`}
                        className="group min-w-0 rounded-lg border-2 border-indigo-200/90 bg-indigo-50/40 shadow-sm [&_summary::-webkit-details-marker]:hidden"
                      >
                        <summary className="cursor-pointer select-none list-none flex items-center justify-between gap-2 px-3 py-2.5 hover:bg-indigo-100/40 rounded-lg">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-fluid-sm font-bold text-indigo-950">파트너 일정</span>
                            <span className="text-fluid-xs text-indigo-900/85 tabular-nums">{partnerTotal}건</span>
                          </div>
                          <ChevronDownIcon className="h-4 w-4 shrink-0 text-indigo-700 transition-transform group-open:rotate-180" />
                        </summary>
                        <div className="flex flex-col gap-3 px-3 pb-3 pt-1 border-t border-indigo-300/50">
                          {alldayPartner.length > 0 && (
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 mb-2 border-b border-emerald-600/70 pb-1">
                                <span className="text-fluid-xs font-bold text-emerald-950">종일</span>
                                <span className="text-fluid-2xs text-emerald-900/80 tabular-nums">
                                  {alldayPartner.length}건
                                </span>
                              </div>
                              <div className="flex flex-col gap-1.5">
                                {alldayPartner.map((item) => (
                                  <ScheduleDayListItem
                                    key={item.id}
                                    oneRoomLabel={oneRoomLabel}
                                    skOneRoomHighlight={skOpsUi}
                                    item={item}
                                    profCatalog={profCatalog}
                                    viewerRole={meRole}
                                    leaderMorningAssignmentCountsForDay={leaderMorningAssignmentCountsForSelectedDate}
                                    leaderAfternoonAssignmentCountsForDay={leaderAfternoonAssignmentCountsForSelectedDate}
                                    onPick={() => {
                                      setMemoModalItem(null);
                                      pickListItem('detail', item);
                                    }}
                                    onOpenMemo={() => {
                                      setDetailItem(null);
                                      pickListItem('memo', item);
                                    }}
                                  />
                                ))}
                              </div>
                            </div>
                          )}
                          {morningPartner.length > 0 && (
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 mb-2 border-b border-amber-500/70 pb-1">
                                <span className="text-fluid-xs font-bold text-amber-950">오전</span>
                                <span className="text-fluid-2xs text-amber-900/80 tabular-nums">
                                  {morningPartner.length}건
                                </span>
                              </div>
                              <div className="flex flex-col gap-1.5">
                                {morningPartner.map((item) => (
                                  <ScheduleDayListItem
                                    key={item.id}
                                    oneRoomLabel={oneRoomLabel}
                                    skOneRoomHighlight={skOpsUi}
                                    item={item}
                                    profCatalog={profCatalog}
                                    viewerRole={meRole}
                                    leaderMorningAssignmentCountsForDay={leaderMorningAssignmentCountsForSelectedDate}
                                    leaderAfternoonAssignmentCountsForDay={leaderAfternoonAssignmentCountsForSelectedDate}
                                    onPick={() => {
                                      setMemoModalItem(null);
                                      pickListItem('detail', item);
                                    }}
                                    onOpenMemo={() => {
                                      setDetailItem(null);
                                      pickListItem('memo', item);
                                    }}
                                  />
                                ))}
                              </div>
                            </div>
                          )}
                          {afternoonPartner.length > 0 && (
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 mb-2 border-b border-sky-600/70 pb-1">
                                <span className="text-fluid-xs font-bold text-sky-950">오후</span>
                                <span className="text-fluid-2xs text-sky-900/80 tabular-nums">
                                  {afternoonPartner.length}건
                                </span>
                              </div>
                              <div className="flex flex-col gap-1.5">
                                {afternoonPartner.map((item) => (
                                  <ScheduleDayListItem
                                    key={item.id}
                                    oneRoomLabel={oneRoomLabel}
                                    skOneRoomHighlight={skOpsUi}
                                    item={item}
                                    profCatalog={profCatalog}
                                    viewerRole={meRole}
                                    leaderMorningAssignmentCountsForDay={leaderMorningAssignmentCountsForSelectedDate}
                                    leaderAfternoonAssignmentCountsForDay={leaderAfternoonAssignmentCountsForSelectedDate}
                                    onPick={() => {
                                      setMemoModalItem(null);
                                      pickListItem('detail', item);
                                    }}
                                    onOpenMemo={() => {
                                      setDetailItem(null);
                                      pickListItem('memo', item);
                                    }}
                                  />
                                ))}
                              </div>
                            </div>
                          )}
                          {otherPartner.length > 0 && (
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 mb-2 border-b border-violet-500/70 pb-1">
                                <span className="text-fluid-xs font-bold text-violet-950">사이 · 일정 미확정</span>
                                <span className="text-fluid-2xs text-violet-900/80 tabular-nums">
                                  {otherPartner.length}건
                                </span>
                              </div>
                              <div className="flex flex-col gap-1.5">
                                {otherPartner.map((item) => (
                                  <ScheduleDayListItem
                                    key={item.id}
                                    oneRoomLabel={oneRoomLabel}
                                    skOneRoomHighlight={skOpsUi}
                                    item={item}
                                    profCatalog={profCatalog}
                                    viewerRole={meRole}
                                    leaderMorningAssignmentCountsForDay={leaderMorningAssignmentCountsForSelectedDate}
                                    leaderAfternoonAssignmentCountsForDay={leaderAfternoonAssignmentCountsForSelectedDate}
                                    onPick={() => {
                                      setMemoModalItem(null);
                                      pickListItem('detail', item);
                                    }}
                                    onOpenMemo={() => {
                                      setDetailItem(null);
                                      pickListItem('memo', item);
                                    }}
                                  />
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      </details>
                    )}

                    {hasExternalCo && extTotal > 0 && (
                      <details
                        key={selectedDate ?? 'day'}
                        className="group min-w-0 rounded-lg border-2 border-indigo-300/90 bg-indigo-50/50 shadow-sm [&_summary::-webkit-details-marker]:hidden"
                      >
                        <summary className="cursor-pointer select-none list-none flex items-center justify-between gap-2 px-3 py-2.5 hover:bg-indigo-100/50 rounded-lg">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-fluid-sm font-bold text-indigo-950">타업체 일정</span>
                            <span className="text-fluid-xs text-indigo-900/85 tabular-nums">{extTotal}건</span>
                          </div>
                          <ChevronDownIcon className="h-4 w-4 shrink-0 text-indigo-700 transition-transform group-open:rotate-180" />
                        </summary>
                        <div className="flex flex-col gap-3 px-3 pb-3 pt-1 border-t border-indigo-400/50">
                          {extUnassignedTotal > 0 && (
                            <div className="min-w-0 rounded-md border border-indigo-200/90 bg-white/70 p-2.5">
                              <div className="flex items-center gap-2 mb-2 border-b border-indigo-300/60 pb-1.5">
                                <span className="text-fluid-xs font-bold text-indigo-950">업체 미연결</span>
                                <span className="text-fluid-2xs text-indigo-900/80 tabular-nums">{extUnassignedTotal}건</span>
                              </div>
                              <div className="flex flex-col gap-3">
                                {alldayExtUnassigned.length > 0 && (
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-2 mb-2 border-b border-emerald-600/70 pb-1">
                                      <span className="text-fluid-xs font-bold text-emerald-950">종일</span>
                                      <span className="text-fluid-2xs text-emerald-900/80 tabular-nums">
                                        {alldayExtUnassigned.length}건
                                      </span>
                                    </div>
                                    <div className="flex flex-col gap-1">
                                      {alldayExtUnassignedSorted.map((item) => (
                                        <ScheduleDayListItem
                                          oneRoomLabel={oneRoomLabel}
                                          skOneRoomHighlight={skOpsUi}
                                          key={item.id}
                                          item={item}
                                          profCatalog={profCatalog}
                                          viewerRole={meRole}
                                          leaderMorningAssignmentCountsForDay={leaderMorningAssignmentCountsForSelectedDate}
                                          leaderAfternoonAssignmentCountsForDay={leaderAfternoonAssignmentCountsForSelectedDate}
                                          onPick={() => {
                                            setMemoModalItem(null);
                                            pickListItem('detail', item);
                                          }}
                                          onOpenMemo={() => {
                                            setDetailItem(null);
                                            pickListItem('memo', item);
                                          }}
                                        />
                                      ))}
                                    </div>
                                  </div>
                                )}
                                {morningExtUnassigned.length > 0 && (
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-2 mb-2 border-b border-amber-500/70 pb-1">
                                      <span className="text-fluid-xs font-bold text-amber-950">오전</span>
                                      <span className="text-fluid-2xs text-amber-900/80 tabular-nums">
                                        {morningExtUnassigned.length}건
                                      </span>
                                    </div>
                                    <div className="flex flex-col gap-1">
                                      {morningExtUnassignedSorted.map((item) => (
                                        <ScheduleDayListItem
                                    oneRoomLabel={oneRoomLabel}
                                    skOneRoomHighlight={skOpsUi}
                                          key={item.id}
                                          item={item}
                                          profCatalog={profCatalog}
                                          viewerRole={meRole}
                                          leaderMorningAssignmentCountsForDay={leaderMorningAssignmentCountsForSelectedDate}
                                    leaderAfternoonAssignmentCountsForDay={leaderAfternoonAssignmentCountsForSelectedDate}
                                          onPick={() => {
                                            setMemoModalItem(null);
                                            pickListItem('detail', item);
                                          }}
                                          onOpenMemo={() => {
                                            setDetailItem(null);
                                            pickListItem('memo', item);
                                          }}
                                        />
                                      ))}
                                    </div>
                                  </div>
                                )}
                                {afternoonExtUnassigned.length > 0 && (
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-2 mb-2 border-b border-sky-600/70 pb-1">
                                      <span className="text-fluid-xs font-bold text-sky-950">오후</span>
                                      <span className="text-fluid-2xs text-sky-900/80 tabular-nums">
                                        {afternoonExtUnassigned.length}건
                                      </span>
                                    </div>
                                    <div className="flex flex-col gap-1">
                                      {afternoonExtUnassignedSorted.map((item) => (
                                        <ScheduleDayListItem
                                    oneRoomLabel={oneRoomLabel}
                                    skOneRoomHighlight={skOpsUi}
                                          key={item.id}
                                          item={item}
                                          profCatalog={profCatalog}
                                          viewerRole={meRole}
                                          leaderMorningAssignmentCountsForDay={leaderMorningAssignmentCountsForSelectedDate}
                                    leaderAfternoonAssignmentCountsForDay={leaderAfternoonAssignmentCountsForSelectedDate}
                                          onPick={() => {
                                            setMemoModalItem(null);
                                            pickListItem('detail', item);
                                          }}
                                          onOpenMemo={() => {
                                            setDetailItem(null);
                                            pickListItem('memo', item);
                                          }}
                                        />
                                      ))}
                                    </div>
                                  </div>
                                )}
                                {otherExtUnassigned.length > 0 && (
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-2 mb-2 border-b border-violet-500/70 pb-1">
                                      <span className="text-fluid-xs font-bold text-violet-950">사이 · 일정 미확정</span>
                                      <span className="text-fluid-2xs text-violet-900/80 tabular-nums">
                                        {otherExtUnassigned.length}건
                                      </span>
                                    </div>
                                    <div className="flex flex-col gap-1">
                                      {otherExtUnassignedSorted.map((item) => (
                                        <ScheduleDayListItem
                                    oneRoomLabel={oneRoomLabel}
                                    skOneRoomHighlight={skOpsUi}
                                          key={item.id}
                                          item={item}
                                          profCatalog={profCatalog}
                                          viewerRole={meRole}
                                          leaderMorningAssignmentCountsForDay={leaderMorningAssignmentCountsForSelectedDate}
                                    leaderAfternoonAssignmentCountsForDay={leaderAfternoonAssignmentCountsForSelectedDate}
                                          onPick={() => {
                                            setMemoModalItem(null);
                                            pickListItem('detail', item);
                                          }}
                                          onOpenMemo={() => {
                                            setDetailItem(null);
                                            pickListItem('memo', item);
                                          }}
                                        />
                                      ))}
                                    </div>
                                  </div>
                                )}
                              </div>
                            </div>
                          )}
                          {linkedCompanyBuckets.map((bucket) => {
                            const bucketTotal =
                              bucket.allday.length +
                              bucket.morning.length +
                              bucket.afternoon.length +
                              bucket.other.length;
                            return (
                              <details
                                key={`${selectedDate ?? 'day'}-ext-co-${bucket.companyId}`}
                                className="group/extco min-w-0 rounded-lg border border-indigo-200/90 bg-white/70 shadow-sm [&_summary::-webkit-details-marker]:hidden"
                              >
                                <summary className="cursor-pointer select-none list-none flex items-center justify-between gap-2 px-2.5 py-2 hover:bg-indigo-50/80 rounded-lg">
                                  <div className="flex items-center gap-2 min-w-0">
                                    <span className="text-fluid-xs font-bold text-indigo-950 truncate" title={bucket.label}>
                                      {bucket.label}
                                    </span>
                                    <span className="text-fluid-2xs text-indigo-900/80 tabular-nums shrink-0">
                                      {bucketTotal}건
                                    </span>
                                  </div>
                                  <ChevronDownIcon className="h-4 w-4 shrink-0 text-indigo-700 transition-transform group-open/extco:rotate-180" />
                                </summary>
                                <div className="flex flex-col gap-2.5 px-2.5 pb-2.5 pt-1 border-t border-indigo-200/70">
                                  {bucket.allday.length > 0 && (
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-2 mb-1.5 border-b border-emerald-600/60 pb-1">
                                        <span className="text-fluid-2xs font-bold text-emerald-950">종일</span>
                                        <span className="text-fluid-2xs text-emerald-900/75 tabular-nums">
                                          {bucket.allday.length}건
                                        </span>
                                      </div>
                                      <div className="flex flex-col gap-1">
                                        {bucket.allday.map((item) => (
                                          <ScheduleDayListItem
                                            oneRoomLabel={oneRoomLabel}
                                            skOneRoomHighlight={skOpsUi}
                                            key={item.id}
                                            item={item}
                                            profCatalog={profCatalog}
                                            viewerRole={meRole}
                                            leaderMorningAssignmentCountsForDay={leaderMorningAssignmentCountsForSelectedDate}
                                            leaderAfternoonAssignmentCountsForDay={leaderAfternoonAssignmentCountsForSelectedDate}
                                            onPick={() => {
                                              setMemoModalItem(null);
                                              pickListItem('detail', item);
                                            }}
                                            onOpenMemo={() => {
                                              setDetailItem(null);
                                              pickListItem('memo', item);
                                            }}
                                          />
                                        ))}
                                      </div>
                                    </div>
                                  )}
                                  {bucket.morning.length > 0 && (
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-2 mb-1.5 border-b border-amber-500/60 pb-1">
                                        <span className="text-fluid-2xs font-bold text-amber-950">오전</span>
                                        <span className="text-fluid-2xs text-amber-900/75 tabular-nums">
                                          {bucket.morning.length}건
                                        </span>
                                      </div>
                                      <div className="flex flex-col gap-1">
                                        {bucket.morning.map((item) => (
                                          <ScheduleDayListItem
                                    oneRoomLabel={oneRoomLabel}
                                    skOneRoomHighlight={skOpsUi}
                                            key={item.id}
                                            item={item}
                                            profCatalog={profCatalog}
                                            viewerRole={meRole}
                                            leaderMorningAssignmentCountsForDay={leaderMorningAssignmentCountsForSelectedDate}
                                    leaderAfternoonAssignmentCountsForDay={leaderAfternoonAssignmentCountsForSelectedDate}
                                            onPick={() => {
                                              setMemoModalItem(null);
                                              pickListItem('detail', item);
                                            }}
                                            onOpenMemo={() => {
                                              setDetailItem(null);
                                              pickListItem('memo', item);
                                            }}
                                          />
                                        ))}
                                      </div>
                                    </div>
                                  )}
                                  {bucket.afternoon.length > 0 && (
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-2 mb-1.5 border-b border-sky-600/60 pb-1">
                                        <span className="text-fluid-2xs font-bold text-sky-950">오후</span>
                                        <span className="text-fluid-2xs text-sky-900/75 tabular-nums">
                                          {bucket.afternoon.length}건
                                        </span>
                                      </div>
                                      <div className="flex flex-col gap-1">
                                        {bucket.afternoon.map((item) => (
                                          <ScheduleDayListItem
                                    oneRoomLabel={oneRoomLabel}
                                    skOneRoomHighlight={skOpsUi}
                                            key={item.id}
                                            item={item}
                                            profCatalog={profCatalog}
                                            viewerRole={meRole}
                                            leaderMorningAssignmentCountsForDay={leaderMorningAssignmentCountsForSelectedDate}
                                    leaderAfternoonAssignmentCountsForDay={leaderAfternoonAssignmentCountsForSelectedDate}
                                            onPick={() => {
                                              setMemoModalItem(null);
                                              pickListItem('detail', item);
                                            }}
                                            onOpenMemo={() => {
                                              setDetailItem(null);
                                              pickListItem('memo', item);
                                            }}
                                          />
                                        ))}
                                      </div>
                                    </div>
                                  )}
                                  {bucket.other.length > 0 && (
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-2 mb-1.5 border-b border-violet-500/60 pb-1">
                                        <span className="text-fluid-2xs font-bold text-violet-950">사이 · 일정 미확정</span>
                                        <span className="text-fluid-2xs text-violet-900/75 tabular-nums">
                                          {bucket.other.length}건
                                        </span>
                                      </div>
                                      <div className="flex flex-col gap-1">
                                        {bucket.other.map((item) => (
                                          <ScheduleDayListItem
                                    oneRoomLabel={oneRoomLabel}
                                    skOneRoomHighlight={skOpsUi}
                                            key={item.id}
                                            item={item}
                                            profCatalog={profCatalog}
                                            viewerRole={meRole}
                                            leaderMorningAssignmentCountsForDay={leaderMorningAssignmentCountsForSelectedDate}
                                    leaderAfternoonAssignmentCountsForDay={leaderAfternoonAssignmentCountsForSelectedDate}
                                            onPick={() => {
                                              setMemoModalItem(null);
                                              pickListItem('detail', item);
                                            }}
                                            onOpenMemo={() => {
                                              setDetailItem(null);
                                              pickListItem('memo', item);
                                            }}
                                          />
                                        ))}
                                      </div>
                                    </div>
                                  )}
                                </div>
                              </details>
                            );
                          })}
                        </div>
                      </details>
                    )}
                    {shelfInactive.length > 0 && (
                      <details className="group min-w-0 border-t border-slate-200 pt-3 mt-1 [&_summary::-webkit-details-marker]:hidden">
                        <summary className="cursor-pointer select-none list-none flex items-center justify-between gap-2 rounded-md px-1 py-1.5 hover:bg-slate-50/80">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-fluid-sm font-bold text-slate-800">취소·보류</span>
                            <span className="text-fluid-xs text-slate-600 tabular-nums">{shelfInactive.length}건</span>
                          </div>
                          <ChevronDownIcon className="h-4 w-4 shrink-0 text-slate-600 transition-transform group-open:rotate-180" />
                        </summary>
                        <div className="flex flex-col gap-1 border-t border-slate-200 pt-2 mt-1">
                          {shelfInactive.map((item) => (
                            <ScheduleDayListItem
                              key={item.id}
                              oneRoomLabel={oneRoomLabel}
                              skOneRoomHighlight={skOpsUi}
                              item={item}
                              profCatalog={profCatalog}
                              viewerRole={meRole}
                              leaderMorningAssignmentCountsForDay={leaderMorningAssignmentCountsForSelectedDate}
                                    leaderAfternoonAssignmentCountsForDay={leaderAfternoonAssignmentCountsForSelectedDate}
                              onPick={() => {
                                setMemoModalItem(null);
                                pickListItem('detail', item);
                              }}
                              onOpenMemo={() => {
                                setDetailItem(null);
                                pickListItem('memo', item);
                              }}
                            />
                          ))}
                        </div>
                      </details>
                    )}
                  </div>
                );
              })()}
              {(asCsByDate[selectedDate ?? '']?.length ?? 0) > 0 && selectedDate ? (
                <div className="min-w-0 border-t-2 border-red-300 pt-3 mt-2">
                  <div className="flex items-center gap-2 mb-2 border-b border-red-400/70 pb-1.5">
                    <span className="text-fluid-sm font-bold text-red-700">A/S (C/S 예정)</span>
                    <span className="text-fluid-xs text-red-800 tabular-nums">
                      {(asCsByDate[selectedDate] ?? []).length}건
                    </span>
                  </div>
                  <p className="text-fluid-2xs text-red-800/90 mb-2 leading-snug">
                    예약 일정과 별도입니다. 접수가 있으면 행을 눌러 상세를 열 수 있습니다.
                  </p>
                  <div className="flex flex-col gap-2">
                    {(asCsByDate[selectedDate] ?? []).map((row) => (
                      <button
                        key={row.id}
                        type="button"
                        className="text-left rounded-lg border-2 border-red-400 bg-red-50 px-3 py-2.5 text-fluid-sm text-red-950 shadow-sm hover:bg-red-100/90 active:bg-red-100 min-h-[44px] touch-manipulation"
                        onClick={async () => {
                          if (!token) return;
                          if (row.inquiryId) {
                            try {
                              const raw = await getInquiry(token, row.inquiryId);
                              setMemoModalItem(null);
                              setDetailItem(raw as unknown as ScheduleItem);
                            } catch {
                              alert('접수를 불러올 수 없습니다.');
                            }
                          } else {
                            window.open(`${window.location.origin}/admin/inquiries/cs`, '_blank', 'noopener,noreferrer');
                          }
                        }}
                      >
                        <div className="font-bold text-red-950">{row.customerName}</div>
                        <div className="tabular-nums text-red-900 text-fluid-xs">{row.customerPhone}</div>
                        {row.inquiryNumber ? (
                          <div className="text-fluid-2xs text-red-800/90 font-mono mt-0.5">
                            접수 {row.inquiryNumber}
                          </div>
                        ) : null}
                        <div className="text-fluid-2xs text-red-900/90 line-clamp-3 mt-1 whitespace-pre-wrap">
                          {row.content}
                        </div>
                        <div className="text-fluid-2xs text-red-700 mt-1 font-medium">
                          C/S {CS_AS_STATUS_LABEL[row.status] ?? row.status}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
              {(byDate[selectedDate]?.length ?? 0) === 0 &&
              (asCsByDate[selectedDate ?? '']?.length ?? 0) === 0 ? (
                <div className="text-center text-slate-500 py-6 text-fluid-sm">
                  해당 날짜에 일정이 없습니다.
                </div>
              ) : null}
            </div>
          )}

        </div>
      </div>

      {detailItem && token && (
        <Suspense fallback={null}>
        <ScheduleInquiryDetailModal
          token={token}
          item={detailItem}
          teamLeaders={teamLeaders}
          professionalCatalog={profCatalog}
          professionalCatalogLoading={profCatalogLoading}
          professionalCatalogLoadError={profCatalogLoadError}
          onRefetchProfessionalCatalog={refetchProfCatalog}
          scheduleStatsByDate={stats}
          currentUserRole={meRole}
          currentUserStaffAdmin={effectiveStaffAdmin}
          currentUserOperationalAdmin={operationalAdmin}
          currentUserCanEditMarketer={canEditMarketerField}
          currentUserCanDeleteInquiry={canDeleteInquiry}
          marketerOptions={marketers}
          meUser={meUser}
          leaderMorningAssignmentCountsByLeaderId={detailLeaderMorningAssignmentCounts}
          leaderAfternoonAssignmentCountsByLeaderId={detailLeaderAfternoonAssignmentCounts}
          dayScheduleItems={detailItem.preferredDate ? itemsByDate[formatPreferredDateInputYmd(detailItem.preferredDate) ?? ''] ?? [] : []}
          customCalendars={customCalendars}
          onCustomCalendarsChange={setCustomCalendars}
          serviceZones={serviceZones}
          teamLeaderAssignmentSurface={
            detailRegionCalendar?.serviceZoneId ? 'regional-schedule' : 'global-schedule'
          }
          activeServiceZoneId={detailRegionCalendar?.serviceZoneId ?? null}
          calendarLeaderIds={detailCalendarLeaderIds.size > 0 ? Array.from(detailCalendarLeaderIds) : undefined}
          calendarName={detailCalendarLeaderIds.size > 0 ? detailRegionCalendar?.name ?? null : null}
          onClose={() => setDetailItem(null)}
          onSaved={() => fetchMonthData(false)}
          onInquiryRefresh={async () => {
            if (!token || !detailItem) return;
            try {
              const raw = await getInquiry(token, detailItem.id);
              setDetailItem(raw as unknown as ScheduleItem);
              void fetchMonthData(false);
            } catch {
              void fetchMonthData(false);
            }
          }}
          onProfOptionsApplied={async (result) => {
            if (!detailItem) return;
            const mergedArc = [...(detailItem.additionalReceipts ?? [])];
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
            setDetailItem({
              ...detailItem,
              profOptionsAmountReviewPending: result.profOptionsAmountReviewPending,
              profOptionsAmountReviewCompleted: result.profOptionsAmountReviewCompleted,
              additionalReceipts: mergedArc,
            });
            void fetchMonthData(false);
          }}
        />
        </Suspense>
      )}

      {memoModalItem && token && (
        <Suspense fallback={null}>
        <ScheduleInquiryMemoModal
          token={token}
          item={memoModalItem}
          onClose={() => setMemoModalItem(null)}
          onSaved={() => fetchMonthData(false)}
        />
        </Suspense>
      )}

      {createInquiryModalDate && token && (
        <Suspense fallback={null}>
        <ScheduleInquiryDetailModal
          mode="create"
          token={token}
          initialPreferredDate={createInquiryModalDate}
          teamLeaders={teamLeaders}
          professionalCatalog={profCatalog}
          professionalCatalogLoading={profCatalogLoading}
          professionalCatalogLoadError={profCatalogLoadError}
          onRefetchProfessionalCatalog={refetchProfCatalog}
          scheduleStatsByDate={stats}
          currentUserRole={meRole}
          currentUserStaffAdmin={effectiveStaffAdmin}
          currentUserOperationalAdmin={operationalAdmin}
          currentUserCanEditMarketer={canEditMarketerField}
          currentUserCanDeleteInquiry={canDeleteInquiry}
          marketerOptions={marketers}
          meUser={meUser}
          serviceZones={serviceZones}
          activeServiceZoneId={activeServiceZoneId}
          calendarLeaderIds={activeCalendarLeaderIds.size > 0 ? Array.from(activeCalendarLeaderIds) : undefined}
          calendarName={activeCalendarLeaderIds.size > 0 ? activeRegionCalendar?.name ?? null : null}
          onClose={() => setCreateInquiryModalDate(null)}
          onSaved={() => {
            setCreateInquiryModalDate(null);
            fetchMonthData(false);
          }}
        />
        </Suspense>
      )}

      {closureModalOpen && selectedDate && token && (
        <div
          className={`fixed inset-0 ${Z_ABOVE_MOBILE_FLOATING_MENU} flex items-center justify-center p-4 bg-black/40`}
          role="dialog"
          aria-modal
          aria-labelledby="closure-scope-title"
        >
          <button
            type="button"
            className="absolute inset-0 cursor-default"
            aria-label="닫기"
            onClick={() => setClosureModalOpen(false)}
          />
          <div
            className="relative bg-white rounded-xl shadow-xl border border-slate-200 p-5 max-w-sm w-full"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 id="closure-scope-title" className="text-base font-semibold text-slate-900 mb-1">
              일정 마감 범위
            </h3>
            <p className="text-fluid-xs text-slate-600 mb-4">
              선택한 구간의 잔여 TO가 0으로 표시됩니다. 전체 마감 시 팀원 가용도 0으로 표시됩니다.
            </p>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                disabled={closureBusy}
                onClick={() => void submitClosure('FULL')}
                className="w-full py-2.5 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 disabled:opacity-50"
              >
                전체 (오전·오후)
              </button>
              <button
                type="button"
                disabled={closureBusy}
                onClick={() => void submitClosure('MORNING')}
                className="w-full py-2.5 rounded-lg border border-amber-200 bg-amber-50 text-amber-950 text-sm font-medium hover:bg-amber-100 disabled:opacity-50"
              >
                오전만
              </button>
              <button
                type="button"
                disabled={closureBusy}
                onClick={() => void submitClosure('AFTERNOON')}
                className="w-full py-2.5 rounded-lg border border-sky-200 bg-sky-50 text-sky-950 text-sm font-medium hover:bg-sky-100 disabled:opacity-50"
              >
                오후만
              </button>
              <button
                type="button"
                disabled={closureBusy}
                onClick={() => setClosureModalOpen(false)}
                className="w-full py-2 rounded-lg border border-slate-200 text-slate-700 text-sm hover:bg-slate-50"
              >
                취소
              </button>
            </div>
          </div>
        </div>
      )}

      <Suspense fallback={null}>
      {assignmentSummaryOpen && selectedDate && token && (
        <ScheduleDayAssignmentSummaryModal
          open={assignmentSummaryOpen}
          onClose={() => setAssignmentSummaryOpen(false)}
          dateYmd={selectedDate}
          items={byDate[selectedDate] ?? []}
        />
      )}

      {slotToAdjustOpen && selectedDate && token && (
        <ScheduleDaySlotToAdjustModal
          open={slotToAdjustOpen}
          onClose={() => setSlotToAdjustOpen(false)}
          dateYmd={selectedDate}
          token={token}
          stats={stats[selectedDate]}
          onSaved={() => {
            void fetchMonthData(false);
          }}
        />
      )}

      {teamLeaderAdjustOpen && selectedDate && token && (
        <ScheduleDayTeamLeaderAdjustModal
          open={teamLeaderAdjustOpen}
          onClose={() => setTeamLeaderAdjustOpen(false)}
          dateYmd={selectedDate}
          token={token}
          stats={selectedDayStats}
          leaderScope={dayLeaderScope}
          leaderScopeName={activeRegionCalendar?.name ?? null}
          onSaved={() => void fetchMonthData(false)}
        />
      )}

      {availabilityModalOpen && selectedDate && token && (
        <ScheduleDayAvailabilityModal
          open={availabilityModalOpen}
          date={selectedDate}
          token={token}
          leaderScope={dayLeaderScope}
          leaderScopeName={activeRegionCalendar?.name ?? null}
          onClose={() => setAvailabilityModalOpen(false)}
          onSaved={() => void fetchMonthData(false)}
        />
      )}

      {scheduleMapOpen && selectedDate && token && (
        <ScheduleDayMapModal
          open={scheduleMapOpen}
          onClose={() => setScheduleMapOpen(false)}
          dateLabel={formatDateCompactWithWeekday(selectedDate)}
          items={byDate[selectedDate] ?? []}
          token={token}
        />
      )}

      <ScheduleCustomCalendarMobileSheet
        open={customCalendarMenuOpen}
        onClose={() => setCustomCalendarMenuOpen(false)}
        scheduleSearchSlot={
          token ? (
            <ScheduleInquirySearchPanel
              token={token}
              onPick={(item) => void openScheduleInquiryById(item.id)}
              onAfterPick={() => setCustomCalendarMenuOpen(false)}
            />
          ) : null
        }
        regionCalendars={regionCalendars}
        companyCalendars={companyCalendars}
        partnerCalendars={partnerCalendars}
        activeRegionCalendarId={activeRegionCalendarId}
        activeCompanyCalendarId={activeCompanyCalendarId}
        activePartnerCalendarId={activePartnerCalendarId}
        activeRegionCalendar={activeRegionCalendar}
        activeCompanyCalendar={activeCompanyCalendar}
        activePartnerCalendar={activePartnerCalendar}
        onSelectRegion={setActiveRegionCalendarId}
        onSelectCompany={setActiveCompanyCalendarId}
        onSelectPartner={setActivePartnerCalendarId}
        onAddRegion={() => {
          setCustomCalendarCreateFocus('region');
          setCustomCalendarEditing(null);
          setCustomCalendarModalOpen(true);
        }}
        onAddCompany={() => {
          setCustomCalendarCreateFocus('company');
          setCustomCalendarEditing(null);
          setCustomCalendarModalOpen(true);
        }}
        onAddPartner={() => {
          setCustomCalendarCreateFocus('partner');
          setCustomCalendarEditing(null);
          setCustomCalendarModalOpen(true);
        }}
        onEditCalendar={canManageCustomCalendar ? openEditCustomCalendar : undefined}
        onSaveOrder={canManageCustomCalendar ? handleSaveCustomCalendarOrder : undefined}
        canManage={canManageCustomCalendar}
        showPartnerRow={hasTenantExchange}
        externalCompanyNames={externalCompanyNameById}
        partnerTenantNames={partnerTenantNameById}
      />

      <CustomCalendarCreateModal
        open={customCalendarModalOpen}
        mode={customCalendarEditing ? 'edit' : 'create'}
        createFocus={customCalendarEditing ? undefined : customCalendarCreateFocus}
        initial={
          customCalendarEditing
            ? {
                name: customCalendarEditing.name,
                regions: customCalendarEditing.regions,
                externalCompanyIds: customCalendarEditing.externalCompanyIds,
                partnerTenantIds: customCalendarEditing.partnerTenantIds,
                isolateFromGlobal: customCalendarEditing.isolateFromGlobal,
                hideAssignedInRegionBadge: customCalendarEditing.hideAssignedInRegionBadge,
                colorKey: customCalendarEditing.colorKey as never,
                serviceZoneId: customCalendarEditing.serviceZoneId,
                leaderIds: customCalendarEditing.leaderIds,
                leaderZoneIds: customCalendarEditing.leaderZoneIds,
              }
            : null
        }
        usedColors={usedCustomCalendarColors}
        externalCompanies={hasExternalCo ? selectableExternalCompanies : []}
        externalCompanyNames={externalCompanyNameById}
        partnerTenants={partnerTenants}
        serviceZones={serviceZones}
        teamLeaders={calendarLeaderOptions}
        groupSettings={
          token && (effectiveStaffAdmin || operationalAdmin)
            ? {
                token,
                onChanged: async () => {
                  const [zones, leaders] = await Promise.all([
                    listServiceZones(token).catch(() => null),
                    getUsers(token, 'TEAM_LEADER', { scope: 'management', employmentStatus: 'active' }).catch(() =>
                      getUsers(token, 'TEAM_LEADER').catch(() => null),
                    ),
                  ]);
                  if (zones) setServiceZones(zones);
                  if (leaders) setTeamLeadersWithZones(leaders);
                  // 그룹 지역을 바꾸면 연결된 캘린더 지역도 서버에서 같이 바뀜 → 목록 다시 받기
                  void fetchCustomCalendars();
                },
              }
            : undefined
        }
        onClose={() => {
          setCustomCalendarModalOpen(false);
          setCustomCalendarEditing(null);
        }}
        onSubmit={handleSubmitCustomCalendar}
        onRequestDelete={
          customCalendarEditing
            ? () => {
                /** 편집 모달에서 삭제 선택 → 모달 닫고 비번 확인 모달로 이어간다 */
                const target = customCalendarEditing;
                setCustomCalendarModalOpen(false);
                setCustomCalendarEditing(null);
                setCustomCalendarDeleting(target);
              }
            : undefined
        }
      />
      </Suspense>

      <ConfirmPasswordModal
        open={!!customCalendarDeleting}
        title="지역 캘린더 삭제"
        description={
          customCalendarDeleting ? (
            <span>
              <span className="font-medium text-slate-900">"{customCalendarDeleting.name}"</span> 캘린더를 삭제하려면
              본인 비밀번호를 입력해 주세요. 삭제 후에는 복구할 수 없습니다.
            </span>
          ) : undefined
        }
        confirmLabel="삭제"
        onClose={() => setCustomCalendarDeleting(null)}
        onConfirm={handleConfirmDeleteCustomCalendar}
      />

      <ScheduleOrderIssueModal
        open={orderIssueOpen}
        onClose={() => setOrderIssueOpen(false)}
        onIssued={() => fetchMonthData(false)}
      />

      {token ? (
        <ScheduleQuickPasteModal
          token={token}
          open={quickPasteOpen}
          onClose={() => setQuickPasteOpen(false)}
          onSaved={() => fetchMonthData(false)}
        />
      ) : null}

      <ScheduleHelpModal open={scheduleHelpOpen} onClose={() => setScheduleHelpOpen(false)} />
    </div>
    </ScheduleListDisplayContext.Provider>
  );
}

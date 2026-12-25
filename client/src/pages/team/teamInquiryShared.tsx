import { cleaningKindOption } from '@shared/orderFormCleaningKind';
import { orderFormAmountTableRows } from '../../components/orderform/OrderFormExtraWorks';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { createPortal } from 'react-dom';
import { useStaffTenantSlugForLinks } from '../../hooks/useStaffTenantSlugForLinks';
import { useOrderFormTimeSlotLabels } from '../../hooks/useOrderFormTimeSlotLabels';
import { CustomerOrderFormPreviewModal } from '../../components/orderform/CustomerOrderFormPreviewModal';
import { getOrderFormPublicUrl } from '../../utils/orderFormCustomerCopy';
import { useModalScrollKeyboardAvoidance } from '../../hooks/useMobileInputVisibility';
import { useSuppressTeamMobileBottomNav } from '../../hooks/useSuppressTeamMobileBottomNav';
import { labelForTimeSlot } from '../../constants/orderFormSchedule';
import type { OrderTimeSlotLabels } from '@shared/orderFormTimeSlotLabels';
import { formatDateCompactWithWeekday, formatPreferredDateInputYmd, kstTodayYmd, addDaysToKstYmd } from '../../utils/dateFormat';
import { formatInquiryMoveInSummary } from '../../utils/orderFormMoveInDisplay';
import { happyCallRowTone, isHappyCallEligible } from '../../utils/happyCall';
import {
  effectiveCustomerOrderNotes,
  effectiveTeamSharedAdminNotes,
} from '../../utils/inquirySpecialNotesDisplay';
import { computeInquiryCollectibleAmount } from '../../utils/inquiryCollectibleAmount';
import { getTeamToken, subscribeTeamAuth } from '../../stores/teamAuth';
import { CardPaymentDoneMark, inquiryHasApprovedCardPayment } from '../../components/card-payment/CardPaymentDoneMark';
import { TeamCashbillIssueSheet } from '../../components/team/cashbill/TeamCashbillIssueSheet';
import { ReceiptIssuedBadges, inquiryHasIssuedCashbill, inquiryHasIssuedTaxInvoice } from '../../components/cashbill/CashbillDoneMark';
import { InquiryCleaningPhotosPanel } from '../../components/inquiry/InquiryCleaningPhotosPanel';
import { InquiryConsultationPhotosPanel } from '../../components/inquiry/InquiryConsultationPhotosPanel';
import { AdminOrderFormPhotosPanel } from '../../components/inquiry/AdminOrderFormPhotosPanel';
import { OrderFormTemplateBadge } from '../../components/orderform/OrderFormTemplateInfo';
import { TeamQuotationInquiryLinkPanel } from '../../components/quotations/TeamQuotationInquiryLinkPanel';
import { InquirySettlementPanel } from '../../components/inquiry/InquirySettlementPanel';
import {
  TeamDepositExpectationBox,
  TeamDepositRequestDialog,
  useTeamDepositExpectation,
} from '../../components/bank-deposit/TeamDepositExpectationBox';
import { TeamHouseholdLedgerInquiryAddPanel } from '../../components/team/TeamHouseholdLedgerInquiryAddPanel';
import { TeamNaviLaunchButton } from '../../components/team/TeamNaviLaunchButton';
import { PartnerReceivedBanner } from '../../components/admin/PartnerReceivedBanner';
import { MarketplaceHandoffBuyerBanner } from '../../components/admin/MarketplaceHandoffBuyerBanner';
import { TeamInquiryMeetingTimeBlock } from '../../components/team/TeamInquiryMeetingTimeBlock';
import { InquiryChangeHistoryBlock } from '../../components/admin/InquiryChangeHistoryBlock';
import type { InquiryChangeLogEntry } from '../../api/schedule';
import {
  resolveTeamInspectionDisplay,
  teamInspectionBadgeClass,
  teamInspectionFooterButton,
  teamFooterPhotoAfterClass,
  teamFooterPhotoBeforeClass,
  teamFooterActionPrimaryClass,
  teamFooterActionSecondaryClass,
  teamFooterHappyCallClass,
} from '../../utils/teamInspectionDisplay';
import {
  getTeamMe,
  getTeamInquiry,
  postTeamInquiryDetailViewed,
  type TeamViewerMe,
} from '../../api/team';
import { copyTextToClipboard } from '../../utils/clipboard';
import { formatInquiryListAreaOrServiceLabel, formatInquiryAreaCompactKo } from '../../utils/inquiryAreaDisplay';
import {
  hasOneRoomStructureChipContent,
  OneRoomStructureChips,
} from '../../components/ui/OneRoomStructureChips';
import { isAirconOrderFormTemplate } from '@shared/orderFormServiceKind';
import type { InquiryIntakeFormProfile } from '@shared/inquiryFormProfile';
import type { OrderFormListSnapshot } from '@shared/orderFormListSnapshot';
import {
  formatTeamInquiryStructure,
  teamInquiryCustomRows,
  teamInquiryShowsField,
  teamInquiryShowsMoveIn,
  teamInquiryShowsPropertySection,
} from '../../utils/teamInquiryIntakeDisplay';
import { TeamInquiryIntakeAnswers } from '../../components/team/TeamInquiryIntakeAnswers';
import { operatingCompanyShortLabel } from '../../utils/operatingCompanyShortLabel';
import { operatingCompanyBadgeColorClasses } from '../../utils/operatingCompanyBadgeColors';
import type { OperatingCompanyBadgeData } from '../../components/admin/OperatingCompanyBadge';
import { inquiryPrimaryCustomerLabel } from '../../utils/inquiryListDisplay';
import { teamPreviewDepsKey } from '../../utils/teamPreviewQuery';
import { buildTeamInquiryReturnTo, teamInquiryNavState } from '../../utils/teamInquiryNavigation';
import {
  formatMeetingTimeKoLabel,
  isValidCrewMeetingHhmm,
  isMorningBucketForTeamMeeting,
  normalizeTimeInputToHhmm,
} from '../../utils/crewMeetingTime';
import {
  TeamBiLine,
  TeamBiInline,
  fillTeamTemplate,
  teamBiPlain,
  teamInquiryStatus,
  teamInquiryStatusKoRecord,
  teamT,
} from '../../i18n/team/teamI18n';
import { InspectionProgressBadge } from '../../components/inquiry-inspection/InspectionProgressBadge';
import { useHasTenantFeature } from '../../hooks/useTenantCapabilities';
import type { InspectionListSummary } from '../../api/inquiryInspection';
import { SOLO_LEADER_CREW_LABEL, viewerAssignmentIsSolo } from '../../utils/inquiryNoCrewMembers';
import { TEAM_CARD_PAYMENT_PATH } from '../../constants/teamCardPayment';
import { fetchCardPaymentPrefill } from '../../api/cardPayment';
import { TeamCardPaymentPgRequiredDialog } from '../../components/team/card-payment/TeamCardPaymentPgRequiredDialog';
import { TeamCrewMemberContactChips, resolveInquiryCrewMemberContacts } from '../../components/team/TeamCrewMemberContactChips';

function PhoneMiniIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"
      />
    </svg>
  );
}

function CheckMiniIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" d="M20 6L9 17l-5-5" />
    </svg>
  );
}

function TeamInquiryStatusBi({ code }: { code: string }) {
  const label = teamInquiryStatus(code);
  return (
    <span className="inline-block rounded-md bg-gray-200 px-2 py-0.5 text-fluid-2xs font-medium text-gray-800 leading-tight">
      {label}
    </span>
  );
}

/** 목록 카드에서 상세 없이 해피콜 상태 표시 (상태 배지와 동일한 pill 스타일) */
export function TeamHappyCallBadge({
  item,
  className = '',
  variant = 'default',
}: {
  item: InquiryItem;
  className?: string;
  /** 배정목록 표 등: 완료/미완료만 표시 */
  variant?: 'default' | 'list';
}) {
  const now = new Date();
  const hasAssignment = item.assignments.length > 0;
  if (!isHappyCallEligible(item.status, item.preferredDate)) {
    if (variant === 'list') {
      return (
        <span className={`text-fluid-xs text-gray-400 tabular-nums ${className}`}>
          {teamBiPlain('team.common.emDash')}
        </span>
      );
    }
    return null;
  }
  if (variant === 'list') {
    if (item.happyCallCompletedAt) {
      return (
        <span className={`text-fluid-xs font-medium text-green-700 ${className}`}>
          {teamBiPlain('team.assign.happyComplete')}
        </span>
      );
    }
    return (
      <span className={`text-fluid-xs font-medium text-gray-700 ${className}`}>
        {teamBiPlain('team.assign.happyIncomplete')}
      </span>
    );
  }
  const base = `inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-fluid-2xs font-medium border shrink-0 ${className}`;

  if (item.happyCallCompletedAt) {
    const title = teamT('team.inquiry.happy.titleDone');
    return (
      <span className={`${base} bg-green-50 text-green-800 border-green-200`} title={title}>
        <CheckMiniIcon className="w-3 h-3 shrink-0" />
        {teamBiPlain('team.inquiry.happy.done')}
      </span>
    );
  }

  const tone = happyCallRowTone(
    now,
    item.status,
    item.preferredDate,
    item.happyCallCompletedAt,
    hasAssignment,
    item.createdAt,
  );
  if (tone === 'overdue') {
    const title = teamT('team.inquiry.happy.titleOverdue');
    return (
      <span className={`${base} bg-red-50 text-red-800 border-red-200`} title={title}>
        <PhoneMiniIcon className="w-3 h-3 shrink-0" />
        {teamBiPlain('team.inquiry.happy.overdueShort')}
      </span>
    );
  }
  if (tone === 'pending') {
    const title = teamT('team.inquiry.happy.titlePending');
    return (
      <span className={`${base} bg-amber-50 text-amber-900 border-amber-200`} title={title}>
        <PhoneMiniIcon className="w-3 h-3 shrink-0" />
        {teamBiPlain('team.inquiry.happy.pendingShort')}
      </span>
    );
  }
  return null;
}

/** 팀장 목록·일정 — 검수 완료/누락/미완 경각심 표시 */
export function TeamInspectionStatusBadge({
  item,
  className = '',
  variant = 'default',
}: {
  item: InquiryItem;
  className?: string;
  variant?: 'default' | 'list';
}) {
  const display = resolveTeamInspectionDisplay(item);
  if (display.tone === 'na') {
    if (variant === 'list') {
      return <span className={`text-fluid-xs text-gray-400 tabular-nums ${className}`}>—</span>;
    }
    return null;
  }
  const toneClass = teamInspectionBadgeClass(display.tone, variant);
  if (variant === 'list') {
    return (
      <span className={`${toneClass} ${className}`} title={display.title}>
        {display.label}
      </span>
    );
  }
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-fluid-2xs font-semibold shrink-0 ${toneClass} ${className}`}
      title={display.title}
    >
      {display.label}
    </span>
  );
}

export const STATUS_LABELS = teamInquiryStatusKoRecord();

export interface InquiryItem {
  id: string;
  /** KST 일자 기준 접수번호 (관리자 접수목록과 동일 필드, 구데이터는 null) */
  inquiryNumber?: string | null;
  customerName: string;
  customerPhone: string;
  cardPayments?: { id: string }[];
  cashBillIssues?: { id: string }[];
  taxInvoiceIssues?: { id: string }[];
  customerPhone2?: string | null;
  address: string;
  addressDetail: string | null;
  areaPyeong: number | null;
  areaBasis?: string | null;
  /** 전용면적 기준 시 참고 제곱미터 */
  exclusiveAreaSqm?: number | null;
  propertyType?: string | null;
  /** 서버가 발주서 선택지로 해석한 건축물 유형 화면 이름 */
  propertyTypeLabel?: string | null;
  isOneRoom?: boolean | null;
  oneRoomLoft?: boolean | null;
  oneRoomSlidingPartition?: boolean | null;
  structureBalconyNonExpanded?: boolean | null;
  structurePartitionWall?: boolean | null;
  structureOutdoorTerrace?: boolean | null;
  buildingType?: string | null;
  /** 서버가 발주서 선택지로 해석한 건물 형태 화면 이름 */
  buildingTypeLabel?: string | null;
  moveInTiming?: import('@shared/orderFormMoveInTiming').MoveInTiming | null;
  moveInDate?: string | null;
  moveInDateUndecided?: boolean | null;
  /** 고객/마케터가 발주서에서 선택한 전문 시공 옵션 — 서버가 테넌트 카탈로그 라벨로 해석해 첨부 */
  professionalOptions?: Array<{ id: string; label: string; emoji?: string | null; color?: string | null }>;
  roomCount: number | null;
  bathroomCount: number | null;
  balconyCount: number | null;
  kitchenCount?: number | null;
  intakeTemplateId?: string | null;
  intakeCustomAnswers?: Record<string, unknown> | null;
  intakeFormProfile?: InquiryIntakeFormProfile | null;
  orderFormListSnapshot?: OrderFormListSnapshot | null;
  preferredDate: string | null;
  preferredTime: string | null;
  preferredTimeDetail?: string | null;
  /** 사이청소 등 — 스케줄 슬롯·미팅 시간 판별에 사용 */
  betweenScheduleSlot?: string | null;
  /** 팀장 지정 크루 미팅(HH:mm KST). 오전 희망일 때만 */
  crewMeetingTime?: string | null;
  /** true(기본): crewMeetingTime 공용. false: 팀원별 meetingTime */
  crewMeetingTimeShared?: boolean;
  /** 팀장이 미팅 시각을 저장·변경한 시각(ISO) — 크루 «수정됨» 배지 등 */
  crewMeetingTimeUpdatedAt?: string | null;
  status: string;
  memo: string | null;
  /** 접수 `specialNotes` 원문 — 표시는 effective* 유틸로 고객/관리자 구분 */
  specialNotes?: string | null;
  crewMemberCount?: number | null;
  crewMemberNote?: string | null;
  /** 서버에서 `crewMemberNote`의 이름을 `TeamMember`와 매칭해 첨부한 전화번호·미팅 시각 */
  crewMembers?: Array<{
    teamMemberId: string | null;
    name: string;
      phone: string | null;
      homeAddress?: string | null;
      homeAddressDetail?: string | null;
      meetingTime?: string | null;
  }>;
  /** 관리자 입력 수기(간편) 등록 제목 */
  scheduleMemo?: string | null;
  /** 상담·참고 — 마케터 메모 (팀 화면 공유) */
  consultationMemo?: string | null;
  claimMemo: string | null;
  createdAt: string;
  createdBy?: { id: string; name: string; phone?: string | null } | null;
  orderForm?: {
    id?: string;
    token?: string | null;
    submittedAt?: string | null;
    depositAmount?: number | null;
    totalAmount?: number | null;
    balanceAmount?: number | null;
    /** 배정 상세는 총액을 내려 주므로 추가 시공 금액도 함께 온다 */
    baseAmount?: number | null;
    extraWorks?: Array<{ name: string; amountWon: number }> | null;
    customerSpecialNotes?: string | null;
    customerAnswers?: Record<string, unknown> | null;
    prefillAnswers?: Record<string, unknown> | null;
    customerSubmissionSnapshot?: unknown;
    template?: {
      id: string;
      title: string;
      icon: string | null;
      isDefault?: boolean;
      fields?: Array<{ fieldKey: string; label: string }>;
    } | null;
    createdBy?: { id: string; name: string; phone?: string | null } | null;
  } | null;
  /** ISO — 팀장 해피콜 완료 시각 */
  happyCallCompletedAt?: string | null;
  assignments: Array<{
    sortOrder?: number;
    noCrewMembers?: boolean;
    assignedAt?: string;
    assignedBy?: { id: string; name: string } | null;
    teamLeader: {
      id: string;
      name: string;
      phone?: string | null;
      role?: string;
      externalCompany?: { id: string; name: string } | null;
    };
  }>;
  /** 정산·스케줄용 금액 스냅샷(발주서 자동 입력·관리자 수기 입력 등) */
  serviceTotalAmount?: number | null;
  serviceDepositAmount?: number | null;
  serviceBalanceAmount?: number | null;
  /** 타업체 담당 시 청구할 수수료(원) */
  externalTransferFee?: number | null;
  /** 과거 `InquiryExtraCharge` 현장 추가 금액(레거시). 신규는 추가결재(additionalReceipts). */
  extraCharges?: Array<{
    id: string;
    description: string;
    amount: number;
    sortOrder?: number;
    createdBy?: { id: string; name: string } | null;
    createdAt?: string;
    updatedAt?: string;
  }>;
  /** 일반 서비스와 별도 저장 — 추가결재(별도 정산) */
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
  /** 접수 변경 이력(미팅 시각 포함) — 목록 조회 포함 시 서버 제공 */
  changeLogs?: InquiryChangeLogEntry[];
  /** 목록 API — 현장 검수 진행률 요약 */
  inspectionSummary?: InspectionListSummary | null;
  /** 접수 영업 브랜드 (Operating Company) */
  operatingCompany?: OperatingCompanyBadgeData | null;
  /** 파트너 접수 연계 */
  tenantShare?: import('../../api/tenantInquiryShare').TenantInquiryShareMeta | null;
  /** 정보공유 구매(인계) — 구매 업체 접수 수정 안내 */
  marketplaceHandoffAsBuyer?: {
    sellerTenantName: string;
    buyerTotalFee: number;
  } | null;
}

export function formatScheduleLine(item: InquiryItem, timeSlotLabels?: OrderTimeSlotLabels | null) {
  const slot = item.preferredTime
    ? labelForTimeSlot(item.preferredTime, timeSlotLabels)
    : teamBiPlain('team.inquiry.timeUndecided');
  const d = item.preferredTimeDetail?.trim();
  return d ? `${slot} (${d})` : slot;
}

/** 목록·복사·모달 공통: 공급·전용 표시는 `formatInquiryAreaKoShort`(평 기준; 구 ㎡는 근사) */
export { formatTeamInquiryStructure } from '../../utils/teamInquiryIntakeDisplay';

export function formatTeamInquiryAreaSummary(item: {
  areaBasis?: string | null;
  areaPyeong?: number | null;
  exclusiveAreaSqm?: number | null;
  isOneRoom?: boolean | null;
  orderForm?: InquiryItem['orderForm'];
  intakeFormProfile?: InquiryIntakeFormProfile | null;
}): string {
  if (item.intakeFormProfile && !teamInquiryShowsField(item, 'areaPyeong')) {
    return teamT('team.common.emDash');
  }
  const s = formatInquiryListAreaOrServiceLabel(item);
  return s === '—' ? teamT('team.common.emDash') : s;
}

/** 목록·배지용 — 「34평」 등 짧은 평수 (에어컨은 이름 옆 서비스 배지만 사용) */
export function formatTeamInquiryAreaCompact(item: {
  areaPyeong?: number | null;
  exclusiveAreaSqm?: number | null;
  isOneRoom?: boolean | null;
  orderForm?: InquiryItem['orderForm'];
  intakeFormProfile?: InquiryIntakeFormProfile | null;
}): string | null {
  if (item.intakeFormProfile && !teamInquiryShowsField(item, 'areaPyeong')) return null;
  if (isAirconOrderFormTemplate(item.orderForm?.template)) return null;
  return formatInquiryAreaCompactKo(item);
}

/** 배정·스케줄·대시보드 목록 — 에어컨 발주서 전용 pill */
export function TeamInquiryServiceKindListBadge({
  item,
  className = '',
}: {
  item: Pick<InquiryItem, 'orderForm'>;
  className?: string;
}) {
  if (!isAirconOrderFormTemplate(item.orderForm?.template)) return null;
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full bg-sky-100 px-1.5 py-0.5 text-fluid-2xs font-semibold text-sky-900 ring-1 ring-sky-200/80 ${className}`}
      title="에어컨 청소 발주서"
    >
      에어컨
    </span>
  );
}

export function formatRoomInfo(r: number | null, b: number | null, v: number | null) {
  const rk = teamT('team.room.room');
  const bk = teamT('team.room.bath');
  const vk = teamT('team.room.veranda');
  const parts: string[] = [];
  if (r != null) parts.push(`${r}${rk}`);
  if (b != null) parts.push(`${b}${bk}`);
  if (v != null) parts.push(`${v}${vk}`);
  if (!parts.length) return `${teamT('team.common.emDash')}`;
  return parts.join(' ');
}

export function formatCrewInfo(item: InquiryItem): string {
  const fromMembers = (item.crewMembers ?? []).map((m) => m.name.trim()).filter(Boolean);
  if (fromMembers.length > 0) {
    const note = fromMembers.join('/');
    const base = fillTeamTemplate(teamT('team.modal.crewCount'), { count: String(fromMembers.length) });
    return note ? `${base} · ${note}` : base;
  }
  const n = item.crewMemberCount ?? 0;
  const tokens = item.crewMemberNote
    ?.split(/[,·/|]/g)
    .map((x) => x.trim())
    .filter(Boolean);
  let note = tokens?.join('/') ?? '';
  if (tokens && tokens.length === 1 && n === 2) {
    const raw = tokens[0];
    if (/^[가-힣A-Za-z]+$/.test(raw) && raw.length >= 4 && raw.length % 2 === 0) {
      const mid = raw.length / 2;
      note = `${raw.slice(0, mid)}/${raw.slice(mid)}`;
    }
  }
  const base = fillTeamTemplate(teamT('team.modal.crewCount'), { count: String(n) });
  return note ? `${base} · ${note}` : base;
}

export function marketerInfo(item: InquiryItem): { name: string; phone: string | null } {
  const created = item.createdBy ?? null;
  const fallback = item.orderForm?.createdBy ?? null;
  const who = created ?? fallback;
  if (!who) return { name: '-', phone: null };
  return { name: who.name, phone: who.phone ?? null };
}

/** 목록·배지 — 고객에게 받을 금액(잔금 + 회사입금 추가결재 + 레거시 추가금) */
export function teamInquiryCollectibleAmount(item: InquiryItem): number | null {
  return computeInquiryCollectibleAmount(item);
}

/** @deprecated teamInquiryCollectibleAmount 사용 */
export function teamInquiryCustomerPaymentTotal(item: InquiryItem): number | null {
  return teamInquiryCollectibleAmount(item);
}

export function teamInquirySpecialNotesPreview(item: InquiryItem): string {
  const parts: string[] = [];
  const customer = effectiveCustomerOrderNotes({
    specialNotes: item.specialNotes,
    orderForm: item.orderForm,
  }).trim();
  if (customer) parts.push(`[고객] ${customer}`);
  const admin = effectiveTeamSharedAdminNotes({
    memo: item.memo,
    specialNotes: item.specialNotes,
    orderForm: item.orderForm,
  }).trim();
  if (admin) parts.push(`[관리자] ${admin}`);
  const consult = item.consultationMemo?.trim();
  if (consult) parts.push(`[상담] ${consult}`);
  return parts.join('\n');
}

export function teamInquiryHasSpecialNotes(item: InquiryItem): boolean {
  return teamInquirySpecialNotesPreview(item) !== '';
}

/** 배정·스케줄 목록 — 영업 브랜드 약칭 pill (앞 2글자) */
export function TeamInquiryBrandListBadge({
  item,
  className = '',
}: {
  item: Pick<InquiryItem, 'operatingCompany'>;
  className?: string;
}) {
  const oc = item.operatingCompany;
  const short = operatingCompanyShortLabel(oc?.name);
  if (!oc?.name?.trim() || !short) return null;
  const colorCls = operatingCompanyBadgeColorClasses({
    id: oc.id,
    slug: oc.slug,
    name: oc.name,
    badgeColorKey: oc.badgeColorKey,
    inactive: oc.isActive === false,
  });
  return (
    <span
      className={`inline-flex h-5 min-w-[1.625rem] shrink-0 items-center justify-center rounded-md px-1 text-[11px] font-bold leading-none tracking-tight ring-1 ring-inset sm:text-fluid-2xs ${colorCls} ${className}`}
      title={oc.name}
    >
      {short}
    </span>
  );
}

/** OPT_3 등 기계 코드는 숨기고, 서버 라벨·한글 값만 표시 */
export function teamInquiryPropertyTypeDisplay(
  item: Pick<InquiryItem, 'propertyType' | 'propertyTypeLabel'>,
): string {
  const label = item.propertyTypeLabel?.trim();
  if (label) return label;
  const raw = item.propertyType?.trim() || '';
  if (!raw) return '';
  if (/^[A-Za-z][A-Za-z0-9_]*$/.test(raw) && !/[가-힣]/.test(raw)) return '';
  return raw;
}

export function teamInquiryBuildingTypeDisplay(
  item: Pick<InquiryItem, 'buildingType' | 'buildingTypeLabel'>,
): string {
  const label = item.buildingTypeLabel?.trim();
  if (label) return label;
  const raw = item.buildingType?.trim() || '';
  if (!raw) return '';
  if (/^[A-Za-z][A-Za-z0-9_]*$/.test(raw) && !/[가-힣]/.test(raw)) return '';
  return raw;
}

/** 배정·스케줄 목록 — 평수 + 구조(compact). 최대 2줄, 옆 칸 침범 없음 */
export function TeamInquiryAreaListBadge({
  item,
  className = '',
}: {
  item: Pick<
    InquiryItem,
    | 'areaBasis'
    | 'areaPyeong'
    | 'exclusiveAreaSqm'
    | 'isOneRoom'
    | 'oneRoomLoft'
    | 'oneRoomSlidingPartition'
    | 'structureBalconyNonExpanded'
    | 'structurePartitionWall'
    | 'structureOutdoorTerrace'
    | 'createdAt'
    | 'orderForm'
    | 'intakeFormProfile'
  >;
  className?: string;
}) {
  const label = formatTeamInquiryAreaCompact(item);
  const detail = label ? formatTeamInquiryAreaSummary(item) : '';
  return (
    <span
      className={`inline-flex min-w-0 max-w-[6.5rem] shrink-0 flex-col items-start justify-center gap-0 leading-tight ${className}`}
    >
      {label ? (
        <span
          className="inline-flex max-w-full items-center truncate rounded-full bg-slate-100 px-1.5 py-0.5 text-fluid-2xs font-semibold text-slate-800 ring-1 ring-slate-200/80 tabular-nums"
          title={detail !== teamT('team.common.emDash') ? detail : undefined}
        >
          {label}
        </span>
      ) : null}
      <OneRoomStructureChips
        compact
        isOneRoom={item.isOneRoom}
        oneRoomLoft={item.oneRoomLoft}
        oneRoomSlidingPartition={item.oneRoomSlidingPartition}
        structureBalconyNonExpanded={item.structureBalconyNonExpanded}
        structurePartitionWall={item.structurePartitionWall}
        structureOutdoorTerrace={item.structureOutdoorTerrace}
        createdAt={item.createdAt}
      />
    </span>
  );
}

/** 배정·대시보드 목록 — 고객 수금액 pill */
export function TeamInquiryCollectibleListBadge({
  item,
  className = '',
}: {
  item: InquiryItem;
  className?: string;
}) {
  const amount = teamInquiryCollectibleAmount(item);
  if (amount == null) return null;
  const full = `${Number(amount).toLocaleString('ko-KR')}원`;
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full bg-amber-50 px-1.5 py-0.5 text-fluid-2xs font-semibold text-amber-900 ring-1 ring-amber-200/80 tabular-nums ${className}`}
      title={full}
    >
      {full}
    </span>
  );
}

/** @deprecated TeamInquiryCollectibleListBadge 사용 */
export const TeamInquiryPaymentTotalListBadge = TeamInquiryCollectibleListBadge;
export const TeamInquiryDepositListBadge = TeamInquiryCollectibleListBadge;

/** 배정·대시보드 목록 — 특이사항 「특」 원형 아이콘 */
export function TeamInquirySpecialNotesListBadge({
  item,
  className = '',
}: {
  item: InquiryItem;
  className?: string;
}) {
  const preview = teamInquirySpecialNotesPreview(item);
  if (!preview) return null;
  // 마케터가 CRM 「팀장 전달 메모」로 남긴 내용이 있으면 눈에 띄게 「특이사항 확인」
  const hasLeaderMemo = `${item.specialNotes ?? ''}\n${item.consultationMemo ?? ''}`.includes('[팀장 전달]');
  if (hasLeaderMemo) {
    return (
      <span
        className={`inline-flex h-5 shrink-0 items-center gap-0.5 rounded-full bg-amber-100 px-1.5 text-[11px] font-bold leading-none text-amber-900 ring-1 ring-amber-300 ${className}`}
        title={preview}
        aria-label="특이사항 확인 — 마케터 전달 메모 있음"
      >
        <svg aria-hidden viewBox="0 0 16 16" className="h-3 w-3" fill="currentColor">
          <path d="M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13Zm-.75 3.25h1.5v4.5h-1.5v-4.5Zm0 5.75h1.5V12h-1.5v-1.5Z" />
        </svg>
        특이사항 확인
      </span>
    );
  }
  return (
    <span
      className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-violet-100 text-[11px] font-bold leading-none text-violet-800 ring-1 ring-violet-300/80 ${className}`}
      title={preview}
      aria-label="특이사항"
    >
      특
    </span>
  );
}

export function TeamInquiryListAmountNotesBadges({
  item,
  className = '',
}: {
  item: InquiryItem;
  className?: string;
}) {
  const collectible = teamInquiryCollectibleAmount(item);
  const hasNotes = teamInquiryHasSpecialNotes(item);
  if (collectible == null && !hasNotes) return null;
  return (
    <span className={`inline-flex flex-wrap items-center gap-1 ${className}`}>
      <TeamInquiryCollectibleListBadge item={item} />
      <TeamInquirySpecialNotesListBadge item={item} />
    </span>
  );
}

/** 타업체가 협력 팀장에게 붙여넣기할 접수·발주 요약 텍스트 (관리자 「정보 복사」와 동일 계열) */
export function buildTeamInquiryShareClipText(
  item: InquiryItem,
  timeSlotLabels?: OrderTimeSlotLabels | null,
): string {
  const sections: string[][] = [];
  const currentSection = (): string[] => {
    if (sections.length === 0) sections.push([]);
    return sections[sections.length - 1];
  };
  const addRow = (label: string, value: string | null | undefined) => {
    const v = typeof value === 'string' ? value.trim() : '';
    if (!v) return;
    currentSection().push(`· ${label}: ${v}`);
  };
  const endSection = () => {
    if (currentSection().length > 0) sections.push([]);
  };
  const leaderClipboardLabel = (u: InquiryItem['assignments'][0]['teamLeader']): string => {
    if (u.role === 'EXTERNAL_PARTNER') {
      const tag = teamBiPlain('team.modal.externalPartnerTag');
      return u.externalCompany?.name ? `${tag} ${u.externalCompany.name}` : `${tag} ${u.name}`;
    }
    return u.name;
  };
  const fmtWon = (n: number | null | undefined) =>
    n != null && Number.isFinite(n) ? `${Number(n).toLocaleString('ko-KR')}원` : '';

  addRow('상태', STATUS_LABELS[item.status] ?? item.status);
  addRow(
    '접수일',
    (() => {
      try {
        return formatDateCompactWithWeekday(item.createdAt);
      } catch {
        return '';
      }
    })(),
  );
  const mk = marketerInfo(item);
  addRow('담당 마케터', mk.phone ? `${mk.name} (${mk.phone})` : mk.name);
  endSection();

  const titleLine = inquiryPrimaryCustomerLabel(item).trim();
  const memoTitle = (item.scheduleMemo ?? '').trim();
  if (memoTitle && memoTitle !== titleLine) addRow('수기 제목', memoTitle);
  addRow('고객 표시명', titleLine);
  addRow('연락처', item.customerPhone?.trim() || '');
  if (teamInquiryShowsField(item, 'customerPhone2')) {
    addRow('보조 연락처', item.customerPhone2?.trim() || '');
  }
  endSection();

  addRow('주소', item.address?.trim() || '');
  addRow('상세주소', item.addressDetail?.trim() || '');
  endSection();

  if (teamInquiryShowsField(item, 'propertyType')) {
    addRow('건축물', teamInquiryPropertyTypeDisplay(item));
  }
  if (teamInquiryShowsField(item, 'buildingType')) {
    addRow('건물 형태', teamInquiryBuildingTypeDisplay(item));
  }
  const basis = item.areaBasis?.trim();
  const sqmShare =
    item.exclusiveAreaSqm != null && Number.isFinite(item.exclusiveAreaSqm)
      ? item.exclusiveAreaSqm
      : null;
  const showAreaRow =
    teamInquiryShowsField(item, 'areaPyeong') &&
    (basis === '공급' ||
      basis === '전용' ||
      item.areaPyeong != null ||
      sqmShare != null);
  if (showAreaRow) {
    addRow('면적', formatTeamInquiryAreaSummary(item));
  }
  const structure = formatTeamInquiryStructure(item);
  if (structure && structure !== teamBiPlain('team.common.emDash')) addRow('구조', structure);
  for (const extra of teamInquiryCustomRows(item)) {
    addRow(extra.label, extra.value);
  }
  if (
    teamInquiryShowsField(item, 'professionalOptions') &&
    item.professionalOptions &&
    item.professionalOptions.length > 0
  ) {
    addRow(
      '전문 시공',
      item.professionalOptions
        .map((opt) => `${opt.emoji ? `${opt.emoji} ` : ''}${opt.label}`)
        .join(', '),
    );
  }
  addRow('현장 작업자', formatCrewInfo(item));
  if (isMorningBucketForTeamMeeting(item)) {
    const shared = item.crewMeetingTimeShared !== false;
    if (shared) {
      const cm = (item.crewMeetingTime ?? '').trim();
      if (cm && isValidCrewMeetingHhmm(normalizeTimeInputToHhmm(cm) ?? cm)) {
        const norm = normalizeTimeInputToHhmm(cm) ?? cm;
        addRow('현장 미팅(오전·공용)', formatMeetingTimeKoLabel(norm));
      }
    } else {
      for (const m of item.crewMembers ?? []) {
        const cm = (m.meetingTime ?? '').trim();
        if (!cm || !isValidCrewMeetingHhmm(normalizeTimeInputToHhmm(cm) ?? cm)) continue;
        const norm = normalizeTimeInputToHhmm(cm) ?? cm;
        addRow(`현장 미팅(오전·${m.name})`, formatMeetingTimeKoLabel(norm));
      }
    }
  }
  endSection();

  if (item.preferredDate?.trim()) {
    try {
      addRow('예약일', formatDateCompactWithWeekday(item.preferredDate));
    } catch {
      addRow('예약일', item.preferredDate.trim());
    }
  }
  const moveInSummary = formatInquiryMoveInSummary(item);
  if (teamInquiryShowsMoveIn(item) && moveInSummary !== '—') {
    addRow('이사 구분 · 날짜', moveInSummary);
  }
  let hopeTime = formatScheduleLine(item, timeSlotLabels);
  const slot = item.betweenScheduleSlot?.trim();
  if (item.preferredTime && slot) hopeTime = `${hopeTime} (${slot})`;
  addRow('희망 시간', hopeTime);
  endSection();

  addRow('총액', fmtWon(item.serviceTotalAmount));
  // 예약 때 함께 받은 추가 시공 — 팀장이 현장에서 무엇을 더 해야 하는지 알 수 있게 이름·금액을 나눠 보여 준다
  if (item.orderForm?.extraWorks?.length) {
    for (const row of orderFormAmountTableRows({
      baseLabel: cleaningKindOption(item.orderForm.prefillAnswers?.cleaningKind)?.label ?? '기본 청소',
      baseAmountWon: item.orderForm.baseAmount ?? null,
      extraWorks: item.orderForm.extraWorks,
      totalAmountWon: item.serviceTotalAmount ?? item.orderForm.totalAmount ?? null,
    })) {
      addRow(row.label.startsWith('추가 ') ? `예약 ${row.label}` : row.label, row.value);
    }
  }
  addRow('예약금', fmtWon(item.serviceDepositAmount));
  addRow('잔금', fmtWon(item.serviceBalanceAmount));
  const hasExtAssign = item.assignments.some((a) => a.teamLeader.role === 'EXTERNAL_PARTNER');
  if (hasExtAssign) {
    addRow('타업체 수수료', item.externalTransferFee != null ? fmtWon(item.externalTransferFee) : '미입력');
  }
  endSection();

  addRow(
    '고객 발주서 특이사항',
    effectiveCustomerOrderNotes({ specialNotes: item.specialNotes, orderForm: item.orderForm }),
  );
  addRow(
    '특이사항 (관리자·팀장·타업체 공유)',
    effectiveTeamSharedAdminNotes({
      memo: item.memo,
      specialNotes: item.specialNotes,
      orderForm: item.orderForm,
    }),
  );
  addRow('클레임·C/S 메모', item.claimMemo?.trim() || '');
  endSection();

  const subAt = item.orderForm?.submittedAt?.trim();
  if (subAt) {
    try {
      addRow(
        '발주서 제출',
        new Date(subAt).toLocaleString('ko-KR', {
          timeZone: 'Asia/Seoul',
          dateStyle: 'medium',
          timeStyle: 'short',
        }),
      );
    } catch {
      addRow('발주서 제출', subAt);
    }
    endSection();
  }

  if (item.assignments.length > 0) {
    const assignLines = item.assignments.map((a) => {
      const who = leaderClipboardLabel(a.teamLeader);
      const at = formatAssignedAtModal(a.assignedAt);
      return `${who}${at !== '—' ? ` · 배정일 ${at}` : ''}`;
    });
    addRow('배정', assignLines.join('\n'));
    endSection();
  }

  const body = sections
    .filter((s) => s.length > 0)
    .map((s) => s.join('\n'))
    .join('\n\n');
  const headerLines: string[] = ['━━━━━ 접수·발주 정보 ━━━━━'];
  if (item.inquiryNumber?.trim()) headerLines.push(`접수번호: ${item.inquiryNumber.trim()}`);
  const header = headerLines.join('\n');
  const footer = '━━━━━━━━━━━━━━━━━━━';
  return body ? `${header}\n\n${body}\n${footer}` : `${header}\n${footer}`;
}

/** 오늘·내일·N일 후 등만 (없으면 null) — KST 달력 기준 */
export function relativeDateHint(dateStr: string): string | null {
  const trimmed = dateStr.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return null;
  const todayStr = kstTodayYmd();
  if (trimmed === todayStr) return teamBiPlain('team.inquiry.relative.today');
  if (trimmed === addDaysToKstYmd(todayStr, 1)) return teamBiPlain('team.inquiry.relative.tomorrow');
  if (trimmed === addDaysToKstYmd(todayStr, 2)) return teamBiPlain('team.inquiry.relative.dayAfter');
  const fromMs = new Date(`${todayStr}T12:00:00+09:00`).getTime();
  const toMs = new Date(`${trimmed}T12:00:00+09:00`).getTime();
  const diff = Math.round((toMs - fromMs) / 86400000);
  if (diff > 0 && diff <= 7) {
    const v = String(diff);
    return fillTeamTemplate(teamT('team.inquiry.relative.inDays'), { days: v });
  }
  return null;
}

export function getCalendarDays(year: number, month: number) {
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

function ChevronDownMini({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
    </svg>
  );
}

function CloseMiniIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" d="M18 6L6 18M6 6l12 12" />
    </svg>
  );
}

function formatAssignedAtModal(iso?: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('ko-KR', {
    timeZone: 'Asia/Seoul',
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function leaderLabelForAssignment(u: InquiryItem['assignments'][0]['teamLeader']): string {
  if (u.role === 'EXTERNAL_PARTNER') {
    const tag = teamBiPlain('team.modal.externalPartnerTag');
    return u.externalCompany?.name ? `${tag} ${u.externalCompany.name}` : `${tag} ${u.name}`;
  }
  return u.name;
}

function myAssignmentForViewer(item: InquiryItem, viewerId: string) {
  return item.assignments.find((a) => a.teamLeader.id === viewerId);
}

function leaderSummaryLabel(
  u: InquiryItem['assignments'][0]['teamLeader'],
  solo?: boolean,
): string {
  const base = leaderLabelForAssignment(u);
  return solo ? `${base} · ${SOLO_LEADER_CREW_LABEL}` : base;
}

function coLeaderPeers(item: InquiryItem, viewerId: string) {
  return item.assignments
    .filter((a) => a.teamLeader.id !== viewerId)
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
}

export function coLeadersSummaryForViewer(item: InquiryItem, viewerId: string): string {
  const others = coLeaderPeers(item, viewerId);
  if (!others.length) return '—';
  const missing = teamBiPlain('team.assign.coLeaderNoPhone');
  return others
    .map((a) => {
      const name = leaderSummaryLabel(a.teamLeader, a.noCrewMembers ?? false);
      const phone = a.teamLeader.phone?.trim();
      return phone ? `${name} ${phone}` : `${name} ${missing}`;
    })
    .join(' · ');
}

const CO_LEADER_CHIP =
  'inline-flex min-h-9 max-w-full shrink-0 items-center gap-1 rounded-md px-1.5 text-fluid-2xs font-semibold leading-none';

/** 목록·상세 — 공동배정 배지와 다른 팀장 전화번호. 한 줄 가로 스크롤이라 카드 높이가 늘지 않는다. */
export function TeamCoLeadersListHint({
  item,
  viewerId,
  className = 'mt-1',
}: {
  item: InquiryItem;
  viewerId: string | null | undefined;
  className?: string;
}) {
  if (!viewerId) return null;
  const others = coLeaderPeers(item, viewerId);
  if (!others.length) return null;
  const badge = teamBiPlain('team.assign.coAssignBadge');
  const missing = teamBiPlain('team.assign.coLeaderNoPhone');
  return (
    <div className={`min-w-0 ${className}`}>
      <div className="team-chip-scroll">
        <span className={`${CO_LEADER_CHIP} bg-blue-600 text-white`} title={badge}>
          {badge}
        </span>
        {others.map((a) => {
          const name = leaderSummaryLabel(a.teamLeader, a.noCrewMembers ?? false);
          const phone = a.teamLeader.phone?.trim() ?? '';
          if (phone) {
            return (
              <a
                key={a.teamLeader.id}
                href={`tel:${phone}`}
                title={`${name} ${phone}`}
                aria-label={`${name} ${phone}`}
                onClick={(e) => e.stopPropagation()}
                className={`${CO_LEADER_CHIP} border border-blue-300 bg-blue-50 text-blue-950 hover:bg-blue-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-2`}
              >
                <span className="max-w-[7rem] truncate">{name}</span>
                <span className="tabular-nums">{phone}</span>
              </a>
            );
          }
          return (
            <span
              key={a.teamLeader.id}
              className={`${CO_LEADER_CHIP} border border-slate-200 bg-slate-50 font-medium text-slate-700`}
              title={`${name} ${missing}`}
            >
              <span className="max-w-[7rem] truncate">{name}</span>
              <span>{missing}</span>
            </span>
          );
        })}
      </div>
    </div>
  );
}

/** 접수 상세 상단 — 공동 배정 팀장 강조 */
export function TeamCoLeadersDetailBanner({
  item,
  viewerId,
}: {
  item: InquiryItem;
  viewerId: string | null | undefined;
}) {
  if (!viewerId) return null;
  if (coLeadersSummaryForViewer(item, viewerId) === '—') return null;
  return (
    <div className="shrink-0 border-b border-blue-200 bg-blue-50 px-3 py-2" role="status">
      <TeamCoLeadersListHint item={item} viewerId={viewerId} className="" />
    </div>
  );
}

/** 목록·카드 — 본인이 단독(크루 없음)일 때만 pill */
export function TeamNoCrewMembersListBadge({
  item,
  viewerId,
  className = '',
}: {
  item: InquiryItem;
  viewerId: string | null | undefined;
  className?: string;
}) {
  if (!viewerAssignmentIsSolo(item.assignments, viewerId)) return null;
  const label = teamBiPlain('team.assign.soloLeaderBadge');
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-fluid-2xs font-semibold text-amber-950 ${className}`}
      title={label}
    >
      {label}
    </span>
  );
}

/** 접수 상세 — 배정된 모든 팀장(메인/서브) + 단독 표시 + 전화 */
export function TeamAssignedLeadersBlock({
  item,
  viewerId,
  compact = false,
}: {
  item: InquiryItem;
  viewerId: string | null | undefined;
  compact?: boolean;
}) {
  if (!item.assignments.length) return null;
  const sorted = [...item.assignments].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  const rows = sorted.map((a, idx) => {
    const isSelf = viewerId === a.teamLeader.id;
    const phone = a.teamLeader.phone?.trim();
    return (
      <div
        key={a.teamLeader.id}
        className={
          compact
            ? 'flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0 leading-snug'
            : 'flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-gray-100 px-3 py-2.5 last:border-b-0 sm:px-4'
        }
      >
        <span
          className={
            compact
              ? 'shrink-0 text-fluid-2xs font-medium text-gray-500'
              : 'w-9 shrink-0 text-fluid-xs font-medium text-gray-500'
          }
        >
          {idx === 0 ? teamBiPlain('team.modal.leaderMain') : teamBiPlain('team.modal.leaderSub')}
        </span>
        <span
          className={
            compact
              ? 'min-w-0 flex-1 text-fluid-xs font-medium text-gray-900'
              : 'min-w-0 flex-1 text-fluid-sm font-medium text-gray-900'
          }
        >
          {leaderLabelForAssignment(a.teamLeader)}
          {isSelf ? (
            <span className="ml-1 text-fluid-2xs font-normal text-gray-500">
              ({teamBiPlain('team.modal.leaderSelf')})
            </span>
          ) : null}
        </span>
        {a.noCrewMembers ? (
          <span className="inline-flex shrink-0 items-center rounded border border-amber-300 bg-amber-50 px-1.5 py-px text-fluid-2xs font-semibold text-amber-950">
            {teamBiPlain('team.assign.soloLeaderBadge')}
          </span>
        ) : null}
        {phone ? (
          <a
            href={`tel:${phone}`}
            className="inline-flex min-h-9 shrink-0 items-center rounded-md border border-blue-300 bg-blue-50 px-1.5 text-fluid-2xs font-semibold tabular-nums text-blue-950 hover:bg-blue-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-2"
            aria-label={`${a.teamLeader.name} ${phone}`}
            onClick={(e) => e.stopPropagation()}
          >
            {phone}
          </a>
        ) : !isSelf ? (
          <span className="shrink-0 text-fluid-2xs text-slate-500">{teamBiPlain('team.assign.coLeaderNoPhone')}</span>
        ) : null}
      </div>
    );
  });

  if (compact) {
    return (
      <section className="min-w-0 border-b border-gray-100 py-1">
        <h3 className="mb-px text-[12px] font-semibold text-gray-500">
          <TeamBiLine id="team.modal.section.assignedLeaders" koClassName="text-[12px] font-semibold text-gray-500" />
        </h3>
        <div className="space-y-px">{rows}</div>
      </section>
    );
  }

  return (
    <TeamModalSection
      title={
        <TeamBiLine
          id="team.modal.section.assignedLeaders"
          koClassName="text-fluid-xs font-semibold text-gray-600"
        />
      }
    >
      {rows}
    </TeamModalSection>
  );
}

/** 타업체 접수상세 — 하위 접기·본문 공통 (색 박스 최소) */
const EXTERNAL_DETAILS =
  'group min-w-0 overflow-hidden rounded border border-gray-200 [&_summary::-webkit-details-marker]:hidden';
const EXTERNAL_SUMMARY =
  'flex cursor-pointer list-none items-center justify-between gap-1 px-2 py-1 text-fluid-2xs font-medium text-gray-600 hover:bg-gray-50 touch-manipulation select-none';
const EXTERNAL_DETAILS_BODY = 'border-t border-gray-100 px-2 pb-1.5 pt-1';
const EXTERNAL_PLAIN_TEXT = 'whitespace-pre-wrap break-words text-fluid-2xs leading-snug text-gray-800';

function TeamModalSection({
  title,
  children,
  compact = false,
}: {
  title: ReactNode;
  children: ReactNode;
  compact?: boolean;
}) {
  if (compact) {
    return (
      <section className="min-w-0 border-b border-gray-100 py-1 last:border-b-0">
        <h3 className="mb-px text-[12px] font-semibold text-gray-500">{title}</h3>
        <div className="space-y-px">{children}</div>
      </section>
    );
  }
  return (
    <section className="min-w-0 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
      <h3 className="border-b border-gray-200 bg-gray-50 px-3 py-2 text-fluid-xs font-semibold text-gray-600 sm:px-4">
        {title}
      </h3>
      <div className="divide-y divide-gray-100">{children}</div>
    </section>
  );
}

function TeamModalRow({
  label,
  children,
  compact = false,
  compactStacked = false,
}: {
  label: ReactNode;
  children: ReactNode;
  compact?: boolean;
  /** compact일 때 라벨 아래 본문 (긴 메모 등) */
  compactStacked?: boolean;
}) {
  if (compact) {
    if (compactStacked) {
      return (
        <div className="min-w-0 leading-tight">
          <div className="text-[12px] font-medium text-gray-500">{label}</div>
          <div className="mt-px min-w-0 break-words text-fluid-2xs text-gray-900">{children}</div>
        </div>
      );
    }
    return (
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-1 gap-y-0 leading-tight">
        <div className="shrink-0 text-[12px] font-medium text-gray-500">{label}</div>
        <div className="min-w-0 flex-1 break-words text-fluid-2xs text-gray-900">{children}</div>
      </div>
    );
  }
  return (
    <div className="min-w-0 px-3 py-2.5 sm:grid sm:grid-cols-[7.5rem_1fr] sm:items-start sm:gap-3 sm:px-4 sm:py-3">
      <div className="mb-0.5 text-fluid-xs font-medium text-gray-500 sm:mb-0 sm:pt-0.5">{label}</div>
      <div className="min-w-0 break-words text-fluid-sm text-gray-900">{children}</div>
    </div>
  );
}

export function TeamInquiryDetailModal({
  item: initialItem,
  onClose,
  enableHappyCall,
  onHappyCallComplete,
  onPreferredDateChange,
  onInquiryPatched,
  viewerTeamLeaderId,
}: {
  item: InquiryItem;
  onClose: () => void;
  /** 팀장 화면에서만 해피콜 완료 버튼 */
  enableHappyCall?: boolean;
  onHappyCallComplete?: () => Promise<void>;
  onPreferredDateChange?: (preferredDate: string) => Promise<void>;
  /** PATCH 응답으로 상세 state 갱신 (미팅 시각·검수 상태 등) */
  onInquiryPatched?: (next: InquiryItem) => void;
  /** 설정 시 본인 배정일·배정자·공동 배정 행 표시 (배정목록 등) */
  viewerTeamLeaderId?: string | null;
}) {
  const { labels: timeSlotLabels } = useOrderFormTimeSlotLabels();
  const [item, setItem] = useState(initialItem);
  const teamToken = useSyncExternalStore(subscribeTeamAuth, getTeamToken, () => null);
  const staffTenantSlug = useStaffTenantSlugForLinks(teamToken);
  const [customerOrderOpen, setCustomerOrderOpen] = useState(false);
  const [pgRequiredOpen, setPgRequiredOpen] = useState(false);
  const [cardPayChecking, setCardPayChecking] = useState(false);
  const [cashbillOpen, setCashbillOpen] = useState(false);
  const hasInspectionModule = useHasTenantFeature('mod_inspection');
  const location = useLocation();
  const previewKey = teamPreviewDepsKey(location.search);
  const inquiryReturnTo = buildTeamInquiryReturnTo(location, item.id);
  const [happySaving, setHappySaving] = useState(false);
  const [viewerMe, setViewerMe] = useState<TeamViewerMe | null>(null);
  const [shareCopyHint, setShareCopyHint] = useState<string | null>(null);
  const detailScrollRef = useRef<HTMLDivElement>(null);
  const { onFieldFocus: onDetailFieldFocus } = useModalScrollKeyboardAvoidance(detailScrollRef, true);
  useSuppressTeamMobileBottomNav(true);

  useEffect(() => {
    setItem(initialItem);
  }, [initialItem]);

  useEffect(() => {
    if (!teamToken || !initialItem.id) return;
    let cancelled = false;
    void getTeamInquiry(teamToken, initialItem.id)
      .then((full) => {
        if (cancelled || !full || typeof full !== 'object') return;
        setItem(full as InquiryItem);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [teamToken, initialItem.id, previewKey]);

  useEffect(() => {
    if (!teamToken || !item?.id) {
      setViewerMe(null);
      return;
    }
    let cancelled = false;
    void postTeamInquiryDetailViewed(teamToken, item.id)
      .then(() => {
        if (cancelled) return;
        const w = window as { __refreshTeamNavBadges?: () => void };
        w.__refreshTeamNavBadges?.();
      })
      .catch(() => {});
    void getTeamMe(teamToken)
      .then((me) => {
        if (!cancelled) setViewerMe(me);
      })
      .catch(() => {
        if (!cancelled) setViewerMe(null);
      });
    return () => {
      cancelled = true;
    };
  }, [teamToken, item.id, previewKey]);
  const [preferredDateInput, setPreferredDateInput] = useState(
    formatPreferredDateInputYmd(item.preferredDate) || '',
  );
  const [preferredDateSaving, setPreferredDateSaving] = useState(false);
  const canHappy = enableHappyCall && isHappyCallEligible(item.status, item.preferredDate);
  const showHappyBlock = enableHappyCall && item.preferredDate;
  const inspectionFooterBtn = teamInspectionFooterButton(item);

  useEffect(() => {
    setShareCopyHint(null);
  }, [item.id]);

  const handleHappyCallComplete = async () => {
    if (!onHappyCallComplete) return;
    setHappySaving(true);
    try {
      await onHappyCallComplete();
      onClose();
    } catch (e) {
      alert(
        e instanceof Error
          ? e.message
          : `${teamT('team.alert.happyFail')}`,
      );
    } finally {
      setHappySaving(false);
    }
  };

  const handlePreferredDateSave = async () => {
    if (!onPreferredDateChange) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(preferredDateInput)) {
      alert(teamT('team.alert.prefInvalid'));
      return;
    }
    setPreferredDateSaving(true);
    try {
      await onPreferredDateChange(preferredDateInput);
      onClose();
    } catch (e) {
      alert(
        e instanceof Error
          ? e.message
          : `${teamT('team.alert.prefFail')}`,
      );
    } finally {
      setPreferredDateSaving(false);
    }
  };

  const showExternalShareCopy =
    Boolean(teamToken) &&
    (viewerMe?.role === 'EXTERNAL_PARTNER' || Boolean(viewerMe?.previewExternal));

  const isExternalCompact = showExternalShareCopy;

  const showCardPayment =
    Boolean(teamToken) &&
    viewerMe?.role !== 'EXTERNAL_PARTNER' &&
    !viewerMe?.previewExternal;
  const showCashbill = Boolean(teamToken) && viewerMe?.canIssueCashbill === true;
  const depositCtl = useTeamDepositExpectation(teamToken, item?.id ?? '', viewerMe?.role === 'TEAM_LEADER');
  const showBankDeposit = depositCtl.available;
  const footerActionCount = (showCardPayment ? 1 : 0) + (showBankDeposit ? 1 : 0) + (showCashbill ? 1 : 0) + 1;

  const handleOpenCardPayment = useCallback(() => {
    const token = getTeamToken();
    if (!token || cardPayChecking) return;
    setCardPayChecking(true);
    void fetchCardPaymentPrefill(token, item.id)
      .then((res) => {
        if (!res.pgConnected) {
          setPgRequiredOpen(true);
          return;
        }
        const q = new URLSearchParams({ inquiryId: item.id });
        window.open(`${TEAM_CARD_PAYMENT_PATH}?${q}`, '_blank', 'noopener,noreferrer');
      })
      .catch(() => setPgRequiredOpen(true))
      .finally(() => setCardPayChecking(false));
  }, [cardPayChecking, item.id]);

  const handleShareCopy = useCallback(async () => {
    setShareCopyHint(null);
    const ok = await copyTextToClipboard(buildTeamInquiryShareClipText(item, timeSlotLabels));
    setShareCopyHint(ok ? teamBiPlain('team.modal.copyShareDone') : teamBiPlain('team.modal.copyShareFail'));
    window.setTimeout(() => setShareCopyHint(null), 1800);
  }, [item]);

  const effectiveViewerId = viewerTeamLeaderId ?? viewerMe?.id ?? null;
  const coLeadersSummary = effectiveViewerId ? coLeadersSummaryForViewer(item, effectiveViewerId) : null;
  const mine = effectiveViewerId ? myAssignmentForViewer(item, effectiveViewerId) : null;
  const primaryCustomerTitle = inquiryPrimaryCustomerLabel(item);
  const scheduleMemoTrim = item.scheduleMemo?.trim() ?? '';
  const showScheduleMemoRow =
    scheduleMemoTrim.length > 0 && scheduleMemoTrim !== primaryCustomerTitle;
  const customerOrderNotesTrim = effectiveCustomerOrderNotes({
    specialNotes: item.specialNotes,
    orderForm: item.orderForm,
  }).trim();

  const modal = (
    <div
      className="fixed inset-0 z-[100] flex items-end justify-center bg-black/45 p-0 sm:items-center sm:p-4"
      onClick={onClose}
      role="presentation"
    >
      <div
        className="flex max-h-[min(92dvh,100svh)] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:max-h-[88vh] sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="team-inquiry-detail-title"
      >
        <header
          className={`shrink-0 border-b border-gray-200 bg-white sm:rounded-t-2xl ${
            isExternalCompact ? 'flex flex-col gap-1 px-3 pb-2 pt-3' : 'flex items-start justify-between gap-3 px-4 pb-3 pt-4'
          }`}
        >
          {isExternalCompact ? (
            <>
              <div className="flex min-w-0 items-center gap-2">
                <h2
                  id="team-inquiry-detail-title"
                  className="min-w-0 flex-1 truncate text-base font-semibold text-gray-900"
                >
                  {primaryCustomerTitle}
                </h2>
                <CardPaymentDoneMark paid={inquiryHasApprovedCardPayment(item)} />
                <div className="flex shrink-0 items-center gap-1">
                  {showExternalShareCopy ? (
                    <button
                      type="button"
                      onClick={() => void handleShareCopy()}
                      className="shrink-0 rounded-lg border border-gray-300 bg-white px-2 py-1 text-fluid-2xs font-medium text-gray-700 hover:bg-gray-50 active:bg-gray-100 touch-manipulation"
                      title={teamBiPlain('team.modal.copyShareOrderTitle')}
                      aria-live="polite"
                    >
                      {shareCopyHint ?? teamBiPlain('team.modal.copyShareOrder')}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={onClose}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-gray-500 hover:bg-gray-100 hover:text-gray-800 touch-manipulation"
                    aria-label={teamBiPlain('team.common.close')}
                  >
                    <CloseMiniIcon className="h-4 w-4" />
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {item.inquiryNumber ? (
                  <span className="rounded-md bg-gray-900 px-2 py-0.5 font-mono text-fluid-2xs font-medium tabular-nums text-white">
                    {item.inquiryNumber}
                  </span>
                ) : null}
                <TeamInquiryStatusBi code={item.status} />
                {enableHappyCall ? <TeamHappyCallBadge item={item} /> : null}
                <ReceiptIssuedBadges cash={inquiryHasIssuedCashbill(item)} tax={inquiryHasIssuedTaxInvoice(item)} />
                {hasInspectionModule && enableHappyCall ? (
                  <TeamInspectionStatusBadge item={item} />
                ) : hasInspectionModule ? (
                  <InspectionProgressBadge summary={item.inspectionSummary} />
                ) : null}
                {item.orderForm?.template && !item.orderForm.template.isDefault ? (
                  <OrderFormTemplateBadge template={item.orderForm.template} />
                ) : null}
              </div>
            </>
          ) : (
            <>
          <div className="min-w-0 flex-1">
            <p className="text-fluid-xs text-gray-500">
              <TeamBiLine id="team.modal.detailTitle" koClassName="text-fluid-xs text-gray-500" />
            </p>
            <div className="mt-0.5 flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-2">
              <h2
                id="team-inquiry-detail-title"
                className="min-w-0 truncate text-lg font-semibold text-gray-900 sm:flex-1"
              >
                {primaryCustomerTitle}
              </h2>
              <CardPaymentDoneMark paid={inquiryHasApprovedCardPayment(item)} />
              <div className="flex flex-wrap items-center gap-1.5 sm:shrink-0 sm:whitespace-nowrap">
                {item.inquiryNumber ? (
                  <span className="rounded-md bg-gray-900 px-2 py-0.5 font-mono text-fluid-2xs font-medium tabular-nums text-white">
                    {item.inquiryNumber}
                  </span>
                ) : null}
                <TeamInquiryStatusBi code={item.status} />
                {enableHappyCall ? <TeamHappyCallBadge item={item} /> : null}
                <ReceiptIssuedBadges cash={inquiryHasIssuedCashbill(item)} tax={inquiryHasIssuedTaxInvoice(item)} />
                {hasInspectionModule && enableHappyCall ? (
                  <TeamInspectionStatusBadge item={item} />
                ) : hasInspectionModule ? (
                  <InspectionProgressBadge summary={item.inspectionSummary} />
                ) : null}
                {item.orderForm?.template && !item.orderForm.template.isDefault ? (
                  <OrderFormTemplateBadge template={item.orderForm.template} />
                ) : null}
              </div>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {showExternalShareCopy ? (
              <button
                type="button"
                onClick={() => void handleShareCopy()}
                className="shrink-0 rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-fluid-xs font-medium text-gray-700 hover:bg-gray-50 active:bg-gray-100 touch-manipulation"
                title={teamBiPlain('team.modal.copyShareOrderTitle')}
                aria-live="polite"
              >
                {shareCopyHint ?? teamBiPlain('team.modal.copyShareOrder')}
              </button>
            ) : null}
            <button
              type="button"
              onClick={onClose}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-gray-500 hover:bg-gray-100 hover:text-gray-800 touch-manipulation"
              aria-label={teamBiPlain('team.common.close')}
            >
              <CloseMiniIcon className="h-5 w-5" />
            </button>
          </div>
            </>
          )}
        </header>

        <div
          ref={detailScrollRef}
          onFocusCapture={onDetailFieldFocus}
          className={`modal-form-scroll-surface min-h-0 flex-1 overflow-y-auto overscroll-y-contain ${
            isExternalCompact ? 'px-2.5 py-1.5' : 'px-4 py-4'
          }`}
        >
          <div className={`flex flex-col ${isExternalCompact ? 'gap-1' : 'gap-4'}`}>
            {item.orderForm?.token ? (
              <div className="min-w-0">
                <button
                  type="button"
                  onClick={() => setCustomerOrderOpen(true)}
                  className="inline-flex min-h-10 w-full items-center justify-center rounded-lg border border-slate-300 bg-white px-3 text-fluid-xs font-medium text-slate-800 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2 active:bg-slate-100 disabled:pointer-events-none disabled:opacity-50"
                  title="고객이 작성하고 서명한 발주서와 이용규정을 보여 줍니다."
                >
                  고객 발주서
                </button>
                <p className="mt-1 text-fluid-2xs leading-snug text-slate-500">
                  현장에서 고객에게 서명한 발주서와 이용규정을 보여 줍니다.
                </p>
              </div>
            ) : null}
            <TeamAssignedLeadersBlock item={item} viewerId={effectiveViewerId} compact={isExternalCompact} />
            {isExternalCompact ? (
              <>
                {item.tenantShare?.role === 'TARGET' ? (
                  <PartnerReceivedBanner share={item.tenantShare} compact />
                ) : item.marketplaceHandoffAsBuyer ? (
                  <MarketplaceHandoffBuyerBanner meta={item.marketplaceHandoffAsBuyer} compact />
                ) : null}
                <TeamModalSection
                  compact
                  title={
                    <TeamBiLine
                      id="team.modal.section.customerSite"
                      koClassName="text-fluid-2xs font-semibold text-slate-500"
                    />
                  }
                >
                  <TeamModalRow
                    compact
                    label={<TeamBiLine id="team.modal.row.createdAt" koClassName="text-fluid-2xs font-medium text-gray-500" />}
                  >
                    <span className="tabular-nums text-gray-800">{formatDateCompactWithWeekday(item.createdAt)}</span>
                  </TeamModalRow>
                  <TeamModalRow
                    compact
                    label={<TeamBiLine id="team.modal.row.marketer" koClassName="text-fluid-2xs font-medium text-gray-500" />}
                  >
                    {(() => {
                      const m = marketerInfo(item);
                      return (
                        <span className="inline-flex flex-wrap items-center gap-1.5">
                          <span className="text-gray-900">{m.name}</span>
                          {m.phone ? (
                            <a
                              href={`tel:${m.phone}`}
                              className="inline-flex items-center rounded border border-blue-200 bg-blue-50 px-1.5 py-px text-fluid-2xs font-medium text-blue-700"
                            >
                              <TeamBiInline id="team.common.phoneCall" />
                            </a>
                          ) : null}
                        </span>
                      );
                    })()}
                  </TeamModalRow>
                  {showScheduleMemoRow ? (
                    <TeamModalRow
                      compact
                      label={
                        <TeamBiLine id="team.modal.row.scheduleTitle" koClassName="text-fluid-2xs font-medium text-gray-500" />
                      }
                    >
                      <span className="text-gray-900">{scheduleMemoTrim}</span>
                    </TeamModalRow>
                  ) : null}
                  <TeamModalRow
                    compact
                    label={<TeamBiLine id="team.modal.row.phone" koClassName="text-fluid-2xs font-medium text-gray-500" />}
                  >
                    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-0">
                      <a href={`tel:${item.customerPhone}`} className="font-medium text-blue-700 underline underline-offset-2">
                        {item.customerPhone}
                      </a>
                      {teamInquiryShowsField(item, 'customerPhone2') && item.customerPhone2?.trim() ? (
                        <a href={`tel:${item.customerPhone2}`} className="text-blue-700 underline underline-offset-2">
                          {item.customerPhone2}
                        </a>
                      ) : null}
                    </span>
                  </TeamModalRow>
                  <TeamModalRow
                    compact
                    label={<TeamBiLine id="team.modal.row.address" koClassName="text-fluid-2xs font-medium text-gray-500" />}
                  >
                    <span className="text-gray-800">
                      {item.address}
                      {item.addressDetail ? <span className="text-gray-600"> {item.addressDetail}</span> : null}
                    </span>
                  </TeamModalRow>
                  {teamInquiryShowsPropertySection(item) || formatTeamInquiryStructure(item) !== teamT('team.common.emDash') ? (
                    <TeamModalRow
                      compact
                      label={<TeamBiLine id="team.modal.row.area" koClassName="text-fluid-2xs font-medium text-gray-500" />}
                    >
                      <span className="inline-flex flex-wrap items-center gap-1 text-gray-800">
                        <span>
                          {[
                            teamInquiryShowsField(item, 'areaPyeong') ? formatTeamInquiryAreaSummary(item) : '',
                            formatTeamInquiryStructure(item),
                            teamInquiryShowsField(item, 'propertyType')
                              ? teamInquiryPropertyTypeDisplay(item)
                              : '',
                            teamInquiryShowsField(item, 'buildingType')
                              ? teamInquiryBuildingTypeDisplay(item)
                              : '',
                          ]
                            .filter((part) => part && part !== teamT('team.common.emDash'))
                            .join(' · ') || teamT('team.common.emDash')}
                        </span>
                        <OneRoomStructureChips
                          isOneRoom={item.isOneRoom}
                          oneRoomLoft={item.oneRoomLoft}
                          oneRoomSlidingPartition={item.oneRoomSlidingPartition}
                          structureBalconyNonExpanded={item.structureBalconyNonExpanded}
                          structurePartitionWall={item.structurePartitionWall}
                          structureOutdoorTerrace={item.structureOutdoorTerrace}
                          createdAt={item.createdAt}
                        />
                      </span>
                    </TeamModalRow>
                  ) : null}
                  <TeamInquiryIntakeAnswers item={item} compact />
                  {teamInquiryShowsField(item, 'professionalOptions') &&
                  item.professionalOptions &&
                  item.professionalOptions.length > 0 ? (
                    <TeamModalRow
                      compact
                      label={
                        <TeamBiLine id="team.modal.row.professional" koClassName="text-fluid-2xs font-medium text-gray-500" />
                      }
                    >
                      <span className="inline-flex flex-wrap items-center gap-1">
                        {item.professionalOptions.map((opt) => (
                          <span
                            key={opt.id}
                            className="inline-flex items-center gap-0.5 rounded border border-gray-200 bg-gray-50 px-1.5 py-px text-fluid-2xs text-gray-800"
                          >
                            {opt.emoji ? `${opt.emoji} ` : ''}
                            {opt.label}
                          </span>
                        ))}
                      </span>
                    </TeamModalRow>
                  ) : null}
                  <TeamModalRow
                    compact
                    compactStacked
                    label={<TeamBiLine id="team.modal.row.crew" koClassName="text-fluid-2xs font-medium text-gray-500" />}
                  >
                    {(() => {
                      const count = item.crewMemberCount ?? 0;
                      const list = resolveInquiryCrewMemberContacts(item);
                      if (list.length === 0) {
                        return (
                          <TeamBiLine
                            id="team.modal.crewCount"
                            vars={{ count: String(count) }}
                            koClassName="text-fluid-xs text-gray-800"
                          />
                        );
                      }
                      return (
                        <div className="min-w-0 w-full space-y-1">
                          <TeamBiLine id="team.modal.crewCount" vars={{ count: String(count) }} />
                          <TeamCrewMemberContactChips item={item} />
                        </div>
                      );
                    })()}
                  </TeamModalRow>
                  <TeamModalRow
                    compact
                    label={
                      <TeamBiLine id="team.modal.row.preferredDate" koClassName="text-fluid-2xs font-medium text-gray-500" />
                    }
                  >
                    <span className="tabular-nums text-gray-800">
                      {item.preferredDate
                        ? formatDateCompactWithWeekday(item.preferredDate)
                        : teamBiPlain('team.common.emDash')}
                      {' · '}
                      {formatScheduleLine(item, timeSlotLabels)}
                    </span>
                  </TeamModalRow>
                  {customerOrderNotesTrim ? (
                    <TeamModalRow
                      compact
                      compactStacked
                      label={
                        <TeamBiLine
                          id="team.modal.section.orderNotes"
                          koClassName="text-[12px] font-medium text-gray-500"
                        />
                      }
                    >
                      <span className="whitespace-pre-wrap break-words leading-snug text-gray-800">
                        {customerOrderNotesTrim}
                      </span>
                    </TeamModalRow>
                  ) : null}
                </TeamModalSection>
              </>
            ) : (
              <>
            <TeamModalSection
              title={<TeamBiLine id="team.modal.section.inquiry" koClassName="text-fluid-xs font-semibold text-gray-600" />}
            >
              <TeamModalRow
                label={<TeamBiLine id="team.modal.row.createdAt" koClassName="text-fluid-xs font-medium text-gray-500" />}
              >
                <span className="tabular-nums text-gray-800">{formatDateCompactWithWeekday(item.createdAt)}</span>
              </TeamModalRow>
              <TeamModalRow
                label={<TeamBiLine id="team.modal.row.marketer" koClassName="text-fluid-xs font-medium text-gray-500" />}
              >
                {(() => {
                  const m = marketerInfo(item);
                  return (
                    <div className="flex items-center gap-2">
                      <span className="text-gray-900">{m.name}</span>
                      {m.phone ? (
                        <a
                          href={`tel:${m.phone}`}
                          className="inline-flex items-center rounded border border-blue-200 bg-blue-50 px-2 py-0.5 text-fluid-2xs font-medium text-blue-700"
                        >
                          <TeamBiInline id="team.common.phoneCall" />
                        </a>
                      ) : null}
                    </div>
                  );
                })()}
              </TeamModalRow>
              {showScheduleMemoRow ? (
                <TeamModalRow
                  label={<TeamBiLine id="team.modal.row.scheduleTitle" koClassName="text-fluid-xs font-medium text-gray-500" />}
                >
                  <span className="text-gray-900">{scheduleMemoTrim}</span>
                </TeamModalRow>
              ) : null}
            </TeamModalSection>

            {item.tenantShare?.role === 'TARGET' ? (
              <PartnerReceivedBanner share={item.tenantShare} />
            ) : item.marketplaceHandoffAsBuyer ? (
              <MarketplaceHandoffBuyerBanner meta={item.marketplaceHandoffAsBuyer} />
            ) : null}

            {effectiveViewerId && mine ? (
              <TeamModalSection
                title={<TeamBiLine id="team.modal.section.assignmentMine" koClassName="text-fluid-xs font-semibold text-gray-600" />}
              >
                <TeamModalRow
                  label={<TeamBiLine id="team.modal.row.assignedAt" koClassName="text-fluid-xs font-medium text-gray-500" />}
                >
                  <span className="tabular-nums text-gray-800">{formatAssignedAtModal(mine.assignedAt)}</span>
                </TeamModalRow>
                <TeamModalRow
                  label={<TeamBiLine id="team.modal.row.assigner" koClassName="text-fluid-xs font-medium text-gray-500" />}
                >
                  <span className="text-gray-800">{mine.assignedBy?.name ?? teamBiPlain('team.common.emDash')}</span>
                </TeamModalRow>
                <TeamModalRow
                  label={<TeamBiLine id="team.modal.row.coLeaders" koClassName="text-fluid-xs font-medium text-gray-500" />}
                >
                  {coLeadersSummary === '—' ? (
                    <span className="text-gray-800">{teamBiPlain('team.common.emDash')}</span>
                  ) : (
                    <TeamCoLeadersListHint item={item} viewerId={effectiveViewerId} className="" />
                  )}
                </TeamModalRow>
              </TeamModalSection>
            ) : null}

            <TeamModalSection
              title={<TeamBiLine id="team.modal.section.customerSite" koClassName="text-fluid-xs font-semibold text-gray-600" />}
            >
              <TeamModalRow
                label={<TeamBiLine id="team.modal.row.phone" koClassName="text-fluid-xs font-medium text-gray-500" />}
              >
                <div className="space-y-1.5">
                  <a href={`tel:${item.customerPhone}`} className="inline-block font-medium text-blue-700 underline underline-offset-2">
                    {item.customerPhone}
                  </a>
                  {teamInquiryShowsField(item, 'customerPhone2') && item.customerPhone2?.trim() ? (
                    <div>
                      <span className="mr-1 text-fluid-xs text-gray-500 inline-block align-middle">
                        <TeamBiLine id="team.modal.phoneSecondary" koClassName="text-fluid-xs text-gray-500" />
                      </span>
                      <a
                        href={`tel:${item.customerPhone2}`}
                        className="inline-block text-blue-700 underline underline-offset-2"
                      >
                        {item.customerPhone2}
                      </a>
                    </div>
                  ) : null}
                </div>
              </TeamModalRow>
              <TeamModalRow
                label={<TeamBiLine id="team.modal.row.address" koClassName="text-fluid-xs font-medium text-gray-500" />}
              >
                <p className="leading-relaxed text-gray-800">
                  {item.address}
                  {item.addressDetail ? <span className="text-gray-600"> {item.addressDetail}</span> : null}
                </p>
              </TeamModalRow>
            </TeamModalSection>

            <TeamModalSection
              title={<TeamBiLine id="team.modal.section.property" koClassName="text-fluid-xs font-semibold text-gray-600" />}
            >
              {teamInquiryShowsField(item, 'areaPyeong') ? (
                <TeamModalRow
                  label={<TeamBiLine id="team.modal.row.area" koClassName="text-fluid-xs font-medium text-gray-500" />}
                >
                  <span className="inline-flex flex-wrap items-center gap-1 text-gray-800">
                    {formatTeamInquiryAreaSummary(item)}
                    <OneRoomStructureChips
                      isOneRoom={item.isOneRoom}
                      oneRoomLoft={item.oneRoomLoft}
                      oneRoomSlidingPartition={item.oneRoomSlidingPartition}
                      structureBalconyNonExpanded={item.structureBalconyNonExpanded}
                      structurePartitionWall={item.structurePartitionWall}
                      structureOutdoorTerrace={item.structureOutdoorTerrace}
                      createdAt={item.createdAt}
                    />
                  </span>
                </TeamModalRow>
              ) : hasOneRoomStructureChipContent(item) ? (
                <TeamModalRow
                  label={<TeamBiLine id="team.modal.row.area" koClassName="text-fluid-xs font-medium text-slate-500" />}
                >
                  <OneRoomStructureChips
                    isOneRoom={item.isOneRoom}
                    oneRoomLoft={item.oneRoomLoft}
                    oneRoomSlidingPartition={item.oneRoomSlidingPartition}
                    structureBalconyNonExpanded={item.structureBalconyNonExpanded}
                    structurePartitionWall={item.structurePartitionWall}
                    structureOutdoorTerrace={item.structureOutdoorTerrace}
                    createdAt={item.createdAt}
                  />
                </TeamModalRow>
              ) : null}
              {formatTeamInquiryStructure(item) !== teamT('team.common.emDash') ? (
                <TeamModalRow
                  label={<TeamBiLine id="team.modal.row.rooms" koClassName="text-fluid-xs font-medium text-gray-500" />}
                >
                  <span className="text-gray-800">{formatTeamInquiryStructure(item)}</span>
                </TeamModalRow>
              ) : null}
              {teamInquiryShowsField(item, 'propertyType') && teamInquiryPropertyTypeDisplay(item) ? (
                <TeamModalRow
                  label={<TeamBiLine id="team.modal.row.buildingType" koClassName="text-fluid-xs font-medium text-gray-500" />}
                >
                  <span className="text-gray-800">{teamInquiryPropertyTypeDisplay(item)}</span>
                </TeamModalRow>
              ) : null}
              {teamInquiryShowsField(item, 'buildingType') && teamInquiryBuildingTypeDisplay(item) ? (
                <TeamModalRow
                  label={<span className="text-fluid-xs font-medium text-slate-500">건물 형태</span>}
                >
                  <span className="text-slate-800">{teamInquiryBuildingTypeDisplay(item)}</span>
                </TeamModalRow>
              ) : null}
              {teamInquiryShowsMoveIn(item) && formatInquiryMoveInSummary(item) !== '—' ? (
                <TeamModalRow
                  label={
                    <span className="text-fluid-xs font-medium text-gray-500">이사 구분 · 날짜</span>
                  }
                >
                  <span className="text-gray-800">{formatInquiryMoveInSummary(item)}</span>
                </TeamModalRow>
              ) : null}
              <TeamInquiryIntakeAnswers item={item} />
              {teamInquiryShowsField(item, 'professionalOptions') &&
              item.professionalOptions &&
              item.professionalOptions.length > 0 ? (
                <TeamModalRow
                  label={<TeamBiLine id="team.modal.row.professional" koClassName="text-fluid-xs font-medium text-gray-500" />}
                >
                  <ul className="flex flex-wrap items-center gap-1.5">
                    {item.professionalOptions.map((opt) => (
                      <li
                        key={opt.id}
                        className="inline-flex items-center gap-1 rounded-md border border-gray-200 bg-gray-50 px-2 py-0.5 text-fluid-xs font-medium text-gray-800"
                      >
                        {opt.color ? (
                          <span
                            aria-hidden
                            className="inline-block h-2.5 w-2.5 shrink-0 rounded-full border border-gray-300/80"
                            style={{ backgroundColor: opt.color }}
                          />
                        ) : null}
                        <span>
                          {opt.emoji ? `${opt.emoji} ` : ''}
                          {opt.label}
                        </span>
                      </li>
                    ))}
                  </ul>
                </TeamModalRow>
              ) : null}
              <TeamModalRow
                label={<TeamBiLine id="team.modal.row.crew" koClassName="text-fluid-xs font-medium text-gray-500" />}
              >
                {(() => {
                  const count = item.crewMemberCount ?? 0;
                  const list = resolveInquiryCrewMemberContacts(item);
                  if (list.length === 0) {
                    return (
                      <span className="text-gray-800">
                        <TeamBiLine id="team.modal.crewCount" vars={{ count: String(count) }} koClassName="text-fluid-sm text-gray-800" />
                      </span>
                    );
                  }
                  return (
                    <div className="space-y-1.5">
                      <span className="text-fluid-2xs text-gray-500 inline-block">
                        <TeamBiLine id="team.modal.crewCount" vars={{ count: String(count) }} />
                      </span>
                      <TeamCrewMemberContactChips item={item} />
                    </div>
                  );
                })()}
              </TeamModalRow>
              <TeamModalRow
                label={<TeamBiLine id="team.modal.row.meetingTime" koClassName="text-fluid-xs font-medium text-gray-500" />}
              >
                <TeamInquiryMeetingTimeBlock
                  item={item}
                  teamToken={teamToken}
                  onInquiryPatched={(next) => {
                    setItem(next);
                    onInquiryPatched?.(next);
                  }}
                />
              </TeamModalRow>
            </TeamModalSection>

            <TeamModalSection
              title={<TeamBiLine id="team.modal.section.schedule" koClassName="text-fluid-xs font-semibold text-gray-600" />}
            >
              <TeamModalRow
                label={<TeamBiLine id="team.modal.row.preferredDate" koClassName="text-fluid-xs font-medium text-gray-500" />}
              >
                <span className="tabular-nums text-gray-800">
                  {item.preferredDate ? formatDateCompactWithWeekday(item.preferredDate) : teamBiPlain('team.common.emDash')}
                </span>
              </TeamModalRow>
              <TeamModalRow
                label={<TeamBiLine id="team.modal.row.preferredTime" koClassName="text-fluid-xs font-medium text-gray-500" />}
              >
                <span className="text-gray-800">{formatScheduleLine(item, timeSlotLabels)}</span>
              </TeamModalRow>
            </TeamModalSection>

              </>
            )}

            <details className={`overflow-hidden ${isExternalCompact ? EXTERNAL_DETAILS : 'rounded-lg border border-gray-200'}`}>
              <summary
                className={
                  isExternalCompact
                    ? EXTERNAL_SUMMARY
                    : 'cursor-pointer select-none bg-gray-50 px-3 py-2.5 text-fluid-sm text-gray-700 hover:bg-gray-100'
                }
              >
                <TeamBiLine
                  id="team.modal.historySummary"
                  koClassName={isExternalCompact ? 'text-fluid-2xs text-gray-600' : 'text-fluid-sm text-gray-700'}
                />
                {isExternalCompact ? (
                  <ChevronDownMini className="h-3.5 w-3.5 shrink-0 text-gray-400 transition-transform group-open:rotate-180" />
                ) : null}
              </summary>
              <div className={`border-t border-gray-100 bg-white ${isExternalCompact ? 'p-1.5' : 'p-3'}`}>
                <InquiryChangeHistoryBlock
                  logs={item.changeLogs}
                  hideMarketerOnlyLines
                  className="mb-0 border-0 bg-transparent p-0"
                  showEmptyHint
                  sectionHeading={teamBiPlain('team.changeHistory.heading')}
                  emptyHintText={teamBiPlain('team.changeHistory.empty')}
                />
              </div>
            </details>

            {onPreferredDateChange ? (
              <div
                className={`border border-blue-200/80 bg-blue-50/60 ${
                  isExternalCompact ? 'rounded p-2' : 'rounded-xl p-3 shadow-sm sm:p-3.5'
                }`}
              >
                <TeamBiLine
                  id="team.modal.prefDateTitle"
                  koClassName={
                    isExternalCompact
                      ? 'text-fluid-2xs font-semibold text-blue-950'
                      : 'text-fluid-xs font-semibold text-blue-950'
                  }
                />
                <div className={isExternalCompact ? 'mt-0.5' : 'mt-1'}>
                  <TeamBiLine
                    id="team.modal.prefDateHint"
                    koClassName={
                      isExternalCompact
                        ? 'text-[12px] leading-snug text-blue-900/75'
                        : 'text-fluid-2xs text-blue-900/80'
                    }
                  />
                </div>
                <div
                  className={`flex flex-wrap items-center gap-1.5 ${
                    isExternalCompact ? 'mt-1.5' : 'mt-2'
                  }`}
                >
                  <input
                    type="date"
                    value={preferredDateInput}
                    onChange={(e) => setPreferredDateInput(e.target.value)}
                    className={`min-w-0 flex-1 rounded-md border border-blue-300 bg-white tabular-nums [color-scheme:light] ${
                      isExternalCompact
                        ? 'h-8 min-h-8 px-2 py-1 text-fluid-2xs'
                        : 'min-h-10 px-2.5 py-1.5 text-fluid-sm'
                    }`}
                  />
                  <button
                    type="button"
                    disabled={preferredDateSaving}
                    onClick={() => void handlePreferredDateSave()}
                    className={`shrink-0 rounded-md bg-blue-600 font-medium text-white hover:bg-blue-700 disabled:opacity-50 ${
                      isExternalCompact
                        ? 'h-8 min-h-8 px-2.5 text-fluid-2xs'
                        : 'min-h-10 px-3.5 text-fluid-sm'
                    }`}
                  >
                    {preferredDateSaving ? (
                      <TeamBiLine
                        id="team.common.saving"
                        koClassName={
                          isExternalCompact
                            ? 'text-fluid-2xs font-medium text-white'
                            : 'text-fluid-sm font-medium text-white'
                        }
                      />
                    ) : (
                      <TeamBiLine
                        id="team.modal.prefDateSave"
                        koClassName={
                          isExternalCompact
                            ? 'text-fluid-2xs font-medium text-white'
                            : 'text-fluid-sm font-medium text-white'
                        }
                      />
                    )}
                  </button>
                </div>
              </div>
            ) : null}

            {customerOrderNotesTrim && !isExternalCompact ? (
              <TeamModalSection
                title={<TeamBiLine id="team.modal.section.orderNotes" koClassName="text-fluid-xs font-semibold text-gray-600" />}
              >
                <div className="border-l-4 border-emerald-400 bg-emerald-50/70 px-3 py-3 text-fluid-sm leading-relaxed text-emerald-950 sm:px-4 whitespace-pre-wrap break-words">
                  {customerOrderNotesTrim}
                </div>
              </TeamModalSection>
            ) : null}

            {effectiveTeamSharedAdminNotes({
              memo: item.memo,
              specialNotes: item.specialNotes,
              orderForm: item.orderForm,
            }).trim() ? (
              <TeamModalSection
                compact={isExternalCompact}
                title={<TeamBiLine id="team.modal.section.sharedNotes" koClassName="text-fluid-xs font-semibold text-gray-600" />}
              >
                <div
                  className={
                    isExternalCompact
                      ? EXTERNAL_PLAIN_TEXT
                      : 'border-l-4 border-violet-400 bg-violet-50/75 px-3 py-3 text-fluid-sm leading-relaxed text-violet-950 sm:px-4 whitespace-pre-wrap break-words'
                  }
                >
                  {effectiveTeamSharedAdminNotes({
                    memo: item.memo,
                    specialNotes: item.specialNotes,
                    orderForm: item.orderForm,
                  })}
                </div>
              </TeamModalSection>
            ) : null}

            {teamToken && viewerMe?.role === 'TEAM_LEADER' ? (
              <TeamModalSection
                title={
                  <span className="text-fluid-xs font-semibold text-gray-600">견적서</span>
                }
              >
                <TeamQuotationInquiryLinkPanel
                  token={teamToken}
                  inquiryId={item.id}
                  inquiryNumber={item.inquiryNumber}
                  customerName={item.customerName}
                  returnTo={inquiryReturnTo}
                />
              </TeamModalSection>
            ) : null}

            <InquirySettlementPanel
              inquiryId={item.id}
              token={teamToken}
              serviceTotalAmount={item.serviceTotalAmount}
              serviceDepositAmount={item.serviceDepositAmount}
              serviceBalanceAmount={item.serviceBalanceAmount}
              initialExtraCharges={item.extraCharges}
              initialAdditionalReceipts={item.additionalReceipts}
              tenantShare={item.tenantShare ?? null}
              compact={isExternalCompact}
              issuedBreakdown={
                item.orderForm?.extraWorks?.length
                  ? orderFormAmountTableRows({
                      baseLabel: cleaningKindOption(item.orderForm.prefillAnswers?.cleaningKind)?.label ?? '기본 청소',
                      baseAmountWon: item.orderForm.baseAmount ?? null,
                      extraWorks: item.orderForm.extraWorks,
                      totalAmountWon: item.serviceTotalAmount ?? item.orderForm.totalAmount ?? null,
                    }).map((line) => ({
                      label: line.label.startsWith('추가 ') ? `예약 ${line.label}` : line.label,
                      value: line.value,
                    }))
                  : undefined
              }
            />
            <TeamDepositExpectationBox token={teamToken} inquiryId={item.id} ctl={depositCtl} />
            {teamToken && viewerMe?.role === 'TEAM_LEADER' ? (
              <TeamModalSection
                compact={isExternalCompact}
                title={<span className="text-fluid-xs font-semibold text-gray-600">가계부</span>}
              >
                <TeamHouseholdLedgerInquiryAddPanel
                  token={teamToken}
                  inquiryId={item.id}
                  inquiryNumber={item.inquiryNumber}
                  customerName={item.customerName}
                  compact={isExternalCompact}
                  hideHeader
                />
              </TeamModalSection>
            ) : null}
            {item.assignments.some((a) => a.teamLeader.role === 'EXTERNAL_PARTNER') && (
              <TeamModalSection
                compact={isExternalCompact}
                title={<TeamBiLine id="team.modal.section.externalFee" koClassName="text-fluid-xs font-semibold text-gray-600" />}
              >
                <TeamModalRow
                  compact={isExternalCompact}
                  label={<TeamBiLine id="team.modal.row.feeClaim" koClassName="text-fluid-xs font-medium text-gray-500" />}
                >
                  <span className="tabular-nums text-gray-900">
                    {item.externalTransferFee != null
                      ? `${item.externalTransferFee.toLocaleString('ko-KR')}원`
                      : teamBiPlain('team.modal.feeUnset')}
                  </span>
                </TeamModalRow>
              </TeamModalSection>
            )}

            {item.claimMemo?.trim() ? (
              <TeamModalSection
                compact={isExternalCompact}
                title={<TeamBiLine id="team.modal.section.csDisplay" koClassName="text-fluid-xs font-semibold text-gray-600" />}
              >
                <div
                  className={
                    isExternalCompact
                      ? EXTERNAL_PLAIN_TEXT
                      : 'border-l-4 border-amber-400 bg-amber-50/80 px-3 py-3 text-fluid-sm leading-relaxed text-amber-950 sm:px-4 whitespace-pre-wrap break-words'
                  }
                >
                  {item.claimMemo.trim()}
                </div>
              </TeamModalSection>
            ) : null}

            {showHappyBlock ? (
              <TeamModalSection
                title={<TeamBiLine id="team.modal.section.happy" koClassName="text-fluid-xs font-semibold text-gray-600" />}
              >
                <div className="px-3 py-3 sm:px-4">
                  {item.happyCallCompletedAt ? (
                    <div className="text-fluid-sm font-medium text-green-800">
                      <TeamBiLine id="team.modal.happyDone" koClassName="text-fluid-sm font-medium text-green-800" />
                      <span className="font-normal tabular-nums text-gray-700">
                        {new Date(item.happyCallCompletedAt).toLocaleString('ko-KR', {
                          timeZone: 'Asia/Seoul',
                          dateStyle: 'medium',
                          timeStyle: 'short',
                        })}
                      </span>
                    </div>
                  ) : canHappy ? (
                    <div className="text-fluid-sm leading-relaxed text-amber-900">
                      <TeamBiLine id="team.modal.happyTodo" koClassName="text-fluid-sm leading-relaxed text-amber-900" />
                    </div>
                  ) : (
                    <div className="text-fluid-sm text-gray-500">
                      <TeamBiLine id="team.modal.happyNa" koClassName="text-fluid-sm text-gray-500" />
                    </div>
                  )}
                </div>
              </TeamModalSection>
            ) : null}

            {item.orderForm?.id ? (
              isExternalCompact ? (
                <details className={EXTERNAL_DETAILS}>
                  <summary className={EXTERNAL_SUMMARY}>
                    <TeamBiLine id="team.modal.orderPhotosTitle" koClassName="text-fluid-2xs font-medium text-gray-600" />
                    <ChevronDownMini className="h-3.5 w-3.5 shrink-0 text-gray-400 transition-transform group-open:rotate-180" />
                  </summary>
                  <div className={EXTERNAL_DETAILS_BODY}>
                    {teamToken ? (
                      <AdminOrderFormPhotosPanel orderFormId={item.orderForm.id} token={teamToken} />
                    ) : (
                      <p className="text-fluid-2xs text-amber-800">
                        <TeamBiLine id="team.modal.loginMissing" koClassName="text-fluid-2xs text-amber-800" />
                      </p>
                    )}
                  </div>
                </details>
              ) : (
                <section className="min-w-0 overflow-hidden rounded-xl border border-emerald-200 bg-emerald-50/80">
                  <header className="flex min-h-[48px] items-center gap-2 px-4 py-3 text-fluid-sm font-medium text-emerald-950">
                    <TeamBiLine id="team.modal.orderPhotosTitle" koClassName="text-fluid-sm font-medium text-emerald-950" />
                  </header>
                  <div className="border-t border-emerald-200/80 px-4 pb-4 pt-1">
                    <div className="mb-3 text-fluid-xs text-emerald-900/85">
                      <TeamBiLine id="team.modal.orderPhotosHint" koClassName="text-fluid-xs text-emerald-900/85" />
                    </div>
                    {teamToken ? (
                      <AdminOrderFormPhotosPanel orderFormId={item.orderForm.id} token={teamToken} />
                    ) : (
                      <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-fluid-sm text-amber-900">
                        <TeamBiLine id="team.modal.loginMissing" koClassName="text-fluid-sm text-amber-900" />
                      </div>
                    )}
                  </div>
                </section>
              )
            ) : null}

            {isExternalCompact ? (
              <details className={EXTERNAL_DETAILS}>
                <summary className={EXTERNAL_SUMMARY}>
                  <TeamBiLine
                    id="team.modal.consultationSectionTitle"
                    koClassName="text-fluid-2xs font-medium text-gray-600"
                  />
                  <ChevronDownMini className="h-3.5 w-3.5 shrink-0 text-gray-400 transition-transform group-open:rotate-180" />
                </summary>
                <div className={`${EXTERNAL_DETAILS_BODY} space-y-1.5`}>
                  <div>
                    <p className="mb-px text-[12px] font-medium text-gray-500">
                      <TeamBiLine id="team.modal.consultationMemoLabel" koClassName="text-[12px] font-medium text-gray-500" />
                    </p>
                    <div className={EXTERNAL_PLAIN_TEXT}>
                      {item.consultationMemo?.trim() ? item.consultationMemo.trim() : '—'}
                    </div>
                  </div>
                  <div>
                    <p className="mb-px text-[12px] font-medium text-gray-500">
                      <TeamBiLine id="team.modal.consultationThumbsLabel" koClassName="text-[12px] font-medium text-gray-500" />
                    </p>
                    {teamToken ? (
                      <InquiryConsultationPhotosPanel inquiryId={item.id} variant="team" token={teamToken} embedded hideThumbLabel />
                    ) : (
                      <p className="text-fluid-2xs text-amber-800">
                        <TeamBiLine id="team.modal.loginMissing" koClassName="text-fluid-2xs text-amber-800" />
                      </p>
                    )}
                  </div>
                </div>
              </details>
            ) : (
              <section className="min-w-0 overflow-hidden rounded-xl border border-indigo-200 bg-indigo-50/75">
                <header className="flex min-h-[48px] items-center gap-2 px-4 py-3 text-fluid-sm font-medium text-indigo-950">
                  <TeamBiLine
                    id="team.modal.consultationSectionTitle"
                    koClassName="text-fluid-sm font-medium text-indigo-950"
                  />
                </header>
                <div className="space-y-4 border-t border-indigo-200/80 px-4 pb-4 pt-3">
                  <div>
                    <p className="mb-1.5 text-fluid-xs font-medium text-indigo-950">
                      <TeamBiLine
                        id="team.modal.consultationMemoLabel"
                        koClassName="text-fluid-xs font-medium text-indigo-950"
                      />
                    </p>
                    <div className="min-h-[2.5rem] whitespace-pre-wrap break-words rounded-lg border border-indigo-200/80 bg-white px-3 py-2.5 text-fluid-sm text-gray-900">
                      {item.consultationMemo?.trim() ? item.consultationMemo.trim() : '—'}
                    </div>
                  </div>
                  <div>
                    <p className="mb-1.5 text-fluid-xs font-medium text-indigo-950">
                      <TeamBiLine
                        id="team.modal.consultationThumbsLabel"
                        koClassName="text-fluid-xs font-medium text-indigo-950"
                      />
                    </p>
                    {teamToken ? (
                      <InquiryConsultationPhotosPanel inquiryId={item.id} variant="team" token={teamToken} embedded hideThumbLabel />
                    ) : (
                      <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-fluid-sm text-amber-900">
                        <TeamBiLine id="team.modal.loginMissing" koClassName="text-fluid-sm text-amber-900" />
                      </div>
                    )}
                  </div>
                </div>
              </section>
            )}

            <details className={isExternalCompact ? EXTERNAL_DETAILS : 'group min-w-0 overflow-hidden rounded-xl border border-blue-200 bg-blue-50/80 [&_summary::-webkit-details-marker]:hidden'}>
              <summary
                className={
                  isExternalCompact
                    ? EXTERNAL_SUMMARY
                    : 'flex min-h-[48px] cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-fluid-sm font-medium text-blue-950 hover:bg-blue-100/60 touch-manipulation select-none'
                }
              >
                <TeamBiLine
                  id="team.modal.cleaningPhotosSummary"
                  koClassName={isExternalCompact ? 'text-fluid-2xs font-medium text-gray-600' : 'text-fluid-sm font-medium text-blue-950'}
                />
                <ChevronDownMini
                  className={`shrink-0 transition-transform group-open:rotate-180 ${
                    isExternalCompact ? 'h-3.5 w-3.5 text-gray-400' : 'h-5 w-5 text-blue-800'
                  }`}
                />
              </summary>
              <div className={isExternalCompact ? EXTERNAL_DETAILS_BODY : 'border-t border-blue-200/80 px-4 pb-4 pt-1'}>
                {!isExternalCompact ? (
                  <div className="mb-3 text-fluid-xs text-blue-900/85">
                    <TeamBiLine id="team.modal.cleaningPhotosHint" koClassName="text-fluid-xs text-blue-900/85" />
                  </div>
                ) : null}
                {teamToken ? (
                  <InquiryCleaningPhotosPanel
                    inquiryId={item.id}
                    variant="team"
                    token={teamToken}
                    embedded
                    phasesToShow={['BEFORE', 'AFTER']}
                  />
                ) : (
                  <p className={isExternalCompact ? 'text-fluid-2xs text-amber-800' : 'rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-fluid-sm text-amber-900'}>
                    <TeamBiLine
                      id="team.modal.loginMissing"
                      koClassName={isExternalCompact ? 'text-fluid-2xs text-amber-800' : 'text-fluid-sm text-amber-900'}
                    />
                  </p>
                )}
              </div>
            </details>

            {isExternalCompact ? (
              <details className={EXTERNAL_DETAILS}>
                <summary className={EXTERNAL_SUMMARY}>
                  <TeamBiLine id="team.modal.claimPhotosTitle" koClassName="text-fluid-2xs font-medium text-gray-600" />
                  <ChevronDownMini className="h-3.5 w-3.5 shrink-0 text-gray-400 transition-transform group-open:rotate-180" />
                </summary>
                <div className={EXTERNAL_DETAILS_BODY}>
                  {teamToken ? (
                    <InquiryCleaningPhotosPanel
                      key={`claim-${item.id}`}
                      inquiryId={item.id}
                      variant="team"
                      token={teamToken}
                      embedded
                      phasesToShow={['CLAIM']}
                    />
                  ) : (
                    <p className="text-fluid-2xs text-amber-800">
                      <TeamBiLine id="team.modal.loginMissing" koClassName="text-fluid-2xs text-amber-800" />
                    </p>
                  )}
                </div>
              </details>
            ) : (
              <section className="min-w-0 overflow-hidden rounded-xl border border-amber-200 bg-amber-50/70">
                <header className="flex min-h-[48px] items-center gap-2 px-4 py-3 text-fluid-sm font-medium text-amber-950">
                  <TeamBiLine id="team.modal.claimPhotosTitle" koClassName="text-fluid-sm font-medium text-amber-950" />
                </header>
                <div className="border-t border-amber-200/80 px-4 pb-4 pt-1">
                  <div className="mb-3 text-fluid-xs text-amber-900/85">
                    <TeamBiLine id="team.modal.claimPhotosHint" koClassName="text-fluid-xs text-amber-900/85" />
                  </div>
                  {teamToken ? (
                    <InquiryCleaningPhotosPanel
                      key={`claim-${item.id}`}
                      inquiryId={item.id}
                      variant="team"
                      token={teamToken}
                      embedded
                      phasesToShow={['CLAIM']}
                    />
                  ) : (
                    <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-fluid-sm text-amber-900">
                      <TeamBiLine id="team.modal.loginMissing" koClassName="text-fluid-sm text-amber-900" />
                    </div>
                  )}
                </div>
              </section>
            )}
          </div>
        </div>

        <footer className="shrink-0 space-y-1.5 border-t border-gray-200 bg-gray-50 px-3 py-2 pb-[max(1.25rem,calc(env(safe-area-inset-bottom,0px)+0.75rem))] sm:rounded-b-2xl sm:px-4">
          <TeamNaviLaunchButton inquiryId={item.id} token={teamToken} variant="bar" />
          {enableHappyCall && hasInspectionModule ? (
            <div className="space-y-1.5">
              <div className="grid grid-cols-2 gap-1.5">
                <Link
                  to={`/team/pre-clean/${encodeURIComponent(item.id)}`}
                  state={teamInquiryNavState(inquiryReturnTo)}
                  className={teamFooterPhotoBeforeClass}
                >
                  청소 전 촬영
                </Link>
                <Link
                  to={`/team/post-clean/${encodeURIComponent(item.id)}`}
                  state={teamInquiryNavState(inquiryReturnTo)}
                  className={teamFooterPhotoAfterClass}
                >
                  청소 후 촬영
                </Link>
              </div>
              <Link
                to={`/team/inspection/${encodeURIComponent(item.id)}`}
                state={teamInquiryNavState(inquiryReturnTo)}
                className={inspectionFooterBtn.className}
                title={resolveTeamInspectionDisplay(item).title}
              >
                {inspectionFooterBtn.label}
              </Link>
            </div>
          ) : null}
          {enableHappyCall && canHappy && !item.happyCallCompletedAt && onHappyCallComplete ? (
            <button
              type="button"
              disabled={happySaving}
              onClick={() => void handleHappyCallComplete()}
              className={teamFooterHappyCallClass}
            >
              {happySaving ? (
                <TeamBiLine id="team.modal.processing" koClassName="text-fluid-2xs font-semibold text-white sm:text-fluid-xs" />
              ) : (
                <TeamBiLine id="team.modal.happySubmit" koClassName="text-fluid-2xs font-semibold text-white sm:text-fluid-xs" />
              )}
            </button>
          ) : null}
          <div
            className={`grid gap-1.5 ${footerActionCount >= 4 ? 'grid-cols-4' : footerActionCount === 3 ? 'grid-cols-3' : footerActionCount === 2 ? 'grid-cols-2' : 'grid-cols-1'}`}
          >
            {showCardPayment ? (
              <button
                type="button"
                onClick={handleOpenCardPayment}
                className={`${teamFooterActionPrimaryClass} disabled:pointer-events-none disabled:opacity-50`}
                title={teamBiPlain('team.modal.cardPaymentTitle')}
                disabled={cardPayChecking}
              >
                {teamBiPlain('team.modal.cardPayment')}
              </button>
            ) : null}
            {showBankDeposit ? (
              <button
                type="button"
                onClick={() => depositCtl.setOpen(true)}
                className={teamFooterActionPrimaryClass}
                title="잔금을 회사 계좌로 받을 때 — 입금자명을 적어 두면 입금되는 순간 알려 드려요"
              >
                계좌입금
              </button>
            ) : null}
            {showCashbill ? (
              <button
                type="button"
                onClick={() => setCashbillOpen(true)}
                className={teamFooterActionPrimaryClass}
              >
                {teamBiPlain('team.modal.cashbill')}
              </button>
            ) : null}
            <button type="button" onClick={onClose} className={teamFooterActionSecondaryClass}>
              <TeamBiLine id="team.common.close" koClassName="text-fluid-2xs font-medium text-gray-800 sm:text-fluid-xs" />
            </button>
          </div>
        </footer>
        {teamToken && showBankDeposit ? <TeamDepositRequestDialog token={teamToken} inquiryId={item.id} ctl={depositCtl} /> : null}
      </div>
    </div>
  );

  return (
    <>
      {createPortal(modal, document.body)}
      <TeamCardPaymentPgRequiredDialog open={pgRequiredOpen} onClose={() => setPgRequiredOpen(false)} />
      <TeamCashbillIssueSheet open={cashbillOpen} inquiryId={item.id} onClose={() => setCashbillOpen(false)} />
      {item.orderForm?.token ? (
        <CustomerOrderFormPreviewModal
          open={customerOrderOpen}
          onClose={() => setCustomerOrderOpen(false)}
          url={getOrderFormPublicUrl(
            item.orderForm.token,
            undefined,
            staffTenantSlug,
            item.operatingCompany?.slug ?? null,
          )}
          customerName={item.customerName}
          submitted={Boolean(item.orderForm.submittedAt)}
          note={
            item.orderForm.submittedAt
              ? '고객이 제출하고 서명한 발주서입니다. 현장에서 이 화면을 보여 주세요. 여기서는 다시 제출되거나 메일이 나가지 않습니다.'
              : '아직 제출 전입니다. 고객 화면을 보기만 하며, 여기서는 제출되지 않습니다.'
          }
        />
      ) : null}
    </>
  );
}

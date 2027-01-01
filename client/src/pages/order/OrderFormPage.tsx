import { createPortal } from 'react-dom';
import { timeSlotAckBodyWithSlotLabels } from '../../constants/orderFormTimeSlotAckDefaults';
import { mergeTenantPropertyTypeOptions } from '@shared/orderFormPropertyTypeOptions';
import { setTenantPropertyTypeOptionsCache } from '../../hooks/useTenantPropertyTypeOptions';
import {
  ChoiceSettingsGearButton,
  PropertyTypeSettingsModal,
  TimeSlotSettingsModal,
} from '../../components/orderform/OrderFormChoiceSettingsModals';
import { isExpiringSafePhone } from '../../utils/safePhoneExpiry';
import type { ExtraWorkNameSuggestion, OrderFormChoiceSettings, PendingInquiryPrefill } from '../../api/orderform';
import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { getToken } from '../../stores/auth';
import {
  createOrderForm,
  getExtraWorkNameSuggestions,
  getFormConfig,
  getOrderFormByToken,
  getOrderFormChoiceSettings,
  getOrderFormIssueForm,
  getOrderFormPrefillForm,
  getPublicProfessionalOptions,
  isOrderFormPublicSubmitted,
  saveOrderFormPrefill,
  submitOrderForm,
  type OrderFormPrefillPayload,
  type OrderFormPublic,
  type OrderFormPublicSubmitted,
  type ProfessionalSpecialtyOptionDto,
} from '../../api/orderform';
import { internalCustomerToneForApi } from '../../constants/internalCustomerTone';
import { AddressSearch } from '../../components/forms/AddressSearch';
import {
  buildTimeSlotOptionsForForm,
  isAllowedPreferredTimeValue,
  isPreferredTimeDetailRequired,
  PREFERRED_TIME_DETAIL_VARIANCE_NOTICE,
  labelForTimeSlot,
  preferredTimeOptionsFromTemplateFields,
} from '../../constants/orderFormSchedule';
import {
  canonicalizeTimeSlotOptionValue,
  resolvePreferredTimeSlotForDetail,
} from '@shared/orderFormTimeSlotLabels';
import {
  ORDER_FORM_CONFIG_DEFAULTS,
  orderFormConfigLine,
} from '../../constants/orderFormConfigDefaults';
import {
  allowedPreferredTimeDetailValues,
  coercePreferredTimeDetailForSlot,
  configuredTimeDetailsForOrder,
  getPreferredTimeDetailSelectOptions,
  preferredTimeDetailRangeHint,
} from '../../constants/orderFormPreferredTimeDetail';
import {
  computeProfSelectionSummary,
  isSelectableProfOption,
  listProfChildren,
  listProfRootNodes,
  collectSubtreeOptionIds,
  parseProfessionalOptionSelections,
  serializeProfessionalOptionSelections,
  type ProfessionalOptionSelection,
} from '../../constants/professionalSpecialtyOptions';
import { ORDER_FORM_PROFESSIONAL_OPTIONS_SECTION_LABEL } from '../../constants/orderFormProfessionalOptions';
import { ProfOptionLeafControl } from '../../components/orderform/ProfOptionLeafControl';
import { ProfOptionSelectionSummary } from '../../components/orderform/ProfOptionSelectionSummary';
import {
  addIssueTotalWon,
  applyManwonUnitZeros,
  parseIssueAmountWon,
  resolveIssueBalanceWon,
  resolveIssueDepositWon,
  sanitizeIssueTotalWonInput,
  validateIssueAmountWon,
} from '../../utils/orderFormIssueAmountInput';
import {
  ORDER_FORM_SPACE_COUNT_HINT,
  coerceOrderFormSpaceCounts,
  validateOrderFormSpaceCounts,
} from '@shared/orderFormSpaceCounts';

import {
  ORDER_BUILDING_TYPE_OPTIONS,
  ORDER_BUILDING_TYPE_RESIDING,
} from '../../constants/orderFormBuilding';
import { expandOrderFormCustomerText } from '@shared/orderFormGuidePlaceholders';
import {
  normalizeOrderFormYmd,
  parseMoveInTiming,
  shouldWarnMoveInDateMismatch,
  validateMoveInTimingFields,
} from '@shared/orderFormMoveInTiming';
import { MoveInTimingFieldGroup } from '../../components/orderform/MoveInTimingFieldGroup';
import { formatDateCompactWithWeekday, kstTodayYmd } from '../../utils/dateFormat';
import { OrderFormFarDateWarning, isOrderFormFarDate } from '../../components/orderform/OrderFormFarDateWarning';
import { formatInquiryAreaKoLine } from '../../utils/inquiryAreaDisplay';
import {
  cleaningKindOption,
  isOrderFormCleaningKind,
  shouldShowCustomerCleaningKindPicker,
  type OrderFormCleaningKind,
} from '@shared/orderFormCleaningKind';
import { OrderFormCleaningKindPicker } from '../../components/orderform/OrderFormCleaningKindPicker';
import { applyOneRoomToSpecialNotes, detectOneRoomFromNotes, hasOrderFormBuildingTypeChoice } from '../../utils/orderFormOneRoom';
import { coercePartialHomeStructure, parseOneRoomYesNo } from '../../utils/orderFormOneRoomStructure';
import { resolvePublicTenantSlug, resolvePublicBrandSlug } from '../../utils/publicTenantQuery';
import {
  normalizeOrderFormRouteToken,
  resolveOrderFormTokenFromLocation,
} from '../../utils/orderFormPublicRouteToken';
import {
  isDesignerPreviewOrderToken,
  isOrderFormPreviewWalkEnabled,
} from '@shared/orderFormPreviewWalk';
import { oneRoomLabelForOpsUi, skCleantecOpsUiEnabled } from '@shared/custom/skcleantecOpsUi';
import { subscribeOrderGuideAgreeTerms } from '../../utils/orderFormGuideBroadcast';
import { YmdSelect } from '../../components/ui/DateQuerySelects';
import { OrderFormPhotoSection } from '../../components/orderform/OrderFormPhotoSection';
import { OrderFormSubmissionReceiptView } from '../../components/orderform/OrderFormSubmissionReceiptView';
import {
  OrderFormConsentStamp,
  OrderFormGuideSignProof,
} from '../../components/orderform/OrderFormConsentUi';
import {
  ORDER_FORM_EXTRA_WORK_CONSENT_PHRASE,
  type OrderFormSubmissionConsents,
} from '@shared/orderFormConsents';
import { OrderFormGuideAgreeModal } from '../../components/orderform/OrderFormGuideAgreeModal';
import { OrderFormCompanyTrustFooter } from '../../components/orderform/OrderFormCompanyTrustFooter';
import { OrderFormPlatformFooter } from '../../components/orderform/OrderFormPlatformFooter';
import { OrderFormEmailSplitField } from '../../components/orderform/OrderFormEmailSplitField';
import { normalizeOrderFormEmailInput, orderFormEmailFormatError } from '../../utils/orderFormEmailSplit';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { useLoginScrollSurface } from '../../hooks/useMobileInputVisibility';
import type { PublicOperatingCompanyBranding, PublicOrderFormCompanyTrust } from '../../api/orderform';
import {
  composeBrandedOrderFormTitle,
  CUSTOMER_ORDER_FORM_BROWSER_TAB_TITLE,
} from '@shared/publicBrandTitles';
import {
  isMarketerLockedOrderFormAddress,
  isRealCustomerAddress,
} from '@shared/orderFormPendingAddress';
import { TELECRM_ORDER_FORM_QUOTE_BREAKDOWN_FIELD_KEY } from '@shared/telecrmConsultationQuote';
import {
  isAcUnitsAnswerEmpty,
  ORDER_FORM_AC_UNITS_FIELD_KEY,
  ORDER_FORM_AC_LEGACY_COUNT_FIELD_KEYS,
} from '@shared/orderFormAcUnits';
import { OrderFormAcUnitsField } from '../../components/orderform/OrderFormAcUnitsField';
import { OrderFormChoiceOptions } from '../../components/orderform/OrderFormChoiceOptions';
import {
  orderFormChoiceIsMulti,
  orderFormChoiceUsesOptionList,
} from '@shared/orderFormOptionLayout';
import { OrderFormModalFormattedText } from '../../components/orderform/OrderFormModalFormattedText';
import { dismissSubmittedReceipt, PUBLIC_PAGE_CLOSE_HINT, tryLeavePublicPage } from '../../utils/publicPageLeave';
import { isOrderFormStaffView, notifyOrderFormStaffViewClose } from '../../utils/orderFormStaffView';
import { scrollToOrderFormField } from '../../utils/preserveScrollAround';
import { useOrderFormModel } from '../../hooks/useOrderFormModel';
import { clearOrderFormCustomerDraft } from '../../hooks/useOrderFormCustomerDraft';
import {
  OrderFormIssueExtraWorksBox,
  OrderFormPackageSummary,
  extraWorksBreakdownText,
  issueExtraWorkLines,
  issueExtraWorkRowsError,
  type IssueExtraWorkRow, OrderFormAmountTable } from '../../components/orderform/OrderFormExtraWorks';
import { OrderFormCustomerWizard } from '../../components/orderform/customer-wizard/OrderFormCustomerWizard';
import type { CustomerWizardShared } from '../../components/orderform/customer-wizard/customerStepTypes';
import {
  wizardStepIdForSubmitField,
  type OrderFormCustomerStepId,
} from '../../components/orderform/customer-wizard/orderFormCustomerSteps';
import {
  AREA_BASIS_COST_WARNING,
  ORDER_FORM_PREFERRED_DATE_PENALTY_NOTICE,
  EMPTY_ORDER_FORM_FIELDS,
  PROPERTY_TYPE_OPTIONS,
  type OrderFormEditorContext,
  type OrderFormFields,
  type OrderFormLoadedOrder,
  type SubmitErrorModalState,
  type SubmitValidationIssue,
} from './orderFormModel.types';
import {
  coerceLoadedOrderFormPreferredTime,
  customerMayEditFillKey,
  fillKeyRequiredForCustomer,
  isOrderFormAreaLockedFromOrder,
  isOrderFormDateLockedFromOrder,
  isOrderFormTimeLockedFromOrder,
  isStdFieldOn,
} from './orderFormFieldVisibility';
import {
  DEFAULT_ORDER_FORM_FILL_RULES,
  ISSUE_ALIMTALK_PHONE_HINT,
  canCustomerWrite,
  canMarketerWrite,
  fillRuleOf,
  flagsFromTemplateFillMode,
  marketerMustFillAtIssue,
  mergeOrderFormFillRules,
  type OrderFormFillRuleKey,
  type OrderFormFillRules,
} from '@shared/orderFormFillRules';
import {
  OrderFormIssueFillWhoBadge,
  OrderFormIssueFillWhoLegend,
} from '../../components/orderform/OrderFormIssueFillWho';

export type { OrderFormEditorContext };

const ORDER_FORM_SCHEDULE_STAR_SRC = '/order-form/schedule-highlight-star.png';

/** 청소날짜·시간대 라벨 — 별은 번호 왼쪽·위쪽에서 살짝 겹쳐 표시 */
function OrderFormScheduleHighlightLabel({ children, plain }: { children: React.ReactNode; plain?: boolean }) {
  // 발급 화면(마케터)은 다른 칸과 같은 제목 모양 — 별 강조는 고객 화면에서만
  if (plain) return <span className="mb-1 block text-sm font-semibold text-gray-800">{children}</span>;
  return (
    <span className="relative mb-1 block w-fit max-w-full text-sm font-bold leading-snug text-red-600">
      <span className="relative z-0 block">{children}</span>
      <img
        src={ORDER_FORM_SCHEDULE_STAR_SRC}
        alt=""
        aria-hidden
        className="pointer-events-none absolute left-0 top-0 z-10 h-10 w-10 -translate-x-[52%] -translate-y-[38%] bg-transparent object-contain sm:h-11 sm:w-11 sm:-translate-x-[50%] sm:-translate-y-[36%]"
      />
    </span>
  );
}

/** 좁은 발급 화면 칸 카드 — ① 꼭 적어야 하는 것 */
const ISSUE_CARD_TOP_STYLE: React.CSSProperties = {
  background: '#ffffff',
  border: '1px solid #c4b5fd',
  borderRadius: 12,
  padding: '12px 14px',
  boxShadow: '0 1px 2px rgba(76, 29, 149, 0.06)',
};
/** 좁은 발급 화면 칸 카드 — ② 고객이 적어도 되는 것 */
const ISSUE_CARD_OPT_STYLE: React.CSSProperties = {
  background: '#f8fafc',
  border: '1px solid #e2e8f0',
  borderRadius: 12,
  padding: '12px 14px',
};

export function OrderFormPage({ editor }: { editor?: OrderFormEditorContext } = {}) {
  const navigate = useNavigate();
  const { token: routeToken } = useParams<{ token: string }>();
  const token = useMemo(() => {
    const fromPath = normalizeOrderFormRouteToken(routeToken);
    if (fromPath) return fromPath;
    return resolveOrderFormTokenFromLocation() ?? routeToken ?? '';
  }, [routeToken]);
  const isEditor = Boolean(editor);
  const previewWalk = useMemo(
    () =>
      isOrderFormPreviewWalkEnabled(
        token,
        typeof window !== 'undefined' ? window.location.search : '',
      ),
    [token],
  );
  const staffView = useMemo(
    () => isOrderFormStaffView(typeof window !== 'undefined' ? window.location.search : ''),
    [],
  );
  /** 고객 self-service 발주서만 청소일·시간대 동의 모달·consent (마케터 발급·선입력 작성 제외) */
  const customerScheduleAckEnabled = !isEditor;
  const isCreate = Boolean(editor?.create);
  const isInline = Boolean(editor?.inline);
  const skOpsUi = useMemo(
    () => skCleantecOpsUiEnabled({ tenantSlug: resolvePublicTenantSlug(), slugOnly: true }),
    [],
  );
  const oneRoomLabel = oneRoomLabelForOpsUi(skOpsUi);
  const oneRoomNotesOpts = useMemo(
    () => (skOpsUi ? { omitAutoPhrase: true as const } : undefined),
    [skOpsUi],
  );
  const { scrollRef, onFieldFocus } = useLoginScrollSurface({
    bottomReservePx: isInline ? 0 : 72,
  });
  const [prefillSaving, setPrefillSaving] = useState(false);
  const [prefillSavedOpen, setPrefillSavedOpen] = useState(false);
  /** 발급(create) 모드 금액 입력 */
  const [issueAmounts, setIssueAmounts] = useState({
    totalAmount: '',
    depositAmount: '',
    balanceAmount: '',
    optionNote: '',
  });
  /** 발급(create) 모드 추가 시공 줄 — 비어 있으면 지금까지와 똑같이 발급된다 */
  const [issueExtraRows, setIssueExtraRows] = useState<IssueExtraWorkRow[]>([]);
  const [issueExtraKind, setIssueExtraKind] = useState<OrderFormCleaningKind>('MOVE_IN');
  /** 발급 단추가 지금 화면에 보이는지 — 안 보일 때만 떠 있는 요약·발급 단추를 보여 준다 */
  const issueButtonRef = useRef<HTMLButtonElement | null>(null);
  const [issueButtonVisible, setIssueButtonVisible] = useState(true);
  /** 모바일 아래 메뉴가 있으면 그 위에 띄운다 */
  const [floatingIssueBottomRem, setFloatingIssueBottomRem] = useState(0.75);
  /** 추가 시공 「눌러서 넣기」 이름 — 발급 화면에서만 불러온다 */
  const [extraWorkNames, setExtraWorkNames] = useState<ExtraWorkNameSuggestion[]>([]);
  /** 예약금 없음 — 잔금 = 총액(현장 일시 수령) */
  const [noDeposit, setNoDeposit] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<OrderFormFields>(EMPTY_ORDER_FORM_FIELDS);
  const [classicKindConfirmed, setClassicKindConfirmed] = useState(false);
  const [order, setOrder] = useState<OrderFormLoadedOrder | null>(null);
  const [publicBranding, setPublicBranding] = useState<PublicOperatingCompanyBranding | null>(null);
  const [publicCompanyTrust, setPublicCompanyTrust] = useState<PublicOrderFormCompanyTrust | null>(null);
  /** 동적 템플릿 추가 항목 답변 {fieldKey: value} */
  const [customAnswers, setCustomAnswers] = useState<Record<string, unknown>>({});
  const [submitting, setSubmitting] = useState(false);
  /** 고객이 「주소 검색」으로 선택했거나, 마케터가 주소를 잠근 경우 true */
  const [addressConfirmedViaSearch, setAddressConfirmedViaSearch] = useState(false);
  const [submittedReceipt, setSubmittedReceipt] = useState<OrderFormPublicSubmitted | null>(null);
  const orderFormHeadingTitle = useMemo(() => {
    const formTitleLine = orderFormConfigLine(
      order?.formConfig?.formTitle ?? submittedReceipt?.formConfig?.formTitle,
      ORDER_FORM_CONFIG_DEFAULTS.formTitle,
    );
    const brandName =
      publicBranding?.displayName?.trim() ||
      submittedReceipt?.publicBranding?.displayName?.trim() ||
      null;
    const template = order?.template;
    const composed = composeBrandedOrderFormTitle(brandName, formTitleLine, {
      templateTitle: template?.title,
      isDefaultTemplate: template?.isDefault ?? true,
    });
    if (!brandName && template?.title && !template.isDefault && template.icon) {
      return `${template.icon} ${composed}`;
    }
    return composed;
  }, [
    publicBranding?.displayName,
    submittedReceipt?.publicBranding?.displayName,
    submittedReceipt?.formConfig?.formTitle,
    order?.formConfig?.formTitle,
    order?.template,
  ]);
  useDocumentTitle(orderFormHeadingTitle, {
    tabTitle: !isEditor && !isCreate ? CUSTOMER_ORDER_FORM_BROWSER_TAB_TITLE : undefined,
  });
  const visibleOrderFormCustomFields = useMemo(() => {
    const fields = order?.template?.customFields ?? [];
    const legacy = new Set(ORDER_FORM_AC_LEGACY_COUNT_FIELD_KEYS);
    const filtered = fields.filter(
      (cf) => cf.fieldKey !== TELECRM_ORDER_FORM_QUOTE_BREAKDOWN_FIELD_KEY && !legacy.has(cf.fieldKey),
    );
    if (isEditor || isCreate) return filtered;
    return filtered;
  }, [order?.template?.customFields, isEditor, isCreate]);
  const agreeLinkLabel = orderFormConfigLine(
    order?.formConfig?.infoLinkText ?? submittedReceipt?.formConfig?.infoLinkText,
    ORDER_FORM_CONFIG_DEFAULTS.infoLinkText,
  );
  const [submitErrorModal, setSubmitErrorModal] = useState<SubmitErrorModalState>(null);
  const [staffFillRules, setStaffFillRules] = useState<OrderFormFillRules>(DEFAULT_ORDER_FORM_FILL_RULES);
  const [leavePageHint, setLeavePageHint] = useState<string | null>(null);
  /** 면적 기준 선택 전 안내·확인 */
  const [areaBasisAckModal, setAreaBasisAckModal] = useState<null | '공급' | '전용'>(null);
  const pendingAreaBasisAckRef = useRef<'공급' | '전용' | null>(null);
  const [timeSlotAckOpen, setTimeSlotAckOpen] = useState(false);
  const [pendingTimeSlot, setPendingTimeSlot] = useState<string | null>(null);
  const [serviceDateAckOpen, setServiceDateAckOpen] = useState(false);
  const [pendingServiceDate, setPendingServiceDate] = useState<string | null>(null);
  /** 3개월 이상 먼 희망일 — 고객이 「맞아요」를 누르기 전까지 들고 있는 날짜 / 이미 확인한 날짜 */
  const [farDatePending, setFarDatePending] = useState<string | null>(null);
  const farDateConfirmedRef = useRef<string | null>(null);
  const [moveDateMismatchWarnOpen, setMoveDateMismatchWarnOpen] = useState(false);
  const submitAfterValidationRef = useRef<(() => Promise<void>) | null>(null);
  const submitFormElRef = useRef<HTMLFormElement | null>(null);
  const handleSubmitRef = useRef<(e: React.FormEvent) => void>(() => {});
  const timeBeforeAckRef = useRef('');
  const resumeSubmitAfterAckRef = useRef(false);
  /** 제출하기 경로에서 연 ACK만 true — 날짜·시간 선택 동의만으로는 form submit 재개 금지 */
  const submitResumeAfterServiceDateAckRef = useRef(false);
  const submitResumeAfterTimeSlotAckRef = useRef(false);
  const [serviceDateConsent, setServiceDateConsent] = useState<{ at: string; date: string } | null>(
    null,
  );
  const [timeSlotConsent, setTimeSlotConsent] = useState<{
    at: string;
    slot: string;
  } | null>(null);
  const [guideTermsConsent, setGuideTermsConsent] = useState<{
    at: string;
    signaturePng: string;
    typedName: string;
  } | null>(null);
  const [extraWorkConsent, setExtraWorkConsent] = useState<{
    at: string;
    typedPhrase: string;
  } | null>(null);
  const wizardGoToRef = useRef<((id: OrderFormCustomerStepId) => void) | null>(null);
  /** 마케터 작성 시 "특이사항 없음" 체크(필수 항목 충족) */
  const [noSpecialNotes, setNoSpecialNotes] = useState(false);
  /** 마케터 작성 시 "청소 날짜 고객 작성" 체크(비워 두면 고객이 직접 선택) */
  const [dateByCustomer, setDateByCustomer] = useState(false);
  const [guideAgreeModalOpen, setGuideAgreeModalOpen] = useState(false);
  const [profSelections, setProfSelections] = useState<ProfessionalOptionSelection[]>([]);
  const [professionalOptions, setProfessionalOptions] = useState<ProfessionalSpecialtyOptionDto[]>([]);
  /** 대분류(하위 있음) — 체크 시에만 세부 항목 표시 */
  const [profCatOpen, setProfCatOpen] = useState<Record<string, boolean>>({});
  const profRoots = useMemo(() => listProfRootNodes(professionalOptions), [professionalOptions]);
  const formRef = useRef(form);
  formRef.current = form;

  // 선택 표준 항목 표시/숨김 — isStdFieldOn (기본 양식 전체 + 섹션 토글 예외)
  const stdFieldOn = useCallback((key: string): boolean => isStdFieldOn(order, key), [order]);
  const secondaryPhoneAlwaysRequired = true;
  const showContactSection =
    stdFieldOn('customerPhone') || stdFieldOn('customerEmail') || secondaryPhoneAlwaysRequired;
  const showPropertyAreaSection = stdFieldOn('propertyType') || stdFieldOn('areaPyeong');

  // 시스템 필드의 빌더 편집 선택지(건축물유형·신축구축 옵션 추가 반영). 없으면 표준 기본값 사용.
  const sysOptions = useCallback(
    (key: string): string[] => {
      const f = order?.template?.systemFields?.find((x) => x.systemField === key);
      return Array.isArray(f?.options) ? (f!.options as string[]).filter(Boolean) : [];
    },
    [order],
  );
  const propertyTypeOptions = useMemo(() => {
    const saved = order?.template?.customerPagesCustomized
      ? order.template.customerPages?.find((page) => page.id === 'property')?.choices ?? []
      : [];
    const custom = sysOptions('propertyType');
    const fromTemplate = saved.length
      ? saved.map((choice) => ({ value: choice.value, label: choice.label }))
      : custom.length
        ? custom.map((v) => ({ value: v, label: v }))
        : PROPERTY_TYPE_OPTIONS.map((o) => ({ value: o.value, label: o.label }));
    // 발급 화면 톱니바퀴로 저장한 업체 공통 목록이 있으면 그것이 기준(양식마다 따로 두지 않음)
    return mergeTenantPropertyTypeOptions(order?.formConfig?.propertyTypeOptions, fromTemplate, (o) => o);
  }, [sysOptions, order]);
  const buildingTypeOptions = useMemo(() => {
    const saved = order?.template?.customerPagesCustomized
      ? order.template.customerPages?.find((page) => page.id === 'building')?.choices ?? []
      : [];
    if (saved.length) return saved.map((choice) => ({ value: choice.value, label: choice.label }));
    const custom = sysOptions('buildingType');
    return custom.length ? custom.map((v) => ({ value: v, label: v })) : ORDER_BUILDING_TYPE_OPTIONS;
  }, [sysOptions, order]);
  const timeSlotLabels = order?.formConfig?.timeSlotLabels ?? null;
  const timeSlotOptions = useMemo(
    () =>
      buildTimeSlotOptionsForForm(
        preferredTimeOptionsFromTemplateFields(
          order?.template?.systemFields,
          timeSlotLabels ?? order?.formConfig?.timeSlotLabelsJson,
        ),
        timeSlotLabels ?? order?.formConfig?.timeSlotLabelsJson,
      ),
    [order?.template?.systemFields, timeSlotLabels, order?.formConfig?.timeSlotLabelsJson],
  );
  const isValidOrderTimeSlot = useCallback(
    (v: string) =>
      isAllowedPreferredTimeValue(
        v,
        order?.template?.systemFields?.find((f) => f.systemField === 'preferredTime')?.options,
        timeSlotLabels ?? order?.formConfig?.timeSlotLabelsJson,
      ),
    [order?.template?.systemFields, timeSlotLabels, order?.formConfig?.timeSlotLabelsJson],
  );
  const serviceDateAckBodyExpanded = useMemo(() => {
    const raw = orderFormConfigLine(
      order?.formConfig?.serviceDateAckBody,
      ORDER_FORM_CONFIG_DEFAULTS.serviceDateAckBody,
    );
    const policy = order?.formConfig?.guidePolicy;
    if (!policy) return raw;
    return expandOrderFormCustomerText(raw, policy, {
      preferredDateYmd: pendingServiceDate,
    });
  }, [
    order?.formConfig?.serviceDateAckBody,
    order?.formConfig?.guidePolicy,
    pendingServiceDate,
  ]);

  /** 상단 금액 카드 — 선택한 전문 시공 리프만 요약 */
  const profSelectionSummary = useMemo(
    () => computeProfSelectionSummary(profSelections, professionalOptions),
    [profSelections, professionalOptions],
  );

  const profSelectionIds = useMemo(
    () => profSelections.map((s) => s.id),
    [profSelections],
  );

  /** 상단 견적 카드 제목 — 비기본 양식은 양식명 기준 */
  const orderEstimateCardTitle = useMemo(() => {
    const tpl = order?.template;
    if (!tpl || tpl.isDefault) return '기본 서비스 견적';
    const base = tpl.title.replace(/\s*발주서\s*$/u, '').trim();
    return base ? `${base} 견적` : '서비스 견적';
  }, [order?.template]);

  useEffect(() => {
    setProfCatOpen((prev) => {
      const next = { ...prev };
      for (const sid of profSelectionIds) {
        let cur = professionalOptions.find((x) => x.id === sid);
        while (cur) {
          const pid = cur.parentId;
          if (!pid) break;
          next[pid] = true;
          cur = professionalOptions.find((x) => x.id === pid);
        }
      }
      return next;
    });
  }, [profSelectionIds, professionalOptions]);

  const cancelTimeSlotAck = useCallback(() => {
    submitResumeAfterTimeSlotAckRef.current = false;
    const prev = timeBeforeAckRef.current;
    setForm((f) => ({
      ...f,
      preferredTime: prev && isValidOrderTimeSlot(prev) ? prev : '',
    }));
    setPendingTimeSlot(null);
    setTimeSlotAckOpen(false);
  }, [isValidOrderTimeSlot]);

  /** 바깥·Esc·닫기 — 창만 닫고 고른 날짜 유지 */
  const dismissServiceDateAck = useCallback(() => {
    submitResumeAfterServiceDateAckRef.current = false;
    setPendingServiceDate(null);
    setServiceDateAckOpen(false);
  }, []);

  /** 「취소」— 날짜·시간 비움 */
  const cancelServiceDateAck = useCallback(() => {
    submitResumeAfterServiceDateAckRef.current = false;
    setPendingServiceDate(null);
    setServiceDateAckOpen(false);
    setServiceDateConsent(null);
    setTimeSlotConsent(null);
    setForm((f) => ({ ...f, preferredDate: '', preferredTime: '', preferredTimeDetail: '' }));
  }, []);

  const confirmServiceDateAck = useCallback(() => {
    const next = pendingServiceDate?.trim();
    if (next) {
      setServiceDateConsent({ at: new Date().toISOString(), date: next });
    }
    setPendingServiceDate(null);
    setServiceDateAckOpen(false);
    if (submitResumeAfterServiceDateAckRef.current) {
      submitResumeAfterServiceDateAckRef.current = false;
      resumeSubmitAfterAckRef.current = true;
    }
  }, [pendingServiceDate]);

  const applyCustomerPreferredDate = useCallback(
    (v: string) => {
      const nextDate = normalizeOrderFormYmd(v);
      if (!customerScheduleAckEnabled) {
        if (nextDate && nextDate < kstTodayYmd()) return;
        setForm((f) => {
          if (normalizeOrderFormYmd(f.preferredDate) === nextDate) return f;
          return {
            ...f,
            preferredDate: nextDate,
            preferredTime: '',
            preferredTimeDetail: '',
          };
        });
        return;
      }
      if (!nextDate) {
        setServiceDateConsent(null);
        setPendingServiceDate(null);
        setServiceDateAckOpen(false);
        setTimeSlotConsent(null);
        setForm((f) => ({ ...f, preferredDate: '', preferredTime: '', preferredTimeDetail: '' }));
        return;
      }
      if (nextDate < kstTodayYmd()) {
        return;
      }
      setForm((f) => {
        if (normalizeOrderFormYmd(f.preferredDate) === nextDate) return f;
        return { ...f, preferredDate: nextDate, preferredTime: '', preferredTimeDetail: '' };
      });
      if (normalizeOrderFormYmd(form.preferredDate) === nextDate) {
        if (nextDate === normalizeOrderFormYmd(serviceDateConsent?.date)) return;
        setPendingServiceDate(nextDate);
        setServiceDateAckOpen(true);
        return;
      }
      setTimeSlotConsent(null);
      if (nextDate === normalizeOrderFormYmd(serviceDateConsent?.date)) return;
      setPendingServiceDate(nextDate);
      setServiceDateAckOpen(true);
    },
    [customerScheduleAckEnabled, form.preferredDate, serviceDateConsent?.date],
  );

  /** 고객이 날짜를 고름 — 3개월 이상 먼 날짜면 먼저 「이 날짜가 맞으신가요?」로 확인받는다 */
  const handleCustomerPreferredDateChange = useCallback(
    (v: string) => {
      const nextDate = normalizeOrderFormYmd(v);
      if (
        nextDate &&
        nextDate >= kstTodayYmd() &&
        isOrderFormFarDate(nextDate) &&
        farDateConfirmedRef.current !== nextDate &&
        normalizeOrderFormYmd(form.preferredDate) !== nextDate
      ) {
        setFarDatePending(nextDate);
        return;
      }
      applyCustomerPreferredDate(v);
    },
    [applyCustomerPreferredDate, form.preferredDate],
  );
  const confirmFarDate = useCallback(() => {
    const next = farDatePending;
    setFarDatePending(null);
    if (!next) return;
    farDateConfirmedRef.current = next;
    applyCustomerPreferredDate(next);
  }, [applyCustomerPreferredDate, farDatePending]);

  const handleEditorPreferredTimeChange = useCallback((raw: string) => {
    if (raw === '') {
      setForm((f) => ({ ...f, preferredTime: '', preferredTimeDetail: '' }));
      return;
    }
    const next = canonicalizeTimeSlotOptionValue(raw, timeSlotLabels) || raw;
    if (!isValidOrderTimeSlot(next) && !isValidOrderTimeSlot(raw) && !resolvePreferredTimeSlotForDetail(next, timeSlotLabels)) {
      return;
    }
    setForm((f) => ({ ...f, preferredTime: next, preferredTimeDetail: '' }));
    if (isInline) {
      window.requestAnimationFrame(() => {
        document.getElementById('order-field-preferredTimeDetail')?.scrollIntoView({
          block: 'nearest',
          behavior: 'smooth',
        });
      });
    }
  }, [isInline, isValidOrderTimeSlot, timeSlotLabels]);

  const handleCustomerPreferredTimeChange = useCallback(
    (raw: string) => {
      if (!customerScheduleAckEnabled) {
        handleEditorPreferredTimeChange(raw);
        return;
      }
      if (raw === '') {
        setTimeSlotConsent(null);
        setForm((f) => ({ ...f, preferredTime: '' }));
        return;
      }
      const next = canonicalizeTimeSlotOptionValue(raw, timeSlotLabels) || raw;
      if (!isValidOrderTimeSlot(next) && !isValidOrderTimeSlot(raw)) return;
      if (next === form.preferredTime && timeSlotConsent?.slot === next) return;
      timeBeforeAckRef.current = isValidOrderTimeSlot(form.preferredTime) ? form.preferredTime : '';
      setForm((f) => ({ ...f, preferredTime: next, preferredTimeDetail: f.preferredTime === next ? f.preferredTimeDetail : '' }));
      if (next === timeSlotConsent?.slot) return;
      setTimeSlotConsent(null);
      setPendingTimeSlot(next);
      setTimeSlotAckOpen(true);
    },
    [
      customerScheduleAckEnabled,
      form.preferredTime,
      handleEditorPreferredTimeChange,
      isValidOrderTimeSlot,
      timeSlotConsent?.slot,
      timeSlotLabels,
    ],
  );

  const confirmAreaBasisAck = useCallback(() => {
    const b = pendingAreaBasisAckRef.current;
    pendingAreaBasisAckRef.current = null;
    setAreaBasisAckModal(null);
    if (b === '공급')
      setForm((f) => ({ ...f, areaBasis: '공급', exclusiveAreaSqm: '', areaPyeong: '' }));
    else if (b === '전용')
      setForm((f) => ({ ...f, areaBasis: '전용', areaPyeong: '', exclusiveAreaSqm: '' }));
  }, []);

  const requestAreaBasisSelection = useCallback(
    (basis: '공급' | '전용') => {
      if (formRef.current.areaBasis === basis) return;
      // 마케터 작성(발급·편집) 시에는 안내 팝업 없이 바로 선택
      if (isEditor) {
        setForm((f) => ({ ...f, areaBasis: basis, areaPyeong: '', exclusiveAreaSqm: '' }));
        return;
      }
      pendingAreaBasisAckRef.current = basis;
      setAreaBasisAckModal(basis);
    },
    [isEditor],
  );

  const confirmTimeSlotAck = useCallback(() => {
    if (pendingTimeSlot) {
      setForm((f) => ({ ...f, preferredTime: pendingTimeSlot }));
      setTimeSlotConsent({
        at: new Date().toISOString(),
        slot: pendingTimeSlot,
      });
    }
    setPendingTimeSlot(null);
    setTimeSlotAckOpen(false);
    if (submitResumeAfterTimeSlotAckRef.current) {
      submitResumeAfterTimeSlotAckRef.current = false;
      resumeSubmitAfterAckRef.current = true;
    }
  }, [pendingTimeSlot]);

  useEffect(() => {
    if (!customerScheduleAckEnabled) return;
    if (!resumeSubmitAfterAckRef.current) return;
    resumeSubmitAfterAckRef.current = false;
    const t = window.setTimeout(() => {
      if (submitFormElRef.current) {
        submitFormElRef.current.requestSubmit();
        return;
      }
      void handleSubmitRef.current({ preventDefault() {} } as React.FormEvent);
    }, 0);
    return () => window.clearTimeout(t);
  }, [customerScheduleAckEnabled, serviceDateConsent, timeSlotConsent]);

  useEffect(() => {
    if (customerScheduleAckEnabled) return;
    setServiceDateAckOpen(false);
    setTimeSlotAckOpen(false);
    setPendingServiceDate(null);
    setPendingTimeSlot(null);
    submitResumeAfterServiceDateAckRef.current = false;
    submitResumeAfterTimeSlotAckRef.current = false;
    resumeSubmitAfterAckRef.current = false;
  }, [customerScheduleAckEnabled]);

  useEffect(() => {
    if (!timeSlotAckOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') cancelTimeSlotAck();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [timeSlotAckOpen, cancelTimeSlotAck]);

  useEffect(() => {
    if (!serviceDateAckOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') dismissServiceDateAck();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [serviceDateAckOpen, dismissServiceDateAck]);

  const toggleProfOption = useCallback(
    (id: string) => {
      setProfSelections((prev) => {
        if (prev.some((s) => s.id === id)) return prev.filter((s) => s.id !== id);
        const o = professionalOptions.find((x) => x.id === id);
        return [
          ...prev,
          {
            id,
            quantity: 1,
            unitAmount:
              isEditor && o?.priceAmount != null && o.priceAmount >= 0 ? o.priceAmount : null,
          },
        ];
      });
    },
    [professionalOptions, isEditor],
  );

  const setProfQuantity = useCallback((id: string, quantity: number) => {
    const q = Math.max(1, Math.min(99, Math.floor(quantity)));
    setProfSelections((prev) => prev.map((s) => (s.id === id ? { ...s, quantity: q } : s)));
  }, []);

  const setProfUnitAmount = useCallback((id: string, raw: string) => {
    const t = raw.replace(/,/g, '').trim();
    setProfSelections((prev) =>
      prev.map((s) => {
        if (s.id !== id) return s;
        if (!t) return { ...s, unitAmount: null };
        const n = parseInt(t, 10);
        if (!Number.isFinite(n) || n < 0) return s;
        return { ...s, unitAmount: n };
      }),
    );
  }, []);

  const removeProfInSubtree = useCallback((subtree: string[]) => {
    setProfSelections((prev) => prev.filter((s) => !subtree.includes(s.id)));
  }, []);

  const renderProfLeaf = useCallback(
    (o: ProfessionalSpecialtyOptionDto) => {
      const sel = profSelections.find((s) => s.id === o.id);
      return (
        <ProfOptionLeafControl
          key={o.id}
          option={o}
          checked={Boolean(sel)}
          onToggle={() => toggleProfOption(o.id)}
          selection={sel}
          onQuantityChange={(q) => setProfQuantity(o.id, q)}
          onUnitAmountChange={(raw) => setProfUnitAmount(o.id, raw)}
          amountEditable={isEditor}
        />
      );
    },
    [profSelections, toggleProfOption, setProfQuantity, setProfUnitAmount, isEditor],
  );

  const editorAuthToken = editor?.authToken;
  const editorOrderFormId = editor?.orderFormId;

  useEffect(() => {
    if (!isCreate || !editorAuthToken) return;
    let cancelled = false;
    getFormConfig(editorAuthToken)
      .then((cfg) => {
        if (cancelled) return;
        setStaffFillRules(mergeOrderFormFillRules(cfg.issueFillRules));
      })
      .catch(() => {
        if (!cancelled) setStaffFillRules(DEFAULT_ORDER_FORM_FILL_RULES);
      });
    return () => {
      cancelled = true;
    };
  }, [isCreate, editorAuthToken]);
  const createTemplateId = editor?.create?.templateId;
  const createPendingInquiryId = editor?.create?.pendingInquiryId;
  const createCrmSeed = editor?.create?.crmSeed;
  /** 칸 제목 옆 톱니바퀴(시간대·건축물 유형) — 발주서 설정 권한이 있을 때만 */
  const [choiceSettings, setChoiceSettings] = useState<OrderFormChoiceSettings | null>(null);
  const [choiceModal, setChoiceModal] = useState<'time' | 'property' | null>(null);
  useEffect(() => {
    if (!isEditor || !editorAuthToken) return;
    let cancelled = false;
    getOrderFormChoiceSettings(editorAuthToken)
      .then((s) => {
        if (!cancelled) setChoiceSettings(s);
      })
      .catch(() => {
        /* 톱니바퀴만 안 보이고 발급은 그대로 */
      });
    return () => {
      cancelled = true;
    };
  }, [isEditor, editorAuthToken]);
  const canEditChoices = Boolean(isEditor && choiceSettings?.canEdit);
  /** 저장 뒤 — 적던 내용은 두고 양식 선택지·설정만 새로 받는다 */
  const refreshChoicesAfterSave = useCallback(
    async (next: OrderFormChoiceSettings) => {
      setChoiceSettings(next);
      setChoiceModal(null);
      setTenantPropertyTypeOptionsCache(next.propertyTypes);
      if (!editorAuthToken) return;
      try {
        if (isCreate) {
          const r = await getOrderFormIssueForm(editorAuthToken, {
            templateId: createTemplateId,
            pendingInquiryId: createPendingInquiryId,
            telecrm: Boolean(createCrmSeed),
          });
          setOrder((o) => (o ? ({ ...o, template: r.template, formConfig: r.formConfig } as typeof o) : o));
        } else if (editorOrderFormId) {
          const r = await getOrderFormPrefillForm(editorAuthToken, editorOrderFormId);
          setOrder((o) => (o ? ({ ...o, template: r.template, formConfig: r.formConfig } as typeof o) : o));
        }
      } catch {
        /* 화면은 새로고침하면 맞춰진다 */
      }
    },
    [editorAuthToken, isCreate, createTemplateId, createPendingInquiryId, createCrmSeed, editorOrderFormId],
  );

  useEffect(() => {
    if (isEditor) return;
    const fromPath = normalizeOrderFormRouteToken(routeToken);
    if (fromPath) return;
    const recovered = resolveOrderFormTokenFromLocation();
    if (!recovered) return;
    navigate(`/order/${encodeURIComponent(recovered)}${window.location.search}`, { replace: true });
  }, [routeToken, isEditor, navigate]);

  useEffect(() => {
    let loader: Promise<OrderFormPublic | null> | null = null;
    if (isCreate && editorAuthToken) {
      loader = getOrderFormIssueForm(editorAuthToken, {
        templateId: createTemplateId,
        pendingInquiryId: createPendingInquiryId,
        telecrm: Boolean(createCrmSeed),
      }).then(
        (r) =>
          ({
            id: '',
            token: '',
            customerName: '',
            customerPhone: null,
            totalAmount: 0,
            depositAmount: 0,
            balanceAmount: 0,
            optionNote: null,
            preferredDate: null,
            preferredTime: null,
            preferredTimeDetail: null,
            areaPyeong: null,
            areaBasis: null,
            options: [],
            professionalOptions: r.professionalOptions,
            formConfig: r.formConfig,
            fillRules: r.fillRules ?? null,
            template: r.template,
            customAnswers: null,
            prefillAnswers: null,
            draftCustomerSpecialNotes: null,
            pendingInquiry: r.pendingInquiry ?? null,
            submittedAt: null,
          }) as unknown as OrderFormPublic,
      );
    } else if (editorOrderFormId && editorAuthToken) {
      loader = getOrderFormPrefillForm(editorAuthToken, editorOrderFormId);
    } else if (token) {
      loader = getOrderFormByToken(token);
    }
    if (!loader) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    loader
      .then((data) => {
        if (cancelled) return;
        if (!data) return;
        if (isOrderFormPublicSubmitted(data)) {
          setSubmittedReceipt(data);
          setPublicBranding(data.publicBranding ?? null);
          setPublicCompanyTrust(data.publicCompanyTrust ?? null);
          setOrder(null);
          setError(null);
          return;
        }
        setSubmittedReceipt(null);
        setPublicBranding(data.publicBranding ?? null);
        setPublicCompanyTrust(data.publicCompanyTrust ?? null);
        const pf =
          data.prefillAnswers && typeof data.prefillAnswers === 'object'
            ? (data.prefillAnswers as Record<string, unknown>)
            : {};
        // 마케터 선입력 우선(문자/숫자). 편집 모드에서도 선입력을 초기값으로 보여 줌.
        const pfStr = (k: string): string | undefined => {
          const v = pf[k];
          if (v == null) return undefined;
          if (typeof v === 'number') return String(v);
          const s = String(v).trim();
          return s ? s : undefined;
        };
        setOrder({
          customerName: data.customerName,
          totalAmount: data.totalAmount,
          depositAmount: data.depositAmount,
          balanceAmount: data.balanceAmount,
          optionNote: data.optionNote,
          baseAmount: data.baseAmount ?? null,
          extraWorks: data.extraWorks ?? null,
          preferredDate: data.preferredDate ?? null,
          preferredTime: data.preferredTime ?? null,
          preferredTimeDetail: data.preferredTimeDetail ?? null,
          areaPyeong: data.areaPyeong ?? null,
          areaBasis: data.areaBasis ?? null,
          formConfig: data.formConfig,
          template: data.template ?? null,
          prefillAnswers: data.prefillAnswers ?? null,
          fillRules: data.fillRules ?? null,
          extraWorkNotice: data.extraWorkNotice === true,
        });
        const baseCustom =
          data.customAnswers && typeof data.customAnswers === 'object'
            ? { ...(data.customAnswers as Record<string, unknown>) }
            : {};
        // 커스텀 항목 선입력 오버레이(표준 키 제외)
        const STD = new Set([
          'customerName', 'customerPhone', 'customerEmail', 'customerPhone2', 'address', 'addressDetail',
          'propertyType', 'buildingType', 'moveInTiming', 'moveInDate', 'moveInDateUndecided',
          'roomCount', 'balconyCount', 'bathroomCount', 'kitchenCount', 'specialNotes', 'isOneRoom',
          'oneRoomLoft', 'oneRoomSlidingPartition',
          'structureBalconyNonExpanded', 'structurePartitionWall', 'structureOutdoorTerrace',
          'professionalOptionIds', 'cleaningKind',
        ]);
        for (const [k, v] of Object.entries(pf)) {
          if (STD.has(k)) continue;
          if (v != null) baseCustom[k] = v;
        }
        setCustomAnswers(baseCustom);
        const p = data.pendingInquiry;
        const areaLockedOnIssue = isOrderFormAreaLockedFromOrder({
          areaBasis: data.areaBasis,
          areaPyeong: data.areaPyeong,
        });
        const issuedPhone = (data.customerPhone ?? '').trim();
        setForm((f) => ({
          ...f,
          cleaningKind: data.extraWorks?.length ? pfStr('cleaningKind') ?? '' : '',
          customerName: pfStr('customerName') ?? (p?.customerName || data.customerName),
          customerPhone: pfStr('customerPhone') ?? (issuedPhone || (p?.customerPhone ?? '').trim() || ''),
          customerPhoneSecondary: pfStr('customerPhone2') ?? p?.customerPhone2 ?? '',
          customerEmail: normalizeOrderFormEmailInput(pfStr('customerEmail') ?? p?.customerEmail ?? ''),
          // 주소·상세주소는 마케터 prefill(잠금)만 초기값 — 접수 DB 값은 검색 우회 방지
          address: pfStr('address') ?? '',
          addressDetail: pfStr('addressDetail') ?? '',
          propertyType: pfStr('propertyType') ?? p?.propertyType ?? '',
          areaBasis: areaLockedOnIssue
            ? String(data.areaBasis).trim()
            : (p?.areaBasis ?? ''),
          areaPyeong: areaLockedOnIssue
            ? String(data.areaPyeong)
            : (() => {
                const basis = (p?.areaBasis ?? '').trim();
                if (basis === '공급') {
                  return p?.areaPyeong != null && Number.isFinite(p.areaPyeong) ? String(p.areaPyeong) : '';
                }
                if (basis === '전용') {
                  if (p?.areaPyeong != null && Number.isFinite(p.areaPyeong)) return String(p.areaPyeong);
                  if (p?.exclusiveAreaSqm != null && Number.isFinite(p.exclusiveAreaSqm)) {
                    const py = p.exclusiveAreaSqm / 3.305785;
                    return String(Math.round(py * 100) / 100);
                  }
                  return '';
                }
                return p?.areaPyeong != null ? String(p.areaPyeong) : '';
              })(),
          exclusiveAreaSqm: '',
          preferredDate: (() => {
            const fromPrefill = normalizeOrderFormYmd(pfStr('preferredDate'));
            const fromOrder = normalizeOrderFormYmd(data.preferredDate);
            const fromInquiry = normalizeOrderFormYmd(p?.preferredDate);
            return fromPrefill || fromOrder || fromInquiry || '';
          })(),
          preferredTime:
            f.preferredTime.trim() ||
            coerceLoadedOrderFormPreferredTime(
              p?.preferredTime ?? data.preferredTime,
              data.formConfig?.timeSlotLabels ?? data.formConfig?.timeSlotLabelsJson,
            ),
          preferredTimeDetail:
            f.preferredTimeDetail.trim() ||
            (p?.preferredTimeDetail ?? data.preferredTimeDetail ?? ''),
          roomCount: pfStr('roomCount') ?? (p?.roomCount != null ? String(p.roomCount) : ''),
          bathroomCount: pfStr('bathroomCount') ?? (p?.bathroomCount != null ? String(p.bathroomCount) : ''),
          balconyCount: pfStr('balconyCount') ?? (p?.balconyCount != null ? String(p.balconyCount) : ''),
          kitchenCount: pfStr('kitchenCount') ?? (p?.kitchenCount != null ? String(p.kitchenCount) : ''),
          buildingType: pfStr('buildingType') ?? p?.buildingType ?? '',
          moveInTiming:
            parseMoveInTiming(pf['moveInTiming']) ??
            parseMoveInTiming(p?.moveInTiming) ??
            '',
          moveInDate: (() => {
            const pfMove = pfStr('moveInDate');
            if (pf['moveInDateUndecided'] === true) return '';
            if (pfMove) return pfMove;
            if (p?.moveInDateUndecided) return '';
            const raw = p?.moveInDate ?? '';
            if (!raw) return '';
            const t = kstTodayYmd();
            return raw < t ? '' : raw;
          })(),
          moveInDateUndecided: pf['moveInDateUndecided'] === true || Boolean(p?.moveInDateUndecided),
          specialNotes: pfStr('specialNotes') ?? data.draftCustomerSpecialNotes ?? '',
          isOneRoom:
            pf['isOneRoom'] === true ||
            detectOneRoomFromNotes(pfStr('specialNotes') ?? data.draftCustomerSpecialNotes ?? ''),
          oneRoomLoft:
            pf['isOneRoom'] === true ? parseOneRoomYesNo(pf['oneRoomLoft']) : null,
          oneRoomSlidingPartition:
            pf['isOneRoom'] === true ? parseOneRoomYesNo(pf['oneRoomSlidingPartition']) : null,
          ...coercePartialHomeStructure({
            structureBalconyNonExpanded: parseOneRoomYesNo(pf['structureBalconyNonExpanded']),
            structurePartitionWall: parseOneRoomYesNo(pf['structurePartitionWall']),
            structureOutdoorTerrace: parseOneRoomYesNo(pf['structureOutdoorTerrace']),
          }),
        }));
        setClassicKindConfirmed(false);
        const pfProf = pf['professionalOptionIds'];
        const profPrefillRaw = pfProf;
        const applyProfPrefill = (catalog: ProfessionalSpecialtyOptionDto[]) => {
          if (Array.isArray(profPrefillRaw) && profPrefillRaw.length > 0) {
            setProfSelections(parseProfessionalOptionSelections(profPrefillRaw, catalog));
          }
        };
        setAddressConfirmedViaSearch(isMarketerLockedOrderFormAddress(pf));
        const fromForm = data.professionalOptions;
        if (fromForm && fromForm.length > 0) {
          setProfessionalOptions(fromForm);
          applyProfPrefill(fromForm);
        } else {
          void getPublicProfessionalOptions()
            .then((r) => {
              setProfessionalOptions(r.items);
              applyProfPrefill(r.items);
            })
            .catch(() => setProfessionalOptions([]));
        }
        setError(null);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : '발주서를 불러올 수 없습니다.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token, isCreate, editorAuthToken, editorOrderFormId, createTemplateId, createPendingInquiryId, isEditor, previewWalk]);

  /** CRM 시드는 견적 문구가 바뀔 때마다 객체가 새로 생긴다. 폼을 다시 불러오면 고른 시간대가 지워진다. */
  useEffect(() => {
    if (!isCreate || !createCrmSeed || !order) return;
    const keep = (cur: string, seed?: string) => cur.trim() || seed?.trim() || cur;
    // CRM 발급: 안심번호(0504)는 넣지 않는다 — 접수에서 온 0504 는 지우고 실제 번호가 있으면 그걸로
    const realPhone = (cur: string) => (isExpiringSafePhone(cur) ? '' : cur);
    setForm((f) => {
      const next = {
        ...f,
        customerName: keep(f.customerName, createCrmSeed.customerName),
        customerPhone: keep(realPhone(f.customerPhone), createCrmSeed.customerPhone),
        address: keep(f.address, createCrmSeed.address),
        areaPyeong: keep(f.areaPyeong, createCrmSeed.areaPyeong),
        areaBasis:
          f.areaBasis.trim() ||
          createCrmSeed.areaBasis?.trim() ||
          (createCrmSeed.areaPyeong?.trim() ? '공급' : f.areaBasis),
        preferredDate: keep(f.preferredDate, createCrmSeed.preferredDate),
        roomCount: keep(f.roomCount, createCrmSeed.roomCount),
        bathroomCount: keep(f.bathroomCount, createCrmSeed.bathroomCount),
        balconyCount: keep(f.balconyCount, createCrmSeed.balconyCount),
      };
      if (
        next.customerName === f.customerName &&
        next.customerPhone === f.customerPhone &&
        next.address === f.address &&
        next.areaPyeong === f.areaPyeong &&
        next.areaBasis === f.areaBasis &&
        next.preferredDate === f.preferredDate &&
        next.roomCount === f.roomCount &&
        next.bathroomCount === f.bathroomCount &&
        next.balconyCount === f.balconyCount
      ) {
        return f;
      }
      return next;
    });
    if (createCrmSeed.crmQuoteBreakdown?.trim()) {
      setCustomAnswers((prev) => {
        const cur = prev[TELECRM_ORDER_FORM_QUOTE_BREAKDOWN_FIELD_KEY];
        if (typeof cur === 'string' && cur.trim()) return prev;
        return {
          ...prev,
          [TELECRM_ORDER_FORM_QUOTE_BREAKDOWN_FIELD_KEY]: createCrmSeed.crmQuoteBreakdown!.trim(),
        };
      });
    }
    if (createCrmSeed.professionalOptionIds?.length && professionalOptions.length > 0) {
      setProfSelections((prev) =>
        prev.length > 0
          ? prev
          : parseProfessionalOptionSelections(createCrmSeed.professionalOptionIds, professionalOptions),
      );
    }
    // 견적가: CRM 견적 > 연결한 접수에 저장된 CRM 견적 총액
    const pendingQuoteRaw = (order as { pendingInquiry?: PendingInquiryPrefill | null }).pendingInquiry?.crmQuoteTotalWon;
    const pendingQuoteWon = pendingQuoteRaw != null && pendingQuoteRaw > 0 ? String(pendingQuoteRaw) : '';
    // CRM 견적이 입주청소 금액 + 추가 시공 줄로 나뉘어 오면 줄을 그대로 채우고, 금액 칸에는 입주청소 금액만 넣는다
    const seedExtraRows = (createCrmSeed.extraWorks ?? []).filter((row) => row.name.trim() && row.amount.trim());
    const seedSplit = seedExtraRows.length > 0 && !!createCrmSeed.baseAmount?.trim();
    if (seedSplit) setIssueExtraRows((prev) => (prev.length > 0 ? prev : seedExtraRows));
    if (createCrmSeed.totalAmount?.trim() || createCrmSeed.depositAmount?.trim() || pendingQuoteWon || seedSplit) {
      const seedTotal = (seedSplit ? createCrmSeed.baseAmount!.trim() : createCrmSeed.totalAmount?.trim()) || pendingQuoteWon;
      const seedDeposit = createCrmSeed.depositAmount?.trim() || '';
      const seedNoDeposit = seedDeposit === '0';
      setIssueAmounts((a) => {
        if (a.totalAmount.trim()) return a;
        const totalRaw = seedTotal || a.totalAmount;
        const total = parseIssueAmountWon(totalRaw);
        return {
          ...a,
          totalAmount: totalRaw,
          depositAmount: seedNoDeposit ? '0' : seedDeposit || a.depositAmount,
          balanceAmount: seedNoDeposit && total > 0 ? String(total) : a.balanceAmount,
        };
      });
      if (seedNoDeposit) setNoDeposit(true);
    }
  }, [isCreate, createCrmSeed, order, professionalOptions]);

  /** 발급 화면 「고객이 적어도 되는 것」 접기 */
  const [noPhoneConfirmOpen, setNoPhoneConfirmOpen] = useState(false);
  const [issueOptCollapsed, setIssueOptCollapsed] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(max-width: 639px)').matches,
  );
  /** 발급 화면 전문 시공 옵션 목록 펼침 — 길어서 접어 둔다 */
  const [issueProfOpen, setIssueProfOpen] = useState(false);
  const floatingIssueBarOn = isCreate && Boolean(editor?.floatingIssueBar);
  useEffect(() => {
    if (!floatingIssueBarOn) return;
    const el = issueButtonRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([entry]) => setIssueButtonVisible(Boolean(entry?.isIntersecting)));
    io.observe(el);
    const nav = document.querySelector('.team-mobile-bottom-nav');
    setFloatingIssueBottomRem(nav && getComputedStyle(nav).display !== 'none' ? 4.75 : 0.75);
    return () => io.disconnect();
  }, [floatingIssueBarOn, loading]);

  const issueAuthToken = isCreate ? editor?.authToken : undefined;
  useEffect(() => {
    if (!issueAuthToken) return;
    let alive = true;
    void getExtraWorkNameSuggestions(issueAuthToken).then((items) => {
      if (alive) setExtraWorkNames(items);
    });
    return () => {
      alive = false;
    };
  }, [issueAuthToken]);

  useEffect(
    () =>
      subscribeOrderGuideAgreeTerms((payload) => {
        setGuideTermsConsent({
          at: payload.agreedAt,
          signaturePng: payload.signaturePng,
          typedName: payload.typedName,
        });
      }),
    [],
  );

  /** 시간대 변경 시 구체적 시각을 허용 목록에 맞게 유지 */
  useEffect(() => {
    const locked = Boolean(order?.preferredTimeDetail?.trim());
    if (!order || locked) return;
    const slot = form.preferredTime;
    const configured = configuredTimeDetailsForOrder(order, slot);
    if (!slot || !isValidOrderTimeSlot(slot)) {
      if (!configured?.length && form.preferredTimeDetail) {
        setForm((f) => ({ ...f, preferredTimeDetail: '' }));
      }
      return;
    }
    const next = coercePreferredTimeDetailForSlot(form.preferredTimeDetail, slot, configured);
    if (next !== form.preferredTimeDetail) {
      setForm((f) => ({ ...f, preferredTimeDetail: next }));
    }
  }, [order, form.preferredTime, form.preferredTimeDetail]);

  /** 주소 검색 전 상세주소만 입력하는 경우 방지(임시저장·실주소는 유지) */
  useEffect(() => {
    if (isEditor || addressConfirmedViaSearch) return;
    if (isRealCustomerAddress(form.address)) return;
    const pm = order?.prefillAnswers as Record<string, unknown> | null | undefined;
    const detailLocked =
      pm != null &&
      typeof pm.addressDetail === 'string' &&
      pm.addressDetail.trim().length > 0;
    if (detailLocked) return;
    if (form.addressDetail) {
      setForm((f) => ({ ...f, addressDetail: '' }));
    }
  }, [isEditor, addressConfirmedViaSearch, order?.prefillAnswers, form.address, form.addressDetail]);

  const showSubmitIssues = (issues: SubmitValidationIssue[]) => {
    if (issues.length === 0) return;
    setSubmitErrorModal({
      messages: issues.map((i) => i.message),
      fieldId: issues.find((i) => i.fieldId)?.fieldId,
    });
  };

  const showSubmitError = (message: string, fieldId?: string) => {
    setSubmitErrorModal({ messages: [message], fieldId });
  };

  const dismissSubmitErrorModal = () => {
    const fieldId = submitErrorModal?.fieldId;
    setSubmitErrorModal(null);
    if (fieldId) {
      if (!isEditor) {
        let stepId = wizardStepIdForSubmitField(fieldId);
        if (fieldId === 'order-field-schedule') {
          const dateOk = Boolean(
            normalizeOrderFormYmd(form.preferredDate) || normalizeOrderFormYmd(order?.preferredDate),
          );
          stepId = dateOk ? 'time' : 'date';
        }
        if (stepId) wizardGoToRef.current?.(stepId);
      }
      window.setTimeout(() => scrollToOrderFormField(fieldId), 50);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    if (staffView) {
      showSubmitError('접수 수정에서는 제출되지 않습니다. 손님에게 보낸 링크에서만 제출됩니다.');
      return;
    }
    if (isDesignerPreviewOrderToken(token)) {
      showSubmitError('미리보기에서는 제출되지 않습니다. 손님에게 보낸 링크에서는 그대로 제출됩니다.');
      return;
    }
    setSubmitting(true);
    try {
      const prefillMap = order?.prefillAnswers ?? null;
      const prefillLocked = (key: string): boolean => {
        if (isEditor || !prefillMap) return false;
        const v = (prefillMap as Record<string, unknown>)[key];
        if (v == null) return false;
        if (typeof v === 'string') return v.trim().length > 0;
        if (Array.isArray(v)) return v.length > 0;
        if (typeof v === 'boolean') return v === true;
        if (typeof v === 'number') return Number.isFinite(v);
        return false;
      };

      const issues: SubmitValidationIssue[] = [];
      const addIssue = (message: string, fieldId?: string) => {
        issues.push({ message, fieldId });
      };

      if (
        !order?.extraWorks?.length &&
        shouldShowCustomerCleaningKindPicker(order?.template, isEditor) &&
        !isOrderFormCleaningKind(form.cleaningKind)
      ) {
        addIssue('청소 종류를 선택해 주세요.', 'order-field-cleaningKind');
      }
      if (stdFieldOn('customerName') && !form.customerName?.trim()) {
        addIssue('성함을 입력해주세요.', 'order-field-customerName');
      }
      let addressViaSearchOk = true;
      if (stdFieldOn('address')) {
        if (!isRealCustomerAddress(form.address)) {
          addIssue('「주소 검색」 버튼으로 주소를 선택해 주세요.', 'order-field-address');
        }
        const addressLockedByPrefill =
          isMarketerLockedOrderFormAddress(prefillMap) &&
          isRealCustomerAddress(form.address);
        addressViaSearchOk =
          addressLockedByPrefill ||
          addressConfirmedViaSearch ||
          isRealCustomerAddress(form.address);
        if (!isEditor && !addressViaSearchOk) {
          addIssue('「주소 검색」 버튼으로 주소를 선택해 주세요.', 'order-field-address');
        }
        if (!prefillLocked('addressDetail') && !form.addressDetail.trim()) {
          addIssue('상세주소를 입력해 주세요.', 'order-field-addressDetail');
        }
        if (
          !isEditor &&
          !addressViaSearchOk &&
          !addressLockedByPrefill &&
          form.addressDetail.trim()
        ) {
          addIssue(
            '「주소 검색」으로 주소를 먼저 선택한 뒤 상세주소를 입력해 주세요.',
            'order-field-address',
          );
        }
      }
      if (stdFieldOn('customerPhone') && !form.customerPhone?.trim()) {
        addIssue('대표 전화번호를 입력해주세요.', 'order-field-customerPhone');
      }
      if (!prefillLocked('customerPhone2') && !form.customerPhoneSecondary?.trim()) {
        addIssue('보조 전화번호를 입력해주세요.', 'order-field-customerPhone2');
      }
      if (stdFieldOn('customerEmail') && !form.customerEmailUnused) {
        const emailErr = orderFormEmailFormatError(form.customerEmail);
        if (emailErr) addIssue(emailErr, 'order-field-customerEmail');
      }
      if (stdFieldOn('propertyType') && !hasOrderFormBuildingTypeChoice(form.propertyType, form.isOneRoom)) {
        addIssue(`건축물 유형 또는 ${oneRoomLabel}을 선택해주세요.`, 'order-field-propertyType');
      }
      const areaLockedByAdmin = isOrderFormAreaLockedFromOrder(order);
      let submitAreaPyeong: number | null = null;
      let submitExclusiveSqm: number | null = null;
      let submitAreaBasis = form.areaBasis;
      if (stdFieldOn('areaPyeong') || areaLockedByAdmin) {
        if (!customerMayEditFillKey(order, 'areaPyeong')) {
          if (areaLockedByAdmin) {
            submitAreaPyeong = order!.areaPyeong!;
            submitAreaBasis = String(order!.areaBasis).trim();
          } else if (fillKeyRequiredForCustomer(order, 'areaPyeong')) {
            addIssue('상담사에게 면적(공급·전용)을 확인해 주세요. 고객이 임의로 고를 수 없습니다.', 'order-field-area');
          }
        } else if (areaLockedByAdmin) {
          submitAreaPyeong = order!.areaPyeong!;
          submitAreaBasis = String(order!.areaBasis).trim();
        } else if (!form.areaBasis || (form.areaBasis !== '공급' && form.areaBasis !== '전용')) {
          addIssue('면적 기준으로 공급면적 또는 전용면적을 선택해주세요.', 'order-field-area');
        } else if (form.areaBasis === '공급') {
          const area = parseFloat(form.areaPyeong.replace(/,/g, '').trim());
          if (Number.isNaN(area) || area <= 0) {
            addIssue('공급면적(분양평수)을 평 단위로 입력해 주세요.', 'order-field-area');
          } else {
            submitAreaPyeong = area;
          }
        } else {
          const area = parseFloat(form.areaPyeong.replace(/,/g, '').trim());
          if (Number.isNaN(area) || area <= 0) {
            addIssue('전용면적(실제 내 집 공간)을 평 단위로 입력해 주세요.', 'order-field-area');
          } else {
            submitAreaPyeong = area;
            submitExclusiveSqm = null;
          }
        }
      }
      const dateLockedByAdmin = isOrderFormDateLockedFromOrder(order);
      const timeLockedByAdmin = isOrderFormTimeLockedFromOrder(order);
      const detailLockedByAdmin = Boolean(order?.preferredTimeDetail?.trim());
      const useDate = normalizeOrderFormYmd(
        dateLockedByAdmin ? order!.preferredDate : form.preferredDate,
      );
      const useTimeRaw = timeLockedByAdmin
        ? (order!.preferredTime?.trim() || form.preferredTime)
        : form.preferredTime.trim();
      const useTime = canonicalizeTimeSlotOptionValue(
        useTimeRaw,
        timeSlotLabels ?? order?.formConfig?.timeSlotLabelsJson,
      );
      const useTimeDetail = detailLockedByAdmin
        ? order!.preferredTimeDetail!.trim()
        : form.preferredTimeDetail.trim() || undefined;
      if (stdFieldOn('preferredDate') || stdFieldOn('preferredTime')) {
        if (!useDate || !useTime) {
          addIssue('청소날짜(서비스받으실 날짜)와 시간을 확인해주세요.', 'order-field-schedule');
        } else if (!isValidOrderTimeSlot(useTime)) {
          addIssue('시간대를 선택해주세요.', 'order-field-schedule');
        }
      }
      if (
        stdFieldOn('preferredTimeDetail') &&
        !detailLockedByAdmin &&
        isPreferredTimeDetailRequired(useTime) &&
        !useTimeDetail &&
        configuredTimeDetailsForOrder(order, useTime)?.length !== 0
      ) {
        addIssue('사이청소 선택 시 구체적 시각을 선택해 주세요.', 'order-field-preferredTimeDetail');
      }
      if (
        stdFieldOn('preferredTimeDetail') &&
        !detailLockedByAdmin &&
        form.preferredTimeDetail.trim() &&
        isValidOrderTimeSlot(useTime) &&
        (() => {
          const configured = configuredTimeDetailsForOrder(order, useTime);
          if (configured) {
            return configured.length > 0 && !configured.includes(form.preferredTimeDetail.trim());
          }
          const detailSlot = resolvePreferredTimeSlotForDetail(useTime);
          return (
            detailSlot != null &&
            detailSlot !== '조율' &&
            !allowedPreferredTimeDetailValues(detailSlot).has(form.preferredTimeDetail.trim())
          );
        })()
      ) {
        addIssue('구체적 시각을 해당 시간대 범위에서 선택해 주세요.', 'order-field-preferredTimeDetail');
      }
      if (stdFieldOn('buildingType') && !form.buildingType) {
        addIssue(
          '신축·구축·인테리어·거주(짐이있는상태) 중 하나를 선택해주세요.',
          'order-field-buildingType',
        );
      }
      if (stdFieldOn('moveInDate')) {
        const moveInErr = validateMoveInTimingFields(
          {
            moveInTiming: parseMoveInTiming(form.moveInTiming),
            moveInDate: form.moveInDate,
            moveInDateUndecided: form.moveInDateUndecided,
          },
          { requireTiming: true },
        );
        if (moveInErr) addIssue(moveInErr, 'order-field-moveInDate');
      }
      const moveInMinYmd = kstTodayYmd();
      if (
        stdFieldOn('moveInDate') &&
        !form.moveInDateUndecided &&
        form.moveInDate.trim() &&
        form.moveInDate.trim() < moveInMinYmd
      ) {
        addIssue('이사 예정일은 오늘(한국 기준) 이후 날짜만 선택할 수 있습니다.', 'order-field-moveInDate');
      }
      if (stdFieldOn('roomCount')) {
        const spaceErr = validateOrderFormSpaceCounts({
          roomCount: form.roomCount,
          balconyCount: form.balconyCount,
          bathroomCount: form.bathroomCount,
          kitchenCount: form.kitchenCount,
        });
        if (spaceErr) addIssue(spaceErr, 'order-field-roomCount');
      }
      if (
        !isEditor &&
        order?.extraWorkNotice === true &&
        extraWorkConsent?.typedPhrase.trim() !== ORDER_FORM_EXTRA_WORK_CONSENT_PHRASE
      ) {
        addIssue('추가 시공비 안내에 「동의합니다」라고 적어 주세요.', 'order-field-agree');
      }
      if (!guideTermsConsent?.signaturePng || !guideTermsConsent.typedName?.trim()) {
        addIssue('[필수] 성함을 적고 안내사항을 끝까지 읽고 서명해 주세요.', 'order-field-agree');
      }

      const templateCustomFields = visibleOrderFormCustomFields;
      for (const cf of templateCustomFields) {
        if (!cf.required) continue;
        const v = customAnswers[cf.fieldKey];
        const fieldId = `order-field-custom-${cf.fieldKey}`;
        if (cf.fieldKey === ORDER_FORM_AC_UNITS_FIELD_KEY) {
          if (isAcUnitsAnswerEmpty(v)) addIssue(`「${cf.label}」 항목을 입력해 주세요.`, fieldId);
          continue;
        }
        const empty = v == null || (typeof v === 'string' && !v.trim()) || (Array.isArray(v) && v.length === 0);
        if (empty) addIssue(`「${cf.label}」 항목을 입력해 주세요.`, fieldId);
      }

      if (issues.length > 0) {
        showSubmitIssues(issues);
        setSubmitting(false);
        return;
      }

      if (
        customerScheduleAckEnabled &&
        !dateLockedByAdmin &&
        stdFieldOn('preferredDate') &&
        useDate &&
        normalizeOrderFormYmd(serviceDateConsent?.date) !== useDate
      ) {
        submitResumeAfterServiceDateAckRef.current = true;
        setPendingServiceDate(useDate);
        setServiceDateAckOpen(true);
        setSubmitting(false);
        return;
      }
      if (
        customerScheduleAckEnabled &&
        !timeLockedByAdmin &&
        stdFieldOn('preferredTime') &&
        useTime &&
        isValidOrderTimeSlot(useTime) &&
        canonicalizeTimeSlotOptionValue(timeSlotConsent?.slot ?? '', timeSlotLabels) !== useTime
      ) {
        submitResumeAfterTimeSlotAckRef.current = true;
        setPendingTimeSlot(useTime);
        setTimeSlotAckOpen(true);
        setSubmitting(false);
        return;
      }

      const finishSubmit = async () => {
      const submitConsents: OrderFormSubmissionConsents = {
        guideTerms: guideTermsConsent
          ? {
              agreedAt: guideTermsConsent.at,
              signaturePng: guideTermsConsent.signaturePng,
              typedName: guideTermsConsent.typedName,
            }
          : undefined,
        extraWork: extraWorkConsent
          ? {
              agreedAt: extraWorkConsent.at,
              typedPhrase: extraWorkConsent.typedPhrase,
            }
          : undefined,
      };
      if (customerScheduleAckEnabled && !dateLockedByAdmin && stdFieldOn('preferredDate') && serviceDateConsent) {
        submitConsents.serviceDate = {
          agreedAt: serviceDateConsent.at,
          preferredDate: serviceDateConsent.date,
        };
      }
      if (customerScheduleAckEnabled && !timeLockedByAdmin && stdFieldOn('preferredTime') && timeSlotConsent) {
        submitConsents.timeSlot = {
          agreedAt: timeSlotConsent.at,
          preferredTime: timeSlotConsent.slot,
          preferredTimeDetail: useTimeDetail ?? null,
        };
      }

      const emailTrim =
        stdFieldOn('customerEmail') && !form.customerEmailUnused
          ? normalizeOrderFormEmailInput(form.customerEmail)
          : '';

      await submitOrderForm(token, {
        cleaningKind: isOrderFormCleaningKind(form.cleaningKind) ? form.cleaningKind : undefined,
        customerName: form.customerName.trim(),
        address: form.address.trim(),
        addressDetail: form.addressDetail.trim() || undefined,
        addressSelectedViaSearch: !isEditor && addressViaSearchOk,
        customerPhone: form.customerPhone.trim(),
        customerPhone2: form.customerPhoneSecondary.trim(),
        customerEmail: emailTrim || undefined,
        customerEmailUnused: Boolean(form.customerEmailUnused),
        areaPyeong: stdFieldOn('areaPyeong') || areaLockedByAdmin ? submitAreaPyeong : undefined,
        areaBasis: stdFieldOn('areaPyeong') || areaLockedByAdmin ? submitAreaBasis : undefined,
        exclusiveAreaSqm: submitExclusiveSqm,
        propertyType: stdFieldOn('propertyType') ? form.propertyType.trim() || undefined : undefined,
        preferredDate: stdFieldOn('preferredDate') ? useDate : undefined,
        preferredTime: stdFieldOn('preferredTime') ? useTime : undefined,
        preferredTimeDetail: stdFieldOn('preferredTimeDetail') ? useTimeDetail ?? null : undefined,
        ...(stdFieldOn('roomCount')
          ? (() => {
              const space = coerceOrderFormSpaceCounts(form);
              return {
                roomCount: space.roomCount ?? undefined,
                balconyCount: space.balconyCount ?? undefined,
                bathroomCount: space.bathroomCount ?? undefined,
                kitchenCount: space.kitchenCount ?? undefined,
              };
            })()
          : {
              roomCount: undefined,
              balconyCount: undefined,
              bathroomCount: undefined,
              kitchenCount: undefined,
            }),
        buildingType: stdFieldOn('buildingType') ? form.buildingType : undefined,
        moveInTiming:
          stdFieldOn('moveInDate') && form.moveInTiming ? form.moveInTiming : undefined,
        moveInDate:
          stdFieldOn('moveInDate') && !form.moveInDateUndecided ? form.moveInDate || undefined : undefined,
        moveInDateUndecided: stdFieldOn('moveInDate') ? form.moveInDateUndecided : undefined,
        isOneRoom: stdFieldOn('propertyType') ? form.isOneRoom : undefined,
        oneRoomLoft: stdFieldOn('propertyType') && form.isOneRoom ? form.oneRoomLoft : null,
        oneRoomSlidingPartition:
          stdFieldOn('propertyType') && form.isOneRoom ? form.oneRoomSlidingPartition : null,
        structureBalconyNonExpanded: form.structureBalconyNonExpanded,
        structurePartitionWall: form.structurePartitionWall,
        structureOutdoorTerrace: form.structureOutdoorTerrace,
        specialNotes: stdFieldOn('specialNotes') ? form.specialNotes.trim() || undefined : undefined,
        professionalOptionIds:
          stdFieldOn('professionalOptions') && profSelections.length
            ? serializeProfessionalOptionSelections(profSelections)
            : undefined,
        answers: Object.keys(customAnswers).length ? customAnswers : undefined,
        consents: submitConsents,
      });
      const receipt = await getOrderFormByToken(token);
      if (isOrderFormPublicSubmitted(receipt)) {
        setSubmittedReceipt(receipt);
        clearOrderFormCustomerDraft(token);
      }
      };

      if (
        stdFieldOn('moveInDate') &&
        shouldWarnMoveInDateMismatch(
          parseMoveInTiming(form.moveInTiming),
          useDate,
          form.moveInDate,
        )
      ) {
        submitAfterValidationRef.current = finishSubmit;
        setMoveDateMismatchWarnOpen(true);
        setSubmitting(false);
        return;
      }

      await finishSubmit();
    } catch (e) {
      const msg = e instanceof Error ? e.message : '제출에 실패했습니다.';
      const loftHint =
        /복층|미닫이/.test(msg) ? 'order-field-oneRoomLoft' : undefined;
      showSubmitError(msg, loftHint);
    } finally {
      setSubmitting(false);
    }
  };
  handleSubmitRef.current = handleSubmit;

  /** 현재 폼 값 → 선입력(잠금) payload. 빈 칸은 잠그지 않음(고객이 채움). */
  const buildPrefillPayload = (): OrderFormPrefillPayload => {
    const basisOk = form.areaBasis === '공급' || form.areaBasis === '전용';
    const prefillAddress = (() => {
      const addr = form.address.trim();
      if (!isRealCustomerAddress(addr)) return undefined;
      // CRM·접수에서 넘어온 자유 텍스트는 표시만 — 「주소 검색」으로 확정한 경우(또는 기존 잠금)만 prefill
      const alreadyLocked = isMarketerLockedOrderFormAddress(order?.prefillAnswers);
      if (addressConfirmedViaSearch || alreadyLocked) return addr;
      return undefined;
    })();
    return {
      customerName: form.customerName.trim() || undefined,
      customerPhone: form.customerPhone.trim() || undefined,
      customerEmail: form.customerEmail.trim().toLowerCase() || undefined,
      customerPhone2: form.customerPhoneSecondary.trim() || undefined,
      address: prefillAddress,
      addressDetail: prefillAddress && form.addressDetail.trim() ? form.addressDetail.trim() : undefined,
      propertyType: form.propertyType || undefined,
      areaBasis: basisOk ? form.areaBasis : undefined,
      areaPyeong: basisOk && form.areaPyeong.trim() ? form.areaPyeong.trim() : undefined,
      preferredDate: form.preferredDate.trim() || undefined,
      preferredTime: form.preferredDate.trim() ? form.preferredTime || undefined : undefined,
      preferredTimeDetail: form.preferredTimeDetail.trim() || undefined,
      roomCount: form.roomCount.trim() || undefined,
      balconyCount: form.balconyCount.trim() || undefined,
      bathroomCount: form.bathroomCount.trim() || undefined,
      kitchenCount: form.kitchenCount.trim() || undefined,
      buildingType: form.buildingType || undefined,
      moveInTiming: form.moveInTiming || undefined,
      moveInDate: form.moveInDateUndecided ? undefined : form.moveInDate.trim() || undefined,
      moveInDateUndecided: form.moveInDateUndecided || undefined,
      isOneRoom: form.isOneRoom,
      oneRoomLoft: form.isOneRoom && form.oneRoomLoft === true ? true : null,
      oneRoomSlidingPartition: form.isOneRoom && form.oneRoomSlidingPartition === true ? true : null,
      structureBalconyNonExpanded: form.structureBalconyNonExpanded === true ? true : null,
      structurePartitionWall: form.structurePartitionWall === true ? true : null,
      structureOutdoorTerrace: form.structureOutdoorTerrace === true ? true : null,
      specialNotes: form.specialNotes.trim() || undefined,
      professionalOptionIds: profSelections.length
        ? serializeProfessionalOptionSelections(profSelections)
        : undefined,
      answers: Object.keys(customAnswers).length ? customAnswers : undefined,
    };
  };

  /** 마케터 선입력 저장(고객 화면 잠금). */
  const handleSavePrefill = async () => {
    if (!editor?.orderFormId) return;
    // 날짜를 지정했다면 시간대도 반드시 선택해야 함(날짜만 잠그고 시간 비는 상태 방지)
    if (form.preferredDate.trim() && !isValidOrderTimeSlot(form.preferredTime)) {
      showSubmitError('청소 날짜를 선택했다면 시간대도 선택해 주세요.', 'order-field-schedule');
      return;
    }
    setPrefillSaving(true);
    try {
      const keptKind = cleaningKindOption(order?.prefillAnswers?.cleaningKind)?.value;
      await saveOrderFormPrefill(editor.authToken, editor.orderFormId, {
        ...buildPrefillPayload(),
        // 추가 시공이 있는 발주서는 수정 저장 때도 줄과 청소 종류를 그대로 지킨다
        ...(order?.extraWorks?.length && order.baseAmount != null && keptKind
          ? { extraWorks: order.extraWorks, baseAmount: order.baseAmount, cleaningKind: keptKind }
          : {}),
      });
      setPrefillSavedOpen(true);
    } catch (e) {
      showSubmitError(e instanceof Error ? e.message : '저장에 실패했습니다.');
    } finally {
      setPrefillSaving(false);
    }
  };

  /** 발급(생성)+작성 동시: 금액·식별정보로 발주서 생성 후, 입력 항목을 선입력(잠금) 저장. */
  const handleCreateAndPrefill = async (opts?: { skipPhoneCheck?: boolean }) => {
    setIssueOptCollapsed(false);
    if (!editor?.create || !editor.authToken) return;
    const name = form.customerName.trim();
    if (!name) {
      showSubmitError('고객명을 입력해주세요.', 'order-field-customerName');
      return;
    }
    // 전화번호가 없어도 발급은 된다 — 숨고 메시지로 링크를 보내는 경우가 있어서 확인 창만 띄운다 (2026-12-29 표마왕)
    if (
      opts?.skipPhoneCheck !== true &&
      stdFieldOn('customerPhone') &&
      form.customerPhone.replace(/\D/g, '').length < 9
    ) {
      setNoPhoneConfirmOpen(true);
      return;
    }
    const extraRowsErr = issueExtraWorkRowsError(issueExtraRows);
    if (extraRowsErr) {
      showSubmitError(extraRowsErr);
      return;
    }
    const extraLines = issueExtraWorkLines(issueExtraRows);
    const hasExtraWorks = extraLines.length > 0;
    const baseWon = parseIssueAmountWon(issueAmounts.totalAmount);
    if (hasExtraWorks) {
      const baseErr = validateIssueAmountWon(baseWon, `${cleaningKindOption(issueExtraKind)?.label ?? '기본 청소'} 금액`);
      if (baseErr) {
        showSubmitError(baseErr);
        return;
      }
    }
    const total = baseWon + extraLines.reduce((sum, line) => sum + line.amountWon, 0);
    const totalErr = validateIssueAmountWon(total, '총 금액');
    if (totalErr) {
      showSubmitError(totalErr);
      return;
    }
    const basisOk = form.areaBasis === '공급' || form.areaBasis === '전용';
    const areaFlags = fillRuleOf(staffFillRules, 'areaPyeong');
    if (stdFieldOn('areaPyeong') && (marketerMustFillAtIssue(areaFlags) || (canMarketerWrite(areaFlags) && (basisOk || form.areaPyeong.trim())))) {
      if (marketerMustFillAtIssue(areaFlags) || basisOk || form.areaPyeong.trim()) {
        if (!basisOk) {
          showSubmitError('면적 기준(공급/전용)을 선택하고 평수를 입력해 주세요.', 'order-field-area');
          return;
        }
        const py = parseFloat(form.areaPyeong.replace(/,/g, ''));
        if (!form.areaPyeong.trim() || !Number.isFinite(py) || py <= 0) {
          showSubmitError('평수를 양수 숫자로 입력해 주세요.', 'order-field-area');
          return;
        }
      }
    }
    const areaPyeongNum =
      stdFieldOn('areaPyeong') && basisOk
        ? parseFloat(form.areaPyeong.replace(/,/g, ''))
        : null;
    if (stdFieldOn('specialNotes') && !noSpecialNotes && !form.specialNotes.trim()) {
      showSubmitError('특이사항을 입력하거나 "특이사항 없음"을 체크해 주세요.');
      return;
    }
    const dateFlags = fillRuleOf(staffFillRules, 'preferredDate');
    if (stdFieldOn('preferredDate') && !form.preferredDate.trim() && !canCustomerWrite(dateFlags)) {
      showSubmitError('청소 날짜를 선택해 주세요.', 'order-field-schedule');
      return;
    }
    // 날짜를 선택했다면 시간대도 반드시 선택
    if (form.preferredDate.trim() && !isValidOrderTimeSlot(form.preferredTime)) {
      showSubmitError('청소 날짜를 선택했다면 시간대도 선택해 주세요.', 'order-field-schedule');
      return;
    }
    const deposit = noDeposit ? 0 : resolveIssueDepositWon(issueAmounts.depositAmount);
    const depositErr = validateIssueAmountWon(deposit, '예약금');
    if (depositErr) {
      showSubmitError(depositErr);
      return;
    }
    const balance = hasExtraWorks
      ? total - deposit
      : resolveIssueBalanceWon(total, deposit, issueAmounts.balanceAmount);
    const balanceErr = validateIssueAmountWon(balance, '잔금');
    if (balanceErr) {
      showSubmitError(balanceErr);
      return;
    }
    setPrefillSaving(true);
    try {
      const leadSource = editor.create.leadSource?.trim();
      if (!leadSource) {
        showSubmitError('유입 경로를 선택해 주세요.');
        setPrefillSaving(false);
        return;
      }
      const operatingCompanyId = editor.create.operatingCompanyId?.trim();
      if (!editor.create.pendingInquiryId?.trim() && !operatingCompanyId) {
        showSubmitError('영업 브랜드를 선택해 주세요.');
        setPrefillSaving(false);
        return;
      }
      const hasDate = Boolean(form.preferredDate.trim());
      const order = await createOrderForm(editor.authToken, {
        customerName: name,
        customerPhone: form.customerPhone.trim() || undefined,
        totalAmount: total,
        depositAmount: deposit,
        balanceAmount: balance,
        optionNote: issueAmounts.optionNote.trim() || undefined,
        preferredDate: hasDate ? form.preferredDate.trim() : undefined,
        preferredTime: hasDate ? form.preferredTime || undefined : undefined,
        preferredTimeDetail: form.preferredTimeDetail.trim() || undefined,
        ...(areaPyeongNum != null ? { areaPyeong: areaPyeongNum, areaBasis: form.areaBasis } : {}),
        pendingInquiryId: editor.create.pendingInquiryId || undefined,
        ...(editor.create.crmSeed?.followupId ? { followupId: editor.create.crmSeed.followupId } : {}),
        ...(editor.create.crmSeed?.followupIds?.length ? { followupIds: editor.create.crmSeed.followupIds } : {}),
        ...(editor.create.crmSeed?.followupSafePhone ? { followupSafePhone: editor.create.crmSeed.followupSafePhone } : {}),
        ...(editor.create.crmSeed?.followupChatKey ? { followupChatKey: editor.create.crmSeed.followupChatKey } : {}),
        ...(editor.create.crmSeed?.crmNickname ? { crmNickname: editor.create.crmSeed.crmNickname } : {}),
        ...(editor.create.crmSeed?.teamLeaderMemo ? { teamLeaderMemo: editor.create.crmSeed.teamLeaderMemo } : {}),
        internalCustomerTone: internalCustomerToneForApi(editor.create.internalCustomerTone),
        templateId: editor.create.templateId || undefined,
        leadSource,
        ...(operatingCompanyId ? { operatingCompanyId } : {}),
        ...(editor.create.collaborationMarketerId !== undefined
          ? { collaborationMarketerId: editor.create.collaborationMarketerId }
          : {}),
        extraWorkNotice: editor.create.extraWorkNotice === true,
        ...(hasExtraWorks
          ? { extraWorks: extraLines, baseAmount: baseWon, cleaningKind: issueExtraKind }
          : {}),
      });
      // 선입력 저장이 청소 종류를 덮어쓰지 않도록 추가 시공을 같이 보낸다
      await saveOrderFormPrefill(editor.authToken, order.id, {
        ...buildPrefillPayload(),
        ...(hasExtraWorks
          ? { extraWorks: extraLines, baseAmount: baseWon, cleaningKind: issueExtraKind }
          : {}),
      });
      editor.create.onCreated(order);
    } catch (e) {
      showSubmitError(e instanceof Error ? e.message : '발급에 실패했습니다.');
    } finally {
      setPrefillSaving(false);
    }
  };

  useEffect(() => {
    if (!staffView) return;
    const onClick = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const anchor = target.closest('a[href]');
      if (!(anchor instanceof HTMLAnchorElement)) return;
      let url: URL;
      try {
        url = new URL(anchor.href);
      } catch {
        return;
      }
      if (url.origin !== window.location.origin) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      const path = url.pathname;
      if (path.startsWith('/order/') || path.startsWith('/info')) return;
      event.preventDefault();
      event.stopPropagation();
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [staffView]);

  const handleLeavePage = () => {
    if (staffView) {
      notifyOrderFormStaffViewClose();
      return;
    }
    if (editor?.onClose) {
      editor.onClose();
      return;
    }
    const result = tryLeavePublicPage();
    if (result === 'stayed') {
      setLeavePageHint(PUBLIC_PAGE_CLOSE_HINT);
    }
  };

  const handleDismissReceipt = () => {
    if (staffView) {
      notifyOrderFormStaffViewClose();
      return;
    }
    if (editor?.onClose) {
      editor.onClose();
      return;
    }
    dismissSubmittedReceipt(() => setLeavePageHint(PUBLIC_PAGE_CLOSE_HINT));
  };

  const customerWizard = useOrderFormModel({
    token,
    enabled: !isEditor,
    loaded: Boolean(order) && !loading,
    form,
    setForm,
    customAnswers,
    setCustomAnswers,
    profSelections,
    setProfSelections,
    order,
    customFields: visibleOrderFormCustomFields,
    isEditor,
    guideTermsAt: guideTermsConsent?.at ?? null,
    setGuideTermsConsent,
    addressConfirmedViaSearch,
    setAddressConfirmedViaSearch,
  });
  wizardGoToRef.current = customerWizard.goTo;

  const CloseButton = ({ onClick = handleLeavePage }: { onClick?: () => void }) => (
    <button
      type="button"
      onClick={onClick}
      className="rounded border border-gray-300 px-3 py-1.5 text-sm text-gray-500 hover:bg-gray-50 hover:text-gray-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2"
    >
      닫기
    </button>
  );

  if (loading) {
    if (isInline) {
      return (
        <div className="py-8 text-center text-fluid-sm text-gray-500" role="status">
          발주서 양식 불러오는 중…
        </div>
      );
    }
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4 relative">
        <div className="absolute top-4 right-4"><CloseButton /></div>
        <p className="text-gray-600">로딩 중...</p>
      </div>
    );
  }

  if (submittedReceipt && token) {
    return (
      <OrderFormSubmissionReceiptView
        token={token}
        customerName={submittedReceipt.customerName}
        customerEmail={submittedReceipt.customerEmail}
        submittedAt={submittedReceipt.submittedAt}
        inquiryNumber={submittedReceipt.inquiryNumber}
        snapshot={submittedReceipt.customerSubmissionSnapshot}
        formConfig={submittedReceipt.formConfig}
        submissionEmail={submittedReceipt.submissionEmail}
        publicCompanyTrust={submittedReceipt.publicCompanyTrust}
        companyDisplayName={submittedReceipt.publicBranding?.displayName}
        headerRight={<CloseButton onClick={handleDismissReceipt} />}
        onDismiss={handleDismissReceipt}
        leaveHint={leavePageHint}
        templateId={submittedReceipt.template?.id}
        choicePages={order?.template?.customerPages}
        readOnly={staffView}
      />
    );
  }

  if (error && !order) {
    if (isInline) {
      return (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-fluid-sm text-red-800" role="alert">
          <p>{error}</p>
        </div>
      );
    }
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4 relative">
        <div className="absolute top-4 right-4"><CloseButton /></div>
        <div className="text-center">
          <p className="text-red-600">{error}</p>
          <p className="text-sm text-gray-500 mt-2">링크가 만료되었거나 잘못된 주소일 수 있습니다.</p>
        </div>
      </div>
    );
  }

  const inputCls = `w-full px-3 py-2 border border-gray-300 rounded text-sm${isCreate ? ' bg-white' : ''}`;
  // 발급 화면은 칸 제목을 진하고 크게 — 설명 글(작은 회색)과 한눈에 구분되게
  const labelCls = isCreate
    ? 'block text-[15px] font-bold leading-snug text-slate-900 mb-1.5'
    : 'block text-sm font-medium text-gray-700 mb-1';
  // 마케터 발급(작성) 시 마케터가 반드시 채워야 하는 항목은 굵은 빨강으로 강조
  const reqLabelCls = isCreate ? 'block text-sm font-semibold text-gray-800 mb-1' : labelCls;
  const whoBadge = (key: OrderFormFillRuleKey) =>
    isEditor && !isCreate ? <OrderFormIssueFillWhoBadge flags={fillRuleOf(staffFillRules, key)} /> : null;
  /**
   * 발급 화면에서만 — 마케터가 꼭 적어야 하는 칸을 위로, 고객이 적어도 되는 칸을 아래로 보낸다.
   * 칸 자체(이름·검사·저장)는 그대로 두고 보이는 순서만 바꾼다. 고객 화면·수정 화면은 원래 순서다.
   */
  const issueFieldIsTop = (keys: OrderFormFillRuleKey[], alwaysAtIssue?: boolean) =>
    Boolean(alwaysAtIssue) || keys.some((key) => marketerMustFillAtIssue(fillRuleOf(staffFillRules, key)));
  /** PC 넓은 발급 화면(관리자 발급) — 칸을 네 줄 격자에 짧게 놓고, 금액 표와 발급 단추는 오른쪽에 붙인다 */
  const wideIssue = isCreate && Boolean(editor?.wideIssueLayout);
  const issueNameRowCount =
    1 + (issueFieldIsTop(['customerPhone']) ? 1 : 0) + (issueFieldIsTop(['address']) ? 1 : 0);
  /** 넓은 화면에서 칸 하나가 차지하는 폭(네 칸 중 몇 칸) */
  const issueSpanOf = (base: number, top: boolean): number => {
    if (base === 2) return issueNameRowCount === 2 ? 2 : 1;
    if (base === 4) return top && issueNameRowCount === 3 ? 1 : 2;
    if (base === 3 || base === 6) return 2;
    if (base === 7) return issueNameRowCount === 1 ? 1 : 2;
    if (base === 8 || base === 9 || base === 10 || base === 11) return 2;
    return 4;
  };
  const issueOrder = (base: number, keys: OrderFormFillRuleKey[], alwaysAtIssue?: boolean): React.CSSProperties | undefined => {
    if (!isCreate) return undefined;
    const top = issueFieldIsTop(keys, alwaysAtIssue);
    // 넓은 화면에서는 성함·날짜·시간대를 한 줄에 두려고 건축물·면적을 그 뒤로 보낸다
    const seq = wideIssue && base === 5 ? 75 : base * 10;
    const style: React.CSSProperties = { order: (top ? 1000 : 5000) + seq };
    if (wideIssue) style.gridColumn = `span ${issueSpanOf(base, top)} / span ${issueSpanOf(base, top)}`;
    else {
      // 좁은 발급 화면(텔레CRM 창·휴대폰) — 칸마다 카드로 나누고, ①은 보라 테두리 ②는 회색 바탕으로 묶음이 보이게
      Object.assign(style, top ? ISSUE_CARD_TOP_STYLE : ISSUE_CARD_OPT_STYLE);
    }
    if (!top && issueOptCollapsed) style.display = 'none';
    return style;
  };
  /** 발급 단추 위에 늘 보이는 한 줄 요약 — 화면을 내려도 금액을 확인하고 발급할 수 있게 */
  const issueSummary = (() => {
    if (!isCreate) return null;
    const base = parseIssueAmountWon(issueAmounts.totalAmount);
    const extraLines = issueExtraWorkLines(issueExtraRows);
    const extraSum = extraLines.reduce((sum, line) => sum + line.amountWon, 0);
    const total = base + extraSum;
    if (total <= 0) return null;
    const deposit = noDeposit ? 0 : resolveIssueDepositWon(issueAmounts.depositAmount);
    const kindLabel = cleaningKindOption(issueExtraKind)?.label ?? '기본 청소';
    const won = (n: number) => n.toLocaleString('ko-KR');
    const detail = [
      extraLines.length > 0 ? `${kindLabel} ${won(base)} + 추가 ${extraLines.length}건 ${won(extraSum)}` : '',
      `예약금 ${won(deposit)} · 잔금 ${won(Math.max(0, total - deposit))}`,
    ]
      .filter(Boolean)
      .join(' · ');
    return { total, detail, base, extraLines, deposit, kindLabel };
  })();
  /** 순서를 바꾼 발급 화면에서는 「1. 2. 3.」 번호를 떼고 보여 준다 */
  const fieldNo = (n: number) => (isCreate ? '' : `${n}. `);
  const radioGroupCls = 'flex flex-wrap gap-x-4 gap-y-2 text-sm text-gray-800';
  const radioLabelCls = 'inline-flex items-center gap-2 cursor-pointer';
  const dateLockedByAdmin = !isEditor && isOrderFormDateLockedFromOrder(order);
  const timeLockedByAdmin = !isEditor && isOrderFormTimeLockedFromOrder(order);
  const detailLockedByAdmin = !isEditor && Boolean(order?.preferredTimeDetail?.trim());
  const areaLockedByAdmin = !isEditor && isOrderFormAreaLockedFromOrder(order);
  const resolvedTimeSlotForDetail = resolvePreferredTimeSlotForDetail(
    form.preferredTime,
    timeSlotLabels,
  );
  const timeDetailSelectOptions = getPreferredTimeDetailSelectOptions(
    form.preferredTime,
    timeSlotLabels,
    configuredTimeDetailsForOrder(order, form.preferredTime),
  );
  const preferredTimeHelp =
    order?.template?.systemFields?.find((field) => field.systemField === 'preferredTime')?.helpText?.trim() || '';
  const preferredTimeDetailHelp =
    order?.template?.systemFields?.find((field) => field.systemField === 'preferredTimeDetail')?.helpText?.trim() ||
    '';

  // 마케터 선입력 잠금 — 값이 있는 키는 고객 화면에서 읽기전용. 편집(마케터) 모드는 항상 편집 가능.
  const prefillMap = order?.prefillAnswers ?? null;
  const lockKey = (key: string): boolean => {
    if (isEditor || !prefillMap) return false;
    if (key === 'cleaningKind') return false;
    const v = (prefillMap as Record<string, unknown>)[key];
    if (v == null) return false;
    if (typeof v === 'string') return v.trim().length > 0;
    if (Array.isArray(v)) return v.length > 0;
    if (typeof v === 'boolean') return v === true;
    if (typeof v === 'number') return Number.isFinite(v);
    return false;
  };
  const lockedInputCls = 'bg-gray-100 text-gray-500 cursor-not-allowed';
  const clsWithLock = (key: string, base: string): string =>
    lockKey(key) ? `${base} ${lockedInputCls}` : base;
  const addressFieldLocked = !isEditor && isMarketerLockedOrderFormAddress(prefillMap);
  const addressDetailFieldDisabled =
    lockKey('addressDetail') ||
    (!isEditor && !addressConfirmedViaSearch && !isRealCustomerAddress(form.address));
  const profLocked = lockKey('professionalOptionIds');
  const moveLocked =
    lockKey('moveInTiming') || lockKey('moveInDate') || lockKey('moveInDateUndecided');

  const pageDialogs = (
    <>
        {choiceModal === 'time' && choiceSettings && editorAuthToken ? (
          <TimeSlotSettingsModal
            token={editorAuthToken}
            initial={choiceSettings.timeSlots}
            onClose={() => setChoiceModal(null)}
            onSaved={(next) => void refreshChoicesAfterSave(next)}
          />
        ) : null}
        {choiceModal === 'property' && choiceSettings && editorAuthToken ? (
          <PropertyTypeSettingsModal
            token={editorAuthToken}
            initial={choiceSettings.propertyTypes}
            onClose={() => setChoiceModal(null)}
            onSaved={(next) => void refreshChoicesAfterSave(next)}
          />
        ) : null}

        {!isEditor ? (
          <OrderFormGuideAgreeModal
            open={guideAgreeModalOpen}
            onClose={() => setGuideAgreeModalOpen(false)}
            mode={guideTermsConsent ? 'view' : 'agree'}
            brandSlug={resolvePublicBrandSlug() || undefined}
            templateId={order?.template?.id}
            consents={
              guideTermsConsent
                ? {
                    guideTerms: {
                      agreedAt: guideTermsConsent.at,
                      typedName: guideTermsConsent.typedName,
                    },
                  }
                : null
            }
            onAgree={(payload) => {
              setGuideTermsConsent(payload);
            }}
          />
        ) : null}
        {prefillSavedOpen ? (
          <div
            className="fixed inset-0 z-[1001] flex items-center justify-center bg-black/50 backdrop-blur-[2px] p-4"
            role="dialog"
            aria-modal="true"
          >
            <div className="w-full max-w-sm overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-black/5">
              <div className="flex flex-col items-center px-6 pb-5 pt-7 text-center">
                <h2 className="text-base font-semibold tracking-tight text-gray-900">저장했습니다</h2>
                <p className="mt-2 text-[15px] leading-relaxed text-gray-700">
                  입력하신 항목은 고객 발주서에서 <span className="font-medium">읽기전용으로 잠깁니다.</span> 비워 둔 항목은 고객이 직접 작성합니다.
                </p>
                <p className="mt-2 text-xs text-gray-500">같은 링크로 언제든 다시 수정할 수 있습니다(고객 제출 전).</p>
              </div>
              <div className="flex justify-center border-t border-gray-100 bg-gray-50/60 px-4 py-3">
                <button
                  type="button"
                  onClick={() => {
                    setPrefillSavedOpen(false);
                    if (editor?.onClose) editor.onClose();
                  }}
                  className="w-full rounded-lg bg-gray-900 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-gray-800"
                  autoFocus
                >
                  확인
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {submitErrorModal ? (
          <div
            className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/50 backdrop-blur-[2px] p-4 animate-[fadeIn_150ms_ease-out]"
            role="dialog"
            aria-modal="true"
            aria-labelledby="order-submit-error-title"
            onClick={() => setSubmitErrorModal(null)}
          >
            <div
              className="w-full max-w-sm overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-black/5 animate-[popIn_180ms_cubic-bezier(0.2,0.7,0.2,1.2)]"
              onClick={(e) => e.stopPropagation()}
              role="presentation"
            >
              <div className="flex flex-col items-center px-6 pb-5 pt-7 text-center">
                <div className="flex h-14 w-14 items-center justify-center rounded-full bg-amber-50 ring-8 ring-amber-50/60">
                  <svg
                    className="h-7 w-7 text-amber-500"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M12 9v4" />
                    <path d="M12 17h.01" />
                    <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" />
                  </svg>
                </div>
                <h2
                  id="order-submit-error-title"
                  className="mt-4 text-base font-semibold tracking-tight text-gray-900"
                >
                  {submitErrorModal.messages.length > 1
                    ? '입력하지 않은 항목이 있어요'
                    : '한 가지 확인이 필요해요'}
                </h2>
                {submitErrorModal.messages.length > 1 ? (
                  <ul className="mt-3 w-full max-h-[40vh] space-y-1.5 overflow-y-auto text-left text-[15px] leading-relaxed text-gray-700">
                    {submitErrorModal.messages.map((msg, idx) => (
                      <li key={`${idx}-${msg.slice(0, 24)}`} className="flex gap-2">
                        <span className="mt-0.5 shrink-0 text-amber-600" aria-hidden>
                          •
                        </span>
                        <span className="min-w-0 break-words">{msg}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2 whitespace-pre-wrap break-words text-[15px] leading-relaxed text-gray-700">
                    {submitErrorModal.messages[0]}
                  </p>
                )}
                <p className="mt-3 text-xs text-gray-500">
                  확인을 누르면 첫 번째 미입력 항목으로 이동합니다.
                </p>
              </div>
              <div className="flex gap-2 border-t border-gray-100 bg-gray-50/60 px-4 py-3">
                <button
                  type="button"
                  onClick={() => setSubmitErrorModal(null)}
                  className="min-h-11 flex-1 rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-sm font-semibold text-gray-700 shadow-sm transition hover:bg-gray-50"
                >
                  닫기
                </button>
                <button
                  type="button"
                  onClick={dismissSubmitErrorModal}
                  className="min-h-11 flex-1 rounded-lg bg-gray-900 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-gray-800 active:scale-[0.99]"
                  autoFocus
                >
                  확인
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {areaBasisAckModal ? (
          <div
            className="fixed inset-0 z-[1002] flex items-center justify-center bg-black/50 backdrop-blur-[2px] p-4 animate-[fadeIn_150ms_ease-out]"
            role="dialog"
            aria-modal="true"
            aria-labelledby="area-basis-ack-title"
          >
            <div
              className="flex max-h-[min(92vh,36rem)] w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-black/5 animate-[popIn_180ms_cubic-bezier(0.2,0.7,0.2,1.2)]"
              onClick={(e) => e.stopPropagation()}
              role="presentation"
            >
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-5 pb-4 pt-5 sm:px-6">
                <h2
                  id="area-basis-ack-title"
                  className="text-base font-semibold tracking-tight text-gray-900"
                >
                  {areaBasisAckModal === '공급'
                    ? '공급면적 (분양 평수)'
                    : '전용면적 (실제 내 집 공간)'}
                </h2>
                <div className="mt-4 rounded-xl border-2 border-red-300 bg-red-50 px-4 py-3.5 shadow-sm">
                  <p className="text-base font-bold leading-snug text-red-950 sm:text-[1.05rem]">
                    주의: 면적란에는 반드시{' '}
                    <span className="underline decoration-2 decoration-red-700 underline-offset-2">평수</span>로 적어
                    주세요.
                  </p>
                  <p className="mt-2 text-sm font-semibold leading-snug text-red-900">
                    제곱미터(㎡)만 알고 계시면, 평으로 치수 변환(환산)한 값을 입력해야 합니다. ㎡ 그대로 넣지 마세요.
                  </p>
                  <div
                    className="mt-3 border-4 border-red-700 bg-red-100 px-3 py-3.5 shadow-inner"
                    role="note"
                  >
                    <p className="text-center text-fluid-base font-black leading-snug text-red-900 sm:text-lg">
                      <span className="underline decoration-red-900 decoration-4 underline-offset-[5px]">
                        분양 때 나오는{' '}
                        <span className="text-red-800">타입·평형 명칭</span>은 면적란에{' '}
                        <span className="text-red-950">절대 적지 마세요.</span>
                      </span>
                    </p>
                    <p className="mt-2.5 text-center text-sm font-extrabold leading-snug text-red-950">
                      <span className="underline decoration-red-800 decoration-2 underline-offset-2">
                        34평형 · 59㎡형 · ○○A 타입 등 표기는 모두 금지
                      </span>{' '}
                      — 등기·계약서의{' '}
                      <span className="underline decoration-red-900 decoration-[3px] underline-offset-2">
                        실제 평수(숫자)
                      </span>
                      만 적어 주세요.
                    </p>
                  </div>
                  <p className="mt-1.5 text-fluid-xs font-medium text-red-900/90">
                    참고: 1평 ≈ 3.3058㎡ — 예) 전용 84㎡ → 약 25.4평
                  </p>
                </div>
                <div className="mt-4 space-y-3 text-sm leading-relaxed text-gray-800">
                  {areaBasisAckModal === '공급' ? (
                    <>
                      <p>
                        공급면적은 &apos;전용면적&apos;에 이웃과 함께 사용하는 &apos;주거 공용면적&apos;을 합친
                        공간입니다.
                      </p>
                      <p>
                        <span className="font-semibold text-gray-900">주거 공용면적이란?</span> 아파트 건물 내에서
                        다른 세대와 공동으로 사용하는 계단, 복도, 엘리베이터, 1층 현관 등을 말합니다.
                      </p>
                      <p>
                        <span className="font-semibold text-gray-900">공식:</span> 공급면적 = 전용면적 + 주거 공용면적
                      </p>
                      <p>
                        <span className="font-semibold text-gray-900">특징:</span> 우리가 보통 아파트 크기를 말할 때
                        &quot;34평형이다&quot;, &quot;25평형이다&quot;라고 부르는 기준이 바로 이 공급면적(분양면적)입니다.
                      </p>
                    </>
                  ) : (
                    <>
                      <p>
                        전용면적은 현관문을 열고 들어가서 나 혼자(우리 가족만) 독점적으로 사용하는 실제 거주 공간을
                        말합니다.
                      </p>
                      <p>
                        <span className="font-semibold text-gray-900">포함되는 공간:</span> 거실, 침실, 주방, 화장실 등
                      </p>
                      <p>
                        <span className="font-semibold text-gray-900">제외되는 공간:</span> 발코니(베란다)는
                        &apos;서비스 면적&apos;으로 분류되어 전용면적에 포함되지 않습니다.
                      </p>
                      <p>
                        <span className="font-semibold text-gray-900">특징:</span> 세금 산정(취득세, 재산세 등)이나
                        청약 자격을 결정할 때 기준이 되는 가장 중요한 면적입니다. 예를 들어 등기에는 &apos;전용 84㎡&apos;
                        처럼 나오는 경우가 많은데, 발주서에는 그에 맞게{' '}
                        <span className="font-semibold text-gray-900">평으로 환산한 숫자</span>를 적어 주세요.
                      </p>
                    </>
                  )}
                </div>
                <div className="mt-5 rounded-lg border-2 border-amber-300 bg-amber-50 px-3 py-3.5 text-sm font-semibold leading-snug text-amber-950">
                  <span className="font-bold text-amber-950">안내 · </span>
                  {AREA_BASIS_COST_WARNING}
                </div>
              </div>
              <div className="shrink-0 border-t border-gray-100 bg-gray-50/80 px-4 py-3 sm:px-6">
                <button
                  type="button"
                  onClick={confirmAreaBasisAck}
                  className="w-full rounded-lg bg-gray-900 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-gray-800 active:scale-[0.99]"
                  autoFocus
                >
                  확인하였습니다.
                </button>
              </div>
            </div>
          </div>
        ) : null}

        <OrderFormFarDateWarning
          dateYmd={farDatePending}
          onConfirm={confirmFarDate}
          onRepick={() => setFarDatePending(null)}
        />

        {customerScheduleAckEnabled && serviceDateAckOpen && pendingServiceDate ? (
          <div
            className="fixed inset-0 z-[1001] flex items-end justify-center bg-black/50 backdrop-blur-[2px] p-0 sm:items-center sm:p-4 animate-[fadeIn_150ms_ease-out]"
            role="dialog"
            aria-modal="true"
            aria-labelledby="service-date-ack-title"
            aria-describedby="service-date-ack-desc"
            onClick={() => dismissServiceDateAck()}
          >
            <div
              className="w-full max-h-[min(92dvh,640px)] sm:max-h-[85vh] max-w-lg overflow-hidden rounded-t-2xl bg-white shadow-2xl ring-1 ring-black/5 sm:rounded-2xl animate-[popIn_180ms_cubic-bezier(0.2,0.7,0.2,1.2)]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="max-h-[min(92dvh,640px)] sm:max-h-[85vh] overflow-y-auto overscroll-y-contain">
                <div className="border-b border-gray-100 bg-gradient-to-b from-gray-50/90 to-white px-5 pb-4 pt-5 sm:px-6">
                  <div className="flex items-start gap-3">
                    <div
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-50 ring-1 ring-amber-100/80"
                      aria-hidden
                    >
                      <svg
                        className="h-6 w-6 text-amber-800"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <rect x="3" y="4" width="18" height="18" rx="2" />
                        <path d="M16 2v4M8 2v4M3 10h18" />
                      </svg>
                    </div>
                    <div className="min-w-0 flex-1">
                      <h2
                        id="service-date-ack-title"
                        className="text-base font-semibold leading-snug tracking-tight text-gray-900"
                      >
                        <OrderFormModalFormattedText
                          text={ORDER_FORM_CONFIG_DEFAULTS.serviceDateAckTitle}
                          className="break-words leading-snug"
                        />
                      </h2>
                      <p className="mt-1 text-fluid-xs text-gray-500">
                        선택하신 날짜:{' '}
                        <span className="font-medium text-gray-800 tabular-nums">
                          {formatDateCompactWithWeekday(pendingServiceDate)}
                        </span>
                      </p>
                    </div>
                  </div>
                </div>
                <div id="service-date-ack-desc" className="px-5 py-4 text-fluid-sm leading-relaxed text-gray-700 sm:px-6">
                  <OrderFormModalFormattedText text={serviceDateAckBodyExpanded} />
                  <div className="mt-4 rounded-lg border border-amber-200/80 bg-amber-50/90 px-3 py-2.5 text-fluid-xs text-amber-950">
                    <OrderFormModalFormattedText
                      text={ORDER_FORM_CONFIG_DEFAULTS.serviceDateAckConsentHint}
                      className="break-words leading-relaxed"
                    />
                  </div>
                </div>
              </div>
              <div className="flex flex-col-reverse gap-2 border-t border-gray-100 bg-gray-50/80 px-4 py-3 sm:flex-row sm:justify-end sm:gap-3 sm:px-5">
                <button
                  type="button"
                  onClick={() => cancelServiceDateAck()}
                  className="w-full rounded-lg border border-gray-300 bg-white px-4 py-3 text-fluid-sm font-medium text-gray-800 shadow-sm transition hover:bg-gray-50 active:scale-[0.99] sm:w-auto sm:min-w-[7rem] sm:py-2.5"
                >
                  취소
                </button>
                <button
                  type="button"
                  onClick={() => confirmServiceDateAck()}
                  className="w-full rounded-lg bg-gray-900 px-4 py-3 text-fluid-sm font-semibold text-white shadow-sm transition hover:bg-gray-800 active:scale-[0.99] sm:w-auto sm:min-w-[11rem] sm:py-2.5"
                  autoFocus
                >
                  동의합니다
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {moveDateMismatchWarnOpen ? (
          <div
            className="fixed inset-0 z-[1001] flex items-end justify-center bg-black/50 backdrop-blur-[2px] p-0 sm:items-center sm:p-4 animate-[fadeIn_150ms_ease-out]"
            role="dialog"
            aria-modal="true"
            aria-labelledby="move-date-mismatch-title"
            onClick={() => {
              setMoveDateMismatchWarnOpen(false);
              submitAfterValidationRef.current = null;
            }}
          >
            <div
              className="w-full max-w-lg overflow-hidden rounded-t-2xl bg-white shadow-2xl ring-1 ring-black/5 sm:rounded-2xl animate-[popIn_180ms_cubic-bezier(0.2,0.7,0.2,1.2)]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="border-b border-gray-100 bg-gradient-to-b from-amber-50/90 to-white px-5 pb-4 pt-5 sm:px-6">
                <h2 id="move-date-mismatch-title" className="text-base font-semibold text-gray-900">
                  일정 확인
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-gray-700">
                  청소일과 이사일이 다릅니다. 아래 버튼으로 해당 날짜를 바꾸거나, 맞다면 이대로 제출할 수 있습니다.
                </p>
              </div>
              <div className="flex flex-col gap-2 px-5 py-4 sm:px-6">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    className="rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm font-medium text-gray-800 hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2"
                    onClick={() => {
                      setMoveDateMismatchWarnOpen(false);
                      submitAfterValidationRef.current = null;
                      if (isEditor) scrollToOrderFormField('orderform-pref-y');
                      else customerWizard.goTo('date');
                    }}
                  >
                    청소일 수정
                  </button>
                  <button
                    type="button"
                    className="rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm font-medium text-gray-800 hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2"
                    onClick={() => {
                      setMoveDateMismatchWarnOpen(false);
                      submitAfterValidationRef.current = null;
                      if (isEditor) scrollToOrderFormField('orderform-move-y');
                      else customerWizard.goTo('moveIn');
                    }}
                  >
                    이사일 수정
                  </button>
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2"
                    onClick={() => {
                      setMoveDateMismatchWarnOpen(false);
                      submitAfterValidationRef.current = null;
                      if (!isEditor) customerWizard.goPrev();
                    }}
                  >
                    뒤로
                  </button>
                  <button
                    type="button"
                    className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2 disabled:opacity-50 disabled:pointer-events-none"
                    disabled={submitting}
                    onClick={async () => {
                      setMoveDateMismatchWarnOpen(false);
                      const run = submitAfterValidationRef.current;
                      submitAfterValidationRef.current = null;
                      if (!run) return;
                      setSubmitting(true);
                      try {
                        await run();
                      } catch (e) {
                        showSubmitError(e instanceof Error ? e.message : '제출에 실패했습니다.');
                      } finally {
                        setSubmitting(false);
                      }
                    }}
                  >
                    이대로 제출
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : null}

        {customerScheduleAckEnabled && timeSlotAckOpen && pendingTimeSlot ? (
          <div
            className="fixed inset-0 z-[1001] flex items-end justify-center bg-black/50 backdrop-blur-[2px] p-0 sm:items-center sm:p-4 animate-[fadeIn_150ms_ease-out]"
            role="dialog"
            aria-modal="true"
            aria-labelledby="time-slot-ack-title"
            aria-describedby="time-slot-ack-desc"
            onClick={() => cancelTimeSlotAck()}
          >
            <div
              className="w-full max-h-[min(92dvh,640px)] sm:max-h-[85vh] max-w-lg overflow-hidden rounded-t-2xl bg-white shadow-2xl ring-1 ring-black/5 sm:rounded-2xl animate-[popIn_180ms_cubic-bezier(0.2,0.7,0.2,1.2)]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="max-h-[min(92dvh,640px)] sm:max-h-[85vh] overflow-y-auto overscroll-y-contain">
                <div className="border-b border-gray-100 bg-gradient-to-b from-gray-50/90 to-white px-5 pb-4 pt-5 sm:px-6">
                  <div className="flex items-start gap-3">
                    <div
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-50 ring-1 ring-blue-100/80"
                      aria-hidden
                    >
                      <svg
                        className="h-6 w-6 text-blue-700"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <circle cx="12" cy="12" r="9" />
                        <path d="M12 7v6l3 2" />
                      </svg>
                    </div>
                    <div className="min-w-0 flex-1">
                      <h2
                        id="time-slot-ack-title"
                        className="text-base font-semibold leading-snug tracking-tight text-gray-900"
                      >
                        <OrderFormModalFormattedText
                          text={ORDER_FORM_CONFIG_DEFAULTS.timeSlotAckTitle}
                          className="break-words leading-snug"
                        />
                      </h2>
                      <p className="mt-1 text-fluid-xs text-gray-500">
                        선택 예정:{' '}
                        <span className="font-medium text-gray-800">
                          {timeSlotOptions.find((o) => o.value === pendingTimeSlot)?.label ??
                            labelForTimeSlot(pendingTimeSlot, timeSlotLabels)}
                        </span>
                      </p>
                    </div>
                  </div>
                </div>
                <div id="time-slot-ack-desc" className="px-5 py-4 text-fluid-sm leading-relaxed text-gray-700 sm:px-6">
                  <OrderFormModalFormattedText
                    text={timeSlotAckBodyWithSlotLabels(
                      orderFormConfigLine(
                        order?.formConfig?.timeSlotAckBody,
                        ORDER_FORM_CONFIG_DEFAULTS.timeSlotAckBody,
                      ),
                      timeSlotOptions.map((o) => o.label),
                    )}
                  />
                  <div className="mt-4 rounded-lg border border-amber-200/80 bg-amber-50/90 px-3 py-2.5 text-fluid-xs text-amber-950">
                    <OrderFormModalFormattedText
                      text={ORDER_FORM_CONFIG_DEFAULTS.timeSlotAckConsentHint}
                      className="break-words leading-relaxed"
                    />
                  </div>
                </div>
              </div>
              <div className="flex flex-col-reverse gap-2 border-t border-gray-100 bg-gray-50/80 px-4 py-3 sm:flex-row sm:justify-end sm:gap-3 sm:px-5">
                <button
                  type="button"
                  onClick={() => cancelTimeSlotAck()}
                  className="w-full rounded-lg border border-gray-300 bg-white px-4 py-3 text-fluid-sm font-medium text-gray-800 shadow-sm transition hover:bg-gray-50 active:scale-[0.99] sm:w-auto sm:min-w-[7rem] sm:py-2.5"
                >
                  취소
                </button>
                <button
                  type="button"
                  onClick={() => confirmTimeSlotAck()}
                  className="w-full rounded-lg bg-gray-900 px-4 py-3 text-fluid-sm font-semibold text-white shadow-sm transition hover:bg-gray-800 active:scale-[0.99] sm:w-auto sm:min-w-[11rem] sm:py-2.5"
                  autoFocus
                >
                  동의하고 선택하기
                </button>
              </div>
            </div>
          </div>
        ) : null}

    </>
  );

  if (!isEditor && customerWizard.currentStep) {
    const shared: CustomerWizardShared = {
      token,
      form,
      setForm,
      customAnswers,
      setCustomAnswers,
      order,
      lockKey: customerWizard.lockKey,
      addressConfirmedViaSearch,
      setAddressConfirmedViaSearch,
      addressFieldLocked,
      oneRoomLabel,
      propertyTypeOptions,
      buildingTypeOptions,
      timeSlotOptions,
      timeSlotLabels,
      requestAreaBasisSelection,
      // 단계형 화면은 년·월·일을 따로 고르므로, 먼 날짜 확인은 「다음」을 누를 때 한 번만 한다
      handleCustomerPreferredDateChange: applyCustomerPreferredDate,
      handleCustomerPreferredTimeChange,
      submitting,
      guideTermsAt: guideTermsConsent?.at ?? null,
      guideTermsSigned: Boolean(guideTermsConsent?.signaturePng && guideTermsConsent.typedName),
      guideTermsTypedName: guideTermsConsent?.typedName ?? null,
      guideTermsSignaturePng: guideTermsConsent?.signaturePng ?? null,
      setGuideAgreeModalOpen,
      agreeLinkLabel,
      professionalOptions,
      profSelections,
      setProfSelections,
      toggleProfOption,
      setProfQuantity,
      setProfUnitAmount,
      profCatOpen,
      setProfCatOpen,
      removeProfInSubtree,
      visibleCustomFields: visibleOrderFormCustomFields,
      goTo: customerWizard.goTo,
      goNext: customerWizard.goNext,
    };
    return (
      <OrderFormCustomerWizard
        headingTitle={orderFormHeadingTitle}
        brandName={publicBranding?.displayName}
        publicBranding={publicBranding}
        publicCompanyTrust={publicCompanyTrust}
        leaveHint={leavePageHint}
        onLeave={handleLeavePage}
        progressRatio={customerWizard.progressRatio}
        progressLabel={customerWizard.progressLabel}
        currentStep={customerWizard.currentStep}
        stepIndex={customerWizard.stepIndex}
        goNext={customerWizard.goNext}
        goPrev={customerWizard.goPrev}
        canGoBack={customerWizard.stepIndex > 0}
        timeSlotAckOpen={timeSlotAckOpen}
        timeSlotConsentAt={timeSlotConsent?.at ?? null}
        shared={shared}
        onSubmit={handleSubmit}
        submitting={submitting}
        dialogs={pageDialogs}
        previewWalk={previewWalk}
        viewOnly={staffView}
        extraWorkPhrase={extraWorkConsent?.typedPhrase}
        onExtraWorkAgree={(payload) => setExtraWorkConsent(payload)}
      />
    );
  }


  const noPhoneConfirmModal = noPhoneConfirmOpen
    ? createPortal(
        <div
          className="fixed inset-0 z-[900] flex items-center justify-center bg-black/45 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="no-phone-confirm-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setNoPhoneConfirmOpen(false);
          }}
        >
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl">
            <h2 id="no-phone-confirm-title" className="text-base font-semibold text-gray-900">
              고객 전화번호가 없어요
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-gray-600">
              그래도 발급할까요? 숨고 메시지 등으로 링크를 직접 보내야 하고, 문자·알림톡은 가지 않아요.
              고객이 발주서를 쓸 때 전화번호를 적게 돼요.
            </p>
            <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => {
                  setNoPhoneConfirmOpen(false);
                  window.setTimeout(() => {
                    const el = document.querySelector<HTMLInputElement>('#order-field-customerPhone input');
                    el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
                    el?.focus();
                  }, 0);
                }}
                className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-800 hover:bg-gray-50"
              >
                전화번호 적기
              </button>
              <button
                type="button"
                onClick={() => {
                  setNoPhoneConfirmOpen(false);
                  void handleCreateAndPrefill({ skipPhoneCheck: true });
                }}
                className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
              >
                번호 없이 발급
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )
    : null;

  return (
    <div
      ref={isInline ? undefined : scrollRef}
      className={
        isInline
          ? ''
          : 'login-surface h-dvh min-h-0 overflow-y-auto overscroll-y-contain bg-gray-50 pb-20'
      }
    >
      {noPhoneConfirmModal}
      <div
        className={
          isInline
            ? wideIssue
              ? 'relative w-full lg:grid lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start lg:gap-4'
              : 'relative w-full'
            : 'login-scroll-content max-w-lg mx-auto px-4 py-6 relative'
        }
      >
       <div className={wideIssue ? 'min-w-0' : 'contents'}>
        {!isInline && (
          <div className="absolute top-4 right-4 z-10">
            <CloseButton />
          </div>
        )}
        <div className={wideIssue ? 'lg:rounded-xl lg:border lg:border-gray-200 lg:bg-white lg:px-4 lg:pb-4 lg:pt-3.5' : undefined}>
        {leavePageHint ? (
          <div
            className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-fluid-xs leading-snug text-amber-900"
            role="status"
          >
            {leavePageHint}
          </div>
        ) : null}
        <h1 className={`text-lg font-semibold text-gray-900 mb-1 whitespace-pre-line pr-16${wideIssue ? ' lg:hidden' : ''}`}>
          {orderFormHeadingTitle}
        </h1>
        {publicBranding?.publicSubtitle ? (
          <p className="mb-1 text-xs text-gray-500 whitespace-pre-line">{publicBranding.publicSubtitle}</p>
        ) : null}
        {order?.template?.description && !order.template.isDefault ? (
          <p className="mb-1 text-xs text-gray-500 whitespace-pre-line">{order.template.description}</p>
        ) : null}
        {isEditor && !isCreate ? (
          <div className="mb-4 space-y-2">
            <OrderFormIssueFillWhoLegend />
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-fluid-2xs leading-snug text-slate-800">
              <span className="font-semibold">마케터 작성</span> — 채운 항목은 고객 화면에서 잠기고, 비워 둔 항목은 고객이 적습니다.
            </div>
          </div>
        ) : null}
        {isCreate ? (
          <p className="mb-2.5 mt-1 flex flex-wrap items-center gap-2 text-base font-bold text-violet-950">
            <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-violet-600 text-xs font-bold leading-none text-white">1</span>
            꼭 적어야 하는 것
            <span className="text-fluid-2xs font-medium text-violet-700">마케터가 채워야 발급돼요</span>
          </p>
        ) : null}
        {isCreate && (
          <div className="mb-4 rounded-xl border border-violet-200 bg-violet-50/60 p-3">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div className="sm:col-span-2 sm:grid sm:grid-cols-[7.5rem_minmax(0,1fr)_auto] sm:items-center sm:gap-2">
                <label className="mb-1 block text-xs font-bold text-gray-900 sm:mb-0">
                  {issueExtraWorkLines(issueExtraRows).length > 0
                    ? `${cleaningKindOption(issueExtraKind)?.label ?? '기본 청소'} 금액 (원) *`
                    : '총 금액 (원) *'}
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  className={`${inputCls} bg-white text-right font-semibold tabular-nums`}
                  placeholder="240000"
                  value={issueAmounts.totalAmount}
                  onChange={(e) => {
                    const totalAmount = sanitizeIssueTotalWonInput(e.target.value);
                    setIssueAmounts((a) => {
                      if (!noDeposit) return { ...a, totalAmount };
                      const total = parseIssueAmountWon(totalAmount);
                      return {
                        ...a,
                        totalAmount,
                        balanceAmount: total > 0 ? String(total) : '',
                      };
                    });
                  }}
                />
                <p className="mt-1 text-fluid-2xs text-gray-500 sm:hidden">
                  예: 24만원 → <span className="font-medium">24</span> 입력 후 「단위만원」 →{' '}
                  <span className="font-medium tabular-nums">240000</span>
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5 sm:mt-0">
                  {[
                    { label: '+천원', v: 1000 },
                    { label: '+만원', v: 10000 },
                    { label: '+십만원', v: 100000 },
                  ].map((b) => (
                    <button
                      key={b.v}
                      type="button"
                      onClick={() =>
                        setIssueAmounts((a) => ({
                          ...a,
                          totalAmount: addIssueTotalWon(a.totalAmount, b.v),
                        }))
                      }
                      className="rounded-full border border-gray-300 bg-white px-2.5 py-1 text-xs text-gray-800 hover:bg-gray-50"
                    >
                      {b.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() =>
                      setIssueAmounts((a) => ({
                        ...a,
                        totalAmount: applyManwonUnitZeros(a.totalAmount),
                      }))
                    }
                    className="rounded-full border border-sky-600 bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-900 hover:bg-sky-100"
                  >
                    단위만원
                  </button>
                </div>
              </div>
              <div className="flex flex-col sm:col-span-2">
                <OrderFormIssueExtraWorksBox
                  rows={issueExtraRows}
                  onRowsChange={setIssueExtraRows}
                  cleaningKind={issueExtraKind}
                  onCleaningKindChange={setIssueExtraKind}
                  baseAmountWon={parseIssueAmountWon(issueAmounts.totalAmount)}
                  depositWon={noDeposit ? 0 : resolveIssueDepositWon(issueAmounts.depositAmount)}
                  inputCls={inputCls}
                  suggestions={extraWorkNames}
                  tableClassName={wideIssue ? 'lg:hidden' : undefined}
                />
              </div>
              <div>
                <div className="mb-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                  <label className="inline-flex flex-wrap items-center gap-1.5 text-xs font-medium text-gray-700">
                    예약금 (원)
                    </label>
                  <label className="inline-flex items-center gap-1.5 text-fluid-2xs text-gray-600">
                    <input
                      type="checkbox"
                      className="rounded border-gray-300"
                      checked={noDeposit}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setNoDeposit(checked);
                        setIssueAmounts((a) => {
                          const total = parseIssueAmountWon(a.totalAmount);
                          if (checked) {
                            return {
                              ...a,
                              depositAmount: '0',
                              balanceAmount: total > 0 ? String(total) : '',
                            };
                          }
                          return {
                            ...a,
                            depositAmount: a.depositAmount === '0' ? '' : a.depositAmount,
                          };
                        });
                      }}
                    />
                    예약금 없음 (잔금 = 총액)
                  </label>
                </div>
                <input
                  type="text"
                  inputMode="numeric"
                  className={`${inputCls} bg-white text-right font-semibold tabular-nums`}
                  placeholder="20000"
                  value={issueAmounts.depositAmount}
                  disabled={noDeposit}
                  onChange={(e) => {
                    const next = e.target.value;
                    const parsed = parseIssueAmountWon(next.replace(/,/g, '').trim() || '0');
                    setNoDeposit(parsed === 0 && next.replace(/,/g, '').trim() !== '');
                    setIssueAmounts((a) => ({ ...a, depositAmount: next }));
                  }}
                />
              </div>
              <div>
                <label className="mb-1 flex flex-wrap items-center gap-1.5 text-xs font-medium text-gray-700">
                  잔금 (원)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  className={inputCls}
                  placeholder={
                    issueExtraWorkLines(issueExtraRows).length > 0 ? '총금액에서 자동 계산' : noDeposit ? '총액과 동일' : '비어 있으면 자동 계산'
                  }
                  value={
                    issueExtraWorkLines(issueExtraRows).length > 0
                      ? issueSummary
                        ? `${Math.max(0, issueSummary.total - issueSummary.deposit).toLocaleString('ko-KR')} · 자동`
                        : ''
                      : issueAmounts.balanceAmount
                  }
                  disabled={noDeposit || issueExtraWorkLines(issueExtraRows).length > 0}
                  onChange={(e) => setIssueAmounts((a) => ({ ...a, balanceAmount: e.target.value }))}
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-gray-700">추가 사항</label>
                <input
                  type="text"
                  className={inputCls}
                  placeholder={issueExtraWorkLines(issueExtraRows).length > 0 ? '금액 없이 남길 말만 적어요' : '견적 포함 추가, 현장 선택 추가 등'}
                  value={issueAmounts.optionNote}
                  onChange={(e) => setIssueAmounts((a) => ({ ...a, optionNote: e.target.value }))}
                />
              </div>
            </div>
          </div>
        )}
        {order && !isCreate && (
          <div className="mb-6 p-4 bg-white border border-gray-200 rounded text-sm">
            <p className="font-medium text-gray-900">
              {orderEstimateCardTitle} {(order.totalAmount ?? 0).toLocaleString()}원{' '}
              <span className="whitespace-pre-line align-top">
                {orderFormConfigLine(order.formConfig?.priceLabel, ORDER_FORM_CONFIG_DEFAULTS.priceLabel)}
              </span>
            </p>
            {order.extraWorks?.length ? (
              <p className="mt-1 break-keep text-gray-700 tabular-nums">
                {extraWorksBreakdownText(
                  cleaningKindOption(order.prefillAnswers?.cleaningKind)?.label ?? '기본 청소',
                  order.baseAmount,
                  order.extraWorks,
                )}
              </p>
            ) : null}
            {profSelectionSummary.sum > 0 ? (
              <p className="text-gray-700 mt-1 tabular-nums">
                추가 시공 합계 {profSelectionSummary.sum.toLocaleString()}원
              </p>
            ) : null}
            {profSelectionSummary.sum > 0 ? (
              <p className="text-gray-900 font-semibold mt-1 tabular-nums">
                총 예상 금액{' '}
                {((order.totalAmount ?? 0) + profSelectionSummary.sum).toLocaleString()}원
                <span className="ml-1 text-xs font-normal text-gray-600">(서비스 + 추가 시공)</span>
              </p>
            ) : null}
            <p className="text-gray-600 mt-1">
              잔금 {(order.balanceAmount ?? 0).toLocaleString()}원
              {(order.depositAmount ?? 0) > 0 ? (
                <>
                  , 예약금 {(order.depositAmount ?? 0).toLocaleString()}원
                </>
              ) : (
                <span className="text-gray-500"> · 예약금 없음</span>
              )}
            </p>
            {order.formConfig?.reviewEventText?.trim() ? (
              <p className="text-gray-600 text-xs mt-1 whitespace-pre-line">
                {order.formConfig.reviewEventText.trim()}
              </p>
            ) : null}
            {order.optionNote?.trim() && profSelectionSummary.sum <= 0 ? (
              <p className="text-gray-600 mt-2">추가: {order.optionNote}</p>
            ) : null}
            {profSelectionSummary.rows.length > 0 ? (
              <div className="mt-3 pt-3 border-t border-gray-100">
                <p className="text-xs font-medium text-gray-800 mb-1.5">
                  {profSelectionSummary.sum > 0 ? '추가 시공 옵션 (금액 포함)' : '전문 시공 선택 내역'}
                </p>
                <ProfOptionSelectionSummary
                  rows={profSelectionSummary.rows}
                  sum={profSelectionSummary.sum}
                  className="text-xs text-gray-600"
                  hideSumLine={profSelectionSummary.sum > 0}
                />
              </div>
            ) : order.optionNote?.trim() ? (
              <p className="text-gray-600 mt-2 text-xs whitespace-pre-line">
                추가 옵션 안내: {order.optionNote}
              </p>
            ) : null}
          </div>
        )}

        <form
          ref={submitFormElRef}
          noValidate
          onSubmit={handleSubmit}
          onFocusCapture={isInline ? undefined : onFieldFocus}
          className={
            isCreate
              ? wideIssue
                ? 'flex flex-col gap-4 pb-20 lg:grid lg:grid-cols-4 lg:items-start lg:gap-x-3 lg:gap-y-4 lg:pb-0 lg:[&>*]:col-span-4'
                : 'flex flex-col gap-4 pb-20'
              : isEditor
                ? 'space-y-4 pb-20'
                : 'space-y-4'
          }
        >
          {isCreate ? (
            <div
              style={{ order: 5000 }}
              className={`-mb-1 mt-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 border-t border-gray-200 pt-4${
                wideIssue ? ' lg:-mx-4 lg:mt-1 lg:border-t-[12px] lg:border-slate-100 lg:px-4 lg:pt-3.5' : ''
              }`}
            >
              <p className="flex flex-wrap items-center gap-2 text-base font-bold text-slate-900">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-slate-500 text-xs font-bold leading-none text-white">2</span>
                고객이 적어도 되는 것
                <span className="text-fluid-2xs font-medium text-gray-500">비워 두면 고객이 발주서에서 적습니다</span>
              </p>
              <button
                type="button"
                aria-expanded={!issueOptCollapsed}
                onClick={() => setIssueOptCollapsed((v) => !v)}
                className="min-h-8 rounded-full border border-gray-300 bg-white px-3 text-xs font-medium text-gray-700 hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gray-300"
              >
                {issueOptCollapsed ? '펼치기' : '접기'}
              </button>
            </div>
          ) : null}
          {!isEditor && order?.extraWorks?.length ? (
            <div id="order-field-cleaningKind" className="space-y-2">
              <p className="text-base font-bold text-gray-900">예약하신 청소를 확인해 주세요</p>
              <OrderFormPackageSummary
                brandName={publicBranding?.displayName}
                baseLabel={cleaningKindOption(form.cleaningKind)?.label ?? '기본 청소'}
                baseHint={cleaningKindOption(form.cleaningKind)?.hint}
                baseAmountWon={order.baseAmount ?? null}
                extraWorks={order.extraWorks}
                totalAmountWon={order.totalAmount ?? 0}
                depositAmountWon={order.depositAmount ?? 0}
                balanceAmountWon={order.balanceAmount ?? 0}
              />
            </div>
          ) : shouldShowCustomerCleaningKindPicker(order?.template, isEditor) ? (
          <div id="order-field-cleaningKind" style={issueOrder(1, [])}>
            <label className={`${reqLabelCls} flex flex-wrap items-center gap-1.5`}>
              청소 종류 *
            </label>
            <p className="mb-2 text-xs leading-relaxed text-gray-600">
              한 가지만 고르면 안내 그림이 나옵니다.
            </p>
            <OrderFormCleaningKindPicker
              value={form.cleaningKind}
              disabled={lockKey('cleaningKind')}
              onChange={(cleaningKind) => {
                setForm((f) => ({ ...f, cleaningKind }));
                setClassicKindConfirmed(false);
              }}
              showConfirm={!lockKey('cleaningKind')}
              confirmDisabled={!isOrderFormCleaningKind(form.cleaningKind)}
              onConfirm={() => {
                setClassicKindConfirmed(true);
                window.setTimeout(() => scrollToOrderFormField('order-field-customerName'), 50);
              }}
            />
            {isOrderFormCleaningKind(form.cleaningKind) && !classicKindConfirmed ? (
              <p className="mt-2 text-xs text-gray-500">그림을 확인한 뒤 「확인」을 눌러 주세요.</p>
            ) : null}
          </div>
          ) : null}
          {stdFieldOn('customerName') && (
          <div id="order-field-customerName" style={issueOrder(2, ['customerName'], true)}>
            <label className={`${reqLabelCls} flex flex-wrap items-center gap-1.5`}>
              {fieldNo(1)}성함 *{whoBadge('customerName')}
            </label>
            <input
              type="text"
              className={clsWithLock('customerName', inputCls)}
              value={form.customerName}
              onChange={(e) => setForm((f) => ({ ...f, customerName: e.target.value }))}
              placeholder="이름"
              disabled={lockKey('customerName')}
            />
          </div>
          )}

          {stdFieldOn('address') && (
          <div id="order-field-address" style={issueOrder(3, ['address'])}>
            <label className={`${labelCls} flex flex-wrap items-center gap-1.5`}>
              {fieldNo(2)}주소(청소해야할 위치) *{whoBadge('address')}
            </label>
            {isCreate ? (
              <p className="text-xs text-gray-500 mb-2 leading-relaxed">
                발급 시 비워 두면 고객이 발주서에서 직접 입력합니다. 도로명만 넣으면 그 칸은 잠기고, 상세주소(동·호수)를
                비워 두면 고객이 이어서 적습니다.
              </p>
            ) : (
              <p className="text-xs text-gray-600 mb-2 leading-relaxed">
                「주소 검색」으로 도로명·지번을 선택한 뒤, 아래에 상세주소를 입력해 주세요. 상세주소를 비워 두면 고객이
                발주서에서 적습니다.
              </p>
            )}
            <AddressSearch
              value={form.address}
              onChange={(addr) => {
                setAddressConfirmedViaSearch(true);
                setForm((f) => ({ ...f, address: addr }));
              }}
              placeholder="주소 검색"
              className="mb-2"
              mobilePreferred
              disabled={addressFieldLocked}
            />
            {!isEditor &&
            !addressFieldLocked &&
            form.address.trim() &&
            !addressConfirmedViaSearch &&
            !isRealCustomerAddress(form.address) ? (
              <p className="mb-2 text-xs text-amber-800">
                주소가 입력되어 있어도 「주소 검색」 버튼으로 다시 선택해야 합니다.
              </p>
            ) : null}
            <label className="block text-xs font-medium text-gray-700 mb-1">상세주소 *</label>
            <input
              id="order-field-addressDetail"
              type="text"
              className={
                addressDetailFieldDisabled
                  ? `${inputCls} ${lockedInputCls}`
                  : clsWithLock('addressDetail', inputCls)
              }
              value={form.addressDetail}
              onChange={(e) => setForm((f) => ({ ...f, addressDetail: e.target.value }))}
              placeholder={
                addressDetailFieldDisabled && !lockKey('addressDetail')
                  ? '먼저 「주소 검색」으로 주소를 선택해 주세요'
                  : '동·호수, 층, 상호 등'
              }
              autoComplete="address-line2"
              disabled={addressDetailFieldDisabled}
              readOnly={addressDetailFieldDisabled}
            />
            {!isEditor &&
            !addressConfirmedViaSearch &&
            !isRealCustomerAddress(form.address) &&
            !lockKey('addressDetail') ? (
              <p className="mt-1 text-xs text-gray-500">주소 검색을 완료하면 상세주소를 입력할 수 있습니다.</p>
            ) : null}
          </div>
          )}

          {showContactSection && (
          <>
          <div style={issueOrder(4, ['customerPhone'])}>
            <label className={`${labelCls} flex flex-wrap items-center gap-1.5`}>
              {fieldNo(3)}전화번호 *{whoBadge('customerPhone')}
            </label>
            {isEditor ? (
              <p className="mb-3 text-fluid-2xs leading-snug text-slate-700">{ISSUE_ALIMTALK_PHONE_HINT}</p>
            ) : (
              <p className="text-xs text-gray-600 mb-3 leading-relaxed">
                전일 연락 두절시 서비스가 취소되오니 반드시 정확하게 기재 부탁드립니다.
              </p>
            )}
            {stdFieldOn('customerPhone') ? (
            <div id="order-field-customerPhone">
            <label className="mb-1 flex flex-wrap items-center gap-1.5 text-xs text-gray-600">
              대표 연락처 *{whoBadge('customerPhone')}
            </label>
            <input
              type="tel"
              className={`${clsWithLock('customerPhone', inputCls)} mb-3`}
              value={form.customerPhone}
              onChange={(e) => setForm((f) => ({ ...f, customerPhone: e.target.value }))}
              placeholder="010-0000-0000"
              disabled={lockKey('customerPhone')}
            />
            </div>
            ) : null}
          </div>
          <div style={issueOrder(4, ['customerPhone2', 'customerEmail'])}>
            {isCreate ? (
              <label className={`${labelCls} flex flex-wrap items-center gap-1.5`}>보조 연락처 · 이메일</label>
            ) : null}
            <div id="order-field-customerPhone2">
            <label className="mb-1 flex flex-wrap items-center gap-1.5 text-xs text-gray-600">
              보조 연락처 (필수) *{whoBadge('customerPhone2')}
            </label>
            <input
              type="tel"
              className={clsWithLock('customerPhone2', inputCls)}
              value={form.customerPhoneSecondary}
              onChange={(e) => setForm((f) => ({ ...f, customerPhoneSecondary: e.target.value }))}
              placeholder="예: 배우자, 가족 연락처"
              disabled={lockKey('customerPhone2')}
            />
            </div>
            {stdFieldOn('customerEmail') ? (
            <div id="order-field-customerEmail">
            <label className="mb-1 mt-3 flex flex-wrap items-center gap-1.5 text-xs text-gray-600">
              이메일 (필수) *{whoBadge('customerEmail')}
            </label>
            <p className="text-xs text-gray-600 mb-2 leading-relaxed">
              접수 확인 메일을 보내드립니다. 아이디만 적고 메일은 목록에서 고르세요.
            </p>
            <OrderFormEmailSplitField
              value={form.customerEmail}
              onChange={(customerEmail) => setForm((f) => ({ ...f, customerEmail }))}
              disabled={lockKey('customerEmail')}
              inputClassName={clsWithLock('customerEmail', inputCls)}
            />
            </div>
            ) : null}
          </div>
          </>
          )}

          {showPropertyAreaSection && (
          <div style={issueOrder(5, ['propertyType', 'areaPyeong'])}>
            {stdFieldOn('propertyType') ? (
            <div id="order-field-propertyType">
            <label className={`${labelCls} flex flex-wrap items-center gap-1.5`}>
              {fieldNo(4)}건축물 유형 및 면적 *{whoBadge('propertyType')}
              {canEditChoices ? <ChoiceSettingsGearButton label="건축물 유형" onClick={() => setChoiceModal('property')} /> : null}
            </label>
            <p className="text-xs font-medium text-gray-700 mb-2">건축물 유형 (하나 선택) *</p>
            <div className={radioGroupCls} role="radiogroup" aria-label="건축물 유형">
              {(() => {
                const oneRoomRadio = (
                  <label key="isOneRoom" className={radioLabelCls}>
                    <input
                      type="radio"
                      name="isOneRoom"
                      checked={form.isOneRoom}
                      onChange={() => {
                        setForm((f) => ({
                          ...f,
                          isOneRoom: true,
                          propertyType: '',
                          oneRoomLoft: f.isOneRoom ? f.oneRoomLoft : null,
                          oneRoomSlidingPartition: f.isOneRoom ? f.oneRoomSlidingPartition : null,
                          specialNotes: applyOneRoomToSpecialNotes(f.specialNotes, true, oneRoomNotesOpts),
                        }));
                        setNoSpecialNotes(false);
                      }}
                      onClick={(e) => {
                        if (form.isOneRoom) {
                          e.preventDefault();
                          setForm((f) => ({
                            ...f,
                            isOneRoom: false,
                            oneRoomLoft: null,
                            oneRoomSlidingPartition: null,
                            specialNotes: applyOneRoomToSpecialNotes(f.specialNotes, false, oneRoomNotesOpts),
                          }));
                        }
                      }}
                      disabled={lockKey('isOneRoom')}
                      className="w-4 h-4 border-gray-300 text-gray-800 disabled:cursor-not-allowed"
                    />
                    {oneRoomLabel}
                  </label>
                );
                const nodes: React.ReactNode[] = [];
                let oneRoomInserted = false;
                for (const o of propertyTypeOptions) {
                  nodes.push(
                    <label key={o.value} className={radioLabelCls}>
                      <input
                        type="radio"
                        name="propertyType"
                        value={o.value}
                        checked={form.propertyType === o.value}
                        onChange={() =>
                          setForm((f) => ({
                            ...f,
                            propertyType: o.value,
                            isOneRoom: false,
                            oneRoomLoft: null,
                            oneRoomSlidingPartition: null,
                          }))
                        }
                        disabled={lockKey('propertyType')}
                        className="w-4 h-4 border-gray-300 text-gray-800 disabled:cursor-not-allowed"
                      />
                      {o.label}
                    </label>,
                  );
                  if (o.value === '상가') {
                    nodes.push(oneRoomRadio);
                    oneRoomInserted = true;
                  }
                }
                if (!oneRoomInserted) {
                  const etcIdx = propertyTypeOptions.findIndex((o) => o.value === '기타');
                  if (etcIdx >= 0) nodes.splice(etcIdx, 0, oneRoomRadio);
                  else nodes.push(oneRoomRadio);
                }
                return nodes;
              })()}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
              {form.isOneRoom ? (
                <>
                  <label className="inline-flex items-center gap-1 text-fluid-2xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={form.oneRoomLoft === true}
                      onChange={(e) =>
                        setForm((f) => ({ ...f, oneRoomLoft: e.target.checked ? true : null }))
                      }
                      disabled={lockKey('isOneRoom')}
                      className="border-slate-300"
                    />
                    복층
                  </label>
                  <label className="inline-flex items-center gap-1 text-fluid-2xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={form.oneRoomSlidingPartition === true}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          oneRoomSlidingPartition: e.target.checked ? true : null,
                        }))
                      }
                      disabled={lockKey('isOneRoom')}
                      className="border-slate-300"
                    />
                    미닫이 분리형
                  </label>
                </>
              ) : null}
              <label className="inline-flex items-center gap-1 text-fluid-2xs text-slate-700">
                <input
                  type="checkbox"
                  checked={form.structureBalconyNonExpanded === true}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      structureBalconyNonExpanded: e.target.checked ? true : null,
                    }))
                  }
                  className="border-slate-300"
                />
                비확장 베란다
              </label>
              <label className="inline-flex items-center gap-1 text-fluid-2xs text-slate-700">
                <input
                  type="checkbox"
                  checked={form.structurePartitionWall === true}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      structurePartitionWall: e.target.checked ? true : null,
                    }))
                  }
                  className="border-slate-300"
                />
                증축(가벽)
              </label>
              <label className="inline-flex items-center gap-1 text-fluid-2xs text-slate-700">
                <input
                  type="checkbox"
                  checked={form.structureOutdoorTerrace === true}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      structureOutdoorTerrace: e.target.checked ? true : null,
                    }))
                  }
                  className="border-slate-300"
                />
                야외 테라스
              </label>
            </div>
            </div>
            ) : null}
            {stdFieldOn('areaPyeong') ? (
            <div id="order-field-area">
            <p className={`mt-4 mb-2 flex flex-wrap items-center gap-1.5 text-xs ${isCreate ? 'font-semibold text-gray-800' : 'font-medium text-gray-700'}`}>
              면적 기준 (하나 선택) *{whoBadge('areaPyeong')}
            </p>
            {areaLockedByAdmin ? (
              <div className="rounded-lg border border-gray-200 bg-gray-100 px-3 py-3 text-sm text-gray-700">
                {formatInquiryAreaKoLine({
                  areaBasis: order!.areaBasis,
                  areaPyeong: order!.areaPyeong,
                })}{' '}
                <span className="text-xs text-gray-500">(관리자 지정·수정 불가)</span>
              </div>
            ) : (
            <div className={`flex flex-col gap-3${wideIssue ? ' lg:grid lg:grid-cols-2' : ''}`} role="radiogroup" aria-label="면적 기준">
              <div
                className={`rounded-lg border px-3 py-3 ${
                  form.areaBasis === '공급' ? 'border-gray-800 bg-gray-50' : 'border-gray-200 bg-white'
                }`}
              >
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <input
                    id="orderform-area-basis-supply"
                    type="radio"
                    name="areaBasis"
                    value="공급"
                    checked={form.areaBasis === '공급'}
                    onChange={() => requestAreaBasisSelection('공급')}
                    className="w-4 h-4 shrink-0 border-gray-300 text-gray-800"
                  />
                  <label
                    htmlFor="orderform-area-basis-supply"
                    className="cursor-pointer select-none flex flex-wrap items-center gap-x-2 gap-y-0.5"
                  >
                    <span className="font-medium text-gray-900 shrink-0">공급면적</span>
                    <span className="text-xs text-gray-500 shrink-0">(분양평수)</span>
                  </label>
                  {form.areaBasis === '공급' ? (
                    <span className="inline-flex flex-wrap items-center gap-1.5 sm:ml-auto">
                      <input
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        className="w-[6.5rem] px-2 py-1.5 border border-gray-400 rounded text-sm tabular-nums text-center"
                        value={form.areaPyeong}
                        onChange={(e) => setForm((f) => ({ ...f, areaPyeong: e.target.value }))}
                        placeholder="평"
                        aria-label="분양평수 평"
                      />
                      <span className="text-sm text-gray-800 shrink-0">평</span>
                    </span>
                  ) : null}
                </div>
              </div>
              <div
                className={`rounded-lg border px-3 py-3 ${
                  form.areaBasis === '전용' ? 'border-gray-800 bg-gray-50' : 'border-gray-200 bg-white'
                }`}
              >
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <input
                    id="orderform-area-basis-exclusive"
                    type="radio"
                    name="areaBasis"
                    value="전용"
                    checked={form.areaBasis === '전용'}
                    onChange={() => requestAreaBasisSelection('전용')}
                    className="w-4 h-4 shrink-0 border-gray-300 text-gray-800"
                  />
                  <label
                    htmlFor="orderform-area-basis-exclusive"
                    className="cursor-pointer select-none flex flex-wrap items-center gap-x-2 gap-y-0.5"
                  >
                    <span className="font-medium text-gray-900 shrink-0">전용면적</span>
                    <span className="text-xs text-gray-500 shrink-0">(실제 내 집 공간)</span>
                  </label>
                  {form.areaBasis === '전용' ? (
                    <span className="inline-flex flex-wrap items-center gap-1.5 sm:ml-auto">
                      <input
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        className="w-[6.5rem] px-2 py-1.5 border border-gray-400 rounded text-sm tabular-nums text-center"
                        value={form.areaPyeong}
                        onChange={(e) => setForm((f) => ({ ...f, areaPyeong: e.target.value }))}
                        placeholder="평"
                        aria-label="전용면적 평"
                      />
                      <span className="text-sm text-gray-800 shrink-0">평</span>
                    </span>
                  ) : null}
                </div>
              </div>
            </div>
            )}
            {!areaLockedByAdmin ? (
            <p className="text-xs text-gray-600 mt-2 leading-relaxed">
              공급·전용 모두 <span className="font-medium text-gray-800">평</span> 단위로 적어 주세요. 등기·계약서가 ㎡만
              표기된 경우에는 평으로 환산한 뒤 입력해 주세요. 복층은 층별로 기재해 주세요.
            </p>
            ) : null}
            </div>
            ) : null}
          </div>
          )}

          {stdFieldOn('preferredDate') && (
          <div id="order-field-schedule" style={issueOrder(6, ['preferredDate'], true)}>
            <div className="mb-1 flex flex-wrap items-center gap-1.5">
            <OrderFormScheduleHighlightLabel plain={isCreate}>
              {fieldNo(5)}청소날짜(서비스받으실 날짜){isCreate ? ' *' : ''}
            </OrderFormScheduleHighlightLabel>
            {whoBadge('preferredDate')}
            </div>
            {isEditor && (
              <label className="mb-2 flex w-fit items-center gap-2 text-sm text-gray-700">
                <input
                  type="checkbox"
                  checked={dateByCustomer}
                  onChange={(e) => {
                    const on = e.target.checked;
                    setDateByCustomer(on);
                    if (on) setForm((f) => ({ ...f, preferredDate: '', preferredTime: '' }));
                  }}
                />
                고객 작성 (비워 두면 고객이 직접 선택)
              </label>
            )}
            {dateLockedByAdmin ? (
              <div className="px-3 py-2 bg-gray-100 rounded text-gray-700 text-xs tabular-nums">
                {formatDateCompactWithWeekday(order!.preferredDate)}{' '}
                <span className="text-gray-500">(관리자 지정·수정 불가)</span>
              </div>
            ) : isEditor && dateByCustomer ? (
              <div className="px-3 py-2 bg-gray-50 border border-dashed border-gray-300 rounded text-gray-500 text-xs">
                고객이 발주서에서 직접 선택합니다.
              </div>
            ) : (
              <YmdSelect
                className={inputCls}
                value={form.preferredDate}
                onChange={handleCustomerPreferredDateChange}
                minYmd={kstTodayYmd()}
                idPrefix="orderform-pref"
                allowEmpty
                emitOnCompleteOnly
              />
            )}
            {!isEditor || !dateByCustomer ? (
              <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium leading-relaxed text-amber-950">
                {ORDER_FORM_PREFERRED_DATE_PENALTY_NOTICE}
              </p>
            ) : null}
            {!isEditor && !dateLockedByAdmin && serviceDateConsent?.at ? (
              <OrderFormConsentStamp
                kind="serviceDate"
                agreedAt={serviceDateConsent.at}
                typedName={guideTermsConsent?.typedName}
                className="mt-2"
              />
            ) : null}
          </div>
          )}

          {stdFieldOn('preferredTime') && (
          <div style={issueOrder(7, ['preferredTime'], true)}>
            <div className="mb-1 flex flex-wrap items-center gap-1.5">
            <OrderFormScheduleHighlightLabel plain={isCreate}>
              {fieldNo(6)}시간대 선택{isCreate ? ' *' : ''}
            </OrderFormScheduleHighlightLabel>
            {whoBadge('preferredTime')}
            {canEditChoices ? <ChoiceSettingsGearButton label="시간대" onClick={() => setChoiceModal('time')} /> : null}
            </div>
            {timeLockedByAdmin ? (
              <div className="px-3 py-2 bg-gray-100 rounded text-gray-700 text-sm">
                {labelForTimeSlot(order!.preferredTime, timeSlotLabels)}{' '}
                <span className="text-gray-500">(관리자 지정·수정 불가)</span>
              </div>
            ) : isEditor && dateByCustomer ? (
              <div className="px-3 py-2 bg-gray-50 border border-dashed border-gray-300 rounded text-gray-500 text-sm">
                고객이 날짜와 함께 시간대를 선택합니다.
              </div>
            ) : (
              <select
                className={inputCls}
                value={form.preferredTime}
                onChange={(e) => handleCustomerPreferredTimeChange(e.target.value)}
              >
                <option value="">선택하기</option>
                {timeSlotOptions.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            )}
            <p className="text-xs text-gray-500 mt-1">* 청소 중 이사 들어오는 스케줄, 서비스 불가</p>
            {preferredTimeHelp ? (
              <p className="mt-1 text-xs leading-relaxed text-gray-500">{preferredTimeHelp}</p>
            ) : null}
            {!isEditor && !timeLockedByAdmin && timeSlotConsent?.at ? (
              <OrderFormConsentStamp
                kind="timeSlot"
                agreedAt={timeSlotConsent.at}
                typedName={guideTermsConsent?.typedName}
                className="mt-2"
              />
            ) : null}
          </div>
          )}

          {stdFieldOn('preferredTimeDetail') && (
          <div id="order-field-preferredTimeDetail" style={issueOrder(8, ['preferredTimeDetail'])}>
            <label
              className={`${
                !detailLockedByAdmin && isPreferredTimeDetailRequired(form.preferredTime)
                  ? reqLabelCls
                  : labelCls
              } flex flex-wrap items-center gap-1.5`}
            >
              {fieldNo(7)}구체적 시각
              {!detailLockedByAdmin && isPreferredTimeDetailRequired(form.preferredTime)
                ? ' *'
                : ' (선택)'}
              {whoBadge('preferredTimeDetail')}
            </label>
            {preferredTimeDetailHelp ? (
              <p className="mb-1 text-xs leading-relaxed text-gray-500">{preferredTimeDetailHelp}</p>
            ) : null}
            {detailLockedByAdmin ? (
              <div className="px-3 py-2 bg-gray-100 rounded text-gray-700 text-sm">
                {order!.preferredTimeDetail}{' '}
                <span className="text-gray-500">(관리자 지정·수정 불가)</span>
              </div>
            ) : !resolvedTimeSlotForDetail ? (
              <p className="text-xs text-gray-500 px-1 py-2">
                먼저 위에서 시간대(오전·오후·사이청소)를 선택하신 뒤, 희망 시각을 고를 수 있습니다.
              </p>
            ) : timeDetailSelectOptions.length === 0 ? (
              <p className="text-xs text-gray-500 px-1 py-2 leading-relaxed">
                {preferredTimeDetailRangeHint(form.preferredTime)}
              </p>
            ) : (
              <>
                <select
                  className={inputCls}
                  aria-label="구체적 시각 선택"
                  value={form.preferredTimeDetail}
                  onChange={(e) => setForm((f) => ({ ...f, preferredTimeDetail: e.target.value }))}
                >
                  <option value="">
                    {isPreferredTimeDetailRequired(form.preferredTime) ? '선택하기 *' : '선택 안 함'}
                  </option>
                  {timeDetailSelectOptions.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
                <p className="text-xs text-gray-500 mt-1 leading-relaxed">
                  {preferredTimeDetailRangeHint(form.preferredTime)}
                </p>
              </>
            )}
            {!detailLockedByAdmin ? (
              <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs leading-relaxed text-amber-900">
                {PREFERRED_TIME_DETAIL_VARIANCE_NOTICE}
              </p>
            ) : null}
          </div>
          )}

          {stdFieldOn('roomCount') && (
          <div id="order-field-roomCount" style={issueOrder(9, ['roomCount'])}>
            <p className={`${labelCls} mb-2 flex flex-wrap items-center gap-1.5`}>
              {fieldNo(8)}방·화장실·베란다·주방 *{whoBadge('roomCount')}
            </p>
            <p className="text-xs text-gray-500 mb-2 leading-relaxed">
              {ORDER_FORM_SPACE_COUNT_HINT} 0이거나 비워 둔 칸은 고객이 발주서에서 고칩니다. 1 이상만 넣으면 그 칸은
              잠깁니다.
            </p>
            <div className="grid grid-cols-4 gap-2">
            <div>
              <label className={labelCls}>방 *</label>
              <input
                type="number"
                min={0}
                className={clsWithLock('roomCount', inputCls)}
                value={form.roomCount}
                onChange={(e) => setForm((f) => ({ ...f, roomCount: e.target.value }))}
                placeholder="0"
                disabled={lockKey('roomCount')}
              />
            </div>
            <div>
              <label className={labelCls}>화장실 *</label>
              <input
                type="number"
                min={0}
                className={clsWithLock('bathroomCount', inputCls)}
                value={form.bathroomCount}
                onChange={(e) => setForm((f) => ({ ...f, bathroomCount: e.target.value }))}
                placeholder="0"
                disabled={lockKey('bathroomCount')}
              />
            </div>
            <div>
              <label className={labelCls}>베란다 *</label>
              <input
                type="number"
                min={0}
                className={clsWithLock('balconyCount', inputCls)}
                value={form.balconyCount}
                onChange={(e) => setForm((f) => ({ ...f, balconyCount: e.target.value }))}
                placeholder="0"
                disabled={lockKey('balconyCount')}
              />
            </div>
            <div>
              <label className={labelCls}>주방 *</label>
              <input
                type="number"
                min={0}
                className={clsWithLock('kitchenCount', inputCls)}
                value={form.kitchenCount}
                onChange={(e) => setForm((f) => ({ ...f, kitchenCount: e.target.value }))}
                placeholder="0"
                disabled={lockKey('kitchenCount')}
              />
            </div>
          </div>
            <p className="text-xs text-gray-500 mt-2">
              * 최초 견적요청 상이 시 요금 추가 또는 해당 구조 구역 청소 불가
            </p>
          </div>
          )}

          {stdFieldOn('buildingType') && (
          <div id="order-field-buildingType" style={issueOrder(10, ['buildingType'])}>
            <label className={`${labelCls} flex flex-wrap items-center gap-1.5`}>
              {fieldNo(9)}신축/구축/인테리어/거주 선택 *{whoBadge('buildingType')}
            </label>
            <select
              className={clsWithLock('buildingType', inputCls)}
              value={form.buildingType}
              disabled={lockKey('buildingType')}
              onChange={(e) => {
                const v = e.target.value;
                setForm((f) => ({
                  ...f,
                  buildingType: v,
                  ...(v === ORDER_BUILDING_TYPE_RESIDING ? { moveInDateUndecided: false } : {}),
                }));
              }}
            >
              <option value="">선택</option>
              {buildingTypeOptions.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
            <p className="text-xs text-gray-500 mt-1">* 5년 이하 신축 구분</p>
          </div>
          )}

          {stdFieldOn('moveInDate') && (
          <div id="order-field-moveInDate" style={issueOrder(11, ['moveInDate'])}>
            <label className={`${labelCls} flex flex-wrap items-center gap-1.5`}>
              {fieldNo(10)}이사 날짜
              <span className="text-red-600"> *</span>
              {whoBadge('moveInDate')}
            </label>
            <MoveInTimingFieldGroup
              moveInTiming={form.moveInTiming}
              moveInDate={form.moveInDate}
              moveInDateUndecided={form.moveInDateUndecided}
              onTimingChange={(timing) =>
                setForm((f) => ({
                  ...f,
                  moveInTiming: timing,
                  ...(timing === 'NOT_APPLICABLE'
                    ? { moveInDate: '', moveInDateUndecided: false }
                    : timing === 'SAME_DAY'
                      ? { moveInDateUndecided: false }
                      : {}),
                }))
              }
              onDateChange={(v) => setForm((f) => ({ ...f, moveInDate: v }))}
              onUndecidedChange={(c) =>
                setForm((f) => ({
                  ...f,
                  moveInDateUndecided: c,
                  ...(c ? { moveInDate: '' } : {}),
                }))
              }
              fieldsLocked={moveLocked}
              timingLocked={lockKey('moveInTiming')}
              minYmd={kstTodayYmd()}
              idPrefix="orderform"
              dateInputClassName={inputCls}
            />
            <p className="text-xs text-gray-500 mt-1">
              * 이사 구분을 선택한 뒤 날짜를 입력해 주세요. 이사예정은 「미정」 선택 가능. 이사일은 오늘(한국
              기준) 이후만 선택할 수 있습니다.
            </p>
          </div>
          )}

          {stdFieldOn('specialNotes') && (
          <div style={issueOrder(12, ['specialNotes'], true)}>
            <label className={`${reqLabelCls} flex flex-wrap items-center gap-1.5`}>
              {fieldNo(11)}특이사항{isCreate ? ' *' : ''}
              {whoBadge('specialNotes')}
            </label>
            {isEditor && (
              <label className="mb-2 flex w-fit items-center gap-2 text-sm text-gray-700">
                <input
                  type="checkbox"
                  checked={noSpecialNotes}
                  onChange={(e) => {
                    const on = e.target.checked;
                    setNoSpecialNotes(on);
                    if (on) setForm((f) => ({ ...f, specialNotes: '' }));
                  }}
                />
                특이사항 없음
              </label>
            )}
            <textarea
              className={`${clsWithLock('specialNotes', inputCls)} min-h-[96px]`}
              value={form.specialNotes}
              onChange={(e) => setForm((f) => ({ ...f, specialNotes: e.target.value }))}
              disabled={lockKey('specialNotes') || (isEditor && noSpecialNotes)}
              placeholder={
                '전화 상담 시 언급 내용, 꼭 재 작성\n타운하우스, 주택 등 층수로 나눠진 건물은 반드시 정확히 적어주세요.'
              }
            />
            <p className="text-xs text-gray-500 mt-1">* 미작성 시 전달 누락</p>
          </div>
          )}

          {visibleOrderFormCustomFields.length > 0 ? (
            <div className="rounded border border-gray-200 bg-white p-3 space-y-3" style={issueOrder(13, [])}>
              <p className={labelCls}>추가 정보</p>
              {visibleOrderFormCustomFields.map((cf) => {
                const opts = Array.isArray(cf.options) ? (cf.options as unknown[]).map((o) => String(o)) : [];
                const value = customAnswers[cf.fieldKey];
                const setVal = (v: unknown) => setCustomAnswers((prev) => ({ ...prev, [cf.fieldKey]: v }));
                const cfLocked = lockKey(cf.fieldKey);
                return (
                  <div key={cf.fieldKey} id={`order-field-custom-${cf.fieldKey}`}>
                    <label className="mb-1 flex flex-wrap items-center gap-1.5 text-sm font-medium text-gray-700">
                      {cf.label}
                      {cf.required ? <span className="text-red-500"> *</span> : null}
                      {isEditor ? (
                        <OrderFormIssueFillWhoBadge
                          flags={flagsFromTemplateFillMode(cf.fillMode, Boolean(cf.required))}
                        />
                      ) : null}
                    </label>
                    {cf.helpText ? <p className="text-xs text-gray-500 mb-1">{cf.helpText}</p> : null}
                    {cf.fieldKey === ORDER_FORM_AC_UNITS_FIELD_KEY ? (
                      <OrderFormAcUnitsField
                        value={value}
                        onChange={(rows) => setVal(rows)}
                        options={opts}
                        disabled={cfLocked}
                        inputCls={clsWithLock(cf.fieldKey, inputCls)}
                        lockedInputCls={lockedInputCls}
                      />
                    ) : cf.inputType === 'TEXTAREA' ? (
                      <textarea
                        className={`${cfLocked ? `${inputCls} ${lockedInputCls}` : inputCls} min-h-[80px]`}
                        placeholder={cf.placeholder && cf.placeholder.trim() ? cf.placeholder : undefined}
                        value={typeof value === 'string' ? value : ''}
                        onChange={(e) => setVal(e.target.value)}
                        disabled={cfLocked}
                      />
                    ) : orderFormChoiceUsesOptionList(cf.inputType, cf.optionStyle) ? (
                      <OrderFormChoiceOptions
                        name={`cf-${cf.fieldKey}`}
                        options={opts}
                        value={value}
                        multi={orderFormChoiceIsMulti(cf.inputType)}
                        layout={cf.optionLayout}
                        disabled={cfLocked}
                        onChange={setVal}
                      />
                    ) : cf.inputType === 'SELECT' ? (
                      <select className={clsWithLock(cf.fieldKey, inputCls)} value={typeof value === 'string' ? value : ''} onChange={(e) => setVal(e.target.value)} disabled={cfLocked}>
                        <option value="">선택</option>
                        {opts.map((o) => (
                          <option key={o} value={o}>
                            {o}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type={cf.inputType === 'DATE' ? 'date' : cf.inputType === 'NUMBER' || cf.inputType === 'MONEY' ? 'number' : cf.inputType === 'PHONE' ? 'tel' : 'text'}
                        inputMode={cf.inputType === 'NUMBER' || cf.inputType === 'MONEY' ? 'numeric' : cf.inputType === 'PHONE' ? 'tel' : undefined}
                        className={clsWithLock(cf.fieldKey, inputCls)}
                        value={typeof value === 'string' ? value : value == null ? '' : String(value)}
                        onChange={(e) => setVal(e.target.value)}
                        disabled={cfLocked}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          ) : null}

          {stdFieldOn('photos') && customerMayEditFillKey(order, 'photos') && !isEditor && (
          <div>
            <p className={`${labelCls} mb-2`}>
              12. 현장 사진 첨부 {fillKeyRequiredForCustomer(order, 'photos') ? '(필수)' : '(선택)'}
            </p>
            {token ? (
              <OrderFormPhotoSection token={token} disabled={submitting} />
            ) : null}
          </div>
          )}

          {stdFieldOn('professionalOptions') && (
          <div
            style={issueOrder(14, ['professionalOptions'])}
            className={isCreate && !issueProfOpen ? '[&>*:not(:first-child)]:hidden' : undefined}
          >
            <p className={`${labelCls} ${isCreate && !issueProfOpen ? 'mb-0' : 'mb-2'} flex flex-wrap items-center gap-1.5`}>
              {isCreate
                ? ORDER_FORM_PROFESSIONAL_OPTIONS_SECTION_LABEL.replace(/^\s*\d+\.\s*/, '')
                : ORDER_FORM_PROFESSIONAL_OPTIONS_SECTION_LABEL}
              {whoBadge('professionalOptions')}
              {isCreate ? (
                <button
                  type="button"
                  aria-expanded={issueProfOpen}
                  onClick={() => setIssueProfOpen((v) => !v)}
                  className="min-h-8 rounded-full border border-gray-300 bg-white px-3 text-xs font-medium text-gray-700 hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gray-300"
                >
                  {profSelectionSummary.rows.length > 0 ? `${profSelectionSummary.rows.length}개 고름 · ` : ''}
                  {issueProfOpen ? '접기' : '펼쳐서 고르기'}
                </button>
              ) : null}
            </p>
            {profLocked ? (
              <div className="rounded-lg border border-gray-200 bg-gray-100 px-3 py-3 text-sm text-gray-700">
                <ProfOptionSelectionSummary
                  rows={profSelectionSummary.rows}
                  sum={profSelectionSummary.sum}
                />
              </div>
            ) : (
            <div className="space-y-2.5 pl-0.5">
              {professionalOptions.length === 0 ? (
                <p className="text-sm text-gray-500">등록된 전문 시공 옵션이 없습니다.</p>
              ) : (
                profRoots.map((root) => {
                  const kids = listProfChildren(professionalOptions, root.id).filter((c) => c.isActive);
                  const showAsSection = root.isGroup || kids.length > 0;
                  if (showAsSection) {
                    if (!root.isActive || kids.length === 0) return null;
                    const subtree = collectSubtreeOptionIds(professionalOptions, root.id);
                    const catOpen = profCatOpen[root.id] ?? false;
                    return (
                      <div key={root.id} className="space-y-1.5">
                        <label className="flex items-start gap-2.5 text-sm text-gray-800 cursor-pointer leading-snug">
                          <input
                            type="checkbox"
                            checked={catOpen}
                            onChange={(e) => {
                              const on = e.target.checked;
                              setProfCatOpen((p) => ({ ...p, [root.id]: on }));
                              if (!on) {
                                removeProfInSubtree(subtree);
                              }
                            }}
                            className="mt-0.5 shrink-0 w-4 h-4 border-gray-300"
                            aria-expanded={catOpen}
                            aria-controls={`prof-sub-${root.id}`}
                          />
                          <span className="min-w-0">
                            {root.emoji ? <span className="mr-1" aria-hidden>{root.emoji}</span> : null}
                            <span
                              className="inline-block w-2 h-2 rounded-full mr-1.5 align-middle border border-gray-300"
                              style={{ backgroundColor: root.color }}
                              aria-hidden
                            />
                            <span className="font-medium">{root.label}</span>
                          </span>
                        </label>
                        {catOpen ? (
                          <div
                            id={`prof-sub-${root.id}`}
                            className="pl-2 sm:pl-3 space-y-2 border-l-2 border-gray-200"
                            role="group"
                            aria-label={`${root.label} 세부 옵션`}
                          >
                            {kids.map((o) => {
                              const gkids = listProfChildren(professionalOptions, o.id).filter(
                                (c) => c.isActive
                              );
                              if (gkids.length > 0) {
                                const midOpen = profCatOpen[o.id] ?? false;
                                const subTree = collectSubtreeOptionIds(professionalOptions, o.id);
                                return (
                                  <div key={o.id} className="space-y-1.5 pl-1">
                                    <label className="flex items-start gap-2.5 text-sm text-gray-800 cursor-pointer leading-snug">
                                      <input
                                        type="checkbox"
                                        checked={midOpen}
                                        onChange={(e) => {
                                          const on = e.target.checked;
                                          setProfCatOpen((p) => ({ ...p, [o.id]: on }));
                                          if (!on) {
                                            removeProfInSubtree(subTree);
                                          }
                                        }}
                                        className="mt-0.5 shrink-0 w-4 h-4 border-gray-300"
                                        aria-expanded={midOpen}
                                        aria-controls={`prof-sub-${o.id}`}
                                      />
                                      <span className="min-w-0">
                                        {o.emoji ? <span className="mr-1" aria-hidden>{o.emoji}</span> : null}
                                        <span
                                          className="inline-block w-2 h-2 rounded-full mr-1.5 align-middle border border-gray-300"
                                          style={{ backgroundColor: o.color }}
                                          aria-hidden
                                        />
                                        <span className="font-medium">{o.label}</span>
                                        <span className="block text-xs font-normal text-gray-500 mt-0.5">
                                          선택 시 세부 금액 항목이 표시됩니다.
                                        </span>
                                      </span>
                                    </label>
                                    {midOpen ? (
                                      <div
                                        id={`prof-sub-${o.id}`}
                                        className="pl-3 sm:pl-4 space-y-2 border-l border-gray-200"
                                        role="group"
                                        aria-label={`${o.label} 세부`}
                                      >
                                        {gkids.map((g) => renderProfLeaf(g))}
                                      </div>
                                    ) : null}
                                  </div>
                                );
                              }
                              if (!isSelectableProfOption(professionalOptions, o) || !o.isActive) {
                                return null;
                              }
                              return renderProfLeaf(o);
                            })}
                          </div>
                        ) : null}
                      </div>
                    );
                  }
                  if (!root.isActive || !isSelectableProfOption(professionalOptions, root)) {
                    return null;
                  }
                  return renderProfLeaf(root);
                })
              )}
              {!profLocked && profSelectionSummary.rows.length > 0 ? (
                <div className="mt-3 pt-3 border-t border-gray-200">
                  <ProfOptionSelectionSummary
                    rows={profSelectionSummary.rows}
                    sum={profSelectionSummary.sum}
                    className="text-sm text-gray-700"
                  />
                </div>
              ) : null}
            </div>
            )}
          </div>
          )}

          {!isEditor && (
          <div id="order-field-agree" className="py-4">
            <div className="mx-auto w-full max-w-lg rounded-xl border border-gray-200 bg-gradient-to-b from-gray-50/95 to-white px-4 py-5 shadow-[0_1px_3px_rgba(15,23,42,0.06)] ring-1 ring-black/[0.03]">
              {guideTermsConsent ? (
                <div className="space-y-3 text-center">
                  <OrderFormGuideSignProof
                    typedName={guideTermsConsent.typedName}
                    agreedAt={guideTermsConsent.at}
                    signaturePng={guideTermsConsent.signaturePng}
                  />
                  <button
                    type="button"
                    onClick={() => setGuideAgreeModalOpen(true)}
                    className="text-fluid-xs font-medium text-gray-600 underline underline-offset-2 hover:text-gray-900"
                  >
                    안내사항 다시 보기
                  </button>
                </div>
              ) : (
                <div className="space-y-2 text-center">
                  <button
                    type="button"
                    onClick={() => setGuideAgreeModalOpen(true)}
                    className="w-full rounded-lg border border-gray-800 bg-white px-4 py-3 text-fluid-sm font-semibold text-gray-900 shadow-sm transition hover:bg-gray-50"
                  >
                    {agreeLinkLabel} (자세히 보기)
                  </button>
                  <p id="agreeTerms-hint" className="text-fluid-xs text-gray-500">
                    안내사항을 끝까지 읽고 각 항목에 체크한 뒤 서명하면 제출할 수 있습니다.
                  </p>
                </div>
              )}
            </div>
          </div>
          )}

          {!isEditor && (
          <OrderFormGuideAgreeModal
            open={guideAgreeModalOpen}
            onClose={() => setGuideAgreeModalOpen(false)}
            mode={guideTermsConsent ? 'view' : 'agree'}
            brandSlug={resolvePublicBrandSlug() || undefined}
            templateId={order?.template?.id}
            consents={
              guideTermsConsent
                ? {
                    guideTerms: {
                      agreedAt: guideTermsConsent.at,
                      typedName: guideTermsConsent.typedName,
                    },
                  }
                : null
            }
            onAgree={(payload) => {
              setGuideTermsConsent(payload);
            }}
          />
          )}

          <div
            style={isCreate ? { order: 99999 } : undefined}
            className={
              isInline
                ? isCreate
                  ? `sticky bottom-0 z-10 mt-4 border-t border-gray-200 bg-white pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]${wideIssue ? ' lg:hidden' : ''}`
                  : 'mt-4'
                : 'fixed left-0 right-0 z-20 border-t border-gray-200 bg-white shadow-[0_-4px_16px_rgba(15,23,42,0.06)] bottom-[var(--login-keyboard-inset,0px)]'
            }
          >
            <div className={isInline ? '' : 'mx-auto max-w-lg px-4 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]'}>
            {isCreate && issueSummary ? (
              <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-fluid-xs tabular-nums text-gray-600">
                <span className="min-w-0 break-keep">{issueSummary.detail}</span>
                <span className="shrink-0 text-sm font-bold text-gray-900">총 {issueSummary.total.toLocaleString('ko-KR')}원</span>
              </div>
            ) : null}
            {isCreate ? (
              <button
                ref={issueButtonRef}
                type="button"
                onClick={() => void handleCreateAndPrefill()}
                disabled={prefillSaving}
                className="brand-primary w-full min-h-12 rounded-lg bg-gray-800 py-3 text-fluid-sm font-medium text-white hover:bg-gray-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50"
              >
                {prefillSaving ? '발급 중...' : '발급 및 링크 생성'}
              </button>
            ) : isEditor ? (
              <button
                type="button"
                onClick={handleSavePrefill}
                disabled={prefillSaving}
                className="w-full min-h-12 rounded-lg bg-gray-800 py-3 text-fluid-sm font-medium text-white hover:bg-gray-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50"
              >
                {prefillSaving ? '저장 중...' : '선저장 (입력한 항목을 고객에게 잠금)'}
              </button>
            ) : (
              <>
                <button
                  type="submit"
                  disabled={submitting || !guideTermsConsent}
                  className="w-full min-h-12 rounded-lg bg-gray-800 py-3 text-fluid-sm font-medium text-white hover:bg-gray-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50"
                >
                  {submitting ? '제출 중...' : '제출하기'}
                </button>
                {!guideTermsConsent ? (
                  <p className="mt-1.5 text-center text-fluid-2xs text-gray-500">
                    안내사항을 끝까지 확인하고 각 항목에 체크·서명한 뒤 제출할 수 있습니다.
                  </p>
                ) : null}
              </>
            )}
            </div>
          </div>
        </form>
        </div>
        {wideIssue && editor?.issueFooterSlot ? <div className="mt-3 hidden lg:block">{editor.issueFooterSlot}</div> : null}

        {isCreate && editor?.floatingIssueBar && issueSummary && !issueButtonVisible ? (
          <div
            className={`fixed inset-x-3 z-30 rounded-xl border border-gray-200 bg-white px-3.5 py-3 shadow-[0_8px_28px_rgba(15,23,42,0.18)] lg:inset-x-auto lg:right-6 lg:w-80${wideIssue ? ' lg:hidden' : ''}`}
            style={{ bottom: `calc(env(safe-area-inset-bottom, 0px) + ${floatingIssueBottomRem}rem)` }}
          >
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-fluid-xs font-medium text-gray-600">총금액</span>
              <span className="text-base font-extrabold tabular-nums text-gray-900">{issueSummary.total.toLocaleString('ko-KR')}원</span>
            </div>
            <p className="mt-0.5 break-keep text-fluid-2xs tabular-nums text-gray-600">{issueSummary.detail}</p>
            <button
              type="button"
              onClick={() => void handleCreateAndPrefill()}
              disabled={prefillSaving}
              className="brand-primary mt-2 w-full min-h-11 rounded-lg bg-gray-800 text-fluid-sm font-medium text-white hover:bg-gray-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gray-400 disabled:opacity-60"
            >
              {prefillSaving ? '발급 중...' : '발급 및 링크 생성'}
            </button>
          </div>
        ) : null}

        {pageDialogs}

        {!isEditor && !isCreate ? null : (
        <div className="text-xs text-gray-500 mt-8 text-center space-y-1">
          <p className="whitespace-pre-line">
            {orderFormConfigLine(
              order?.formConfig?.footerNotice1,
              ORDER_FORM_CONFIG_DEFAULTS.footerNotice1
            )}
          </p>
          <p className="whitespace-pre-line">
            {orderFormConfigLine(
              order?.formConfig?.footerNotice2,
              ORDER_FORM_CONFIG_DEFAULTS.footerNotice2
            )}
          </p>
        </div>
        )}
        {!isEditor ? (
          <div className="space-y-3 pb-2">
            <OrderFormCompanyTrustFooter
              trust={publicCompanyTrust}
              displayNameFallback={publicBranding?.displayName}
            />
            {!isCreate ? <OrderFormPlatformFooter /> : null}
          </div>
        ) : null}
       </div>
       {wideIssue ? (
         <aside className="hidden lg:block lg:self-stretch">
           <div className="sticky top-4 space-y-2.5">
             <div className="rounded-xl border border-gray-200 bg-white p-4">
               <p className="mb-2.5 text-sm font-bold text-gray-900">금액</p>
               {issueSummary ? (
                 <OrderFormAmountTable
                   tone="light"
                   baseLabel={issueSummary.kindLabel}
                   baseAmountWon={issueSummary.base}
                   extraWorks={issueSummary.extraLines}
                   totalAmountWon={issueSummary.total}
                   depositAmountWon={issueSummary.deposit}
                   balanceAmountWon={Math.max(0, issueSummary.total - issueSummary.deposit)}
                 />
               ) : (
                 <p className="text-fluid-xs leading-relaxed text-gray-500">금액을 적으면 여기에 총금액·예약금·잔금이 나옵니다.</p>
               )}
             </div>
             <button
               type="button"
               onClick={() => void handleCreateAndPrefill()}
               disabled={prefillSaving}
               className="brand-primary min-h-12 w-full rounded-xl bg-gray-900 text-fluid-sm font-bold text-white hover:bg-gray-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gray-400 focus-visible:ring-offset-2 disabled:opacity-60"
             >
               {prefillSaving ? '발급 중...' : '발급 및 링크 생성'}
             </button>
             <p className="text-fluid-2xs leading-relaxed text-gray-500">금액 표와 발급 단추는 화면을 내려도 오른쪽에 그대로 따라옵니다.</p>
           </div>
         </aside>
       ) : null}
      </div>
    </div>
  );
}

/** 관리자/마케터: 발주서 선입력(마케터 작성) 편집 화면 — 고객 폼과 동일 UI를 잠금 저장 용도로 재사용 */
export function OrderFormPrefillEditorPage() {
  const { orderFormId } = useParams<{ orderFormId: string }>();
  const navigate = useNavigate();
  const authToken = getToken();
  if (!orderFormId || !authToken) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
        <p className="text-gray-600">잘못된 접근입니다.</p>
      </div>
    );
  }
  return (
    <OrderFormPage
      editor={{
        orderFormId,
        authToken,
        onClose: () => navigate('/admin/inquiries/order-issue'),
      }}
    />
  );
}

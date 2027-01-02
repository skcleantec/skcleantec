import { ORDER_FORM_EXTRA_WORK_MAX_LINES, ORDER_FORM_EXTRA_WORK_NAME_MAX } from '@shared/orderFormExtraWorks';
import { getInquiry } from '../../../api/inquiries';
import { toast } from '../../../components/ui/Toast';
import { setChatConsultDone } from '../../../api/chatConsultDone';
import { CrmLeaderMemoPad } from '../../../components/crm/memo/CrmLeaderMemoPad';
import { saveInquiryTeamLeaderMemo } from '../../../api/inquiryListDisplay';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { canAccessAdminPath } from '@shared/marketerPermissionNav';
import { computeEstimateTotalFromPyeong } from '@shared/estimateTotal';
import type { TelecrmAreaResolveResult } from '@shared/telecrmAreaResolve';
import { resolveTelecrmArea, saveTelecrmAreaCase } from '../../../api/telecrmQuoteCrewLearning';
import { CrmPyeongResolveHint } from '../../../components/crm/intake/CrmPyeongResolveHint';
import { getToken } from '../../../stores/auth';
import { useMarketerPermissions } from '../../../hooks/useMarketerPermissions';
import { useCrmInquiryEdit } from '../../../hooks/useCrmInquiryEdit';
import { fetchTelecrmCustomerLookup, fetchTelecrmPricingCatalog } from '../../../api/telecrm';
import { ORDER_FOLLOWUP_STATUS_LABEL, type OrderFollowupStatus } from '../../../constants/orderFollowupStatus';
import { CrmShell } from '../../../components/crm/layout/CrmShell';
import { CrmContactHistoryDrawer } from '../../../components/crm/contact/CrmContactHistoryDrawer';
import { useCrmContactTimeline } from '../../../hooks/useCrmContactTimeline';
import {
  crmContactIdentityKey,
  type CrmContactIdentity,
} from '@shared/crmContactIdentity';
import { CrmIntakePanel, type CrmCustomerMode } from '../../../components/crm/intake/CrmIntakePanel';
import type { CrmIntakeSavedMeta } from '../../../components/crm/intake/CrmIntakeForm';
import { CrmScriptAiCenterPanel } from '../../../components/crm/scripts/CrmScriptAiCenterPanel';
import { CrmPricingPanel } from '../../../components/crm/pricing/CrmPricingPanel';
import { CrmSessionBar } from '../../../components/crm/session/CrmSessionBar';
import { CrmHeaderStats } from '../../../components/crm/session/CrmHeaderStats';
import { CrmAppConnectBadge } from '../../../components/crm/session/CrmAppConnectBadge';
import { CrmToolSideNav, CrmIconMessage } from '../../../components/crm/layout/CrmToolSideNav';
import {
  CrmIconWorkHistory,
  CrmWorkHistoryDrawer,
  CrmWorkLeaveNoticeBar,
} from '../../../components/crm/work/CrmWorkHistory';
import { emitCrmWorkAction, useCrmWorkTracker } from '../../../hooks/useCrmWorkTracker';
import { fetchTelecrmWorkEntry, resumeTelecrmWorkEntry } from '../../../api/telecrmWorkHistory';
import { CrmSmsDrawer } from '../../../components/crm/sms/CrmSmsDrawer';
import {
  CrmIconMemo,
  CrmSharedMemoDrawer,
  CrmSharedMemoNote,
  CrmSharedMemoStrip,
  useCrmSharedMemo,
} from '../../../components/crm/memo/CrmSharedMemo';
import { CrmSoomgoDrawer } from '../../../components/crm/soomgo/CrmSoomgoDrawer';
import { CrmSoomgoStaleCleanupModal } from '../../../components/crm/soomgo/CrmSoomgoStaleCleanupModal';
import { CrmIconHotFollowups } from '../../../components/ui/FollowupHotMarkUi';
import { useCrmHeaderFit } from '../../../components/crm/layout/useCrmHeaderFit';
import {
  CrmCustomerFetchPanel,
  CrmIconCustomerFetch,
  shortStaffName,
  useCrmCustomerFetch,
  useCrmCustomerFetchTouch,
} from '../../../components/crm/fetch/CrmCustomerFetchPanel';
import { CrmSoomgoAlertDrawer, CrmIconBell } from '../../../components/crm/soomgo/CrmSoomgoAlertDrawer';
import { CrmMisoAlertDrawer } from '../../../components/crm/miso/CrmMisoAlertDrawer';
import { formatSoomgoInboxCustomerName, isSoomgoCustomerWrittenAlert } from '../../../utils/crmSoomgoChatInbox';
import { sanitizeSoomgoMessagePreview } from '@shared/soomgoChatPreview';
import {
  appendChatHistory,
  clearChatHistory,
  loadChatHistory,
  type ChatHistoryEntry,
} from '../../../utils/crmChatMessageHistory';
import { CrmSoomgoTopBar } from '../../../components/crm/soomgo/CrmSoomgoTopBar';
import { CrmSoomgoUpdateStrip } from '../../../components/crm/soomgo/CrmSoomgoUpdateStrip';
import { CrmMisoDrawer } from '../../../components/crm/miso/CrmMisoDrawer';
import { CrmIconPhone, CrmIconMiso, CrmIconSoomgo, CrmIconReset, CrmIconSearch } from '../../../components/crm/crmUi';
import { PageTitleWithFavorite } from '../../../components/layout/NavFavoritePageTitle';
import type { SoomgoExtractedChat, SoomgoBridgeManifest, SoomgoChatAlert, SoomgoChatListSnapshotRow } from '@shared/soomgoBridge';
import { useCrmSoomgoBridge } from '../../../hooks/useCrmSoomgoBridge';
import { useCrmSoomgoRoomLeave } from '../../../hooks/useCrmSoomgoRoomLeave';
import type { SoomgoSelfNavKind } from '../../../utils/crmSoomgoRoomLeave';
import { useCrmMisoBridge } from '../../../hooks/useCrmMisoBridge';
import { useMisoWeb } from '../../../hooks/useMisoWeb';
import { misoWebBackToList, misoWebExtract, misoWebOpenRoom, misoWebRequest, misoWebSendSteps, misoWebShow } from '../../../api/misoWeb';
import { useMisoRoomLink } from '../../../hooks/useMisoRoomLink';
import { useMisoWebNewRoomAutoSend } from '../../../components/crm/miso/useMisoWebNewRoomAutoSend';
import { useMisoWebAlerts, type MisoWebAlert } from '../../../hooks/useMisoWebAlerts';
import { applyMisoPlatformStatus, lookupMisoCustomers, type MisoCustomerRecord } from '../../../api/misoCustomers';
import { captureMisoQuickSchedule } from '../../../utils/crmQuickScheduleCapture';
import { CrmMisoWebBar } from '../../../components/crm/miso/CrmMisoWebBar';
import { CrmMisoWebInstallHint } from '../../../components/crm/miso/CrmMisoWebInstallHint';
import { CrmSoomgoExtInstallHint } from '../../../components/crm/soomgo/CrmSoomgoExtInstallHint';
import { CrmMisoScanDrawer } from '../../../components/crm/miso/CrmMisoScanDrawer';
import { useMisoRoomLeave, type MisoSelfNav } from '../../../components/crm/miso/useMisoRoomLeave';
import { useSoomgoBridgeManifestRefresh } from '../../../hooks/useSoomgoBridgeManifestRefresh';
import { isMisoBridgeReachable } from '../../../api/misoBridge';
import { isSoomgoBridgeUpdateNoticeVisible, isSoomgoBridgeReachable, isSoomgoBridgeUseBlocked, SOOMGO_BRIDGE_NOT_RUNNING_MESSAGE, soomgoBridgeOutdatedMessage } from '../../../api/soomgoBridge';
import { waitForSoomgoInChatRoom } from '../../../utils/crmSoomgoBridgeWait';
import { useTenantCapabilities } from '../../../hooks/useTenantCapabilities';
import { canAccessTelecrm, telecrmHasPlatform } from '../../../utils/telecrmDashboardAccess';
import { TelecrmAccessModal } from '../../../components/admin/TelecrmAccessModal';
import { CrmSettingsDrawer } from '../../../components/crm/settings/CrmSettingsDrawer';
import { isExpiringSafePhone } from '../../../utils/safePhoneExpiry';
import { CrmOrderIssueDrawer } from '../../../components/crm/issue/CrmOrderIssueDrawer';
import { CrmFollowupDrawer } from '../../../components/crm/followup/CrmFollowupDrawer';
import { CrmQuickScheduleDrawer } from '../../../components/crm/quick-schedule/CrmQuickScheduleDrawer';
import { CrmQuickScheduleCenterNotice } from '../../../components/crm/quick-schedule/CrmQuickScheduleCenterNotice';
import { buildQuickScheduleSnapshot } from '../../../components/crm/quick-schedule/quickScheduleSnapshot';
import { useCrmPanelUrl } from '../../../hooks/useCrmPanelUrl';
import { useTelecrmIncomingRingRealtime, type TelecrmIncomingRingRtPayload } from '../../../hooks/useInboxRealtime';
import type { CrmOrderIssueSeed } from '../../../components/orderform/OrderIssueInlinePanel';
import { crmIntakeRequiredPermission, resolveCrmIntakeCustomerName } from '../../../components/crm/intake/crmIntakeValidation';
import {
  isCrmSafePhone,
  isCrmMobilePhone,
  resolveCrmOutboundPhone,
  splitSoomgoPhones,
} from '../../../utils/crmContactPhone';
import type { CrmIntakeKind } from '../../../components/crm/intake/crmIntakeSubmit';
import {
  clearCrmIntakeDraft,
  clearCrmIntakeRecoverDraft,
  CRM_INTAKE_DRAFT_RECOVER_MS,
  crmIntakeDraftHasContent,
  isCrmIntakeDraftRecoverable,
  loadCrmIntakeDraft,
  loadCrmIntakeRecoverDraft,
  saveCrmIntakeDraft,
  saveCrmIntakeRecoverDraft,
  type CrmIntakeDraft,
  type CrmIntakeFormSnapshot,
} from '../../../utils/crmIntakeDraft';
import { Button } from '../../../components/ui/Button';
import { isTelecrmNativeApp } from '../../../utils/telecrmNativeBridge';
import { isRecentCrmOutboundCall, phonesMatchDigits } from '../../../utils/telecrmRecentOutbound';
import { CrmDispatchNotice } from '../../../components/ui/CrmDispatchNotice';
import {
  buildSoomgoAreaResolveRaw,
  deriveSoomgoIntakeDefaults,
  formatSoomgoCountForCrm,
  pickSoomgoAreaPair,
  resolveSoomgoAddress,
  resolveSoomgoPreferredDate,
  soomgoCustomerNameForIntake,
  soomgoImportNoticeText,
  summarizeSoomgoImport,
} from '../../../utils/crmSoomgoImport';
import {
  buildMisoRequestMemo,
  deriveMisoIntakeDefaults,
  misoImportNoticeText,
  parseMisoPyeong,
  resolveMisoPreferredDate,
  resolveMisoAddress,
  summarizeMisoImport,
} from '../../../utils/crmMisoImport';
import type { MisoExtractPayload, MisoSendStep } from '@shared/misoBridge';
import { applySoomgoQuotePlaceholdersToSteps } from '@shared/telecrmSoomgoQuotePlaceholders';
import { checkSoomgoRequest, soomgoCheckBannerLines } from '@shared/soomgoRequestCheck';
import { resolveTelecrmSoomgoQuoteAutoMessageForSend, resolveTelecrmSoomgoQuoteSetForSend } from '../../../api/telecrmSoomgoMessagePresets';
import { BRIDGE_INQUIRY_LEAD_SOURCE_LABEL } from '@shared/inquiryLeadSourceDefaults';
import { useCrmConsultationQuote } from '../../../hooks/useCrmConsultationQuote';
import { telecrmQuotePayloadHasContent } from '@shared/telecrmConsultationQuote';
import {
  crmQuoteGrandTotalWon,
  crmQuoteLinesFromPayload,
  crmQuotePayloadFromState,
  crmQuoteProfessionalOptionIdsFromLines,
  crmQuoteIssueSplit,
  type CrmPricingQuoteLine,
} from '../../../utils/crmConsultationQuoteMap';
import { buildCrmCoachQuote } from '../../../components/crm/scripts/crmCoachQuote';
import { linkTelecrmConsultationQuoteInquiry, recordTelecrmConsultationQuoteSent } from '../../../api/telecrmConsultationQuote';
import type { OrderForm } from '../../../api/orderform';
import { fitCrmPopupWindow, applyTelecrmSoomgoSplitLayout } from '../../../utils/crmSoomgoSplitLayout';
import { parseJwtPayload } from '../../../utils/jwtPayload';
import type { SoomgoInboxMessageRule } from '@shared/soomgoChatPreview';
import {
  dismissSoomgoInboxItems,
  loadSoomgoChatInbox,
  loadSoomgoInboxDismissals,
  pinnedSoomgoChatIds,
  reapplySoomgoInboxRules,
  saveSoomgoChatInbox,
  saveSoomgoInboxDismissals,
  syncSoomgoInboxFromScan,
  soomgoInboxPendingCount,
  toggleSoomgoInboxPin,
  upsertSoomgoChatAlerts,
  type CrmSoomgoInboxItem,
  type SoomgoInboxDismissSnapshot,
} from '../../../utils/crmSoomgoChatInbox';
import {
  loadSoomgoInboxRules,
  subscribeSoomgoInboxRulesChanged,
} from '../../../utils/crmSoomgoInboxRules';
import { arrangeSoomgoBridgeLayout, setSoomgoTransport } from '../../../api/soomgoBridge';
import { soomgoExtRequest } from '../../../api/soomgoExtension';
import { crmChatKeyForCustomer, SOOMGO_ROOM_NICK_UNVERIFIED } from '../../../utils/crmChatRoomMatch';
import { useAiBotPassiveSync } from '../ai-chatbot/useAiBotPassiveSync';
import { CrmAiBotInbox } from '../../../components/crm/ai/CrmAiBotInbox';
import { lookupSoomgoCustomers } from '../../../api/soomgoCustomers';
import { useCrmWorkBrand } from '../../../hooks/useCrmWorkBrand';
import { CrmWorkBrandBar } from '../../../components/crm/workBrand/CrmWorkBrandBar';
import {
  crmFollowupApplyFromItem,
  crmFollowupApplyFromLookupRow,
  followupIntakeExtrasNeedsSoomgoFill,
  mergeSoomgoIntoFollowupSnapshot,
  resolveSoomgoChatSearchLabel,
  resolveSoomgoChatSearchQuery,
  type CrmFollowupApplySnapshot,
} from '../../../utils/crmFollowupApply';
import { fetchOrderFollowup, type OrderFollowupItem } from '../../../api/orderFollowups';
import type { TelecrmCustomerLookupDto } from '../../../api/telecrm';
import { useCrmPropertyChoiceOptions } from '../../../components/crm/intake/useCrmPropertyChoiceOptions';
import { matchCrmImportedPropertyChoice } from '../../../utils/crmPropertyChoiceMatch';
import {
  noticeForSoomgoQuoteAutoSend,
  sendSoomgoQuoteAutoMessage,
} from '../../../utils/soomgoQuoteAutoSend';
import { useAdminStaffSession } from '../../../hooks/useAdminStaffSession';
import {
  forgetCrmQuickScheduleTab,
  isCrmQuickScheduleResponder,
  noteCrmQuickScheduleTab,
  postCrmQuickSchedule,
  subscribeCrmQuickSchedule,
} from '../../../utils/crmQuickScheduleChannel';
import { openCrmQuickScheduleWindow } from '../../../utils/openCrmQuickScheduleWindow';


/** 이름·닉네임·번호 중 하나라도 같으면 같은 고객의 접수란으로 본다 */
function sameIntakeDraftCustomer(a: CrmIntakeDraft, b: CrmIntakeDraft): boolean {
  const name = (a.customerName ?? '').trim();
  if (name && name !== '고객' && name === (b.customerName ?? '').trim()) return true;
  const nick = (a.nickname ?? '').trim();
  if (nick && nick === (b.nickname ?? '').trim()) return true;
  const digitsOf = (d: CrmIntakeDraft) =>
    [d.contactPhone, d.safePhone].map((p) => (p ?? '').replace(/\D/g, '')).filter((p) => p.length >= 8);
  const mine = digitsOf(a);
  const theirs = digitsOf(b);
  return mine.some((p) => theirs.includes(p));
}

/** 미소 「방 개수」 글 → 방 수 (「거실 + 방 3개 이상」→3, 「방 2개」→2, 「투룸」→2, 「원룸」→1) */
function parseMisoRoomCount(raw: string | null | undefined): string {
  const t = (raw ?? '').replace(/\s+/g, ' ').trim();
  if (!t) return '';
  const m = t.match(/방\s*(\d{1,2})\s*개/) ?? t.match(/(\d{1,2})\s*개\s*이상/) ?? t.match(/(\d{1,2})\s*룸/);
  if (m) return String(parseInt(m[1], 10));
  if (/원룸/.test(t)) return '1';
  if (/투룸/.test(t)) return '2';
  if (/쓰리룸/.test(t)) return '3';
  if (/포룸/.test(t)) return '4';
  return '';
}

export function CrmPage() {
  const [searchParams] = useSearchParams();
  // AI 상담봇을 쓰는 업체: 상담사가 숨고 창에서 열어 둔 방의 대화를 관제로 올린다(읽기만, 쓰지 않는 업체는 서버가 거절하면 멈춘다)
  useAiBotPassiveSync(searchParams.get('mobile') !== '1');
  const isPopup = searchParams.get('popup') === '1';
  /** www.cbiseo.com/crm 으로 들어온 CRM 전용 창 — 관리자로 나가는 버튼 대신 스케줄을 새 창으로 */
  const isStandalone = searchParams.get('standalone') === '1';
  const isMobileApp =
    searchParams.get('mobile') === '1' ||
    searchParams.get('app') === '1' ||
    isTelecrmNativeApp();
  const permissions = useMarketerPermissions();
  const canSharedSettings = permissions.has('crm.settings');
  const canPersonalCatalog = permissions.has('crm.view');
  const canEditLeadSources = permissions.has('orderform.formConfig');
  const canOpenSettings = canSharedSettings || canPersonalCatalog || canEditLeadSources;
  const canOrderIssue =
    permissions.me?.role === 'ADMIN' || permissions.has('orderform.issue');
  const canFollowupEdit =
    permissions.me?.role === 'ADMIN' || permissions.has('followup.edit');
  const canAdsSession = permissions.has('ads.sessions');
  const canView =
    permissions.me?.role === 'ADMIN' ||
    canAccessAdminPath(permissions.me?.role, permissions.permissions, '/admin/crm');

  const { telecrm, features, tenantSlug } = useTenantCapabilities();
  const soomgoPlatformEnabled = telecrmHasPlatform(telecrm, 'soomgo');
  const misoPlatformEnabled = telecrmHasPlatform(telecrm, 'miso');
  /** 업체 설정 「숨고 연동 방식」 — extension 이면 숨고 연동 프로그램 대신 크롬 확장 「청소비서 숨고 연동」으로 일한다 */
  const soomgoViaExtension = !isMobileApp && telecrm?.soomgoConnectMode === 'extension';
  useLayoutEffect(() => {
    setSoomgoTransport(soomgoViaExtension ? 'extension' : 'bridge');
  }, [soomgoViaExtension]);

  const {
    loading: workBrandLoading,
    items: workBrandItems,
    active: workBrandActive,
    activeOperatingCompanyId,
    switchBrand,
    showSwitcher: showWorkBrandSwitcher,
  } = useCrmWorkBrand();

  const [mode, setMode] = useState<CrmCustomerMode>('new');
  const [contactPhone, setContactPhone] = useState('');
  const [safePhone, setSafePhone] = useState('');
  const [contactUnknown, setContactUnknown] = useState(false);
  const outboundPhone = useMemo(
    () => resolveCrmOutboundPhone(contactPhone, safePhone),
    [contactPhone, safePhone],
  );
  const [customerName, setCustomerName] = useState('');
  const [pyeong, setPyeong] = useState('');
  const [areaImport, setAreaImport] = useState<{ raw: string; key: number } | null>(null);
  /** 숨고 「방 개수」 답 원문. 평수 판정에만 넘긴다. */
  const [areaRoomText, setAreaRoomText] = useState('');
  /** 숨고 고객 요청에 적힌 면적 원문 — AI 견적 근거로 보여 준다 */
  const [areaSource, setAreaSource] = useState<{ question: string; answer: string; buildingType: string } | null>(null);
  const [areaResult, setAreaResult] = useState<TelecrmAreaResolveResult | null>(null);
  const [areaLocked, setAreaLocked] = useState(false);
  const areaLockedRef = useRef(false);
  const areaSaveTimerRef = useRef<number | null>(null);
  const { userName: crmMarketerName } = useAdminStaffSession();
  const [quoteLines, setQuoteLines] = useState<CrmPricingQuoteLine[]>([]);
  const [intakeKind, setIntakeKind] = useState<CrmIntakeKind>('absent');
  const [pricePerPyeong, setPricePerPyeong] = useState(0);
  const [minimumTotalAmount, setMinimumTotalAmount] = useState(0);
  const [baseEstimateOverrideWon, setBaseEstimateOverrideWon] = useState<number | null>(null);
  const [intakeStructure, setIntakeStructure] = useState<{
    roomCount: string;
    bathroomCount: string;
    balconyCount: string;
    propertyType?: string;
    buildingType?: string;
    isOneRoom?: boolean;
    oneRoomLoft?: boolean | null;
    requestMemo?: string;
  }>({
    roomCount: '',
    bathroomCount: '',
    balconyCount: '',
  });
  /** 숨고·미소 글을 발주서 선택지로 맞출 때 씀 — 콜백 deps 를 늘리지 않으려고 ref 로 둠 */
  const propertyChoiceOptions = useCrmPropertyChoiceOptions();
  const propertyChoiceOptionsRef = useRef(propertyChoiceOptions);
  propertyChoiceOptionsRef.current = propertyChoiceOptions;
  const [pricingResetKey, setPricingResetKey] = useState(0);
  const [depositAmount, setDepositAmount] = useState(0);
  const [catalogRefreshKey, setCatalogRefreshKey] = useState(0);
  const [lookupRefreshKey, setLookupRefreshKey] = useState(0);
  const [intakeIdentity, setIntakeIdentity] = useState<CrmContactIdentity>({
    customerName: '',
    nickname: '',
    address: '',
  });
  const [contactHistoryOpen, setContactHistoryOpen] = useState(false);
  const contactHistoryDismissedKeyRef = useRef<string | null>(null);
  const {
    items: contactTimelineItems,
    loading: contactTimelineLoading,
    error: contactTimelineError,
    canSearch: contactTimelineCanSearch,
  } = useCrmContactTimeline(intakeIdentity, {
    phone: outboundPhone,
    phone2: safePhone,
    operatingCompanyId: activeOperatingCompanyId,
    enabled: Boolean(activeOperatingCompanyId),
    refreshKey: lookupRefreshKey,
  });
  const contactIdentityKey = crmContactIdentityKey(intakeIdentity);
  const contactTimelineActiveCount = contactTimelineItems.filter((it) => it.active).length;

  useEffect(() => {
    contactHistoryDismissedKeyRef.current = null;
  }, [contactIdentityKey]);

  useEffect(() => {
    if (!contactTimelineCanSearch || contactTimelineItems.length === 0) {
      setContactHistoryOpen(false);
      return;
    }
    if (contactHistoryDismissedKeyRef.current === contactIdentityKey) return;
    setContactHistoryOpen(true);
  }, [contactTimelineCanSearch, contactTimelineItems.length, contactIdentityKey]);

  const [initialFormDraft, setInitialFormDraft] = useState<Partial<CrmIntakeFormSnapshot> | null>(null);
  const [draftRestoredPhone, setDraftRestoredPhone] = useState<string | null>(null);
  const [hasUnsavedDraft, setHasUnsavedDraft] = useState(false);
  /**
   * 「저장된 그대로」 판단 — 저장된 고객을 불러왔거나 「저장 후 계속」으로 저장한 뒤의 접수란 모양(기준)과
   * 지금 접수란이 같으면 고친 것이 없는 것으로 보고 창 나가기·방 나가기 때 저장하라고 묻지 않는다.
   * 불러온 직후 몇 초는 저절로 채워지는 값(평수 확인·숨고 보충 등)을 기준에 흡수하고, 사람이 접수란을 만지면 흡수를 멈춘다.
   */
  const lastDraftSigRef = useRef<string | null>(null);
  const cleanSigRef = useRef<string | null>(null);
  const cleanAbsorbUntilRef = useRef(0);
  const markIntakeClean = useCallback(() => {
    cleanSigRef.current = lastDraftSigRef.current;
    cleanAbsorbUntilRef.current = Date.now() + 10_000;
    setHasUnsavedDraft(false);
  }, []);
  const intakeIsCleanSaved = useCallback(
    () => cleanSigRef.current != null && cleanSigRef.current === lastDraftSigRef.current,
    [],
  );
  useEffect(() => {
    // 접수란에서 직접 고치면(입력·선택·단추) 흡수를 멈춘다 — 그 뒤 달라지면 「저장 안 된 내용」
    const touched = (e: Event) => {
      if (!e.isTrusted) return;
      const t = e.target as HTMLElement | null;
      if (!t?.closest?.('[data-crm-intake-root]')) return;
      if (e.type === 'click' && !t.closest('button, [role="button"], input[type="checkbox"], input[type="radio"]')) return;
      cleanAbsorbUntilRef.current = 0;
    };
    document.addEventListener('input', touched, true);
    document.addEventListener('change', touched, true);
    document.addEventListener('click', touched, true);
    return () => {
      document.removeEventListener('input', touched, true);
      document.removeEventListener('change', touched, true);
      document.removeEventListener('click', touched, true);
    };
  }, []);
  const [dispatchNotice, setDispatchNotice] = useState<string | null>(null);
  const [quickPopupBlocked, setQuickPopupBlocked] = useState(false);
  const [dispatchNoticeAction, setDispatchNoticeAction] = useState<{
    label: string;
    run: () => void;
  } | null>(null);
  const [crmContext, setCrmContext] = useState<{
    inquiryId: string | null;
    customerMatch: 'new' | 'existing' | 'pick' | 'unknown';
    openFollowupIds?: string[];
  }>({ inquiryId: null, customerMatch: 'new' });
  /** 「저장 후 계속」으로 방금 부재·보류에 저장한 건 — 이어서 발주서를 발급하면 목록에서 내린다 */
  const [sessionFollowup, setSessionFollowup] = useState<{ id: string; name: string } | null>(null);
  const [formResetKey, setFormResetKey] = useState(0);
  const [soomgoImportBanner, setSoomgoImportBanner] = useState<string | null>(null);
  const [soomgoImportFlashKey, setSoomgoImportFlashKey] = useState(0);
  const [soomgoHiredOther, setSoomgoHiredOther] = useState(false);
  const [statsRefreshKey, setStatsRefreshKey] = useState(0);
  const [smsDrawerOpen, setSmsDrawerOpen] = useState(false);
  const [sharedMemoOpen, setSharedMemoOpen] = useState(false);
  const sharedMemo = useCrmSharedMemo(!isMobileApp);
  const work = useCrmWorkTracker({ enabled: !isMobileApp, operatingCompanyId: activeOperatingCompanyId ?? null });
  const [workHistoryOpen, setWorkHistoryOpen] = useState(false);
  const [workHistoryRefreshKey, setWorkHistoryRefreshKey] = useState(0);
  const [workResumingId, setWorkResumingId] = useState<string | null>(null);
  /** 신규 → 기존으로 넘어갈 때 맡아 둔 접수란 내용 */
  const newModeStashRef = useRef<CrmIntakeDraft | null>(null);
  const applyIntakeDraftRef = useRef<((draft: CrmIntakeDraft, message: string) => void) | null>(null);
  const openSharedMemo = () => {
    sharedMemo.markSeen();
    setSharedMemoOpen(true);
  };
  const [soomgoDrawerOpen, setSoomgoDrawerOpen] = useState(false);
  const [misoDrawerOpen, setMisoDrawerOpen] = useState(false);
  const [soomgoAlertDrawerOpen, setSoomgoAlertDrawerOpen] = useState(false);
  const [soomgoStaleCleanupOpen, setSoomgoStaleCleanupOpen] = useState(false);
  /** 왼쪽 메뉴 「고객 갖고오기」 — 숨고 목록을 훑어 뽑아 둔 접촉 대상 */
  const [customerFetchOpen, setCustomerFetchOpen] = useState(false);
  /** 왼쪽 메뉴 「내 가망」 숫자 — 내가 표시해 두고 아직 끝나지 않은 가망 전체 */
  const [hotSummary, setHotSummary] = useState<{ today: number; overdue: number; open: number } | null>(null);
  /** 상단 바 — 창이 좁아지면 단추·업무 현황을 같이 줄인다 */
  const [crmHeaderEl, setCrmHeaderEl] = useState<HTMLElement | null>(null);
  useCrmHeaderFit(crmHeaderEl, !isMobileApp);
  const customerFetch = useCrmCustomerFetch(activeOperatingCompanyId ?? null, !isMobileApp && soomgoPlatformEnabled);
  const [soomgoStaleCleanupRunning, setSoomgoStaleCleanupRunning] = useState(false);
  const [soomgoInboxItems, setSoomgoInboxItems] = useState<CrmSoomgoInboxItem[]>([]);
  const [soomgoInboxRefreshing, setSoomgoInboxRefreshing] = useState(false);
  const [soomgoInboxDismissals, setSoomgoInboxDismissals] = useState<
    Map<string, SoomgoInboxDismissSnapshot>
  >(new Map());
  const [soomgoInboxRules, setSoomgoInboxRules] = useState<SoomgoInboxMessageRule[]>([]);
  const [soomgoQuoteSending, setSoomgoQuoteSending] = useState(false);
  const [soomgoBridgeManifest, setSoomgoBridgeManifest] = useState<SoomgoBridgeManifest | null>(null);
  const [followupImportKey, setFollowupImportKey] = useState(0);
  const [followupImport, setFollowupImport] = useState<{
    key: number;
    snapshot: CrmFollowupApplySnapshot;
  } | null>(null);
  const followupSoomgoAutoRef = useRef(0);
  const followupSoomgoMergeRef = useRef<CrmFollowupApplySnapshot | null>(null);
  const applyFollowupFieldsRef = useRef<
    (snapshot: CrmFollowupApplySnapshot, opts?: { closeDrawer?: boolean; notice?: string; extractPlatform?: 'soomgo' }) => void
  >(() => {});
  const dispatchNoticeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const draftReadyRef = useRef(false);
  const formSnapshotRef = useRef<CrmIntakeFormSnapshot | null>(null);
  const quickBridgeRef = useRef<{
    applyItem: (item: OrderFollowupItem) => void;
    applySnapshot: (
      snapshot: CrmFollowupApplySnapshot,
      opts?: { closeDrawer?: boolean; notice?: string },
    ) => void;
    notice: (message: string, action?: { label: string; run: () => void } | null) => void;
    isBusy: () => boolean;
  } | null>(null);
  /** 「이전 입력 복구」 — 10분 안의 내 초안(화면에는 바로 넣지 않음) */
  const [recoverableDraft, setRecoverableDraft] = useState<CrmIntakeDraft | null>(null);
  /** 접수란 내용이 속한 숨고 채팅방(가져오기·빈 접수란에서 방 진입 시) */
  const lastIntakeChatIdRef = useRef<string | null>(null);
  /** 팀장 전달 메모 — 고객(번호·채팅방)마다 이 브라우저에 남기고, 발주서 발급 때 접수 「마케터 메모」로 넘긴다 */
  const [leaderMemo, setLeaderMemo] = useState('');
  /** 전화번호 없는 채팅 고객의 견적 묶음 키 — sg:숨고방 / miso:미소고객번호 */
  const [intakeChatKeyRaw, setIntakeChatKey] = useState('');
  /**
   * 그 방의 숨고 닉네임 — 방 번호는 접수란의 닉네임·고객명과 같을 때만 그 고객 것으로 쓴다.
   * null = 닉네임을 알 수 없는 예전 방식(그대로 씀), SOOMGO_ROOM_NICK_UNVERIFIED = 아직 확인 전(쓰지 않음)
   */
  const [intakeChatNick, setIntakeChatNick] = useState<string | null>(null);
  const rememberIntakeChat = useCallback(
    (platform: 'soomgo' | 'miso' | null, id: string | null, roomNick?: string | null) => {
      lastIntakeChatIdRef.current = id;
      const digits = (id ?? '').replace(/\D/g, '');
      setIntakeChatKey(platform && /^\d{3,20}$/.test(digits) ? `${platform === 'miso' ? 'miso' : 'sg'}:${digits}` : '');
      setIntakeChatNick(platform === 'soomgo' ? (roomNick ?? null) : null);
    },
    [],
  );
  /** 방에 도착한 뒤 숨고 창에 그 방 닉네임을 물어 확인한다(크롬 확장 방식) */
  const verifyIntakeChatNick = useCallback(async (chatId: string) => {
    const pk = await soomgoExtRequest('peek', {}, 15000).catch(() => null);
    if (!pk?.ok || String(pk.chatId ?? '').trim() !== chatId || lastIntakeChatIdRef.current !== chatId) return;
    const nick = String(pk.nickname ?? pk.customerName ?? '').trim();
    if (nick) setIntakeChatNick(nick);
  }, []);
  const intakeChatKey = useMemo(
    () =>
      crmChatKeyForCustomer(intakeChatKeyRaw, intakeChatNick, [
        intakeIdentity.nickname,
        intakeIdentity.customerName,
        customerName,
      ]),
    [intakeChatKeyRaw, intakeChatNick, intakeIdentity.nickname, intakeIdentity.customerName, customerName],
  );
  /** 지금 접수란 내용이 어느 연동에서 왔는지 — 미소 고객을 숨고 연동으로 넘겨 숨고 방을 엉뚱하게 찾지 않게 */
  const intakeOriginRef = useRef<'miso' | 'soomgo' | null>(null);
  /** 기존 고객 찾기로 숨고 채팅방을 연 고객 — 같은 고객을 다시 불러와도 또 이동하지 않게 */
  const lookupChatOpenedKeyRef = useRef<string | null>(null);
  /** CRM이 숨고 창을 옮긴 직후 12초. 다른 방으로 연 것만 접수란 비우기에서 뺀다. */
  const soomgoSelfNavRef = useRef<{ until: number; kind: SoomgoSelfNavKind } | null>(null);
  const misoSelfNavRef = useRef<MisoSelfNav | null>(null);
  /** CRM 이 숨고·미소 창을 직접 옮기는 중(부재·보류·작업 기록에서 불러와 방 찾기) — 그 사이 방 바뀜은 「나가기」로 보지 않는다 */
  const soomgoWebSelfOpenUntilRef = useRef(0);
  /** 아래에서 만들어지는 방 열기 함수 — 작업 기록 되살리기(위쪽)에서 부른다 */
  const openMisoRoomRef = useRef<((id: string) => void) | null>(null);
  const openSoomgoChatForNicknameRef = useRef<
    ((d: Pick<CrmFollowupApplySnapshot, 'nickname' | 'customerName' | 'address'>) => Promise<{ chatId?: string | number | null } | null>) | null
  >(null);
  const misoWebSelfOpenUntilRef = useRef(0);
  const [soomgoLeaveNotice, setSoomgoLeaveNotice] = useState<string | null>(null);

  const resetQuotePricingState = useCallback(() => {
    setQuoteLines([]);
    setBaseEstimateOverrideWon(null);
    setPricingResetKey((k) => k + 1);
  }, []);

  const handleWorkBrandSwitch = useCallback(
    (slug: string) => {
      switchBrand(slug);
      setLookupRefreshKey((k) => k + 1);
      resetQuotePricingState();
    },
    [switchBrand, resetQuotePricingState],
  );

  const pricingContextPhoneRef = useRef('');
  useEffect(() => {
    const digits = outboundPhone.replace(/\D/g, '');
    if (digits.length >= 8) {
      if (pricingContextPhoneRef.current && pricingContextPhoneRef.current !== digits) {
        resetQuotePricingState();
      }
      pricingContextPhoneRef.current = digits;
      return;
    }
    if (digits.length === 0) {
      pricingContextPhoneRef.current = '';
    }
  }, [outboundPhone, resetQuotePricingState]);

  const {
    settingsTab,
    catalogScope,
    pendingInquiryId: issuePendingInquiryId,
    isSettingsOpen,
    isIssueOpen,
    isFollowupOpen,
    followupId: panelFollowupId,
    openSettings,
    openIssue,
    openFollowup,
    openHotFollowups,
    openQuickSchedule,
    isQuickOpen,
    quickTab,
    setQuickTab,
    setFollowupId,
    closePanel,
    setSettingsTab,
    setCatalogScope,
    soomgoBarOpen,
    setSoomgoBarOpen,
    misoBarOpen,
    setMisoBarOpen,
    setIntegrationBar,
  } = useCrmPanelUrl();

  const { openInquiryEdit, layer: inquiryEditLayer } = useCrmInquiryEdit(canView, () => {
    setLookupRefreshKey((k) => k + 1);
  });

  useEffect(() => {
    document.title = '텔레CRM — SK클린텍';
  }, []);

  const { refreshManifest } = useSoomgoBridgeManifestRefresh(Boolean(getToken()), setSoomgoBridgeManifest);

  useEffect(() => {
    /* 새로 열면 항상 빈 접수란(신규)으로 시작 — 10분 안의 내 초안만 「이전 입력 복구」로 제안 */
    const candidates = [loadCrmIntakeDraft(), loadCrmIntakeRecoverDraft()].filter(
      (d): d is CrmIntakeDraft => isCrmIntakeDraftRecoverable(d, {}),
    );
    candidates.sort((a, b) => b.savedAt - a.savedAt);
    const pick = candidates[0] ?? null;
    clearCrmIntakeDraft();
    if (pick) {
      saveCrmIntakeRecoverDraft(pick);
      setRecoverableDraft(pick);
    } else {
      clearCrmIntakeRecoverDraft();
    }
    draftReadyRef.current = true;
  }, []);

  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!hasUnsavedDraft) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [hasUnsavedDraft]);

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    void fetchTelecrmPricingCatalog(token)
      .then((res) => {
        setPricePerPyeong(res.estimateConfig.pricePerPyeong);
        setMinimumTotalAmount(res.estimateConfig.minimumTotalAmount ?? 0);
        setDepositAmount(res.estimateConfig.depositAmount ?? 0);
      })
      .catch(() => {
        /* estimate config optional for script placeholders */
      });
  }, []);

  const canSubmitIntakeKind = useCallback(
    (kind: CrmIntakeKind) => {
      if (permissions.me?.role === 'ADMIN') return true;
      return permissions.has(crmIntakeRequiredPermission(kind));
    },
    [permissions],
  );

  const persistDraft = useCallback(
    (form: CrmIntakeFormSnapshot) => {
      if (!draftReadyRef.current) return;
      formSnapshotRef.current = form;
      const draft = {
        mode,
        contactPhone,
        safePhone,
        contactUnknown,
        pyeong,
        ...form,
        operatingCompanyId: activeOperatingCompanyId ?? null,
        savedAt: Date.now(),
      };
      const { savedAt: _savedAt, ...sigSource } = draft;
      void _savedAt;
      const sig = JSON.stringify(sigSource);
      lastDraftSigRef.current = sig;
      if (cleanSigRef.current != null && Date.now() < cleanAbsorbUntilRef.current) cleanSigRef.current = sig;
      if (crmIntakeDraftHasContent(draft)) {
        saveCrmIntakeDraft(draft);
        setHasUnsavedDraft(cleanSigRef.current !== sig);
        work.observe(draft);
      } else {
        clearCrmIntakeDraft();
        cleanSigRef.current = null;
        setHasUnsavedDraft(false);
      }
    },
    [mode, contactPhone, safePhone, contactUnknown, pyeong, activeOperatingCompanyId, work.observe],
  );

  useEffect(() => {
    if (!draftReadyRef.current) return;
    const form = formSnapshotRef.current;
    if (!form) {
      const partial = {
        mode,
        contactPhone,
        safePhone,
        contactUnknown,
        pyeong,
        customerName,
        savedAt: Date.now(),
      };
      if (crmIntakeDraftHasContent(partial)) {
        saveCrmIntakeDraft({
          mode,
          contactPhone,
          safePhone,
          contactUnknown,
          pyeong,
          customerName,
          nickname: '',
          address: '',
          preferredMoveInCleanYmd: '',
          requestMemo: '',
          roomCount: '',
          bathroomCount: '',
          balconyCount: '',
          kind: 'absent',
          goldDb: false,
          leadSource: '',
          operatingCompanyId: activeOperatingCompanyId ?? null,
          savedAt: Date.now(),
        });
        setHasUnsavedDraft(true);
      }
      return;
    }
    persistDraft(form);
  }, [mode, contactPhone, safePhone, contactUnknown, pyeong, customerName, persistDraft, activeOperatingCompanyId]);

  /** 지금 접수란 내용 → 초안(복구용) */
  const buildCurrentIntakeDraft = useCallback((): CrmIntakeDraft | null => {
    const form = formSnapshotRef.current;
    const draft: CrmIntakeDraft = {
      mode,
      contactPhone,
      safePhone,
      contactUnknown,
      pyeong,
      customerName: form?.customerName ?? customerName,
      nickname: form?.nickname ?? '',
      address: form?.address ?? '',
      preferredMoveInCleanYmd: form?.preferredMoveInCleanYmd ?? '',
      requestMemo: form?.requestMemo ?? '',
      roomCount: form?.roomCount ?? '',
      bathroomCount: form?.bathroomCount ?? '',
      balconyCount: form?.balconyCount ?? '',
      kind: form?.kind ?? intakeKind,
      goldDb: form?.goldDb ?? false,
      leadSource: form?.leadSource ?? '',
      extractPlatform: form?.extractPlatform,
      operatingCompanyId: activeOperatingCompanyId ?? null,
      savedAt: Date.now(),
    };
    return crmIntakeDraftHasContent(draft) ? draft : null;
  }, [mode, contactPhone, safePhone, contactUnknown, pyeong, customerName, intakeKind, activeOperatingCompanyId]);

  /** 접수란 전체(건물 유형·구조 포함) — 신규↔기존을 오갈 때 그대로 되돌리는 데 쓴다 */
  const buildFullIntakeDraft = useCallback((): CrmIntakeDraft | null => {
    const form = formSnapshotRef.current;
    if (!form) return buildCurrentIntakeDraft();
    const draft: CrmIntakeDraft = {
      mode,
      contactPhone,
      safePhone,
      contactUnknown,
      pyeong,
      ...form,
      operatingCompanyId: activeOperatingCompanyId ?? null,
      savedAt: Date.now(),
    };
    return crmIntakeDraftHasContent(draft) ? draft : null;
  }, [mode, contactPhone, safePhone, contactUnknown, pyeong, activeOperatingCompanyId, buildCurrentIntakeDraft]);

  const dismissRecoverableDraft = useCallback(() => {
    setRecoverableDraft(null);
    clearCrmIntakeRecoverDraft();
  }, []);

  /** 「이전 입력 복구」 배너 — 저장 시각 기준 10분 뒤 자동으로 숨김 */
  useEffect(() => {
    if (!recoverableDraft) return;
    const left = recoverableDraft.savedAt + CRM_INTAKE_DRAFT_RECOVER_MS - Date.now();
    if (left <= 0) {
      dismissRecoverableDraft();
      return;
    }
    const timer = window.setTimeout(dismissRecoverableDraft, left);
    return () => window.clearTimeout(timer);
  }, [recoverableDraft, dismissRecoverableDraft]);

  const recoverableDraftVisible = Boolean(
    recoverableDraft &&
      (!activeOperatingCompanyId ||
        !recoverableDraft.operatingCompanyId ||
        recoverableDraft.operatingCompanyId === activeOperatingCompanyId),
  );

  const handleFormChange = useCallback(
    (snapshot: CrmIntakeFormSnapshot) => {
      formSnapshotRef.current = snapshot;
      setIntakeStructure({
        roomCount: snapshot.roomCount,
        bathroomCount: snapshot.bathroomCount,
        balconyCount: snapshot.balconyCount,
        propertyType: snapshot.propertyType ?? '',
        buildingType: snapshot.buildingType ?? '',
        isOneRoom: snapshot.isOneRoom === true,
        oneRoomLoft: snapshot.oneRoomLoft ?? null,
        requestMemo: snapshot.requestMemo ?? '',
      });
      setIntakeIdentity({
        customerName: snapshot.customerName,
        nickname: snapshot.nickname,
        address: snapshot.address,
      });
      if (snapshot.customerName !== customerName) setCustomerName(snapshot.customerName);
      if (snapshot.kind !== intakeKind) setIntakeKind(snapshot.kind);
      persistDraft(snapshot);
    },
    [customerName, intakeKind, persistDraft],
  );

  const onUserPyeong = useCallback((value: string) => {
    areaLockedRef.current = true;
    setAreaLocked(true);
    setPyeong(value);
    const amount = Number(value);
    const address = intakeIdentity.address.trim();
    const customerValue = areaResult?.customerValue;
    if (areaSaveTimerRef.current != null) window.clearTimeout(areaSaveTimerRef.current);
    if (!(amount > 0) || !address || customerValue == null) return;
    areaSaveTimerRef.current = window.setTimeout(() => {
      const token = getToken();
      if (!token || areaLockedRef.current !== true) return;
      void saveTelecrmAreaCase(token, {
        address,
        customerValue,
        customerMark: areaResult?.customerMark,
        supplyPyeong: amount,
        operatingCompanyId: activeOperatingCompanyId,
      }).catch(() => undefined);
    }, 800);
  }, [activeOperatingCompanyId, areaResult, intakeIdentity.address]);

  const pickAreaPyeong = useCallback(
    (value: number) => {
      areaLockedRef.current = true;
      setAreaLocked(true);
      setPyeong(String(value));
      setAreaResult((prev) =>
        prev ? { ...prev, status: '확정', pyeong: value, reason: '상담사가 고른 평수예요.', candidates: [] } : prev,
      );
      const token = getToken();
      const address = intakeIdentity.address.trim();
      const customerValue = areaResult?.customerValue;
      if (!token || !address || customerValue == null) return;
      void saveTelecrmAreaCase(token, {
        address,
        customerValue,
        customerMark: areaResult?.customerMark,
        supplyPyeong: value,
        operatingCompanyId: activeOperatingCompanyId,
      }).catch(() => undefined);
    },
    [activeOperatingCompanyId, areaResult, intakeIdentity.address],
  );

  useEffect(() => {
    if (!areaImport?.raw.trim() || areaLocked) return;
    const token = getToken();
    if (!token) return;
    const timer = window.setTimeout(() => {
      const countOrNull = (raw: string | undefined) => {
        const text = (raw ?? '').trim();
        if (!text) return null;
        const n = Number(text);
        return Number.isFinite(n) ? n : null;
      };
      void resolveTelecrmArea(token, {
        raw: areaImport.raw,
        buildingType: intakeStructure.buildingType,
        propertyType: intakeStructure.propertyType,
        address: intakeIdentity.address,
        operatingCompanyId: activeOperatingCompanyId,
        roomCount: countOrNull(intakeStructure.roomCount),
        bathroomCount: countOrNull(intakeStructure.bathroomCount),
        isOneRoom: intakeStructure.isOneRoom === true,
        roomText: areaRoomText,
      })
        .then((res) => {
          if (areaLockedRef.current) return;
          setAreaResult(res);
          // 「확인 필요」여도 고객이 적은 값이 있으면 넣고, 아래 안내로 확인만 부탁한다
          if (res.pyeong != null) setPyeong(String(res.pyeong));
          else setPyeong('');
        })
        .catch(() => undefined);
    }, 450);
    return () => window.clearTimeout(timer);
  }, [
    areaImport,
    areaLocked,
    areaRoomText,
    intakeStructure.buildingType,
    intakeStructure.propertyType,
    intakeStructure.roomCount,
    intakeStructure.bathroomCount,
    intakeStructure.isOneRoom,
    intakeIdentity.address,
    activeOperatingCompanyId,
  ]);

  const pyeongNote = (
    <CrmPyeongResolveHint
      result={areaResult}
      locked={areaLocked}
      pricePerPyeong={pricePerPyeong}
      minimumTotalAmount={minimumTotalAmount}
      quoteContext={{
        roomCount: intakeStructure.roomCount,
        bathroomCount: intakeStructure.bathroomCount,
        balconyCount: intakeStructure.balconyCount,
        propertyType: intakeStructure.propertyType,
        isOneRoom: intakeStructure.isOneRoom,
        oneRoomLoft: intakeStructure.oneRoomLoft,
        memoText: intakeStructure.requestMemo,
        address: intakeIdentity.address,
        operatingCompanyId: activeOperatingCompanyId,
      }}
      onPick={pickAreaPyeong}
    />
  );

  const handleModeChange = useCallback(
    (next: CrmCustomerMode) => {
      if (next === 'existing' && mode === 'new') {
        // 신규에서 채워 둔 내용 — 「기존」을 눌러 봤다가 돌아와도 남도록 잠시 맡아 둔다
        newModeStashRef.current = buildFullIntakeDraft();
      }
      if (next === 'new') {
        const stash = newModeStashRef.current;
        newModeStashRef.current = null;
        const now = buildFullIntakeDraft();
        if (stash && (!now || sameIntakeDraftCustomer(stash, now))) {
          // 기존에서 다른 고객을 불러오지 않았으면 신규에 있던 내용을 그대로 되돌린다
          work.noteLoad('manual');
          applyIntakeDraftRef.current?.({ ...stash, mode: 'new', savedAt: Date.now() }, '신규에 적어 둔 내용을 그대로 뒀어요.');
          return;
        }
        work.leave('reset');
        resetQuotePricingState();
        setContactPhone('');
        setSafePhone('');
        setContactUnknown(false);
        setFollowupImport(null);
        setIntakeKind('absent');
        setIntakeStructure({
          roomCount: '',
          bathroomCount: '',
          balconyCount: '',
        });
        clearCrmIntakeDraft();
        setHasUnsavedDraft(false);
        setFormResetKey((k) => k + 1);
        setCustomerName('');
        setPyeong('');
        setInitialFormDraft({
          customerName: '',
          nickname: '',
          address: '',
          preferredMoveInCleanYmd: '',
          requestMemo: '',
          roomCount: '',
          bathroomCount: '',
          balconyCount: '',
          propertyType: '',
          buildingType: '',
          isOneRoom: false,
          oneRoomLoft: null,
          oneRoomSlidingPartition: null,
          structureBalconyNonExpanded: null,
          structurePartitionWall: null,
          structureOutdoorTerrace: null,
          kind: 'absent',
          goldDb: false,
          leadSource: '',
        });
      }
      setMode(next);
    },
    [resetQuotePricingState, mode, work.leave, work.noteLoad, buildFullIntakeDraft],
  );

  const showDispatchNotice = useCallback((message: string, action?: { label: string; run: () => void } | null) => {
    setDispatchNotice(message);
    setDispatchNoticeAction(action ?? null);
    if (dispatchNoticeTimer.current) clearTimeout(dispatchNoticeTimer.current);
    dispatchNoticeTimer.current = setTimeout(() => {
      setDispatchNotice(null);
      setDispatchNoticeAction(null);
    }, action ? 20000 : 4000);
  }, []);

  const handleOpenQuickSchedule = useCallback(() => {
    const narrow = window.matchMedia('(max-width: 767px)').matches;
    if (isMobileApp || narrow || !activeOperatingCompanyId) {
      openQuickSchedule();
      return;
    }
    const popup = openCrmQuickScheduleWindow(activeOperatingCompanyId);
    if (!popup) {
      openQuickSchedule();
      setQuickPopupBlocked(true);
    }
  }, [activeOperatingCompanyId, isMobileApp, openQuickSchedule]);

  const quickScheduleTabIdRef = useRef(crypto.randomUUID());

  useEffect(() => {
    const tabId = quickScheduleTabIdRef.current;
    const beat = () => noteCrmQuickScheduleTab(tabId, document.hasFocus());
    beat();
    window.addEventListener('focus', beat);
    const timer = window.setInterval(beat, 2000);
    const onLeave = () => forgetCrmQuickScheduleTab(tabId);
    window.addEventListener('beforeunload', onLeave);
    return () => {
      window.removeEventListener('focus', beat);
      window.clearInterval(timer);
      window.removeEventListener('beforeunload', onLeave);
      forgetCrmQuickScheduleTab(tabId);
    };
  }, []);

  useEffect(() => {
    if (!activeOperatingCompanyId) return;
    postCrmQuickSchedule({ type: 'brand', operatingCompanyId: activeOperatingCompanyId });
  }, [activeOperatingCompanyId]);

  useEffect(() => {
    return subscribeCrmQuickSchedule((message) => {
      if (message.type !== 'apply') return;
      if (!isCrmQuickScheduleResponder(quickScheduleTabIdRef.current)) return;
      postCrmQuickSchedule({ type: 'received', requestId: message.requestId });
      const run = async () => {
        const bridge = quickBridgeRef.current;
        if (!bridge) {
          postCrmQuickSchedule({
            type: 'failed',
            requestId: message.requestId,
            message: '텔레CRM 창이 아직 준비되지 않았어요.',
          });
          return;
        }
        try {
          if (message.item.followup) {
            const token = getToken();
            if (!token) {
              postCrmQuickSchedule({
                type: 'failed',
                requestId: message.requestId,
                message: '로그인이 필요해요.',
              });
              return;
            }
            const res = await fetchOrderFollowup(token, message.item.followup.id);
            bridge.applyItem(res.item);
          } else {
            bridge.applySnapshot(buildQuickScheduleSnapshot(message.item), {
              closeDrawer: false,
              notice: '빠른일정 고객을 접수란으로 가져왔습니다.',
            });
          }
          postCrmQuickSchedule({ type: 'applied', requestId: message.requestId, id: message.item.id });
        } catch (e) {
          postCrmQuickSchedule({
            type: 'failed',
            requestId: message.requestId,
            message: e instanceof Error ? e.message : '빠른일정 고객을 불러오지 못했습니다.',
          });
        }
      };
      const bridge = quickBridgeRef.current;
      if (!bridge) {
        postCrmQuickSchedule({
          type: 'failed',
          requestId: message.requestId,
          message: '텔레CRM 창이 아직 준비되지 않았어요.',
        });
        return;
      }
      if (bridge.isBusy() && message.force !== true) {
        postCrmQuickSchedule({ type: 'confirm', requestId: message.requestId, id: message.item.id });
        return;
      }
      void run();
    });
  }, []);

  const applyMobileIncomingRing = useCallback(
    (payload: { phone: string; customerName?: string | null; inquiryStatus?: string | null }) => {
      const digits = payload.phone.replace(/\D/g, '');
      if (digits.length < 4) return;
      if (isRecentCrmOutboundCall(digits)) return;
      const name = payload.customerName?.trim();
      if (phonesMatchDigits(digits, contactPhone) || phonesMatchDigits(digits, safePhone)) {
        showDispatchNotice(`휴대폰 통화 중 · ${name || customerName.trim() || '고객'}`);
        return;
      }
      const formatted =
        digits.length === 11 && digits.startsWith('010')
          ? `${digits.slice(0, 3)}-${digits.slice(3, 7)}-${digits.slice(7)}`
          : digits;
      const form = formSnapshotRef.current;
      const intakeBusy =
        Boolean(followupImport) ||
        quoteLines.length > 0 ||
        baseEstimateOverrideWon != null ||
        hasUnsavedDraft ||
        crmIntakeDraftHasContent({
          contactPhone,
          safePhone,
          customerName,
          pyeong,
          nickname: form?.nickname,
          address: form?.address,
          preferredMoveInCleanYmd: form?.preferredMoveInCleanYmd,
          requestMemo: form?.requestMemo,
          leadSource: form?.leadSource,
          roomCount: form?.roomCount,
          bathroomCount: form?.bathroomCount,
          balconyCount: form?.balconyCount,
          propertyType: form?.propertyType,
          buildingType: form?.buildingType,
          isOneRoom: form?.isOneRoom,
        });
      const fill = () => {
        resetQuotePricingState();
        setMode('existing');
        setContactPhone(isCrmMobilePhone(digits) || isCrmSafePhone(digits) ? formatted : digits);
        setSafePhone('');
        setContactUnknown(false);
        setFollowupImport(null);
        setLookupRefreshKey((k) => k + 1);
        const noticeParts = ['휴대폰 수신', name || formatted];
        if (payload.inquiryStatus) noticeParts.push(payload.inquiryStatus);
        showDispatchNotice(noticeParts.join(' · '));
      };
      if (intakeBusy) {
        showDispatchNotice(`휴대폰 수신 · ${name || formatted}`, { label: '불러오기', run: fill });
        return;
      }
      fill();
    },
    [
      baseEstimateOverrideWon,
      contactPhone,
      customerName,
      followupImport,
      hasUnsavedDraft,
      pyeong,
      quoteLines.length,
      resetQuotePricingState,
      safePhone,
      showDispatchNotice,
    ],
  );

  /**
   * 마케터 앱 업무에서 전화를 걸면 — PC CRM 에도 그 고객(부재·보류)을 불러오고 숨고·미소 채팅방까지 연다.
   * 다른 브랜드 고객이면 작업 브랜드를 먼저 바꾸고(숨고 계정도 따라 바뀜) 브랜드가 바뀐 뒤 불러온다.
   */
  const pendingMobileOpenRef = useRef<{ followupId: string; brandId: string | null; at: number } | null>(null);
  const runMobileOpenRef = useRef<(followupId: string) => void>(() => {});
  const applyRingOrOpen = useCallback(
    (payload: TelecrmIncomingRingRtPayload) => {
      const mo = payload.mobileOpen;
      if (!mo?.followupId) {
        applyMobileIncomingRing(payload);
        return;
      }
      const brandId = mo.operatingCompanyId;
      if (brandId && activeOperatingCompanyId && brandId !== activeOperatingCompanyId) {
        const target = workBrandItems.find((b) => b.operatingCompanyId === brandId);
        if (target) {
          pendingMobileOpenRef.current = { followupId: mo.followupId, brandId, at: Date.now() };
          showDispatchNotice(`휴대폰 발신 · ${target.displayName} 고객이라 작업 브랜드를 바꿉니다`);
          switchBrand(target.slug);
          return;
        }
      }
      runMobileOpenRef.current(mo.followupId);
    },
    [activeOperatingCompanyId, applyMobileIncomingRing, showDispatchNotice, switchBrand, workBrandItems],
  );
  useEffect(() => {
    const p = pendingMobileOpenRef.current;
    if (!p || !activeOperatingCompanyId) return;
    if (Date.now() - p.at > 60_000) {
      pendingMobileOpenRef.current = null;
      return;
    }
    if (p.brandId && p.brandId !== activeOperatingCompanyId) return;
    pendingMobileOpenRef.current = null;
    // 브랜드가 바뀌면 숨고 창도 그 브랜드 계정으로 바뀌는 중이니 잠깐 기다렸다 연다
    window.setTimeout(() => runMobileOpenRef.current(p.followupId), 1500);
  }, [activeOperatingCompanyId]);

  useTelecrmIncomingRingRealtime(
    getToken(),
    applyRingOrOpen,
    Boolean(canView && telecrm && canAccessTelecrm(telecrm)),
  );

  const authUserId = useMemo(() => {
    const token = getToken();
    if (!token) return null;
    return parseJwtPayload<{ userId?: string }>(token)?.userId ?? null;
  }, []);

  const workBrandSlug = workBrandActive?.slug ?? null;

  useEffect(() => {
    if (!authUserId) {
      setSoomgoInboxItems([]);
      setSoomgoInboxDismissals(new Map());
      setSoomgoInboxRules([]);
      return;
    }
    const rules = loadSoomgoInboxRules(authUserId, workBrandSlug);
    setSoomgoInboxRules(rules);
    setSoomgoInboxItems(reapplySoomgoInboxRules(loadSoomgoChatInbox(authUserId, workBrandSlug), rules));
    setSoomgoInboxDismissals(loadSoomgoInboxDismissals(authUserId, workBrandSlug));
  }, [authUserId, workBrandSlug]);

  useEffect(() => {
    if (!authUserId) return;
    return subscribeSoomgoInboxRulesChanged(({ userId, brandSlug }) => {
      if (userId !== authUserId) return;
      if ((brandSlug ?? null) !== workBrandSlug) return;
      const rules = loadSoomgoInboxRules(authUserId, workBrandSlug);
      setSoomgoInboxRules(rules);
      setSoomgoInboxItems((prev) => {
        const next = reapplySoomgoInboxRules(prev, rules);
        saveSoomgoChatInbox(authUserId, workBrandSlug, next);
        return next;
      });
    });
  }, [authUserId, workBrandSlug]);

  /** 숨고 「받은 메시지 기록」 — 고객이 직접 쓴 채팅만(우리 글·숨고 안내 제외), 읽음·열기 후에도 7일 남김 */
  const soomgoHistoryScope = `${authUserId ?? 'anon'}:${workBrandSlug ?? 'default'}`;
  const [soomgoHistory, setSoomgoHistory] = useState<ChatHistoryEntry[]>([]);
  useEffect(() => {
    setSoomgoHistory(loadChatHistory('soomgo', soomgoHistoryScope));
  }, [soomgoHistoryScope]);
  const recordSoomgoHistory = useCallback(
    (rows: Array<Pick<SoomgoChatListSnapshotRow, 'chatId' | 'customerName' | 'previewKind' | 'unreadCount' | 'messagePreview' | 'previewText'>>) => {
      const picked = rows
        .filter((r) => isSoomgoCustomerWrittenAlert(r))
        .map((r) => ({
          chatId: r.chatId,
          name: formatSoomgoInboxCustomerName(r.customerName).displayName,
          text: sanitizeSoomgoMessagePreview(r.messagePreview ?? r.previewText),
        }));
      const got = appendChatHistory('soomgo', soomgoHistoryScope, picked);
      if (got) setSoomgoHistory(got);
    },
    [soomgoHistoryScope],
  );

  /** 위쪽 「새 숨고 채팅」 알림 줄 — 고객이 직접 쓴 채팅이 들어오면 「채팅방으로 이동」 */
  const [soomgoNewChat, setSoomgoNewChat] = useState<{ chatId: string; name: string; preview: string; count: number } | null>(null);
  /** 숨고 방에 직접 들어가 본 것 — 그 방의 「새 채팅」 알림(위쪽 줄·알림 목록)을 지운다. 아래에서 채운다 */
  const soomgoRoomVisitedRef = useRef<(chatId: string) => void>(() => {});
  const handleSoomgoChatAlerts = useCallback(
    (alerts: SoomgoChatAlert[]) => {
      if (alerts.length === 0) return;
      recordSoomgoHistory(alerts);
      setSoomgoInboxItems((prev) => {
        const { items, added, bumped } = upsertSoomgoChatAlerts(prev, alerts, soomgoInboxRules);
        if (authUserId) saveSoomgoChatInbox(authUserId, workBrandSlug, items);
        const notifyRows = [...added, ...bumped];
        if (notifyRows.length > 0) {
          const head = notifyRows[0];
          const name = head.customerName ?? '고객';
          const preview = head.previewText.length > 36 ? `${head.previewText.slice(0, 36)}…` : head.previewText;
          setSoomgoNewChat({ chatId: head.chatId, name, preview, count: notifyRows.length });
          showDispatchNotice(
            notifyRows.length === 1
              ? `숨고 알림 · ${name}: ${preview}`
              : `숨고 알림 ${notifyRows.length}건 · ${name} 외`,
          );
        }
        return items;
      });
    },
    [authUserId, recordSoomgoHistory, showDispatchNotice, soomgoInboxRules, workBrandSlug],
  );

  const handleSoomgoChatListSnapshot = useCallback(
    (rows: SoomgoChatListSnapshotRow[]) => {
      if (rows.length === 0) return;
      recordSoomgoHistory(rows);
      setSoomgoInboxItems((prev) => {
        const next = syncSoomgoInboxFromScan(prev, rows, soomgoInboxDismissals, soomgoInboxRules);
        if (
          next.length === prev.length &&
          next.every(
            (row, i) =>
              row.chatId === prev[i]?.chatId &&
              row.previewText === prev[i]?.previewText &&
              row.unreadCount === prev[i]?.unreadCount &&
              row.highlighted === prev[i]?.highlighted,
          )
        ) {
          return prev;
        }
        if (authUserId) saveSoomgoChatInbox(authUserId, workBrandSlug, next);
        return next;
      });
    },
    [authUserId, recordSoomgoHistory, soomgoInboxDismissals, soomgoInboxRules, workBrandSlug],
  );

  const soomgoInboxPinnedChatIds = useMemo(
    () => pinnedSoomgoChatIds(soomgoInboxItems),
    [soomgoInboxItems],
  );

  const soomgoInboxPendingCountValue = useMemo(
    () => soomgoInboxPendingCount(soomgoInboxItems),
    [soomgoInboxItems],
  );

  const resetIntakeFormState = useCallback(
    (notice?: string | null) => {
      // 저장한 뒤라면 이미 마무리돼 있어 아무 일도 없다
      work.leave('reset');
      resetQuotePricingState();
      setSessionFollowup(null);
      setContactPhone('');
      setSafePhone('');
      setContactUnknown(false);
      setCustomerName('');
      setPyeong('');
      setAreaImport(null);
      setAreaRoomText('');
      setAreaSource(null);
      setAreaResult(null);
      areaLockedRef.current = true;
      setAreaLocked(true);
      setMode('new');
      setIntakeKind('absent');
      setFormResetKey((k) => k + 1);
      setInitialFormDraft({
        customerName: '',
        nickname: '',
        address: '',
        preferredMoveInCleanYmd: '',
        requestMemo: '',
        roomCount: '',
        bathroomCount: '',
        balconyCount: '',
        propertyType: '',
        buildingType: '',
        isOneRoom: false,
        oneRoomLoft: null,
        oneRoomSlidingPartition: null,
        structureBalconyNonExpanded: null,
        structurePartitionWall: null,
        structureOutdoorTerrace: null,
        kind: 'absent',
        goldDb: false,
        leadSource: '',
      });
      setSoomgoImportBanner(null);
      setSoomgoImportFlashKey(0);
      setSoomgoHiredOther(false);
      setFollowupImport(null);
      clearCrmIntakeDraft();
      setHasUnsavedDraft(false);
      formSnapshotRef.current = null;
      pricingContextPhoneRef.current = '';
      rememberIntakeChat(null, null);
      intakeOriginRef.current = null;
      lookupChatOpenedKeyRef.current = null;
      if (notice) showDispatchNotice(notice);
    },
    [resetQuotePricingState, showDispatchNotice, work.leave],
  );

  const handleIntakeReset = useCallback(() => {
    resetIntakeFormState('접수란을 초기화했습니다.');
  }, [resetIntakeFormState]);

  /** 「이전 입력 복구」 — 신규로 넣되, 기존 고객으로 쓰던 연락처가 있으면 기존 고객 조회로 */
  const applyIntakeDraft = useCallback((draft: CrmIntakeDraft, message: string) => {
    const restoredContact = (draft.contactPhone ?? draft.phone ?? '').trim();
    const restoredSafe = (draft.safePhone ?? '').trim();
    const restoreMode: CrmCustomerMode =
      draft.mode === 'existing' && (restoredContact || restoredSafe) ? 'existing' : 'new';
    // 「예약완료·예약금 대기·입금 완료」는 발주서 과정에서 생기는 상태 — 이전 입력을 되살릴 때 그 상태가 따라와
    // 모르는 사이 예약완료로 저장되지 않게 「부재」로 되돌린다
    const restoredKind: CrmIntakeKind =
      draft.kind === 'received' || draft.kind === 'deposit' || draft.kind === 'reserved' ? 'absent' : draft.kind;
    resetQuotePricingState();
    setFollowupImport(null);
    setSoomgoImportBanner(null);
    setMode(restoreMode);
    setContactPhone(restoredContact);
    setSafePhone(restoredSafe);
    setContactUnknown(Boolean(draft.contactUnknown ?? draft.phoneUnknown));
    setCustomerName(draft.customerName);
    setPyeong(draft.pyeong);
    setIntakeKind(restoredKind);
    setIntakeStructure({
      roomCount: draft.roomCount ?? '',
      bathroomCount: draft.bathroomCount ?? '',
      balconyCount: draft.balconyCount ?? '',
      propertyType: draft.propertyType ?? '',
      buildingType: draft.buildingType ?? '',
      isOneRoom: draft.isOneRoom === true,
    });
    setInitialFormDraft({
      customerName: draft.customerName,
      nickname: draft.nickname,
      address: draft.address,
      preferredMoveInCleanYmd: draft.preferredMoveInCleanYmd,
      requestMemo: draft.requestMemo ?? '',
      roomCount: draft.roomCount ?? '',
      bathroomCount: draft.bathroomCount ?? '',
      balconyCount: draft.balconyCount ?? '',
      propertyType: draft.propertyType ?? '',
      buildingType: draft.buildingType ?? '',
      isOneRoom: draft.isOneRoom === true,
      oneRoomLoft: draft.oneRoomLoft ?? null,
      oneRoomSlidingPartition: draft.isOneRoom ? (draft.oneRoomSlidingPartition ?? null) : null,
      structureBalconyNonExpanded: draft.structureBalconyNonExpanded ?? null,
      structurePartitionWall: draft.structurePartitionWall ?? null,
      structureOutdoorTerrace: draft.structureOutdoorTerrace ?? null,
      kind: restoredKind,
      goldDb: draft.goldDb,
      leadSource: draft.leadSource ?? '',
      extractPlatform: draft.extractPlatform,
    });
    const dial = restoredContact || restoredSafe;
    // 같은 번호를 다시 되살려도 알 수 있게 시각을 붙인다
    if (dial) setDraftRestoredPhone(`${dial}|${Date.now()}`);
    setHasUnsavedDraft(true);
    setRecoverableDraft(null);
    clearCrmIntakeRecoverDraft();
    showDispatchNotice(message);
  }, [resetQuotePricingState, showDispatchNotice]);

  applyIntakeDraftRef.current = applyIntakeDraft;

  const applyRecoverableDraft = useCallback(() => {
    if (!recoverableDraft) return;
    work.noteLoad('manual', { resumed: true });
    applyIntakeDraft(recoverableDraft, '이전에 입력하던 내용을 되살렸어요.');
  }, [recoverableDraft, applyIntakeDraft, work.noteLoad]);

  /** 작업 기록의 「이어서 하기」·「되돌리기」 — 그때 적던 내용을 접수란에 되살린다 */
  const resumeWorkEntry = useCallback(
    async (entryId: string) => {
      const token = getToken();
      if (!token || workResumingId) return;
      setWorkResumingId(entryId);
      try {
        const original = await fetchTelecrmWorkEntry(token, entryId).catch(() => null);
        const res = await resumeTelecrmWorkEntry(token, entryId);
        const draft = res.draft as unknown as CrmIntakeDraft | null;
        if (!draft || typeof draft !== 'object') {
          showDispatchNotice('되살릴 내용이 남아 있지 않아요.');
          return;
        }
        // 지금 접수란에 있던 고객은 저장 안 했으면 작업 기록에 남는다
        work.leave('switch');
        work.noteLoad(original?.item.source ?? 'manual', { resumed: true });
        applyIntakeDraft({ ...draft, savedAt: Date.now() }, '작업 기록에서 적던 내용을 되살렸어요.');
        // 그 고객 채팅방으로도 옮긴다 — 미소 고객(닉네임 = 미소 고객번호)은 미소 방, 숨고 고객은 숨고 방
        {
          const src = original?.item.source ?? '';
          const nick = (draft.nickname ?? '').trim();
          const lead = draft.leadSource ?? '';
          const misoNo = nick.replace(/\D/g, '');
          const isMiso = /^\d{5,10}$/.test(misoNo) && nick === misoNo && (src === 'miso' || lead.includes('미소') || !lead.includes('숨고'));
          if (isMiso && misoPlatformEnabled && !isMobileApp) {
            rememberIntakeChat('miso', misoNo);
            lastMisoAutoRef.current = { id: misoNo, at: Date.now() };
            misoWebSelfOpenUntilRef.current = Date.now() + 30_000;
            openMisoRoomRef.current?.(misoNo);
          } else if (!isMiso && soomgoBarOpen && resolveSoomgoChatSearchLabel(draft).length >= 2) {
            lastSoomgoAutoRef.current = null;
            void openSoomgoChatForNicknameRef.current?.(draft).then((opened) => {
              // 되살린 내용이 있으니 방에 들어가도 숨고 정보로 덮어쓰지 않게(같은 방은 20초 안에 다시 안 함)
              if (opened?.chatId) lastSoomgoAutoRef.current = { id: String(opened.chatId), at: Date.now() };
            });
          }
        }
        work.dismissNotice();
        work.refreshUnsavedCount();
        setWorkHistoryRefreshKey((k) => k + 1);
        setWorkHistoryOpen(false);
      } catch (e) {
        showDispatchNotice(e instanceof Error ? e.message : '되살리지 못했어요.');
      } finally {
        setWorkResumingId(null);
      }
    },
    [applyIntakeDraft, showDispatchNotice, work, workResumingId, misoPlatformEnabled, isMobileApp, soomgoBarOpen],
  );

  const handleSoomgoImport = useCallback(
    (extracted: SoomgoExtractedChat) => {
      // 갖고온 값을 요청서 메모(질문·답 전체)와 맞춰 본다 — 메모가 원본, 다르면 메모 기준으로 고친다
      const requestCheck = checkSoomgoRequest(extracted);
      const data = requestCheck.data;
      const checkLines = soomgoCheckBannerLines(requestCheck);
      work.noteLoad('soomgo');
      intakeOriginRef.current = 'soomgo';
      if (data.chatId?.trim()) rememberIntakeChat('soomgo', data.chatId.trim(), (data.nickname ?? data.customerName ?? '').trim() || null);
      const mergeBase = followupSoomgoMergeRef.current;
      if (mergeBase) {
        followupSoomgoMergeRef.current = null;
        const mergedBase = mergeSoomgoIntoFollowupSnapshot(mergeBase, data);
        const mergedChoice = matchCrmImportedPropertyChoice(propertyChoiceOptionsRef.current, [
          data.buildingType,
          data.serviceType,
        ]);
        const merged = {
          ...mergedBase,
          propertyType: mergedBase.propertyType?.trim() || mergedChoice.propertyType,
          buildingType: mergedBase.buildingType?.trim() || mergedChoice.buildingType,
          isOneRoom: mergedBase.isOneRoom === true || mergedChoice.isOneRoom,
          oneRoomLoft: mergedBase.oneRoomLoft ?? null,
          oneRoomSlidingPartition:
            mergedBase.isOneRoom === true || mergedChoice.isOneRoom
              ? (mergedBase.oneRoomSlidingPartition ?? null)
              : null,
          structureBalconyNonExpanded: mergedBase.structureBalconyNonExpanded ?? null,
          structurePartitionWall: mergedBase.structurePartitionWall ?? null,
          structureOutdoorTerrace: mergedBase.structureOutdoorTerrace ?? null,
        };
        const summary = summarizeSoomgoImport(data);
        setSoomgoImportBanner(
          [
            summary.lines.length > 0
              ? `부재·보류 + 숨고\n${summary.lines.join('\n')}`
              : '숨고에서 가져온 추가 필드를 반영했습니다.',
            ...checkLines,
          ].join('\n'),
        );
        setIntakeStructure({
          roomCount: merged.roomCount,
          bathroomCount: merged.bathroomCount,
          balconyCount: merged.balconyCount,
          propertyType: merged.propertyType,
          buildingType: merged.buildingType,
          isOneRoom: merged.isOneRoom,
        });
        applyFollowupFieldsRef.current(merged, {
          closeDrawer: false,
          notice: soomgoImportNoticeText(summary, {
            safePhoneSkipped: data.safePhoneSkipped,
            phoneConsultPending: data.phoneConsultPending,
            phoneConsultAction: data.phoneConsultAction,
          }),
          extractPlatform: 'soomgo',
        });
        setSoomgoHiredOther(data.hiredOther === true);
        return;
      }

      resetQuotePricingState();
      const split = splitSoomgoPhones(data);
      const intakeDefaults = deriveSoomgoIntakeDefaults(data);
      const name = soomgoCustomerNameForIntake(data);
      const preferredYmd = resolveSoomgoPreferredDate(data);
      const requestMemo = (data.requestMemo || data.memo)?.trim() || '';
      const summary = summarizeSoomgoImport(data);
      const choice = matchCrmImportedPropertyChoice(propertyChoiceOptionsRef.current, [
        data.buildingType,
        data.serviceType,
      ]);

      setContactPhone(split.contactPhone ?? '');
      setSafePhone(split.safePhone ?? '');
      setContactUnknown(intakeDefaults.contactUnknown);
      setCustomerName(name);
      // 면적 질문·답에 적힌 공급·전용·평·㎡만 평수로 바꾼다. 요청 메모의 다른 숫자는 넣지 않는다.
      const areaPair = pickSoomgoAreaPair(data.requestPairs);
      // 「방 개수를 선택해주세요」·「방은 몇 개인가요?」 둘 다 (화장실·베란다 질문은 빼고)
      const roomPair = (data.requestPairs ?? []).find((pair) => {
        const q = pair.question ?? '';
        return /방\s*개수|방은|방이\s*몇|방\s*수/.test(q) && !/화장실|베란다/.test(q);
      });
      setAreaRoomText((roomPair?.answer ?? '').trim());
      const areaAnswer = (areaPair?.answer || data.pyeong || '').trim();
      const areaRaw = buildSoomgoAreaResolveRaw(areaPair?.question, areaAnswer);
      setAreaSource(
        areaAnswer
          ? { question: areaPair?.question?.trim() || '', answer: areaAnswer, buildingType: data.buildingType?.trim() || '' }
          : null,
      );
      areaLockedRef.current = false;
      setAreaLocked(false);
      setAreaResult(null);
      setAreaImport(areaRaw.trim() ? { raw: areaRaw, key: Date.now() } : null);
      setPyeong('');
      setMode('new');
      setIntakeKind(intakeDefaults.kind);
      setSoomgoImportBanner([...summary.lines, ...checkLines].join('\n'));
      setSoomgoImportFlashKey((k) => k + 1);
      setSoomgoHiredOther(data.hiredOther === true);
      setInitialFormDraft({
        customerName: name,
        nickname: name,
        address: resolveSoomgoAddress(data),
        preferredMoveInCleanYmd: preferredYmd,
        requestMemo,
        roomCount: formatSoomgoCountForCrm(data.roomCount),
        bathroomCount: formatSoomgoCountForCrm(data.bathroomCount),
        balconyCount: formatSoomgoCountForCrm(data.balconyCount),
        propertyType: choice.propertyType,
        buildingType: choice.buildingType,
        isOneRoom: choice.isOneRoom,
        oneRoomLoft: null,
        oneRoomSlidingPartition: null,
        structureBalconyNonExpanded: null,
        structurePartitionWall: null,
        structureOutdoorTerrace: null,
        kind: intakeDefaults.kind,
        goldDb: false,
        leadSource: BRIDGE_INQUIRY_LEAD_SOURCE_LABEL.soomgo,
        extractPlatform: 'soomgo',
      });
      setIntakeStructure({
        roomCount: formatSoomgoCountForCrm(data.roomCount),
        bathroomCount: formatSoomgoCountForCrm(data.bathroomCount),
        balconyCount: formatSoomgoCountForCrm(data.balconyCount),
        ...choice,
      });
      setIntakeIdentity({
        customerName: name,
        nickname: name,
        address: (data.region || data.address)?.trim() || '',
      });
    },
    [resetQuotePricingState],
  );

  const handleMisoImport = useCallback(
    (data: MisoExtractPayload) => {
      work.noteLoad('miso');
      intakeOriginRef.current = 'miso';
      if (data.chatId?.trim()) rememberIntakeChat('miso', data.chatId.trim());
      resetQuotePricingState();
      const intakeDefaults = deriveMisoIntakeDefaults(data);
      const name = data.customerName?.trim() || '';
      // 미소 웹은 고객번호(예: 3882923)로 방을 찾으므로 닉네임 칸에는 고객번호를 넣는다
      const misoCustomerNo = /^\d{5,10}$/.test(data.chatId?.trim() ?? '') ? data.chatId!.trim() : '';
      const misoNickname = misoCustomerNo || name;
      const preferredYmd = resolveMisoPreferredDate(data);
      const address = resolveMisoAddress(data);
      const requestMemo = buildMisoRequestMemo(data);
      const summary = summarizeMisoImport(data);
      const choice = matchCrmImportedPropertyChoice(propertyChoiceOptionsRef.current, [
        data.orderDetail?.residenceType,
        data.orderDetail?.serviceTypeDetail,
        data.orderDetail?.roomLayout,
      ]);
      // 미소 「방 개수」는 「거실 + 방 3개 이상」·「방 2개」·「투룸」처럼 온다 — 방 수만 뽑는다(화장실·베란다는 미소에 없음)
      const misoRoomCount = parseMisoRoomCount(data.orderDetail?.roomLayout);

      setContactPhone(data.phone?.trim() ?? '');
      setSafePhone('');
      setContactUnknown(intakeDefaults.contactUnknown);
      setCustomerName(name);
      setPyeong(parseMisoPyeong(data.orderDetail?.areaPyung));
      setMode('new');
      setIntakeKind(intakeDefaults.kind);
      setSoomgoImportBanner(`미소\n${summary.lines.join('\n')}`);
      setSoomgoImportFlashKey((k) => k + 1);
      setInitialFormDraft({
        customerName: name,
        nickname: misoNickname,
        address,
        preferredMoveInCleanYmd: preferredYmd,
        requestMemo,
        roomCount: misoRoomCount,
        bathroomCount: '',
        balconyCount: '',
        propertyType: choice.propertyType,
        buildingType: choice.buildingType,
        isOneRoom: choice.isOneRoom,
        oneRoomLoft: null,
        oneRoomSlidingPartition: null,
        structureBalconyNonExpanded: null,
        structurePartitionWall: null,
        structureOutdoorTerrace: null,
        kind: intakeDefaults.kind,
        goldDb: false,
        leadSource: BRIDGE_INQUIRY_LEAD_SOURCE_LABEL.miso,
        extractPlatform: 'miso',
      });
      setIntakeStructure({
        roomCount: misoRoomCount,
        bathroomCount: '',
        balconyCount: '',
        ...choice,
      });
      setIntakeIdentity({
        customerName: name,
        nickname: misoNickname,
        address,
      });
      showDispatchNotice(misoImportNoticeText(summary));
    },
    [resetQuotePricingState, showDispatchNotice],
  );

  const soomgoBridge = useCrmSoomgoBridge({
    onImport: handleSoomgoImport,
    bridgeManifest: soomgoBridgeManifest,
    onImportPhone: (phoneValue) => {
      if (isCrmSafePhone(phoneValue)) {
        setSafePhone(phoneValue);
        setContactPhone('');
      } else {
        setContactPhone(phoneValue);
        setSafePhone('');
      }
      setContactUnknown(false);
    },
    onDispatchNotice: showDispatchNotice,
    onImportNotice: (data) =>
      showDispatchNotice(
        soomgoImportNoticeText(summarizeSoomgoImport(data), {
          safePhoneSkipped: data.safePhoneSkipped,
          phoneConsultPending: data.phoneConsultPending,
          phoneConsultAction: data.phoneConsultAction,
        }),
      ),
    onChatAlerts: handleSoomgoChatAlerts,
    onChatListSnapshot: handleSoomgoChatListSnapshot,
    pollEnabled: !isMobileApp,
    // 미소 연동 중에는 숨고 방 바뀜으로 접수란을 지키지 않는다(미소 고객 내용이 숨고 창 때문에 지워지지 않게)
    intakeRoomWatch: !misoBarOpen && Boolean(buildCurrentIntakeDraft()),
    isPopup,
    operatingCompanyId: activeOperatingCompanyId,
    refreshManifest,
    soomgoBarOpen,
    brandName: workBrandActive?.displayName ?? null,
    marketerName: crmMarketerName ?? null,
    soomgoAlertDrawerOpen,
    inboxWatchChatIds: soomgoInboxPinnedChatIds,
  });

  const {
    openSoomgo,
    extract,
    callFromChat,
    restartBridge,
    openChatByNickname: openChatByNicknameRaw,
    openChatRoomAndExtract: openChatRoomAndExtractRaw,
    returnToChatList: returnToChatListRaw,
    busy: soomgoBusy,
    busyAction: soomgoBusyAction,
    busyLabel: soomgoBusyLabel,
    status: soomgoStatus,
    preview: soomgoPreview,
    bridgeUp: soomgoBridgeUp,
    error: soomgoError,
    refreshStatus: refreshSoomgoStatus,
    requestBridgeUpdate,
    updateBusy: soomgoUpdateBusy,
  } = soomgoBridge;

  /** 다른 방으로 연 직후만 방 전환 비우기에서 뺀다. 목록으로 나간 것은 비운다. */
  const markSoomgoSelfNav = useCallback((kind: SoomgoSelfNavKind) => {
    soomgoSelfNavRef.current = { until: Date.now() + 12_000, kind };
  }, []);
  const openChatByNickname = useCallback(
    async (...args: Parameters<typeof openChatByNicknameRaw>) => {
      markSoomgoSelfNav('open-room');
      soomgoWebSelfOpenUntilRef.current = Date.now() + 95_000;
      try {
        const opened = await openChatByNicknameRaw(...args);
        const openedChatId = opened?.chatId != null ? String(opened.chatId).trim() : '';
        if (openedChatId) {
          // 찾아서 연 방이 정말 이 고객 방인지는 닉네임으로 가린다(다른 고객 방 번호가 붙지 않게)
          const openedNick = String((opened as { nickname?: string | null } | null)?.nickname ?? '').trim();
          rememberIntakeChat('soomgo', openedChatId, openedNick || SOOMGO_ROOM_NICK_UNVERIFIED);
          if (!openedNick) void verifyIntakeChatNick(openedChatId);
        }
        return opened;
      } finally {
        // 방이 열린 소식(숨고 창 → CRM)이 조금 늦게 올 수 있어 잠깐 더 기다린다
        soomgoWebSelfOpenUntilRef.current = Date.now() + 3_000;
        markSoomgoSelfNav('open-room');
      }
    },
    [markSoomgoSelfNav, openChatByNicknameRaw, rememberIntakeChat, verifyIntakeChatNick],
  );
  const openChatRoomAndExtract = useCallback(
    async (...args: Parameters<typeof openChatRoomAndExtractRaw>) => {
      markSoomgoSelfNav('open-room');
      try {
        return await openChatRoomAndExtractRaw(...args);
      } finally {
        markSoomgoSelfNav('open-room');
      }
    },
    [markSoomgoSelfNav, openChatRoomAndExtractRaw],
  );
  const returnToChatList = useCallback(async () => {
    markSoomgoSelfNav('return-list');
    try {
      return await returnToChatListRaw();
    } finally {
      markSoomgoSelfNav('return-list');
    }
  }, [markSoomgoSelfNav, returnToChatListRaw]);

  useCrmSoomgoRoomLeave({
    // 미소 연동 중에는 뒤에서 켜져 있는 숨고 창의 방 바뀜을 무시한다
    // 크롬 확장 방식은 아래 「숨고 웹」 흐름(미소와 같음)이 방 바뀜을 맡는다
    status: misoBarOpen || soomgoViaExtension ? null : soomgoStatus,
    busy: soomgoBusyAction === 'open' || soomgoBusyAction === 'extract',
    selfNavRef: soomgoSelfNavRef,
    buildDraft: buildCurrentIntakeDraft,
    refreshStatus: refreshSoomgoStatus,
    onRoomSeen: (chatId) => {
      rememberIntakeChat('soomgo', chatId);
      soomgoRoomVisitedRef.current(chatId);
    },
    onLeave: (decision, draft) => {
      resetIntakeFormState(null);
      saveCrmIntakeRecoverDraft(draft);
      setRecoverableDraft(draft);
      setSoomgoLeaveNotice(
        decision === 'clear-list'
          ? '숨고 채팅 목록으로 나와서 접수란을 비웠어요.'
          : '숨고 채팅방이 바뀌어 접수란을 비웠어요.',
      );
    },
  });

  const soomgoPanelBusy = soomgoBusy || soomgoStaleCleanupRunning;
  const soomgoPanelBusyLabel = soomgoStaleCleanupRunning
    ? '오래된 채팅 정리 중…'
    : soomgoBusyLabel;

  // LD플레이어·미소 브릿지는 쓰지 않는다 — 미소 연동은 크롬 확장(미소 웹)으로만. 브릿지는 부르지도 않게 꺼 둠
  const misoBridge = useCrmMisoBridge({
    misoBarOpen: false,
    pollEnabled: false,
    operatingCompanyId: activeOperatingCompanyId,
    onDispatchNotice: showDispatchNotice,
    onImport: handleMisoImport,
  });

  const {
    extract: extractMiso,
    sendMessage: sendMisoMessage,
    busy: misoBusy,
    busyAction: misoBusyAction,
    status: misoStatus,
    bridgeUp: misoBridgeUp,
    refreshStatus: refreshMisoStatus,
    arrange: arrangeMisoWindow,
    sendSequence: sendMisoSteps,
    returnToList: returnMisoToChatList,
    room: misoRoom,
  } = misoBridge;

  // 미소 웹(크롬 확장 「청소비서 미소 연동」)이 깔려 있으면 LD 대신 미소 웹 창으로 일한다
  const misoWeb = useMisoWeb(!isMobileApp && misoPlatformEnabled && misoBarOpen);
  const misoWebMode = !isMobileApp && misoPlatformEnabled && misoBarOpen && misoWeb.available;
  const misoWebRoom = misoWeb.status?.room ?? null;
  const [misoWebBusy, setMisoWebBusy] = useState<'extract' | 'send' | null>(null);
  const misoWebAlerts = useMisoWebAlerts(misoWebMode);
  const misoWebDismiss = misoWebAlerts.dismiss;
  const misoWebRefresh = misoWeb.refresh;

  /** 미소 목록 딱지(B) — 보이는 줄의 고객번호로 청소비서 저장 상태를 묻고 확장에 넘긴다 (번호마다 1분에 한 번) */
  const misoBadgeAskedRef = useRef<Map<string, number>>(new Map());
  const pushMisoBadges = useCallback((records: MisoCustomerRecord[]) => {
    if (!records.length) return;
    const badges: Record<string, { label: string; tone: string; phone?: boolean }> = {};
    for (const r of records) {
      const tone =
        r.status === 'OTHER_COMPANY_HIRED'
          ? 'hired'
          : r.kind === 'inquiry' || r.status === 'RESERVED'
            ? 'contract'
            : r.status === 'FULFILLED' || r.status === 'CONSULT_DONE'
              ? 'done'
              : r.status === 'ABSENT' || r.status === 'ON_HOLD'
                ? 'warn'
                : 'crm';
      badges[r.customerId] = {
        label: r.kind === 'inquiry' ? `예약 · ${r.statusLabel}` : r.status === 'CONSULT_DONE' ? '✓ 상담완료' : r.statusLabel,
        tone,
        // 청소비서에 번호가 저장된 고객 → 미소 목록에 📞
        phone: Boolean(r.customerPhone?.trim()),
      };
    }
    void misoWebRequest<object>('setBadges', { badges }, 5000);
  }, []);
  const refreshMisoBadges = useCallback(
    async (ids: string[], force = false) => {
      const token = getToken();
      if (!token || !activeOperatingCompanyId) return;
      const now = Date.now();
      const asked = misoBadgeAskedRef.current;
      const want = [...new Set(ids.filter((id) => /^\d{5,10}$/.test(id)))].filter(
        (id) => force || now - (asked.get(id) ?? 0) > 60000,
      );
      if (!want.length) return;
      for (const id of want) asked.set(id, now);
      try {
        const res = await lookupMisoCustomers(token, want.slice(0, 50), activeOperatingCompanyId);
        pushMisoBadges(res.customers ?? []);
      } catch {
        /* 딱지는 못 붙여도 일은 계속 */
      }
    },
    [activeOperatingCompanyId, pushMisoBadges],
  );
  useEffect(() => {
    if (!misoWebMode || !misoWebAlerts.rows.length) return;
    void refreshMisoBadges(misoWebAlerts.rows.map((r) => r.customerId));
  }, [misoWebMode, misoWebAlerts.rows, refreshMisoBadges]);
  const [misoWebOpeningId, setMisoWebOpeningId] = useState<string | null>(null);
  const [misoAlertDrawerOpen, setMisoAlertDrawerOpen] = useState(false);

  // 미소(0.7.0~): LD플레이어에서 채팅방을 나가거나 다른 방으로 옮기면 접수란을 비운다(미소 전용 훅)
  useMisoRoomLeave({
    status: misoBarOpen && misoStatus?.bridgeRunning && misoRoom ? misoStatus : null,
    busy: misoBusyAction === 'extract' || misoBusyAction === 'send',
    selfNavRef: misoSelfNavRef,
    buildDraft: buildCurrentIntakeDraft,
    refreshStatus: refreshMisoStatus,
    onRoomSeen: (chatId) => {
      rememberIntakeChat('miso', chatId);
    },
    onLeave: (decision, draft) => {
      resetIntakeFormState(null);
      saveCrmIntakeRecoverDraft(draft);
      setRecoverableDraft(draft);
      setSoomgoLeaveNotice(
        decision === 'clear-list' ? '미소 채팅 목록으로 나와서 접수란을 비웠어요.' : '미소 채팅방이 바뀌어 접수란을 비웠어요.',
      );
    },
  });



  // 미소 바를 열면 숨고처럼 CRM 창을 왼쪽으로 줄이고 LD플레이어를 오른쪽에 붙인다(모니터 하나에 둘 다).
  // ① 미소 바가 켜지는 순간(새로고침 포함) CRM 창을 줄인다 — 연동 프로그램이 꺼져 있어도.
  // ② 연동 프로그램이 켜져 있으면 LD플레이어를 옆에 붙인다. 프로그램이 나중에 켜지면 그때 한 번 더.
  const misoLayoutDoneRef = useRef<{ bar: boolean; bridge: boolean }>({ bar: false, bridge: false });
  const misoWebPlace = misoWeb.place;
  useEffect(() => {
    const done = misoLayoutDoneRef.current;
    if (!misoBarOpen || isMobileApp) {
      done.bar = false;
      done.bridge = false;
      return;
    }
    if (misoWebMode) {
      // 미소 웹: CRM을 줄이고 미소 창(좁은 화면)을 오른쪽에 — LD플레이어는 건드리지 않는다
      if (done.bar) return;
      done.bar = true;
      void misoWebPlace({ resizeCrm: isPopup });
      return;
    }
    if (done.bar && (done.bridge || !misoBridgeUp)) return;
    done.bar = true;
    if (misoBridgeUp) done.bridge = true;
    void arrangeMisoWindow({ resizeCrm: isPopup, quiet: true });
  }, [misoBarOpen, misoBridgeUp, isMobileApp, arrangeMisoWindow, isPopup, misoWebMode, misoWebPlace]);

  const openSoomgoChatForNickname = useCallback(
    async (snapshot: Pick<CrmFollowupApplySnapshot, 'nickname' | 'customerName' | 'address'>) => {
      const label = resolveSoomgoChatSearchLabel(snapshot);
      if (label.length < 2 || !soomgoBarOpen) return null;
      // 미소 고객(닉네임 = 미소 고객번호 숫자)은 숨고에 방이 없다 — 엉뚱한 숨고 방을 열지 않게 찾지 않는다
      if (/^\d{5,10}$/.test(snapshot.nickname?.trim() ?? '')) return null;
      const { nickname, customerName } = resolveSoomgoChatSearchQuery(snapshot);
      return openChatByNickname(
        nickname.length >= 2 ? nickname : customerName,
        snapshot.address,
        customerName,
      );
    },
    [openChatByNickname, soomgoBarOpen],
  );
  openSoomgoChatForNicknameRef.current = openSoomgoChatForNickname;

  /** 미소 고객번호(닉네임)로 청소비서에 저장된 기록 찾기 */
  const findSavedMisoCustomer = useCallback(
    async (customerNo: string) => {
      const token = getToken();
      if (!token || !activeOperatingCompanyId || !/^\d{5,10}$/.test(customerNo)) return null;
      try {
        const r = await fetchTelecrmCustomerLookup(token, { name: customerNo }, activeOperatingCompanyId);
        const inquiry = (r.inquiries ?? []).find((row) => row.nickname?.trim() === customerNo) ?? null;
        const followup = (r.followups ?? []).find((row) => row.nickname?.trim() === customerNo) ?? null;
        if (!inquiry && !followup) return null;
        const statusLabel = followup
          ? ORDER_FOLLOWUP_STATUS_LABEL[followup.status as OrderFollowupStatus] ?? followup.status
          : '접수됨';
        return { inquiry, followup, statusLabel };
      } catch {
        return null;
      }
    },
    [activeOperatingCompanyId],
  );

  const [misoSavedSearch, setMisoSavedSearch] = useState<{ key: number; text: string } | null>(null);
  /** 숨고 기존 고객 — 저장된 번호로 다시 찾게(이름이 겹쳐도 한 사람으로) */
  const [soomgoPhoneSearch, setSoomgoPhoneSearch] = useState<{ key: number; phone: string } | null>(null);
  /** 지금 접수란에 불러온 미소 고객이 「다른 업체 고용」 안내가 있는 고객인지 (전화 걸기 전 확인용) */
  const [misoHiredCustomerNo, setMisoHiredCustomerNo] = useState<string | null>(null);
  const lastMisoAutoRef = useRef<{ id: string; at: number } | null>(null);

  /**
   * 미소 웹 정보 갖고오기.
   * - 청소비서에 저장된 고객(닉네임 = 미소 고객번호)이면 저장된 내용을 불러온다(기존 고객).
   * - 처음 보는 고객이면 미소 정보로 새 접수란을 채운다.
   */
  const extractFromMisoWeb = useCallback(
    async (opts?: { auto?: boolean }) => {
      setMisoWebBusy('extract');
      try {
        const data = await misoWebExtract();
        if (!data.ok) {
          if (!opts?.auto) showDispatchNotice(data.error ?? '미소 정보 가져오기에 실패했습니다.');
          return null;
        }
        const customerNo = data.chatId?.trim() ?? '';
        const notice = (data as { platformNotice?: { hired?: boolean; contract?: boolean; text?: string } }).platformNotice;
        setMisoHiredCustomerNo(notice?.hired ? customerNo : null);
        let noticeText = notice?.hired ? ' · 미소: 다른 업체 고용' : notice?.contract ? ' · 미소: 계약 확정' : '';
        // 저장 기록 찾기와 「다른 업체 고용」 자동 변경을 동시에 (차례로 하면 느림)
        const token = getToken();
        const hiredPromise =
          notice?.hired && /^\d{5,10}$/.test(customerNo) && activeOperatingCompanyId && token
            ? applyMisoPlatformStatus(
                token,
                customerNo,
                { status: 'OTHER_COMPANY_HIRED', noticeText: notice.text?.slice(0, 200) },
                activeOperatingCompanyId,
              ).then(
                (r) => {
                  if (r.changed) noticeText = ' · 미소 안내로 「다른업체고용」으로 바꿨습니다';
                  else if (r.conflict) noticeText = ' · 미소엔 다른 업체 고용으로 나오지만 입금·예약된 기록이라 그대로 두었습니다. 확인해 주세요';
                  pushMisoBadges(r.records ?? []);
                },
                () => {
                  noticeText = ' · 미소: 다른 업체 고용 (상태 자동 변경 실패)';
                },
              )
            : Promise.resolve();
        const [saved] = await Promise.all([findSavedMisoCustomer(customerNo), hiredPromise]);
        if (saved) {
          work.noteLoad('miso');
          rememberIntakeChat('miso', customerNo);
          intakeOriginRef.current = 'miso';
          resetQuotePricingState();
          setMode('existing');
          setMisoSavedSearch({ key: Date.now(), text: customerNo });
          const phoneNote =
            data.phone && !(saved.followup?.customerPhone || saved.inquiry?.customerPhone)
              ? ` · 미소에 전화번호가 새로 보입니다 (${data.phone})`
              : '';
          markIntakeClean();
          showDispatchNotice(`청소비서에 저장된 고객입니다 (${saved.statusLabel})${noticeText}${phoneNote}`);
          return data;
        }
        handleMisoImport(data);
        captureMisoQuickSchedule(activeOperatingCompanyId, data);
        showDispatchNotice(
          (data.phoneAvailable && data.phone
            ? '미소에서 고객 정보를 가져왔습니다.'
            : `미소에서 고객 정보를 가져왔습니다. (${data.phoneNote?.trim() || '전화번호가 표시되지 않았습니다.'})`) + noticeText,
        );
        return data;
      } finally {
        setMisoWebBusy(null);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- work 는 렌더마다 새로 만들어지는 기록 도우미
    [activeOperatingCompanyId, findSavedMisoCustomer, handleMisoImport, pushMisoBadges, resetQuotePricingState, showDispatchNotice],
  );

  /** 미소 창에서 방이 열리면 자동으로 정보 갖고오기 (같은 방은 20초 안에 다시 안 함) */
  const autoExtractMisoRoom = useCallback(
    (customerId: string) => {
      if (!customerId) return;
      const last = lastMisoAutoRef.current;
      if (last && last.id === customerId && Date.now() - last.at < 20000) return;
      lastMisoAutoRef.current = { id: customerId, at: Date.now() };
      void extractFromMisoWeb({ auto: true });
    },
    [extractFromMisoWeb],
  );

  /**
   * 미소 창에서 방을 나오거나 다른 방으로 바뀌면 — 접수란에 내용이 있으면 「저장할까요?」를 묻고,
   * 네: 저장(저장 단추와 같음) 뒤 비움 / 아니오: 되살리기로 남기고 비움. 다음 방이 있으면 이어서 정보 갖고오기.
   */
  const [misoLeaveAsk, setMisoLeaveAsk] = useState<{ nextId: string | null } | null>(null);
  const [misoScanOpen, setMisoScanOpen] = useState(false);
  /** 스캔 중에는 미소 방이 차례로 열리므로 자동 정보 갖고오기·저장 질문을 쉬게 한다 */
  const misoScanningRef = useRef(false);
  const misoWebRoomIdRef = useRef<string>('');
  const misoAfterSaveNextRef = useRef<string | null | undefined>(undefined);
  const intakeHasContent = useCallback(() => {
    const d = buildCurrentIntakeDraft();
    if (!d) return false;
    return Boolean(
      d.contactPhone?.trim() || d.safePhone?.trim() || d.customerName?.trim() || d.nickname?.trim() || d.address?.trim() || d.requestMemo?.trim(),
    );
  }, [buildCurrentIntakeDraft]);
  const clearIntakeForMiso = useCallback(
    (notice: string) => {
      const draft = buildCurrentIntakeDraft();
      resetIntakeFormState(null);
      // 따로 안내 창은 띄우지 않는다(표마왕 요청). 지운 내용은 접수란의 「이전 입력 복구」로 되살릴 수 있게만 남긴다.
      void notice;
      if (draft) {
        saveCrmIntakeRecoverDraft(draft);
        setRecoverableDraft(draft);
      }
    },
    [buildCurrentIntakeDraft, resetIntakeFormState],
  );
  const handleMisoWebRoomChange = useCallback(
    (nextId: string | null) => {
      const prev = misoWebRoomIdRef.current;
      misoWebRoomIdRef.current = nextId ?? '';
      if (misoScanningRef.current) return;
      if (prev === (nextId ?? '')) return;
      if (Date.now() < misoWebSelfOpenUntilRef.current) {
        // CRM 이 불러온 고객의 미소 방으로 옮기는 중 — 지나가는 방 바뀜은 묻지 않는다
        if (nextId && nextId === (lastIntakeChatIdRef.current ?? '')) misoWebSelfOpenUntilRef.current = 0;
        return;
      }
      // 접수란에 「지금 들어간 방이 아닌」 고객 내용이 남아 있으면 먼저 저장 여부를 묻는다.
      // (목록으로 나왔을 때 = 다음 방 없음, 다른 방으로 바로 들어갔을 때 = 다음 방 있음)
      const loadedNo = lastIntakeChatIdRef.current ?? '';
      if (intakeHasContent() && loadedNo !== (nextId ?? '')) {
        if (intakeIsCleanSaved()) {
          // 저장된 그대로면 묻지 않고 비운 뒤 다음 방으로
          clearIntakeForMiso('');
          if (nextId) {
            lastMisoAutoRef.current = null;
            autoExtractMisoRoom(nextId);
          }
          return;
        }
        setMisoLeaveAsk({ nextId }); // 묻는 중에 방이 또 바뀌면 마지막 방을 기준으로
        return;
      }
      if (nextId) autoExtractMisoRoom(nextId);
    },
    [autoExtractMisoRoom, intakeHasContent, intakeIsCleanSaved, clearIntakeForMiso],
  );
  // 미소 새 방 자동 메시지(크롬 확장) — 목록에 있고 접수란이 비었을 때만 새 문의 방에 설정 문구를 한 번 보낸다
  const misoIntakeEmpty =
    !contactPhone.trim() &&
    !safePhone.trim() &&
    !intakeIdentity.customerName.trim() &&
    !intakeIdentity.nickname.trim() &&
    !intakeIdentity.address.trim();
  const misoWebAutoSend = useMisoWebNewRoomAutoSend({
    enabled: misoWebMode,
    operatingCompanyId: activeOperatingCompanyId,
    alerts: misoWebAlerts.alerts,
    idle:
      misoWebMode &&
      Boolean(misoWeb.status?.ok) &&
      !misoWebRoom &&
      misoWebBusy == null &&
      !misoLeaveAsk &&
      !misoScanOpen &&
      misoIntakeEmpty,
    pauseRef: misoScanningRef,
    notify: showDispatchNotice,
  });

  // CRM을 연 순간 이미 열려 있던 방은 한 번만 기억한다(그 뒤로는 미소 창이 알려 주는 방 바뀜만 따른다)
  const misoWebRoomSeededRef = useRef(false);
  useEffect(() => {
    if (misoWebRoomSeededRef.current || !misoWeb.status?.ok) return;
    misoWebRoomSeededRef.current = true;
    const id = misoWebRoom?.customerId ?? '';
    if (id && !misoWebRoomIdRef.current) misoWebRoomIdRef.current = id;
  }, [misoWeb.status, misoWebRoom?.customerId]);

  // 미소 연동을 끄면 미소 쪽 기억을 비운다 — 숨고로 넘어간 뒤 「저장할까요?」 창이 남거나, 다시 켰을 때 옛 방 기준으로 묻지 않게
  const misoBarWasOpenRef = useRef(misoBarOpen);
  useEffect(() => {
    const was = misoBarWasOpenRef.current;
    misoBarWasOpenRef.current = misoBarOpen;
    if (!was || misoBarOpen) return;
    setMisoLeaveAsk(null);
    setMisoScanOpen(false);
    setMisoHiredCustomerNo(null);
    misoScanningRef.current = false;
    misoWebRoomIdRef.current = '';
    misoWebRoomSeededRef.current = false;
    misoAfterSaveNextRef.current = undefined;
    lastMisoAutoRef.current = null;
  }, [misoBarOpen]);

  // 숨고 연동을 켤 때 접수란에 미소 고객 내용이 남아 있으면 비운다 — 미소 고객번호로 숨고 방을 찾거나 섞이지 않게.
  // 지운 내용은 「이전 입력 복구」로 되살릴 수 있다.
  const soomgoBarWasOpenRef = useRef(soomgoBarOpen);
  useEffect(() => {
    const was = soomgoBarWasOpenRef.current;
    soomgoBarWasOpenRef.current = soomgoBarOpen;
    if (was || !soomgoBarOpen || intakeOriginRef.current !== 'miso') return;
    if (intakeHasContent()) {
      clearIntakeForMiso('');
      showDispatchNotice('숨고 연동으로 바꿔 미소 고객 내용을 접수란에서 비웠어요. 「이전 입력 복구」로 되살릴 수 있어요.');
    } else {
      intakeOriginRef.current = null;
    }
  }, [soomgoBarOpen, intakeHasContent, clearIntakeForMiso, showDispatchNotice]);

  // ── 숨고 크롬 확장 방식: 미소 웹과 같은 흐름 ──
  // 방에 들어가면 정보 갖고오기(저장된 고객이면 기존 고객으로 찾기), 방을 나오거나 바뀌면 「저장할까요?」 후 비우기
  const soomgoWebMode = soomgoViaExtension && soomgoBarOpen && !misoBarOpen;
  const [soomgoWebBusy, setSoomgoWebBusy] = useState(false);
  const soomgoWebRoomRef = useRef('');
  const lastSoomgoAutoRef = useRef<{ id: string; at: number } | null>(null);
  const soomgoAfterSaveNextRef = useRef<string | null | undefined>(undefined);
  const [soomgoLeaveAsk, setSoomgoLeaveAsk] = useState<{ nextId: string | null } | null>(null);

  const extractFromSoomgoWeb = useCallback(async () => {
    setSoomgoWebBusy(true);
    try {
      // 1) 빠른 읽기(창을 열지 않음)로 방 번호·이름만 → 저장된 고객이면 숨고 요청서를 열지 않고 바로 불러온다
      const pk = await soomgoExtRequest('peek', {}, 15000).catch(() => null);
      const pkOk = Boolean(pk?.ok);
      // 예전 확장(빠른 읽기 없음)이면 전체 읽기를 먼저 하고 그 결과로 찾는다
      let full: Awaited<ReturnType<typeof soomgoExtRequest>> | null = null;
      if (!pkOk && pk?.code !== 'NOT_IN_ROOM' && pk?.code !== 'WRONG_ACCOUNT') {
        full = await soomgoExtRequest('extract', { noPhoneConsult: true }, 120000);
      }
      const src = pkOk ? pk : full?.ok ? full : null;
      const chatId = String(src?.chatId || '').trim();
      const nickname = String(src?.nickname ?? src?.customerName ?? '').trim();
      const peekMobile = String((pkOk && pk?.mobilePhone) || '').trim();
      const token = getToken();
      let saved: Awaited<ReturnType<typeof lookupSoomgoCustomers>>['customers'][number] | null = null;
      if (token && chatId && nickname.length >= 2) {
        try {
          const res = await lookupSoomgoCustomers(token, [{ chatId, nickname, region: null }], activeOperatingCompanyId);
          saved = res.customers.find((c) => c.chatId === chatId) ?? null;
        } catch {
          /* 못 찾으면 새 고객으로 */
        }
      }
      if (saved) {
        const phoneNote = peekMobile && !saved.customerPhone ? ` · 숨고에 전화번호가 새로 보입니다 (${peekMobile})` : '';
        const savedNotice = `청소비서에 저장된 고객입니다 (${saved.kind === 'inquiry' ? '예약 · ' : ''}${saved.statusLabel})${phoneNote}`;
        // 저장된 기록을 직접 찾아 — 부재·보류면 그 기록을, 예약이면 그 번호로 불러온다(연락처·저장 단추가 보이게)
        let hit: Awaited<ReturnType<typeof fetchTelecrmCustomerLookup>> | null = null;
        if (token) {
          try {
            hit = await fetchTelecrmCustomerLookup(token, { name: nickname }, activeOperatingCompanyId);
          } catch {
            hit = null;
          }
        }
        const same = (v: string | null | undefined) => (v ?? '').trim() === nickname;
        const fu = hit?.followups?.find((f) => same(f.nickname)) ?? hit?.followups?.find((f) => same(f.customerName)) ?? null;
        const inq = hit?.inquiries?.find((i) => same(i.nickname)) ?? hit?.inquiries?.find((i) => same(i.customerName)) ?? null;
        // 숨고 확인이 찾은 부재·보류 줄을 id 로 바로 불러온다 — 이름 검색은 동명이인·번호 없는 줄을 못 찾는다
        let snapById: CrmFollowupApplySnapshot | null = null;
        if (saved.kind === 'followup' && saved.id && token) {
          try {
            snapById = crmFollowupApplyFromItem((await fetchOrderFollowup(token, saved.id)).item);
          } catch {
            snapById = null;
          }
        }
        const snapFound = snapById ?? (fu ? crmFollowupApplyFromLookupRow(fu) : null);
        if (saved.kind === 'followup' && snapFound) {
          const snap = snapFound;
          applyFollowupFieldsRef.current(snap, { notice: savedNotice });
          rememberIntakeChat('soomgo', chatId, nickname || null);
          intakeOriginRef.current = 'soomgo';
          // 저장된 기록에 방·화장실·베란다·평수·주소 등이 비어 있으면 숨고 요청서에서 마저 채운다(저장된 값은 그대로)
          const needsMore = !snap.roomCount.trim() || !snap.bathroomCount.trim() || !snap.pyeong.trim() || !snap.address.trim();
          if (needsMore) {
            const full = await soomgoExtRequest('extract', { noPhoneConsult: true, noSafePhone: true }, 120000);
            if (full?.ok && String(full.chatId ?? '') === chatId && lastIntakeChatIdRef.current === chatId) {
              const { ok: _ok2, ...rest2 } = full;
              void _ok2;
              followupSoomgoMergeRef.current = snap;
              handleSoomgoImport(rest2 as unknown as SoomgoExtractedChat);
            }
          }
          return;
        }
        work.noteLoad('soomgo');
        rememberIntakeChat('soomgo', chatId, nickname || null);
        intakeOriginRef.current = 'soomgo';
        resetQuotePricingState();
        setMode('existing');
        let inqPhone = (inq?.customerPhone || inq?.customerPhone2 || '').trim();
        // 이름으로 못 찾았어도(발주서에는 실명, 숨고에는 닉네임) 찾은 접수를 번호로 바로 불러온다
        if (inqPhone.replace(/\D/g, '').length < 8 && saved.kind === 'inquiry' && saved.id && token) {
          try {
            const full = (await getInquiry(token, saved.id)) as { customerPhone?: unknown; customerPhone2?: unknown };
            const pick = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
            inqPhone = pick(full.customerPhone) || pick(full.customerPhone2);
          } catch {
            /* 못 읽으면 예전처럼 이름으로 찾는다 */
          }
        }
        if (inqPhone.replace(/\D/g, '').length >= 8) {
          setContactPhone(inqPhone);
          setSafePhone('');
          setSoomgoPhoneSearch({ key: Date.now(), phone: inqPhone });
        } else {
          setMisoSavedSearch({ key: Date.now(), text: nickname });
        }
        markIntakeClean();
        showDispatchNotice(savedNotice);
        return;
      }
      // 2) 처음 보는 고객만 요청서·안심번호까지 읽는다. 저절로 가져올 때는 「전화상담 요청」을 보내지 않는다(고객에게 가는 일이라 상담사가 직접)
      const r = full ?? (pkOk ? await soomgoExtRequest('extract', { noPhoneConsult: true }, 120000) : pk);
      if (!r?.ok) {
        showDispatchNotice(r?.error ?? '숨고 정보 가져오기에 실패했습니다.');
        return;
      }
      const { ok: _ok, ...rest } = r;
      void _ok;
      const data = rest as unknown as SoomgoExtractedChat;
      handleSoomgoImport(data);
      showDispatchNotice(
        soomgoImportNoticeText(summarizeSoomgoImport(data), {
          safePhoneSkipped: data.safePhoneSkipped,
          phoneConsultPending: data.phoneConsultPending,
          phoneConsultAction: data.phoneConsultAction,
        }),
      );
    } finally {
      setSoomgoWebBusy(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- work 는 렌더마다 새로 만들어지는 기록 도우미
  }, [activeOperatingCompanyId, handleSoomgoImport, resetQuotePricingState, showDispatchNotice]);

  /** 숨고 창에서 방이 열리면 저절로 정보 갖고오기 (같은 방은 20초 안에 다시 안 함) */
  const autoExtractSoomgoRoom = useCallback(
    (chatId: string) => {
      if (!chatId) return;
      const last = lastSoomgoAutoRef.current;
      if (last && last.id === chatId && Date.now() - last.at < 20000) return;
      lastSoomgoAutoRef.current = { id: chatId, at: Date.now() };
      void extractFromSoomgoWeb();
    },
    [extractFromSoomgoWeb],
  );

  const handleSoomgoWebRoomChange = useCallback(
    (nextId: string | null) => {
      const prev = soomgoWebRoomRef.current;
      soomgoWebRoomRef.current = nextId ?? '';
      if (prev === (nextId ?? '')) return;
      if (nextId) soomgoRoomVisitedRef.current(nextId);
      if (Date.now() < soomgoWebSelfOpenUntilRef.current) {
        // CRM 이 불러온 고객 방으로 옮기는 중 — 목록을 거쳐 가도 묻지 않고, 도착한 방을 이 고객 방으로 기억한다
        // 도착한 방의 닉네임이 접수란 고객과 같을 때만 그 방 번호를 이 고객 것으로 쓴다
        if (nextId) {
          rememberIntakeChat('soomgo', nextId, SOOMGO_ROOM_NICK_UNVERIFIED);
          void verifyIntakeChatNick(nextId);
        }
        return;
      }
      const loaded = lastIntakeChatIdRef.current ?? '';
      if (intakeHasContent() && loaded !== (nextId ?? '')) {
        // 이미 저장된 고객이고 고친 것이 없으면 묻지 않고 비운 뒤 다음 방으로(이전 입력 복구로는 되살릴 수 있음)
        if (intakeIsCleanSaved()) {
          clearIntakeForMiso('');
          if (nextId) {
            lastSoomgoAutoRef.current = null;
            autoExtractSoomgoRoom(nextId);
          }
          return;
        }
        setSoomgoLeaveAsk({ nextId });
        return;
      }
      if (nextId) autoExtractSoomgoRoom(nextId);
    },
    [autoExtractSoomgoRoom, intakeHasContent, clearIntakeForMiso, intakeIsCleanSaved, rememberIntakeChat, verifyIntakeChatNick],
  );

  // 숨고 연동을 켠 순간 이미 열려 있던 방은 기억만 한다(그 뒤 방 바뀜만 따른다)
  useEffect(() => {
    if (!soomgoWebMode) {
      soomgoWebRoomRef.current = '';
      setSoomgoLeaveAsk(null);
      return;
    }
    if (!soomgoWebRoomRef.current && soomgoStatus?.chatId) soomgoWebRoomRef.current = String(soomgoStatus.chatId);
  }, [soomgoWebMode, soomgoStatus?.chatId]);

  useEffect(() => {
    if (!soomgoWebMode) return;
    const onMessage = (e: MessageEvent) => {
      if (e.source !== window || e.origin !== window.location.origin) return;
      const d = e.data as { __cbSoomgo?: string; event?: { type?: string; chatId?: string | null } } | null;
      if (!d || d.__cbSoomgo !== 'event' || d.event?.type !== 'room') return;
      handleSoomgoWebRoomChange(d.event.chatId ? String(d.event.chatId) : null);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [soomgoWebMode, handleSoomgoWebRoomChange]);

  const answerSoomgoLeave = useCallback(
    (save: boolean) => {
      const ask = soomgoLeaveAsk;
      setSoomgoLeaveAsk(null);
      if (!ask) return;
      if (save) {
        const btn = document.querySelector<HTMLButtonElement>('[data-crm-intake-save]');
        if (btn && !btn.disabled) {
          soomgoAfterSaveNextRef.current = ask.nextId;
          btn.click();
          return;
        }
        showDispatchNotice('지금은 저장할 수 없습니다. 접수란을 확인해 주세요.');
        return;
      }
      clearIntakeForMiso(ask.nextId ? '숨고 방이 바뀌어 접수란을 비웠어요.' : '숨고 채팅 목록으로 나와서 접수란을 비웠어요.');
      if (ask.nextId) {
        lastSoomgoAutoRef.current = null;
        autoExtractSoomgoRoom(ask.nextId);
      }
    },
    [soomgoLeaveAsk, clearIntakeForMiso, autoExtractSoomgoRoom, showDispatchNotice],
  );

  const answerMisoLeave = useCallback(
    (save: boolean) => {
      const ask = misoLeaveAsk;
      setMisoLeaveAsk(null);
      if (!ask) return;
      if (save) {
        const btn = document.querySelector<HTMLButtonElement>('[data-crm-intake-save]');
        if (btn && !btn.disabled) {
          misoAfterSaveNextRef.current = ask.nextId;
          btn.click();
          return;
        }
        showDispatchNotice('지금은 저장할 수 없습니다. 접수란을 확인해 주세요.');
        return;
      }
      clearIntakeForMiso(ask.nextId ? '미소 방이 바뀌어 접수란을 비웠어요.' : '미소 채팅 목록으로 나와서 접수란을 비웠어요.');
      if (ask.nextId) {
        lastMisoAutoRef.current = null;
        autoExtractMisoRoom(ask.nextId);
      }
    },
    [misoLeaveAsk, clearIntakeForMiso, autoExtractMisoRoom, showDispatchNotice],
  );

  useEffect(() => {
    if (!misoWebMode) return;
    const onMessage = (e: MessageEvent) => {
      if (e.source !== window || e.origin !== window.location.origin) return;
      const d = e.data as { __cbMiso?: string; event?: { type?: string; room?: { customerId?: string } | null } } | null;
      if (!d || d.__cbMiso !== 'event' || d.event?.type !== 'room') return;
      const id = d.event.room?.customerId?.trim() || null;
      void misoWebRefresh();
      handleMisoWebRoomChange(id);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [misoWebMode, handleMisoWebRoomChange, misoWebRefresh]);

  // 숨고·미소 채팅창 맨 위 「✓ 상담완료」 — 확장이 알려 주면 이 CRM(로그인·작업 브랜드)이 저장한다.
  // CRM 창이 여러 개면 한 창만 저장하도록 5초 잠금을 둔다.
  const refreshMisoBadgesRef = useRef(refreshMisoBadges);
  refreshMisoBadgesRef.current = refreshMisoBadges;
  useEffect(() => {
    if (isMobileApp) return;
    const onMessage = (e: MessageEvent) => {
      if (e.source !== window || e.origin !== window.location.origin) return;
      const d = e.data as {
        __cbSoomgo?: string;
        __cbMiso?: string;
        event?: { type?: string; chatId?: string; nickname?: string; customerId?: string; name?: string; undo?: boolean };
      } | null;
      if (!d || d.event?.type !== 'consultDone') return;
      const platform = d.__cbSoomgo === 'event' ? 'soomgo' : d.__cbMiso === 'event' ? 'miso' : null;
      if (!platform) return;
      const chatId = String((platform === 'soomgo' ? d.event.chatId : d.event.customerId) ?? '').replace(/\D/g, '');
      if (!chatId) return;
      const lockKey = `crm.consultDoneLock.${platform}.${chatId}`;
      try {
        const at = Number(window.localStorage.getItem(lockKey) || 0);
        if (Date.now() - at < 5000) return;
        window.localStorage.setItem(lockKey, String(Date.now()));
      } catch {
        /* 잠금 못 쓰면 그냥 저장 */
      }
      const token = getToken();
      if (!token) return;
      const undo = d.event.undo === true;
      void (async () => {
        try {
          const r = await setChatConsultDone(
            token,
            {
              platform,
              chatId,
              nickname: platform === 'soomgo' ? d.event?.nickname ?? '' : chatId,
              customerName: platform === 'miso' ? d.event?.name ?? undefined : d.event?.nickname ?? undefined,
              undo,
            },
            activeOperatingCompanyId,
          );
          if (platform === 'soomgo') {
            await soomgoExtRequest('consultDoneMark', { chatId, done: r.done }, 8000).catch(() => null);
          } else {
            await refreshMisoBadgesRef.current([chatId], true);
          }
          const who = platform === 'soomgo' ? d.event?.nickname || '고객' : d.event?.name || `미소 ${chatId}`;
          showDispatchNotice(
            undo
              ? `${who} — 상담완료를 되돌렸어요.`
              : `${who} — 상담완료로 정리했어요${r.created ? '(부재·보류에 새로 저장)' : ''}. 부재·보류 목록에서 빠집니다.`,
          );
        } catch (err) {
          showDispatchNotice(err instanceof Error ? err.message : '상담완료로 바꾸지 못했어요.');
        }
      })();
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [activeOperatingCompanyId, isMobileApp, showDispatchNotice]);

  // 주소로 미소 방 바로 열기 — /crm?miso=고객번호 (오토봇 텔레그램 「CRM에서 채팅방 열기」)
  const misoRoomLink = useMisoRoomLink({
    enabled: !isMobileApp && misoPlatformEnabled,
    misoWebMode,
    extensionAvailable: misoWeb.available,
    openMisoBar: () => {
      if (!misoBarOpen) {
        setIntegrationBar('miso');
        void refreshMisoStatus();
      }
    },
    notify: showDispatchNotice,
  });
  const openMisoRoom = misoRoomLink.openRoom;
  openMisoRoomRef.current = openMisoRoom;

  /** 알림의 「바로 열기」 — 미소 창에서 그 고객 방을 연다. 정보 갖고오기는 상담사가 누른다. */
  const openMisoWebAlert = useCallback(
    async (alert: MisoWebAlert) => {
      setMisoWebOpeningId(alert.customerId);
      try {
        const res = await misoWebOpenRoom(alert.customerId);
        if (!res.ok) {
          showDispatchNotice(res.error ?? '미소 창에서 방을 열지 못했습니다.');
          return;
        }
        misoWebDismiss([alert.customerId]);
        await misoWebRefresh();
        showDispatchNotice(`${alert.title} 방을 열었습니다. 정보를 가져오는 중…`);
      } finally {
        setMisoWebOpeningId(null);
      }
    },
    [misoWebRefresh, misoWebDismiss, showDispatchNotice],
  );

  /** 미소 웹 창의 열린 방으로 글·사진 보내기 */
  /** 숨고 자동 안내(접수 저장·통화) — 숨고 연동 중(미소 작업 아님)일 때, 숨고에서 불러온 그 방에만 */
  const soomgoAutoTarget = useCallback(
    () => ({
      enabled: soomgoBarOpen && !misoBarOpen,
      expectedChatId: soomgoBarOpen && !misoBarOpen ? lastIntakeChatIdRef.current?.trim() || null : null,
    }),
    [soomgoBarOpen, misoBarOpen],
  );

  const sendMisoWebSteps = useCallback(
    async (steps: MisoSendStep[]) => {
      const room = (await misoWeb.refresh())?.room ?? null;
      if (!room) {
        showDispatchNotice('미소 창에서 보낼 고객 채팅방을 먼저 열어 주세요.');
        return false;
      }
      setMisoWebBusy('send');
      try {
        const res = await misoWebSendSteps(room.customerId, steps);
        if (!res.ok) {
          showDispatchNotice(
            res.sent > 0 ? `${res.sent}개 보낸 뒤 멈췄습니다. ${res.error ?? ''}`.trim() : res.error ?? '보내지 못했습니다.',
          );
          return false;
        }
        showDispatchNotice(`미소로 보냈습니다. (${res.sent}개)`);
        return true;
      } finally {
        setMisoWebBusy(null);
      }
    },
    [misoWeb, showDispatchNotice],
  );

  const extractFromBridge = useCallback(async () => {
    if (misoBarOpen && misoWebMode) {
      await extractFromMisoWeb();
      return;
    }
    if (misoBarOpen) {
      const miso = await refreshMisoStatus();
      if (isMisoBridgeReachable(miso)) {
        await extractMiso();
        return;
      }
      showDispatchNotice('PC에서 「청소비서 미소 연동」을 켠 뒤 「다시 확인」을 눌러 주세요.');
      return;
    }
    if (soomgoBarOpen) {
      const s = await refreshSoomgoStatus({ lite: true });
      if (isSoomgoBridgeUseBlocked(s, soomgoBridgeManifest)) {
        showDispatchNotice(soomgoBridgeOutdatedMessage(s, soomgoBridgeManifest));
        return;
      }
      if (isSoomgoBridgeReachable(s)) {
        const nick = intakeIdentity.nickname.trim();
        const customerName = intakeIdentity.customerName.trim();
        // 미소에서 불러온 고객(닉네임 = 미소 고객번호)으로는 숨고 방을 찾지 않는다
        if (intakeOriginRef.current !== 'miso' && (nick.length >= 2 || customerName.length >= 2)) {
          await openSoomgoChatForNickname({
            nickname: intakeIdentity.nickname,
            customerName: intakeIdentity.customerName,
            address: intakeIdentity.address,
          });
        }
        await extract();
        return;
      }
      showDispatchNotice(SOOMGO_BRIDGE_NOT_RUNNING_MESSAGE);
      return;
    }
    showDispatchNotice('GNB에서 「미소 연동」 또는 「숨고 연동」을 켠 뒤 정보 갖고오기를 눌러 주세요.');
  }, [
    extract,
    extractMiso,
    extractFromMisoWeb,
    misoWebMode,
    intakeIdentity.nickname,
    intakeIdentity.customerName,
    intakeIdentity.address,
    misoBarOpen,
    openSoomgoChatForNickname,
    refreshMisoStatus,
    refreshSoomgoStatus,
    showDispatchNotice,
    soomgoBarOpen,
    soomgoBridgeManifest,
  ]);

  const bridgeExtractBusy =
    misoBusyAction === 'extract' || soomgoBusyAction === 'extract' || misoWebBusy === 'extract';

  const importSoomgoForAiSummary = useCallback(async () => {
    if (!soomgoBarOpen) {
      showDispatchNotice('숨고 연동을 켠 뒤 AI 정리를 사용해 주세요.');
      return false;
    }
    const s = await refreshSoomgoStatus({ lite: true });
    if (isSoomgoBridgeUseBlocked(s, soomgoBridgeManifest)) {
      showDispatchNotice(soomgoBridgeOutdatedMessage(s, soomgoBridgeManifest));
      return false;
    }
    if (!isSoomgoBridgeReachable(s)) {
      showDispatchNotice(SOOMGO_BRIDGE_NOT_RUNNING_MESSAGE);
      return false;
    }
    const nick = intakeIdentity.nickname.trim();
    const customerName = intakeIdentity.customerName.trim();
    if (intakeOriginRef.current !== 'miso' && (nick.length >= 2 || customerName.length >= 2)) {
      await openSoomgoChatForNickname({
        nickname: intakeIdentity.nickname,
        customerName: intakeIdentity.customerName,
        address: intakeIdentity.address,
      });
    }
    const data = await extract();
    return data != null;
  }, [
    extract,
    intakeIdentity.nickname,
    intakeIdentity.customerName,
    intakeIdentity.address,
    openSoomgoChatForNickname,
    refreshSoomgoStatus,
    showDispatchNotice,
    soomgoBarOpen,
    soomgoBridgeManifest,
  ]);

  const soomgoUpdateNoticeVisible = useMemo(
    () => isSoomgoBridgeUpdateNoticeVisible(soomgoStatus, soomgoBridgeManifest),
    [soomgoStatus, soomgoBridgeManifest],
  );

  const handleRefreshSoomgoInbox = useCallback(async () => {
    setSoomgoInboxRefreshing(true);
    try {
      await refreshManifest();
      await refreshSoomgoStatus();
    } finally {
      setSoomgoInboxRefreshing(false);
    }
  }, [refreshManifest, refreshSoomgoStatus]);

  const handleDismissSoomgoInbox = useCallback(
    (chatIds: string[], options?: { refresh?: boolean }) => {
      setSoomgoInboxItems((prev) => {
        const { items: next, dismissals: nextDismissals } = dismissSoomgoInboxItems(
          prev,
          chatIds,
          soomgoInboxDismissals,
        );
        setSoomgoInboxDismissals(nextDismissals);
        if (authUserId) {
          saveSoomgoChatInbox(authUserId, workBrandSlug, next);
          saveSoomgoInboxDismissals(authUserId, workBrandSlug, nextDismissals);
        }
        return next;
      });
      if (options?.refresh !== false) {
        void handleRefreshSoomgoInbox();
      }
    },
    [authUserId, handleRefreshSoomgoInbox, soomgoInboxDismissals, workBrandSlug],
  );

  soomgoRoomVisitedRef.current = (chatId: string) => {
    const id = String(chatId).trim();
    if (!id) return;
    setSoomgoNewChat((cur) => (cur && cur.chatId === id ? null : cur));
    if (soomgoInboxItems.some((row) => row.chatId === id)) handleDismissSoomgoInbox([id], { refresh: false });
  };

  const handleToggleSoomgoInboxPin = useCallback(
    (chatId: string) => {
      setSoomgoInboxItems((prev) => {
        const next = toggleSoomgoInboxPin(prev, chatId);
        if (authUserId) saveSoomgoChatInbox(authUserId, workBrandSlug, next);
        return next;
      });
    },
    [authUserId, workBrandSlug],
  );

  const handleDismissAllSoomgoInbox = useCallback(() => {
    const chatIds = soomgoInboxItems.map((row) => row.chatId);
    handleDismissSoomgoInbox(chatIds);
  }, [handleDismissSoomgoInbox, soomgoInboxItems]);

  const handleOpenSoomgoChatFromInbox = useCallback(
    (chatId: string) => {
      handleDismissSoomgoInbox([chatId], { refresh: false });
      void (async () => {
        try {
          if (soomgoWebMode) {
            // 크롬 확장 방식: 방만 열면 저절로 정보 갖고오기가 이어진다(미소와 같음)
            const r = await soomgoExtRequest('openRoom', { chatId }, 45000);
            if (!r.ok) showDispatchNotice(r.error ?? '숨고 채팅방을 열지 못했습니다.');
            return;
          }
          await openChatRoomAndExtract(chatId);
        } finally {
          await handleRefreshSoomgoInbox();
        }
      })();
    },
    [handleDismissSoomgoInbox, handleRefreshSoomgoInbox, openChatRoomAndExtract, soomgoWebMode, showDispatchNotice],
  );

  /** 고객 갖고오기 목록에서 「열기」 — 방을 열고 접수란에 불러온다(알림함 정리는 건드리지 않음) */
  // 목록을 거치지 않고 연 숨고 고객도 「고객 갖고오기」에서 내 이름으로 잡히게 — 전화·문자·메시지·견적도 그 줄에 남긴다
  useCrmCustomerFetchTouch({
    store: customerFetch,
    operatingCompanyId: activeOperatingCompanyId ?? null,
    enabled: !isMobileApp && soomgoPlatformEnabled,
    chatKey: intakeChatKey,
    getChatId: () => lastIntakeChatIdRef.current,
    onHeld: (name, at) => {
      const time = at ? new Date(at) : null;
      const hhmm = time && !Number.isNaN(time.getTime()) ? ` (${String(time.getHours()).padStart(2, '0')}:${String(time.getMinutes()).padStart(2, '0')})` : '';
      showDispatchNotice(`${shortStaffName(name)} 님이 열어 둔 고객이에요${hhmm}. 고객 갖고오기 「작업 중」을 확인해 주세요.`);
    },
  });

  const handleOpenSoomgoChatFromFetch = useCallback(
    (chatId: string) => {
      void (async () => {
        if (soomgoWebMode) {
          const r = await soomgoExtRequest('openRoom', { chatId }, 45000);
          if (!r.ok) showDispatchNotice(r.error ?? '숨고 채팅방을 열지 못했습니다.');
          return;
        }
        await openChatRoomAndExtract(chatId);
      })();
    },
    [openChatRoomAndExtract, soomgoWebMode, showDispatchNotice],
  );

  // 숨고 모드와 미소 모드는 하나만 — 한쪽을 켜면 다른 쪽 바·메뉴는 숨긴다
  const handleToggleSoomgoBar = useCallback(() => {
    const next = !soomgoBarOpen;
    setIntegrationBar(next ? 'soomgo' : null);
    if (next) void openSoomgo();
    else if (isPopup) fitCrmPopupWindow();
  }, [isPopup, soomgoBarOpen, setIntegrationBar, openSoomgo]);

  const handleToggleMisoBar = useCallback(() => {
    const next = !misoBarOpen;
    setIntegrationBar(next ? 'miso' : null);
    if (next) void refreshMisoStatus();
    else if (isPopup) fitCrmPopupWindow();
  }, [misoBarOpen, setIntegrationBar, refreshMisoStatus, isPopup]);

  /** 미소 바가 열려 있으면 미소 모드(숨고 메뉴 숨김), 숨고 바가 열려 있으면 숨고 모드(미소 메뉴 숨김) */
  const misoModeOn = !isMobileApp && misoPlatformEnabled && misoBarOpen;
  const soomgoModeOn = !isMobileApp && soomgoPlatformEnabled && soomgoBarOpen && !misoModeOn;

  const handleIntakeSaved = useCallback(
    (meta?: CrmIntakeSavedMeta) => {
      clearCrmIntakeDraft();
      setHasUnsavedDraft(false);
      setSessionFollowup(
        meta?.followupId && !meta.freshStart
          ? { id: meta.followupId, name: (formSnapshotRef.current?.customerName ?? '').replace(/\s+/g, '') }
          : null,
      );
      // 미소 고객을 저장했으면 미소 목록 딱지를 바로 새로
      const misoNo = lastIntakeChatIdRef.current ?? '';
      if (misoWebMode && /^\d{5,10}$/.test(misoNo)) window.setTimeout(() => void refreshMisoBadges([misoNo], true), 800);
      setLookupRefreshKey((k) => k + 1);
      setStatsRefreshKey((k) => k + 1);
      // 「저장 후 계속」으로 저장했으면 지금 모양이 저장된 그대로 — 그대로 나가면 다시 묻지 않는다
      if (meta?.freshStart) cleanSigRef.current = null;
      else markIntakeClean();
      if (!meta?.freshStart) return;
      resetIntakeFormState(null);
      // 미소 「저장할까요? → 네」로 저장한 뒤 다음 방이 있으면 이어서 정보 갖고오기
      const misoNext = misoAfterSaveNextRef.current;
      misoAfterSaveNextRef.current = undefined;
      if (misoNext) {
        lastMisoAutoRef.current = null;
        window.setTimeout(() => autoExtractMisoRoom(misoNext), 300);
      } else if (misoWebMode) {
        // 저장해서 접수란을 비웠으면 미소 창도 채팅 목록으로 나온다(방에 머물지 않게)
        void misoWebBackToList();
      }
      const inSoomgoRoom =
        Boolean(soomgoStatus?.bridgeRunning) &&
        (Boolean(soomgoStatus?.inChatRoom) || soomgoStatus?.pageMode === 'chat_room');
      if (misoBarOpen && misoRoom?.pageMode === 'chat_room') {
        misoSelfNavRef.current = { until: Date.now() + 12_000, kind: 'return-list' };
        void returnMisoToChatList();
      }
      const soomgoNext = soomgoAfterSaveNextRef.current;
      soomgoAfterSaveNextRef.current = undefined;
      if (soomgoWebMode && soomgoNext) {
        // 「저장할까요? → 네」로 저장한 뒤 이미 다음 방에 들어와 있으면 이어서 정보 갖고오기
        lastSoomgoAutoRef.current = null;
        window.setTimeout(() => autoExtractSoomgoRoom(soomgoNext), 300);
      } else if (soomgoWebMode && soomgoNext === null) {
        /* 목록으로 나와서 저장한 것 — 숨고 창은 이미 목록 */
      } else if (soomgoBarOpen || (inSoomgoRoom && !misoBarOpen)) {
        void returnToChatList();
        if (soomgoBarOpen) {
          void applyTelecrmSoomgoSplitLayout(arrangeSoomgoBridgeLayout, { resizeCrm: isPopup });
        }
      }
    },
    [isPopup, resetIntakeFormState, returnToChatList, soomgoBarOpen, soomgoStatus, misoBarOpen, misoRoom, returnMisoToChatList, misoWebMode, refreshMisoBadges, autoExtractMisoRoom, soomgoWebMode, autoExtractSoomgoRoom, markIntakeClean],
  );

  const pyeongNum = parseFloat(pyeong.replace(/,/g, ''));
  const estimateWon = useMemo(() => {
    if (!Number.isFinite(pyeongNum) || pyeongNum <= 0 || pricePerPyeong <= 0) return null;
    return computeEstimateTotalFromPyeong(pyeongNum, pricePerPyeong, minimumTotalAmount);
  }, [pyeongNum, pricePerPyeong, minimumTotalAmount]);

  const quotePayload = useMemo(
    () =>
      crmQuotePayloadFromState({
        pyeong,
        pricePerPyeong,
        minimumTotalAmount,
        quoteLines,
        baseEstimateOverrideWon,
      }),
    [pyeong, pricePerPyeong, minimumTotalAmount, quoteLines, baseEstimateOverrideWon],
  );
  const quoteGrandTotal = crmQuoteGrandTotalWon(quotePayload);
  const coachQuote = useMemo(
    () =>
      buildCrmCoachQuote({
        isOneRoom: intakeStructure.isOneRoom,
        roomCount: intakeStructure.roomCount,
        bathroomCount: intakeStructure.bathroomCount,
        balconyCount: intakeStructure.balconyCount,
        buildingType: intakeStructure.buildingType,
        propertyType: intakeStructure.propertyType,
        grandTotalWon: quoteGrandTotal,
        lines: quoteLines,
      }),
    [intakeStructure, quoteGrandTotal, quoteLines],
  );

  const {
    pendingQuote,
    latestSentQuote,
    dismissPendingQuote,
    startFreshQuote,
    saveError: quoteSaveError,
    saving: quoteSaving,
    finalizing: quoteFinalizing,
    finalizeError: quoteFinalizeError,
    finalizeQuoteHold,
    reloadQuotes,
  } = useCrmConsultationQuote({
    phone: outboundPhone,
    pyeong,
    pricePerPyeong,
    minimumTotalAmount,
    quoteLines,
    baseEstimateOverrideWon,
    // 평수만 들어간 건 견적이 아니다 — AI 견적을 넣었거나 금액·항목을 직접 고친 것만 이 고객 견적으로 저장한다
    hasLocalContent: quoteLines.length > 0 || baseEstimateOverrideWon != null,
    operatingCompanyId: activeOperatingCompanyId,
    enabled: Boolean(activeOperatingCompanyId),
    chatKey: intakeChatKey,
  });

  const applyPendingQuote = useCallback(() => {
    if (!pendingQuote) return;
    const payload = pendingQuote.payload;
    if (payload.pyeong.trim()) setPyeong(payload.pyeong);
    setQuoteLines(crmQuoteLinesFromPayload(payload));
    const pyeongNum = parseFloat(payload.pyeong.replace(/,/g, ''));
    const catalogBase =
      Number.isFinite(pyeongNum) && pyeongNum > 0 && pricePerPyeong > 0
        ? computeEstimateTotalFromPyeong(pyeongNum, pricePerPyeong, minimumTotalAmount)
        : null;
    setBaseEstimateOverrideWon(
      payload.baseEstimateWon != null &&
        (catalogBase == null || payload.baseEstimateWon !== catalogBase)
        ? payload.baseEstimateWon
        : null,
    );
    dismissPendingQuote();
  }, [pendingQuote, dismissPendingQuote, pricePerPyeong, minimumTotalAmount]);

  // 이 고객에게 저장해 둔 견적(AI 견적·직접 고친 금액)이 있으면 묻지 않고 그대로 불러와 고정한다
  const autoAppliedQuoteIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (!pendingQuote) return;
    if (quoteLines.length > 0 || baseEstimateOverrideWon != null) return;
    if (autoAppliedQuoteIdRef.current === pendingQuote.id) return;
    autoAppliedQuoteIdRef.current = pendingQuote.id;
    applyPendingQuote();
    const total = pendingQuote.payload.grandTotalWon;
    const what = pendingQuote.status === 'SENT' ? '마지막으로 보낸 견적' : '잡아 둔 견적';
    toast.success(total ? `이 고객에게 ${what} ${total.toLocaleString('ko-KR')}원을 불러왔어요` : `이 고객에게 ${what}을 불러왔어요`);
  }, [pendingQuote, quoteLines.length, baseEstimateOverrideWon, applyPendingQuote]);

  const leaderMemoKey = useMemo(() => {
    const d = outboundPhone.replace(/\D/g, '');
    if (d.length >= 4) return `p:${d}`;
    return intakeChatKey ? `c:${intakeChatKey}` : '';
  }, [outboundPhone, intakeChatKey]);
  const leaderMemoKeyRef = useRef('');
  useEffect(() => {
    const prev = leaderMemoKeyRef.current;
    leaderMemoKeyRef.current = leaderMemoKey;
    if (prev === leaderMemoKey || !leaderMemoKey) return;
    let stored = '';
    try {
      stored = window.localStorage.getItem(`crm.leaderMemo.${leaderMemoKey}`) ?? '';
    } catch {
      /* 저장소를 못 쓰면 이번 화면에서만 */
    }
    // 번호를 받기 전에 적던 메모는 이 고객 메모로 이어 쓴다. 다른 고객으로 넘어가면 그 고객 메모를 불러온다.
    setLeaderMemo((cur) => (stored ? stored : prev ? '' : cur));
  }, [leaderMemoKey]);
  useEffect(() => {
    if (formResetKey === 0) return;
    setLeaderMemo('');
    leaderMemoKeyRef.current = '';
  }, [formResetKey]);
  const handleLeaderMemoChange = useCallback(
    (next: string) => {
      setLeaderMemo(next);
      if (!leaderMemoKey) return;
      try {
        if (next.trim()) window.localStorage.setItem(`crm.leaderMemo.${leaderMemoKey}`, next);
        else window.localStorage.removeItem(`crm.leaderMemo.${leaderMemoKey}`);
      } catch {
        /* 무시 */
      }
    },
    [leaderMemoKey],
  );

  /** 팀장 전달 메모 저장 — 접수가 있으면 그 접수 특이사항에 바로, 없으면 발주서 발급 때 들어간다 */
  const handleLeaderMemoSave = useCallback(async () => {
    handleLeaderMemoChange(leaderMemo);
    const inquiryId = crmContext.inquiryId;
    if (!inquiryId) return;
    const t = getToken();
    if (!t) throw new Error('로그인이 필요해요.');
    await saveInquiryTeamLeaderMemo(t, inquiryId, leaderMemo);
  }, [crmContext.inquiryId, handleLeaderMemoChange, leaderMemo]);

  const handleStartFreshQuote = useCallback(async () => {
    resetQuotePricingState();
    await startFreshQuote();
  }, [resetQuotePricingState, startFreshQuote]);

  const canFinalizeQuoteHold =
    (permissions.me?.role === 'ADMIN' || permissions.has('followup.edit')) &&
    (intakeKind === 'absent' || intakeKind === 'hold') &&
    outboundPhone.replace(/\D/g, '').length >= 4 &&
    telecrmQuotePayloadHasContent(quotePayload);

  const handleFinalizeQuoteHold = useCallback(async () => {
    const form = formSnapshotRef.current;
    if (!form) return;
    const kind = form.kind;
    if (kind !== 'absent' && kind !== 'hold') return;
    try {
      const result = await finalizeQuoteHold({
        customerName: resolveCrmIntakeCustomerName({
          customerName: form.customerName,
          nickname: form.nickname,
          contactPhone,
          safePhone,
        }),
        nickname: form.nickname.trim() || null,
        goldDb: form.goldDb,
        preferredMoveInCleaningDate: form.preferredMoveInCleanYmd.trim() || null,
        extraMemo: form.requestMemo?.trim() || null,
        followupStatus: kind === 'absent' ? 'ABSENT' : 'ON_HOLD',
      });
      handleIntakeSaved();
      showDispatchNotice(
        result.followupCreated
          ? '견적 저장 · 부재/보류 등록되었습니다.'
          : '견적 저장 · 기존 부재/보류가 갱신되었습니다.',
      );
    } catch {
      /* finalizeError in hook */
    }
  }, [finalizeQuoteHold, handleIntakeSaved, contactPhone, safePhone, showDispatchNotice]);

  // 「견적 세트」 문구가 켜진 브랜드인지 — 켜져 있을 때만 단추를 보인다(예: SK클린텍)
  const [soomgoQuoteSetOn, setSoomgoQuoteSetOn] = useState(false);
  useEffect(() => {
    const t = getToken();
    if (!t || !activeOperatingCompanyId) {
      setSoomgoQuoteSetOn(false);
      return;
    }
    let alive = true;
    resolveTelecrmSoomgoQuoteSetForSend(t, activeOperatingCompanyId)
      .then((r) => alive && setSoomgoQuoteSetOn(Boolean(r.item?.steps.length)))
      .catch(() => alive && setSoomgoQuoteSetOn(false));
    return () => {
      alive = false;
    };
  }, [activeOperatingCompanyId]);

  const handleSendSoomgoQuote = useCallback(async (withSet = false) => {
    const t = getToken();
    if (!t) return;
    const form = formSnapshotRef.current;
    const nickname = form?.nickname?.trim() || customerName.trim();
    const name = resolveCrmIntakeCustomerName({
      customerName: form?.customerName ?? customerName,
      nickname,
      contactPhone,
      safePhone,
    });
    setSoomgoQuoteSending(true);
    // 서식의 {기본금액}·{추가시공내역}·{추가시공합계} — 견적을 기본 금액과 추가 시공 줄로 나눈다(못 나누면 합계만)
    const quoteSplit = crmQuoteIssueSplit(quotePayload, ORDER_FORM_EXTRA_WORK_MAX_LINES, ORDER_FORM_EXTRA_WORK_NAME_MAX);
    try {
      // 미소 고객 — 같은 「견적보내기」 서식(브랜드별)을 미소 창의 그 고객 방으로 보낸다
      if (misoWebMode) {
        if (quoteGrandTotal == null || !Number.isFinite(quoteGrandTotal)) {
          showDispatchNotice('합계 견적이 없습니다. 항목을 추가한 뒤 다시 시도해 주세요.');
          return;
        }
        const { item: preset } = await resolveTelecrmSoomgoQuoteAutoMessageForSend(t, activeOperatingCompanyId);
        if (!preset?.isActive || !preset.steps.length) {
          showDispatchNotice('견적보내기 서식이 꺼져 있거나 없습니다. 설정 → 숨고 프리셋 → 자동메시지에서 켜 주세요.');
          return;
        }
        const filled = applySoomgoQuotePlaceholdersToSteps(preset.steps, {
          customerName: name,
          // 미소는 닉네임 칸이 고객번호라 호칭에는 고객명을 쓴다
          nickname: /^\d{5,10}$/.test(nickname) ? name : nickname,
          quoteTotalWon: quoteGrandTotal,
          paybackWon: preset.paybackWon,
          pyeong,
          baseWon: quoteSplit?.baseAmountWon ?? null,
          extraWorks: quoteSplit?.extraWorks ?? null,
        });
        const misoSteps: MisoSendStep[] = [];
        for (const st of filled) {
          if (st.type === 'text') misoSteps.push({ type: 'text', text: st.text });
          else for (const url of st.urls) misoSteps.push({ type: 'image', url });
        }
        const room = (await misoWeb.refresh())?.room ?? null;
        const expected = lastIntakeChatIdRef.current?.trim() || '';
        if (room && expected && /^\d{5,10}$/.test(expected) && room.customerId !== expected) {
          showDispatchNotice('미소 창에 다른 고객 방이 열려 있어요. 이 고객 방을 연 뒤 다시 눌러 주세요.');
          return;
        }
        const ok = await sendMisoWebSteps(misoSteps);
        if (ok) {
          emitCrmWorkAction({ kind: 'quote', amountWon: quoteGrandTotal ?? null });
          showDispatchNotice('미소 채팅으로 견적 안내를 보냈습니다.');
        }
        return;
      }
      const result = await sendSoomgoQuoteAutoMessage(t, {
        operatingCompanyId: activeOperatingCompanyId,
        customerName: name,
        nickname,
        quoteTotalWon: quoteGrandTotal,
        baseWon: quoteSplit?.baseAmountWon ?? null,
        extraWorks: quoteSplit?.extraWorks ?? null,
        pyeong,
        bridgeStatus: soomgoStatus,
        expectedChatId: lastIntakeChatIdRef.current,
        withSet,
      });
      const notice = noticeForSoomgoQuoteAutoSend(result);
      if (notice) showDispatchNotice(notice);
      if (result.sent) emitCrmWorkAction({ kind: 'quote', amountWon: quoteGrandTotal ?? null });
      if (result.sent && telecrmQuotePayloadHasContent(quotePayload)) {
        const digits = outboundPhone.replace(/\D/g, '');
        if (digits.length >= 4 && activeOperatingCompanyId) {
          try {
            const countOrNull = (raw: string | undefined) => {
              const text = String(raw ?? '').trim();
              if (!text) return null;
              const n = Number(text);
              return Number.isFinite(n) ? n : null;
            };
            await recordTelecrmConsultationQuoteSent(
              t,
              {
                phone: digits,
                payload: quotePayload,
                propertyType: intakeStructure.propertyType || null,
                isOneRoom: intakeStructure.isOneRoom === true,
                roomCount: countOrNull(intakeStructure.roomCount),
                bathroomCount: countOrNull(intakeStructure.bathroomCount),
                balconyCount: countOrNull(intakeStructure.balconyCount),
              },
              activeOperatingCompanyId,
            );
            reloadQuotes();
            setLookupRefreshKey((k) => k + 1);
          } catch {
            showDispatchNotice('숨고 전송은 완료됐으나 보낸 견적 기록에 실패했습니다.');
          }
        }
      }
    } finally {
      setSoomgoQuoteSending(false);
    }
  }, [
    activeOperatingCompanyId,
    customerName,
    contactPhone,
    safePhone,
    quoteGrandTotal,
    quotePayload,
    intakeStructure,
    outboundPhone,
    pyeong,
    reloadQuotes,
    showDispatchNotice,
    soomgoStatus,
    misoWebMode,
    misoWeb,
    sendMisoWebSteps,
  ]);

  const applyFollowupFieldsToCrm = useCallback(
    (
      snapshot: CrmFollowupApplySnapshot,
      opts?: {
        closeDrawer?: boolean;
        notice?: string;
        extractPlatform?: 'soomgo';
      },
    ) => {
      work.noteLoad('followup');
      resetQuotePricingState();
      // 저장된 부재·보류를 불러온 것 — 손대기 전까지는 저장된 그대로
      markIntakeClean();
      setMode('existing');
      setContactPhone(snapshot.contactPhone);
      setSafePhone(snapshot.safePhone);
      // 번호 없이 저장된 부재·보류(숨고 고객 등)는 「전화번호 없음」으로 불러와 그대로 저장되게 한다
      setContactUnknown(!snapshot.contactPhone.trim() && !snapshot.safePhone.trim());
      setCustomerName(snapshot.customerName);
      setPyeong(snapshot.pyeong);
      setIntakeKind(snapshot.kind);
      setIntakeStructure({
        roomCount: snapshot.roomCount,
        bathroomCount: snapshot.bathroomCount,
        balconyCount: snapshot.balconyCount,
        propertyType: snapshot.propertyType ?? '',
        buildingType: snapshot.buildingType ?? '',
        isOneRoom: snapshot.isOneRoom === true,
        oneRoomLoft: snapshot.oneRoomLoft ?? null,
        requestMemo: snapshot.requestMemo ?? '',
      });
      const extractPlatform = opts?.extractPlatform;
      const leadSource =
        snapshot.leadSource.trim() ||
        (extractPlatform === 'soomgo' ? BRIDGE_INQUIRY_LEAD_SOURCE_LABEL.soomgo : '');
      setInitialFormDraft({
        customerName: snapshot.customerName,
        nickname: snapshot.nickname,
        address: snapshot.address,
        preferredMoveInCleanYmd: snapshot.preferredMoveInCleanYmd,
        requestMemo: snapshot.requestMemo,
        roomCount: snapshot.roomCount,
        bathroomCount: snapshot.bathroomCount,
        balconyCount: snapshot.balconyCount,
        propertyType: snapshot.propertyType ?? '',
        buildingType: snapshot.buildingType ?? '',
        isOneRoom: snapshot.isOneRoom === true,
        oneRoomLoft: snapshot.oneRoomLoft ?? null,
        oneRoomSlidingPartition: snapshot.isOneRoom ? (snapshot.oneRoomSlidingPartition ?? null) : null,
        structureBalconyNonExpanded: snapshot.structureBalconyNonExpanded ?? null,
        structurePartitionWall: snapshot.structurePartitionWall ?? null,
        structureOutdoorTerrace: snapshot.structureOutdoorTerrace ?? null,
        kind: snapshot.kind,
        goldDb: snapshot.goldDb,
        leadSource,
        ...(extractPlatform ? { extractPlatform } : {}),
      });
      if (extractPlatform === 'soomgo') {
        setSoomgoImportFlashKey((k) => k + 1);
      }
      const nextKey = followupImportKey + 1;
      setFollowupImportKey(nextKey);
      setFollowupImport({ key: nextKey, snapshot });
      setCrmContext({
        inquiryId: snapshot.inquiryId,
        customerMatch: snapshot.inquiryId ? 'existing' : 'unknown',
      });
      setIntakeIdentity({
        customerName: snapshot.customerName,
        nickname: snapshot.nickname,
        address: snapshot.address,
      });
      showDispatchNotice(opts?.notice ?? '부재·보류 정보를 CRM 접수란으로 가져왔습니다.');
      if (opts?.closeDrawer !== false) closePanel();
    },
    [closePanel, followupImportKey, resetQuotePricingState, showDispatchNotice, markIntakeClean],
  );

  const autoFillFollowupExtrasFromSoomgo = useCallback(
    async (snapshot: CrmFollowupApplySnapshot) => {
      if (!followupIntakeExtrasNeedsSoomgoFill(snapshot)) return;
      if (!soomgoPlatformEnabled || !soomgoBarOpen || isMobileApp) return;
      const label = resolveSoomgoChatSearchLabel(snapshot);
      if (label.length < 2) return;

      const runId = followupSoomgoAutoRef.current + 1;
      followupSoomgoAutoRef.current = runId;

      try {
        const s = await refreshSoomgoStatus({ lite: true });
        if (runId !== followupSoomgoAutoRef.current) return;
        if (isSoomgoBridgeUseBlocked(s, soomgoBridgeManifest)) {
          showDispatchNotice(soomgoBridgeOutdatedMessage(s, soomgoBridgeManifest));
          return;
        }
        if (!isSoomgoBridgeReachable(s)) {
          showDispatchNotice(SOOMGO_BRIDGE_NOT_RUNNING_MESSAGE);
          return;
        }

        followupSoomgoMergeRef.current = snapshot;
        const opened = await openSoomgoChatForNickname(snapshot);
        if (runId !== followupSoomgoAutoRef.current) return;
        if (!opened) {
          followupSoomgoMergeRef.current = null;
          return;
        }

        const ready = await waitForSoomgoInChatRoom(soomgoBridgeManifest, {
          chatId: opened.chatId,
          timeoutMs: 20000,
        });
        if (runId !== followupSoomgoAutoRef.current) return;
        if (!ready) {
          followupSoomgoMergeRef.current = null;
          showDispatchNotice('숨고 채팅방이 열리지 않았습니다. 「정보 갖고오기」를 직접 눌러 주세요.');
          return;
        }

        await new Promise((r) => window.setTimeout(r, 800));

        showDispatchNotice('추가 필드가 비어 있어 숨고에서 정보를 가져오는 중…');
        const data = await extract();
        if (runId !== followupSoomgoAutoRef.current) return;
        if (!data) {
          followupSoomgoMergeRef.current = null;
        }
      } catch (e) {
        followupSoomgoMergeRef.current = null;
        if (runId !== followupSoomgoAutoRef.current) return;
        const msg = e instanceof Error ? e.message : '숨고 추가 정보를 가져오지 못했습니다.';
        showDispatchNotice(`${msg} 「정보 갖고오기」를 직접 눌러 주세요.`);
      }
    },
    [
      extract,
      isMobileApp,
      openSoomgoChatForNickname,
      refreshSoomgoStatus,
      showDispatchNotice,
      soomgoBarOpen,
      soomgoBridgeManifest,
      soomgoPlatformEnabled,
    ],
  );

  applyFollowupFieldsRef.current = applyFollowupFieldsToCrm;

  const applyFollowupToCrm = useCallback(
    (snapshot: CrmFollowupApplySnapshot, opts?: { closeDrawer?: boolean }) => {
      // 미소 고객(유입경로 미소, 닉네임 = 미소 고객번호) → 미소 창에서 그 방으로 이동
      const misoNo = (snapshot.nickname ?? '').replace(/\D/g, '');
      const lead = snapshot.leadSource ?? '';
      const isMisoCustomer =
        /^\d{5,10}$/.test(misoNo) && (lead.includes('미소') || (!lead.includes('숨고') && (snapshot.nickname ?? '').trim() === misoNo));
      if (isMisoCustomer && misoPlatformEnabled && !isMobileApp) {
        applyFollowupFieldsToCrm(snapshot, opts);
        // 방이 바뀌어도 「저장할까요?」를 묻지 않고, 가져온 내용을 미소 정보로 덮어쓰지 않게
        rememberIntakeChat('miso', misoNo);
        lastMisoAutoRef.current = { id: misoNo, at: Date.now() };
        misoWebSelfOpenUntilRef.current = Date.now() + 30_000;
        openMisoRoom(misoNo);
        return;
      }
      const needsSoomgoFill = followupIntakeExtrasNeedsSoomgoFill(snapshot);
      applyFollowupFieldsToCrm(snapshot, {
        ...opts,
        ...(needsSoomgoFill ? { extractPlatform: 'soomgo' as const } : {}),
      });
      const label = resolveSoomgoChatSearchLabel(snapshot);
      if (label && soomgoBarOpen && !needsSoomgoFill) {
        void openSoomgoChatForNickname(snapshot);
      } else if (label && !soomgoBarOpen) {
        showDispatchNotice('숨고 연동을 켜면 닉네임·고객명으로 채팅방을 자동으로 찾아 이동합니다.');
      }
      if (needsSoomgoFill) {
        void autoFillFollowupExtrasFromSoomgo(snapshot);
      }
    },
    [
      applyFollowupFieldsToCrm,
      autoFillFollowupExtrasFromSoomgo,
      isMobileApp,
      misoPlatformEnabled,
      openMisoRoom,
      openSoomgoChatForNickname,
      showDispatchNotice,
      soomgoBarOpen,
    ],
  );

  runMobileOpenRef.current = (followupId: string) => {
    const token = getToken();
    if (!token) return;
    void fetchOrderFollowup(token, followupId)
      .then(({ item }) => {
        const who = item.customerName?.trim() || item.nickname?.trim() || '고객';
        const load = () => {
          applyFollowupToCrm(crmFollowupApplyFromItem(item));
          showDispatchNotice(`휴대폰 발신 · ${who} 불러옴`);
        };
        // 저장 안 한 입력이 있으면 바로 덮지 않고 묻는다
        if (hasUnsavedDraft) {
          showDispatchNotice(`휴대폰 발신 · ${who}`, { label: '불러오기', run: load });
          return;
        }
        load();
      })
      .catch((e) => showDispatchNotice(e instanceof Error ? e.message : '휴대폰에서 건 고객을 불러오지 못했습니다.'));
  };

  const handleApplyFollowupItem = useCallback(
    (item: OrderFollowupItem) => {
      // 부재보류 창은 「닫기」를 누를 때까지 열어 둔다 — 고객을 연달아 가져와 채팅하려고
      applyFollowupToCrm(crmFollowupApplyFromItem(item), { closeDrawer: false });
    },
    [applyFollowupToCrm],
  );

  quickBridgeRef.current = {
    applyItem: handleApplyFollowupItem,
    applySnapshot: applyFollowupFieldsToCrm,
    notice: showDispatchNotice,
    isBusy: () => {
      const form = formSnapshotRef.current;
      return (
        Boolean(followupImport) ||
        quoteLines.length > 0 ||
        baseEstimateOverrideWon != null ||
        hasUnsavedDraft ||
        crmIntakeDraftHasContent({
          contactPhone,
          safePhone,
          customerName,
          pyeong,
          nickname: form?.nickname,
          address: form?.address,
          preferredMoveInCleanYmd: form?.preferredMoveInCleanYmd,
          requestMemo: form?.requestMemo,
          leadSource: form?.leadSource,
          roomCount: form?.roomCount,
          bathroomCount: form?.bathroomCount,
          balconyCount: form?.balconyCount,
          propertyType: form?.propertyType,
          buildingType: form?.buildingType,
          isOneRoom: form?.isOneRoom,
        })
      );
    },
  };

  const handleSelectFollowupFromLookup = useCallback(
    (row: TelecrmCustomerLookupDto['followups'][number]) => {
      applyFollowupToCrm(crmFollowupApplyFromLookupRow(row), { closeDrawer: false });
    },
    [applyFollowupToCrm],
  );

  const handleFollowupSaved = useCallback(() => {
    setLookupRefreshKey((k) => k + 1);
    setStatsRefreshKey((k) => k + 1);
  }, []);

  const scriptEstimateWon = quoteGrandTotal ?? estimateWon;

  useEffect(() => {
    if (catalogRefreshKey === 0) return;
    const token = getToken();
    if (!token) return;
    void fetchTelecrmPricingCatalog(token)
      .then((res) => {
        setPricePerPyeong(res.estimateConfig.pricePerPyeong);
        setMinimumTotalAmount(res.estimateConfig.minimumTotalAmount ?? 0);
        setDepositAmount(res.estimateConfig.depositAmount ?? 0);
      })
      .catch(() => {});
  }, [catalogRefreshKey]);

  const handleCloseSettings = useCallback(() => {
    closePanel();
    setCatalogRefreshKey((k) => k + 1);
  }, [closePanel]);

  const handleOrderIssued = useCallback(
    async (order: OrderForm) => {
      setLookupRefreshKey((k) => k + 1);
      if (!telecrmQuotePayloadHasContent(quotePayload)) return;
      const token = getToken();
      const digits = outboundPhone.replace(/\D/g, '');
      if (!token || digits.length < 4) return;
      try {
        await linkTelecrmConsultationQuoteInquiry(
          token,
          {
            phone: digits,
            orderFormId: order.id,
            inquiryId: issuePendingInquiryId?.trim() || undefined,
          },
          activeOperatingCompanyId,
        );
      } catch {
        /* 견적 연결 실패는 발주서 발급 자체를 막지 않음 */
      }
    },
    [activeOperatingCompanyId, issuePendingInquiryId, outboundPhone, quotePayload],
  );

  const issueSeed = useMemo((): CrmOrderIssueSeed => {
    const form = formSnapshotRef.current;
    const profIds = crmQuoteProfessionalOptionIdsFromLines(quoteLines);
    const issueSplit = crmQuoteIssueSplit(quotePayload, ORDER_FORM_EXTRA_WORK_MAX_LINES, ORDER_FORM_EXTRA_WORK_NAME_MAX);
    // 이 고객의 다른 부재·보류 건 — 방금 저장한 건(이름이 그대로일 때만)과 「기존」에서 찾은 진행 중인 건
    const issueName = (form?.customerName?.trim() || customerName.trim()).replace(/\s+/g, '');
    const extraFollowupIds = [
      ...(sessionFollowup && (!sessionFollowup.name || !issueName || sessionFollowup.name === issueName)
        ? [sessionFollowup.id]
        : []),
      ...(crmContext.openFollowupIds ?? []),
    ].filter((id, index, all) => id && all.indexOf(id) === index);
    return {
      customerName: form?.customerName?.trim() || customerName.trim() || undefined,
      // 안심번호(0504)는 발주서에 넣지 않는다 — 실제 연락처만
      customerPhone:
        [contactPhone, outboundPhone].map((p) => p.trim()).find((p) => p && !isExpiringSafePhone(p)) || undefined,
      leadSource: form?.leadSource?.trim() || undefined,
      areaPyeong: pyeong.trim() || undefined,
      areaBasis: pyeong.trim() ? '공급' : undefined,
      address: form?.address?.trim() || undefined,
      preferredDate: form?.preferredMoveInCleanYmd?.trim() || undefined,
      roomCount: form?.roomCount?.trim() || undefined,
      bathroomCount: form?.bathroomCount?.trim() || undefined,
      balconyCount: form?.balconyCount?.trim() || undefined,
      totalAmount:
        quoteGrandTotal != null
          ? String(quoteGrandTotal)
          : estimateWon != null
            ? String(estimateWon)
            : undefined,
      depositAmount: depositAmount > 0 ? String(depositAmount) : undefined,
      // 견적을 입주청소 금액 + 추가 시공 줄로 나눌 수 있으면 그대로 넘긴다 (전문 시공 옵션 줄도 추가 시공 줄이 된다)
      ...(issueSplit
        ? {
            baseAmount: String(issueSplit.baseAmountWon),
            extraWorks: issueSplit.extraWorks.map((line) => ({ name: line.name, amount: String(line.amountWon) })),
          }
        : profIds.length > 0
          ? { professionalOptionIds: profIds }
          : {}),
      ...(quotePayload.copyText.trim() ? { crmQuoteBreakdown: quotePayload.copyText } : {}),
      ...(followupImport?.snapshot.followupId ? { followupId: followupImport.snapshot.followupId } : {}),
      ...(extraFollowupIds.length > 0 ? { followupIds: extraFollowupIds } : {}),
      ...(isExpiringSafePhone(safePhone) ? { followupSafePhone: safePhone.trim() } : {}),
      ...(intakeChatKey ? { followupChatKey: intakeChatKey } : {}),
      ...(form?.nickname?.trim() ? { crmNickname: form.nickname.trim() } : {}),
      ...(leaderMemo.trim() ? { teamLeaderMemo: leaderMemo.trim() } : {}),
    };
  }, [
    followupImport,
    crmContext.openFollowupIds,
    sessionFollowup,
    safePhone,
    intakeChatKey,
    leaderMemo,
    customerName,
    contactPhone,
    outboundPhone,
    pyeong,
    depositAmount,
    estimateWon,
    quoteGrandTotal,
    quoteLines,
    quotePayload,
    isIssueOpen,
  ]);

  if (!getToken()) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100 p-8 text-center">
        <p className="text-fluid-sm text-slate-600">로그인이 필요합니다.</p>
      </div>
    );
  }

  if (permissions.loading || features === null || telecrm === null) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100 p-8 text-center">
        <p className="text-fluid-sm text-slate-500">권한 확인 중…</p>
      </div>
    );
  }

  if (!canView) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100 p-8 text-center">
        <p className="text-fluid-sm text-amber-900">텔레CRM 사용 권한이 없습니다.</p>
      </div>
    );
  }

  if (!canAccessTelecrm(telecrm)) {
    const denyReason = telecrm.denyReason ?? 'not_licensed';
    const handleCloseAccess = () => {
      if (isPopup) window.close();
      else window.location.href = '/admin/dashboard';
    };
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100 p-8">
        <TelecrmAccessModal open reason={denyReason} onClose={handleCloseAccess} />
      </div>
    );
  }

  return (
      <div
        className={
          isMobileApp
            ? 'box-border h-full min-w-0 w-full max-w-full'
            : 'box-border h-screen min-w-0 w-full max-w-full overflow-hidden'
        }
      >
        <CrmShell
          mobile={isMobileApp}
          fillViewport={!isMobileApp}
          splitLayout={soomgoModeOn}
          topBar={
            !isMobileApp ? (
              <>
                {sharedMemo.pinned && sharedMemo.board && !sharedMemo.blocked ? (
                  <CrmSharedMemoStrip
                    body={sharedMemo.board.body}
                    unread={sharedMemo.unread}
                    onOpen={openSharedMemo}
                    onUnpin={() => sharedMemo.setPinned(false)}
                  />
                ) : null}
                {!isMobileApp && soomgoPlatformEnabled && soomgoNewChat && !misoModeOn ? (
                  <div className="flex items-center gap-2 border-b border-cyan-200 bg-cyan-50 px-3 py-1.5 text-fluid-xs text-cyan-950">
                    <span className="inline-flex h-2 w-2 shrink-0 animate-pulse rounded-full bg-rose-500" aria-hidden />
                    <span className="shrink-0 font-semibold">숨고 새 채팅</span>
                    <span className="min-w-0 truncate">
                      <b>{soomgoNewChat.name}</b> · {soomgoNewChat.preview}
                      {soomgoNewChat.count > 1 ? ` 외 ${soomgoNewChat.count - 1}건` : ''}
                    </span>
                    <button
                      type="button"
                      className="ml-auto shrink-0 rounded-lg bg-cyan-600 px-2.5 py-1 font-semibold text-white hover:bg-cyan-700"
                      onClick={() => {
                        const id = soomgoNewChat.chatId;
                        setSoomgoNewChat(null);
                        if (!soomgoBarOpen) setIntegrationBar('soomgo');
                        handleOpenSoomgoChatFromInbox(id);
                      }}
                    >
                      채팅방으로 이동
                    </button>
                    <button
                      type="button"
                      className="shrink-0 rounded-lg px-1.5 py-1 text-cyan-800 hover:bg-cyan-100"
                      aria-label="알림 닫기"
                      onClick={() => setSoomgoNewChat(null)}
                    >
                      ✕
                    </button>
                  </div>
                ) : null}
                {!isMobileApp && soomgoPlatformEnabled && soomgoUpdateNoticeVisible && !misoModeOn ? (
                  <CrmSoomgoUpdateStrip
                    status={soomgoStatus}
                    bridgeManifest={soomgoBridgeManifest}
                    updateBusy={soomgoUpdateBusy}
                    onRequestUpdate={() => void requestBridgeUpdate('install')}
                    onRefresh={() => {
                      void refreshManifest();
                      void refreshSoomgoStatus();
                    }}
                    onOpenSoomgoBar={() => setIntegrationBar('soomgo')}
                  />
                ) : null}
                {!isMobileApp && soomgoPlatformEnabled ? (
                  <CrmSoomgoTopBar
                open={soomgoBarOpen && !misoModeOn}
                onClose={() => setSoomgoBarOpen(false)}
                status={soomgoStatus}
                preview={soomgoPreview}
                bridgeUp={soomgoBridgeUp}
                busy={soomgoPanelBusy}
                busyLabel={soomgoPanelBusyLabel}
                error={soomgoError}
                onOpenSoomgo={() => void openSoomgo()}
                brandName={showWorkBrandSwitcher ? workBrandActive?.displayName ?? null : null}
                onRefresh={() => {
                  void refreshManifest();
                  void refreshSoomgoStatus();
                }}
                onRestartBridge={() => void restartBridge()}
                onOpenSettings={
                  canOpenSettings
                    ? () =>
                        openSettings(
                          canSharedSettings ? 'soomgo' : 'soomgo-presets',
                          canSharedSettings ? 'shared' : canPersonalCatalog ? 'personal' : 'shared',
                        )
                    : undefined
                }
                bridgeManifest={soomgoBridgeManifest}
                updateBusy={soomgoUpdateBusy}
                onRequestUpdate={() => void requestBridgeUpdate('install')}
                  />
                ) : null}
                {soomgoViaExtension && soomgoBarOpen && !misoModeOn ? <CrmSoomgoExtInstallHint /> : null}
                {soomgoWebMode && soomgoWebBusy ? (
                  <div className="border-b border-cyan-100 bg-cyan-50/60 px-3 py-1 text-fluid-2xs text-cyan-900">숨고 정보 갖고오는 중…</div>
                ) : null}
                {soomgoWebMode && soomgoLeaveAsk ? (
                  <div
                    className="fixed inset-0 z-[200] flex items-center justify-center bg-slate-900/40 px-4"
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="soomgo-leave-title"
                  >
                    <div className="w-full max-w-[340px] rounded-2xl bg-white px-6 pb-5 pt-6 text-center shadow-2xl">
                      <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-cyan-50 text-cyan-600">
                        <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
                          <path d="M5 4h11l3 3v13H5z" strokeLinejoin="round" />
                          <path d="M8 4v5h7V4M8 20v-6h8v6" strokeLinejoin="round" />
                        </svg>
                      </span>
                      <h2 id="soomgo-leave-title" className="mt-3 text-fluid-base font-bold text-slate-900">
                        내용을 저장하시겠습니까?
                      </h2>
                      <p className="mx-auto mt-2 max-w-[16rem] text-fluid-xs leading-relaxed text-slate-600 [text-wrap:balance]">
                        {soomgoLeaveAsk.nextId ? '숨고에서 다른 고객 방으로 바뀌었어요.' : '숨고 채팅 목록으로 나왔어요.'}
                        <br />
                        지금 적힌 내용을 저장할까요?
                      </p>
                      <p className="mt-2 text-fluid-2xs text-slate-400">
                        「아니오」를 눌러도 「이전 입력 복구」로
                        <br />
                        되살릴 수 있어요.
                      </p>
                      <div className="mt-5 flex justify-center gap-2">
                        <button
                          type="button"
                          onClick={() => answerSoomgoLeave(false)}
                          className="h-10 min-w-[6.5rem] rounded-xl border border-slate-200 bg-white px-4 text-fluid-xs font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300"
                        >
                          아니오
                        </button>
                        <button
                          type="button"
                          autoFocus
                          onClick={() => answerSoomgoLeave(true)}
                          className="h-10 min-w-[6.5rem] rounded-xl bg-cyan-600 px-4 text-fluid-xs font-semibold text-white hover:bg-cyan-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 focus-visible:ring-offset-2"
                        >
                          네, 저장
                        </button>
                      </div>
                    </div>
                  </div>
                ) : null}
                {!isMobileApp && misoPlatformEnabled ? (
                  misoWebMode ? (
                    <>
                    <CrmMisoWebBar
                      onClose={() => setMisoBarOpen(false)}
                      version={misoWeb.version}
                      status={misoWeb.status}
                      busyLabel={
                        misoWebBusy === 'extract' ? '정보 갖고오는 중…' : misoWebBusy === 'send' ? '보내는 중…' : null
                      }
                      onShow={() => void misoWebShow()}
                      onPlace={() => void misoWeb.place({ resizeCrm: isPopup, focus: true })}
                      onExtract={() => void extractFromMisoWeb()}
                      alerts={misoWebAlerts.alerts}
                      openingId={misoWebOpeningId}
                      onOpenAlert={(a) => void openMisoWebAlert(a)}
                      onDismissAlerts={misoWebAlerts.dismiss}
                      autoSendLine={
                        misoWebAutoSend.sendingTitle
                          ? `새 고객 「${misoWebAutoSend.sendingTitle}」에게 자동 메시지를 보내는 중입니다. 미소 창을 건드리지 마세요.`
                          : misoWebAutoSend.active && misoWebAutoSend.waiting > 0
                            ? `새 방 자동 메시지 대기 ${misoWebAutoSend.waiting}명 — 미소 목록에 있고 접수란이 비면 보냅니다.`
                            : null
                      }
                    />
                    <CrmMisoScanDrawer
                      open={misoScanOpen}
                      onClose={() => setMisoScanOpen(false)}
                      onScanStart={() => {
                        misoScanningRef.current = true;
                      }}
                      onScanEnd={() => {
                        window.setTimeout(() => {
                          misoScanningRef.current = false;
                          misoWebRoomIdRef.current = '';
                        }, 1500);
                      }}
                      onOpenRoom={(id) => {
                        void misoWebOpenRoom(id).then((r) => {
                          if (!r.ok) showDispatchNotice(r.error ?? '미소 창에서 방을 열지 못했습니다.');
                        });
                      }}
                    />
                    {misoLeaveAsk ? (
                      <div
                        className="fixed inset-0 z-[200] flex items-center justify-center bg-slate-900/40 px-4"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="miso-leave-title"
                      >
                        <div className="w-full max-w-[340px] rounded-2xl bg-white px-6 pb-5 pt-6 text-center shadow-2xl">
                          <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
                            <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
                              <path d="M5 4h11l3 3v13H5z" strokeLinejoin="round" />
                              <path d="M8 4v5h7V4M8 20v-6h8v6" strokeLinejoin="round" />
                            </svg>
                          </span>
                          <h2 id="miso-leave-title" className="mt-3 text-fluid-base font-bold text-slate-900">
                            내용을 저장하시겠습니까?
                          </h2>
                          <p className="mx-auto mt-2 max-w-[16rem] text-fluid-xs leading-relaxed text-slate-600 [text-wrap:balance]">
                            {misoLeaveAsk.nextId ? (
                              <>
                                미소에서 다른 고객 방으로 바뀌었어요.
                                <br />
                                지금 적힌 내용을 저장할까요?
                              </>
                            ) : (
                              <>
                                미소 채팅 목록으로 나왔어요.
                                <br />
                                지금 적힌 내용을 저장할까요?
                              </>
                            )}
                          </p>
                          <p className="mt-2 text-fluid-2xs text-slate-400">
                            「아니오」를 눌러도 「이전 입력 복구」로
                            <br />
                            되살릴 수 있어요.
                          </p>
                          <div className="mt-5 flex justify-center gap-2">
                            <button
                              type="button"
                              onClick={() => answerMisoLeave(false)}
                              className="h-10 min-w-[6.5rem] rounded-xl border border-slate-200 bg-white px-4 text-fluid-xs font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300"
                            >
                              아니오
                            </button>
                            <button
                              type="button"
                              autoFocus
                              onClick={() => answerMisoLeave(true)}
                              className="h-10 min-w-[6.5rem] rounded-xl bg-emerald-600 px-4 text-fluid-xs font-semibold text-white hover:bg-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 focus-visible:ring-offset-2"
                            >
                              네, 저장
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : null}
                    </>
                  ) : misoBarOpen ? (
                  /* 크롬 확장이 없는 PC — LD플레이어 대신 확장 설치만 안내 */
                  <CrmMisoWebInstallHint onClose={() => setMisoBarOpen(false)} />
                  ) : null
                ) : null}
              </>
            ) : undefined
          }
          header={
            <header ref={setCrmHeaderEl} data-crm-app-header className="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-2 border-b border-white/10 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 px-3 py-2.5 text-white shadow-lg sm:gap-x-3 sm:px-4 sm:py-3 md:flex-nowrap">
              <div data-crm-header-brand className="flex min-w-0 shrink-0 items-center gap-3 sm:gap-3.5">
                <span
                  className="inline-flex h-9 w-9 shrink-0 select-none items-center justify-center rounded-xl bg-gradient-to-br from-sky-400 to-indigo-500 shadow-md shadow-indigo-900/40 pointer-events-none"
                  aria-hidden
                >
                  <CrmIconPhone className="h-5 w-5" />
                </span>
                <span className="hidden h-6 w-px shrink-0 bg-white/15 sm:block" aria-hidden />
                <PageTitleWithFavorite
                  label="텔레CRM"
                  onDark
                  compact
                  className="relative z-10 flex shrink-0 items-center gap-1.5 pl-0.5"
                >
                  <h1 className="shrink-0 text-fluid-sm font-bold tracking-tight whitespace-nowrap">텔레CRM</h1>
                </PageTitleWithFavorite>
              </div>
              {canAdsSession ? (
                <div data-crm-header-session className="order-3 w-full min-w-0 sm:order-none sm:w-auto">
                  <CrmSessionBar enabled={canAdsSession} />
                </div>
              ) : null}
              {hasUnsavedDraft ? (
                <span className="order-2 inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-400/20 px-2.5 py-0.5 text-fluid-2xs font-semibold whitespace-nowrap text-amber-100 ring-1 ring-inset ring-amber-300/30 sm:order-none">
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-300" aria-hidden />
                  미저장
                </span>
              ) : null}
              <CrmHeaderStats
                refreshKey={statsRefreshKey}
                operatingCompanyId={activeOperatingCompanyId}
                onOpenHotFollowups={openHotFollowups}
                onHotSummary={setHotSummary}
                onOpenQuickSchedule={handleOpenQuickSchedule}
              />
              <div data-crm-header-actions className="ml-auto flex shrink-0 flex-wrap items-center justify-end gap-1.5 md:ml-0 md:flex-nowrap">
                {/* 휴대폰 마케터 앱 연결 상태 — 앱 안에서 연 CRM에서는 숨김 */}
                <CrmAppConnectBadge hidden={isMobileApp} />
                {isMobileApp ? (
                  <button
                    type="button"
                    onClick={() => setSmsDrawerOpen(true)}
                    className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-xl border border-violet-400/40 bg-violet-500/15 px-3 text-fluid-xs font-semibold whitespace-nowrap text-violet-100"
                  >
                    <CrmIconMessage className="h-4 w-4" />
                    문자
                  </button>
                ) : null}
                {!isMobileApp && soomgoPlatformEnabled && !misoModeOn ? (
                  <button
                    type="button"
                    onClick={handleToggleSoomgoBar}
                    className={`relative inline-flex h-8 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-fluid-xs font-semibold whitespace-nowrap ${
                      soomgoBarOpen
                        ? 'border-cyan-300/60 bg-cyan-400/25 text-white'
                        : soomgoUpdateNoticeVisible
                          ? 'border-amber-300/70 bg-amber-500/25 text-amber-50 hover:bg-amber-500/35'
                          : 'border-cyan-400/40 bg-cyan-500/15 text-cyan-100 hover:bg-cyan-500/25'
                    }`}
                  >
                    <CrmIconSoomgo className="h-4 w-4" />
                    {soomgoUpdateNoticeVisible ? '숨고 · 업데이트' : '숨고 연동'}
                    {soomgoUpdateNoticeVisible ? (
                      <span
                        className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-rose-400 ring-2 ring-slate-900"
                        aria-hidden
                      />
                    ) : null}
                  </button>
                ) : null}
                {!isMobileApp && misoPlatformEnabled && !soomgoModeOn ? (
                  <button
                    type="button"
                    onClick={handleToggleMisoBar}
                    className={`relative inline-flex h-8 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-fluid-xs font-semibold whitespace-nowrap ${
                      misoBarOpen
                        ? 'border-violet-300/60 bg-violet-400/25 text-white'
                        : 'border-violet-400/40 bg-violet-500/15 text-violet-100 hover:bg-violet-500/25'
                    }`}
                  >
                    <CrmIconMiso className="h-4 w-4" />
                    미소 연동
                  </button>
                ) : null}
                {!isMobileApp ? <CrmAiBotInbox brandId={activeOperatingCompanyId ?? null} brandName={workBrandActive?.displayName ?? null} linkedChannel={misoBarOpen ? 'miso' : soomgoBarOpen ? 'soomgo' : null} /> : null}
                {canFollowupEdit ? (
                  <button
                    type="button"
                    onClick={() => openFollowup()}
                    className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/15 px-3 text-fluid-xs font-semibold whitespace-nowrap text-amber-100 hover:bg-amber-500/25"
                  >
                    부재·보류
                  </button>
                ) : null}
                {canOrderIssue ? (
                  <button
                    type="button"
                    onClick={() => openIssue()}
                    className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-xl border border-sky-400/40 bg-sky-500/15 px-3 text-fluid-xs font-semibold whitespace-nowrap text-sky-100 hover:bg-sky-500/25"
                  >
                    발주서
                  </button>
                ) : null}
                {canOpenSettings ? (
                  <button
                    type="button"
                    onClick={() =>
                      openSettings('scripts', canPersonalCatalog ? 'personal' : 'shared')
                    }
                    className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-xl border border-violet-400/40 bg-violet-500/15 px-3 text-fluid-xs font-semibold whitespace-nowrap text-violet-100 hover:bg-violet-500/25"
                  >
                    설정
                  </button>
                ) : null}
                {isPopup ? (
                  <button
                    type="button"
                    onClick={() => window.close()}
                    className="inline-flex h-8 shrink-0 items-center rounded-xl bg-white/10 px-3 text-fluid-xs font-medium whitespace-nowrap hover:bg-white/20"
                  >
                    창 닫기
                  </button>
                ) : isMobileApp ? null : isStandalone ? (
                  <button
                    type="button"
                    onClick={() => window.open('/admin/schedule', 'cbiseo-main')}
                    title="청소비서 스케줄을 다른 창에서 엽니다. 이 CRM 창은 그대로 있습니다."
                    className="inline-flex h-8 shrink-0 items-center rounded-xl bg-white/10 px-3 text-fluid-xs font-medium whitespace-nowrap hover:bg-white/20"
                  >
                    스케줄 ↗
                  </button>
                ) : (
                  <Link
                    to="/admin/dashboard"
                    className="inline-flex h-8 shrink-0 items-center rounded-xl bg-white/10 px-3 text-fluid-xs font-medium whitespace-nowrap hover:bg-white/20"
                  >
                    관리자로
                  </Link>
                )}
              </div>
            </header>
          }
          toolNav={
            !isMobileApp ? (
              <CrmToolSideNav
                expandedExtra={
                  sharedMemo.board && !sharedMemo.blocked ? (
                    <CrmSharedMemoNote
                      body={sharedMemo.board.body}
                      unread={sharedMemo.unread}
                      updatedBy={sharedMemo.board.updatedBy?.name}
                      onOpen={openSharedMemo}
                    />
                  ) : undefined
                }
                items={[
                  {
                    id: 'shared-memo',
                    label: '공유 메모',
                    icon: <CrmIconMemo />,
                    active: sharedMemoOpen,
                    badgeCount: sharedMemo.unread ? 1 : 0,
                    onClick: openSharedMemo,
                  },
                  {
                    id: 'work-history',
                    label: '작업 기록',
                    icon: <CrmIconWorkHistory />,
                    active: workHistoryOpen,
                    badgeCount: work.unsavedCount,
                    onClick: () => {
                      setWorkHistoryRefreshKey((k) => k + 1);
                      setWorkHistoryOpen(true);
                    },
                  },
                  {
                    id: 'hot-followups',
                    label: '내 가망',
                    icon: <CrmIconHotFollowups />,
                    active: false,
                    badgeCount: hotSummary?.open ?? 0,
                    onClick: openHotFollowups,
                  },
                  {
                    id: 'sms',
                    label: '문자 발송',
                    icon: <CrmIconMessage />,
                    active: smsDrawerOpen,
                    disabled: soomgoPanelBusy,
                    onClick: () => setSmsDrawerOpen(true),
                  },
                  ...(misoPlatformEnabled && misoBarOpen
                    ? [
                        {
                          id: 'miso-message',
                          label: '미소 메시지',
                          // 「정보 갖고오기」(미소 아이콘)와 겹치지 않게 말풍선
                          icon: (
                            <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth={1.9} aria-hidden>
                              <path d="M4 5.5h16v10H9.5L5 19.5V15.5H4z" strokeLinejoin="round" />
                              <path d="M8 10.5h.01M12 10.5h.01M16 10.5h.01" strokeLinecap="round" strokeWidth={2.6} />
                            </svg>
                          ),
                          active: misoDrawerOpen,
                          loading: misoBusyAction === 'send',
                          disabled: misoBusy && misoBusyAction !== 'send',
                          onClick: () => setMisoDrawerOpen(true),
                        },
                        ...(misoWebMode
                          ? [
                              {
                                id: 'miso-alerts',
                                label: '미소 알림함',
                                icon: <CrmIconBell className="h-[18px] w-[18px]" />,
                                active: misoAlertDrawerOpen,
                                badgeCount: misoWebAlerts.alerts.length,
                                onClick: () => setMisoAlertDrawerOpen(true),
                              },
                              {
                                id: 'miso-scan',
                                label: '스캔',
                                icon: <CrmIconSearch className="h-[18px] w-[18px]" />,
                                active: misoScanOpen,
                                onClick: () => setMisoScanOpen(true),
                              },
                            ]
                          : []),
                      ]
                    : []),
                  ...((soomgoPlatformEnabled || misoPlatformEnabled)
                    ? [
                        {
                          id: 'bridge-extract',
                          label: '정보 갖고오기',
                          icon: misoModeOn ? <CrmIconMiso /> : <CrmIconSoomgo />,
                          active: false,
                          loading: bridgeExtractBusy,
                          disabled: (misoBusy || soomgoPanelBusy) && !bridgeExtractBusy,
                          onClick: () => void extractFromBridge(),
                        },
                      ]
                    : []),
                  ...(soomgoPlatformEnabled && !misoModeOn
                    ? [
                        {
                          id: 'customer-fetch',
                          label: '고객 갖고오기',
                          icon: <CrmIconCustomerFetch />,
                          active: customerFetchOpen,
                          badgeCount: customerFetch.todoCount,
                          onClick: () => setCustomerFetchOpen((v) => !v),
                        },
                        {
                          id: 'soomgo-call',
                          label: '숨고 안심번호',
                          icon: <CrmIconPhone />,
                          active: false,
                          loading: soomgoBusyAction === 'call',
                          disabled: soomgoPanelBusy && soomgoBusyAction !== 'call',
                          onClick: () => void callFromChat(),
                        },
                        {
                          id: 'soomgo-alerts',
                          label: '숨고 알림함',
                          icon: <CrmIconBell className="h-[18px] w-[18px]" />,
                          active: soomgoAlertDrawerOpen,
                          badgeCount: soomgoInboxPendingCountValue,
                          disabled: soomgoPanelBusy,
                          onClick: () => setSoomgoAlertDrawerOpen(true),
                        },
                        {
                          id: 'soomgo-message',
                          label: '숨고 메시지',
                          icon: <CrmIconMessage />,
                          active: soomgoDrawerOpen,
                          disabled: soomgoPanelBusy,
                          onClick: () => setSoomgoDrawerOpen(true),
                        },
                        {
                          id: 'soomgo-stale-cleanup',
                          label: '채팅 정리',
                          icon: <CrmIconReset className="h-[18px] w-[18px]" />,
                          active: soomgoStaleCleanupOpen,
                          disabled: soomgoPanelBusy && !soomgoStaleCleanupRunning,
                          onClick: () => setSoomgoStaleCleanupOpen(true),
                        },
                      ]
                    : []),
                ]}
              />
            ) : undefined
          }
          left={
            <div className="flex h-full min-h-0 flex-col overflow-y-auto">
              <CrmIntakePanel
                soomgoBridgeStatus={soomgoStatus}
                soomgoAutoTarget={soomgoAutoTarget}
                mode={mode}
                onModeChange={handleModeChange}
                contactPhone={contactPhone}
                onContactPhoneChange={setContactPhone}
                safePhone={safePhone}
                onSafePhoneChange={setSafePhone}
                contactUnknown={contactUnknown}
                onContactUnknownChange={setContactUnknown}
                onCustomerNameChange={setCustomerName}
                pyeong={pyeong}
                onPyeongChange={onUserPyeong}
                externalNameSearch={misoSavedSearch}
                externalPhoneSearch={soomgoPhoneSearch}
                namesFirst={misoBarOpen}
                misoHiredOther={Boolean(misoWebMode && misoHiredCustomerNo && misoHiredCustomerNo === (lastIntakeChatIdRef.current ?? ''))}
                defaultLeadSource={misoBarOpen ? BRIDGE_INQUIRY_LEAD_SOURCE_LABEL.miso : undefined}
                pyeongNote={pyeongNote}
                onOpenInquiryEdit={openInquiryEdit}
                lookupRefreshKey={lookupRefreshKey}
                operatingCompanyId={activeOperatingCompanyId}
                chatKey={intakeChatKey || null}
                onSaved={handleIntakeSaved}
                initialFormDraft={initialFormDraft}
                onFormChange={handleFormChange}
                skipAutoFillPhone={draftRestoredPhone}
                canSubmitKind={canSubmitIntakeKind}
                permissionsLoading={permissions.loading}
                onOpenOrderIssue={canOrderIssue ? openIssue : undefined}
                onDispatchNotice={showDispatchNotice}
                onContextChange={setCrmContext}
                formResetKey={formResetKey}
                leaderMemoSlot={
                  <CrmLeaderMemoPad
                    key={leaderMemoKey || 'none'}
                    value={leaderMemo}
                    onChange={handleLeaderMemoChange}
                    onSave={handleLeaderMemoSave}
                    hasInquiry={Boolean(crmContext.inquiryId)}
                  />
                }
                quotePayload={telecrmQuotePayloadHasContent(quotePayload) ? quotePayload : null}
                soomgoImportBanner={soomgoImportBanner}
                soomgoImportFlashKey={soomgoImportFlashKey}
                soomgoHiredOther={soomgoHiredOther}
                onIntakeReset={handleIntakeReset}
                onPricingReset={resetQuotePricingState}
                onLookupApplied={(payload) => {
                  work.noteLoad('lookup');
                  setIntakeIdentity({
                    customerName: payload.customerName,
                    nickname: payload.nickname,
                    address: payload.address,
                  });
                  // 기존 고객을 불러오면 숨고 창도 그 고객 채팅방으로 (같은 고객은 한 번만)
                  const chatKey = `${payload.nickname.trim()}|${payload.customerName.trim()}`;
                  if (
                    soomgoBarOpen &&
                    chatKey !== '|' &&
                    lookupChatOpenedKeyRef.current !== chatKey
                  ) {
                    lookupChatOpenedKeyRef.current = chatKey;
                    void openSoomgoChatForNickname({
                      nickname: payload.nickname,
                      customerName: payload.customerName,
                      address: payload.address,
                    });
                  }
                  setCrmContext((prev) => ({
                    inquiryId: payload.inquiryId ?? prev.inquiryId,
                    customerMatch: payload.inquiryId ? 'existing' : prev.customerMatch,
                  }));
                }}
                followupImport={followupImport}
                onSelectFollowup={canFollowupEdit ? handleSelectFollowupFromLookup : undefined}
                workBrandBar={
                  showWorkBrandSwitcher || recoverableDraftVisible || work.notice ? (
                    <>
                      {showWorkBrandSwitcher ? (
                        <CrmWorkBrandBar
                          variant="inline"
                          items={workBrandItems}
                          activeSlug={workBrandActive?.slug ?? null}
                          onSwitch={handleWorkBrandSwitch}
                          switching={workBrandLoading}
                        />
                      ) : null}
                      {recoverableDraftVisible ? (
                        <div className="mt-1.5 flex flex-nowrap items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 py-0.5 pl-2 pr-0.5">
                          <span className="min-w-0 flex-1 truncate whitespace-nowrap text-fluid-2xs font-medium text-slate-700" title="방금 입력하던 내용이 있어요">
                            방금 입력하던 내용이 있어요
                          </span>
                          <Button size="sm" variant="secondary" className="h-6 shrink-0 px-2" onClick={applyRecoverableDraft}>
                            이전 입력 복구
                          </Button>
                          <Button size="sm" variant="quiet" className="h-6 shrink-0 px-1.5" onClick={dismissRecoverableDraft}>
                            지우기
                          </Button>
                        </div>
                      ) : null}
                      {work.notice ? (
                        <CrmWorkLeaveNoticeBar
                          notice={work.notice}
                          busy={workResumingId != null}
                          onRestore={() => void resumeWorkEntry(work.notice!.entryId)}
                          onDismiss={work.dismissNotice}
                        />
                      ) : null}
                    </>
                  ) : null
                }
              />
            </div>
          }
          center={
            <CrmScriptAiCenterPanel
              customerName={customerName || undefined}
              pyeong={pyeong || undefined}
              estimateWon={scriptEstimateWon}
              coachQuote={coachQuote}
              refreshKey={catalogRefreshKey}
              onOpenSettings={
                canOpenSettings
                  ? () => openSettings('scripts', canPersonalCatalog ? 'personal' : 'shared')
                  : undefined
              }
              soomgoEnabled={soomgoPlatformEnabled}
              tenantSlug={tenantSlug}
              bridgeStatus={soomgoStatus}
              bridgeManifest={soomgoBridgeManifest}
              bridgeUp={soomgoBridgeUp}
              bridgeBusy={soomgoBusy}
              onDispatchNotice={showDispatchNotice}
              inquiryId={crmContext.inquiryId}
              onImportSoomgo={soomgoPlatformEnabled ? importSoomgoForAiSummary : undefined}
            />
          }
          right={
            <CrmPricingPanel
              pyeong={pyeong}
              onPyeongChange={onUserPyeong}
              pyeongNote={pyeongNote}
              pricePerPyeong={pricePerPyeong}
              minimumTotalAmount={minimumTotalAmount}
              baseEstimateOverrideWon={baseEstimateOverrideWon}
              onBaseEstimateOverrideChange={setBaseEstimateOverrideWon}
              onPricePerPyeongChange={setPricePerPyeong}
              onMinimumTotalAmountChange={setMinimumTotalAmount}
              quoteLines={quoteLines}
              onQuoteLinesChange={setQuoteLines}
              pendingQuote={pendingQuote}
              latestSentQuote={latestSentQuote}
              onLoadPendingQuote={applyPendingQuote}
              onDismissPendingQuote={dismissPendingQuote}
              onStartFreshQuote={() => void handleStartFreshQuote()}
              contactHistoryAction={
                contactTimelineItems.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => {
                      contactHistoryDismissedKeyRef.current = null;
                      setContactHistoryOpen(true);
                    }}
                    className="rounded-lg border border-emerald-300/80 bg-white px-2 py-1 text-fluid-2xs font-semibold text-emerald-800 hover:bg-emerald-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 focus-visible:ring-offset-1"
                  >
                    접촉 이력 {contactTimelineItems.length}건
                    {contactTimelineActiveCount > 0 ? ` · 진행 ${contactTimelineActiveCount}` : ''}
                  </button>
                ) : null
              }
              quoteSaveError={quoteSaveError}
              quoteSaving={quoteSaving}
              canFinalizeHold={canFinalizeQuoteHold}
              onFinalizeHold={() => void handleFinalizeQuoteHold()}
              quoteFinalizing={quoteFinalizing}
              quoteFinalizeError={quoteFinalizeError}
              refreshKey={catalogRefreshKey}
              onOpenSettings={
                canOpenSettings
                  ? () => openSettings('pricing', canPersonalCatalog ? 'personal' : 'shared')
                  : undefined
              }
              canSendSoomgoQuote={Boolean(activeOperatingCompanyId)}
              onSendSoomgoQuote={() => void handleSendSoomgoQuote()}
              onSendSoomgoQuoteSet={soomgoQuoteSetOn && !misoWebMode ? () => void handleSendSoomgoQuote(true) : undefined}
              soomgoQuoteSending={soomgoQuoteSending}
              pricingResetKey={pricingResetKey}
              learningContext={{
                pyeong,
                roomCount: intakeStructure.roomCount,
                bathroomCount: intakeStructure.bathroomCount,
                balconyCount: intakeStructure.balconyCount,
                propertyType: intakeStructure.propertyType,
                buildingType: intakeStructure.buildingType,
                isOneRoom: intakeStructure.isOneRoom,
                oneRoomLoft: intakeStructure.oneRoomLoft,
                memoText: intakeStructure.requestMemo,
                address: intakeIdentity.address,
                operatingCompanyId: activeOperatingCompanyId ?? undefined,
              }}
              areaBasis={
                areaSource && pyeong.trim()
                  ? {
                      wrote: areaSource.answer,
                      asked: areaSource.question,
                      buildingType: areaSource.buildingType || intakeStructure.buildingType || '',
                      pyeong: pyeong.trim(),
                      reason:
                        areaResult?.status === '확정' && String(areaResult.pyeong) === pyeong.trim()
                          ? areaResult.reason
                          : '상담사가 고른 평수',
                    }
                  : null
              }
              onOpenLearningSettings={
                canOpenSettings
                  ? () => openSettings('quote-learning', 'shared')
                  : undefined
              }
            />
          }
        />
        {inquiryEditLayer}
        {canOpenSettings ? (
          <CrmSettingsDrawer
            open={isSettingsOpen}
            tab={settingsTab}
            catalogScope={catalogScope}
            canEditShared={canSharedSettings}
            canEditPersonal={canPersonalCatalog}
            canEditLeadSources={canEditLeadSources}
            onTabChange={setSettingsTab}
            onCatalogScopeChange={setCatalogScope}
            onClose={handleCloseSettings}
            misoEnabled={misoPlatformEnabled}
            workBrandId={activeOperatingCompanyId ?? null}
            workBrandName={workBrandActive?.displayName ?? null}
          />
        ) : null}
        {canOrderIssue ? (
          <CrmOrderIssueDrawer
            open={isIssueOpen}
            pendingInquiryId={issuePendingInquiryId || undefined}
            crmSeed={issueSeed}
            operatingCompanyId={activeOperatingCompanyId}
            onClose={closePanel}
            onIssued={(order) => void handleOrderIssued(order)}
          />
        ) : null}
        <CrmQuickScheduleDrawer
          open={isQuickOpen}
          tab={quickTab}
          onTabChange={setQuickTab}
          operatingCompanyId={activeOperatingCompanyId}
          marketerName={crmMarketerName}
          onClose={closePanel}
          onApplyFollowup={handleApplyFollowupItem}
          onApplySnapshot={(snapshot) =>
            applyFollowupFieldsToCrm(snapshot, {
              closeDrawer: true,
              notice: '빠른일정 고객을 접수란으로 가져왔습니다.',
            })
          }
          onNotice={showDispatchNotice}
        />
        {canFollowupEdit ? (
          <CrmFollowupDrawer
            open={isFollowupOpen}
            followupId={panelFollowupId || null}
            operatingCompanyId={activeOperatingCompanyId}
            crmPhone={outboundPhone}
            onClose={closePanel}
            onSelectFollowupId={setFollowupId}
            onApplyToCrm={handleApplyFollowupItem}
            onSaved={handleFollowupSaved}
          />
        ) : null}
        {quickPopupBlocked ? (
          <CrmQuickScheduleCenterNotice
            text="팝업이 막혀 있어 이 창 안에서 열었어요. 주소창 오른쪽에서 팝업을 허용하면 따로 띄울 수 있어요."
            onClose={() => setQuickPopupBlocked(false)}
          />
        ) : null}
        {soomgoLeaveNotice ? (
          <CrmQuickScheduleCenterNotice
            text={soomgoLeaveNotice}
            actionLabel="이전 입력 복구"
            onAction={() => {
              setSoomgoLeaveNotice(null);
              applyRecoverableDraft();
            }}
            secondaryLabel="닫기"
            onSecondary={() => setSoomgoLeaveNotice(null)}
          />
        ) : null}
        {dispatchNotice ? (
          <CrmDispatchNotice
            text={dispatchNotice}
            actionLabel={dispatchNoticeAction?.label}
            onAction={
              dispatchNoticeAction
                ? () => {
                    dispatchNoticeAction.run();
                  }
                : undefined
            }
          />
        ) : null}
        <CrmWorkHistoryDrawer
          open={workHistoryOpen}
          onClose={() => setWorkHistoryOpen(false)}
          isAdmin={permissions.me?.role === 'ADMIN'}
          myUserId={authUserId}
          refreshKey={workHistoryRefreshKey}
          resumingId={workResumingId}
          onResume={(id) => void resumeWorkEntry(id)}
          onChanged={work.refreshUnsavedCount}
        />
        <CrmSharedMemoDrawer
          open={sharedMemoOpen}
          onClose={() => {
            setSharedMemoOpen(false);
            sharedMemo.reload();
          }}
          canEdit={permissions.has('schedule.staffMemo')}
          blocked={sharedMemo.blocked}
          pinned={sharedMemo.pinned}
          onTogglePin={() => sharedMemo.setPinned(!sharedMemo.pinned)}
        />
        <CrmSmsDrawer
          open={smsDrawerOpen}
          onClose={() => setSmsDrawerOpen(false)}
          phone={outboundPhone}
          customerName={customerName || undefined}
          pyeong={pyeong || undefined}
          estimateWon={scriptEstimateWon}
          inquiryId={crmContext.inquiryId}
          customerMatch={crmContext.customerMatch}
          operatingCompanyId={activeOperatingCompanyId}
          onDispatchNotice={showDispatchNotice}
          refreshKey={catalogRefreshKey}
          onOpenOrderIssue={canOrderIssue ? () => openIssue(crmContext.inquiryId) : undefined}
          onTemplatesChanged={() => setCatalogRefreshKey((k) => k + 1)}
        />
        {!isMobileApp ? (
          <>
            {misoWebMode ? (
              <CrmMisoAlertDrawer
                open={misoAlertDrawerOpen}
                onClose={() => setMisoAlertDrawerOpen(false)}
                alerts={misoWebAlerts.alerts}
                history={misoWebAlerts.history}
                openingId={misoWebOpeningId}
                onOpen={(customerId) => {
                  const found = misoWebAlerts.alerts.find((a) => a.customerId === customerId);
                  const name = misoWebAlerts.history.find((h) => h.chatId === customerId)?.name ?? `미소 ${customerId}`;
                  void openMisoWebAlert(
                    found ?? { kind: 'new_message', customerId, title: name, preview: '', timeLabel: '', unread: 0, at: Date.now() },
                  );
                }}
                onDismiss={misoWebAlerts.dismiss}
                onClearHistory={misoWebAlerts.clearHistory}
              />
            ) : null}
            {soomgoPlatformEnabled ? (
              <>
                <CrmSoomgoAlertDrawer
                  open={soomgoAlertDrawerOpen}
                  onClose={() => setSoomgoAlertDrawerOpen(false)}
                  items={soomgoInboxItems}
                  pendingCount={soomgoInboxPendingCountValue}
                  busy={soomgoBusy}
                  bridgeStatus={soomgoStatus}
                  onOpenSoomgoChat={handleOpenSoomgoChatFromInbox}
                  onDismiss={handleDismissSoomgoInbox}
                  onTogglePin={handleToggleSoomgoInboxPin}
                  onDismissAll={handleDismissAllSoomgoInbox}
                  onRefresh={() => void handleRefreshSoomgoInbox()}
                  refreshing={soomgoInboxRefreshing}
                  history={soomgoHistory}
                  onClearHistory={() => {
                    clearChatHistory('soomgo', soomgoHistoryScope);
                    setSoomgoHistory([]);
                  }}
                />
                <CrmSoomgoDrawer
                  open={soomgoDrawerOpen}
                  onClose={() => setSoomgoDrawerOpen(false)}
                  busy={soomgoBusy}
                  bridgeStatus={soomgoStatus}
                  onDispatchNotice={showDispatchNotice}
                  getExpectedChatId={() => (misoBarOpen ? null : lastIntakeChatIdRef.current)}
                  messageFieldCtx={{
                    customerName: intakeIdentity.customerName,
                    nickname: intakeIdentity.nickname,
                    marketerName: crmMarketerName ?? undefined,
                    pyeong: pyeong || undefined,
                    estimate:
                      scriptEstimateWon != null && Number.isFinite(scriptEstimateWon)
                        ? `${Number(scriptEstimateWon).toLocaleString('ko-KR')}원`
                        : undefined,
                  }}
                  onOpenPresetSettings={
                    canOpenSettings
                      ? () => {
                          setSoomgoDrawerOpen(false);
                          openSettings('soomgo-presets', 'personal');
                        }
                      : undefined
                  }
                />
                <CrmCustomerFetchPanel
                  open={customerFetchOpen}
                  onClose={() => setCustomerFetchOpen(false)}
                  store={customerFetch}
                  operatingCompanyId={activeOperatingCompanyId ?? null}
                  brandName={workBrandActive?.displayName ?? null}
                  canScan={soomgoWebMode}
                  onOpenChat={handleOpenSoomgoChatFromFetch}
                />
                <CrmSoomgoStaleCleanupModal
                  open={soomgoStaleCleanupOpen}
                  onClose={() => setSoomgoStaleCleanupOpen(false)}
                  status={soomgoStatus}
                  busy={soomgoPanelBusy}
                  onStart={() => setSoomgoStaleCleanupRunning(true)}
                  onFinish={() => setSoomgoStaleCleanupRunning(false)}
                />
              </>
            ) : null}
            {misoPlatformEnabled ? (
              <CrmMisoDrawer
                open={misoDrawerOpen}
                onClose={() => setMisoDrawerOpen(false)}
                busy={misoWebMode ? misoWebBusy != null : misoBusy}
                bridgeStatus={
                  misoWebMode
                    ? ({
                        bridgeRunning: true,
                        room: {
                          pageMode: misoWebRoom ? 'chat_room' : 'chat_list',
                          chatId: misoWebRoom?.customerId ?? null,
                          title: misoWebRoom ? `${misoWebRoom.title} (${misoWebRoom.customerId})` : null,
                        },
                      } as typeof misoStatus)
                    : misoStatus
                }
                onSend={misoWebMode ? (text: string) => sendMisoWebSteps([{ type: 'text', text }]) : sendMisoMessage}
                onSendSteps={misoWebMode ? sendMisoWebSteps : sendMisoSteps}
                viaWeb={misoWebMode}
                operatingCompanyId={activeOperatingCompanyId ?? null}
                onOpenSettings={
                  canOpenSettings
                    ? () => {
                        setMisoDrawerOpen(false);
                        openSettings('miso-presets', canSharedSettings ? 'shared' : 'personal');
                      }
                    : undefined
                }
              />
            ) : null}
          </>
        ) : null}
        <CrmContactHistoryDrawer
          open={contactHistoryOpen}
          onClose={() => {
            contactHistoryDismissedKeyRef.current = contactIdentityKey;
            setContactHistoryOpen(false);
          }}
          customerName={intakeIdentity.customerName}
          nickname={intakeIdentity.nickname}
          address={intakeIdentity.address}
          items={contactTimelineItems}
          loading={contactTimelineLoading}
          error={contactTimelineError}
        />
      </div>
  );
}

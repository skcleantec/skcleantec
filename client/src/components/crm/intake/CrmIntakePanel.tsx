import { useFitZoom } from '../../../hooks/useFitZoom';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { TelecrmCustomerCandidateDto, TelecrmCustomerLookupDto } from '../../../api/telecrm';
import type { CrmIntakeFormSnapshot } from '../../../utils/crmIntakeDraft';
import { emitCrmWorkAction } from '../../../hooks/useCrmWorkTracker';
import { CrmLinkedCustomerPhones } from './CrmLinkedCustomerPhones';
import { CrmOrderFormInfoBar } from './CrmOrderFormInfoBar';
import { CrmBookedNoticeDialog, detectCrmBookedNotice, type CrmBookedNotice } from './CrmBookedNoticeDialog';
import { buildCrmLookupApply } from '../../../utils/crmLookupApply';
import type { TelecrmConsultationQuotePayload } from '@shared/telecrmConsultationQuote';
import {
  isCrmIntakeContinuableInquiryStatus,
  type CrmIntakeExistingInquiry,
  type CrmIntakeSubmitResult,
} from './crmIntakeSubmit';
import { confirmDialog } from '../../ui/Toast';
import type { SoomgoBridgeStatus } from '@shared/soomgoBridge';
import { CrmColumn } from '../layout/CrmShell';
import { CrmIconIntake, CrmIconReset, CrmIconSearch, CrmSegment, CrmSegmentItem, crmFieldCompactClass } from '../crmUi';
import { isTelecrmNativeApp } from '../../../utils/telecrmNativeBridge';
import {
  findInquiryIdForDialPhone,
  resolveTelecrmDispatchInquiryId,
} from '../../../utils/telecrmDispatchInquiry';
import { runTelecrmCallWithSoomgoAuto } from '../../../utils/soomgoCallAutoSend';
import { useAdminStaffSession } from '../../../hooks/useAdminStaffSession';
import { CrmIntakeForm, type CrmIntakeSavedMeta } from './CrmIntakeForm';
import { CrmIntakeSaveNotice, type CrmIntakeSaveFlash } from './CrmIntakeSaveNotice';
import type { CrmIntakeKind } from './crmIntakeSubmit';
import { CrmCustomerHistoryPanel } from '../customer/CrmCustomerHistoryPanel';
import { CrmCallMemoSection } from '../memo/CrmCallMemoPanel';
import {
  useCrmCustomerLookup,
  type CrmCustomerSearchMode,
} from '../../../hooks/useCrmCustomerLookup';
import { getToken } from '../../../stores/auth';
import {
  noticeForSoomgoFollowupAutoSend,
  trySoomgoFollowupAutoMessage,
} from '../../../utils/soomgoFollowupAutoSend';
import { resolveCrmOutboundPhone, resolveCrmStoredPhones } from '../../../utils/crmContactPhone';
import { updateInquiry } from '../../../api/inquiries';
import type { CrmFollowupApplySnapshot } from '../../../utils/crmFollowupApply';

export type CrmCustomerMode = 'new' | 'existing';

function CrmPhoneField({
  label,
  value,
  onChange,
  onClear,
  canDial,
  onCall,
  callLabel,
  highlight = false,
  phoneUnknown = false,
  onPhoneUnknownChange,
  inputType = 'tel',
  placeholder,
  clearLabel = '연락처 지우기',
}: {
  /** 기존 고객 찾기처럼 이름도 받는 칸이면 'text' */
  inputType?: 'tel' | 'text';
  placeholder?: string;
  clearLabel?: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  onClear: () => void;
  canDial: boolean;
  onCall: () => void;
  callLabel: string;
  highlight?: boolean;
  phoneUnknown?: boolean;
  onPhoneUnknownChange?: (checked: boolean) => void;
}) {
  return (
    <div>
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="whitespace-nowrap text-fluid-2xs font-semibold text-slate-700">{label}</span>
        <div className="flex flex-nowrap items-center gap-2">
          {onPhoneUnknownChange ? (
            <label className="flex cursor-pointer items-center gap-1 whitespace-nowrap text-fluid-2xs font-medium text-slate-600">
              <input
                type="checkbox"
                checked={phoneUnknown}
                onChange={(e) => onPhoneUnknownChange(e.target.checked)}
                className="rounded-lg border-slate-300"
              />
              전화번호 없음
            </label>
          ) : null}
          {value.trim() && !phoneUnknown ? (
            <button
              type="button"
              onClick={onClear}
              className="inline-flex h-6 items-center whitespace-nowrap rounded-lg px-1.5 text-fluid-2xs font-medium text-slate-500 hover:bg-rose-50 hover:text-rose-600"
            >
              {clearLabel}
            </button>
          ) : null}
        </div>
      </div>
      <div className="flex gap-1.5">
        <input
          type={inputType}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={phoneUnknown ? '전화번호 없음' : placeholder ?? '010-0000-0000'}
          disabled={phoneUnknown}
          className={`${crmFieldCompactClass} h-9 min-w-0 flex-1 tabular-nums disabled:bg-slate-100 disabled:text-slate-500 ${highlight ? 'ring-2 ring-sky-400/80 ring-offset-1' : ''}`}
        />
        {canDial && !phoneUnknown ? (
          <button
            type="button"
            onClick={onCall}
            className="inline-flex h-9 shrink-0 items-center whitespace-nowrap rounded-lg border border-emerald-200 bg-emerald-600 px-2.5 text-fluid-xs font-semibold text-white hover:bg-emerald-700"
          >
            {callLabel}
          </button>
        ) : null}
      </div>
    </div>
  );
}

/** 기존 고객 찾기 칸 — 숫자·하이픈만이고 숫자 4자리 이상이면 전화번호 */
function looksLikePhoneQuery(raw: string): boolean {
  const t = raw.trim();
  if (!t) return true;
  return /^[\d\s\-+().]+$/.test(t) && (t.replace(/\D/g, '').length >= 4 || t.replace(/\D/g, '').length === t.replace(/[\s\-+().]/g, '').length);
}

export function CrmIntakePanel({
  mode,
  onModeChange,
  contactPhone,
  onContactPhoneChange,
  safePhone,
  onSafePhoneChange,
  contactUnknown,
  onContactUnknownChange,
  onCustomerNameChange,
  pyeong,
  onPyeongChange,
  pyeongNote = null,
  onOpenInquiryEdit,
  lookupRefreshKey,
  onSaved,
  soomgoBridgeStatus = null,
  soomgoAutoTarget,
  externalNameSearch = null,
  externalPhoneSearch = null,
  namesFirst = false,
  defaultLeadSource,
  initialFormDraft,
  onFormChange,
  skipAutoFillPhone,
  canSubmitKind,
  permissionsLoading,
  onOpenOrderIssue,
  onDispatchNotice,
  onContextChange,
  formResetKey = 0,
  leaderMemoSlot = null,
  quotePayload = null,
  soomgoImportBanner = null,
  soomgoImportFlashKey = 0,
  soomgoHiredOther = false,
  misoHiredOther = false,
  onIntakeReset,
  operatingCompanyId = null,
  chatKey = null,
  followupImport = null,
  onSelectFollowup,
  onPricingReset,
  onLookupApplied,
  workBrandBar = null,
}: {
  mode: CrmCustomerMode;
  onModeChange: (m: CrmCustomerMode) => void;
  contactPhone: string;
  onContactPhoneChange: (v: string) => void;
  safePhone: string;
  onSafePhoneChange: (v: string) => void;
  contactUnknown: boolean;
  onContactUnknownChange: (v: boolean) => void;
  onCustomerNameChange: (name: string) => void;
  pyeong: string;
  onPyeongChange: (v: string) => void;
  pyeongNote?: ReactNode;
  onOpenInquiryEdit: (inquiryId: string) => void;
  lookupRefreshKey: number;
  onSaved: (meta?: CrmIntakeSavedMeta) => void;
  initialFormDraft?: Partial<CrmIntakeFormSnapshot> | null;
  onFormChange?: (snapshot: CrmIntakeFormSnapshot) => void;
  skipAutoFillPhone?: string | null;
  canSubmitKind: (kind: CrmIntakeKind) => boolean;
  permissionsLoading?: boolean;
  onOpenOrderIssue?: (inquiryId: string | null) => void;
  onDispatchNotice?: (message: string) => void;
  onContextChange?: (ctx: {
    inquiryId: string | null;
    customerMatch: 'new' | 'existing' | 'pick' | 'unknown';
    /** 「기존」에서 찾은 이 고객의 진행 중인 부재·보류 건 */
    openFollowupIds?: string[];
  }) => void;
  formResetKey?: number;
  /** 팀장 전달 메모판 — 저장 단추 바로 아래 */
  leaderMemoSlot?: import('react').ReactNode;
  quotePayload?: TelecrmConsultationQuotePayload | null;
  soomgoImportBanner?: string | null;
  soomgoImportFlashKey?: number;
  soomgoHiredOther?: boolean;
  /** 미소 방 안내에 「다른 파트너가 선택되어…」가 보이는 고객 */
  misoHiredOther?: boolean;
  onIntakeReset?: () => void;
  operatingCompanyId?: string | null;
  /** 접수란이 속한 숨고 채팅방 / 미소 고객 번호(sg:… / miso:…) */
  chatKey?: string | null;
  followupImport?: { key: number; snapshot: CrmFollowupApplySnapshot } | null;
  onSelectFollowup?: (row: TelecrmCustomerLookupDto['followups'][number]) => void;
  onPricingReset?: () => void;
  onLookupApplied?: (payload: {
    customerName: string;
    nickname: string;
    address: string;
    inquiryId: string | null;
  }) => void;
  /** 멀티 브랜드 — 패널 헤더 하단 */
  workBrandBar?: ReactNode;
  /** CRM 이 폴링한 숨고 연동 상태 — 자동 안내 전송 전 다시 묻지 않도록 */
  soomgoBridgeStatus?: SoomgoBridgeStatus | null;
  /** 숨고 자동 안내(저장·통화)를 보낼지 — 숨고 연동 중이고 이 고객 방일 때만. 없으면 보내지 않는다 */
  soomgoAutoTarget?: () => { enabled: boolean; expectedChatId: string | null };
  /** 미소 웹: 저장된 고객을 닉네임(미소 고객번호)으로 찾아 불러오기 — key 가 바뀔 때마다 한 번 */
  externalNameSearch?: { key: number; text: string } | null;
  /** 이 번호로 다시 찾기(숨고 기존 고객 등) — key 가 바뀔 때마다 */
  externalPhoneSearch?: { key: number; phone: string } | null;
  /** 미소 연동 중: 닉네임·고객명을 안심번호 위로 */
  namesFirst?: boolean;
  /** 미소 연동 중: 유입 경로 기본값 */
  defaultLeadSource?: string;
}) {
  const outboundPhone = resolveCrmOutboundPhone(contactPhone, safePhone);
  const token = getToken();
  const { userName } = useAdminStaffSession();
  const [searchMode, setSearchMode] = useState<CrmCustomerSearchMode>('phone');
  /** 방에 들어가 고객이 채워진 직후 — 이미 서비스 접수에 있는 고객이면 먼저 알린다 */
  const [bookedNotice, setBookedNotice] = useState<CrmBookedNotice | null>(null);
  const [hotSlotHost, setHotSlotHost] = useState<HTMLDivElement | null>(null);
  const [nameSlotHost, setNameSlotHost] = useState<HTMLDivElement | null>(null);
  const [nameSearch, setNameSearch] = useState('');
  /**
   * 기존 고객의 연락처를 고치는 동안에는 찾은 고객이 바뀌지 않게 찾기 조건을 붙잡아 둔다.
   * (번호로 찾은 고객의 번호를 고치면 새 번호로 다시 찾아 접수가 사라지던 문제)
   */
  const [frozenSearch, setFrozenSearch] = useState<{
    mode: CrmCustomerSearchMode;
    text: string;
    contact: string;
    safe: string;
  } | null>(null);
  const [phoneSaving, setPhoneSaving] = useState(false);
  const [phoneSaveMsg, setPhoneSaveMsg] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  // 접수란 초기화(formResetKey)되면 붙잡아 둔 찾기 조건도 푼다
  const [frozenResetKey, setFrozenResetKey] = useState(formResetKey);
  if (frozenResetKey !== formResetKey) {
    setFrozenResetKey(formResetKey);
    if (frozenSearch) setFrozenSearch(null);
  }
  const liveSearchText = searchMode === 'phone' ? outboundPhone : nameSearch;
  const effectiveSearchMode = frozenSearch?.mode ?? searchMode;
  const searchText = frozenSearch?.text ?? liveSearchText;
  const lookupEnabled =
    mode === 'existing' &&
    Boolean(operatingCompanyId) &&
    (effectiveSearchMode === 'phone' ? searchText.trim().length >= 4 : searchText.trim().length >= 2);
  const lookupBlockedByBrand = mode === 'existing' && !operatingCompanyId;

  const { data, loading, error, refresh, resolveByPhone } = useCrmCustomerLookup(
    effectiveSearchMode,
    searchText,
    lookupEnabled,
    operatingCompanyId,
  );
  const [lastInquiryId, setLastInquiryId] = useState<string | null>(null);
  const [saveFlash, setSaveFlash] = useState<CrmIntakeSaveFlash | null>(null);
  const [formSeed, setFormSeed] = useState({
    customerName: '',
    nickname: '',
    phone: '',
    memo: '',
    address: '',
  });
  const autoFilledKeyRef = useRef<string | null>(null);
  // 칸이 좁아지면 글자·버튼까지 같이 줄인다(296px 이 원래 크기)
  const intakeFitRef = useFitZoom<HTMLDivElement>(296, 0.74);
  const [lookupImport, setLookupImport] = useState<{
    key: number;
    draft: Partial<CrmIntakeFormSnapshot>;
  } | null>(null);

  useEffect(() => {
    // 되살린 내용을 기존 고객 조회가 덮어쓰지 않게 — 조회 키와 같은 모양(phone:숫자)으로 맞춘다
    if (skipAutoFillPhone) {
      autoFilledKeyRef.current = `phone:${skipAutoFillPhone.split('|')[0].replace(/\D/g, '')}`;
    }
  }, [skipAutoFillPhone]);

  useEffect(() => {
    if (lookupRefreshKey > 0 && mode === 'existing') {
      autoFilledKeyRef.current = null;
      refresh();
    }
  }, [lookupRefreshKey, mode, refresh]);

  useEffect(() => {
    if (!followupImport?.snapshot) return;
    const s = followupImport.snapshot;
    onModeChange('existing');
    onContactPhoneChange(s.contactPhone);
    onSafePhoneChange(s.safePhone);
    // 번호 없이 저장된 부재·보류(숨고 고객 등)는 「전화번호 없음」으로 — 다시 저장할 때 연락처를 요구하지 않게
    onContactUnknownChange(!s.contactPhone.trim() && !s.safePhone.trim());
    onCustomerNameChange(s.customerName);
    onPyeongChange(s.pyeong);
    setFormSeed({
      customerName: s.customerName,
      nickname: s.nickname,
      phone: s.contactPhone || s.safePhone,
      memo: s.requestMemo,
      address: s.address,
    });
    setLastInquiryId(s.inquiryId);
    autoFilledKeyRef.current = `followup:${followupImport.key}`;
    const dial = s.contactPhone.trim() || s.safePhone.trim();
    if (dial.replace(/\D/g, '').length >= 4) {
      setSearchMode('phone');
      if (operatingCompanyId) void resolveByPhone(dial);
    }
  }, [followupImport?.key, operatingCompanyId, resolveByPhone]);

  useEffect(() => {
    if (!externalNameSearch?.text.trim() || mode !== 'existing') return;
    autoFilledKeyRef.current = null;
    setSearchMode('name');
    setNameSearch(externalNameSearch.text.trim());
    // eslint-disable-next-line react-hooks/exhaustive-deps -- key 가 바뀔 때만
  }, [externalNameSearch?.key, mode]);

  useEffect(() => {
    if (!externalPhoneSearch?.phone.trim()) return;
    autoFilledKeyRef.current = null;
    setNameSearch('');
    setFrozenSearch(null);
    setSearchMode('phone');
    // eslint-disable-next-line react-hooks/exhaustive-deps -- key 가 바뀔 때만
  }, [externalPhoneSearch?.key]);

  useEffect(() => {
    if (mode !== 'new') return;
    autoFilledKeyRef.current = null;
    setNameSearch('');
    setFormSeed({ customerName: '', nickname: '', phone: '', memo: '', address: '' });
    setLastInquiryId(null);
    setLookupImport(null);
  }, [mode]);

  const activeInquiryId = lastInquiryId ?? data?.inquiries?.[0]?.id ?? null;
  const existingInquiryForSave = useMemo<CrmIntakeExistingInquiry | null>(() => {
    if (mode !== 'existing' || !activeInquiryId) return null;
    const inq = data?.inquiries?.find((row) => row.id === activeInquiryId);
    if (!inq || !isCrmIntakeContinuableInquiryStatus(inq.status)) return null;
    return {
      id: inq.id,
      status: inq.status,
      memo: inq.memo,
      source: inq.source,
      createdAt: inq.createdAt,
    };
  }, [mode, activeInquiryId, data?.inquiries]);
  /** 찾은 기존 고객의 접수에 발주서가 등록돼 있으면 그 접수 */
  const activeOrderFormInquiry = useMemo(() => {
    if (mode !== 'existing' || !activeInquiryId) return null;
    const inq = data?.inquiries?.find((row) => row.id === activeInquiryId);
    return inq?.orderForm ? inq : null;
  }, [mode, activeInquiryId, data?.inquiries]);
  const activeCustomerMatch: 'new' | 'existing' | 'pick' | 'unknown' =
    mode === 'new' ? 'new' : data?.match === 'pick' ? 'pick' : data?.match === 'existing' ? 'existing' : 'unknown';

  /** 찾은 고객의 진행 중인 부재·보류 건 — 발주서를 발급하면 함께 목록에서 내린다 */
  const openFollowupIdsKey = useMemo(() => {
    if (activeCustomerMatch !== 'existing' || !data) return '';
    const tail = (raw: string | null | undefined) => (raw ?? '').replace(/\D/g, '').slice(-8);
    const customerTail = tail(data.customer.phone);
    const customerNameKey = (data.customer.name ?? '').replace(/\s+/g, '');
    return data.followups
      .filter((row) => ['REQUESTED', 'ABSENT', 'ON_HOLD', 'DEPOSIT_PENDING', 'CHAT'].includes(row.status))
      .filter((row) => {
        const samePhone =
          customerTail.length === 8 && [tail(row.customerPhone), tail(row.customerPhone2)].includes(customerTail);
        const sameName = customerNameKey.length >= 2 && row.customerName.replace(/\s+/g, '') === customerNameKey;
        return samePhone || sameName;
      })
      .slice(0, 5)
      .map((row) => row.id)
      .join(',');
  }, [activeCustomerMatch, data]);

  useEffect(() => {
    onContextChange?.({
      inquiryId: activeInquiryId,
      customerMatch: activeCustomerMatch,
      openFollowupIds: openFollowupIdsKey ? openFollowupIdsKey.split(',') : [],
    });
  }, [activeInquiryId, activeCustomerMatch, openFollowupIdsKey, onContextChange]);

  const intakeSeed = useMemo(
    () => ({
      ...formSeed,
      contactPhone,
      safePhone,
      pyeong,
    }),
    [formSeed, contactPhone, safePhone, pyeong],
  );

  useEffect(() => {
    if (soomgoImportFlashKey <= 0 || mode !== 'new') return;
    setFormSeed({ customerName: '', nickname: '', phone: '', memo: '', address: '' });
    autoFilledKeyRef.current = null;
  }, [soomgoImportFlashKey, mode]);

  const applyLookupData = (lookupData: TelecrmCustomerLookupDto, inquiryIndex = 0) => {
    const applied = buildCrmLookupApply(lookupData, inquiryIndex);
    if (!applied) return;
    onPricingReset?.();
    setFormSeed({
      customerName: applied.customerName,
      nickname: applied.nickname,
      phone: applied.contactPhone,
      memo: applied.formDraft.requestMemo ?? '',
      address: applied.address,
    });
    onContactPhoneChange(applied.contactPhone);
    onSafePhoneChange(applied.safePhone);
    onCustomerNameChange(applied.customerName);
    onPyeongChange(applied.pyeong);
    setLastInquiryId(applied.inquiryId);
    setLookupImport({ key: Date.now(), draft: applied.formDraft });
    onLookupApplied?.({
      customerName: applied.customerName,
      nickname: applied.nickname,
      address: applied.address,
      inquiryId: applied.inquiryId,
    });
    autoFilledKeyRef.current = `${searchMode}:${applied.contactPhone.replace(/\D/g, '')}`;
  };

  useEffect(() => {
    if (mode !== 'existing' || loading || !data || data.match !== 'existing') return;
    if (followupImport?.snapshot) return;
    if (autoFilledKeyRef.current?.startsWith('followup:')) return;
    // 전화번호로 찾았으면 번호, 이름·닉네임으로 찾아 한 사람만 나왔으면 그 이름으로 — 바로 접수란에 채움(숨고 방 이동 포함)
    const dialKey = searchMode === 'phone' ? outboundPhone.replace(/\D/g, '') : nameSearch.trim();
    const key = `${searchMode}:${dialKey}`;
    if (!dialKey || autoFilledKeyRef.current === key) return;
    applyLookupData(data);
    autoFilledKeyRef.current = key;
    setBookedNotice(detectCrmBookedNotice(data));
  }, [mode, loading, data, searchMode, outboundPhone, nameSearch, followupImport?.key]);

  const handleSelectCandidate = (row: TelecrmCustomerCandidateDto) => {
    onPricingReset?.();
    autoFilledKeyRef.current = null;
    onContactPhoneChange(row.customerPhone);
    onSafePhoneChange('');
    setSearchMode('phone');
    void resolveByPhone(row.customerPhone);
  };

  const handleSaved = async (result: CrmIntakeSubmitResult, meta?: CrmIntakeSavedMeta) => {
    if (meta?.freshStart) {
      setLastInquiryId(null);
      autoFilledKeyRef.current = null;
      setFormSeed({ customerName: '', nickname: '', phone: '', memo: '', address: '' });
    } else if (result.kind === 'inquiry') {
      setLastInquiryId(result.inquiryId);
    }
    const token = getToken();
    const autoTarget = soomgoAutoTarget?.() ?? { enabled: false, expectedChatId: null };
    // 자동 안내를 먼저 보낸다 — 저장 뒤 숨고 창이 채팅 목록으로 나가기 전에(나간 뒤면 방이 없어 못 보낸다)
    let autoNotice: string | null = null;
    if (token && autoTarget.enabled) {
      const auto = await trySoomgoFollowupAutoMessage(
        token,
        result.intakeKind,
        {
          customerName: result.customerName,
          nickname: result.nickname,
          marketerName: userName ?? undefined,
          operatingCompanyId,
        },
        soomgoBridgeStatus,
        { ...autoTarget, names: [result.nickname, result.customerName] },
      );
      autoNotice = noticeForSoomgoFollowupAutoSend(auto);
    }
    onSaved(meta);
    if (mode === 'existing') refresh();
    if (autoNotice) onDispatchNotice?.(autoNotice);
  };

  const openOrderIssue = (inquiryId: string | null) => {
    if (onOpenOrderIssue) {
      onOpenOrderIssue(inquiryId);
      return;
    }
    const base = '/admin/inquiries/order-issue';
    const url = inquiryId
      ? `${base}?pendingInquiryId=${encodeURIComponent(inquiryId)}`
      : base;
    window.open(`${window.location.origin}${url}`, '_blank', 'noopener,noreferrer');
  };

  const dialPhone = outboundPhone.trim();
  const canDial = dialPhone.replace(/\D/g, '').length >= 8;

  const handleCall = async () => {
    if (!canDial || !token) return;
    if (soomgoHiredOther) {
      const ok = await confirmDialog({
        title: '숨고에서 「다른 고수를 고용함」 상태입니다.',
        body: '재연락·통화는 권장하지 않습니다. 그래도 통화하시겠습니까?',
        confirmLabel: '통화하기',
      });
      if (!ok) return;
    }
    if (misoHiredOther) {
      const ok = await confirmDialog({
        title: '미소에서 「다른 업체 고용」 고객입니다.',
        body: '미소 채팅방에 다른 파트너가 선택되었다는 안내가 있습니다. 그래도 통화하시겠습니까?',
        confirmLabel: '통화하기',
      });
      if (!ok) return;
    }
    const matchedInquiry = data?.inquiries?.find((inq) => inq.id === activeInquiryId);
    const dispatchInquiryId =
      resolveTelecrmDispatchInquiryId(
        dialPhone,
        activeInquiryId,
        matchedInquiry?.customerPhone,
      ) ??
      findInquiryIdForDialPhone(dialPhone, data?.inquiries);
    const { autoNotice, callNotice } = await runTelecrmCallWithSoomgoAuto({
      token,
      dialPhone,
      telecrmCallOpts: {
        customerMatch: activeCustomerMatch,
        inquiryId: dispatchInquiryId,
      },
      soomgoCtx: {
        operatingCompanyId,
        customerName: formSeed.customerName,
        nickname: formSeed.nickname,
        marketerName: userName ?? undefined,
      },
      bridgeStatus: soomgoBridgeStatus,
      soomgoTarget: soomgoAutoTarget?.() ?? { enabled: false },
    });
    emitCrmWorkAction({ kind: 'call' });
    const notice = autoNotice ?? callNotice;
    if (notice) onDispatchNotice?.(notice);
  };

  const switchMode = (next: CrmCustomerMode) => {
    setFrozenSearch(null);
    if (next === 'new' && mode === 'existing') {
      setFormSeed({ customerName: '', nickname: '', phone: '', memo: '', address: '' });
      onCustomerNameChange('');
      onPyeongChange('');
      setLastInquiryId(null);
      autoFilledKeyRef.current = null;
    }
    onModeChange(next);
  };

  return (
    <CrmColumn
      accent="intake"
      title="접수 · 고객"
      subtitle="연락처 · 처리 구분"
      headerAction={
        onIntakeReset ? (
          <button
            type="button"
            onClick={onIntakeReset}
            title="접수란 초기화"
            aria-label="접수란 초기화"
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200/90 bg-white text-slate-500 shadow-sm transition-colors hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
          >
            <CrmIconReset className="h-4 w-4" />
          </button>
        ) : null
      }
    >
      <div ref={intakeFitRef} className="space-y-3" data-crm-intake-root>
        {workBrandBar ? <div className="min-w-0">{workBrandBar}</div> : null}
        <CrmSegment accent="intake" className="w-full flex flex-wrap">
          <CrmSegmentItem
            accent="intake"
            compact
            active={mode === 'new'}
            onClick={() => switchMode('new')}
            icon={<CrmIconIntake className="h-3 w-3" />}
          >
            신규
          </CrmSegmentItem>
          <CrmSegmentItem
            accent="intake"
            compact
            active={mode === 'existing'}
            onClick={() => switchMode('existing')}
            icon={<CrmIconSearch className="h-3 w-3" />}
          >
            기존
          </CrmSegmentItem>
        </CrmSegment>

        {mode === 'existing' ? (
          <>
            {/* 찾기 칸에 치는 것은 고객 정보를 고친 게 아니다 — 작업 기록에서 뺀다 */}
            <div data-crm-work-ignore>
            <CrmPhoneField
              label="전화번호·이름·닉네임으로 찾기"
              inputType="text"
              placeholder="010-1234-5678 또는 홍길동 · 닉네임"
              clearLabel="지우기"
              value={frozenSearch ? frozenSearch.text : searchMode === 'phone' ? outboundPhone : nameSearch}
              onChange={(v) => {
                setFrozenSearch(null);
                // 숫자(4자리 이상)만 있으면 전화번호, 글자가 섞이면 이름·닉네임으로 찾음
                if (looksLikePhoneQuery(v)) {
                  setSearchMode('phone');
                  onContactPhoneChange(v);
                  onSafePhoneChange('');
                } else {
                  setSearchMode('name');
                  setNameSearch(v);
                  if (searchMode === 'phone') {
                    onContactPhoneChange('');
                    onSafePhoneChange('');
                  }
                }
              }}
              onClear={() => {
                setFrozenSearch(null);
                onContactPhoneChange('');
                onSafePhoneChange('');
                setNameSearch('');
                setSearchMode('phone');
              }}
              canDial={searchMode === 'phone' && !frozenSearch && canDial}
              onCall={() => void handleCall()}
              callLabel={isTelecrmNativeApp() ? '앱 통화' : '통화'}
            />
            </div>

            {/* 발주서가 등록된 고객 — 발주서 기준 요약과 접수 수정의 「정보 보기·복사」 */}
            {activeOrderFormInquiry && !followupImport?.snapshot ? (
              <CrmOrderFormInfoBar inquiry={activeOrderFormInquiry} />
            ) : null}

            {/* 찾은 고객의 연락처 — 보고·고치고·바로 통화 (저장하면 그 접수 연락처가 바뀐다) */}
            {data && (data.match === 'existing' || existingInquiryForSave || (data.inquiries?.length ?? 0) > 0) && !followupImport?.snapshot ? (
              <div className="space-y-2 rounded-xl border border-emerald-100 bg-emerald-50/40 p-2.5">
                <p className="text-fluid-2xs font-semibold text-emerald-900">접수 고객 연락처</p>
                <CrmPhoneField
                  label="연락처"
                  value={contactPhone}
                  onChange={(v) => {
                    if (!frozenSearch) setFrozenSearch({ mode: searchMode, text: liveSearchText, contact: contactPhone, safe: safePhone });
                    onContactPhoneChange(v);
                    if (v.trim()) onContactUnknownChange(false);
                  }}
                  onClear={() => {
                    if (!frozenSearch) setFrozenSearch({ mode: searchMode, text: liveSearchText, contact: contactPhone, safe: safePhone });
                    onContactPhoneChange('');
                  }}
                  canDial={canDial}
                  onCall={() => void handleCall()}
                  callLabel={isTelecrmNativeApp() ? '앱 통화' : '통화'}
                />
                <CrmPhoneField
                  label="안심번호"
                  value={safePhone}
                  onChange={(v) => {
                    if (!frozenSearch) setFrozenSearch({ mode: searchMode, text: liveSearchText, contact: contactPhone, safe: safePhone });
                    onSafePhoneChange(v);
                  }}
                  onClear={() => {
                    if (!frozenSearch) setFrozenSearch({ mode: searchMode, text: liveSearchText, contact: contactPhone, safe: safePhone });
                    onSafePhoneChange('');
                  }}
                  canDial={false}
                  onCall={() => {}}
                  callLabel="통화"
                />
                {frozenSearch && activeInquiryId ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={phoneSaving || !(contactPhone.trim() || safePhone.trim())}
                      onClick={async () => {
                        if (!token || !activeInquiryId) return;
                        setPhoneSaving(true);
                        setPhoneSaveMsg(null);
                        try {
                          // 번호만 바꾼다 — 상태·메모 등 다른 접수 내용은 그대로
                          const stored = resolveCrmStoredPhones(contactPhone, safePhone);
                          await updateInquiry(token, activeInquiryId, {
                            customerPhone: stored.customerPhone,
                            customerPhone2: stored.customerPhone2,
                          });
                          setPhoneSaveMsg({ tone: 'ok', text: '연락처를 저장했어요.' });
                          // 새 번호로 다시 찾아 화면을 맞춘다
                          setFrozenSearch(null);
                          setSearchMode('phone');
                        } catch (e) {
                          setPhoneSaveMsg({ tone: 'error', text: e instanceof Error ? e.message : '저장하지 못했어요.' });
                        } finally {
                          setPhoneSaving(false);
                        }
                      }}
                      className="inline-flex h-8 items-center rounded-lg bg-emerald-700 px-3 text-fluid-xs font-semibold text-white disabled:opacity-50"
                    >
                      {phoneSaving ? '저장 중' : '번호 저장'}
                    </button>
                    <button
                      type="button"
                      disabled={phoneSaving}
                      onClick={() => {
                        // 고치기 전 번호로 되돌리기 — 붙잡아 둔 찾기 조건으로 다시 찾는다
                        const back = frozenSearch;
                        setFrozenSearch(null);
                        setPhoneSaveMsg(null);
                        onContactPhoneChange(back.contact);
                        onSafePhoneChange(back.safe);
                      }}
                      className="inline-flex h-8 items-center rounded-lg border border-slate-200 bg-white px-3 text-fluid-xs text-slate-700"
                    >
                      취소
                    </button>
                    <span className="text-fluid-2xs text-emerald-900/80">번호만 바뀌고 다른 접수 내용은 그대로예요.</span>
                  </div>
                ) : null}
                {phoneSaveMsg ? (
                  <p className={`text-fluid-2xs ${phoneSaveMsg.tone === 'ok' ? 'text-emerald-800' : 'text-rose-700'}`}>{phoneSaveMsg.text}</p>
                ) : null}
              </div>
            ) : null}

            {followupImport?.snapshot ? (
              <CrmLinkedCustomerPhones
                followupId={followupImport.snapshot.followupId}
                linkKey={followupImport.key}
                customerLabel={
                  followupImport.snapshot.nickname.trim() || followupImport.snapshot.customerName.trim() || '이 고객'
                }
                contactPhone={followupImport.snapshot.contactPhone}
                safePhone={followupImport.snapshot.safePhone}
                onSaved={(next) => {
                  setSearchMode('phone');
                  onContactPhoneChange(next.contactPhone);
                  onSafePhoneChange(next.safePhone);
                  if (next.contactPhone || next.safePhone) onContactUnknownChange(false);
                }}
              />
            ) : null}

            {lookupBlockedByBrand ? (
              <p className="rounded-xl border border-dashed border-amber-200 bg-amber-50/80 px-3 py-2 text-fluid-2xs leading-snug text-amber-900">
                작업 브랜드를 선택한 뒤 고객 이력을 조회할 수 있습니다.
              </p>
            ) : null}

            <CrmCustomerHistoryPanel
              data={lookupEnabled ? data : null}
              loading={lookupEnabled && loading}
              error={error}
              operatingCompanyId={operatingCompanyId}
              onSelectCandidate={handleSelectCandidate}
              onSelectInquiry={(row) => onOpenInquiryEdit(row.id)}
              onNewForCustomer={() => {
                if (data) applyLookupData(data);
              }}
              onDispatchNotice={onDispatchNotice}
              onSelectFollowup={onSelectFollowup}
            />
          </>
        ) : (
          <div className="space-y-3">
          {namesFirst ? <div ref={setNameSlotHost} /> : null}
          <CrmPhoneField
            label="안심번호"
            value={safePhone}
            onChange={onSafePhoneChange}
            onClear={() => onSafePhoneChange('')}
            canDial={false}
            onCall={() => {}}
            callLabel="통화"
            highlight={soomgoImportFlashKey > 0 && safePhone.trim().length > 0}
          />
          <CrmPhoneField
            label="연락처"
            value={contactPhone}
            onChange={(v) => {
              onContactPhoneChange(v);
              if (v.trim()) onContactUnknownChange(false);
            }}
            onClear={() => onContactPhoneChange('')}
            canDial={canDial}
            onCall={() => void handleCall()}
            callLabel={isTelecrmNativeApp() ? '앱 통화' : '통화'}
            highlight={soomgoImportFlashKey > 0 && contactPhone.trim().length > 0}
            phoneUnknown={contactUnknown}
            onPhoneUnknownChange={(checked) => {
              onContactUnknownChange(checked);
              if (checked) onContactPhoneChange('');
            }}
          />
          </div>
        )}

        <div ref={setHotSlotHost} />

        <div className="border-t border-emerald-100/80 pt-3">
          {soomgoImportBanner ? (
            <div className="mb-3 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-2 text-fluid-2xs leading-snug text-sky-950">
              <p className="font-semibold text-sky-900">가져온 정보</p>
              <p className="mt-0.5 whitespace-pre-wrap">{soomgoImportBanner}</p>
            </div>
          ) : null}
          <CrmIntakeForm
            seed={intakeSeed}
            initialFormDraft={lookupImport?.draft ?? initialFormDraft}
            lookupImportKey={lookupImport?.key ?? 0}
            seedSyncDisabled={Boolean(followupImport?.snapshot)}
            contactPhone={contactPhone}
            safePhone={safePhone}
            contactUnknown={contactUnknown}
            pyeong={pyeong}
            onPyeongChange={onPyeongChange}
            pyeongNote={pyeongNote}
            onFormChange={onFormChange}
            onSaved={handleSaved}
            lastInquiryId={lastInquiryId}
            onOpenOrderIssue={openOrderIssue}
            canSubmitKind={canSubmitKind}
            permissionsLoading={permissionsLoading}
            formResetKey={formResetKey}
            quotePayload={quotePayload}
            soomgoImportFlashKey={soomgoImportFlashKey}
            soomgoHiredOther={soomgoHiredOther}
            operatingCompanyId={operatingCompanyId}
            chatKey={chatKey}
            existingInquiry={existingInquiryForSave}
            linkedFollowupId={followupImport?.snapshot.followupId ?? null}
            linkedIdentity={
              followupImport?.snapshot
                ? {
                    customerName: followupImport.snapshot.customerName,
                    nickname: followupImport.snapshot.nickname,
                    contactPhone: followupImport.snapshot.contactPhone,
                    safePhone: followupImport.snapshot.safePhone,
                  }
                : null
            }
            linkedHotMark={followupImport?.snapshot.myHotMark ?? null}
            hotEditable={followupImport?.snapshot.myHotMarkEditable !== false}
            hotLinkKey={followupImport?.key ?? 0}
            hotSlotHost={hotSlotHost}
            nameSlotHost={namesFirst && mode === 'new' ? nameSlotHost : null}
            defaultLeadSource={defaultLeadSource}
            onSaveFlash={(flash) => setSaveFlash({ id: Date.now(), tone: flash.tone, text: flash.text })}
          />
          <CrmIntakeSaveNotice notice={saveFlash} onDone={() => setSaveFlash(null)} />
          {leaderMemoSlot ? <div className="mt-3">{leaderMemoSlot}</div> : null}
        </div>

        <CrmCallMemoSection phone={outboundPhone} inquiryId={activeInquiryId} resetKey={formResetKey} />
      </div>
      {bookedNotice ? (
        <CrmBookedNoticeDialog
          notice={bookedNotice}
          onOpenInquiry={(id) => onOpenInquiryEdit(id)}
          onClose={() => setBookedNotice(null)}
        />
      ) : null}
    </CrmColumn>
  );
}

import { CrmAreaCalcButton } from '../CrmAreaCalcButton';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { getToken } from '../../../stores/auth';
import { CrmDateAvailabilityHint } from './CrmDateAvailabilityHint';
import { ORDER_FOLLOWUP_STATUS_LABEL } from '../../../constants/orderFollowupStatus';
import { INQUIRY_STATUS_LABELS } from '../../inquiries/inquiriesUiParts';
import { confirmDialog } from '../../ui/Toast';
import { findSameNameOtherInquiries } from './crmSameNameCheck';
import { getInquiry } from '../../../api/inquiries';
import { isCrmIntakeContinuableInquiryStatus } from './crmIntakeSubmit';
import type { TelecrmConsultationQuotePayload } from '@shared/telecrmConsultationQuote';
import type { CrmIntakeFormSnapshot } from '../../../utils/crmIntakeDraft';
import {
  CRM_INTAKE_FOLLOWUP_DEFER_KINDS,
  submitCrmIntake,
  type CrmIntakeFormValues,
  type CrmIntakeKind,
  type CrmIntakeExistingInquiry,
  type CrmIntakeSubmitResult,
} from './crmIntakeSubmit';
import {
  checkOrderFollowupBooking,
  findSimilarOrderFollowups,
  saveOrderFollowupHotMark,
  type OrderFollowupBooking,
  type OrderFollowupCandidate,
  type OrderFollowupHotMark,
} from '../../../api/orderFollowups';
import { CrmSimilarFollowupDialog } from './CrmSimilarFollowupDialog';
import { CrmBookedCustomerDialog } from './CrmBookedCustomerDialog';
import { parseCrmIntakePyeong } from './crmIntakeValidation';
import { parseCrmRoomCountOrNull } from '../../../utils/crmSoomgoImport';
import { emitCrmWorkSaved } from '../../../hooks/useCrmWorkTracker';
import { resolveCrmStoredPhones } from '../../../utils/crmContactPhone';
import { FollowupHotIntakeSlot } from '../followup/FollowupHotIntakeSlot';
import type { HotMarkDraft } from '../followup/FollowupHotMarkPopover';
import { confirmAlreadySavedIntake } from './CrmIntakeSaveNotice';
import { crmIntakePermissionLabel } from './crmIntakeValidation';
import { crmFieldCompactClass } from '../crmUi';
import { HelpTooltip } from '../../ui/HelpTooltip';

/** 접수란 입력 칸 — 높이 36px 통일 */
const crmIntakeFieldClass = `${crmFieldCompactClass} h-9`;
/** 접수란 칸 이름 */
const crmIntakeLabelClass = 'mb-1 block whitespace-nowrap text-fluid-2xs font-semibold text-slate-700';
import { CrmRequestMemoField } from './CrmRequestMemoField';
import { memoSaysLoft } from '../../../utils/crmLoftDetect';
import { InquiryLeadSourceSelect } from '../../inquiry/InquiryLeadSourceSelect';
import { CollaborationMarketerSelect } from '../../inquiry/CollaborationMarketerSelect';
import { useCollaborationMarketerOptions } from '../../../hooks/useCollaborationMarketerOptions';
import { useAdminStaffSession } from '../../../hooks/useAdminStaffSession';
import { useCrmPropertyChoiceOptions } from './useCrmPropertyChoiceOptions';
import type { TelecrmPropertyChoiceOption } from '@shared/telecrmQuoteCrewLearning';
import { telecrmMemoHasCheck, toggleTelecrmMemoCheck } from '@shared/telecrmQuoteCrewLearning';
import { fetchTelecrmAiQuoteCheckFields } from '../../../api/telecrmQuoteCrewLearning';

/** 저장값이 지금 선택지에 없으면(예전 글) 그 글을 그대로 보여 줌 — 영문 코드는 「이전 선택」으로 */
function choiceListWithCurrent(
  options: TelecrmPropertyChoiceOption[],
  current: string,
): TelecrmPropertyChoiceOption[] {
  const v = current.trim();
  if (!v || options.some((o) => o.value === v)) return options;
  const label = /[가-힣]/.test(v) ? v : '이전 선택';
  return [...options, { value: v, label }];
}

export type CrmIntakeTargetIdentity = {
  customerName: string;
  nickname: string;
  contactPhone: string;
  safePhone: string;
};

function identityDigits(id: CrmIntakeTargetIdentity): string[] {
  return [id.contactPhone, id.safePhone].map((p) => p.replace(/\D/g, '')).filter((d) => d.length >= 8);
}

/** 이름·닉네임·번호 중 하나라도 같으면 같은 고객으로 본다 */
function sameIntakeCustomer(a: CrmIntakeTargetIdentity, b: CrmIntakeTargetIdentity): boolean {
  const nameA = a.customerName.trim();
  const nameB = b.customerName.trim();
  if (nameA && nameA !== '고객' && nameA === nameB) return true;
  const nickA = a.nickname.trim();
  if (nickA && nickA === b.nickname.trim()) return true;
  const digitsB = identityDigits(b);
  return identityDigits(a).some((d) => digitsB.includes(d));
}

const KIND_OPTIONS: { value: CrmIntakeKind; label: string; hint: string }[] = [
  { value: 'absent', label: ORDER_FOLLOWUP_STATUS_LABEL.ABSENT, hint: '부재현황' },
  { value: 'hold', label: ORDER_FOLLOWUP_STATUS_LABEL.ON_HOLD, hint: '부재현황' },
  { value: 'requested', label: ORDER_FOLLOWUP_STATUS_LABEL.REQUESTED, hint: '부재현황' },
  { value: 'chat', label: `💬 ${ORDER_FOLLOWUP_STATUS_LABEL.CHAT}`, hint: '전화번호 없이 채팅으로 상담 중 — 번호가 없으면 자동으로 골라져요' },
  { value: 'consultDone', label: `✓ ${ORDER_FOLLOWUP_STATUS_LABEL.CONSULT_DONE}`, hint: '더 상담하지 않아도 되는 고객 — 다시 저장되지 않고 전화 목록에서 빠져요' },
  { value: 'deposit', label: ORDER_FOLLOWUP_STATUS_LABEL.DEPOSIT_PENDING, hint: '접수·부재 연동' },
  { value: 'reserved', label: ORDER_FOLLOWUP_STATUS_LABEL.RESERVED, hint: '접수·부재 연동' },
  { value: 'received', label: INQUIRY_STATUS_LABELS.RECEIVED, hint: '예약완료 접수' },
];

/**
 * 예약금 대기·입금 완료·예약완료는 발주서를 발급하는 과정에서 저절로 생기는 상태라 고르는 단추에서 뺀다.
 * (이미 그 상태로 불러온 건만 지금 상태로 보여 준다)
 */
const HIDDEN_KINDS: ReadonlySet<CrmIntakeKind> = new Set<CrmIntakeKind>(['deposit', 'reserved', 'received']);

export type CrmIntakeSavedMeta = {
  /** true — 「저장」: 접수란·견적 초기화 (「저장 후 계속」은 false) */
  freshStart?: boolean;
  /** 부재·보류로 저장했을 때 그 건 — 이어서 발주서를 발급하면 이 건을 목록에서 내린다 */
  followupId?: string | null;
};

export function CrmIntakeForm({
  seed,
  initialFormDraft,
  contactPhone,
  safePhone,
  contactUnknown,
  pyeong,
  onPyeongChange,
  pyeongNote = null,
  onFormChange,
  onSaved,
  lastInquiryId,
  onOpenOrderIssue,
  canSubmitKind,
  permissionsLoading,
  formResetKey = 0,
  quotePayload = null,
  soomgoImportFlashKey = 0,
  soomgoHiredOther = false,
  lookupImportKey = 0,
  seedSyncDisabled = false,
  operatingCompanyId = null,
  chatKey = null,
  existingInquiry = null,
  linkedFollowupId = null,
  linkedIdentity = null,
  linkedHotMark = null,
  hotEditable = true,
  hotLinkKey = 0,
  hotSlotHost = null,
  nameSlotHost = null,
  defaultLeadSource,
  onSaveFlash,
}: {
  seed: Partial<CrmIntakeFormValues> & { pyeong?: string };
  initialFormDraft?: Partial<CrmIntakeFormSnapshot> | null;
  lookupImportKey?: number;
  seedSyncDisabled?: boolean;
  contactPhone: string;
  safePhone: string;
  contactUnknown: boolean;
  pyeong: string;
  onPyeongChange: (v: string) => void;
  pyeongNote?: ReactNode;
  onFormChange?: (snapshot: CrmIntakeFormSnapshot) => void;
  onSaved: (result: CrmIntakeSubmitResult, meta?: CrmIntakeSavedMeta) => void;
  lastInquiryId: string | null;
  operatingCompanyId?: string | null;
  /** 접수란이 속한 숨고 채팅방 / 미소 고객 번호(sg:… / miso:…) */
  chatKey?: string | null;
  onOpenOrderIssue?: (inquiryId: string | null) => void;
  canSubmitKind: (kind: CrmIntakeKind) => boolean;
  permissionsLoading?: boolean;
  formResetKey?: number;
  quotePayload?: TelecrmConsultationQuotePayload | null;
  soomgoImportFlashKey?: number;
  soomgoHiredOther?: boolean;
  /** 기존 고객 — 진행 중 접수에 이어서 저장 */
  existingInquiry?: CrmIntakeExistingInquiry | null;
  /** 부재·보류에서 가져온 건. 있으면 가망 표시를 그 건에 바로 저장 */
  linkedFollowupId?: string | null;
  /** 불러온 부재·보류의 이름·번호 — 접수란이 다른 고객으로 바뀌었으면 그 줄에 덮어쓰지 않는다 */
  linkedIdentity?: CrmIntakeTargetIdentity | null;
  linkedHotMark?: OrderFollowupHotMark | null;
  hotEditable?: boolean;
  hotLinkKey?: number;
  /** 연락처·조회 결과 바로 아래. 없으면 그리지 않는다 */
  hotSlotHost?: HTMLElement | null;
  /** 있으면 닉네임·고객명 칸을 이 자리(연락처 위)에 그린다 — 미소 연동 중 */
  nameSlotHost?: HTMLElement | null;
  /** 유입 경로가 비어 있으면 이 값으로 (미소 연동 중 = 미소) */
  defaultLeadSource?: string;
  /** 폼 초기화 후에도 남도록 접수란 밖에서 띄운다 */
  onSaveFlash: (flash: { tone: 'ok' | 'err'; text: string }) => void;
}) {
  const [customerName, setCustomerName] = useState('');
  const [nickname, setNickname] = useState('');
  const [preferredMoveInCleanYmd, setPreferredMoveInCleanYmd] = useState('');
  const [address, setAddress] = useState('');
  const [requestMemo, setRequestMemo] = useState('');
  const [roomCount, setRoomCount] = useState('');
  const [bathroomCount, setBathroomCount] = useState('');
  const [balconyCount, setBalconyCount] = useState('');
  const [propertyType, setPropertyType] = useState('');
  const [buildingType, setBuildingType] = useState('');
  const [isOneRoom, setIsOneRoom] = useState(false);
  const [oneRoomLoft, setOneRoomLoft] = useState<boolean | null>(null);
  /** AI 견적 보조 체크 칸(설정에서 말로 만든 것) — 창으로 돌아올 때마다 다시 읽어 새 칸이 바로 보이게 */
  const [quoteCheckFields, setQuoteCheckFields] = useState<string[]>([]);
  useEffect(() => {
    const load = () => {
      const t = getToken();
      if (!t) return;
      void fetchTelecrmAiQuoteCheckFields(t)
        .then((r) => setQuoteCheckFields(r.items.filter((f) => f.isActive).map((f) => f.label)))
        .catch(() => {
          /* 체크 칸 없이도 접수는 가능 */
        });
    };
    load();
    window.addEventListener('focus', load);
    return () => window.removeEventListener('focus', load);
  }, []);
  const [oneRoomSlidingPartition, setOneRoomSlidingPartition] = useState<boolean | null>(null);
  const [structureBalconyNonExpanded, setStructureBalconyNonExpanded] = useState<boolean | null>(null);
  const [structurePartitionWall, setStructurePartitionWall] = useState<boolean | null>(null);
  const [structureOutdoorTerrace, setStructureOutdoorTerrace] = useState<boolean | null>(null);
  const propertyChoices = useCrmPropertyChoiceOptions();
  const [kind, setKind] = useState<CrmIntakeKind>('absent');
  const [goldDb, setGoldDb] = useState(false);
  const [leadSource, setLeadSource] = useState('');
  const [collaborationMarketerId, setCollaborationMarketerId] = useState('');
  const [extractPlatform, setExtractPlatform] = useState<'miso' | 'soomgo' | undefined>(undefined);
  const collaborationMarketerOptions = useCollaborationMarketerOptions(getToken());
  const { userId: crmUserId, userName: crmUserName, role: crmUserRole } = useAdminStaffSession();
  const [showMore, setShowMore] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [pendingHot, setPendingHot] = useState<HotMarkDraft | null>(null);
  const [hotSession, setHotSession] = useState<{
    followupId: string;
    mark: OrderFollowupHotMark | null;
  } | null>(null);
  const [savedFollowupId, setSavedFollowupId] = useState<string | null>(null);
  const [savedIdentity, setSavedIdentity] = useState<CrmIntakeTargetIdentity | null>(null);
  /** 상담사가 「새 고객으로」를 고르면 이어 저장을 끈다 */
  const [targetDetached, setTargetDetached] = useState(false);
  const [similarAsk, setSimilarAsk] = useState<{
    candidates: OrderFollowupCandidate[];
    opts: { keepForm: boolean; incrementDefer?: boolean; bookingChecked?: boolean };
  } | null>(null);
  /** 부재·보류로 저장하려는데 이미 서비스 접수에 있는 고객 — 그래도 저장할지 묻는다 */
  const [bookedAsk, setBookedAsk] = useState<{
    booking: OrderFollowupBooking;
    opts: { keepForm: boolean; incrementDefer?: boolean; bookingChecked?: boolean };
    pickedTargetId?: string | null;
  } | null>(null);

  const canSave = canSubmitKind(kind);

  useEffect(() => {
    if (seedSyncDisabled) return;
    setCustomerName(seed.customerName ?? '');
    setNickname(seed.nickname ?? '');
    setAddress(seed.address ?? '');
  }, [seed.customerName, seed.nickname, seed.address, seedSyncDisabled]);

  const appliedDraftRef = useRef(0);

  useEffect(() => {
    setCustomerName('');
    setNickname('');
    setPreferredMoveInCleanYmd('');
    setAddress('');
    setRequestMemo('');
    setRoomCount('');
    setBathroomCount('');
    setBalconyCount('');
    setPropertyType('');
    setBuildingType('');
    setIsOneRoom(false);
    setKind('absent');
    setGoldDb(false);
    setLeadSource('');
    setCollaborationMarketerId('');
    setExtractPlatform(undefined);
    setShowMore(false);
    setErr(null);
    setPendingHot(null);
    setHotSession(null);
    setSavedFollowupId(null);
    setSavedIdentity(null);
    setTargetDetached(false);
    setSimilarAsk(null);
    appliedDraftRef.current = 0;
  }, [formResetKey]);

  useEffect(() => {
    setSavedFollowupId(null);
    setSavedIdentity(null);
    setTargetDetached(false);
  }, [linkedFollowupId]);

  // 이어서 저장할 줄 — 접수란의 이름·닉네임·번호가 그 고객과 하나도 안 맞으면 다른 고객으로 본다
  const currentIdentity: CrmIntakeTargetIdentity = { customerName, nickname, contactPhone, safePhone };
  const linkedTarget =
    linkedFollowupId && (!linkedIdentity || sameIntakeCustomer(linkedIdentity, currentIdentity))
      ? { id: linkedFollowupId, identity: linkedIdentity }
      : null;
  const savedTarget =
    savedFollowupId && savedIdentity && sameIntakeCustomer(savedIdentity, currentIdentity)
      ? { id: savedFollowupId, identity: savedIdentity }
      : null;
  const activeTarget = targetDetached ? null : (linkedTarget ?? savedTarget);
  const isFollowupKind = CRM_INTAKE_FOLLOWUP_DEFER_KINDS.has(kind);

  useEffect(() => {
    setPendingHot(null);
    setHotSession(null);
  }, [hotLinkKey]);

  useEffect(() => {
    if (!initialFormDraft) return;
    if (initialFormDraft.customerName != null) setCustomerName(initialFormDraft.customerName);
    if (initialFormDraft.nickname != null) setNickname(initialFormDraft.nickname);
    if (initialFormDraft.address != null) setAddress(initialFormDraft.address);
    if (initialFormDraft.preferredMoveInCleanYmd != null) {
      setPreferredMoveInCleanYmd(initialFormDraft.preferredMoveInCleanYmd);
    }
    if (initialFormDraft.requestMemo != null) setRequestMemo(initialFormDraft.requestMemo);
    if (initialFormDraft.roomCount != null) setRoomCount(initialFormDraft.roomCount);
    if (initialFormDraft.bathroomCount != null) setBathroomCount(initialFormDraft.bathroomCount);
    if (initialFormDraft.balconyCount != null) setBalconyCount(initialFormDraft.balconyCount);
    if (initialFormDraft.propertyType != null) setPropertyType(initialFormDraft.propertyType);
    if (initialFormDraft.buildingType != null) setBuildingType(initialFormDraft.buildingType);
    if (initialFormDraft.isOneRoom != null) setIsOneRoom(initialFormDraft.isOneRoom);
    setOneRoomLoft(initialFormDraft.oneRoomLoft ?? null);
    setOneRoomSlidingPartition(
      initialFormDraft.isOneRoom ? (initialFormDraft.oneRoomSlidingPartition ?? null) : null,
    );
    setStructureBalconyNonExpanded(initialFormDraft.structureBalconyNonExpanded ?? null);
    setStructurePartitionWall(initialFormDraft.structurePartitionWall ?? null);
    setStructureOutdoorTerrace(initialFormDraft.structureOutdoorTerrace ?? null);
    if (initialFormDraft.kind != null) setKind(initialFormDraft.kind);
    if (initialFormDraft.goldDb != null) setGoldDb(initialFormDraft.goldDb);
    if (initialFormDraft.leadSource != null) setLeadSource(initialFormDraft.leadSource);
    if (initialFormDraft.extractPlatform != null) setExtractPlatform(initialFormDraft.extractPlatform);
    if (
      initialFormDraft.extractPlatform === 'soomgo' ||
      initialFormDraft.extractPlatform === 'miso' ||
      initialFormDraft.leadSource?.trim() ||
      initialFormDraft.address ||
      initialFormDraft.preferredMoveInCleanYmd ||
      initialFormDraft.requestMemo ||
      initialFormDraft.roomCount?.trim() ||
      initialFormDraft.bathroomCount?.trim() ||
      initialFormDraft.balconyCount?.trim() ||
      initialFormDraft.propertyType?.trim() ||
      initialFormDraft.buildingType?.trim() ||
      initialFormDraft.isOneRoom ||
      pyeong.trim()
    ) {
      setShowMore(true);
    }
    appliedDraftRef.current = soomgoImportFlashKey;
  }, [initialFormDraft, soomgoImportFlashKey, lookupImportKey, pyeong, formResetKey]);

  useEffect(() => {
    if (kind === 'received') setShowMore(true);
  }, [kind]);

  // 전화번호가 없으면 처리 구분을 「채팅」으로 자동 선택 — 번호가 들어오면 자동으로 고른 것만 「부재」로 되돌린다
  const autoChatRef = useRef(false);
  const hasAnyPhone = [contactPhone, safePhone].some((p) => p.replace(/\D/g, '').length >= 4);
  useEffect(() => {
    setKind((prev) => {
      if (!hasAnyPhone && (prev === 'absent' || prev === 'requested')) {
        autoChatRef.current = true;
        return 'chat';
      }
      if (hasAnyPhone && prev === 'chat' && autoChatRef.current) {
        autoChatRef.current = false;
        return 'absent';
      }
      return prev;
    });
  }, [hasAnyPhone, formResetKey, lookupImportKey, soomgoImportFlashKey, initialFormDraft]);

  useEffect(() => {
    if (oneRoomLoft != null) return;
    if (!memoSaysLoft(requestMemo)) return;
    setOneRoomLoft(true);
  }, [oneRoomLoft, requestMemo]);

  useEffect(() => {
    if (!onFormChange) return;
    const t = window.setTimeout(() => {
      onFormChange({
        customerName,
        nickname,
        address,
        preferredMoveInCleanYmd,
        requestMemo,
        roomCount,
        bathroomCount,
        balconyCount,
        propertyType,
        buildingType,
        isOneRoom,
        oneRoomLoft,
        oneRoomSlidingPartition,
        structureBalconyNonExpanded,
        structurePartitionWall,
        structureOutdoorTerrace,
        kind,
        goldDb,
        leadSource,
        extractPlatform,
      });
    }, 400);
    return () => window.clearTimeout(t);
  }, [
    customerName,
    nickname,
    address,
    preferredMoveInCleanYmd,
    requestMemo,
    roomCount,
    bathroomCount,
    balconyCount,
    propertyType,
    buildingType,
    isOneRoom,
    oneRoomLoft,
    oneRoomSlidingPartition,
    structureBalconyNonExpanded,
    structurePartitionWall,
    structureOutdoorTerrace,
    kind,
    goldDb,
    leadSource,
    extractPlatform,
    onFormChange,
  ]);

  const flashSaveError = (text: string) => {
    setErr(text);
    onSaveFlash({ tone: 'err', text });
  };

  const submit = async (
    opts: { keepForm: boolean; incrementDefer?: boolean; bookingChecked?: boolean },
    /** undefined = 알아서 정함, null = 새 고객으로, 문자열 = 그 줄에 저장 */
    pickedTargetId?: string | null,
  ) => {
    const { keepForm, incrementDefer = false } = opts;
    const token = getToken();
    if (!token) return;
    if (!canSubmitKind(kind)) {
      flashSaveError(`${crmIntakePermissionLabel(kind)} 권한이 필요합니다.`);
      return;
    }
    if (!operatingCompanyId) {
      flashSaveError('작업 브랜드가 선택되지 않았습니다. 상단에서 브랜드를 선택해 주세요.');
      return;
    }
    if (incrementDefer && !CRM_INTAKE_FOLLOWUP_DEFER_KINDS.has(kind)) {
      flashSaveError('부재+1은 요청·부재·보류 처리 구분에서만 사용할 수 있습니다.');
      return;
    }
    let targetFollowupId: string | null = pickedTargetId === undefined ? (activeTarget?.id ?? null) : pickedTargetId;
    setSaving(true);
    setErr(null);
    try {
      // 부재·보류로 저장하기 전 — 이미 서비스 접수(발주서 작성·예약 등)에 있는 고객이면 저장할지 먼저 묻는다
      if (isFollowupKind && !opts.bookingChecked) {
        try {
          const stored = resolveCrmStoredPhones(contactPhone, safePhone);
          const check = await checkOrderFollowupBooking(token, {
            customerName: customerName.trim(),
            nickname: nickname.trim() || null,
            customerPhone: stored.customerPhone,
            customerPhone2: stored.customerPhone2,
            address: address.trim() || null,
            memo: requestMemo.trim() || null,
            areaPyeong: parseCrmIntakePyeong(pyeong),
            roomCount: parseCrmRoomCountOrNull(roomCount),
            bathroomCount: parseCrmRoomCountOrNull(bathroomCount),
            isOneRoom: isOneRoom === true,
            preferredMoveInCleaningDate: preferredMoveInCleanYmd.trim() || null,
            leadSource: leadSource.trim() || null,
            operatingCompanyId,
            ...(chatKey ? { chatKey } : {}),
          });
          const b = check.booking;
          if (b && (b.level === 'booked' || b.level === 'otherBrand' || b.level === 'suspect')) {
            setBookedAsk({ booking: b, opts, pickedTargetId });
            return;
          }
        } catch {
          /* 확인을 못 해도 저장은 그대로 한다 */
        }
        opts = { ...opts, bookingChecked: true };
      }
      // 이어 저장할 줄이 없으면, 번호는 안 겹쳐도 이름이 같은 부재·보류가 있는지 먼저 묻는다
      if (pickedTargetId === undefined && !targetFollowupId && isFollowupKind) {
        try {
          const stored = resolveCrmStoredPhones(contactPhone, safePhone);
          const similar = await findSimilarOrderFollowups(token, {
            customerName: customerName.trim(),
            nickname: nickname.trim() || null,
            leadSource: leadSource.trim() || null,
            customerPhone: stored.customerPhone,
            customerPhone2: stored.customerPhone2,
            operatingCompanyId,
          });
          if (similar.items.length > 0) {
            setSimilarAsk({ candidates: similar.items, opts });
            return;
          }
        } catch {
          /* 후보를 못 찾아도 저장은 그대로 한다 */
        }
      }
      targetFollowupId = targetFollowupId ?? null;
      // 예전 고객(청소일이 이미 지난 접수)에 덮어쓰려 할 때 — 옛 채팅을 보다 나가면서 무심코 「네, 저장」을 눌러 옛 접수의 이름·주소가 바뀌던 일 막기
      if (existingInquiry?.id) {
        const old = await getInquiry(token, existingInquiry.id).catch(() => null);
        const ymd = typeof old?.preferredDate === 'string' ? old.preferredDate.slice(0, 10) : '';
        const todayYmd = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
        if (ymd && ymd < todayYmd) {
          const [, m, d] = ymd.split('-');
          const label = (INQUIRY_STATUS_LABELS as Record<string, string>)[String(old?.status ?? '')] ?? '';
          const ok = await confirmDialog({
            title: '이미 지난 예약이에요',
            body: `이 고객은 ${Number(m)}월 ${Number(d)}일 청소${label ? ` · ${label}` : ''}로 끝난 예전 접수예요. 저장하면 그 예전 접수의 이름·주소 같은 내용이 지금 접수란 내용으로 바뀌어요. 정말 고칠 때만 저장하세요.`,
            confirmLabel: '예전 접수 고치기',
            cancelLabel: '저장 안 함',
            danger: true,
          });
          if (!ok) return;
        }
      }
      // 새 접수를 만들 때 — 이름이 같은 다른 고객(전화번호가 다른 사람)이 있으면 같은 사람인지 먼저 묻는다
      const continuing = Boolean(existingInquiry?.id) && isCrmIntakeContinuableInquiryStatus(existingInquiry?.status);
      // 예약완료는 보통 발주서를 내는 과정에서 생긴다 — CRM에서 바로 새 「예약완료」 접수를 만들 때는 한 번 더 묻는다
      if (kind === 'received' && !continuing) {
        const ok = await confirmDialog({
          title: '「예약완료」로 저장할까요?',
          body: '저장하면 이 고객이 서비스접수 목록에 「예약완료」로 새로 올라가요. 아직 예약이 확정되지 않았다면 「저장 안 함」을 누르고 처리 구분을 부재·보류 등으로 바꿔 주세요.',
          confirmLabel: '예약완료로 저장',
          cancelLabel: '저장 안 함',
          danger: true,
        });
        if (!ok) return;
      }
      if (kind === 'received' && !continuing && customerName.trim().length >= 2) {
        const stored = resolveCrmStoredPhones(contactPhone, safePhone);
        const others = await findSameNameOtherInquiries(token, {
          name: customerName.trim(),
          nickname: nickname.trim(),
          phones: [stored.customerPhone, stored.customerPhone2 ?? ''],
          operatingCompanyId,
        }).catch(() => []);
        if (others.length) {
          const ok = await confirmDialog({
            title: `이름이 같은 다른 고객이 ${others.length}명 있어요`,
            body: (
              <div className="space-y-1">
                <p>전화번호가 달라서 다른 사람으로 보여요. 같은 사람이면 그 접수에서 이어서 처리해 주세요.</p>
                <ul className="list-disc pl-4">
                  {others.slice(0, 4).map((o) => (
                    <li key={o.id}>{o.line}</li>
                  ))}
                </ul>
              </div>
            ),
            confirmLabel: '다른 사람 — 새로 저장',
            cancelLabel: '저장 안 함',
          });
          if (!ok) return;
        }
      }
      const result = await submitCrmIntake(
        token,
        {
          customerName,
          nickname,
          contactPhone,
          safePhone,
          contactUnknown,
          requestMemo,
          preferredMoveInCleanYmd,
          address,
          roomCount,
          bathroomCount,
          balconyCount,
          propertyType,
          buildingType,
          isOneRoom,
          oneRoomLoft,
          oneRoomSlidingPartition,
          structureBalconyNonExpanded,
          structurePartitionWall,
          structureOutdoorTerrace,
          kind,
          goldDb,
          leadSource,
          collaborationMarketerId: collaborationMarketerId.trim() || undefined,
          extractPlatform,
        },
        pyeong,
        {
          operatingCompanyId,
          quotePayload,
          incrementDefer,
          existingInquiry,
          targetFollowupId,
          chatKey,
        },
      );
      const freshStart = incrementDefer || !keepForm;
      emitCrmWorkSaved({
        intakeKind: result.intakeKind,
        followupId: result.kind === 'followup' ? (result.followupId ?? null) : null,
        inquiryId: result.kind === 'inquiry' ? result.inquiryId : null,
        freshStart,
      });
      if (result.kind === 'followup' && result.followupId && pendingHot) {
        const saved = await saveOrderFollowupHotMark(token, result.followupId, pendingHot);
        window.dispatchEvent(new Event('crm-hot-summary-refresh'));
        if (!freshStart) {
          setHotSession({ followupId: result.followupId, mark: saved.myHotMark });
          setPendingHot(null);
        }
      }
      if (result.kind === 'followup' && result.followupId && !freshStart) {
        setSavedFollowupId(result.followupId);
        setSavedIdentity(currentIdentity);
        setTargetDetached(false);
      }
      setSimilarAsk(null);
      setBookedAsk(null);
      if (result.alreadySaved) {
        await confirmAlreadySavedIntake({ result, contactPhone, safePhone });
      } else {
        const kindLabel = KIND_OPTIONS.find((opt) => opt.value === result.intakeKind)?.label ?? '';
        const parts = ['저장했어요', result.customerName.trim() || '고객', kindLabel];
        if (incrementDefer) parts.push('부재+1');
        onSaveFlash({ tone: 'ok', text: parts.filter(Boolean).join(' · ') });
      }
      onSaved(result, { freshStart, followupId: result.kind === 'followup' ? (result.followupId ?? null) : null });
    } catch (e) {
      flashSaveError(e instanceof Error ? e.message : '저장 실패');
    } finally {
      setSaving(false);
    }
  };

  const canDeferIncrement = CRM_INTAKE_FOLLOWUP_DEFER_KINDS.has(kind);

  const flashRing =
    soomgoImportFlashKey > 0
      ? 'ring-2 ring-sky-400/80 ring-offset-1 transition-shadow duration-500'
      : '';

  const hotSlot: ReactNode = (
    <FollowupHotIntakeSlot
      followupId={hotSession?.followupId ?? linkedFollowupId}
      mark={hotSession ? hotSession.mark : (linkedHotMark ?? null)}
      editable={hotEditable}
      pending={pendingHot}
      onPendingChange={setPendingHot}
      onServerMark={(mark) => {
        if (!linkedFollowupId) return;
        setHotSession({ followupId: linkedFollowupId, mark });
        setPendingHot(null);
      }}
      disabled={saving}
    />
  );

  // 유입 경로 기본값(미소 연동 중 = 미소). 다른 초기화 효과보다 뒤에 두어야 마지막에 적용된다.
  useEffect(() => {
    if (defaultLeadSource && !leadSource.trim()) setLeadSource(defaultLeadSource);
  }, [defaultLeadSource, leadSource, formResetKey, initialFormDraft]);

  const namesBlock = (
    <div className="grid grid-cols-2 gap-2">
      <div className="block min-w-0">
        <span className="mb-1 flex items-center gap-1 whitespace-nowrap text-fluid-2xs font-semibold text-slate-700">
          <label htmlFor="crm-intake-nickname">닉네임 · 호칭</label>
          <HelpTooltip
            text="최초 통화는 닉네임만으로 저장 가능합니다. 고객명은 통화·발주서 확인 후 입력하세요."
            className="[&>div]:-left-20 [&>div]:w-64 [&>div]:font-normal"
          />
        </span>
        <input
          id="crm-intake-nickname"
          type="text"
          value={nickname}
          onChange={(e) => setNickname(e.target.value)}
          placeholder="어머님, 관리실"
          className={`${crmIntakeFieldClass} ${soomgoImportFlashKey > 0 && nickname.trim() ? flashRing : ''}`}
          disabled={saving}
        />
      </div>
      <label className="block min-w-0">
        <span className="mb-1 flex flex-nowrap items-center gap-1.5 whitespace-nowrap text-fluid-2xs font-semibold text-slate-700">
          <span>고객명</span>
          {soomgoHiredOther ? (
            <span className="rounded-lg border border-amber-200 bg-amber-100 px-1.5 py-0 text-fluid-2xs font-semibold text-amber-900">
              다른 고수 고용
            </span>
          ) : null}
        </span>
        <input
          type="text"
          value={customerName}
          onChange={(e) => setCustomerName(e.target.value)}
          placeholder="확인 후 입력"
          className={`${crmIntakeFieldClass} ${soomgoImportFlashKey > 0 && customerName.trim() ? flashRing : ''}`}
          disabled={saving}
        />
      </label>
    </div>
  );

  return (
    <>
    {hotSlotHost ? createPortal(hotSlot, hotSlotHost) : null}
    <div className="space-y-3" data-crm-intake-root>
      {soomgoHiredOther ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-fluid-2xs leading-snug text-amber-950">
          <span className="font-semibold text-amber-900">다른 고수 고용</span>
          {' '}
          — 숨고 채팅 목록에 「다른 고수를 고용함」이 표시됩니다. 재연락·통화를 권장하지 않습니다.
        </div>
      ) : null}
      {nameSlotHost ? createPortal(namesBlock, nameSlotHost) : namesBlock}
      <fieldset>
        <legend className="mb-1 text-fluid-2xs font-semibold text-slate-700">처리 구분</legend>
        <div className="flex flex-wrap gap-1">
          {KIND_OPTIONS.filter((opt) => !HIDDEN_KINDS.has(opt.value) || kind === opt.value).map((opt) => (
            <button
              key={opt.value}
              type="button"
              title={opt.hint}
              onClick={() => {
                autoChatRef.current = false;
                setKind(opt.value);
              }}
              disabled={saving}
              className={`inline-flex h-7 items-center rounded-lg border px-2 text-fluid-2xs font-semibold whitespace-nowrap transition-colors ${
                kind === opt.value
                  ? 'border-emerald-600 bg-emerald-600 text-white shadow-sm'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-emerald-200 hover:bg-emerald-50/80'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </fieldset>

      <div className="grid grid-cols-2 gap-2">
      <div className="min-w-0">
      <CollaborationMarketerSelect
        value={collaborationMarketerId}
        onChange={setCollaborationMarketerId}
        marketerOptions={collaborationMarketerOptions}
        excludeMarketerId={crmUserId}
        meUser={
          crmUserId && crmUserName
            ? { id: crmUserId, name: crmUserName, role: crmUserRole ?? undefined }
            : null
        }
        disabled={saving}
        labelClassName="mb-1 whitespace-nowrap text-fluid-2xs font-semibold text-slate-700"
        className={`${crmIntakeFieldClass} ${soomgoImportFlashKey > 0 ? '' : ''}`}
        showHelp
      />
      </div>

      <label className="block min-w-0">
        <span className={crmIntakeLabelClass}>유입 경로 *</span>
        <InquiryLeadSourceSelect
          value={leadSource}
          onChange={setLeadSource}
          required
          disabled={saving}
          className={`${crmIntakeFieldClass} ${soomgoImportFlashKey > 0 && leadSource.trim() ? flashRing : ''}`}
        />
      </label>
      </div>

      {kind === 'received' ? (
        <label className="block">
          <span className={crmIntakeLabelClass}>주소 * (예약완료)</span>
          <input
            type="text"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="실 주소를 입력해 주세요"
            className={crmIntakeFieldClass}
            disabled={saving}
          />
        </label>
      ) : null}

      <button
        type="button"
        onClick={() => setShowMore((v) => !v)}
        className="text-fluid-2xs font-medium text-sky-700 hover:underline"
      >
        {showMore ? '추가 필드 접기' : kind === 'received' ? '평수·희망일 등 추가' : '주소·희망일 등 추가'}
      </button>

      {showMore ? (
        <div className="space-y-3 rounded-lg border border-emerald-100/80 bg-emerald-50/30 p-2.5">
          <label className="block">
            <span className={crmIntakeLabelClass}>평수</span>
            <span className="flex items-stretch gap-1.5">
              <input
                type="text"
                inputMode="decimal"
                value={pyeong}
                onChange={(e) => onPyeongChange(e.target.value)}
                placeholder="예: 33"
                className={`${crmIntakeFieldClass} min-w-0 flex-1 tabular-nums ${soomgoImportFlashKey > 0 && pyeong.trim() ? flashRing : ''}`}
                disabled={saving}
              />
              <CrmAreaCalcButton onUse={onPyeongChange} useLabel="평수에 넣기" tone="slate" size="md" disabled={saving} />
            </span>
            {pyeongNote ? <div className="mt-1">{pyeongNote}</div> : null}
          </label>
          <div className="grid grid-cols-3 gap-2">
            <label className="block min-w-0">
              <span className={crmIntakeLabelClass}>방</span>
              <input
                type="text"
                inputMode="numeric"
                value={roomCount}
                onChange={(e) => setRoomCount(e.target.value)}
                placeholder="개수"
                className={`${crmIntakeFieldClass} tabular-nums ${soomgoImportFlashKey > 0 && roomCount.trim() ? flashRing : ''}`}
                disabled={saving}
              />
            </label>
            <label className="block min-w-0">
              <span className={crmIntakeLabelClass}>화장실</span>
              <input
                type="text"
                inputMode="numeric"
                value={bathroomCount}
                onChange={(e) => setBathroomCount(e.target.value)}
                placeholder="개수"
                className={`${crmIntakeFieldClass} tabular-nums ${soomgoImportFlashKey > 0 && bathroomCount.trim() ? flashRing : ''}`}
                disabled={saving}
              />
            </label>
            <label className="block min-w-0">
              <span className={crmIntakeLabelClass}>베란다</span>
              <input
                type="text"
                inputMode="numeric"
                value={balconyCount}
                onChange={(e) => setBalconyCount(e.target.value)}
                placeholder="개수"
                className={`${crmIntakeFieldClass} tabular-nums ${soomgoImportFlashKey > 0 && balconyCount.trim() ? flashRing : ''}`}
                disabled={saving}
              />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="block min-w-0">
              <span className={crmIntakeLabelClass}>건축물 유형</span>
              <select
                value={propertyType}
                onChange={(e) => setPropertyType(e.target.value)}
                className={`${crmIntakeFieldClass} ${soomgoImportFlashKey > 0 && propertyType ? flashRing : ''}`}
                disabled={saving}
              >
                <option value="">선택 안 함</option>
                {choiceListWithCurrent(propertyChoices.propertyTypes, propertyType).map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block min-w-0">
              <span className={crmIntakeLabelClass}>건물 형태</span>
              <select
                value={buildingType}
                onChange={(e) => setBuildingType(e.target.value)}
                className={`${crmIntakeFieldClass} ${soomgoImportFlashKey > 0 && buildingType ? flashRing : ''}`}
                disabled={saving}
              >
                <option value="">선택 안 함</option>
                {choiceListWithCurrent(propertyChoices.buildingTypes, buildingType).map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div>
            <label className="flex items-center gap-1.5 text-fluid-2xs text-slate-700">
              <input
                type="checkbox"
                checked={isOneRoom}
                onChange={(e) => {
                  const on = e.target.checked;
                  setIsOneRoom(on);
                  if (!on) setOneRoomSlidingPartition(null);
                }}
                disabled={saving}
                className="border-slate-300"
              />
              원룸
            </label>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 pl-5">
              <label className="inline-flex items-center gap-1 text-fluid-2xs text-slate-700">
                <input
                  type="checkbox"
                  checked={oneRoomLoft === true}
                  onChange={(e) => setOneRoomLoft(e.target.checked)}
                  disabled={saving}
                  className="border-slate-300"
                />
                복층
              </label>
              {isOneRoom ? (
                <label className="inline-flex items-center gap-1 text-fluid-2xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={oneRoomSlidingPartition === true}
                    onChange={(e) => setOneRoomSlidingPartition(e.target.checked)}
                    disabled={saving}
                    className="border-slate-300"
                  />
                  미닫이 분리형
                </label>
              ) : null}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
              <label className="inline-flex items-center gap-1 text-fluid-2xs text-slate-700">
                <input
                  type="checkbox"
                  checked={structureBalconyNonExpanded === true}
                  onChange={(e) => setStructureBalconyNonExpanded(e.target.checked)}
                  disabled={saving}
                  className="border-slate-300"
                />
                비확장 베란다
              </label>
              <label className="inline-flex items-center gap-1 text-fluid-2xs text-slate-700">
                <input
                  type="checkbox"
                  checked={structurePartitionWall === true}
                  onChange={(e) => setStructurePartitionWall(e.target.checked)}
                  disabled={saving}
                  className="border-slate-300"
                />
                증축(가벽)
              </label>
              <label className="inline-flex items-center gap-1 text-fluid-2xs text-slate-700">
                <input
                  type="checkbox"
                  checked={structureOutdoorTerrace === true}
                  onChange={(e) => setStructureOutdoorTerrace(e.target.checked)}
                  disabled={saving}
                  className="border-slate-300"
                />
                야외 테라스
              </label>
            </div>
            {quoteCheckFields.length > 0 ? (
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1" title="체크하면 요청 메모에 표시가 들어가고, AI 견적이 그에 맞춰 계산해요">
                <span className="text-fluid-2xs font-semibold text-slate-500">견적 체크</span>
                {quoteCheckFields.map((label) => (
                  <label key={label} className="inline-flex items-center gap-1 text-fluid-2xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={telecrmMemoHasCheck(requestMemo, label)}
                      onChange={(e) => setRequestMemo((prev) => toggleTelecrmMemoCheck(prev, label, e.target.checked))}
                      disabled={saving}
                      className="border-slate-300"
                    />
                    {label}
                  </label>
                ))}
              </div>
            ) : null}
          </div>
          {kind !== 'received' ? (
            <label className="block">
              <span className={crmIntakeLabelClass}>주소</span>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className={`${crmIntakeFieldClass} ${soomgoImportFlashKey > 0 && address.trim() ? flashRing : ''}`}
                disabled={saving}
              />
            </label>
          ) : null}
          <label className="block">
            <span className={crmIntakeLabelClass}>입주청소 희망일</span>
            <input
              type="date"
              value={preferredMoveInCleanYmd}
              onChange={(e) => setPreferredMoveInCleanYmd(e.target.value)}
              className={`${crmIntakeFieldClass} ${soomgoImportFlashKey > 0 && preferredMoveInCleanYmd ? flashRing : ''}`}
              disabled={saving}
            />
          </label>
          <CrmDateAvailabilityHint
            ymd={preferredMoveInCleanYmd.trim()}
            onPickDate={setPreferredMoveInCleanYmd}
            disabled={saving}
          />
          <CrmRequestMemoField
            value={requestMemo}
            onChange={setRequestMemo}
            disabled={saving}
            highlight={soomgoImportFlashKey > 0 && requestMemo.trim().length > 0}
          />
          <label className="flex items-center gap-1.5 text-fluid-2xs text-slate-700">
            <input
              type="checkbox"
              checked={goldDb}
              onChange={(e) => setGoldDb(e.target.checked)}
              disabled={saving}
              className="rounded-lg border-slate-300"
            />
            골드DB
          </label>
        </div>
      ) : null}

      {!permissionsLoading && !canSave ? (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-2 py-1.5 text-fluid-2xs text-amber-900">
          <strong>{crmIntakePermissionLabel(kind)}</strong> 권한이 필요합니다.
        </p>
      ) : null}

      {err ? <p className="text-fluid-2xs text-red-600">{err}</p> : null}

      {isFollowupKind && activeTarget ? (
        <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-fluid-2xs leading-snug text-slate-600">
          <span>
            <span className="font-semibold text-slate-800">
              {activeTarget.identity?.nickname.trim() || activeTarget.identity?.customerName.trim() || '불러온 고객'}
            </span>
            님 부재·보류에 이어서 저장돼요. 연락처를 고치면 그 줄의 번호가 바뀝니다.
          </span>
          <button
            type="button"
            onClick={() => setTargetDetached(true)}
            className="rounded font-semibold text-violet-700 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
          >
            새 고객으로 저장
          </button>
        </p>
      ) : null}

      <div className="sticky -bottom-2.5 z-10 -mx-2.5 flex flex-nowrap gap-1.5 border-t border-slate-200 bg-white px-2.5 py-2">
        {/* 「저장 후 계속」을 맨 왼쪽에 */}
        <button
          type="button"
          disabled={saving || permissionsLoading || !canSave}
          onClick={() => void submit({ keepForm: true })}
          className="inline-flex h-9 items-center whitespace-nowrap rounded-lg border border-emerald-200 bg-white px-3 text-fluid-xs font-medium text-emerald-900 hover:bg-emerald-50 disabled:opacity-50"
        >
          저장 후 계속
        </button>
        <button
          type="button"
          data-crm-intake-save
          disabled={saving || permissionsLoading || !canSave}
          onClick={() => void submit({ keepForm: false })}
          className="inline-flex h-9 items-center whitespace-nowrap rounded-lg border border-emerald-600 bg-emerald-600 px-3 text-fluid-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
        >
          {saving ? '저장 중…' : '저장'}
        </button>
        {canDeferIncrement ? (
          <button
            type="button"
            disabled={saving || permissionsLoading || !canSave}
            onClick={() => void submit({ keepForm: false, incrementDefer: true })}
            title="저장 후 부재 횟수 +1"
            className="inline-flex h-9 items-center whitespace-nowrap rounded-lg border border-amber-300 bg-amber-50 px-3 text-fluid-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
          >
            {saving ? '저장 중…' : '부재+1'}
          </button>
        ) : null}
        {onOpenOrderIssue ? (
          <button
            type="button"
            onClick={() => onOpenOrderIssue(lastInquiryId)}
            className="inline-flex h-9 items-center whitespace-nowrap rounded-lg border border-sky-200 bg-sky-50 px-3 text-fluid-xs font-medium text-sky-900 hover:bg-sky-100"
          >
            발주서
          </button>
        ) : null}
      </div>
    </div>
    {bookedAsk ? (
      <CrmBookedCustomerDialog
        booking={bookedAsk.booking}
        customerLabel={nickname.trim() || customerName.trim() || '이 고객'}
        busy={saving}
        onSaveAnyway={() => {
          const ask = bookedAsk;
          setBookedAsk(null);
          void submit({ ...ask.opts, bookingChecked: true }, ask.pickedTargetId);
        }}
        onClose={() => setBookedAsk(null)}
      />
    ) : null}
    {similarAsk ? (
      <CrmSimilarFollowupDialog
        candidates={similarAsk.candidates}
        customerLabel={nickname.trim() || customerName.trim() || '이 고객'}
        busy={saving}
        onPick={(id) => void submit(similarAsk.opts, id)}
        onSaveAsNew={() => void submit(similarAsk.opts, null)}
        onClose={() => setSimilarAsk(null)}
      />
    ) : null}
    </>
  );
}

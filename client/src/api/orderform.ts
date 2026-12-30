import { API } from './apiPrefix';
import { appendPublicQuery } from '../utils/publicTenantQuery';
import type { MoveInTiming } from '@shared/orderFormMoveInTiming';
import type { OrderFormCleaningKind } from '@shared/orderFormCleaningKind';
import type { OrderFormExtraWorkLine } from '@shared/orderFormExtraWorks';
import {
  isDesignerPreviewOrderToken,
  ORDER_FORM_PREVIEW_TEMPLATE_QUERY,
  readOrderFormPreviewTemplateId,
} from '@shared/orderFormPreviewWalk';

function headers(token: string) {
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

/** 발주서 발급 계정(관리자·마케터) */
export interface OrderFormCreatedBy {
  id: string;
  name: string;
  role: string;
}

export type OrderFormSubmissionEmailStatus =
  | 'SENT'
  | 'FAILED'
  | 'SKIPPED_NO_SMTP'
  | 'SKIPPED_NO_PLATFORM_SMTP';

export interface OrderFormSubmissionEmailInfo {
  status: OrderFormSubmissionEmailStatus;
  toEmail: string;
  lastError: string | null;
  sentAt: string | null;
}

export interface OrderForm {
  id: string;
  token: string;
  reviewPaybackToken?: string | null;
  customerName: string;
  /** 발급 시 입력(선택) — 고객 발주서 전화란 프리필 */
  customerPhone?: string | null;
  /** 고객 제출 시 입력 */
  customerEmail?: string | null;
  totalAmount: number;
  depositAmount: number;
  balanceAmount: number;
  optionNote: string | null;
  /** 추가 시공이 있을 때의 기본 청소 금액 */
  baseAmount?: number | null;
  /** 마케터가 넣은 추가 시공 */
  extraWorks?: OrderFormExtraWorkLine[] | null;
  preferredDate: string | null;
  preferredTime: string | null;
  preferredTimeDetail: string | null;
  /** 발급 시 지정 — 있으면 고객 발주서 면적 수정 불가 */
  areaPyeong?: number | null;
  areaBasis?: string | null;
  createdAt: string;
  submittedAt: string | null;
  /** 발급한 사용자(마케터·관리자) */
  createdBy?: OrderFormCreatedBy | null;
  operatingCompanyId?: string | null;
  operatingCompany?: { id: string; slug: string; name: string; displayName?: string } | null;
  submissionEmail?: OrderFormSubmissionEmailInfo | null;
  /** 발주서 안내(알림톡·문자)를 마지막으로 보낸 결과. 보낸 적 없으면 null */
  orderLinkSend?: OrderLinkSendInfo | null;
}

/** 발주서 안내 발송 상태 — awaiting: 도착 확인 중, delivered: 알림톡 도착, failed: 알림톡 실패, sms_sent: 문자로 나감 */
export type OrderLinkSendStatus = 'awaiting' | 'delivered' | 'failed' | 'sms_sent';

export interface OrderLinkSendInfo {
  status: OrderLinkSendStatus;
  channel?: 'ATA' | 'SMS' | 'LMS' | null;
  /** 보낸 시각(ISO) */
  at: string;
  /** 실패 이유 등 화면에 그대로 보여 줄 문장 */
  message?: string | null;
}

/** 문자로 보낼 때 미리 보여 주는 내용과 비용 */
export interface OrderLinkSmsQuote {
  toPhone: string;
  kind: 'SMS' | 'LMS';
  priceKrw: number;
  freeUnits: number;
  subject?: string | null;
  body: string;
}

/** 알림톡 발송 실패. smsAvailable 이 false 면 문자로도 보낼 수 없다(연락처 없음 등). */
export class OrderLinkAlimtalkError extends Error {
  readonly smsAvailable: boolean;
  constructor(message: string, smsAvailable: boolean) {
    super(message);
    this.name = 'OrderLinkAlimtalkError';
    this.smsAvailable = smsAvailable;
  }
}

/** 고객 공개 화면 — 영업 브랜드 표시명·부제 */
export interface PublicOperatingCompanyBranding {
  operatingCompanyId: string;
  slug: string;
  displayName: string;
  publicSubtitle: string | null;
}

/** 고객 발주서 하단 — 사업자 정보(보이스피싱 안심) */
export interface PublicOrderFormCompanyTrust {
  companyName: string;
  representativeName: string | null;
  businessRegistrationNo: string | null;
  addressLine: string | null;
  phone: string | null;
}

/** 고객 제출 확정 시 서버가 저장하는 스냅샷(JSON). 버전 확장 시 필드 추가 */
export interface OrderFormSnapshotTemplateAnswer {
  fieldKey: string;
  label: string;
  value: unknown;
}

import type { OrderFormSubmissionConsents } from '@shared/orderFormConsents';

export interface OrderFormCustomerSubmissionSnapshotV1 {
  version: 1;
  capturedAt: string;
  /** 모듈별 동의 시각·당시 경고문구 */
  consents?: OrderFormSubmissionConsents | null;
  /** 제출 시점 사용 양식(템플릿) 정체성 — 이후 변경/삭제와 무관하게 보존 */
  template?: {
    id: string;
    title: string;
    icon: string | null;
    version: number | null;
  } | null;
  /** 동적 추가 항목 답변(라벨 포함) */
  templateAnswers?: OrderFormSnapshotTemplateAnswer[];
  fields: {
    customerName: string;
    address: string;
    addressDetail: string | null;
    customerPhone: string;
    customerPhone2: string;
    customerEmail: string;
    areaPyeong: number | null;
    areaBasis: string;
    /** 전용면적 기준 시 평수(과거 스냅샷은 exclusiveAreaSqm만 있을 수 있음) */
    exclusiveAreaSqm?: number | null;
    propertyType: string;
    preferredDate: string;
    preferredTime: string;
    preferredTimeDetail: string | null;
    roomCount: number | null;
    bathroomCount: number | null;
    balconyCount: number | null;
    kitchenCount: number | null;
    buildingType: string | null;
    moveInTiming?: MoveInTiming | null;
    moveInDate: string | null;
    /** 거주 외이고 이사일 미입력 시 */
    moveInDateUndecided?: boolean;
    specialNotes: string | null;
    professionalOptionIds: string[];
    professionalOptionLabels: string[];
    cleaningKind?: OrderFormCleaningKind | null;
    cleaningKindLabel?: string | null;
  };
  issuedSummary: {
    totalAmount: number;
    depositAmount: number;
    balanceAmount: number;
    optionNote: string | null;
    baseAmount?: number | null;
    extraWorks?: OrderFormExtraWorkLine[] | null;
    profOptionsExtraSum?: number;
    grandTotalAmount?: number;
    profOptionGuideLines?: string[];
  };
}

export async function getOrderFormCustomerSubmission(
  token: string,
  orderFormId: string
): Promise<{ submittedAt: string | null; snapshot: unknown | null }> {
  const res = await fetch(
    `${API}/orderforms/${encodeURIComponent(orderFormId)}/customer-submission`,
    { headers: headers(token) }
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || '고객 제출 원본을 불러올 수 없습니다.');
  }
  return res.json();
}

import type { OperatingCompanyCancellationPolicy } from '@shared/operatingCompanyCancellationPolicy';

export interface OrderFormConfigPublic {
  formTitle: string;
  priceLabel: string | null;
  reviewEventText: string | null;
  footerNotice1: string | null;
  footerNotice2: string | null;
  infoContent: string | null;
  infoLinkText: string | null;
  submitSuccessTitle: string | null;
  submitSuccessBody: string | null;
  /** 고객 발주서 시간대 선택 확인 모달 */
  timeSlotAckTitle?: string | null;
  timeSlotAckBody?: string | null;
  timeSlotAckConsentHint?: string | null;
  /** 고객 발주서 청소날짜 선택 확인 모달 */
  serviceDateAckTitle?: string | null;
  serviceDateAckBody?: string | null;
  serviceDateAckConsentHint?: string | null;
  /** 브랜드 위약 정책 — ACK·안내 치환코드 확장용 */
  guidePolicy?: OperatingCompanyCancellationPolicy;
  /** 고객 발주서 시간대 질문. 없으면 기본 문장 */
  timeSlotQuestionTitle?: string | null;
  /** DB 원본 — 관리 설정용 partial (표시 문구 + questionTitle) */
  timeSlotLabelsJson?: Record<string, string> | null;
  /** 고객 API — resolve된 4키 라벨 */
  timeSlotLabels?: Record<'오전' | '오후' | '사이청소' | '조율', string>;
  /** 업체 공통 건축물 유형(톱니바퀴로 저장) — 없으면 양식·기본값 */
  propertyTypeOptions?: { value: string; label: string }[] | null;
  /** 고객 링크 메시지 문구(링크 URL 제외) */
  customerLinkTotalLine?: string | null;
  customerLinkBalanceLine?: string | null;
  customerLinkScheduleLine?: string | null;
  customerLinkTimeDetailLine?: string | null;
  customerLinkOrderIntro?: string | null;
  customerLinkCsNotice?: string | null;
  customerLinkCsUrlLabel?: string | null;
  customerLinkPaybackBlock?: string | null;
  /** 메시지 블록 순서 (없으면 기본 순서) */
  customerLinkBlockOrder?: string[] | null;
  /** 자유 편집 본문 — 있으면 조각 필드보다 우선 */
  customerLinkMessageTemplate?: string | null;
  /** 발주서 칸별 작성 주체(관리 설정) */
  issueFillRules?: Record<string, { customer: boolean; marketer: boolean; required: boolean }> | null;
}

export interface ProfessionalSpecialtyOptionDto {
  id: string;
  parentId: string | null;
  /** 루트만. true면 대분류(섹션), 직접 선택 불가 */
  isGroup: boolean;
  label: string;
  priceHint: string | null;
  /** 상세·단독 루트 금액(원). 대분류 루트는 null */
  priceAmount: number | null;
  /** 표시용 이모지 (선택) */
  emoji: string | null;
  color: string;
  sortOrder: number;
  isActive: boolean;
  createdAt?: string;
}

/** 대기 접수 연동 시 고객 폼에 미리 채울 값 */
export interface PendingInquiryPrefill {
  customerName: string;
  customerPhone: string;
  customerPhone2: string | null;
  customerEmail: string | null;
  address: string;
  addressDetail: string | null;
  areaPyeong: number | null;
  areaBasis: string | null;
  exclusiveAreaSqm?: number | null;
  propertyType: string | null;
  roomCount: number | null;
  bathroomCount: number | null;
  balconyCount: number | null;
  kitchenCount: number | null;
  preferredDate: string | null;
  preferredTime: string | null;
  preferredTimeDetail: string | null;
  buildingType: string | null;
  moveInTiming?: MoveInTiming | null;
  moveInDate: string | null;
  moveInDateUndecided?: boolean;
  memo: string | null;
  /** 접수 유입경로 (서버가 내려줄 때) */
  source?: string | null;
  /** 이 접수에 저장된 CRM 견적 총액(원) — 서버가 내려줄 때 */
  crmQuoteTotalWon?: number | null;
}

/** 동적 템플릿 추가 항목(공개 폼 렌더용) */
export interface OrderFormPublicTemplateField {
  fieldKey: string;
  label: string;
  helpText: string | null;
  inputType: string;
  options: unknown;
  /** 입력란 안 흐린 부연설명(TEXTAREA/TEXT) */
  placeholder?: string | null;
  /** 단일 선택 표시 방식 — 'RADIO'면 라디오, 그 외/없으면 드롭다운 */
  optionStyle?: string | null;
  /** 선택지 배치 — VERTICAL | HORIZONTAL | COLS_2 */
  optionLayout?: string | null;
  required: boolean;
  fillMode: string;
}

/** 표준(시스템) 항목의 공개 폼 구성 — 표준 폼 섹션 표시/숨김·라벨 제어용 */
export interface OrderFormPublicSystemField {
  systemField: string;
  label: string;
  required: boolean;
  sortOrder: number;
  /** 선택지(건축물유형·신축구축 등 표준 컨트롤 옵션) */
  options?: string[];
  /** 시간대 하위 항목 문구 → 구체적 시각. 없으면 기본 시각. */
  timeDetailOptions?: Record<string, string[]>;
  /** 입력 칸 도움말. 손님 질문 아래에 표시. */
  helpText?: string | null;
}

/** 발주서가 사용하는 양식(템플릿) — 제목·아이콘·추가 항목 */
export interface OrderFormPublicTemplate {
  id: string;
  title: string;
  icon: string | null;
  description: string | null;
  /** 기본 발주서면 제목은 formConfig.formTitle을 따른다(레거시 편집 호환) */
  isDefault?: boolean;
  /** 렌더 방식 — STANDARD: 표준 폼 전체 / TEMPLATE: 템플릿 항목만 */
  renderMode?: 'STANDARD' | 'TEMPLATE';
  /** 표준 항목 구성(있으면 선택 표준 섹션 표시/숨김에 사용). 없거나 레거시면 전부 표시 */
  systemFields?: OrderFormPublicSystemField[];
  customFields: OrderFormPublicTemplateField[];
  /** 손님 페이지 질문·도움말·선택지 */
  customerPages?: import('@shared/orderFormCustomerPages').CustomerPageCopy[];
  customerPagesCustomized?: boolean;
}

/** 미제출 — 고객 작성 폼 */
export interface OrderFormPublicEditable {
  id: string;
  token: string;
  customerName: string;
  /** 발급 시 관리자 입력(선택) — 대표 전화란 자동 입력 */
  customerPhone?: string | null;
  totalAmount: number;
  depositAmount: number;
  balanceAmount: number;
  optionNote: string | null;
  baseAmount?: number | null;
  extraWorks?: OrderFormExtraWorkLine[] | null;
  preferredDate: string | null;
  preferredTime: string | null;
  preferredTimeDetail: string | null;
  /** 발급 시 마케터 지정 면적 — 있으면 고객 수정 불가 */
  areaPyeong?: number | null;
  areaBasis?: string | null;
  options: Array<{ name: string; extraAmount: number }>;
  /** 전문 시공 옵션 — 발주서와 동일 응답에 포함(별도 API 없이 표시) */
  professionalOptions?: ProfessionalSpecialtyOptionDto[];
  formConfig?: OrderFormConfigPublic;
  /** 동적 발주서 양식(있으면 제목·아이콘·추가 항목 렌더) */
  template?: OrderFormPublicTemplate | null;
  /** 추가 항목 고객 답변 임시 저장(미제출) */
  customAnswers?: Record<string, unknown> | null;
  /** 마케터 선입력 값 {key: value} — 있는 키는 고객 화면에서 읽기전용(잠금) */
  prefillAnswers?: Record<string, unknown> | null;
  /** 고객이 적을 수 있는지·필수인지 (설정 JSON 전체 아님) */
  fillRules?: Record<string, { customer: boolean; required: boolean }> | null;
  /** 발급 시 체크된 경우만 고객 확인 단계에서 추가 시공비 안내를 띄운다 */
  extraWorkNotice?: boolean;
  /** 미제출 상태에서 고객 특이사항 임시 저장(발주서 컬럼). 접수 `specialNotes`와 무관 */
  draftCustomerSpecialNotes?: string | null;
  /** 발주서가 대기 접수에 연결된 경우 고객 입력 폼에 반영 */
  pendingInquiry?: PendingInquiryPrefill | null;
  publicBranding?: PublicOperatingCompanyBranding | null;
  publicCompanyTrust?: PublicOrderFormCompanyTrust | null;
  submissionEmail?: OrderFormSubmissionEmailInfo | null;
  submittedAt?: null;
}

/** 제출 완료 — 같은 링크로 확인서 조회 */
export interface OrderFormPublicSubmitted {
  id: string;
  token: string;
  customerName: string;
  customerEmail?: string | null;
  submittedAt: string;
  inquiryNumber: string | null;
  customerSubmissionSnapshot: unknown | null;
  /** 이 발주서 양식 — 제출확인서 안내사항은 이 양식의 현재 문구를 읽는다 */
  template?: { id: string } | null;
  formConfig?: OrderFormConfigPublic;
  publicBranding?: PublicOperatingCompanyBranding | null;
  publicCompanyTrust?: PublicOrderFormCompanyTrust | null;
  submissionEmail?: OrderFormSubmissionEmailInfo | null;
}

export type OrderFormPublic = OrderFormPublicEditable | OrderFormPublicSubmitted;

export function isOrderFormPublicSubmitted(data: OrderFormPublic): data is OrderFormPublicSubmitted {
  return typeof data.submittedAt === 'string' && data.submittedAt.length > 0;
}

export type OrderFormListDatePreset = 'today' | 'all' | 'month' | 'day';

export type OrderFormIssuerOption = { id: string; role: string; label: string };

export type GetOrderFormsFilters = {
  datePreset?: OrderFormListDatePreset;
  month?: string;
  day?: string;
  fromYmd?: string;
  toYmd?: string;
  kstHour?: number;
  kstTimeField?: 'created' | 'submitted';
  customerName?: string;
  createdById?: string;
  submitStatus?: 'all' | 'pending' | 'submitted';
  limit?: number;
  offset?: number;
};

export interface ForceMatchOrderFormCandidate {
  id: string;
  token: string;
  customerName: string;
  customerPhone?: string | null;
  totalAmount: number;
  depositAmount: number;
  balanceAmount: number;
  baseAmount?: number | null;
  extraWorks?: OrderFormExtraWorkLine[] | null;
  submittedAt: string | null;
  createdAt: string;
  createdBy?: OrderFormCreatedBy | null;
  linkedInquiry?: {
    id: string;
    status: string;
    inquiryNumber: string | null;
    customerName: string;
    customerPhone: string;
  } | null;
}

/** 관리자: 발주서 목록 (발급일·담당·제출 상태 필터) */
export async function getOrderForms(
  token: string,
  filters?: GetOrderFormsFilters
): Promise<{ items: OrderForm[]; issuers?: OrderFormIssuerOption[]; total: number }> {
  const params = new URLSearchParams();
  if (filters?.fromYmd?.trim() && filters?.toYmd?.trim()) {
    params.set('fromYmd', filters.fromYmd.trim());
    params.set('toYmd', filters.toYmd.trim());
  } else if (filters?.datePreset && filters.datePreset !== 'all') {
    params.set('datePreset', filters.datePreset);
    if (filters.datePreset === 'month' && filters.month?.trim()) params.set('month', filters.month.trim());
    if (filters.datePreset === 'day' && filters.day?.trim()) params.set('day', filters.day.trim());
  }
  if (filters?.kstHour != null && filters.kstHour >= 0 && filters.kstHour <= 23) {
    params.set('kstHour', String(filters.kstHour));
  }
  if (filters?.kstTimeField === 'submitted') params.set('kstTimeField', 'submitted');
  if (filters?.customerName?.trim()) params.set('customerName', filters.customerName.trim());
  if (filters?.createdById?.trim()) params.set('createdById', filters.createdById.trim());
  if (filters?.submitStatus && filters.submitStatus !== 'all') params.set('submitStatus', filters.submitStatus);
  if (filters?.limit != null) params.set('limit', String(filters.limit));
  if (filters?.offset != null) params.set('offset', String(filters.offset));
  const qs = params.toString();
  const res = await fetch(`${API}/orderforms${qs ? `?${qs}` : ''}`, { headers: headers(token) });
  if (!res.ok) throw new Error('발주서 목록을 불러올 수 없습니다.');
  return res.json();
}

/** 고객 발주서 편집 iframe — 실제 고객 `/order/:token` 과 동일 화면용 토큰(서버에서 금액 동기화) */
export async function getDesignerPreviewOrderToken(
  authToken: string,
  opts?: { templateId?: string | null },
): Promise<{ token: string; templateId?: string | null }> {
  const qs = new URLSearchParams();
  const tid = opts?.templateId?.trim();
  if (tid) qs.set('templateId', tid);
  const q = qs.toString();
  const res = await fetch(`${API}/orderforms/designer-preview-token${q ? `?${q}` : ''}`, {
    headers: headers(authToken),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || '미리보기 발주서를 불러오지 못했습니다.');
  }
  return res.json();
}

/** 관리자/마케터: 고객 제출 완료 발주서 중 강제 매칭 후보 조회 */
export async function getForceMatchOrderFormCandidates(
  token: string,
  params?: { query?: string; limit?: number }
): Promise<{ items: ForceMatchOrderFormCandidate[] }> {
  const qs = new URLSearchParams();
  if (params?.query?.trim()) qs.set('query', params.query.trim());
  if (params?.limit != null) qs.set('limit', String(params.limit));
  const q = qs.toString();
  const res = await fetch(`${API}/orderforms/force-match-candidates${q ? `?${q}` : ''}`, {
    headers: headers(token),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || '강제 매칭 후보를 불러올 수 없습니다.');
  }
  return res.json();
}

/** 관리자/마케터: 제출 완료 발주서를 기존 접수에 강제 매칭 */
export async function forceMatchOrderFormToInquiry(
  token: string,
  orderFormId: string,
  inquiryId: string
): Promise<{
  ok: boolean;
  inquiry: { id: string; status: string; orderFormId: string | null };
  sourceInquiryId: string | null;
  sourceInquiryStatus: string | null;
}> {
  const res = await fetch(`${API}/orderforms/${encodeURIComponent(orderFormId)}/force-match-inquiry`, {
    method: 'POST',
    headers: headers(token),
    body: JSON.stringify({ inquiryId }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || '강제 매칭에 실패했습니다.');
  }
  return res.json();
}

/** 관리자: 발주서 발급 */
export async function createOrderForm(
  token: string,
  data: {
    customerName: string;
    customerPhone?: string | null;
    totalAmount: number;
    depositAmount?: number;
    balanceAmount?: number;
    optionNote?: string;
    preferredDate?: string;
    preferredTime?: string;
    preferredTimeDetail?: string;
    /** 공급/전용 + 평 — 둘 다 있을 때만 저장·고객 잠금 */
    areaPyeong?: number;
    areaBasis?: string;
    /** 대기 접수 건 id — 연결 시 고객 제출로 동일 건이 접수로 전환 */
    pendingInquiryId?: string;
    /** CRM 에서 불러온 부재·보류 건 — 발급하면 접수에 묶고 부재·보류 목록에서 내린다 */
    followupId?: string;
    /** CRM 이 아는 이 고객의 다른 부재·보류 건(방금 저장한 건, 「기존」에서 찾은 건) */
    followupIds?: string[];
    /** CRM 접수란의 안심번호 — 같은 안심번호로 저장된 부재·보류 건을 찾아 내린다 */
    followupSafePhone?: string;
    /** CRM 접수란이 속한 숨고 채팅방 / 미소 고객 번호(sg:… / miso:…) — 같은 방의 부재·보류 건을 내린다 */
    followupChatKey?: string;
    /** CRM 접수란의 닉네임(숨고 이름 등) — 접수에 닉네임이 비어 있으면 채운다 */
    crmNickname?: string;
    /** CRM 팀장 전달 메모 — 접수 「마케터 메모」에 덧붙인다 */
    teamLeaderMemo?: string;
    /** 대기 접수 연결 시 내부 고객 등급 — GOOD|NORMAL|BAD|SEVERE|ELDERLY */
    internalCustomerTone?: string;
    /** 사용할 발주서 양식(템플릿) id — 미지정 시 테넌트 기본 양식 */
    templateId?: string;
    /** 유입 플랫폼(카탈로그 label) — 발급 전 필수 */
    leadSource?: string;
    /** 영업 브랜드 — 관리자는 소속 없이 선택 가능. 대기 접수 연결 시 서버가 접수 브랜드로 고정 */
    operatingCompanyId?: string;
    /** 협업 마케터(선택) — 담당과 동일 불가 */
    collaborationMarketerId?: string | null;
    /** 체크 시에만 고객에게 추가 시공비 안내를 띄운다. 기본은 끔 */
    extraWorkNotice?: boolean;
    /** 추가 시공. 한 줄이라도 있으면 서버가 총액을 기본 금액+합계로 다시 계산한다 */
    extraWorks?: OrderFormExtraWorkLine[];
    /** 추가 시공이 있을 때의 기본 청소 금액 */
    baseAmount?: number;
    /** 추가 시공이 있을 때 발급 전에 정해 둔 청소 종류 */
    cleaningKind?: OrderFormCleaningKind;
    /** 간편 화면 예약 — 평수를 비워도 발급하고 고객이 적게 한다 */
    simpleBooking?: boolean;
  }
): Promise<OrderForm> {
  const res = await fetch(`${API}/orderforms`, {
    method: 'POST',
    headers: headers(token),
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || '발주서 발급에 실패했습니다.');
  }
  return res.json();
}

/** 마케터 선입력 편집기 저장 payload (제출 form 과 동일 + 답변·전문옵션) */
export interface OrderFormPrefillPayload {
  cleaningKind?: OrderFormCleaningKind;
  customerName?: string;
  customerPhone?: string;
  customerEmail?: string;
  customerPhone2?: string;
  address?: string;
  addressDetail?: string;
  propertyType?: string;
  areaBasis?: string;
  areaPyeong?: number | string | null;
  preferredDate?: string;
  preferredTime?: string;
  preferredTimeDetail?: string | null;
  roomCount?: number | string;
  balconyCount?: number | string;
  bathroomCount?: number | string;
  kitchenCount?: number | string;
  buildingType?: string;
  moveInTiming?: MoveInTiming;
  moveInDate?: string;
  moveInDateUndecided?: boolean;
  isOneRoom?: boolean;
  oneRoomLoft?: boolean | null;
  oneRoomSlidingPartition?: boolean | null;
  structureBalconyNonExpanded?: boolean | null;
  structurePartitionWall?: boolean | null;
  structureOutdoorTerrace?: boolean | null;
  specialNotes?: string;
  professionalOptionIds?: Array<string | { id: string; quantity?: number; unitAmount?: number | null }>;
  answers?: Record<string, unknown>;
  extraWorks?: OrderFormExtraWorkLine[];
  baseAmount?: number;
}

/** 발급 화면 인라인 폼 데이터 — 선택 양식의 폼/옵션/설정(+선택 대기접수 프리필) */
export interface OrderFormIssueFormData {
  template: OrderFormPublicTemplate | null;
  professionalOptions: ProfessionalSpecialtyOptionDto[];
  formConfig?: OrderFormConfigPublic;
  fillRules?: Record<string, { customer: boolean; required: boolean }> | null;
  pendingInquiry?: PendingInquiryPrefill | null;
}

/** 관리자/마케터: 발급 화면에 인라인으로 띄울 선택 양식의 폼 데이터(주문 생성 전) */
export async function getOrderFormIssueForm(
  authToken: string,
  params?: { templateId?: string; pendingInquiryId?: string; telecrm?: boolean }
): Promise<OrderFormIssueFormData> {
  const qs = new URLSearchParams();
  if (params?.templateId?.trim()) qs.set('templateId', params.templateId.trim());
  if (params?.pendingInquiryId?.trim()) qs.set('pendingInquiryId', params.pendingInquiryId.trim());
  if (params?.telecrm) qs.set('telecrm', '1');
  const q = qs.toString();
  const res = await fetch(`${API}/orderforms/issue-form${q ? `?${q}` : ''}`, {
    headers: headers(authToken),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || '발주서 양식을 불러올 수 없습니다.');
  }
  return res.json();
}

/** 관리자/마케터: 마케터 선입력 편집 화면용 데이터(제출 전만) */
export async function getOrderFormPrefillForm(
  authToken: string,
  orderFormId: string
): Promise<OrderFormPublicEditable> {
  const res = await fetch(`${API}/orderforms/${encodeURIComponent(orderFormId)}/prefill-form`, {
    headers: headers(authToken),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || '발주서를 불러올 수 없습니다.');
  }
  return res.json();
}

/** 관리자/마케터: 마케터 선입력 값 저장(고객 화면 잠금). 토큰 유지 */
export async function saveOrderFormPrefill(
  authToken: string,
  orderFormId: string,
  payload: OrderFormPrefillPayload
): Promise<{ ok: boolean; prefillAnswers: Record<string, unknown> | null }> {
  const res = await fetch(`${API}/orderforms/${encodeURIComponent(orderFormId)}/prefill`, {
    method: 'POST',
    headers: headers(authToken),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || '선입력 저장에 실패했습니다.');
  }
  return res.json();
}

/** 관리자/마케터: 미제출 발주서 삭제(비밀번호 확인 필수) */
export async function deleteOrderForm(token: string, id: string, password: string): Promise<void> {
  const res = await fetch(`${API}/orderforms/${id}/delete`, {
    method: 'POST',
    headers: headers(token),
    body: JSON.stringify({ password }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || '발주서 삭제에 실패했습니다.');
  }
}

/** 공개: 고객 안내사항 (`/info`) — 인증 없음 */
export interface PublicOrderGuideResponse {
  sections: Array<{ title: string; items: string[] }>;
  infoLinkText: string;
  formTitle?: string;
}

/** 공개: 고객 안내사항 (`/info`) — 인증 없음 */
export async function getPublicOrderGuide(opts?: {
  tenantSlug?: string | null;
  brandSlug?: string | null;
  templateId?: string | null;
}): Promise<PublicOrderGuideResponse> {
  let url = appendPublicQuery(`${API}/orderforms/public-guide`, {
    tenantSlug: opts?.tenantSlug,
    brandSlug: opts?.brandSlug,
  });
  const tid = opts?.templateId?.trim();
  if (tid) {
    url += `${url.includes('?') ? '&' : '?'}templateId=${encodeURIComponent(tid)}`;
  }
  const res = await fetch(url);
  if (!res.ok) throw new Error('안내를 불러올 수 없습니다.');
  return res.json();
}

/** 공개: 토큰으로 발주서 조회 (인증 없음) */
export async function getOrderFormByToken(token: string): Promise<OrderFormPublic> {
  let url = appendPublicQuery(`${API}/orderforms/by-token/${encodeURIComponent(token)}`);
  if (typeof window !== 'undefined' && isDesignerPreviewOrderToken(token)) {
    const previewTemplateId = readOrderFormPreviewTemplateId(window.location.search);
    if (previewTemplateId) {
      const sep = url.includes('?') ? '&' : '?';
      url += `${sep}${ORDER_FORM_PREVIEW_TEMPLATE_QUERY}=${encodeURIComponent(previewTemplateId)}`;
    }
  }
  const res = await fetch(url);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || '발주서를 찾을 수 없습니다.');
  }
  return res.json();
}

/** 테넌트 로그인 — 시간대 표시 라벨(오전·오후·사이청소) */
export async function getOrderFormTimeSlotLabels(
  authToken: string,
): Promise<{ labels: Record<'오전' | '오후' | '사이청소' | '조율', string> }> {
  const res = await fetch(`${API}/orderforms/time-slot-labels`, { headers: headers(authToken) });
  if (!res.ok) throw new Error('시간대 표시 문구를 불러올 수 없습니다.');
  return res.json();
}

export type OrderTimeSlotCode = '오전' | '오후' | '사이청소' | '조율';
export type OrderFormChoiceSettings = {
  /** details: 구체적 시각 목록(null = 기본 시각) */
  timeSlots: { value: OrderTimeSlotCode; label: string; enabled: boolean; details: string[] | null }[];
  propertyTypes: { value: string; label: string }[];
  propertyTypesSaved: boolean;
  /** 발주서 설정 권한 — 톱니바퀴를 보여 줄지 */
  canEdit: boolean;
};

async function choiceSettingsResult(res: Response, fallback: string): Promise<OrderFormChoiceSettings> {
  const data = (await res.json().catch(() => ({}))) as OrderFormChoiceSettings & { error?: string };
  if (!res.ok) throw new Error(data.error || fallback);
  return data;
}

/** 발급 화면 톱니바퀴 — 시간대·건축물 유형 현재 설정(접수 수정·CRM도 읽음) */
export async function getOrderFormChoiceSettings(authToken: string): Promise<OrderFormChoiceSettings> {
  const res = await fetch(`${API}/orderforms/choice-settings`, { headers: headers(authToken) });
  return choiceSettingsResult(res, '시간대·건축물 유형 설정을 불러올 수 없습니다.');
}

/** 시간대 켜기·끄기·버튼 글자 저장 — 모든 발주서 양식과 팀장 앱·스케줄 글자가 함께 바뀐다 */
export async function saveOrderFormTimeSlotSettings(
  authToken: string,
  slots: OrderFormChoiceSettings['timeSlots'],
): Promise<OrderFormChoiceSettings> {
  const res = await fetch(`${API}/orderforms/choice-settings/time-slots`, {
    method: 'PUT',
    headers: { ...headers(authToken), 'Content-Type': 'application/json' },
    body: JSON.stringify({ slots }),
  });
  return choiceSettingsResult(res, '시간대를 저장하지 못했습니다.');
}

/** 건축물 유형 목록 저장 — 모든 발주서·접수 수정·CRM이 이 목록을 쓴다 */
export async function saveOrderFormPropertyTypeSettings(
  authToken: string,
  options: { value: string; label: string }[],
): Promise<OrderFormChoiceSettings> {
  const res = await fetch(`${API}/orderforms/choice-settings/property-types`, {
    method: 'PUT',
    headers: { ...headers(authToken), 'Content-Type': 'application/json' },
    body: JSON.stringify({ options }),
  });
  return choiceSettingsResult(res, '건축물 유형을 저장하지 못했습니다.');
}

/** 관리자: 폼 메시지 설정 조회 */
export async function getFormConfig(authToken: string): Promise<OrderFormConfigPublic> {
  const res = await fetch(`${API}/orderforms/form-config`, { headers: headers(authToken) });
  if (!res.ok) throw new Error('폼 메시지 설정을 불러올 수 없습니다.');
  return res.json();
}

/** 관리자: 폼 메시지 설정 수정 */
export async function updateFormConfig(
  authToken: string,
  data: Partial<OrderFormConfigPublic>
): Promise<void> {
  const res = await fetch(`${API}/orderforms/form-config`, {
    method: 'PUT',
    headers: headers(authToken),
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || '저장에 실패했습니다.');
  }
}

/** 관리자: 브랜드별 취소·변경 안내 덮어쓰기. items null이면 공통 사용 */
export async function updateBrandCancellationGuide(
  authToken: string,
  operatingCompanyId: string,
  items: string[] | null,
): Promise<{ operatingCompanyId: string; cancellationGuideItems: string[] | null }> {
  const res = await fetch(`${API}/orderforms/form-config/brand-cancellation-guide`, {
    method: 'PUT',
    headers: headers(authToken),
    body: JSON.stringify({ operatingCompanyId, items }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || '브랜드 안내 저장에 실패했습니다.');
  }
  return res.json();
}

/** 브랜드별 고객 링크 메시지 설정 */
export type OrderFormBrandCustomerLinkConfigPublic = Pick<
  OrderFormConfigPublic,
  | 'formTitle'
  | 'priceLabel'
  | 'reviewEventText'
  | 'footerNotice1'
  | 'footerNotice2'
  | 'customerLinkTotalLine'
  | 'customerLinkBalanceLine'
  | 'customerLinkScheduleLine'
  | 'customerLinkTimeDetailLine'
  | 'customerLinkOrderIntro'
  | 'customerLinkCsNotice'
  | 'customerLinkCsUrlLabel'
  | 'customerLinkPaybackBlock'
  | 'customerLinkBlockOrder'
  | 'customerLinkMessageTemplate'
> & {
  operatingCompanyId: string;
  updatedAt?: string;
};

export async function listBrandCustomerLinkConfigs(
  authToken: string,
): Promise<{ items: OrderFormBrandCustomerLinkConfigPublic[] }> {
  const res = await fetch(`${API}/orderforms/customer-link-configs`, { headers: headers(authToken) });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || '고객 링크 설정 목록을 불러올 수 없습니다.');
  }
  return res.json();
}

export async function getBrandCustomerLinkConfig(
  authToken: string,
  operatingCompanyId: string,
): Promise<OrderFormBrandCustomerLinkConfigPublic> {
  const q = new URLSearchParams({ operatingCompanyId });
  const res = await fetch(`${API}/orderforms/customer-link-config?${q}`, { headers: headers(authToken) });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || '고객 링크 설정을 불러올 수 없습니다.');
  }
  return res.json();
}

export async function updateBrandCustomerLinkConfig(
  authToken: string,
  operatingCompanyId: string,
  data: Partial<OrderFormBrandCustomerLinkConfigPublic>,
): Promise<OrderFormBrandCustomerLinkConfigPublic> {
  const res = await fetch(`${API}/orderforms/customer-link-config`, {
    method: 'PUT',
    headers: headers(authToken),
    body: JSON.stringify({ ...data, operatingCompanyId }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || '저장에 실패했습니다.');
  }
  return res.json();
}

/** 공개: 발주서 제출 (인증 없음) - preferredDate/preferredTime은 관리자 설정 시 생략 가능 */
export async function submitOrderForm(
  token: string,
  data: {
    cleaningKind?: OrderFormCleaningKind;
    customerName: string;
    address: string;
    addressDetail?: string;
    /** 마케터 주소 잠금이 아닐 때 true — 「주소 검색」 경유 확인(서버 검증) */
    addressSelectedViaSearch?: boolean;
    customerPhone: string;
    customerPhone2?: string;
    customerEmail?: string;
    /** true면 고객이 이메일을 쓰지 않고 제출한다 */
    customerEmailUnused?: boolean;
    /** 공급·전용 모두 평 단위. 전용일 때는 exclusiveAreaSqm 생략(null). */
    areaPyeong?: number | null;
    areaBasis?: string;
    propertyType?: string;
    preferredDate?: string;
    preferredTime?: string;
    preferredTimeDetail?: string | null;
    roomCount?: number;
    balconyCount?: number;
    bathroomCount?: number;
    kitchenCount?: number;
    buildingType?: string;
    moveInTiming?: MoveInTiming;
    moveInDate?: string;
    moveInDateUndecided?: boolean;
    isOneRoom?: boolean;
    oneRoomLoft?: boolean | null;
    oneRoomSlidingPartition?: boolean | null;
    structureBalconyNonExpanded?: boolean | null;
    structurePartitionWall?: boolean | null;
    structureOutdoorTerrace?: boolean | null;
    specialNotes?: string;
    /** 전문 시공 옵션 id 목록 */
    professionalOptionIds?: Array<string | { id: string; quantity?: number; unitAmount?: number | null }>;
    exclusiveAreaSqm?: number | null;
    /** 동적 템플릿 추가 항목 답변 {fieldKey: value} */
    answers?: Record<string, unknown>;
    consents?: OrderFormSubmissionConsents;
  }
): Promise<void> {
  if (isDesignerPreviewOrderToken(token)) {
    throw new Error('미리보기 발주서는 제출할 수 없습니다.');
  }
  const res = await fetch(appendPublicQuery(`${API}/orderforms/submit/${encodeURIComponent(token)}`), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || '제출에 실패했습니다.');
  }
}

export async function resendOrderFormSubmissionEmailByToken(
  token: string,
  body?: { additionalEmail?: string | null },
): Promise<{
  ok: boolean;
  status: OrderFormSubmissionEmailStatus;
  submissionEmail: OrderFormSubmissionEmailInfo | null;
  additionalResults?: Array<{ email: string; ok: boolean; error?: string }>;
}> {
  const res = await fetch(
    appendPublicQuery(`${API}/orderforms/by-token/${encodeURIComponent(token)}/resend-submission-email`),
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body ?? {}),
    },
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || '확인 메일 재발송에 실패했습니다.');
  }
  return data as {
    ok: boolean;
    status: OrderFormSubmissionEmailStatus;
    submissionEmail: OrderFormSubmissionEmailInfo | null;
    additionalResults?: Array<{ email: string; ok: boolean; error?: string }>;
  };
}

export async function resendOrderFormSubmissionEmail(
  authToken: string,
  orderFormId: string,
): Promise<{ ok: boolean; status: OrderFormSubmissionEmailStatus; submissionEmail: OrderFormSubmissionEmailInfo | null }> {
  const res = await fetch(`${API}/orderforms/${encodeURIComponent(orderFormId)}/resend-submission-email`, {
    method: 'POST',
    headers: headers(authToken),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((body as { error?: string }).error || '확인 메일 재발송에 실패했습니다.');
  }
  return body as {
    ok: boolean;
    status: OrderFormSubmissionEmailStatus;
    submissionEmail: OrderFormSubmissionEmailInfo | null;
  };
}

export async function sendOrderFormOrderLinkAlimtalk(
  authToken: string,
  orderFormId: string,
  body?: { toPhone?: string | null },
): Promise<{ ok: boolean; logId: string; messageId?: string; chargeStatus: string }> {
  const res = await fetch(`${API}/orderforms/${encodeURIComponent(orderFormId)}/alimtalk/order-link`, {
    method: 'POST',
    headers: headers(authToken),
    body: JSON.stringify(body ?? {}),
  });
  const data = (await res.json().catch(() => ({}))) as {
    error?: string;
    ok?: boolean;
    logId?: string;
    messageId?: string;
    chargeStatus?: string;
  };
  if (!res.ok) {
    throw new OrderLinkAlimtalkError(
      data.error || '알림톡 발송에 실패했습니다.',
      (data as { smsAvailable?: boolean }).smsAvailable !== false,
    );
  }
  return data as { ok: boolean; logId: string; messageId?: string; chargeStatus: string };
}

/** 문자로 보내기 전 — 받는 번호·문자 내용·비용 */
export async function getOrderLinkSmsQuote(authToken: string, orderFormId: string): Promise<OrderLinkSmsQuote> {
  const res = await fetch(`${API}/orderforms/${encodeURIComponent(orderFormId)}/sms/order-link/preview`, {
    headers: headers(authToken),
  });
  const data = (await res.json().catch(() => ({}))) as Partial<OrderLinkSmsQuote> & { error?: string };
  if (!res.ok || typeof data.body !== 'string') {
    throw new Error(data.error || '문자 내용을 불러오지 못했습니다.');
  }
  return data as OrderLinkSmsQuote;
}

/** 발주서 안내를 문자로 보낸다 */
export async function sendOrderFormOrderLinkSms(
  authToken: string,
  orderFormId: string,
  body?: { toPhone?: string | null },
): Promise<{ ok: boolean; kind: 'SMS' | 'LMS'; chargeStatus?: string; chargedKrw?: number }> {
  const res = await fetch(`${API}/orderforms/${encodeURIComponent(orderFormId)}/sms/order-link`, {
    method: 'POST',
    headers: headers(authToken),
    body: JSON.stringify(body ?? {}),
  });
  const data = (await res.json().catch(() => ({}))) as {
    error?: string;
    ok?: boolean;
    kind?: 'SMS' | 'LMS';
    chargeStatus?: string;
    chargedKrw?: number;
  };
  if (!res.ok || !data.ok) {
    throw new Error(
      data.error || (res.status === 404 ? '문자 보내기를 아직 쓸 수 없습니다.' : '문자 발송에 실패했습니다.'),
    );
  }
  return { ok: true, kind: data.kind ?? 'LMS', chargeStatus: data.chargeStatus, chargedKrw: data.chargedKrw };
}

/** 발주서 안내 발송 상태 한 건. 아직 서버가 모르면 null */
export async function getOrderLinkSendStatus(
  authToken: string,
  orderFormId: string,
): Promise<OrderLinkSendInfo | null> {
  const res = await fetch(`${API}/orderforms/${encodeURIComponent(orderFormId)}/alimtalk/order-link/status`, {
    headers: headers(authToken),
  });
  if (!res.ok) return null;
  const data = (await res.json().catch(() => ({}))) as { orderLinkSend?: OrderLinkSendInfo | null };
  return data.orderLinkSend ?? null;
}

/** 공개: 고객 발주서 — 전문 시공 옵션 (활성만) */
export async function getPublicProfessionalOptions(): Promise<{ items: ProfessionalSpecialtyOptionDto[] }> {
  const res = await fetch(appendPublicQuery(`${API}/orderforms/professional-options`));
  if (!res.ok) throw new Error('전문 시공 옵션을 불러올 수 없습니다.');
  return res.json();
}

/** 관리자: 전문 시공 옵션 전체 */
export async function getAllProfessionalOptions(
  authToken: string
): Promise<ProfessionalSpecialtyOptionDto[]> {
  const res = await fetch(`${API}/orderforms/professional-options/all`, {
    headers: headers(authToken),
  });
  if (!res.ok) throw new Error('전문 시공 옵션을 불러올 수 없습니다.');
  const data = (await res.json()) as { items: ProfessionalSpecialtyOptionDto[] };
  return data.items ?? [];
}

export async function createProfessionalOption(
  authToken: string,
  data: {
    label: string;
    parentId?: string | null;
    isGroup?: boolean;
    priceHint?: string;
    priceAmount?: number | null;
    emoji?: string;
    color?: string;
    sortOrder?: number;
    isActive?: boolean;
  }
): Promise<ProfessionalSpecialtyOptionDto> {
  const res = await fetch(`${API}/orderforms/professional-options`, {
    method: 'POST',
    headers: headers(authToken),
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || '추가에 실패했습니다.');
  }
  return res.json();
}

export async function updateProfessionalOption(
  authToken: string,
  id: string,
  data: Partial<
    Pick<
      ProfessionalSpecialtyOptionDto,
      | 'label'
      | 'parentId'
      | 'isGroup'
      | 'priceHint'
      | 'priceAmount'
      | 'emoji'
      | 'color'
      | 'sortOrder'
      | 'isActive'
    >
  >
): Promise<ProfessionalSpecialtyOptionDto> {
  const res = await fetch(`${API}/orderforms/professional-options/${id}`, {
    method: 'PATCH',
    headers: headers(authToken),
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || '수정에 실패했습니다.');
  }
  return res.json();
}

export async function deleteProfessionalOption(authToken: string, id: string): Promise<void> {
  const res = await fetch(`${API}/orderforms/professional-options/${id}`, {
    method: 'DELETE',
    headers: headers(authToken),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || '삭제에 실패했습니다.');
  }
}

/* ========================= 발주서 현장 사진 (Cloudinary) ========================= */

export interface OrderFormPhotoItem {
  id: string;
  orderFormId: string;
  secureUrl: string;
  width: number | null;
  height: number | null;
  createdAt: string;
}

/** 공개(토큰): 발주서 현장 사진 목록 */
export async function listOrderFormPhotosByToken(
  token: string
): Promise<{ items: OrderFormPhotoItem[] }> {
  const res = await fetch(appendPublicQuery(`${API}/orderforms/by-token/${encodeURIComponent(token)}/photos`));
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || '사진을 불러올 수 없습니다.');
  }
  return res.json();
}

/** 공개(토큰): 발주서 현장 사진 업로드 (다중). 제출 전에만 가능. */
export async function uploadOrderFormPhotosByToken(
  token: string,
  files: File[]
): Promise<{ items: OrderFormPhotoItem[] }> {
  const fd = new FormData();
  for (const f of files) fd.append('images', f);
  const res = await fetch(appendPublicQuery(`${API}/orderforms/by-token/${encodeURIComponent(token)}/photos`), {
    method: 'POST',
    body: fd,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || '사진 업로드에 실패했습니다.');
  }
  return res.json();
}

/** 공개(토큰): 발주서 현장 사진 개별 삭제. 제출 전에만 가능. */
export async function deleteOrderFormPhotoByToken(
  token: string,
  photoId: string
): Promise<void> {
  const res = await fetch(
    appendPublicQuery(`${API}/orderforms/by-token/${encodeURIComponent(token)}/photos/${encodeURIComponent(photoId)}`),
    { method: 'DELETE' }
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || '사진 삭제에 실패했습니다.');
  }
}

/** 관리자·마케터: 발주서 현장 사진 목록 (orderFormId 기준) */
export async function getAdminOrderFormPhotos(
  authToken: string,
  orderFormId: string
): Promise<{ items: OrderFormPhotoItem[] }> {
  const res = await fetch(`${API}/orderforms/${orderFormId}/photos`, {
    headers: headers(authToken),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || '사진을 불러올 수 없습니다.');
  }
  return res.json();
}

/** 추가 시공 「눌러서 넣기」 이름 — 전에 적은 이름(마지막에 적은 금액)과 전문 시공 옵션 이름 */
export type ExtraWorkNameSuggestion = { name: string; lastAmountWon: number | null; kind: 'used' | 'option' };

export async function getExtraWorkNameSuggestions(token: string): Promise<ExtraWorkNameSuggestion[]> {
  const res = await fetch(`${API}/orderforms/extra-work-names`, { headers: headers(token) });
  if (!res.ok) return [];
  const data = (await res.json().catch(() => null)) as { items?: ExtraWorkNameSuggestion[] } | null;
  return Array.isArray(data?.items) ? data.items : [];
}

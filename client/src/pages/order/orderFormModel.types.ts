import type { MoveInTiming } from '@shared/orderFormMoveInTiming';
import type { InternalCustomerTone } from '../../constants/internalCustomerTone';
import type { OperatingCompanyCancellationPolicy } from '@shared/operatingCompanyCancellationPolicy';
import type { OrderFormPublicTemplate } from '../../api/orderform';
import type { CrmOrderIssueSeed } from '../../components/orderform/OrderIssueInlinePanel';

export type OrderFormFields = {
  cleaningKind: string;
  customerName: string;
  customerPhone: string;
  customerPhoneSecondary: string;
  customerEmail: string;
  /** 고객이 「이메일 미사용」을 고른 경우. 제출 시 이메일 없이 진행한다. */
  customerEmailUnused: boolean;
  address: string;
  addressDetail: string;
  propertyType: string;
  areaBasis: string;
  areaPyeong: string;
  exclusiveAreaSqm: string;
  preferredDate: string;
  preferredTime: string;
  preferredTimeDetail: string;
  roomCount: string;
  balconyCount: string;
  bathroomCount: string;
  kitchenCount: string;
  buildingType: string;
  moveInTiming: MoveInTiming | '';
  moveInDate: string;
  moveInDateUndecided: boolean;
  isOneRoom: boolean;
  /** 원룸일 때만. null = 아직 확인 안 함 */
  oneRoomLoft: boolean | null;
  oneRoomSlidingPartition: boolean | null;
  /** 집 구조. null = 확인 전. 원룸과 무관 */
  structureBalconyNonExpanded: boolean | null;
  structurePartitionWall: boolean | null;
  structureOutdoorTerrace: boolean | null;
  specialNotes: string;
};

export const EMPTY_ORDER_FORM_FIELDS: OrderFormFields = {
  cleaningKind: '',
  customerName: '',
  customerPhone: '',
  customerPhoneSecondary: '',
  customerEmail: '',
  customerEmailUnused: false,
  address: '',
  addressDetail: '',
  propertyType: '',
  areaBasis: '',
  areaPyeong: '',
  exclusiveAreaSqm: '',
  preferredDate: '',
  preferredTime: '',
  preferredTimeDetail: '',
  roomCount: '',
  balconyCount: '0',
  bathroomCount: '',
  kitchenCount: '0',
  buildingType: '',
  moveInTiming: '',
  moveInDate: '',
  moveInDateUndecided: false,
  isOneRoom: false,
  oneRoomLoft: null,
  oneRoomSlidingPartition: null,
  structureBalconyNonExpanded: null,
  structurePartitionWall: null,
  structureOutdoorTerrace: null,
  specialNotes: '',
};

export type OrderFormLoadedOrder = {
  customerName: string;
  totalAmount: number;
  depositAmount: number;
  balanceAmount: number;
  optionNote: string | null;
  /** 추가 시공이 있을 때의 기본 청소 금액 */
  baseAmount?: number | null;
  /** 마케터가 넣은 추가 시공 */
  extraWorks?: Array<{ name: string; amountWon: number }> | null;
  preferredDate: string | null;
  preferredTime: string | null;
  preferredTimeDetail: string | null;
  areaPyeong?: number | null;
  areaBasis?: string | null;
  formConfig?: {
    formTitle?: string;
    priceLabel?: string | null;
    reviewEventText?: string | null;
    footerNotice1?: string | null;
    footerNotice2?: string | null;
    infoContent?: string | null;
    infoLinkText?: string | null;
    submitSuccessTitle?: string | null;
    submitSuccessBody?: string | null;
    timeSlotAckTitle?: string | null;
    timeSlotAckBody?: string | null;
    timeSlotAckConsentHint?: string | null;
    serviceDateAckTitle?: string | null;
    serviceDateAckBody?: string | null;
    serviceDateAckConsentHint?: string | null;
    guidePolicy?: OperatingCompanyCancellationPolicy;
    timeSlotQuestionTitle?: string | null;
    timeSlotLabels?: Record<'오전' | '오후' | '사이청소' | '조율', string>;
    timeSlotLabelsJson?: Record<string, string> | null;
    /** 업체 공통 건축물 유형(톱니바퀴로 저장) */
    propertyTypeOptions?: { value: string; label: string }[] | null;
  };
  template?: OrderFormPublicTemplate | null;
  prefillAnswers?: Record<string, unknown> | null;
  fillRules?: Record<string, { customer: boolean; required: boolean }> | null;
  /** 발급 시 체크된 경우만 고객 확인 단계에서 추가 시공비 안내를 띄운다 */
  extraWorkNotice?: boolean;
};

export type SubmitValidationIssue = { message: string; fieldId?: string };
export type SubmitErrorModalState = {
  messages: string[];
  fieldId?: string;
} | null;

/** 마케터 선입력 편집/발급 모드 — 지정 시 고객 폼과 동일 화면을 재사용 */
export interface OrderFormEditorContext {
  authToken: string;
  onClose?: () => void;
  orderFormId?: string;
  create?: {
    templateId?: string;
    pendingInquiryId?: string;
    internalCustomerTone?: InternalCustomerTone;
    leadSource?: string;
    operatingCompanyId?: string;
    collaborationMarketerId?: string | null;
    /** 체크한 발급만 고객 확인 단계에서 추가 시공비 안내를 띄운다. 기본은 끔 */
    extraWorkNotice?: boolean;
    onCreated: (order: import('../../api/orderform').OrderForm) => void;
    crmSeed?: CrmOrderIssueSeed;
  };
  inline?: boolean;
  /** 발급 화면 — 발급 단추가 화면 밖에 있을 때 금액 요약과 발급 단추를 화면 아래(PC는 오른쪽 아래)에 띄운다 */
  floatingIssueBar?: boolean;
  /** 관리자 발급(PC) — 칸을 격자로 짧게 놓고 금액 표·발급 단추를 오른쪽에 붙인다. 좁은 화면에서는 한 줄 배치 그대로 */
  wideIssueLayout?: boolean;
  /** 넓은 발급 화면 왼쪽 맨 아래에 붙이는 「그 밖의 설정」 */
  issueFooterSlot?: import('react').ReactNode;
}

export const PROPERTY_TYPE_OPTIONS = [
  { value: '아파트', label: '아파트' },
  { value: '오피스텔', label: '오피스텔' },
  { value: '빌라(연립)', label: '빌라(연립)' },
  { value: '상가', label: '상가' },
  { value: '기타', label: '기타' },
] as const;

export const AREA_BASIS_COST_WARNING =
  '잘못된 평수기입으로 인한 서비스비용변동은 책임지지 않습니다.';

export const ORDER_FORM_PREFERRED_DATE_PENALTY_NOTICE =
  '희망 청소일을 잘못 적으면 위약금·취소 비용이 생길 수 있으며, 그 책임은 업체에 있지 않습니다. 반드시 안내사항(주의사항)을 읽어 주세요.';

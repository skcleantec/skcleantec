/** 서버 `OrderFollowupStatus` 와 동일 */
export type OrderFollowupStatus =
  | 'REQUESTED'
  | 'ABSENT'
  | 'DEPOSIT_PENDING'
  | 'ON_HOLD'
  | 'RESERVED'
  | 'FULFILLED'
  | 'OTHER_COMPANY_HIRED'
  /** 전화번호 없이 숨고·미소 채팅으로만 상담 중 */
  | 'CHAT'
  /** 더 상담하지 않아도 되는 고객 — 다시 저장하지 않고 전화 대상에서 빠진다 */
  | 'CONSULT_DONE';

export const ORDER_FOLLOWUP_STATUS_LABEL: Record<OrderFollowupStatus, string> = {
  REQUESTED: '요청',
  ABSENT: '부재',
  DEPOSIT_PENDING: '예약금 대기',
  ON_HOLD: '보류·고민',
  RESERVED: '입금 완료',
  FULFILLED: '처리 완료',
  OTHER_COMPANY_HIRED: '다른업체고용',
  CHAT: '채팅',
  CONSULT_DONE: '상담완료',
};

/** 사람이 직접 고르는 상태 — CRM 「처리 구분」과 같은 항목·순서 + 마무리 상태 */
export const ORDER_FOLLOWUP_MANUAL_STATUS_OPTIONS: { value: OrderFollowupStatus; label: string }[] = [
  { value: 'ABSENT', label: ORDER_FOLLOWUP_STATUS_LABEL.ABSENT },
  { value: 'ON_HOLD', label: ORDER_FOLLOWUP_STATUS_LABEL.ON_HOLD },
  { value: 'REQUESTED', label: ORDER_FOLLOWUP_STATUS_LABEL.REQUESTED },
  { value: 'CHAT', label: ORDER_FOLLOWUP_STATUS_LABEL.CHAT },
  { value: 'CONSULT_DONE', label: ORDER_FOLLOWUP_STATUS_LABEL.CONSULT_DONE },
  { value: 'FULFILLED', label: ORDER_FOLLOWUP_STATUS_LABEL.FULFILLED },
  { value: 'OTHER_COMPANY_HIRED', label: ORDER_FOLLOWUP_STATUS_LABEL.OTHER_COMPANY_HIRED },
];

export const ORDER_FOLLOWUP_STATUS_OPTIONS: { value: OrderFollowupStatus; label: string }[] = [
  { value: 'REQUESTED', label: ORDER_FOLLOWUP_STATUS_LABEL.REQUESTED },
  { value: 'CHAT', label: ORDER_FOLLOWUP_STATUS_LABEL.CHAT },
  { value: 'ABSENT', label: ORDER_FOLLOWUP_STATUS_LABEL.ABSENT },
  { value: 'DEPOSIT_PENDING', label: ORDER_FOLLOWUP_STATUS_LABEL.DEPOSIT_PENDING },
  { value: 'ON_HOLD', label: ORDER_FOLLOWUP_STATUS_LABEL.ON_HOLD },
  { value: 'RESERVED', label: ORDER_FOLLOWUP_STATUS_LABEL.RESERVED },
  { value: 'FULFILLED', label: ORDER_FOLLOWUP_STATUS_LABEL.FULFILLED },
  { value: 'OTHER_COMPANY_HIRED', label: ORDER_FOLLOWUP_STATUS_LABEL.OTHER_COMPANY_HIRED },
  { value: 'CONSULT_DONE', label: ORDER_FOLLOWUP_STATUS_LABEL.CONSULT_DONE },
];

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
  | 'CHAT';

export const ORDER_FOLLOWUP_STATUS_LABEL: Record<OrderFollowupStatus, string> = {
  REQUESTED: '요청',
  ABSENT: '부재',
  DEPOSIT_PENDING: '예약금 대기',
  ON_HOLD: '보류·고민',
  RESERVED: '입금 완료',
  FULFILLED: '처리 완료',
  OTHER_COMPANY_HIRED: '다른업체고용',
  CHAT: '채팅',
};

export const ORDER_FOLLOWUP_STATUS_OPTIONS: { value: OrderFollowupStatus; label: string }[] = [
  { value: 'REQUESTED', label: ORDER_FOLLOWUP_STATUS_LABEL.REQUESTED },
  { value: 'CHAT', label: ORDER_FOLLOWUP_STATUS_LABEL.CHAT },
  { value: 'ABSENT', label: ORDER_FOLLOWUP_STATUS_LABEL.ABSENT },
  { value: 'DEPOSIT_PENDING', label: ORDER_FOLLOWUP_STATUS_LABEL.DEPOSIT_PENDING },
  { value: 'ON_HOLD', label: ORDER_FOLLOWUP_STATUS_LABEL.ON_HOLD },
  { value: 'RESERVED', label: ORDER_FOLLOWUP_STATUS_LABEL.RESERVED },
  { value: 'FULFILLED', label: ORDER_FOLLOWUP_STATUS_LABEL.FULFILLED },
  { value: 'OTHER_COMPANY_HIRED', label: ORDER_FOLLOWUP_STATUS_LABEL.OTHER_COMPANY_HIRED },
];

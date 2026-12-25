import type { OneTwoRoomKind } from './oneTwoRoomKind';
import type { InternalCustomerTone } from '../../../constants/internalCustomerTone';
import type { LeaderCrewSet } from '../../../utils/leaderCrewSets';
import type { MoveInTiming } from '@shared/orderFormMoveInTiming';

/** 접수 수정 모달 폼 필드 (ScheduleInquiryDetailModal 공통) */
export type InquiryEditFormFields = {
  customerName: string;
  nickname: string;
  customerPhone: string;
  address: string;
  addressDetail: string;
  roomCount: string;
  bathroomCount: string;
  balconyCount: string;
  preferredDate: string;
  preferredTime: string;
  betweenScheduleSlot: string;
  preferredTimeDetail: string;
  memo: string;
  teamLeaderIds: string[];
  /** 담당 팀장 + 팀원 세트 (UI 원본) */
  leaderCrewSets: LeaderCrewSet[];
  crewMemberCount: number;
  crewMemberNames: string[];
  /** 팀원 슬롯별 담당 팀장 id (복수 비단독 팀장일 때) */
  crewMemberLeaderIds: string[];
  soloTeamLeaderIds: string[];
  status: string;
  createdById: string;
  collaborationMarketerId: string;
  operatingCompanyId: string;
  customerPhone2: string;
  propertyType: string;
  isOneRoom: boolean;
  oneTwoRoomKind: OneTwoRoomKind;
  areaBasis: string;
  areaPyeong: string;
  exclusiveAreaSqm: string;
  buildingType: string;
  moveInTiming: MoveInTiming | '';
  moveInDate: string;
  moveInDateUndecided: boolean;
  kitchenCount: string;
  amountTotal: string;
  /** 「추가 시공 고치기」를 연 동안의 줄 — 없으면(undefined·null) 고치지 않는다 */
  extraWorkRows?: { name: string; amount: string }[] | null;
  /** 「추가 시공 고치기」 — 기본 청소 금액 */
  extraBaseAmount?: string;
  amountDeposit: string;
  amountBalance: string;
  externalTransferFee: string;
  scheduleMemo: string;
  specialNotes: string;
  /** 발주서 고객 특이사항. 발주서가 있을 때만 저장 */
  customerOrderNotes: string;
  consultationMemo: string;
  internalCustomerTone: InternalCustomerTone;
  professionalOptionIds: string[];
  /** 유입 플랫폼 — Inquiry.source (카탈로그 label) */
  leadSource: string;
  /** 발주서 커스텀 칸 답 — OrderForm.customerAnswers / prefillAnswers 와 동일 키 */
  orderFormAnswers: Record<string, unknown>;
};

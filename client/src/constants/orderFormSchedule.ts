import {
  DEFAULT_ORDER_TIME_SLOT_LABELS,
  ORDER_TIME_SLOT_VALUES,
  buildOrderTimeSlotOptions,
  buildTimeSlotOptionsForForm,
  isAllowedPreferredTimeValue,
  labelForTimeSlotFromLabels,
  preferredTimeOptionsFromTemplateFields,
  resolvePreferredTimeSlotForDetail,
  shortTimeSlotLabelFromLabels,
  type OrderTimeSlot,
  type OrderTimeSlotLabels,
  type OrderTimeSlotLabelsJson,
} from '@shared/orderFormTimeSlotLabels';

export type { OrderTimeSlot, OrderTimeSlotLabels, OrderTimeSlotLabelsJson };

/** @deprecated buildOrderTimeSlotOptions(labels) 사용 — 기본 라벨 3개 */
export const ORDER_TIME_SLOT_OPTIONS = buildOrderTimeSlotOptions();

/**
 * 구체적 시각은 어느 시간대든 고르지 않아도 된다(2026-12-29 표마왕).
 * 교통·날씨 등으로 도착 시각을 지킬 수 없을 때가 있어, 고객에게 약속처럼 보이지 않게 한다.
 */
export function isPreferredTimeDetailRequired(_slot: string | null | undefined): boolean {
  return false;
}

/** 구체적 시각 칸·고객 발주서에 함께 보여 주는 안내 */
export const PREFERRED_TIME_DETAIL_VARIANCE_NOTICE =
  '희망 시각은 참고용이에요. 교통 상황, 날씨·자연재해(폭설·폭우 등), 앞 현장 작업 상황에 따라 도착 시간이 달라질 수 있어요. 고르지 않아도 접수됩니다.';

export function labelForTimeSlot(
  value: string | null | undefined,
  labels?: OrderTimeSlotLabelsJson | OrderTimeSlotLabels | null,
): string {
  return labelForTimeSlotFromLabels(value, labels);
}

/** 목록용 짧은 표기: 오전 / 오후 / 사이 */
export function shortTimeSlotLabel(
  value: string | null | undefined,
  labels?: OrderTimeSlotLabelsJson | OrderTimeSlotLabels | null,
): string {
  return shortTimeSlotLabelFromLabels(value, labels);
}

export {
  DEFAULT_ORDER_TIME_SLOT_LABELS,
  ORDER_TIME_SLOT_VALUES,
  buildOrderTimeSlotOptions,
  buildTimeSlotOptionsForForm,
  isAllowedPreferredTimeValue,
  preferredTimeOptionsFromTemplateFields,
  resolvePreferredTimeSlotForDetail,
};

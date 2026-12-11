import type { InquiryHighlightColor, InquiryRegionRule } from '@shared/inquiryListDisplay';

/** Tailwind 가 찾을 수 있게 글자 그대로 둔다 */
const TEXT: Record<InquiryHighlightColor, string> = {
  red: 'text-red-600',
  orange: 'text-orange-600',
  amber: 'text-amber-700',
  green: 'text-green-700',
  teal: 'text-teal-700',
  blue: 'text-blue-700',
  indigo: 'text-indigo-700',
  purple: 'text-purple-700',
  pink: 'text-pink-600',
  slate: 'text-slate-900',
};
const BG: Record<InquiryHighlightColor, string> = {
  red: 'bg-red-100',
  orange: 'bg-orange-100',
  amber: 'bg-amber-100',
  green: 'bg-green-100',
  teal: 'bg-teal-100',
  blue: 'bg-blue-100',
  indigo: 'bg-indigo-100',
  purple: 'bg-purple-100',
  pink: 'bg-pink-100',
  slate: 'bg-slate-200',
};
/** 줄 전체 배경은 더 옅게 */
const ROW_BG: Record<InquiryHighlightColor, string> = {
  red: 'bg-red-50',
  orange: 'bg-orange-50',
  amber: 'bg-amber-50',
  green: 'bg-green-50',
  teal: 'bg-teal-50',
  blue: 'bg-blue-50',
  indigo: 'bg-indigo-50',
  purple: 'bg-purple-50',
  pink: 'bg-pink-50',
  slate: 'bg-slate-100',
};
/** 색 고르기 동그라미 */
export const SWATCH: Record<InquiryHighlightColor, string> = {
  red: 'bg-red-500',
  orange: 'bg-orange-500',
  amber: 'bg-amber-400',
  green: 'bg-green-600',
  teal: 'bg-teal-500',
  blue: 'bg-blue-600',
  indigo: 'bg-indigo-600',
  purple: 'bg-purple-600',
  pink: 'bg-pink-500',
  slate: 'bg-slate-500',
};

/** 주소 글자에 줄 강조(글자색·두껍게·밑줄·배경) */
export function regionTextClass(rule: InquiryRegionRule | null): string {
  if (!rule) return '';
  return [
    rule.textColor ? TEXT[rule.textColor] : '',
    rule.bold ? 'font-bold' : '',
    rule.underline ? 'underline decoration-2 underline-offset-2' : '',
    rule.bgColor && rule.scope === 'address' ? `${BG[rule.bgColor]} rounded px-1` : '',
  ]
    .filter(Boolean)
    .join(' ');
}

/** 「줄 전체」 규칙의 줄 배경 */
export function regionRowBg(rule: InquiryRegionRule | null): string {
  if (!rule || rule.scope !== 'row' || !rule.bgColor) return '';
  return ROW_BG[rule.bgColor];
}

/** 유입경로 색 — 연한 배경 + 진한 글자 */
export function sourceChipClass(color: InquiryHighlightColor | null | undefined): string {
  if (!color) return '';
  return `${BG[color]} ${TEXT[color]} rounded px-1 font-semibold`;
}

/** 큰 금액 강조 — 글자색(+두껍게) */
export function amountTextClass(color: InquiryHighlightColor, bold: boolean): string {
  return `${TEXT[color]} ${bold ? 'font-bold' : ''}`;
}

/** 스케쥴 카드처럼 배경이 이미 칠해진 곳 — 지역 「줄 전체」 배경을 우선 적용 */
const ROW_BG_STRONG: Record<InquiryHighlightColor, string> = {
  red: '!bg-red-50',
  orange: '!bg-orange-50',
  amber: '!bg-amber-50',
  green: '!bg-green-50',
  teal: '!bg-teal-50',
  blue: '!bg-blue-50',
  indigo: '!bg-indigo-50',
  purple: '!bg-purple-50',
  pink: '!bg-pink-50',
  slate: '!bg-slate-100',
};
export function regionRowBgStrong(rule: InquiryRegionRule | null): string {
  if (!rule || rule.scope !== 'row' || !rule.bgColor) return '';
  return ROW_BG_STRONG[rule.bgColor];
}

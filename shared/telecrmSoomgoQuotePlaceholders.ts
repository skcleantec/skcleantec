/** 텔레CRM — 숨고 견적보내기 플레이스홀더 (shared) */
import type { SoomgoMessageStep } from './soomgoMessagePresets';
import { applyTelecrmSoomgoFollowupPlaceholders } from './telecrmSoomgoFollowupAuto';

export type SoomgoQuotePlaceholderCtx = {
  customerName?: string;
  nickname?: string;
  quoteTotalWon?: number | null;
  paybackWon?: number | null;
  pyeong?: string;
  /** 추가 시공을 뺀 기본 청소 금액 — 없으면 견적 합계를 쓴다 */
  baseWon?: number | null;
  /** 견적에 넣은 추가 시공 줄 — 없으면 {추가시공내역}·{추가시공합계}가 든 줄은 통째로 빠진다 */
  extraWorks?: Array<{ name: string; amountWon: number }> | null;
};

const EXTRA_WORK_MARKS = ['①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧', '⑨', '⑩'];

/** {추가시공내역}·{추가시공합계}·{기본금액} — 추가 시공이 없으면 그 코드가 든 줄을 빈 줄 없이 뺀다 */
export function applySoomgoQuoteExtraWorkPlaceholders(text: string, ctx: SoomgoQuotePlaceholderCtx): string {
  let result = String(text ?? '')
    .replace(/\{\s*추가\s*시공\s*내역\s*\}/g, '{추가시공내역}')
    .replace(/\{\s*추가\s*시공\s*합계\s*\}/g, '{추가시공합계}')
    .replace(/\{\s*기본\s*금액\s*\}/g, '{기본금액}');
  const extras = (ctx.extraWorks ?? []).filter((line) => line.name.trim() && Number.isFinite(line.amountWon) && line.amountWon > 0);
  if (extras.length === 0) {
    result = result.replace(/^[^\n]*\{(?:추가시공내역|추가시공합계)\}[^\n]*(?:\n|$)/gm, '');
  } else {
    const list = extras
      .map((line, i) => `${EXTRA_WORK_MARKS[i] ?? `${i + 1}.`} ${line.name.trim()} ${formatSoomgoQuoteWon(Math.floor(line.amountWon))}`)
      .join('\n');
    const sum = extras.reduce((acc, line) => acc + Math.floor(line.amountWon), 0);
    result = result.replace(/\{추가시공내역\}/g, list).replace(/\{추가시공합계\}/g, formatSoomgoQuoteWon(sum));
  }
  const base = ctx.baseWon ?? ctx.quoteTotalWon;
  if (base != null && Number.isFinite(base)) {
    result = result.replace(/\{기본금액\}/g, formatSoomgoQuoteWon(Math.floor(base)));
  }
  return result;
}

export function formatSoomgoQuoteWon(n: number): string {
  return `${Number(n).toLocaleString('ko-KR')}원`;
}

export function computeSoomgoEventPriceWon(
  quoteTotalWon: number | null | undefined,
  paybackWon: number | null | undefined,
): number | null {
  if (quoteTotalWon == null || !Number.isFinite(quoteTotalWon)) return null;
  const payback = Math.max(0, Math.floor(Number(paybackWon) || 0));
  return Math.max(0, Math.floor(quoteTotalWon) - payback);
}

export function applySoomgoQuotePlaceholders(text: string, ctx: SoomgoQuotePlaceholderCtx): string {
  let result = applyTelecrmSoomgoFollowupPlaceholders(applySoomgoQuoteExtraWorkPlaceholders(text, ctx), ctx);
  const quote = ctx.quoteTotalWon;
  const payback = Math.max(0, Math.floor(Number(ctx.paybackWon) || 0));
  const eventPrice = computeSoomgoEventPriceWon(quote, payback);

  if (quote != null && Number.isFinite(quote)) {
    const formatted = formatSoomgoQuoteWon(Math.floor(quote));
    result = result.replace(/\{견적가\}/g, formatted);
    result = result.replace(/\{예상가\}/g, formatted);
  }
  // 페이백이 0원이어도 글에 「{페이백금액}」이 그대로 남지 않게
  result = result.replace(/\{페이백금액\}/g, formatSoomgoQuoteWon(payback));
  if (eventPrice != null) {
    const formatted = formatSoomgoQuoteWon(eventPrice);
    result = result.replace(/\{이벤트가\}/g, formatted);
    result = result.replace(/\{페이백금액을 뺀 견적가\}/g, formatted);
    result = result.replace(/\{페이백금액을뺀 견적가\}/g, formatted);
  }
  // 평수를 아직 모르면 빈칸으로(고객에게 「{평수}」 글자가 그대로 가지 않게)
  const pyeong = ctx.pyeong?.trim() ?? '';
  result = result.replace(/\{평수\}/g, pyeong);
  return result;
}

export function applySoomgoQuotePlaceholdersToSteps(
  steps: SoomgoMessageStep[],
  ctx: SoomgoQuotePlaceholderCtx,
): SoomgoMessageStep[] {
  return steps.map((step) => {
    if (step.type === 'text') {
      return { type: 'text', text: applySoomgoQuotePlaceholders(step.text, ctx) };
    }
    return step;
  });
}

export const SOOMGO_QUOTE_PLACEHOLDER_HINTS = [
  '{고객명}',
  '{닉네임}',
  '{견적가}',
  '{이벤트가}',
  '{페이백금액}',
  '{페이백금액을 뺀 견적가}',
  '{평수}',
  '{예상가}',
  '{기본금액}',
  '{추가시공내역}',
  '{추가시공합계}',
] as const;

import { computeEstimateTotalFromPyeong } from '@shared/estimateTotal';
import {
  buildTelecrmQuoteCopyText,
  type TelecrmConsultationQuoteLine,
  type TelecrmConsultationQuotePayload,
} from '@shared/telecrmConsultationQuote';

export type CrmPricingQuoteLine = {
  key: string;
  label: string;
  sublabel?: string;
  source: 'telecrm' | 'order';
  catalogAmountWon: number | null;
  amountWon: number | null;
  priceHint?: string | null;
  itemId?: string;
  optionId?: string;
};

export function crmQuoteLinesFromPayload(payload: TelecrmConsultationQuotePayload): CrmPricingQuoteLine[] {
  return payload.lines.map((line, i) => ({
    key: `${line.source}:${line.optionId ?? line.itemId ?? line.label}:${i}:${Date.now()}`,
    label: line.label,
    sublabel: line.sublabel,
    source: line.source,
    catalogAmountWon: line.catalogAmountWon,
    amountWon: line.amountWon,
    priceHint: line.priceHint,
    itemId: line.itemId,
    optionId: line.optionId,
  }));
}

export function crmQuotePayloadFromState(input: {
  pyeong: string;
  pricePerPyeong: number;
  minimumTotalAmount: number;
  quoteLines: CrmPricingQuoteLine[];
  baseEstimateOverrideWon?: number | null;
}): TelecrmConsultationQuotePayload {
  const pyeongNum = parseFloat(input.pyeong.replace(/,/g, ''));
  const catalogBaseEstimateWon =
    Number.isFinite(pyeongNum) && pyeongNum > 0 && input.pricePerPyeong > 0
      ? computeEstimateTotalFromPyeong(pyeongNum, input.pricePerPyeong, input.minimumTotalAmount)
      : null;
  const baseEstimateWon =
    input.baseEstimateOverrideWon != null ? input.baseEstimateOverrideWon : catalogBaseEstimateWon;
  const rawBase =
    Number.isFinite(pyeongNum) && pyeongNum > 0 && input.pricePerPyeong > 0
      ? Math.round(pyeongNum * input.pricePerPyeong)
      : null;
  const minimumApplied =
    input.minimumTotalAmount > 0 &&
    catalogBaseEstimateWon != null &&
    rawBase != null &&
    catalogBaseEstimateWon > rawBase &&
    input.baseEstimateOverrideWon == null;

  const lines: TelecrmConsultationQuoteLine[] = input.quoteLines.map((line) => ({
    source: line.source,
    label: line.label,
    sublabel: line.sublabel,
    itemId: line.itemId,
    optionId: line.optionId,
    catalogAmountWon: line.catalogAmountWon,
    amountWon: line.amountWon,
    priceHint: line.priceHint,
  }));

  const extrasTotal = input.quoteLines.reduce((sum, line) => sum + (line.amountWon ?? 0), 0);
  const grandTotalWon =
    baseEstimateWon != null ? baseEstimateWon + extrasTotal : extrasTotal > 0 ? extrasTotal : null;

  const payload: TelecrmConsultationQuotePayload = {
    pyeong: input.pyeong,
    baseEstimateWon,
    minimumApplied: minimumApplied || undefined,
    lines,
    grandTotalWon,
    copyText: '',
  };
  payload.copyText = buildTelecrmQuoteCopyText(payload);
  return payload;
}

export function crmQuoteGrandTotalWon(payload: TelecrmConsultationQuotePayload): number | null {
  return payload.grandTotalWon;
}

export function crmQuoteProfessionalOptionIdsFromLines(
  lines: CrmPricingQuoteLine[],
): Array<{ id: string; quantity?: number; unitAmount?: number | null }> {
  const out: Array<{ id: string; quantity?: number; unitAmount?: number | null }> = [];
  const seen = new Set<string>();
  for (const line of lines) {
    if (line.source !== 'order' || !line.optionId?.trim()) continue;
    const id = line.optionId.trim();
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      quantity: 1,
      ...(line.amountWon != null ? { unitAmount: line.amountWon } : {}),
    });
  }
  return out;
}

/**
 * CRM 견적 → 발주서 발급 금액 칸.
 * 기본 견적은 「입주청소 금액」, 금액이 있는 항목은 추가 시공 줄(이름·금액)로 나눈다.
 * 나눈 합이 견적 합계와 다르거나 줄이 너무 많으면 null — 그때는 합계만 총 금액으로 넘긴다.
 */
export function crmQuoteIssueSplit(
  payload: TelecrmConsultationQuotePayload,
  maxLines: number,
  nameMax: number,
): { baseAmountWon: number; extraWorks: Array<{ name: string; amountWon: number }> } | null {
  const total = payload.grandTotalWon;
  if (total == null) return null;
  const priced = payload.lines.filter((line) => line.amountWon != null && line.amountWon > 0);
  // 평수 없이 받은 AI 견적은 항목 줄로 들어와 있다 — 그 줄이 기본 청소 금액이다
  const aiLines = priced.filter((line) => line.label.trim().startsWith('AI 견적'));
  if (aiLines.length > 1 || (aiLines.length === 1 && payload.baseEstimateWon != null)) return null;
  // 복층 가산은 추가 시공이 아니라 기본 청소 금액의 일부다
  const loftWon = priced
    .filter((line) => line.label.trim() === '복층')
    .reduce((sum, line) => sum + (line.amountWon as number), 0);
  const baseRaw = payload.baseEstimateWon ?? (aiLines[0]?.amountWon as number | undefined) ?? null;
  if (baseRaw == null || !(baseRaw > 0)) return null;
  const base = baseRaw + loftWon;
  const extraWorks = priced
    .filter((line) => !aiLines.includes(line) && line.label.trim() !== '복층')
    .map((line) => ({
      name: [line.label, line.sublabel].map((t) => (t ?? '').trim()).filter(Boolean).join(' ').slice(0, nameMax),
      amountWon: line.amountWon as number,
    }))
    .filter((line) => line.name.length > 0);
  if (extraWorks.length === 0 || extraWorks.length > maxLines) return null;
  if (base + extraWorks.reduce((sum, line) => sum + line.amountWon, 0) !== total) return null;
  return { baseAmountWon: base, extraWorks };
}

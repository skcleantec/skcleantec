/**
 * 마케터 앱 숨고·미소 채팅방 「견적보내기」 — 글 채우기·견적 기록 내용 만들기 (DB 없이 시험 가능)
 * PC CRM 「견적보내기」와 같은 서식·같은 바꿔 넣기 규칙(shared/telecrmSoomgoQuotePlaceholders.ts)을 따른다.
 */
import type { SoomgoMessageStep } from '../../lib/soomgoMessagePresets.js';
import {
  buildTelecrmQuoteCopyText,
  type TelecrmConsultationQuotePayload,
} from '../../lib/telecrmConsultationQuote.js';

export type MobileQuoteFillCtx = {
  customerName?: string | null;
  nickname?: string | null;
  quoteTotalWon?: number | null;
  paybackWon?: number | null;
  pyeong?: string | null;
  marketerName?: string | null;
};

function won(n: number): string {
  return `${Math.floor(n).toLocaleString('ko-KR')}원`;
}

/** {고객명}·{닉네임}·{견적가}·{예상가}·{이벤트가}·{페이백금액}·{평수}·{마케터명} — 못 채운 칸은 글에 남지 않게 */
export function fillMobileQuoteText(template: string, ctx: MobileQuoteFillCtx): string {
  const nickname = ctx.nickname?.trim() || '';
  const customerName = ctx.customerName?.trim() || nickname || '고객';
  const nickLabel = nickname || customerName;
  const quote = ctx.quoteTotalWon != null && Number.isFinite(ctx.quoteTotalWon) ? Math.floor(ctx.quoteTotalWon) : null;
  const payback = Math.max(0, Math.floor(Number(ctx.paybackWon) || 0));
  const event = quote != null ? Math.max(0, quote - payback) : null;
  let t = String(template ?? '')
    .replace(/\{\s*([^{}\n]{1,30}?)\s*\}/g, (_m, k: string) => `{${k.trim()}}`)
    .replace(/\{고객명\}/g, customerName)
    .replace(/\{닉네임\}/g, nickLabel)
    .replace(/\{마케터명\}/g, ctx.marketerName?.trim() || '상담사');
  if (quote != null) {
    t = t.replace(/\{견적가\}/g, won(quote)).replace(/\{예상가\}/g, won(quote));
  }
  t = t.replace(/\{페이백금액\}/g, won(payback));
  if (event != null) {
    t = t
      .replace(/\{이벤트가\}/g, won(event))
      .replace(/\{페이백금액을 뺀 견적가\}/g, won(event))
      .replace(/\{페이백금액을뺀 견적가\}/g, won(event));
  }
  t = t.replace(/\{평수\}/g, ctx.pyeong?.trim() ?? '');
  // 앱 견적은 추가 시공 줄이 없다 — 그 코드가 든 줄은 빈 줄 없이 빼고, 기본 금액은 견적가와 같다
  t = t.replace(/^[^\n]*\{(?:추가시공내역|추가시공합계)\}[^\n]*(?:\n|$)/gm, '');
  if (quote != null) t = t.replace(/\{기본금액\}/g, won(quote));
  return t;
}

export function fillMobileQuoteSteps(steps: SoomgoMessageStep[], ctx: MobileQuoteFillCtx): SoomgoMessageStep[] {
  return steps.map((st) => (st.type === 'text' ? { type: 'text', text: fillMobileQuoteText(st.text, ctx) } : st));
}

/** 견적 기록(보낸 견적)에 남길 내용 — PC 와 같은 모양 */
export function buildMobileQuotePayload(pyeong: number, totalWon: number): TelecrmConsultationQuotePayload {
  const py = Number.isInteger(pyeong) ? String(pyeong) : String(Math.round(pyeong * 10) / 10);
  const base = {
    pyeong: py,
    baseEstimateWon: Math.floor(totalWon),
    lines: [],
    grandTotalWon: Math.floor(totalWon),
  };
  return { ...base, minimumApplied: false, copyText: buildTelecrmQuoteCopyText(base) };
}

/** 앱이 넘긴 평수 글(「32평」, 「32.5」, 「105㎡」) → 평 숫자. ㎡·m2 는 평으로 바꾼다 */
export function parseMobileQuotePyeong(raw: unknown): number | null {
  if (typeof raw === 'number') return Number.isFinite(raw) && raw > 0 && raw < 1000 ? raw : null;
  const s = String(raw ?? '').replace(/,/g, '').trim();
  if (!s) return null;
  const m = s.match(/(\d+(?:\.\d+)?)/);
  if (!m) return null;
  let n = Number(m[1]);
  if (/㎡|m2|제곱/i.test(s)) n = n / 3.3058;
  if (!Number.isFinite(n) || n <= 0 || n >= 1000) return null;
  return Math.round(n * 10) / 10;
}

/** 채팅 고객 열쇠 — 전화번호를 모르면 이것으로 보낸 견적을 남긴다 */
export function mobileQuoteChatKey(platform: string, chatId: string): string | null {
  const id = String(chatId ?? '').replace(/\D/g, '');
  if (id.length < 3) return null;
  if (platform === 'soomgo') return `sg:${id}`.slice(0, 32);
  if (platform === 'miso') return `miso:${id}`.slice(0, 32);
  return null;
}

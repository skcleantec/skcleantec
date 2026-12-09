/**
 * 텔레CRM AI 견적 — 복층이면 기본 금액은 그대로 두고 추가금만 더한다.
 * 체크가 있으면 글자보다 체크가 우선. 체크가 없으면 메모·고객요청에서 「복층」을 본다.
 */

export const DEFAULT_LOFT_SURCHARGE_WON = 30000;

export type TelecrmAiQuoteLoftSource = 'check' | 'memo' | 'none';

export type TelecrmAiQuoteLoftJudgement = {
  isLoft: boolean;
  source: TelecrmAiQuoteLoftSource;
  matchedText?: string;
};

const LOFT_NEGATIVE =
  /복층\s*아님|복층\s*아니|복층\s*없|복층\s*은\s*아니|복층\s*[xX×]|단층/;
const ANSWER_NO = /^(아니|아뇨|아님|없|no\b|x$|×|해당\s*없|단층)/i;
const ANSWER_YES = /^(네|예|맞|있|yes\b|o$|복층)/i;
const QUESTION = /[?？]|나요|인가요|입니까|여부|있으신가요|선택/;

/**
 * 숨고 요청 메모는 「질문 줄 + 답 줄」 — 질문에 「복층」이 있어도 답이 「아니요」면 복층 아님.
 * 화면 client/src/utils/crmLoftDetect.ts loftFromText 와 같은 규칙.
 */
export function loftFromText(text: string | null | undefined): { isLoft: boolean | null; matchedText?: string } {
  const lines = String(text ?? '')
    .split(/\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  let found: { isLoft: boolean | null; matchedText?: string } = { isLoft: null };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/단층/.test(line)) return { isLoft: false, matchedText: '단층' };
    if (!/복층/.test(line)) continue;
    const neg = line.match(LOFT_NEGATIVE);
    if (neg) return { isLoft: false, matchedText: neg[0].replace(/\s+/g, ' ').trim() };
    if (QUESTION.test(line)) {
      const sameLine = line.split(/[?？:：]/).slice(1).join(' ').trim();
      const answer = sameLine || lines[i + 1] || '';
      if (ANSWER_NO.test(answer)) return { isLoft: false, matchedText: `복층 질문 → ${answer.slice(0, 10)}` };
      if (ANSWER_YES.test(answer)) found = { isLoft: true, matchedText: '복층' };
      continue;
    }
    found = { isLoft: true, matchedText: '복층' };
  }
  return found;
}

export function judgeTelecrmAiQuoteLoft(input: {
  oneRoomLoft?: boolean | null;
  text?: string | null;
}): TelecrmAiQuoteLoftJudgement {
  if (input.oneRoomLoft === true) return { isLoft: true, source: 'check' };
  if (input.oneRoomLoft === false) return { isLoft: false, source: 'check' };
  const text = String(input.text ?? '');
  if (!text.trim()) return { isLoft: false, source: 'none' };
  const judged = loftFromText(text);
  if (judged.isLoft === false) return { isLoft: false, source: 'memo', matchedText: judged.matchedText };
  if (judged.isLoft === true) return { isLoft: true, source: 'memo', matchedText: judged.matchedText ?? '복층' };
  return { isLoft: false, source: 'none' };
}

export function loftSurchargeLabel(source: TelecrmAiQuoteLoftSource, amountWon: number): string {
  const money =
    amountWon > 0 && amountWon % 10000 === 0
      ? `+${amountWon / 10000}만 원`
      : `+${amountWon.toLocaleString('ko-KR')}원`;
  return source === 'check' ? `복층 체크 → ${money}` : `메모에 복층 → ${money}`;
}

export type TelecrmAiQuoteLoftInfo = {
  applied: boolean;
  amountWon: number;
  source: TelecrmAiQuoteLoftSource;
  matchedText?: string | null;
};

/** 설정 금액이 0이면 더하지 않는다. 기본 줄 금액은 바꾸지 않는다. */
export function loftSurchargeForQuote(
  judgement: TelecrmAiQuoteLoftJudgement,
  settingWon: number,
): { addWon: number; label: string | null; loft: TelecrmAiQuoteLoftInfo } {
  const amount = Number.isFinite(settingWon) ? Math.max(0, Math.round(settingWon)) : 0;
  const matchedText = judgement.matchedText ?? null;
  if (!judgement.isLoft || amount <= 0) {
    return {
      addWon: 0,
      label: null,
      loft: { applied: false, amountWon: 0, source: judgement.source, matchedText },
    };
  }
  return {
    addWon: amount,
    label: loftSurchargeLabel(judgement.source, amount),
    loft: { applied: true, amountWon: amount, source: judgement.source, matchedText },
  };
}

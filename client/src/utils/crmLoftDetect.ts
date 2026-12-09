/**
 * 서버 telecrmAiQuoteLoft.ts loftFromText 와 같은 규칙. 체크가 없을 때만 메모에서 복층을 찾는다.
 * 숨고 요청 메모는 「질문 줄 + 답 줄」이라 질문에 「복층」이 있어도 답이 「아니요」면 복층이 아니다.
 */
const LOFT_NEGATIVE = /복층\s*아님|복층\s*아니|복층\s*없|복층\s*은\s*아니|복층\s*[xX×]|단층/;
const ANSWER_NO = /^(아니|아뇨|아님|없|no\b|x$|×|해당\s*없|단층)/i;
const ANSWER_YES = /^(네|예|맞|있|yes\b|o$|복층)/i;
const QUESTION = /[?？]|나요|인가요|입니까|여부|있으신가요|선택/;

/** true 복층 · false 복층 아님 · null 글에서 알 수 없음 */
export function loftFromText(text: string | null | undefined): boolean | null {
  const lines = String(text ?? '')
    .split(/\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  let found: boolean | null = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/단층/.test(line)) return false;
    if (!/복층/.test(line)) continue;
    if (LOFT_NEGATIVE.test(line)) return false;
    if (QUESTION.test(line)) {
      // 같은 줄에 「?」·「:」 뒤 답이 있으면 그것, 없으면 다음 줄
      const sameLine = line.split(/[?？:：]/).slice(1).join(' ').trim();
      const answer = sameLine || lines[i + 1] || '';
      if (ANSWER_NO.test(answer)) return false;
      if (ANSWER_YES.test(answer)) found = true;
      continue;
    }
    found = true;
  }
  return found;
}

export function memoSaysLoft(text: string | null | undefined): boolean {
  return loftFromText(text) === true;
}

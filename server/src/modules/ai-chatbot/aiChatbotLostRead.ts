/**
 * 고객 말에서 「다른 업체로 정했다」를 읽는다 — 순수 함수(시험용 분리).
 * 맞으면 방을 「타업체 고용」으로 닫아 관제·CRM 상담봇 목록에서 내린다(관제 「타업체 고용」 필터에서만 보임).
 * 「고용했어요」만으로는 우리를 고용한 것일 수 있어(숨고 고용 단추) 안 본다 — 「다른·타·딴·이미」 같은 말이 같이 있어야 한다.
 */
const OTHER = /(다른|딴|타)\s*(업체|곳|데|고수|회사|분|쪽|사장님|팀)|타업체|타사|딴데|딴곳/;
const DECIDED = /(고용|계약|예약|결정|진행|선정|섭외|맡기|하기로|했|정했|골랐|잡았|끝났|마쳤|구했)/;
const ALREADY = /이미\s*(다른|딴|타)?\s*(업체|곳|데|고수|회사)?\s*(고용|계약|예약|결정|진행|정했|잡았|구했|했)/;
const PICKED = /(업체|고수|회사)\s*(를|은|는|도)?\s*(정했|결정했|골랐|선정했|구했)/;
const ELSEWHERE = /(다른|딴)\s*(데|곳|업체|고수|회사)\s*(서|에서|랑|이랑|과|와|로|으로|에)\s*.{0,12}(하기로|진행|계약|예약|고용|했|정했)/;
const NOT_US = /(여기|이곳|귀사|그쪽|sk|에스케이|타나)\s*(로|으로|에|에서)?\s*(하기로|진행|예약|고용|계약)/i;
const NEGATE = /(아직|안\s*했|못\s*했|안\s*정|못\s*정|고민|생각\s*중|비교\s*중|알아보는\s*중|안\s*잡)/;

export function readLostToOther(text: string | null | undefined): boolean {
  const t = (text ?? '').replace(/\s+/g, ' ').trim();
  if (!t || t.length > 400) return false;
  if (NEGATE.test(t)) return false;
  if (NOT_US.test(t)) return false;
  if (ALREADY.test(t)) return true;
  if (ELSEWHERE.test(t)) return true;
  if (OTHER.test(t) && DECIDED.test(t)) return true;
  if (PICKED.test(t)) return true;
  return false;
}

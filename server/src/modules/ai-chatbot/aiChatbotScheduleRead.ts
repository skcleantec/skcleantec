/**
 * 상담봇 — 청소 희망 날짜·시간대(오전·오후·사이) 읽기(순수 함수, 시험용으로 따로 둠).
 * 날짜 계산(「다음 주 토요일」→실제 날짜)은 서버가 하고, 봇에게는 결과만 준다.
 */
import { soomgoDateFromAnswer, soomgoFactsFromPairs, soomgoMemoToPairs } from '../../lib/soomgoRequestCheck.js';

export type WantedSlot = '오전' | '오후' | '사이' | 'any';
export type WantedDate = {
  /** date 날짜 확정 · period 시기만(「일주일 안에」「가장 빠른」「협의」) · none 없음 */
  kind: 'date' | 'period' | 'none';
  ymd: string | null;
  /** 고객이 쓴 글 그대로(시기·날짜) */
  text: string | null;
  slot: WantedSlot | null;
  from: 'request' | 'chat' | null;
};

const DOW = ['일', '월', '화', '수', '목', '금', '토'];
const DAY_MS = 86_400_000;

function ymdOf(d: Date): string {
  return d.toISOString().slice(0, 10);
}
function dateOf(ymd: string): Date {
  return new Date(`${ymd}T00:00:00Z`);
}
export function addDays(ymd: string, n: number): string {
  return ymdOf(new Date(dateOf(ymd).getTime() + n * DAY_MS));
}
export function dowKo(ymd: string): string {
  return DOW[dateOf(ymd).getUTCDay()] ?? '';
}
function pad(n: number): string {
  return String(n).padStart(2, '0');
}
function validYmd(y: number, m: number, d: number): string | null {
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const ymd = `${y}-${pad(m)}-${pad(d)}`;
  return ymdOf(dateOf(ymd)) === ymd ? ymd : null;
}

/** 「2월 2일」처럼 해가 없는 날짜 — 오늘 이후로 오는 가장 가까운 해 */
function nearestYmd(month: number, day: number, todayYmd: string): string | null {
  const y = Number(todayYmd.slice(0, 4));
  for (const year of [y, y + 1]) {
    const ymd = validYmd(year, month, day);
    if (ymd && ymd >= todayYmd) return ymd;
  }
  return validYmd(y, month, day);
}

/** 고객 말에서 날짜 하나 — 절대 날짜 > 상대 날짜(내일·다음 주 토요일·토요일) */
export function dateFromText(text: string, todayYmd: string): { ymd: string; text: string } | null {
  const t = text.replace(/\s+/g, ' ').trim();
  const full = t.match(/(20\d{2})\s*[.\-/년]\s*(\d{1,2})\s*[.\-/월]\s*(\d{1,2})\s*일?/);
  if (full) {
    const ymd = validYmd(Number(full[1]), Number(full[2]), Number(full[3]));
    if (ymd) return { ymd, text: full[0].trim() };
  }
  const kor = t.match(/(\d{1,2})\s*월\s*(\d{1,2})\s*일/);
  if (kor) {
    const ymd = nearestYmd(Number(kor[1]), Number(kor[2]), todayYmd);
    if (ymd) return { ymd, text: kor[0] };
  }
  const slash = t.match(/(?<![\d.])(\d{1,2})\s*\/\s*(\d{1,2})(?![\d/])/);
  if (slash && Number(slash[1]) <= 12) {
    const ymd = nearestYmd(Number(slash[1]), Number(slash[2]), todayYmd);
    if (ymd) return { ymd, text: slash[0] };
  }
  // 「N일」만 — 이번 달(지났으면 다음 달). 「3일 뒤」「며칠」 같은 말은 뺀다
  const dayOnly = t.match(/(?<![\d월/.])(\d{1,2})\s*일(?!\s*(?:뒤|후|안|이내|정도|쯤|간|동안))/);
  if (dayOnly && !/\d\s*시간/.test(t)) {
    const d = Number(dayOnly[1]);
    const y = Number(todayYmd.slice(0, 4));
    const m = Number(todayYmd.slice(5, 7));
    const thisMonth = validYmd(y, m, d);
    const ymd = thisMonth && thisMonth >= todayYmd ? thisMonth : validYmd(m === 12 ? y + 1 : y, m === 12 ? 1 : m + 1, d);
    if (ymd) return { ymd, text: dayOnly[0] };
  }
  if (/글피/.test(t)) return { ymd: addDays(todayYmd, 3), text: '글피' };
  if (/모레/.test(t)) return { ymd: addDays(todayYmd, 2), text: '모레' };
  if (/내일/.test(t)) return { ymd: addDays(todayYmd, 1), text: '내일' };
  if (/오늘/.test(t) && /청소|가능|되나|될까|시간|오전|오후/.test(t)) return { ymd: todayYmd, text: '오늘' };
  const week = t.match(/(이번|다음|다다음)\s*주\s*(월|화|수|목|금|토|일)(?:요일)?/);
  const bare = t.match(/(?:^|[^이다])(월|화|수|목|금|토|일)요일/);
  const dowWord = week?.[2] ?? bare?.[1];
  if (dowWord) {
    const want = DOW.indexOf(dowWord);
    const todayDow = dateOf(todayYmd).getUTCDay();
    // 이번 주 = 오늘이 속한 주(월~일), 다음 주 = 그다음 주
    const mondayOffset = (todayDow + 6) % 7;
    const weekStart = addDays(todayYmd, -mondayOffset);
    const weeks = week ? (week[1] === '이번' ? 0 : week[1] === '다음' ? 1 : 2) : 0;
    let ymd = addDays(weekStart, weeks * 7 + ((want + 6) % 7));
    if (!week && ymd <= todayYmd) ymd = addDays(ymd, 7);
    if (ymd >= todayYmd) return { ymd, text: (week?.[0] ?? bare?.[0] ?? '').trim() };
  }
  return null;
}

/** 시간대 — 오전·오후·사이·아무 때나 */
export function slotFromText(text: string): WantedSlot | null {
  const t = text.replace(/\s+/g, '');
  if (/아무때|상관없|편하신대로|다괜찮|언제든|아무시간/.test(t)) return 'any';
  if (/사이청소|사이시간|사이타임|오전오후사이|점심|12시|정오|사이로|사이에|사이가|사이도|사이는/.test(t)) return '사이';
  const hour = t.match(/(\d{1,2})시/);
  const h = hour ? Number(hour[1]) : null;
  // 「오후 1시」「1시」는 점심 직후 = 사이. 「오전」만 있고 시각이 없으면 오전
  if (h != null && (h === 12 || h === 13 || (h === 1 && !/새벽/.test(t)))) return '사이';
  if (/오전|아침|새벽|오전중/.test(t) && !/오후/.test(t)) return '오전';
  if (/오후|저녁/.test(t) && !/오전/.test(t)) return '오후';
  if (h != null) {
    // 고객이 시각만 말하면 청소 시간대로 읽는다: 7~11시 오전, 2~6시는 오후(14~18시), 14~20시 오후
    if (h >= 7 && h <= 11) return '오전';
    if (h >= 2 && h <= 6) return '오후';
    if (h >= 14 && h <= 20) return '오후';
  }
  return null;
}

/** 대화에서 「시기만」으로 볼 말 — 날짜 없이 시점을 말한 것만(「청소 후」「2주 후」 같은 일반 말은 아님) */
const PERIOD_CHAT = /(가능한|최대한|되도록)\s*빨리|가장\s*빠른|빠른\s*(일정|날짜|시일)|(일주일|이번\s*주|다음\s*주|보름|[1-2]주)\s*(안|이내|내)에?|(날짜|일정|이사\s*날|입주\s*날|이사일|입주일)[^.!?]{0,14}(미정|아직|정해지|확정|나오면|잡히면|협의|조율)|(\d{1,2}월)\s*(초|중순|말)|(이사|입주)\s*(끝나고|하고\s*나서|다음\s*날|전날|전에|후에)/;

/** 요청서 「희망 날짜」 답 — 머리 줄 또는 질문·답 묶음 */
function requestDateAnswer(requestInfo: string): string {
  const text = String(requestInfo ?? '');
  const head = text.match(/^\s*희망\s*(?:날짜|일)\s*[:：]\s*(.+)$/m);
  if (head?.[1]?.trim()) return head[1].trim();
  const f = soomgoFactsFromPairs(soomgoMemoToPairs(text));
  return (f.dateAnswer || '').trim();
}

/**
 * 요청서와 고객 말에서 희망 날짜·시간대를 읽는다. 대화가 요청서보다 먼저(더 최근·더 분명).
 * customerTexts 는 고객이 한 말만, 오래된 것부터.
 */
export function readWantedDate(requestInfo: string | null | undefined, customerTexts: string[], todayYmd: string): WantedDate {
  const out: WantedDate = { kind: 'none', ymd: null, text: null, slot: null, from: null };
  const answer = requestDateAnswer(requestInfo ?? '');
  if (answer) {
    const ymd = soomgoDateFromAnswer(answer) || dateFromText(answer, todayYmd)?.ymd || null;
    if (ymd) {
      out.kind = 'date';
      out.ymd = ymd;
      out.text = answer.replace(/^원하는\s*날짜가\s*있어요\.?\s*[:：]?\s*/, '').trim();
      out.from = 'request';
    } else if (!/^\s*$/.test(answer)) {
      out.kind = 'period';
      out.text = answer;
      out.from = 'request';
    }
    out.slot = slotFromText(answer);
  }
  let dateFromChat = false;
  for (const raw of [...customerTexts].reverse()) {
    const t = String(raw ?? '').trim();
    if (!t) continue;
    if (!dateFromChat) {
      const d = dateFromText(t, todayYmd);
      if (d) {
        dateFromChat = true;
        out.kind = 'date';
        out.ymd = d.ymd;
        out.text = d.text;
        out.from = 'chat';
        const s = slotFromText(t);
        if (s) out.slot = s;
        continue;
      }
      if (out.kind !== 'date' && PERIOD_CHAT.test(t) && t.length <= 80) {
        dateFromChat = true;
        out.kind = 'period';
        out.text = t;
        out.from = 'chat';
      }
    }
    // 시간대는 날짜와 따로 말해도 된다(「오전이요」) — 숫자만 있는 금액·평수 말은 뺀다
    if (out.slot == null || out.from === 'request') {
      const s = slotFromText(t);
      if (s && !/원|평|㎡/.test(t)) out.slot = s;
    }
  }
  return out;
}


/**
 * 숨고 창에서 읽은 대화에 「보낸 시각」을 붙인다.
 * 숨고는 날짜 구분줄(from:'d', 「2026년 12월 28일 일요일」 등)과 메시지마다 「오전 10:12」를 준다.
 * 날짜 줄을 만나면 기억해 두고, 뒤따르는 메시지의 시각과 합쳐 ts(시각 숫자, 밀리초)로 만든다.
 * 날짜 줄을 아직 못 만난 메시지는 시각을 붙이지 않는다(틀린 날짜보다 빈 게 낫다).
 */
export type RawTurn = { from: string; text: string; time?: string; images?: string[]; ts?: number };

const KST_OFFSET_MIN = 9 * 60;

/** 한국 시간의 연·월·일·시·분 → 시각 숫자 */
function kstMs(y: number, mo: number, d: number, h: number, mi: number): number {
  return Date.UTC(y, mo - 1, d, h, mi) - KST_OFFSET_MIN * 60_000;
}

function kstToday(now: Date): { y: number; mo: number; d: number } {
  const t = new Date(now.getTime() + KST_OFFSET_MIN * 60_000);
  return { y: t.getUTCFullYear(), mo: t.getUTCMonth() + 1, d: t.getUTCDate() };
}

/** 날짜 줄 글 → 연·월·일. 「2026년 12월 28일」「2026.12.28」「12월 28일」「오늘」「어제」 */
export function parseDateLine(text: string, now = new Date()): { y: number; mo: number; d: number } | null {
  const t = String(text ?? '').trim();
  if (!t) return null;
  const today = kstToday(now);
  if (/^오늘/.test(t)) return today;
  if (/^어제/.test(t)) {
    const ms = kstMs(today.y, today.mo, today.d, 12, 0) - 86_400_000;
    return kstToday(new Date(ms));
  }
  let m = t.match(/(\d{4})\s*[년.\-/]\s*(\d{1,2})\s*[월.\-/]\s*(\d{1,2})/);
  if (m) return { y: Number(m[1]), mo: Number(m[2]), d: Number(m[3]) };
  m = t.match(/(\d{1,2})\s*월\s*(\d{1,2})\s*일/);
  if (m) {
    const mo = Number(m[1]);
    const d = Number(m[2]);
    // 연도가 없으면 올해 — 다만 오늘보다 뒤 날짜가 나오면 작년 것
    const y = mo > today.mo || (mo === today.mo && d > today.d) ? today.y - 1 : today.y;
    return { y, mo, d };
  }
  return null;
}

/** 「오전 10:12」「오후 3:05」 → 시·분(24시간) */
export function parseClock(text: string | undefined): { h: number; mi: number } | null {
  const m = String(text ?? '').match(/(오전|오후)\s*(\d{1,2}):(\d{2})/);
  if (!m) return null;
  let h = Number(m[2]) % 12;
  if (m[1] === '오후') h += 12;
  return { h, mi: Number(m[3]) };
}

/** 날짜 줄을 빼고, 메시지마다 ts 를 붙인 목록을 돌려준다 */
export function attachTurnTimes<T extends RawTurn>(rows: T[], now = new Date()): T[] {
  let day: { y: number; mo: number; d: number } | null = null;
  const out: T[] = [];
  for (const r of rows) {
    if (r.from === 'd') {
      day = parseDateLine(r.text, now) ?? day;
      continue;
    }
    if (r.ts != null) {
      out.push(r);
      continue;
    }
    const clock = parseClock(r.time);
    if (day && clock) out.push({ ...r, ts: kstMs(day.y, day.mo, day.d, clock.h, clock.mi) });
    else out.push(r);
  }
  return out;
}

const DOW = ['일', '월', '화', '수', '목', '금', '토'];
function kstParts(ms: number): { y: number; mo: number; d: number; h: number; mi: number; dow: number } {
  const t = new Date(ms + KST_OFFSET_MIN * 60_000);
  return { y: t.getUTCFullYear(), mo: t.getUTCMonth() + 1, d: t.getUTCDate(), h: t.getUTCHours(), mi: t.getUTCMinutes(), dow: t.getUTCDay() };
}
/** 말풍선 아래 시각 — 「오전 10:12」 */
export function turnTimeLabel(ms: number): string {
  const p = kstParts(ms);
  const h12 = p.h % 12 === 0 ? 12 : p.h % 12;
  return `${p.h < 12 ? '오전' : '오후'} ${h12}:${String(p.mi).padStart(2, '0')}`;
}
/** 날짜 구분줄 — 「12월 28일 (일)」, 해가 다르면 「2025년 12월 28일 (일)」 */
export function turnDayLabel(ms: number, now = new Date()): string {
  const p = kstParts(ms);
  const y = kstToday(now).y;
  return `${p.y !== y ? `${p.y}년 ` : ''}${p.mo}월 ${p.d}일 (${DOW[p.dow]})`;
}
/** 두 시각이 같은 날(한국 시간)인지. 앞 것이 없으면 다른 날로 본다 */
export function sameTurnDay(a: number, b: number | undefined): boolean {
  if (b == null) return false;
  const x = kstParts(a);
  const y = kstParts(b);
  return x.y === y.y && x.mo === y.mo && x.d === y.d;
}

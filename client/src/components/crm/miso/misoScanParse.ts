/** 미소 스캔 — 날짜·지역 글자 다듬기 */

/** 「12월 2일(수) 오전 5시 59분」 → 시각(올해 기준, 미래면 작년) */
export function parseMisoKoreanDate(text: string | null | undefined, now = new Date()): number | null {
  if (!text) return null;
  const m = text.match(/(?:(\d{4})\s*년\s*)?(\d{1,2})\s*월\s*(\d{1,2})\s*일/);
  if (!m) return null;
  const month = parseInt(m[2], 10) - 1;
  const day = parseInt(m[3], 10);
  let hour = 0;
  let minute = 0;
  const t = text.match(/(오전|오후)?\s*(\d{1,2})\s*시(?:\s*(\d{1,2})\s*분)?/);
  if (t) {
    hour = parseInt(t[2], 10) % 12;
    if (t[1] === '오후') hour += 12;
    if (!t[1] && parseInt(t[2], 10) === 12) hour = 12;
    minute = t[3] ? parseInt(t[3], 10) : 0;
  }
  let year = m[1] ? parseInt(m[1], 10) : now.getFullYear();
  let d = new Date(year, month, day, hour, minute);
  if (!m[1] && d.getTime() - now.getTime() > 3 * 86400000) {
    year -= 1;
    d = new Date(year, month, day, hour, minute);
  }
  return d.getTime();
}

/** 「인천 검단구 용해로 31」 → 「인천 검단구」 */
export function regionFromAddress(addr: string | null | undefined): string | null {
  const a = (addr ?? '').replace(/\s+/g, ' ').trim();
  if (!a) return null;
  const parts = a.split(' ');
  const out = [parts[0]];
  if (parts[1] && /(시|군|구)$/.test(parts[1])) {
    out.push(parts[1]);
    if (parts[2] && /구$/.test(parts[2]) && /시$/.test(parts[1])) out.push(parts[2]);
  }
  return out.join(' ');
}


/**
 * 한국 시각 글자 「YYYY-MM-DD HH:mm:ss」 — `d.toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' })` 와 같은 값.
 * toLocaleString 은 부를 때마다 시간대 도구를 새로 만들어(건당 약 0.05ms) 접수 수천 건을 돌면 서버가 그동안 멈춘다.
 * 한국은 1988년 뒤로 늘 UTC+9 라 더하기만 하면 된다. 그 앞 날짜(서머타임·옛 표준시)와 잘못된 날짜는 원래 방법을 쓴다.
 */
const FIXED_OFFSET_FROM = Date.UTC(1989, 0, 1);
const FIXED_OFFSET_TO = Date.UTC(9999, 0, 1);
const KST_MS = 9 * 60 * 60 * 1000;

export function kstText(d: Date): string {
  const t = d.getTime();
  if (t >= FIXED_OFFSET_FROM && t < FIXED_OFFSET_TO) return new Date(t + KST_MS).toISOString().slice(0, 19).replace('T', ' ');
  return d.toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' });
}

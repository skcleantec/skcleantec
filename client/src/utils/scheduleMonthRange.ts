const two = (n: number) => String(n).padStart(2, '0');

export function scheduleMonthRange(year: number, month: number): { start: string; end: string } {
  const last = new Date(year, month, 0).getDate();
  return { start: `${year}-${two(month)}-01`, end: `${year}-${two(month)}-${two(last)}` };
}

/** 새로고침이면 화면이 마지막에 보던 달을 되살린다 — 같은 달을 읽는다 */
export function rememberedScheduleMonth(
  read: (key: string) => string | null,
  now: Date,
): { year: number; month: number } {
  const pick = (name: string, fallback: number, min: number, max: number) => {
    const n = Number(read(`cbiseo.remember.adminSchedule.${name}`));
    return Number.isInteger(n) && n >= min && n <= max ? n : fallback;
  };
  return { year: pick('year', now.getFullYear(), 2000, 2100), month: pick('month', now.getMonth() + 1, 1, 12) };
}

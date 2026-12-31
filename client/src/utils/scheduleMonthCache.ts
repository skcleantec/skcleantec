import { getSchedule, type ScheduleItem } from '../api/schedule';

/**
 * 스케줄 한 달 자료 — 이 창의 메모리에만 잠깐 들고 있는다(기기에 저장하지 않음).
 * 화면은 들고 있던 것을 먼저 보여 주고, 항상 서버에서 다시 읽어 최신으로 바꾼다.
 * 로그인(토큰)이 다르면 서로 보이지 않는다.
 */
type CacheEntry = { items: ScheduleItem[]; at: number };
type MonthResult = { items: ScheduleItem[] };
type Pending = { key: string; reuse: boolean; startedAt: number; settledAt: number | null; promise: Promise<MonthResult> };

const CACHE_TTL_MS = 30 * 60 * 1000;
const CACHE_MAX_MONTHS = 6;
/** 미리 읽기가 끝난 지 이 시간 안이면 방금 읽은 것으로 보고 그대로 쓴다 */
const PRELOAD_FRESH_MS = 3_000;
/** 이보다 오래 답이 없는 미리 읽기는 기다리지 않고 새로 읽는다 */
const PRELOAD_WAIT_MAX_MS = 15_000;

const cache = new Map<string, CacheEntry>();
let pending: Pending | null = null;

function keyOf(token: string, start: string, end: string): string {
  return `${token}|${start}:${end}`;
}

export function readScheduleMonthCache(token: string, start: string, end: string): ScheduleItem[] | null {
  const key = keyOf(token, start, end);
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.at > CACHE_TTL_MS) {
    cache.delete(key);
    return null;
  }
  return entry.items;
}

export function writeScheduleMonthCache(token: string, start: string, end: string, items: ScheduleItem[]): void {
  const key = keyOf(token, start, end);
  for (const k of cache.keys()) if (!k.startsWith(`${token}|`)) cache.delete(k);
  cache.delete(key);
  cache.set(key, { items, at: Date.now() });
  while (cache.size > CACHE_MAX_MONTHS) cache.delete(cache.keys().next().value as string);
}

/**
 * 화면이 열리기 전에 미리 읽기 시작한다. 이미 읽는 중이면 아무것도 하지 않는다.
 * @param reuse 화면이 이 결과를 「방금 읽은 최신」으로 써도 되는지. 바로 열릴 때(주소로 열기·메뉴 누름)만 true.
 *   한가할 때 읽어 둔 것은 그사이 저장한 접수가 빠져 있을 수 있어, 먼저 보여 주는 데만 쓴다.
 */
export function preloadScheduleMonth(token: string, start: string, end: string, reuse: boolean): void {
  const key = keyOf(token, start, end);
  if (pending?.key === key && canUse(pending) && (pending.reuse || !reuse)) return;
  const promise = getSchedule(token, start, end);
  const mine: Pending = { key, reuse, startedAt: Date.now(), settledAt: null, promise };
  pending = mine;
  promise.then(
    (r) => {
      mine.settledAt = Date.now();
      writeScheduleMonthCache(token, start, end, r.items);
    },
    () => {
      if (pending === mine) pending = null;
    },
  );
}

function canUse(p: Pending): boolean {
  const now = Date.now();
  return p.settledAt == null ? now - p.startedAt < PRELOAD_WAIT_MAX_MS : now - p.settledAt < PRELOAD_FRESH_MS;
}

/** 화면을 처음 열 때 — 미리 읽던 것이 있으면 이어받고(한 번만), 없으면 새로 읽는다 */
export function openScheduleMonth(token: string, start: string, end: string): Promise<MonthResult> {
  const p = pending;
  if (p && p.reuse && p.key === keyOf(token, start, end) && canUse(p)) {
    pending = null;
    return p.promise.catch(() => getSchedule(token, start, end));
  }
  return getSchedule(token, start, end);
}

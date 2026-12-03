import {
  AUTOBOT_MISO_MARKS_URL,
  freshMarksCache,
  marksCount,
  type MisoMarkItem,
  type MisoMarksCache,
} from './telecrmMisoMarks.logic.js';

type FetchLike = typeof fetch;

let cache: MisoMarksCache | null = null;
let flight: Promise<Record<string, unknown>> | null = null;
let nowMs = () => Date.now();

export function resetMisoMarksCacheForTests() {
  cache = null;
  flight = null;
  nowMs = () => Date.now();
}

export function setMisoMarksClockForTests(fn: (() => number) | null) {
  nowMs = fn ?? (() => Date.now());
}

export function readAutobotMisoExtKey(): string {
  return process.env.AUTOBOT_MISO_EXT_KEY?.trim() ?? '';
}

function remember(marks: Record<string, unknown>) {
  cache = { at: nowMs(), marks };
}

/** 오토봇이 실패하면 마지막 캐시, 그것도 없으면 빈 딱지. 본문·키는 로그에 남기지 않는다. */
export async function loadMisoMarks(fetchImpl: FetchLike = fetch): Promise<{ ok: true; marks: Record<string, unknown> }> {
  const key = readAutobotMisoExtKey();
  if (!key) return { ok: true, marks: {} };
  const hit = freshMarksCache(cache, nowMs());
  if (hit) return { ok: true, marks: hit };
  if (flight) return { ok: true, marks: await flight };

  flight = (async () => {
    try {
      const res = await fetchImpl(AUTOBOT_MISO_MARKS_URL, {
        method: 'GET',
        headers: { 'X-Miso-Ext-Key': key },
      });
      if (!res.ok) {
        console.info('[telecrm/miso-marks] autobot get failed', res.status, 'cached', marksCount(cache?.marks));
        return cache?.marks ?? {};
      }
      const data = (await res.json().catch(() => null)) as { ok?: unknown; marks?: unknown } | null;
      if (!data || data.ok !== true || !data.marks || typeof data.marks !== 'object' || Array.isArray(data.marks)) {
        console.info('[telecrm/miso-marks] autobot get bad body', 'cached', marksCount(cache?.marks));
        return cache?.marks ?? {};
      }
      const marks = data.marks as Record<string, unknown>;
      remember(marks);
      return marks;
    } catch {
      console.info('[telecrm/miso-marks] autobot get failed', 'network', 'cached', marksCount(cache?.marks));
      return cache?.marks ?? {};
    } finally {
      flight = null;
    }
  })();
  return { ok: true, marks: await flight };
}

export async function forwardMisoMarks(
  items: MisoMarkItem[],
  fetchImpl: FetchLike = fetch,
): Promise<{ ok: true } | { ok: false; status: number }> {
  const key = readAutobotMisoExtKey();
  if (!key) return { ok: true };
  const res = await fetchImpl(AUTOBOT_MISO_MARKS_URL, {
    method: 'POST',
    headers: { 'X-Miso-Ext-Key': key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ items }),
  });
  if (!res.ok) {
    console.info('[telecrm/miso-marks] autobot post failed', res.status, 'items', items.length);
    return { ok: false, status: res.status };
  }
  cache = null;
  return { ok: true };
}

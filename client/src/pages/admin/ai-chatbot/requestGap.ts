/** 요청서를 못 읽은 방 다시 읽기 — 방마다 최대 5번, 3시간 간격 */
export const REQ_RETRY_MAX = 5;
export const REQ_RETRY_GAP_MS = 3 * 60 * 60_000;
export type RequestRetry = { n: number; at: number };

/** 한가할 때 요청서를 다시 읽어 볼 방 — 아직 5번 미만 시도했고, 마지막 시도에서 3시간은 지난 것 */
export function pickRequestGapRoom(ids: string[], retries: Record<string, { n: number; at: number }>, now = Date.now()): string | null {
  for (const id of ids) {
    const r = retries[id];
    if (!r) return id;
    if (r.n >= REQ_RETRY_MAX) continue;
    if (now - r.at < REQ_RETRY_GAP_MS) continue;
    return id;
  }
  return null;
}

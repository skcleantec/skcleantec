/** 소켓이 끊겨도 이 시간 안이면 연결로 본다 (잠금·재시작 깜빡임). */
export const TELECRM_APP_PRESENCE_GRACE_MS = 3 * 60 * 1000;

/** 같은 사람의 붙음·끊김 DB 쓰기는 이 간격보다 짧으면 건너뛴다. */
export const TELECRM_APP_LAST_SEEN_WRITE_MIN_MS = 60 * 1000;

/** 소켓이 열려 있는 동안 마지막 연결 시각을 갱신하는 간격. */
export const TELECRM_APP_LAST_SEEN_HEARTBEAT_MS = 5 * 60 * 1000;

/**
 * 지금 앱이 이어져 있는지.
 * 소켓이 열려 있거나, 마지막 연결이 grace(기본 3분) 안이면 true.
 */
export function isTelecrmAppPresenceConnected(
  socketOpen: boolean,
  lastSeenAt: Date | null,
  now: Date,
  graceMs = TELECRM_APP_PRESENCE_GRACE_MS,
): boolean {
  if (socketOpen) return true;
  if (!lastSeenAt || Number.isNaN(lastSeenAt.getTime())) return false;
  return lastSeenAt.getTime() >= now.getTime() - graceMs;
}

/** 같은 사람 DB 쓰기를 minInterval(기본 1분)에 한 번으로 제한. */
export function shouldWriteTelecrmAppLastSeen(
  lastWriteAtMs: number | null,
  nowMs: number,
  minIntervalMs = TELECRM_APP_LAST_SEEN_WRITE_MIN_MS,
): boolean {
  if (lastWriteAtMs == null || !Number.isFinite(lastWriteAtMs)) return true;
  return nowMs - lastWriteAtMs >= minIntervalMs;
}

/** DB에 남은 시각과 이 프로세스에서 본 시각 중 더 최근 것. */
export function laterTelecrmAppSeen(a: Date | null, b: Date | null): Date | null {
  const aOk = a != null && !Number.isNaN(a.getTime());
  const bOk = b != null && !Number.isNaN(b.getTime());
  if (aOk && bOk) return a!.getTime() >= b!.getTime() ? a : b;
  if (aOk) return a;
  if (bOk) return b;
  return null;
}

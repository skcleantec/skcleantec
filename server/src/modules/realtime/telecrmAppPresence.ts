import { prisma } from '../../lib/prisma.js';
import {
  TELECRM_APP_LAST_SEEN_HEARTBEAT_MS,
  shouldWriteTelecrmAppLastSeen,
} from './telecrmAppPresence.logic.js';

const lastSeenMemoryMs = new Map<string, number>();
const lastDbWriteMs = new Map<string, number>();

type HeartbeatSlot = {
  timer?: ReturnType<typeof setInterval>;
  stillConnected: () => boolean;
};

const heartbeats = new Map<string, HeartbeatSlot>();

function presenceKey(tenantId: string, userId: string): string {
  return `${tenantId}:${userId}`;
}

/** 이 프로세스에서 마지막으로 앱 소켓을 본 시각. DB보다 최근일 수 있다. */
export function telecrmAppMemoryLastSeenAt(userId: string, tenantId: string): Date | null {
  const ms = lastSeenMemoryMs.get(presenceKey(tenantId, userId));
  return ms == null ? null : new Date(ms);
}

/**
 * 붙음·끊김·심박에서 호출. 기억은 항상 갱신하고, DB는 같은 사람 1분에 한 번만 쓴다.
 */
export function touchTelecrmAppLastSeen(userId: string, tenantId: string): void {
  if (!userId || !tenantId) return;
  const key = presenceKey(tenantId, userId);
  const now = Date.now();
  lastSeenMemoryMs.set(key, now);
  const prev = lastDbWriteMs.get(key) ?? null;
  if (!shouldWriteTelecrmAppLastSeen(prev, now)) return;
  lastDbWriteMs.set(key, now);
  void prisma.user
    .updateMany({
      where: { id: userId, tenantId },
      data: { telecrmAppLastSeenAt: new Date(now) },
    })
    .catch((err: unknown) => {
      const code =
        err && typeof err === 'object' && 'code' in err ? String((err as { code: unknown }).code) : 'unknown';
      console.error('[telecrm-app] lastSeen update failed', code);
    });
}

/** 소켓이 열려 있는 동안 5분마다 마지막 연결 시각을 갱신. */
export function ensureTelecrmAppPresenceHeartbeat(
  userId: string,
  tenantId: string,
  stillConnected: () => boolean,
): void {
  const key = presenceKey(tenantId, userId);
  const existing = heartbeats.get(key);
  if (existing) {
    existing.stillConnected = stillConnected;
    return;
  }
  const slot: HeartbeatSlot = { stillConnected };
  heartbeats.set(key, slot);
  const timer = setInterval(() => {
    const current = heartbeats.get(key);
    if (!current || !current.stillConnected()) {
      stopTelecrmAppPresenceHeartbeat(userId, tenantId);
      return;
    }
    touchTelecrmAppLastSeen(userId, tenantId);
  }, TELECRM_APP_LAST_SEEN_HEARTBEAT_MS);
  if (typeof timer.unref === 'function') timer.unref();
  slot.timer = timer;
}

export function stopTelecrmAppPresenceHeartbeat(userId: string, tenantId: string): void {
  const key = presenceKey(tenantId, userId);
  const slot = heartbeats.get(key);
  if (!slot) return;
  if (slot.timer) clearInterval(slot.timer);
  heartbeats.delete(key);
}

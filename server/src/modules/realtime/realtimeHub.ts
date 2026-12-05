import { WebSocket } from 'ws';
import {
  ensureTelecrmAppPresenceHeartbeat,
  stopTelecrmAppPresenceHeartbeat,
  touchTelecrmAppLastSeen,
} from './telecrmAppPresence.js';

export type RealtimeClientPlatform = 'web' | 'telecrm-app';

type RegisteredSocket = {
  ws: WebSocket;
  platform: RealtimeClientPlatform;
};

/** `${tenantId}:${userId}` 또는 크루 `crew:${groupId}` → open WebSocket tabs */
const socketsByUser = new Map<string, Set<RegisteredSocket>>();
/** tenantId → ADMIN·MARKETER tabs (테넌트별 staff broadcast) */
const staffBroadcastByTenant = new Map<string, Set<WebSocket>>();
/** 플랫폼 운영자 탭. 테넌트 소켓과 키를 섞지 않는다. */
const platformSockets = new Map<string, Set<WebSocket>>();

/** 입금 알림 등 직원 방송 대상. 팀장·크루·고객은 여기 없다. */
export function isStaffBroadcastRole(role: string): boolean {
  return role === 'ADMIN' || role === 'MARKETER';
}

/** 팀장·스태프 userId는 tenantId와 합성. 크루는 `crew:` 접두 유지 */
export function userSocketKey(userId: string, tenantId?: string): string {
  if (userId.startsWith('crew:')) return userId;
  if (tenantId) return `${tenantId}:${userId}`;
  return userId;
}

/** 이 직원의 telecrm-app 소켓이 하나라도 열려 있는지. 업체 전체 수와는 별개다. */
export function isTelecrmAppConnected(userId: string, tenantId: string): boolean {
  if (!userId || !tenantId) return false;
  const set = socketsByUser.get(userSocketKey(userId, tenantId));
  if (!set) return false;
  for (const entry of set) {
    if (entry.platform === 'telecrm-app' && entry.ws.readyState === WebSocket.OPEN) return true;
  }
  return false;
}

function emitTelecrmAppPresence(userId: string, tenantId: string): void {
  const connected = isTelecrmAppConnected(userId, tenantId);
  touchTelecrmAppLastSeen(userId, tenantId);
  sendJsonToWebStaff(userId, { type: 'telecrm:app-presence', connected }, tenantId);
  if (connected) {
    ensureTelecrmAppPresenceHeartbeat(userId, tenantId, () => isTelecrmAppConnected(userId, tenantId));
  } else {
    stopTelecrmAppPresenceHeartbeat(userId, tenantId);
  }
}

function addSocketToUser(key: string, entry: RegisteredSocket): void {
  let set = socketsByUser.get(key);
  if (!set) {
    set = new Set();
    socketsByUser.set(key, set);
  }
  set.add(entry);
}

export function registerUserSocket(
  userId: string,
  role: string,
  ws: WebSocket,
  tenantId?: string,
  platform: RealtimeClientPlatform = 'web',
): void {
  const key = userSocketKey(userId, tenantId);
  const entry: RegisteredSocket = { ws, platform };
  addSocketToUser(key, entry);
  if (isStaffBroadcastRole(role) && tenantId) {
    let staffSet = staffBroadcastByTenant.get(tenantId);
    if (!staffSet) {
      staffSet = new Set();
      staffBroadcastByTenant.set(tenantId, staffSet);
    }
    staffSet.add(ws);
  }
  const onDone = () => {
    const set = socketsByUser.get(key);
    set?.delete(entry);
    if (tenantId) {
      const staffSet = staffBroadcastByTenant.get(tenantId);
      staffSet?.delete(ws);
      if (staffSet && staffSet.size === 0) staffBroadcastByTenant.delete(tenantId);
    }
    if (set && set.size === 0) socketsByUser.delete(key);
    ws.off('close', onDone);
    ws.off('error', onDone);
    if (platform === 'telecrm-app' && tenantId) emitTelecrmAppPresence(userId, tenantId);
  };
  ws.on('close', onDone);
  ws.on('error', onDone);
  if (platform === 'telecrm-app' && tenantId) emitTelecrmAppPresence(userId, tenantId);
}

export function registerPlatformSocket(platformUserId: string, ws: WebSocket): void {
  const key = `platform:${platformUserId}`;
  let set = platformSockets.get(key);
  if (!set) {
    set = new Set();
    platformSockets.set(key, set);
  }
  set.add(ws);
  const onDone = () => {
    const current = platformSockets.get(key);
    current?.delete(ws);
    if (current && current.size === 0) platformSockets.delete(key);
    ws.off('close', onDone);
    ws.off('error', onDone);
  };
  ws.on('close', onDone);
  ws.on('error', onDone);
}

/** 로그인 중인 플랫폼 운영자 화면 전부 */
export function broadcastJsonToPlatform(data: object): void {
  const payload = JSON.stringify(data);
  for (const set of platformSockets.values()) {
    for (const ws of set) {
      if (ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(payload);
        } catch {
          /* ignore */
        }
      }
    }
  }
}

/** 연결된 ADMIN·MARKETER 소켓에만 전송 (동일 테넌트) */
export function broadcastJsonToStaff(data: object, tenantId: string): void {
  const set = staffBroadcastByTenant.get(tenantId);
  if (!set || set.size === 0) return;
  const payload = JSON.stringify(data);
  for (const ws of set) {
    if (ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(payload);
      } catch {
        /* ignore */
      }
    }
  }
}

function sendJsonToMatchingSockets(
  userId: string,
  data: object,
  tenantId: string | undefined,
  platformFilter?: RealtimeClientPlatform,
): boolean {
  const key = userSocketKey(userId, tenantId);
  const set = socketsByUser.get(key);
  if (!set || set.size === 0) return false;
  const payload = JSON.stringify(data);
  let delivered = false;
  for (const entry of set) {
    if (platformFilter && entry.platform !== platformFilter) continue;
    if (entry.ws.readyState === WebSocket.OPEN) {
      try {
        entry.ws.send(payload);
        delivered = true;
      } catch {
        /* ignore */
      }
    }
  }
  return delivered;
}

export function sendJsonToUser(userId: string, data: object, tenantId?: string): boolean {
  return sendJsonToMatchingSockets(userId, data, tenantId);
}

/** PC CRM → 텔레CRM Android 앱 전용 (브라우저 WS는 제외) */
export function sendJsonToTelecrmApp(userId: string, data: object, tenantId?: string): boolean {
  return sendJsonToMatchingSockets(userId, data, tenantId, 'telecrm-app');
}

/** 휴대폰 SIM 수신 → 동일 계정 PC CRM 브라우저 탭 (telecrm-app 제외) */
export function sendJsonToWebStaff(userId: string, data: object, tenantId?: string): boolean {
  return sendJsonToMatchingSockets(userId, data, tenantId, 'web');
}

/** 업체 내 연결된 모든 텔레CRM 앱 소켓 (ADMIN PC → 사무실 휴대폰) */
export function broadcastJsonToTelecrmAppsInTenant(tenantId: string, data: object): boolean {
  const prefix = `${tenantId}:`;
  const payload = JSON.stringify(data);
  let delivered = false;
  for (const [key, set] of socketsByUser) {
    if (!key.startsWith(prefix)) continue;
    for (const entry of set) {
      if (entry.platform !== 'telecrm-app') continue;
      if (entry.ws.readyState === WebSocket.OPEN) {
        try {
          entry.ws.send(payload);
          delivered = true;
        } catch {
          /* ignore */
        }
      }
    }
  }
  return delivered;
}

/** 업체 내 telecrm-app 연결 수 (진단용) */
export function countTelecrmAppsInTenant(tenantId: string): number {
  const prefix = `${tenantId}:`;
  let count = 0;
  for (const [key, set] of socketsByUser) {
    if (!key.startsWith(prefix)) continue;
    for (const entry of set) {
      if (entry.platform === 'telecrm-app' && entry.ws.readyState === WebSocket.OPEN) count += 1;
    }
  }
  return count;
}

/**
 * PC CRM dispatch → 요청한 계정의 telecrm-app 소켓만 (브라우저 WS·타 마케터 앱 제외).
 */
export function deliverTelecrmDispatch(actorUserId: string, data: object, tenantId: string): boolean {
  return sendJsonToTelecrmApp(actorUserId, data, tenantId);
}

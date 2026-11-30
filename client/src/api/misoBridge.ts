import type {
  MisoBridgeStatus,
  MisoExtractPayload,
  MisoOpenChatsResult,
  MisoSendMessageResult,
  MisoSendSequenceResult,
  MisoSendStep,
} from '@shared/misoBridge';
import type { MisoSplitScreenBounds } from '../components/crm/miso/misoSplitLayout';
import { MISO_BRIDGE_BASE_URL, MISO_BRIDGE_MIN_VERSION } from '@shared/misoBridge';

export const MISO_BRIDGE_NOT_RUNNING_MESSAGE =
  'PC에서 「청소비서 미소 연동」을 켠 뒤 「다시 확인」을 눌러 주세요.';

export const MISO_CHAT_NOT_FOUND_MESSAGE =
  '선택한 채팅방을 찾지 못했습니다. 채팅 목록을 다시 열어 주세요.';

export const MISO_CHAT_REQUIRED_MESSAGE = '보낼 채팅방을 먼저 고르세요.';

export function misoBridgeUserMessage(code: string | null | undefined, fallback?: string | null): string {
  if (code === 'NOT_IN_ROOM') return 'LD플레이어에서 미소 채팅방을 먼저 여세요.';
  if (code === 'ROOM_MISMATCH') return 'LD플레이어에 열린 채팅방이 바뀌었습니다. 보낼 방을 다시 확인해 주세요.';
  if (code === 'CHAT_NOT_FOUND') return MISO_CHAT_NOT_FOUND_MESSAGE;
  if (code === 'CHAT_REQUIRED') return MISO_CHAT_REQUIRED_MESSAGE;
  if (code === 'NOT_ON_FIRST_SCREEN') return 'LD플레이어 목록 첫 화면에 그 방이 없습니다. 목록 맨 위로 올린 뒤 다시 눌러 주세요.';
  if (code === 'SAME_NAME') return '같은 이름의 방이 여러 개라 열지 않았습니다. LD플레이어에서 직접 열어 주세요.';
  if (code === 'BUSY_IN_ROOM') return '상담 중인 채팅방이 열려 있어 기다립니다. 미소 목록으로 나오면 보냅니다.';
  const text = (fallback ?? '').replace(/\bCHAT_NOT_FOUND\b|\bCHAT_REQUIRED\b/g, '').trim();
  return text || '미소 연동 프로그램 요청에 실패했습니다.';
}

export type MisoBusyAction = 'open' | 'extract' | 'send';

export const MISO_BUSY_LABELS: Record<MisoBusyAction, string> = {
  open: '미소 채팅 연결 중…',
  extract: '미소 정보 가져오는 중…',
  send: '미소 메시지 전송 중…',
};

function isBridgeConnectionError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const msg = err.message.toLowerCase();
  return (
    msg === 'failed to fetch' ||
    msg.includes('networkerror') ||
    msg.includes('connection refused') ||
    msg.includes('load failed')
  );
}

const MISO_BRIDGE_TIMEOUT_MESSAGE = '미소 연동 프로그램 응답 시간이 초과되었습니다.';

let bridgeFetchChain: Promise<unknown> = Promise.resolve();

function withBridgeFetchQueue<T>(fn: () => Promise<T>): Promise<T> {
  const run = bridgeFetchChain.then(fn, fn);
  bridgeFetchChain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

async function bridgeFetch<T>(path: string, init?: RequestInit, timeoutMs = 8000): Promise<T> {
  return withBridgeFetchQueue(async () => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`${MISO_BRIDGE_BASE_URL}${path}`, {
        ...init,
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          'X-Cbiseo-Client': 'crm',
          ...(init?.headers ?? {}),
        },
      });
      const data = (await res.json()) as T & { error?: string; ok?: boolean; code?: string };
      if (res.status === 404) {
        throw new Error('미소 연동 프로그램을 찾지 못했습니다.');
      }
      if (!res.ok && res.status >= 500 && res.status !== 503) {
        throw new Error(misoBridgeUserMessage(data.code, data.error ?? '연동 프로그램 요청에 실패했습니다.'));
      }
      return data;
    } catch (err) {
      if (controller.signal.aborted) {
        throw new Error(MISO_BRIDGE_TIMEOUT_MESSAGE);
      }
      if (isBridgeConnectionError(err)) {
        throw new Error(MISO_BRIDGE_NOT_RUNNING_MESSAGE);
      }
      throw err instanceof Error ? err : new Error('미소 연동 프로그램 통신에 실패했습니다.');
    } finally {
      window.clearTimeout(timer);
    }
  });
}

/** 미소 대화 목록을 읽는다. limit: 위에서부터 몇 건까지(목록을 내려 가며 읽는다, 0.5.1부터) */
export async function openMisoChats(options?: { forceLaunch?: boolean; limit?: number }): Promise<MisoOpenChatsResult> {
  try {
    const body: Record<string, unknown> = {};
    if (options?.forceLaunch) body.forceLaunch = true;
    if (options?.limit) body.limit = options.limit;
    const res = await bridgeFetch<MisoOpenChatsResult>('/open-chats', {
      method: 'POST',
      body: JSON.stringify(body),
    }, 240_000);
    return {
      ok: Boolean(res.ok),
      items: res.items ?? [],
      count: res.count,
      hasMore: typeof res.hasMore === 'boolean' ? res.hasMore : undefined,
      openedAt: res.openedAt,
      error: res.error,
      code: res.code,
    };
  } catch (e) {
    return {
      ok: false,
      items: [],
      error: e instanceof Error ? e.message : '미소 채팅 목록 연결에 실패했습니다.',
    };
  }
}

export function isMisoBridgeReachable(status: MisoBridgeStatus | null | undefined): boolean {
  return Boolean(status?.bridgeRunning);
}

export function isMisoBridgeApiOutdated(status: MisoBridgeStatus | null | undefined): boolean {
  const v = status?.bridgeVersion;
  if (v == null || !Number.isFinite(v)) return false;
  return v < MISO_BRIDGE_MIN_VERSION;
}

export async function fetchMisoBridgeStatus(options?: { lite?: boolean }): Promise<MisoBridgeStatus> {
  try {
    const lite = options?.lite ? '?lite=1' : '';
    const status = await bridgeFetch<MisoBridgeStatus>(`/status${lite}`);
    return {
      ...status,
      bridgeRunning: Boolean(status.ok),
      lastError: null,
    };
  } catch (e) {
    const msg = e instanceof Error ? e.message : MISO_BRIDGE_NOT_RUNNING_MESSAGE;
    return {
      ok: false,
      bridgeRunning: false,
      bridgeUnresponsive: msg === MISO_BRIDGE_TIMEOUT_MESSAGE,
      adbConnected: false,
      emulatorReady: false,
      misoInstalled: false,
      lastError: msg,
    };
  }
}

export async function extractMisoCurrentChat(chatId?: string | null): Promise<MisoExtractPayload> {
  try {
    const body = chatId?.trim() ? JSON.stringify({ chatId: chatId.trim() }) : '{}';
    const res = await bridgeFetch<MisoExtractPayload>(
      '/extract',
      { method: 'POST', body },
      180_000,
    );
    return res;
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : '미소 정보 가져오기에 실패했습니다.',
    };
  }
}

export async function sendMisoBridgeMessage(
  message: string,
  chatId?: string | null,
): Promise<MisoSendMessageResult> {
  try {
    const body: { message: string; chatId?: string } = { message };
    if (chatId?.trim()) body.chatId = chatId.trim();
    const res = await bridgeFetch<MisoSendMessageResult>(
      '/send-message',
      { method: 'POST', body: JSON.stringify(body) },
      120_000,
    );
    return {
      ok: Boolean(res.ok),
      sentAt: res.sentAt,
      error: res.error,
      code: res.code,
    };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : '미소 메시지 전송에 실패했습니다.',
    };
  }
}

export async function openMisoInstallScreen(): Promise<{ ok: boolean; message?: string; error?: string }> {
  try {
    return await bridgeFetch<{ ok: boolean; message?: string; error?: string }>('/miso/install', {
      method: 'POST',
      body: '{}',
    });
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : '미소 설치 화면을 열지 못했습니다.' };
  }
}

export async function openMisoPartnerApp(): Promise<{ ok: boolean; message?: string; error?: string }> {
  try {
    return await bridgeFetch<{ ok: boolean; message?: string; error?: string }>('/miso/open', {
      method: 'POST',
      body: '{}',
    });
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : '미소 앱을 열지 못했습니다.' };
  }
}

export async function startMisoEmulator(): Promise<{ ok: boolean; message?: string; error?: string }> {
  try {
    return await bridgeFetch<{ ok: boolean; message?: string; error?: string }>('/emulator/start', {
      method: 'POST',
      body: '{}',
    });
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : '가상폰을 켜지 못했습니다.' };
  }
}

/** 폰(LD플레이어) 창 크기를 모바일 900×1600으로 맞추고 다시 켠다. 사용자가 버튼을 눌렀을 때만. (0.4.0부터) */
export async function fixMisoPhoneResolution(): Promise<{ ok: boolean; message?: string; error?: string }> {
  try {
    return await bridgeFetch<{ ok: boolean; message?: string; error?: string }>(
      '/phone/fix-resolution',
      { method: 'POST', body: '{}' },
      180_000,
    );
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : '창 크기를 바꾸지 못했습니다.' };
  }
}

type BridgeActionResult = { ok: boolean; message?: string; error?: string };

async function bridgeAction(path: string, fallback: string, outdated: string): Promise<BridgeActionResult> {
  try {
    return await bridgeFetch<BridgeActionResult>(path, { method: 'POST', body: '{}' }, 30_000);
  } catch (e) {
    const msg = e instanceof Error ? e.message : fallback;
    return { ok: false, error: msg === '미소 연동 프로그램을 찾지 못했습니다.' ? outdated : msg };
  }
}

const OUTDATED = '미소 연동 프로그램을 최신으로 업데이트해 주세요.';

/** LD플레이어 공식 설치 파일을 받아 설치 창을 연다(진행은 /status install). 0.5.0부터 */
export function installMisoLdPlayer(): Promise<BridgeActionResult> {
  return bridgeAction('/ldplayer/install', 'LD플레이어 설치를 시작하지 못했습니다.', OUTDATED);
}

/** 창 크기·연동 연결·켜기 자동 설정을 다시 한다. 0.5.0부터 */
export function runMisoLdPlayerSetup(): Promise<BridgeActionResult> {
  return bridgeAction('/ldplayer/setup', '자동 설정을 시작하지 못했습니다.', OUTDATED);
}

/** 폰 이름 — 연동 프로그램이 알려 준 이름, 없으면 「가상폰」 */
export function misoPhoneName(status: { phoneName?: string | null } | null | undefined): string {
  const name = status?.phoneName?.trim();
  return name || '가상폰';
}

/** 받침 있으면 a, 없으면 b — 「가상폰이」·「LD플레이어가」 */
export function josa(word: string, withFinal: string, withoutFinal: string): string {
  const last = word.charCodeAt(word.length - 1);
  if (last >= 0xac00 && last <= 0xd7a3) return (last - 0xac00) % 28 > 0 ? withFinal : withoutFinal;
  return withoutFinal;
}

/** 숨어 있는 가상폰 화면을 앞으로 띄운다. (연동 프로그램 0.3.8부터) */
export async function showMisoEmulatorWindow(): Promise<{ ok: boolean; message?: string; error?: string }> {
  try {
    return await bridgeFetch<{ ok: boolean; message?: string; error?: string }>('/emulator/show', {
      method: 'POST',
      body: '{}',
    });
  } catch {
    return {
      ok: false,
      error: '가상폰 화면을 열지 못했습니다. 미소 연동 프로그램을 최신으로 업데이트해 주세요.',
    };
  }
}

export type MisoBridgePublicManifest = {
  requiredVersion: number;
  latestVersion: string;
  downloadUrl: string;
  releaseNotes?: string;
  sha256?: string;
};

export async function fetchMisoBridgePublicManifest(): Promise<MisoBridgePublicManifest | null> {
  try {
    const res = await fetch('/api/public/miso-bridge/manifest', { cache: 'no-store' });
    if (!res.ok) return null;
    const data = (await res.json()) as MisoBridgePublicManifest;
    return data.downloadUrl?.trim() ? data : null;
  } catch {
    return null;
  }
}

/** LD플레이어 창을 CRM 오른쪽에 붙인다(숨고 창과 같은 배치). 0.7.0부터 */
export async function arrangeMisoLayout(screen: MisoSplitScreenBounds): Promise<{ ok: boolean; error?: string }> {
  try {
    return await bridgeFetch<{ ok: boolean; error?: string }>('/arrange-layout', {
      method: 'POST',
      body: JSON.stringify({ screen }),
    }, 20_000);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : '창을 옮기지 못했습니다.' };
  }
}

/** 미소 채팅 목록으로 나온다. 0.7.0부터 */
export async function returnMisoToList(): Promise<{ ok: boolean; error?: string; code?: string }> {
  try {
    return await bridgeFetch<{ ok: boolean; error?: string; code?: string }>('/return-list', { method: 'POST', body: '{}' }, 30_000);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : '채팅 목록으로 나오지 못했습니다.' };
  }
}

/** 글·사진을 차례로 보낸다(지금 열린 방, chatId 를 주면 그 방일 때만). 0.7.0부터 */
export async function sendMisoSequence(
  steps: MisoSendStep[],
  chatId?: string | null,
  options?: { fromList?: boolean },
): Promise<MisoSendSequenceResult> {
  try {
    const body: { steps: MisoSendStep[]; chatId?: string; fromList?: boolean } = { steps };
    if (chatId?.trim()) body.chatId = chatId.trim();
    // 0.7.4~: 목록에서 대기 중일 때만 그 방을 열어 보내고 목록으로 돌아온다(방 안이면 409 BUSY_IN_ROOM)
    if (options?.fromList) body.fromList = true;
    const res = await bridgeFetch<MisoSendSequenceResult>('/send-sequence', { method: 'POST', body: JSON.stringify(body) }, 240_000);
    return { ...res, ok: Boolean(res.ok) };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : '미소 메시지 전송에 실패했습니다.' };
  }
}

/** 새 채팅·새 메시지 감시 켜기/끄기 (0.6.0부터) */
export async function setMisoChatWatch(enabled: boolean, intervalSec?: number): Promise<boolean> {
  try {
    const res = await bridgeFetch<{ ok: boolean }>('/watch/chat-list', {
      method: 'POST',
      body: JSON.stringify(intervalSec ? { enabled, intervalSec } : { enabled }),
    });
    return Boolean(res.ok);
  } catch {
    return false;
  }
}

/** 본 알림 지우기 (0.6.0부터) */
export async function ackMisoChatAlerts(chatIds: string[]): Promise<void> {
  try {
    await bridgeFetch('/watch/ack', { method: 'POST', body: JSON.stringify({ chatIds }) });
  } catch {
    /* 다음 상태에서 다시 보임 */
  }
}

/** 줄 서지 않고 바로 보낸다 — 다른 요청이 막혀 있을 때도 다시 시작·다시 켜기는 닿아야 한다 */
async function bridgePostDirect(path: string, timeoutMs: number): Promise<{ ok: boolean; message?: string; error?: string }> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${MISO_BRIDGE_BASE_URL}${path}`, {
      method: 'POST',
      body: '{}',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json', 'X-Cbiseo-Client': 'crm' },
    });
    if (res.status === 404) return { ok: false, error: '이 연동 프로그램에는 없는 기능입니다. 최신 버전으로 업데이트해 주세요.' };
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; message?: string; error?: string };
    return { ok: Boolean(data.ok), message: data.message, error: data.error ?? (data.ok ? undefined : data.message) };
  } catch {
    return { ok: false, error: controller.signal.aborted ? MISO_BRIDGE_TIMEOUT_MESSAGE : MISO_BRIDGE_NOT_RUNNING_MESSAGE };
  } finally {
    window.clearTimeout(timer);
  }
}

/** 연동 프로그램만 다시 시작한다(LD플레이어는 그대로). 0.6.0부터 */
export function restartMisoBridge() {
  return bridgePostDirect('/restart', 10_000);
}

/** 멈춘 LD플레이어만 다시 켜고 미소 채팅 목록까지 연다. 0.7.1부터 */
export function rebootMisoLdPlayer() {
  return bridgePostDirect('/ldplayer/reboot', 15_000);
}

/** 0.7.4~: 새 메시지·알림 항목으로 그 방을 바로 연다(첫 화면에서만, 스크롤 없음) */
export async function openMisoAlert(alertId: string): Promise<{ ok: boolean; chatId?: string; title?: string; error?: string; code?: string }> {
  try {
    const res = await bridgeFetch<{ ok: boolean; chatId?: string; title?: string; error?: string; code?: string }>(
      '/chat/open-alert',
      { method: 'POST', body: JSON.stringify({ alertId }) },
      30_000,
    );
    return { ...res, ok: Boolean(res.ok) };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : '채팅방을 열지 못했습니다.' };
  }
}

import type {
  SoomgoBridgeStatus,
  SoomgoExtractedChat,
  SoomgoBridgeManifest,
  SoomgoChatTranscript,
  SoomgoChatTranscriptStatus,
  SoomgoStaleChatScanResult,
} from '@shared/soomgoBridge';
import {
  SOOMGO_BRIDGE_BASE_URL,
  SOOMGO_BRIDGE_SEQUENCE_MIN_VERSION,
  SOOMGO_BRIDGE_CHAT_ALERTS_MIN_VERSION,
  SOOMGO_BRIDGE_AI_TRANSCRIPT_MIN_VERSION,
  SOOMGO_BRIDGE_STALE_LEAVE_MIN_VERSION,
  compareSoomgoSemver,
  isSoomgoAppOutdated,
  isSoomgoAppUpdateAvailable,
  isSoomgoBridgeApiOutdated,
  isSoomgoBridgeAppAtLatest,
  isSoomgoBridgeCrmManifestPassthroughSupported,
  isSoomgoBridgeUseBlocked,
} from '@shared/soomgoBridge';
import type { SoomgoMessageStep } from '@shared/soomgoMessagePresets';
import { SOOMGO_EXT_NOT_INSTALLED_MESSAGE, soomgoExtensionFetch } from './soomgoExtension';
import type { SoomgoSplitScreenBounds } from '../utils/crmSoomgoSplitLayout';

export type SoomgoBusyAction = 'open' | 'extract' | 'call' | 'stale-cleanup';

export const SOOMGO_BUSY_LABELS: Record<SoomgoBusyAction, string> = {
  open: '숨고 연결 중…',
  extract: '숨고 정보 가져오는 중…',
  call: '숨고 안심번호 가져오는 중…',
  'stale-cleanup': '오래된 채팅 정리 중…',
};

const SOOMGO_BRIDGE_PROGRAM_NOT_RUNNING_MESSAGE =
  '숨고 연동 프로그램이 실행 중이 아닙니다. PC에서「청소비서 숨고 연동」을 실행한 뒤 다시 시도해 주세요. PC 시작 메뉴에서 \'청소비서 숨고 연동\'을 검색해 실행하세요. 안 되면 컴퓨터를 다시 켜 주세요.';

/** 업체가 크롬 확장 방식이면 확장 안내로 바뀐다 (setSoomgoTransport) — 화면들은 이 값을 그대로 쓴다 */
export let SOOMGO_BRIDGE_NOT_RUNNING_MESSAGE = SOOMGO_BRIDGE_PROGRAM_NOT_RUNNING_MESSAGE;

export const SOOMGO_BRIDGE_LOCAL_NETWORK_BLOCKED_MESSAGE =
  'Chrome이 로컬 숨고 연동(127.0.0.1) 접근을 차단했습니다. ① 주소창 🔒 → 사이트 설정 → 「로컬 네트워크」(로컬 네트워크 액세스) 허용 ② PC에서「청소비서 숨고 연동」을 실행한 뒤 다시 시도해 주세요.';

export const SOOMGO_BRIDGE_OUTDATED_MESSAGE =
  '숨고 연동 프로그램 업데이트가 필요합니다. 「업데이트」 또는 「설치」로 최신 버전을 설치한 뒤 다시 연결해 주세요.';

export function soomgoBridgeOutdatedMessage(
  status: SoomgoBridgeStatus | null | undefined,
  manifest?: SoomgoBridgeManifest | null,
): string {
  if (isSoomgoBridgeApiOutdated(status, manifest)) {
    const latest = manifest?.latestVersion?.trim();
    const current = status?.appVersion?.trim();
    if (latest && current) {
      return `숨고 연동 API 업데이트가 필요합니다 (v${current} → v${latest}). 「업데이트」 또는 「설치」를 눌러 주세요.`;
    }
    return SOOMGO_BRIDGE_OUTDATED_MESSAGE;
  }
  const latest = manifest?.latestVersion?.trim() || status?.latestVersion?.trim();
  const current = status?.appVersion?.trim();
  if (latest && current && isSoomgoAppOutdated(current, manifest ?? { latestVersion: latest } as SoomgoBridgeManifest)) {
    if (status?.updatePhase === 'ready') {
      return `숨고 연동 v${latest} 업데이트가 준비되었습니다. 「지금 업데이트」를 눌러 설치해 주세요.`;
    }
    if (status?.updatePhase === 'downloading') {
      return `숨고 연동 v${latest} 다운로드 중입니다…`;
    }
    return `새 버전 v${latest}이 있습니다 (현재 v${current}). 「지금 업데이트」로 설치할 수 있습니다.`;
  }
  return SOOMGO_BRIDGE_OUTDATED_MESSAGE;
}

export function soomgoBridgeSoftUpdateMessage(
  status: SoomgoBridgeStatus | null | undefined,
  manifest?: SoomgoBridgeManifest | null,
): string | null {
  if (!isSoomgoAppUpdateAvailable(status, manifest)) return null;
  return soomgoBridgeOutdatedMessage(status, manifest);
}

function isBridgeConnectionError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const msg = err.message.toLowerCase();
  return (
    msg === 'failed to fetch' ||
    msg.includes('networkerror') ||
    msg.includes('connection refused') ||
    msg.includes('load failed') ||
    msg.includes('err_connection_refused')
  );
}

function isBridgeLocalNetworkBlocked(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const msg = err.message.toLowerCase();
  return (
    msg.includes('loopback') ||
    msg.includes('local network') ||
    msg.includes('private network') ||
    msg.includes('local-network-access')
  );
}

function bridgeLocalNetworkBlockedError(): Error {
  return new Error(SOOMGO_BRIDGE_LOCAL_NETWORK_BLOCKED_MESSAGE);
}

function bridgeConnectionError(): Error {
  return new Error(SOOMGO_BRIDGE_NOT_RUNNING_MESSAGE);
}

function bridgeOutdatedError(): Error {
  return new Error(SOOMGO_BRIDGE_OUTDATED_MESSAGE);
}

/**
 * 숨고 연동 방식 — 'bridge'(숨고 연동 프로그램, 127.0.0.1) / 'extension'(크롬 확장).
 * 업체 설정 soomgoConnectMode 가 extension 이면 CRM 이 'extension' 으로 바꾼다.
 */
let soomgoTransport: 'bridge' | 'extension' = 'bridge';
export function setSoomgoTransport(mode: 'bridge' | 'extension') {
  soomgoTransport = mode;
  SOOMGO_BRIDGE_NOT_RUNNING_MESSAGE =
    mode === 'extension' ? SOOMGO_EXT_NOT_INSTALLED_MESSAGE : SOOMGO_BRIDGE_PROGRAM_NOT_RUNNING_MESSAGE;
}
export function getSoomgoTransport() {
  return soomgoTransport;
}

/** localhost 브릿지 — 동시 요청 시 WinError 10053 등 연결 중단 완화 */
let bridgeFetchChain: Promise<unknown> = Promise.resolve();

function withBridgeFetchQueue<T>(fn: () => Promise<T>): Promise<T> {
  const run = bridgeFetchChain.then(fn, fn);
  bridgeFetchChain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

async function bridgeFetch<T>(
  path: string,
  init?: RequestInit,
  timeoutMs?: number,
  options?: { allow404?: boolean },
): Promise<T> {
  if (soomgoTransport === 'extension') return soomgoExtensionFetch<T>(path, init, options);
  return withBridgeFetchQueue(async () => {
    let res: Response;
    const controller = timeoutMs != null && timeoutMs > 0 ? new AbortController() : null;
    const timer =
      controller != null
        ? window.setTimeout(() => controller.abort(), timeoutMs)
        : null;
    try {
      res = await fetch(`${SOOMGO_BRIDGE_BASE_URL}${path}`, {
        ...init,
        targetAddressSpace: 'loopback',
        signal: controller?.signal,
        headers: {
          'Content-Type': 'application/json',
          ...(init?.headers ?? {}),
        },
      });
    } catch (err) {
      if (controller?.signal.aborted) {
        throw new Error('숨고 로그인 대기 시간이 초과되었습니다. Chrome 창에서 로그인을 완료한 뒤 다시 시도해 주세요.');
      }
      if (isBridgeLocalNetworkBlocked(err)) throw bridgeLocalNetworkBlockedError();
      if (isBridgeConnectionError(err)) throw bridgeConnectionError();
      throw err instanceof Error ? err : new Error('숨고 브릿지 통신에 실패했습니다.');
    } finally {
      if (timer != null) window.clearTimeout(timer);
    }
    const data = (await res.json()) as T & { error?: string; ok?: boolean };
    if (res.status === 404) {
      if (options?.allow404) {
        throw new Error('404');
      }
      throw bridgeOutdatedError();
    }
    if (!res.ok) {
      throw new Error((data as { error?: string }).error ?? `브릿지 오류 (${res.status})`);
    }
    return data;
  });
}

export function isSoomgoBridgeReachable(status: SoomgoBridgeStatus | null | undefined): boolean {
  return Boolean(status?.bridgeRunning);
}

export function isSoomgoBridgeOutdated(
  status: SoomgoBridgeStatus | null | undefined,
  manifest?: SoomgoBridgeManifest | null,
): boolean {
  if (!status?.bridgeRunning) return false;
  return isSoomgoBridgeApiOutdated(status, manifest);
}

/** GNB·헤더에 항상 노출할 업데이트 안내 (숨고 연동 바를 열지 않아도 표시) */
export function isSoomgoBridgeUpdateNoticeVisible(
  status: SoomgoBridgeStatus | null | undefined,
  manifest?: SoomgoBridgeManifest | null,
): boolean {
  if (!manifest?.latestVersion?.trim() || !manifest.downloadUrl?.trim()) return false;
  if (!status?.bridgeRunning || status.viaExtension) return false;
  return isSoomgoBridgeOutdated(status, manifest) || isSoomgoAppUpdateAvailable(status, manifest);
}

export {
  isSoomgoAppUpdateAvailable,
  isSoomgoBridgeApiOutdated,
  isSoomgoBridgeAppAtLatest,
  isSoomgoBridgeCrmManifestPassthroughSupported,
  isSoomgoBridgeUseBlocked,
};

/** CRM manifest의 Setup.exe를 브라우저에서 직접 연다 (구버전 브릿지 부트스트랩) */
export function openSoomgoBridgeInstaller(manifest?: SoomgoBridgeManifest | null): boolean {
  const url = manifest?.downloadUrl?.trim();
  if (!url) return false;
  window.open(url, '_blank', 'noopener,noreferrer');
  return true;
}

/**
 * CRM manifest 기준 설치·업데이트.
 * 구버전 브릿지(< 2.2.3)는 cbiseo.com manifest만 쓰므로 브라우저 다운로드만 수행.
 */
export async function installSoomgoBridgeFromCrmManifest(
  mode: 'prompt' | 'background' | 'install',
  manifest: SoomgoBridgeManifest | null | undefined,
  status: SoomgoBridgeStatus | null | undefined,
  options?: { force?: boolean },
): Promise<'browser' | 'bridge' | 'skipped'> {
  const url = manifest?.downloadUrl?.trim();
  const latest = manifest?.latestVersion?.trim();
  if (!url || !latest) {
    throw new Error('설치 파일 URL을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.');
  }
  if (
    !options?.force &&
    isSoomgoBridgeAppAtLatest(status, manifest) &&
    !isSoomgoBridgeApiOutdated(status, manifest)
  ) {
    return 'skipped';
  }
  if (!isSoomgoBridgeCrmManifestPassthroughSupported(status)) {
    openSoomgoBridgeInstaller(manifest);
    return 'browser';
  }
  await requestSoomgoBridgeUpdate(mode, manifest);
  return 'bridge';
}

export async function fetchSoomgoBridgeStatus(
  manifest?: SoomgoBridgeManifest | null,
  options?: { lite?: boolean },
): Promise<SoomgoBridgeStatus> {
  try {
    const lite = options?.lite ? '?lite=1' : '';
    const status = await bridgeFetch<SoomgoBridgeStatus>(
      `/status${lite}`,
      undefined,
      options?.lite ? 8_000 : 15_000,
    );
    if (isSoomgoBridgeOutdated(status, manifest)) {
      return { ...status, lastError: soomgoBridgeOutdatedMessage(status, manifest) };
    }
    return status;
  } catch (e) {
    if (soomgoTransport === 'extension') {
      return {
        ok: false,
        viaExtension: true,
        bridgeRunning: false,
        browserRunning: false,
        loggedIn: false,
        lastError: e instanceof Error ? e.message : SOOMGO_EXT_NOT_INSTALLED_MESSAGE,
      };
    }
    if (e instanceof Error && e.message === SOOMGO_BRIDGE_OUTDATED_MESSAGE) {
      return {
        ok: false,
        bridgeRunning: true,
        browserRunning: false,
        loggedIn: false,
        lastError: SOOMGO_BRIDGE_OUTDATED_MESSAGE,
      };
    }
    if (e instanceof Error && e.message === SOOMGO_BRIDGE_LOCAL_NETWORK_BLOCKED_MESSAGE) {
      return {
        ok: false,
        bridgeRunning: false,
        browserRunning: false,
        loggedIn: false,
        lastError: SOOMGO_BRIDGE_LOCAL_NETWORK_BLOCKED_MESSAGE,
      };
    }
    return {
      ok: false,
      bridgeRunning: false,
      browserRunning: false,
      loggedIn: false,
      lastError: SOOMGO_BRIDGE_NOT_RUNNING_MESSAGE,
    };
  }
}

export async function startSoomgoBridge(screen?: SoomgoSplitScreenBounds): Promise<SoomgoBridgeStatus> {
  return bridgeFetch<SoomgoBridgeStatus>('/start', {
    method: 'POST',
    body: JSON.stringify(screen ? { screen } : {}),
  });
}

export async function arrangeSoomgoBridgeLayout(screen: SoomgoSplitScreenBounds): Promise<SoomgoBridgeStatus> {
  return bridgeFetch<SoomgoBridgeStatus>('/arrange-layout', {
    method: 'POST',
    body: JSON.stringify({ screen }),
  });
}

export async function loginSoomgoBridge(
  email: string,
  password: string,
  mode: 'email' | 'kakao' = 'email',
): Promise<SoomgoBridgeStatus> {
  return bridgeFetch<SoomgoBridgeStatus>('/login', {
    method: 'POST',
    body: JSON.stringify({ email, password, mode }),
  }, mode === 'kakao' ? 200_000 : undefined);
}

export async function openSoomgoChats(
  screen?: SoomgoSplitScreenBounds,
  options?: { preserveRoom?: boolean },
): Promise<SoomgoBridgeStatus> {
  return bridgeFetch<SoomgoBridgeStatus>('/open-chats', {
    method: 'POST',
    body: JSON.stringify({
      ...(screen ? { screen } : {}),
      ...(options?.preserveRoom ? { preserveRoom: true } : {}),
    }),
  });
}

export function isSoomgoBridgeAiTranscriptSupported(status: SoomgoBridgeStatus | null | undefined): boolean {
  const current = status?.appVersion?.trim();
  if (!current) return false;
  return compareSoomgoSemver(current, SOOMGO_BRIDGE_AI_TRANSCRIPT_MIN_VERSION) >= 0;
}

export const SOOMGO_BRIDGE_AI_TRANSCRIPT_OUTDATED_MESSAGE =
  '숨고 연동 v2.2.43 이상이 필요합니다. 설정에서 프로그램을 업데이트한 뒤 AI 대화 가져오기를 사용해 주세요.';

export async function extractSoomgoChatTranscript(options?: {
  tenantSlug?: string;
  maxScrollSteps?: number;
}): Promise<SoomgoChatTranscript> {
  const body: Record<string, unknown> = {};
  if (options?.tenantSlug?.trim()) body.tenantSlug = options.tenantSlug.trim();
  if (options?.maxScrollSteps != null) body.maxScrollSteps = options.maxScrollSteps;
  const res = await bridgeFetch<{ ok: boolean; data: SoomgoChatTranscript; tenantSlug?: string }>(
    '/extract-transcript',
    {
      method: 'POST',
      body: JSON.stringify(body),
    },
    180_000,
  );
  return res.data;
}

export async function fetchSoomgoChatTranscript(
  chatId: string,
  tenantSlug?: string,
): Promise<SoomgoChatTranscript | null> {
  const params = new URLSearchParams();
  if (tenantSlug?.trim()) params.set('tenantSlug', tenantSlug.trim());
  const qs = params.toString();
  try {
    const res = await bridgeFetch<{ ok: boolean; data: SoomgoChatTranscript }>(
      `/chat-transcript/${encodeURIComponent(chatId)}${qs ? `?${qs}` : ''}`,
      undefined,
      undefined,
      { allow404: true },
    );
    return res.data;
  } catch (e) {
    if (e instanceof Error && e.message === '404') return null;
    throw e;
  }
}

export async function fetchSoomgoChatTranscriptStatus(
  chatId: string,
  tenantSlug?: string,
): Promise<SoomgoChatTranscriptStatus | null> {
  const params = new URLSearchParams({ chatId });
  if (tenantSlug?.trim()) params.set('tenantSlug', tenantSlug.trim());
  try {
    const res = await bridgeFetch<{ ok: boolean; data: SoomgoChatTranscriptStatus }>(
      `/chat-transcript/status?${params.toString()}`,
      undefined,
      undefined,
      { allow404: true },
    );
    return res.data;
  } catch (e) {
    if (e instanceof Error && e.message === '404') return null;
    throw e;
  }
}

export async function extractSoomgoCurrentChat(): Promise<SoomgoExtractedChat> {
  const res = await bridgeFetch<{ ok: boolean; data: SoomgoExtractedChat }>('/extract', {
    method: 'POST',
    body: '{}',
  });
  return res.data;
}

export const SOOMGO_BRIDGE_SEQUENCE_OUTDATED_MESSAGE =
  '숨고 연동 v2.1.0 이상이 필요합니다. 설정에서 프로그램을 업데이트한 뒤 프리셋 전송을 사용해 주세요.';

export function isSoomgoBridgeSequenceSupported(status: SoomgoBridgeStatus | null | undefined): boolean {
  const current = status?.appVersion?.trim();
  if (!current) return false;
  return compareSoomgoSemver(current, SOOMGO_BRIDGE_SEQUENCE_MIN_VERSION) >= 0;
}

export async function sendSoomgoBridgeMessage(message: string): Promise<void> {
  await bridgeFetch<{ ok: boolean }>('/send-message', {
    method: 'POST',
    body: JSON.stringify({ message }),
  });
}

export async function sendSoomgoBridgeSequence(
  steps: SoomgoMessageStep[],
  status?: SoomgoBridgeStatus | null,
): Promise<void> {
  if (!isSoomgoBridgeSequenceSupported(status)) {
    throw new Error(SOOMGO_BRIDGE_SEQUENCE_OUTDATED_MESSAGE);
  }
  await bridgeFetch<{ ok: boolean }>('/send-sequence', {
    method: 'POST',
    body: JSON.stringify({ steps }),
  });
}

export function isSoomgoBridgeChatAlertsSupported(status: SoomgoBridgeStatus | null | undefined): boolean {
  const current = status?.appVersion?.trim();
  if (!current) return false;
  return compareSoomgoSemver(current, SOOMGO_BRIDGE_CHAT_ALERTS_MIN_VERSION) >= 0;
}

export async function watchSoomgoChatList(): Promise<SoomgoBridgeStatus> {
  return bridgeFetch<SoomgoBridgeStatus>('/watch-chat-list', { method: 'POST', body: '{}' });
}

export async function syncSoomgoWatchChatIds(chatIds: string[]): Promise<SoomgoBridgeStatus> {
  return bridgeFetch<SoomgoBridgeStatus>('/watch-chat-ids', {
    method: 'POST',
    body: JSON.stringify({ chatIds }),
  });
}

export async function ackSoomgoChatAlerts(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  await bridgeFetch<{ ok: boolean }>('/ack-chat-alerts', {
    method: 'POST',
    body: JSON.stringify({ ids }),
  });
}

export async function openSoomgoChatRoom(chatId: string): Promise<SoomgoBridgeStatus> {
  return bridgeFetch<SoomgoBridgeStatus>('/open-chat-room', {
    method: 'POST',
    body: JSON.stringify({ chatId }),
  });
}

export type SoomgoOpenChatByNicknameResult = {
  chatId: string;
  nickname: string | null;
  match?: string;
};

export async function openSoomgoChatByNickname(
  nickname: string,
  address?: string | null,
  customerName?: string | null,
): Promise<SoomgoOpenChatByNicknameResult> {
  const payload: { nickname: string; address?: string; customerName?: string } = {
    nickname: nickname.trim(),
  };
  const addr = address?.trim();
  if (addr) payload.address = addr;
  const customer = customerName?.trim();
  if (customer) payload.customerName = customer;
  const res = await bridgeFetch<{
    ok: boolean;
    data?: SoomgoOpenChatByNicknameResult;
    error?: string;
  }>(
    '/open-chat-by-nickname',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    90000,
  );
  if (!res.ok || !res.data?.chatId) {
    throw new Error(res.error || '숨고 채팅방을 찾지 못했습니다.');
  }
  return res.data;
}

export async function watchSoomgoCallButton(): Promise<SoomgoBridgeStatus> {
  return bridgeFetch<SoomgoBridgeStatus>('/watch-call-button', { method: 'POST', body: '{}' });
}

export async function ackSoomgoPendingCall(pendingCallAt: number): Promise<void> {
  await bridgeFetch<{ ok: boolean }>('/ack-pending-call', {
    method: 'POST',
    body: JSON.stringify({ pendingCallAt }),
  });
}

export async function openSoomgoCallModal(): Promise<SoomgoBridgeStatus> {
  return bridgeFetch<SoomgoBridgeStatus>('/open-call-modal', { method: 'POST', body: '{}' });
}

export async function extractSoomgoCallNumber(): Promise<string> {
  const res = await bridgeFetch<{ ok: boolean; phone: string }>('/extract-call-number', {
    method: 'POST',
    body: '{}',
  });
  return res.phone;
}

export async function requestSoomgoBridgeUpdate(
  mode: 'prompt' | 'background' | 'install' = 'prompt',
  manifest?: SoomgoBridgeManifest | null,
): Promise<void> {
  await bridgeFetch<{ ok: boolean }>('/request-update', {
    method: 'POST',
    body: JSON.stringify({
      mode,
      manifest:
        manifest?.latestVersion?.trim() && manifest.downloadUrl?.trim()
          ? {
              requiredVersion: manifest.requiredVersion,
              latestVersion: manifest.latestVersion.trim(),
              downloadUrl: manifest.downloadUrl.trim(),
              releaseNotes: manifest.releaseNotes,
              sha256: manifest.sha256,
            }
          : undefined,
    }),
  });
}

/** 업데이트 클릭 직전 manifest 재조회 후 브릿지에 설치 요청 (CRM 서버 manifest 전달) */
export async function requestSoomgoBridgeUpdateFresh(
  refreshManifest: () => Promise<SoomgoBridgeManifest | null>,
  mode: 'prompt' | 'background' | 'install' = 'install',
): Promise<void> {
  const manifest = await refreshManifest();
  await requestSoomgoBridgeUpdate(mode, manifest);
}

export async function requestSoomgoBridgeRestart(mode: 'bridge' | 'desktop' = 'bridge'): Promise<void> {
  await bridgeFetch<{ ok: boolean }>('/restart-bridge', {
    method: 'POST',
    body: JSON.stringify({ mode }),
  });
}

export const SOOMGO_BRIDGE_STALE_LEAVE_OUTDATED_MESSAGE =
  '숨고 연동 v2.2.49 이상이 필요합니다. 설정에서 프로그램을 업데이트한 뒤 「오래된 채팅 정리」를 사용해 주세요.';

export function isSoomgoBridgeStaleLeaveSupported(status: SoomgoBridgeStatus | null | undefined): boolean {
  const current = status?.appVersion?.trim();
  if (!current) return false;
  return compareSoomgoSemver(current, SOOMGO_BRIDGE_STALE_LEAVE_MIN_VERSION) >= 0;
}

export async function scanSoomgoStaleChats(options?: {
  dryRun?: boolean;
  execute?: boolean;
  limit?: number;
  offset?: number;
}): Promise<SoomgoStaleChatScanResult> {
  return bridgeFetch<SoomgoStaleChatScanResult>('/scan-stale-chats', {
    method: 'POST',
    body: JSON.stringify({
      dryRun: options?.dryRun ?? !options?.execute,
      execute: options?.execute === true,
      limit: options?.limit,
      offset: options?.offset ?? 0,
    }),
  });
}

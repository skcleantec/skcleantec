import { useCallback, useEffect, useRef, useState } from 'react';
import type { MisoBridgeStatus, MisoChatListItem, MisoExtractPayload } from '@shared/misoBridge';
import { captureMisoQuickSchedule } from '../utils/crmQuickScheduleCapture';
import {
  extractMisoCurrentChat,
  fetchMisoBridgeStatus,
  isMisoBridgeReachable,
  MISO_BRIDGE_NOT_RUNNING_MESSAGE,
  misoBridgeUserMessage,
  MISO_BUSY_LABELS,
  openMisoChats,
  openMisoInstallScreen,
  showMisoEmulatorWindow,
  fixMisoPhoneResolution,
  installMisoLdPlayer,
  runMisoLdPlayerSetup,
  misoPhoneName,
  openMisoPartnerApp,
  sendMisoBridgeMessage,
  startMisoEmulator,
  fetchMisoBridgePublicManifest,
  type MisoBusyAction,
} from '../api/misoBridge';

/** 한 번에 읽는 미소 대화 수 */
const MISO_CHAT_PAGE = 30;

export function useCrmMisoBridge({
  misoBarOpen = false,
  pollEnabled = true,
  operatingCompanyId = null,
  onDispatchNotice,
  onImport,
}: {
  misoBarOpen?: boolean;
  pollEnabled?: boolean;
  operatingCompanyId?: string | null;
  onDispatchNotice?: (message: string) => void;
  onImport?: (data: MisoExtractPayload) => void;
}) {
  const [status, setStatus] = useState<MisoBridgeStatus | null>(null);
  const [chatItems, setChatItems] = useState<MisoChatListItem[]>([]);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<MisoBusyAction | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [fixingSize, setFixingSize] = useState(false);
  const [chatLimit, setChatLimit] = useState(MISO_CHAT_PAGE);
  const [chatHasMore, setChatHasMore] = useState(false);
  const stageNow = status?.setupStage ?? null;
  const setupActive =
    stageNow === 'ldplayer_installing' ||
    stageNow === 'ldplayer_setup' ||
    stageNow === 'booting' ||
    stageNow === 'phone_busy' ||
    status?.install?.phase === 'downloading' ||
    status?.install?.phase === 'installer_open';
  const busyActionRef = useRef(busyAction);
  busyActionRef.current = busyAction;
  const misoBarOpenRef = useRef(misoBarOpen);
  misoBarOpenRef.current = misoBarOpen;

  const notify = useCallback((msg: string) => onDispatchNotice?.(msg), [onDispatchNotice]);

  useEffect(() => {
    let cancelled = false;
    void fetchMisoBridgePublicManifest().then((manifest) => {
      if (!cancelled) setDownloadUrl(manifest?.downloadUrl?.trim() || null);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const refreshStatus = useCallback(async (options?: { lite?: boolean }) => {
    const s = await fetchMisoBridgeStatus(options);
    setStatus(s);
    if (!s.bridgeRunning) {
      setError(s.lastError ?? MISO_BRIDGE_NOT_RUNNING_MESSAGE);
    } else {
      // 상태만 다시 읽을 때는 방금 난 목록·가져오기 오류를 지우지 않는다(연결 안 됨 안내만 지운다)
      setError((prev) => s.lastError ?? (prev === MISO_BRIDGE_NOT_RUNNING_MESSAGE ? null : prev));
    }
    return s;
  }, []);

  useEffect(() => {
    if (!pollEnabled) return;
    if (!misoBarOpen) return;
    let cancelled = false;
    void refreshStatus({ lite: true });
    // 처음 설정(설치·자동 설정·켜는 중) 동안은 자주 확인해 단계가 바로 넘어가게 한다
    const timer = window.setInterval(() => {
      if (cancelled || busyActionRef.current) return;
      void refreshStatus({ lite: true });
    }, setupActive ? 3000 : 12000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [misoBarOpen, pollEnabled, refreshStatus, setupActive]);

  const openMiso = useCallback(async (limit: number = MISO_CHAT_PAGE) => {
    setBusyAction('open');
    setError(null);
    try {
      const current = await refreshStatus();
      if (!isMisoBridgeReachable(current)) {
        throw new Error(MISO_BRIDGE_NOT_RUNNING_MESSAGE);
      }
      const res = await openMisoChats({ limit });
      if (!res.ok) {
        const base = res.error ?? '채팅 목록 연결에 실패했습니다.';
        const msg =
          res.code === 'UI_CHANGED' || base.includes('대화하기')
            ? `${base} 미소 앱이 채팅방 안에 있으면 뒤로 가기로 목록 화면에 나온 뒤 다시 눌러 주세요.`
            : base;
        setError(msg);
        notify(msg);
        setChatItems([]);
      } else {
        setChatItems(res.items);
        setChatLimit(limit);
        setChatHasMore(res.hasMore ?? false);
        const n = res.count ?? res.items.length;
        notify(`미소 채팅 목록 ${n}건을 불러왔습니다.`);
        setError(null);
      }
      await refreshStatus();
      return true;
    } catch (e) {
      const msg = e instanceof Error ? e.message : '미소 연동에 실패했습니다.';
      setError(msg);
      notify(msg);
      return false;
    } finally {
      setBusyAction(null);
    }
  }, [notify, refreshStatus]);

  const extract = useCallback(
    async (chatId?: string | null) => {
      setBusyAction('extract');
      setError(null);
      try {
        const current = await refreshStatus();
        if (!isMisoBridgeReachable(current)) {
          throw new Error(MISO_BRIDGE_NOT_RUNNING_MESSAGE);
        }
        const targetChatId = chatId?.trim() || activeChatId || '';
        if (!targetChatId) {
          const msg = '가져올 채팅방을 먼저 고르세요';
          setError(msg);
          notify(msg);
          return null;
        }
        const data = await extractMisoCurrentChat(targetChatId);
        if (!data.ok) {
          const msg = misoBridgeUserMessage(data.code, data.error ?? '미소 정보 가져오기에 실패했습니다.');
          setError(msg);
          notify(msg);
          return null;
        }
        onImport?.(data);
        captureMisoQuickSchedule(operatingCompanyId, data);
        if (data.chatId) setActiveChatId(data.chatId);
        const phoneHint =
          data.phoneAvailable && data.phone
            ? ''
            : data.phoneNote?.trim() || '연락처는 고용·상담 상태에 따라 표시되지 않을 수 있습니다.';
        notify(
          data.phoneAvailable && data.phone
            ? '미소에서 고객 정보를 가져왔습니다.'
            : `미소에서 고객 정보를 가져왔습니다. (${phoneHint})`,
        );
        return data;
      } catch (e) {
        const msg = e instanceof Error ? e.message : '미소 정보 가져오기에 실패했습니다.';
        setError(msg);
        notify(msg);
        return null;
      } finally {
        setBusyAction(null);
      }
    },
    [activeChatId, notify, onImport, operatingCompanyId, refreshStatus],
  );

  const sendMessage = useCallback(
    async (message: string, chatId?: string | null) => {
      setBusyAction('send');
      setError(null);
      try {
        const current = await refreshStatus();
        if (!isMisoBridgeReachable(current)) {
          throw new Error(MISO_BRIDGE_NOT_RUNNING_MESSAGE);
        }
        const targetChatId = chatId?.trim() || activeChatId || '';
        if (!targetChatId) {
          const msg = '보낼 채팅방을 먼저 고르세요.';
          setError(msg);
          notify(msg);
          return false;
        }
        const res = await sendMisoBridgeMessage(message, targetChatId);
        if (!res.ok) {
          const msg = misoBridgeUserMessage(res.code, res.error ?? '미소 메시지 전송에 실패했습니다.');
          setError(msg);
          notify(msg);
          return false;
        }
        notify('미소 채팅에 메시지를 보냈습니다.');
        return true;
      } catch (e) {
        const msg = e instanceof Error ? e.message : '미소 메시지 전송에 실패했습니다.';
        setError(msg);
        notify(msg);
        return false;
      } finally {
        setBusyAction(null);
      }
    },
    [activeChatId, notify, refreshStatus],
  );

  const startEmulator = useCallback(async () => {
    setError(null);
    try {
      const res = await startMisoEmulator();
      if (!res.ok) {
        throw new Error(res.error ?? '가상폰을 켜지 못했습니다.');
      }
      notify(res.message ?? '가상폰을 켜는 중입니다. 잠시 후 「다시 확인」을 눌러 주세요.');
      window.setTimeout(() => void refreshStatus(), 3000);
      return true;
    } catch (e) {
      const msg = e instanceof Error ? e.message : '가상폰을 켜지 못했습니다.';
      setError(msg);
      notify(msg);
      return false;
    }
  }, [notify, refreshStatus]);

  const showPhone = useCallback(async () => {
    const phone = misoPhoneName(status);
    const res = await showMisoEmulatorWindow();
    notify(res.ok ? (res.message ?? `${phone} 화면을 열었습니다.`) : (res.error ?? `${phone} 화면을 열지 못했습니다.`));
    return res.ok;
  }, [notify, status]);

  const installLdPlayer = useCallback(async () => {
    setError(null);
    const res = await installMisoLdPlayer();
    if (!res.ok) {
      const msg = res.error ?? 'LD플레이어 설치를 시작하지 못했습니다.';
      setError(msg);
      notify(msg);
      return false;
    }
    notify(res.message ?? 'LD플레이어 설치 파일을 받는 중입니다. 설치 창이 뜨면 「설치」를 눌러 주세요.');
    window.setTimeout(() => void refreshStatus({ lite: true }), 1500);
    return true;
  }, [notify, refreshStatus]);

  const runLdSetup = useCallback(async () => {
    setError(null);
    const res = await runMisoLdPlayerSetup();
    if (!res.ok) {
      const msg = res.error ?? '자동 설정을 시작하지 못했습니다.';
      setError(msg);
      notify(msg);
      return false;
    }
    notify(res.message ?? '자동 설정을 시작했습니다. LD플레이어 창을 건드리지 말고 기다려 주세요.');
    window.setTimeout(() => void refreshStatus({ lite: true }), 1500);
    return true;
  }, [notify, refreshStatus]);

  /** LD플레이어 창 크기를 900×1600으로 맞추고 다시 켠다 — 사용자가 버튼을 눌렀을 때만 */
  const fixResolution = useCallback(async () => {
    setError(null);
    setFixingSize(true);
    notify('창 크기를 모바일(900×1600)로 맞추고 다시 켜는 중입니다. 1~2분 걸립니다.');
    try {
      const res = await fixMisoPhoneResolution();
      if (!res.ok) throw new Error(res.error ?? '창 크기를 바꾸지 못했습니다.');
      notify(res.message ?? '창 크기를 맞췄습니다.');
      window.setTimeout(() => void refreshStatus(), 2000);
      return true;
    } catch (e) {
      const msg = e instanceof Error ? e.message : '창 크기를 바꾸지 못했습니다.';
      setError(msg);
      notify(msg);
      return false;
    } finally {
      setFixingSize(false);
    }
  }, [notify, refreshStatus]);

  const openInstall = useCallback(async () => {
    setError(null);
    try {
      const res = await openMisoInstallScreen();
      if (!res.ok) throw new Error(res.error ?? '미소 설치 화면을 열지 못했습니다.');
      notify(res.message ?? '가상폰에서 미소 설치 화면을 열었습니다.');
      window.setTimeout(() => void refreshStatus(), 3000);
      return true;
    } catch (e) {
      const msg = e instanceof Error ? e.message : '미소 설치 화면을 열지 못했습니다.';
      setError(msg);
      notify(msg);
      return false;
    }
  }, [notify, refreshStatus]);

  const openPartnerApp = useCallback(async () => {
    setError(null);
    try {
      const res = await openMisoPartnerApp();
      if (!res.ok) throw new Error(res.error ?? '미소 앱을 열지 못했습니다.');
      notify(res.message ?? '가상폰에서 미소 앱을 열었습니다.');
      window.setTimeout(() => void refreshStatus(), 3000);
      return true;
    } catch (e) {
      const msg = e instanceof Error ? e.message : '미소 앱을 열지 못했습니다.';
      setError(msg);
      notify(msg);
      return false;
    }
  }, [notify, refreshStatus]);

  const busy = busyAction != null || fixingSize;
  const busyLabel = busyAction ? MISO_BUSY_LABELS[busyAction] : fixingSize ? '창 크기 맞추는 중…' : null;
  const bridgeUp = isMisoBridgeReachable(status);

  return {
    status,
    chatItems,
    activeChatId,
    bridgeUp,
    busy,
    busyAction,
    busyLabel,
    error,
    downloadUrl,
    refreshStatus,
    openMiso,
    loadMoreChats: () => openMiso(chatLimit + MISO_CHAT_PAGE),
    chatHasMore,
    extract,
    sendMessage,
    startEmulator,
    showPhone,
    fixResolution,
    installLdPlayer,
    runLdSetup,
    openInstall,
    openPartnerApp,
  };
}

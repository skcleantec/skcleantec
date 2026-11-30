import { useCallback, useEffect, useRef, useState } from 'react';
import type { MisoBridgeStatus, MisoChatListItem, MisoExtractPayload, MisoSendStep } from '@shared/misoBridge';
import { applyTelecrmSoomgoSplitLayout } from '../utils/crmSoomgoSplitLayout';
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
  restartMisoBridge,
  rebootMisoLdPlayer,
  installMisoLdPlayer,
  runMisoLdPlayerSetup,
  misoPhoneName,
  openMisoPartnerApp,
  sendMisoBridgeMessage,
  sendMisoSequence,
  arrangeMisoLayout,
  returnMisoToList,
  setMisoChatWatch,
  ackMisoChatAlerts,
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
  /** 0.7.0~ 연동 프로그램이 화면(목록/채팅방)을 알려 주면, 방이 바뀌는 걸 바로 알도록 자주 확인한다 */
  const roomWatch = Boolean(status?.room) && (stageNow === 'ready' || stageNow == null);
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
    }, setupActive ? 3000 : roomWatch ? 2500 : 12000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [misoBarOpen, pollEnabled, refreshStatus, setupActive, roomWatch]);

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
        // chatId 가 없으면 LD플레이어에 지금 열린 채팅방에서 읽는다(0.7.0~)
        const targetChatId = chatId?.trim() || '';
        if (!targetChatId && current.room && current.room.pageMode !== 'chat_room') {
          const msg = 'LD플레이어에서 미소 채팅방을 먼저 여세요.';
          setError(msg);
          notify(msg);
          return null;
        }
        const data = await extractMisoCurrentChat(targetChatId || null);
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
    [notify, onImport, operatingCompanyId, refreshStatus],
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
        const roomId = current.room?.pageMode === 'chat_room' ? current.room.chatId?.trim() || '' : '';
        const targetChatId = chatId?.trim() || roomId || activeChatId || '';
        if (!targetChatId) {
          const msg = 'LD플레이어에서 보낼 미소 채팅방을 먼저 여세요.';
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

  /** 글·사진 여러 개를 차례로 — 지금 열린 방(또는 chatId 방일 때만) */
  const sendSequence = useCallback(
    async (steps: MisoSendStep[], chatId?: string | null) => {
      setBusyAction('send');
      setError(null);
      try {
        const current = await refreshStatus();
        if (!isMisoBridgeReachable(current)) throw new Error(MISO_BRIDGE_NOT_RUNNING_MESSAGE);
        const roomId = current.room?.pageMode === 'chat_room' ? current.room.chatId?.trim() || '' : '';
        const target = chatId?.trim() || roomId;
        if (!target) throw new Error('LD플레이어에서 보낼 미소 채팅방을 먼저 여세요.');
        const res = await sendMisoSequence(steps, target);
        if (!res.ok) {
          const done = typeof res.sent === 'number' && res.sent > 0 ? ` (${res.sent}개는 보냄)` : '';
          throw new Error(`${misoBridgeUserMessage(res.code, res.error ?? '미소 메시지 전송에 실패했습니다.')}${done}`);
        }
        notify(`미소 채팅에 ${res.sent ?? steps.length}개를 보냈습니다.`);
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
    [notify, refreshStatus],
  );

  // 새 메시지 감지(숨고 알림함처럼): 바가 열려 있고 화면 감지를 지원하면 감시를 켠다
  const watchOnRef = useRef(false);
  useEffect(() => {
    const want = misoBarOpen && roomWatch;
    if (want && !watchOnRef.current) {
      watchOnRef.current = true;
      void setMisoChatWatch(true, 20);
    }
    if (!want) watchOnRef.current = false;
  }, [misoBarOpen, roomWatch]);
  const chatAlerts = status?.chatAlerts ?? [];
  const ackAlerts = useCallback(
    async (chatIds?: string[]) => {
      const ids = chatIds ?? (status?.chatAlerts ?? []).map((a) => a.chatId);
      if (ids.length === 0) return;
      await ackMisoChatAlerts(ids);
      void refreshStatus({ lite: true });
    },
    [refreshStatus, status?.chatAlerts],
  );

  /** LD플레이어를 CRM 오른쪽에 붙인다(숨고 창처럼) */
  const arrange = useCallback(
    async (options?: { resizeCrm?: boolean; quiet?: boolean }) => {
      let failed: string | null = null;
      await applyTelecrmSoomgoSplitLayout(
        async (screen) => {
          const res = await arrangeMisoLayout(screen);
          if (!res.ok) failed = res.error ?? '창을 옮기지 못했습니다.';
        },
        { resizeCrm: options?.resizeCrm },
      );
      if (failed && !options?.quiet) notify(failed);
      return !failed;
    },
    [notify],
  );

  /** 미소 채팅 목록으로 나오기(저장 뒤 다음 고객으로) */
  const returnToList = useCallback(async () => {
    const res = await returnMisoToList();
    if (!res.ok && res.code !== 'NOT_FOUND') {
      const msg = res.error ?? '채팅 목록으로 나오지 못했습니다.';
      notify(msg);
    }
    window.setTimeout(() => void refreshStatus({ lite: true }), 800);
    return res.ok;
  }, [notify, refreshStatus]);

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

  const restartBridge = useCallback(async () => {
    setError(null);
    notify('미소 연동 프로그램을 다시 시작합니다. LD플레이어는 그대로 둡니다.');
    const res = await restartMisoBridge();
    if (!res.ok) {
      const msg = res.error ?? '연동 프로그램을 다시 시작하지 못했습니다.';
      setError(msg);
      notify(msg);
      return false;
    }
    window.setTimeout(() => void refreshStatus(), 8000);
    return true;
  }, [notify, refreshStatus]);

  const rebootPhone = useCallback(async () => {
    setError(null);
    notify('LD플레이어를 다시 켜는 중입니다. 미소 채팅 목록까지 1~2분 걸립니다.');
    const res = await rebootMisoLdPlayer();
    if (!res.ok) {
      const msg = res.error ?? 'LD플레이어를 다시 켜지 못했습니다.';
      setError(msg);
      notify(msg);
      return false;
    }
    window.setTimeout(() => void refreshStatus(), 3000);
    return true;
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
    sendSequence,
    arrange,
    returnToList,
    room: status?.room ?? null,
    chatAlerts,
    ackAlerts,
    fixResolution,
    restartBridge,
    rebootPhone,
    installLdPlayer,
    runLdSetup,
    openInstall,
    openPartnerApp,
  };
}

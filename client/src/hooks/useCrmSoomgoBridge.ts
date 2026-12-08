import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  SoomgoExtractedChat,
  SoomgoBridgeStatus,
  SoomgoBridgeManifest,
  SoomgoChatAlert,
  SoomgoChatListSnapshotRow,
} from '@shared/soomgoBridge';
import { getToken } from '../stores/auth';
import { setSoomgoExtensionBrand, soomgoExtRequest } from '../api/soomgoExtension';
import { fetchTelecrmSoomgoMessagePresets, SOOMGO_PRESETS_CHANGED_EVENT } from '../api/telecrmSoomgoMessagePresets';
import { fetchTelecrmSoomgoCredentials } from '../api/telecrmSoomgo';
import type { SoomgoBusyAction } from '../api/soomgoBridge';
import {
  getSoomgoTransport,
  ackSoomgoPendingCall,
  ackSoomgoChatAlerts,
  arrangeSoomgoBridgeLayout,
  extractSoomgoCallNumber,
  extractSoomgoCurrentChat,
  fetchSoomgoBridgeStatus,
  isSoomgoBridgeChatAlertsSupported,
  isSoomgoBridgeOutdated,
  isSoomgoBridgeReachable,
  isSoomgoAppUpdateAvailable,
  isSoomgoBridgeAppAtLatest,
  isSoomgoBridgeUseBlocked,
  installSoomgoBridgeFromCrmManifest,
  loginSoomgoBridge,
  openSoomgoBridgeInstaller,
  openSoomgoCallModal,
  openSoomgoChatByNickname,
  openSoomgoChatRoom,
  openSoomgoChats,
  requestSoomgoBridgeRestart,
  SOOMGO_BRIDGE_NOT_RUNNING_MESSAGE,
  SOOMGO_BRIDGE_OUTDATED_MESSAGE,
  SOOMGO_BUSY_LABELS,
  soomgoBridgeOutdatedMessage,
  soomgoBridgeSoftUpdateMessage,
  startSoomgoBridge,
  watchSoomgoCallButton,
  syncSoomgoWatchChatIds,
  watchSoomgoChatList,
} from '../api/soomgoBridge';
import {
  arrangeCrmPopupLeftHalf,
  applyTelecrmSoomgoSplitLayout,
  readSoomgoSplitBoundsAfterCrmResize,
} from '../utils/crmSoomgoSplitLayout';
import { telecrmDispatchNotice, telecrmPrefillPhone } from '../utils/telecrmNativeBridge';
import { captureSoomgoQuickSchedule } from '../utils/crmQuickScheduleCapture';

export function useCrmSoomgoBridge({
  onImport,
  onImportPhone,
  onDispatchNotice,
  onImportNotice,
  onChatAlerts,
  onChatListSnapshot,
  pollEnabled = true,
  isPopup = false,
  bridgeManifest = null,
  operatingCompanyId = null,
  refreshManifest,
  soomgoBarOpen = false,
  brandName = null,
  marketerName = null,
  soomgoAlertDrawerOpen = false,
  inboxWatchChatIds = [],
  intakeRoomWatch = false,
}: {
  onImport: (data: SoomgoExtractedChat) => void;
  onImportPhone?: (phone: string) => void;
  onDispatchNotice?: (message: string) => void;
  onImportNotice?: (data: SoomgoExtractedChat) => void;
  onChatAlerts?: (alerts: SoomgoChatAlert[]) => void;
  /** 채팅 목록 live 스캔 — 미읽음 해소 reconcile */
  onChatListSnapshot?: (rows: SoomgoChatListSnapshotRow[]) => void;
  pollEnabled?: boolean;
  isPopup?: boolean;
  bridgeManifest?: SoomgoBridgeManifest | null;
  operatingCompanyId?: string | null;
  refreshManifest?: () => Promise<SoomgoBridgeManifest | null>;
  /** 숨고 메시지 바 열림 (URL `soomgoBar=1`) — 레이아웃·폴링 연동용 */
  soomgoBarOpen?: boolean;
  /** 작업 브랜드 이름 — 크롬 확장 방식에서 브랜드별 숨고 로그인 안내에 쓴다 */
  brandName?: string | null;
  /** 숨고 창 「내 문구」의 {마케터명} */
  marketerName?: string | null;
  /** 알림함 드로어 열림 — 폴링 가속 */
  soomgoAlertDrawerOpen?: boolean;
  /** 대기(집중 감시) chatId — 브릿지 동기화 */
  inboxWatchChatIds?: string[];
  /** 접수란에 내용이 있음 — 채팅방일 때 목록으로 나갔는지 더 자주 확인 */
  intakeRoomWatch?: boolean;
}) {
  const [status, setStatus] = useState<SoomgoBridgeStatus | null>(null);
  const [preview, setPreview] = useState<SoomgoExtractedChat | null>(null);
  const [busyAction, setBusyAction] = useState<SoomgoBusyAction | null>(null);
  const [updateBusy, setUpdateBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const updateInFlightRef = useRef(false);
  const previewRef = useRef(preview);
  previewRef.current = preview;
  const busyActionRef = useRef(busyAction);
  busyActionRef.current = busyAction;
  const lastHandledCallAtRef = useRef<number | null>(null);
  const watchStartedRef = useRef(false);
  const chatWatchStartedRef = useRef(false);
  const watchBlockedRef = useRef(false);
  const outdatedNotifiedRef = useRef(false);
  const softUpdateNotifiedRef = useRef(false);
  const useBlockedRef = useRef(false);
  const soomgoAlertDrawerOpenRef = useRef(soomgoAlertDrawerOpen);
  soomgoAlertDrawerOpenRef.current = soomgoAlertDrawerOpen;
  const inboxWatchChatIdsRef = useRef(inboxWatchChatIds);
  inboxWatchChatIdsRef.current = inboxWatchChatIds;
  const intakeRoomWatchRef = useRef(intakeRoomWatch);
  intakeRoomWatchRef.current = intakeRoomWatch;
  const lastSyncedWatchKeyRef = useRef('');
  const notify = useCallback((msg: string) => onDispatchNotice?.(msg), [onDispatchNotice]);

  // 열 때 브랜드가 아직 안 정해졌으면(CRM 을 막 연 직후) 잠깐 기다리기 위해 최신 값을 둔다
  const operatingCompanyIdRef = useRef(operatingCompanyId);
  operatingCompanyIdRef.current = operatingCompanyId;
  const brandNameRef = useRef(brandName);
  brandNameRef.current = brandName;
  const prevOperatingCompanyIdRef = useRef(operatingCompanyId);
  useEffect(() => {
    if (prevOperatingCompanyIdRef.current === operatingCompanyId) return;
    prevOperatingCompanyIdRef.current = operatingCompanyId;
    watchStartedRef.current = false;
    chatWatchStartedRef.current = false;
    watchBlockedRef.current = false;
    setPreview(null);
    if (operatingCompanyId && getSoomgoTransport() !== 'extension') {
      notify('작업 브랜드가 변경되었습니다. 숨고 연동 시 해당 브랜드 계정으로 다시 로그인합니다.');
    }
  }, [notify, operatingCompanyId]);

  const applySplitLayout = useCallback(async () => {
    await applyTelecrmSoomgoSplitLayout(arrangeSoomgoBridgeLayout, { resizeCrm: isPopup });
  }, [isPopup]);

  // CRM 이 넘기는 콜백은 렌더마다 새로 만들어질 수 있다 — 상태 조회 함수가 매번 바뀌어 숨고 상태를 1초에 수백 번 묻던 문제를 막는다
  const onImportPhoneRef = useRef(onImportPhone);
  onImportPhoneRef.current = onImportPhone;
  const statusChatRef = useRef<{ chatId: string | null; nickname: string | null }>({ chatId: null, nickname: null });
  statusChatRef.current = { chatId: status?.chatId ?? null, nickname: status?.nickname ?? null };

  const applyCallPhone = useCallback(
    async (phone: string, nickname?: string | null) => {
      setPreview((prev) =>
        prev
          ? { ...prev, phone, safePhone: phone }
          : {
              chatId: statusChatRef.current.chatId,
              nickname: nickname ?? statusChatRef.current.nickname,
              phone,
              safePhone: phone,
              address: null,
              pyeong: null,
              memo: null,
              lastMessage: null,
              customerMessages: [],
            },
      );
      onImportPhoneRef.current?.(phone);
      const result = await telecrmPrefillPhone(phone, { customerMatch: 'new' });
      const notice = telecrmDispatchNotice(result, 'prefill');
      if (notice) notify(notice);
      notify('숨고 안심번호가 연락처에 입력되었습니다.');
    },
    [notify],
  );

  const handlePendingCall = useCallback(
    async (s: SoomgoBridgeStatus) => {
      const phone = s.pendingCallPhone?.trim();
      const at = s.pendingCallAt;
      if (!phone || at == null) return;
      if (lastHandledCallAtRef.current === at) return;
      lastHandledCallAtRef.current = at;
      try {
        await applyCallPhone(phone, s.nickname);
        await ackSoomgoPendingCall(at);
      } catch (e) {
        const msg = e instanceof Error ? e.message : '안심번호 연동에 실패했습니다.';
        notify(msg);
        lastHandledCallAtRef.current = null;
      }
    },
    [applyCallPhone, notify],
  );

  const handleChatAlerts = useCallback(
    async (alerts: SoomgoChatAlert[]) => {
      if (alerts.length === 0) return;
      onChatAlerts?.(alerts);
      try {
        await ackSoomgoChatAlerts(alerts.map((a) => a.id));
      } catch {
        /* 브릿지 재시도 시 중복 merge는 inbox id로 방지 */
      }
    },
    [onChatAlerts],
  );

  const refreshStatusInFlightRef = useRef<Promise<SoomgoBridgeStatus> | null>(null);

  const refreshStatus = useCallback(async (options?: { lite?: boolean }) => {
    if (refreshStatusInFlightRef.current) {
      return refreshStatusInFlightRef.current;
    }
    const run = (async () => {
      const s = await fetchSoomgoBridgeStatus(bridgeManifest, { lite: options?.lite });
      setStatus(s);
      const blocked = isSoomgoBridgeUseBlocked(s, bridgeManifest);
      const outdatedMsg = soomgoBridgeOutdatedMessage(s, bridgeManifest);
      if (!blocked) {
        if (useBlockedRef.current) {
          useBlockedRef.current = false;
          outdatedNotifiedRef.current = false;
          softUpdateNotifiedRef.current = false;
          watchBlockedRef.current = false;
          setError(null);
          notify('숨고 연동 업데이트가 반영되었습니다. 「채팅 열기」를 눌러 연결해 주세요.');
        } else {
          watchBlockedRef.current = false;
          outdatedNotifiedRef.current = false;
          setError((prev) =>
            prev && (prev.includes('API 업데이트') || prev === SOOMGO_BRIDGE_OUTDATED_MESSAGE || prev.includes('새 버전'))
              ? null
              : prev,
          );
        }
      }
      if (isSoomgoBridgeOutdated(s, bridgeManifest) && !outdatedNotifiedRef.current) {
        const needsInstall = !isSoomgoBridgeAppAtLatest(s, bridgeManifest);
        outdatedNotifiedRef.current = true;
        softUpdateNotifiedRef.current = true;
        if (needsInstall) {
          useBlockedRef.current = true;
          watchBlockedRef.current = true;
          setError(outdatedMsg);
          notify(outdatedMsg);
        }
      } else if (
        isSoomgoAppUpdateAvailable(s, bridgeManifest) &&
        !softUpdateNotifiedRef.current &&
        !isSoomgoBridgeOutdated(s, bridgeManifest)
      ) {
        softUpdateNotifiedRef.current = true;
        const softMsg = soomgoBridgeSoftUpdateMessage(s, bridgeManifest);
        if (softMsg) notify(softMsg);
      }
      if (s.pendingCallPhone && s.pendingCallAt != null && !blocked) {
        void handlePendingCall(s);
      }
      if (s.chatAlerts?.length && isSoomgoBridgeChatAlertsSupported(s) && !blocked) {
        void handleChatAlerts(s.chatAlerts);
      }
      if (!options?.lite && s.chatInbox?.length && isSoomgoBridgeChatAlertsSupported(s) && !blocked) {
        onChatAlerts?.(s.chatInbox);
      }
      if (!options?.lite && s.chatListSnapshot?.length && isSoomgoBridgeChatAlertsSupported(s) && !blocked) {
        onChatListSnapshot?.(s.chatListSnapshot);
      }
      return s;
    })();
    refreshStatusInFlightRef.current = run;
    try {
      return await run;
    } finally {
      if (refreshStatusInFlightRef.current === run) {
        refreshStatusInFlightRef.current = null;
      }
    }
  }, [bridgeManifest, handleChatAlerts, handlePendingCall, notify, onChatAlerts, onChatListSnapshot]);

  const ensureChatWatch = useCallback(
    async (s: SoomgoBridgeStatus) => {
      if (
        !s.loggedIn ||
        chatWatchStartedRef.current ||
        watchBlockedRef.current ||
        isSoomgoBridgeUseBlocked(s, bridgeManifest) ||
        !isSoomgoBridgeChatAlertsSupported(s)
      ) {
        return;
      }
      try {
        await watchSoomgoChatList();
        chatWatchStartedRef.current = true;
      } catch {
        chatWatchStartedRef.current = true;
      }
    },
    [bridgeManifest],
  );

  const ensureCallWatch = useCallback(
    async (s: SoomgoBridgeStatus) => {
      if (
        !s.inChatRoom ||
        watchStartedRef.current ||
        watchBlockedRef.current ||
        isSoomgoBridgeUseBlocked(s, bridgeManifest)
      ) {
        return;
      }
      try {
        await watchSoomgoCallButton();
        watchStartedRef.current = true;
      } catch (e) {
        watchStartedRef.current = true;
        watchBlockedRef.current = true;
        const msg = e instanceof Error ? e.message : '';
        if (msg === SOOMGO_BRIDGE_OUTDATED_MESSAGE && !outdatedNotifiedRef.current) {
          outdatedNotifiedRef.current = true;
          setError(msg);
          notify(msg);
        }
      }
    },
    [bridgeManifest, notify],
  );

  // 주기 조회는 한 줄기만 돈다 — 함수가 새로 만들어져도 다시 시작하지 않고 최신 함수를 ref 로 부른다
  const pollFnsRef = useRef({ refreshStatus, ensureCallWatch, ensureChatWatch, bridgeManifest });
  pollFnsRef.current = { refreshStatus, ensureCallWatch, ensureChatWatch, bridgeManifest };
  useEffect(() => {
    if (!pollEnabled) return;
    let cancelled = false;
    let timer: ReturnType<typeof window.setTimeout> | undefined;
    let failStreak = 0;
    const poll = async () => {
      if (cancelled) return;
      const busy = busyActionRef.current;
      if (busy === 'extract' || busy === 'call' || busy === 'open' || busy === 'stale-cleanup') {
        timer = window.setTimeout(poll, 6000);
        return;
      }
      const { refreshStatus, ensureCallWatch, ensureChatWatch, bridgeManifest } = pollFnsRef.current;
      let s: SoomgoBridgeStatus;
      try {
        s = await refreshStatus({ lite: true });
      } catch {
        if (!cancelled) timer = window.setTimeout(poll, 12000);
        return;
      }
      if (cancelled) return;
      if (!s.bridgeRunning) failStreak = Math.min(failStreak + 1, 6);
      else failStreak = 0;
      if (s.inChatRoom && s.bridgeRunning && !isSoomgoBridgeUseBlocked(s, bridgeManifest) && !watchBlockedRef.current) {
        void ensureCallWatch(s);
      } else if (!s.inChatRoom) {
        watchStartedRef.current = false;
      }
      if (s.loggedIn && s.bridgeRunning && !isSoomgoBridgeUseBlocked(s, bridgeManifest)) {
        void ensureChatWatch(s);
      }
      const fastPoll =
        soomgoAlertDrawerOpenRef.current ||
        inboxWatchChatIdsRef.current.length > 0 ||
        busy === 'open';
      const inRoom = Boolean(s.inChatRoom) || s.pageMode === 'chat_room';
      const watchLeave = intakeRoomWatchRef.current && inRoom && s.bridgeRunning;
      const baseInterval = watchLeave
        ? 2500
        : fastPoll
          ? 2200
          : busy === 'open'
            ? 5000
            : s.bridgeRunning
              ? 5000
              : 12000;
      const interval = failStreak > 0 ? Math.min(60_000, baseInterval * 2 ** failStreak) : baseInterval;
      timer = window.setTimeout(poll, interval);
    };
    void poll();
    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
    };
  }, [pollEnabled]);

  useEffect(() => {
    if (!pollEnabled) return;
    const ids = [...inboxWatchChatIds].sort().join(',');
    if (ids === lastSyncedWatchKeyRef.current) return;
    lastSyncedWatchKeyRef.current = ids;
    if (!status?.bridgeRunning) return;
    void syncSoomgoWatchChatIds(inboxWatchChatIds).catch(() => {
      /* 브릿지 미실행·구버전 */
    });
  }, [inboxWatchChatIds, pollEnabled, status?.bridgeRunning]);

  const openSoomgo = useCallback(async () => {
    setBusyAction('open');
    setError(null);
    try {
      const current = await refreshStatus();
      if (!isSoomgoBridgeReachable(current)) {
        throw new Error(SOOMGO_BRIDGE_NOT_RUNNING_MESSAGE);
      }
      if (isSoomgoBridgeUseBlocked(current, bridgeManifest)) {
        if (
          isSoomgoBridgeAppAtLatest(current, bridgeManifest) &&
          !isSoomgoBridgeOutdated(current, bridgeManifest)
        ) {
          /* stale installing 등 — 숨고 연동 계속 */
        } else {
        const outdatedMsg = soomgoBridgeOutdatedMessage(current, bridgeManifest);
        let manifest = bridgeManifest;
        if (refreshManifest) {
          manifest = (await refreshManifest()) ?? manifest;
        }
        const via = await installSoomgoBridgeFromCrmManifest('install', manifest, current);
        if (via === 'browser') {
          const latest = manifest?.latestVersion?.trim();
          notify(
            latest
              ? `v${latest} 설치 파일을 열었습니다. 설치 후 「청소비서 숨고 연동」을 다시 실행해 주세요.`
              : '설치 파일을 열었습니다. 설치 후 프로그램을 다시 실행해 주세요.',
          );
        }
        throw new Error(outdatedMsg);
        }
      }
      if (isPopup) arrangeCrmPopupLeftHalf();
      await new Promise((resolve) => window.setTimeout(resolve, 80));
      const screen = readSoomgoSplitBoundsAfterCrmResize();
      const token = getToken();
      if (!token) throw new Error('로그인이 필요합니다.');
      const viaExtension = getSoomgoTransport() === 'extension';
      // 크롬 확장 방식은 작업 브랜드로 숨고 계정을 고른다 — CRM 을 막 열어 브랜드를 아직 불러오는 중이면 최대 8초 기다린다
      let brandId = operatingCompanyId;
      if (viaExtension && !brandId) {
        for (let i = 0; i < 40 && !operatingCompanyIdRef.current; i++) {
          await new Promise((r) => window.setTimeout(r, 200));
        }
        brandId = operatingCompanyIdRef.current;
      }
      const [, creds] = await Promise.all([
        startSoomgoBridge(screen),
        // 크롬 확장 방식도 숨고 연동 프로그램처럼 브랜드별 숨고 계정으로 로그인한다(보관 로그인이 없거나 안 살아날 때)
        viaExtension
          ? fetchTelecrmSoomgoCredentials(token, brandId).catch(() => ({
              email: '',
              password: '',
              loginMode: 'email' as const,
            }))
          : fetchTelecrmSoomgoCredentials(token, operatingCompanyId),
      ]);
      if (viaExtension) {
        setSoomgoExtensionBrand(brandId, brandNameRef.current ?? brandName ?? null);
        if (creds.loginMode === 'kakao') {
          notify('카카오 로그인 브랜드입니다. 숨고 창에서 로그인이 필요하면 「카카오로 시작하기」를 직접 눌러 주세요.');
        }
        const loginRes = await loginSoomgoBridge(creds.email, creds.password, creds.loginMode);
        if (loginRes.soomgoAccountMismatch) {
          notify(
            `숨고 창의 계정(${loginRes.soomgoAccount ?? '?'})이 이 브랜드에서 쓰던 계정(${loginRes.soomgoExpectedAccount ?? '?'})과 다릅니다. 숨고 창의 계정을 확인해 주세요.`,
          );
        }
        if (!loginRes.loggedIn) {
          await applySplitLayout();
          await refreshStatus();
          notify(loginRes.lastError ?? '숨고 창에서 로그인해 주세요.');
          return false;
        }
        if (loginRes.switchedAccount) notify(`${brandName ?? '작업 브랜드'} 숨고 계정으로 바꿨습니다.`);
        const pre = await refreshStatus({ lite: true });
        await openSoomgoChats(screen, { preserveRoom: Boolean(pre.inChatRoom) });
        await applySplitLayout();
        await refreshStatus();
        return true;
      }
      if (creds.loginMode === 'kakao') {
        notify(
          'Chrome 숨고 로그인 화면에서 「카카오로 시작하기」를 직접 누르고 카카오 로그인을 완료해 주세요. 최대 3분 대기합니다.',
        );
      }
      const loginRes = await loginSoomgoBridge(creds.email, creds.password, creds.loginMode);
      if (!loginRes.loggedIn) throw new Error(loginRes.lastError ?? '숨고 로그인에 실패했습니다.');
      if (loginRes.switchedAccount) {
        notify('작업 브랜드 숨고 계정으로 다시 로그인했습니다.');
      } else if (loginRes.reusedSession) {
        notify('저장된 숨고 세션으로 연결했습니다.');
      }
      const preOpen = await refreshStatus({ lite: true });
      await openSoomgoChats(screen, { preserveRoom: Boolean(preOpen.inChatRoom) });
      await applySplitLayout();
      const finalStatus = await refreshStatus();
      await ensureChatWatch(finalStatus);
      if (finalStatus.inChatRoom) {
        await ensureCallWatch(finalStatus);
        notify('숨고 채팅방이 연결되었습니다. 「정보 갖고오기」로 고객 정보·안심번호를 한 번에 가져올 수 있습니다.');
      } else if (finalStatus.onChatList) {
        notify('숨고 채팅 목록이 열렸습니다. 고객 채팅방을 연 뒤 왼쪽 도구를 사용하세요.');
      } else if (finalStatus.onRequestsPage) {
        notify('받은요청 화면에서 채팅으로 이동 중입니다. 채팅방을 연 뒤 다시 시도해 주세요.');
      } else {
        notify('숨고 Chrome 창이 열렸습니다. 채팅방을 연 뒤 왼쪽 도구를 사용하세요.');
      }
      return true;
    } catch (e) {
      const msg = e instanceof Error ? e.message : '숨고 연동에 실패했습니다.';
      setError(msg);
      notify(msg);
      return false;
    } finally {
      setBusyAction(null);
    }
  }, [applySplitLayout, brandName, bridgeManifest, ensureCallWatch, ensureChatWatch, isPopup, notify, operatingCompanyId, refreshManifest, refreshStatus]);

  // 크롬 확장 방식 — 작업 브랜드를 바꾸면 숨고 창도 그 브랜드 숨고 계정으로 저절로 바꾼다
  useEffect(() => {
    setSoomgoExtensionBrand(operatingCompanyId, brandName);
  }, [operatingCompanyId, brandName]);
  // 크롬 확장 방식 — 숨고 창 입력칸 위 「내 문구」 줄에 쓸 문구(숨고 프리셋)를 확장에 넘긴다
  const viaExtensionNow = Boolean(status?.viaExtension);
  // 문구를 고치면(설정·숨고 메시지 편집) 바로, 그 밖에는 1분마다·CRM 창으로 돌아올 때 다시 넘긴다
  const [phrasesVersion, setPhrasesVersion] = useState(0);
  useEffect(() => {
    if (!soomgoBarOpen || !viaExtensionNow) return;
    const bump = () => setPhrasesVersion((n) => n + 1);
    const onVis = () => {
      if (document.visibilityState === 'visible') bump();
    };
    window.addEventListener(SOOMGO_PRESETS_CHANGED_EVENT, bump);
    window.addEventListener('focus', bump);
    document.addEventListener('visibilitychange', onVis);
    const t = window.setInterval(bump, 60_000);
    return () => {
      window.removeEventListener(SOOMGO_PRESETS_CHANGED_EVENT, bump);
      window.removeEventListener('focus', bump);
      document.removeEventListener('visibilitychange', onVis);
      window.clearInterval(t);
    };
  }, [soomgoBarOpen, viaExtensionNow]);
  useEffect(() => {
    if (!soomgoBarOpen || !viaExtensionNow) return;
    const token = getToken();
    if (!token) return;
    let dead = false;
    void fetchTelecrmSoomgoMessagePresets(token, { scope: 'work' })
      .then(({ presets }) => {
        if (dead) return;
        const items = presets
          .filter((p) => p.isActive && !p.triggerKind)
          .map((p) => ({
            id: p.id,
            label: p.label,
            text: p.steps
              .filter((st): st is Extract<typeof st, { type: 'text' }> => st.type === 'text')
              .map((st) => st.text)
              .join('\n\n'),
            imageCount: p.steps.reduce((n, st) => n + (st.type === 'images' ? st.urls.length : 0), 0),
            steps: p.steps,
          }));
        void soomgoExtRequest('setPhrases', { items, marketerName: marketerName ?? '' }, 10000);
      })
      .catch(() => {
        /* 문구 줄은 못 띄워도 일은 계속 */
      });
    return () => {
      dead = true;
    };
  }, [soomgoBarOpen, viaExtensionNow, operatingCompanyId, phrasesVersion, marketerName]);

  const autoBrandRef = useRef(operatingCompanyId);
  useEffect(() => {
    if (autoBrandRef.current === operatingCompanyId) return;
    autoBrandRef.current = operatingCompanyId;
    if (!soomgoBarOpen || !operatingCompanyId || getSoomgoTransport() !== 'extension') return;
    void openSoomgo();
  }, [operatingCompanyId, soomgoBarOpen, openSoomgo]);

  const returnToChatList = useCallback(async () => {
    setBusyAction('open');
    setError(null);
    try {
      const current = await refreshStatus({ lite: true });
      if (!isSoomgoBridgeReachable(current)) return false;
      if (isSoomgoBridgeUseBlocked(current, bridgeManifest)) return false;
      const screen = readSoomgoSplitBoundsAfterCrmResize();
      await openSoomgoChats(screen, { preserveRoom: false });
      await applySplitLayout();
      await refreshStatus();
      notify('숨고 채팅 목록으로 돌아갔습니다.');
      return true;
    } catch (e) {
      const msg = e instanceof Error ? e.message : '채팅 목록으로 돌아가지 못했습니다.';
      notify(msg);
      return false;
    } finally {
      setBusyAction(null);
    }
  }, [applySplitLayout, bridgeManifest, notify, refreshStatus]);

  const requestBridgeUpdate = useCallback(
    async (mode: 'prompt' | 'background' | 'install' = 'install') => {
      if (updateInFlightRef.current) {
        notify('업데이트 요청을 처리하는 중입니다…');
        return;
      }
      updateInFlightRef.current = true;
      setUpdateBusy(true);
      notify('숨고 연동 업데이트를 요청하는 중입니다…');

      try {
        let manifest = bridgeManifest;
        const hasManifestUrl =
          Boolean(manifest?.latestVersion?.trim()) && Boolean(manifest?.downloadUrl?.trim());
        if (refreshManifest) {
          const refreshed = await refreshManifest();
          if (refreshed) manifest = refreshed;
          else if (!hasManifestUrl) {
            throw new Error('설치 파일 URL을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.');
          }
        }
        const current = await fetchSoomgoBridgeStatus(manifest, { lite: true });
        setStatus(current);

        let via: 'browser' | 'bridge' | 'skipped';
        try {
          via = await installSoomgoBridgeFromCrmManifest(mode, manifest, current, { force: true });
        } catch (e) {
          if (openSoomgoBridgeInstaller(manifest)) {
            const latest = manifest?.latestVersion?.trim();
            notify(
              latest
                ? `브릿지에 연결하지 못해 v${latest} 설치 파일을 열었습니다. 설치 후 프로그램을 다시 실행해 주세요.`
                : '설치 파일을 열었습니다. 설치 후 프로그램을 다시 실행해 주세요.',
            );
          } else {
            const msg = e instanceof Error ? e.message : '업데이트 요청에 실패했습니다.';
            notify(msg);
            setError(msg);
          }
          return;
        }
        if (via === 'skipped') {
          notify('이미 최신 버전입니다.');
          return;
        }
        if (via === 'browser') {
          const latest = manifest?.latestVersion?.trim();
          notify(
            latest
              ? `v${latest} 설치 파일을 열었습니다. 다운로드·실행 후 「청소비서 숨고 연동」을 다시 켜 주세요.`
              : '설치 파일을 열었습니다. 설치 후 프로그램을 다시 실행해 주세요.',
          );
          return;
        }
        notify('업데이트를 시작했습니다. 트레이의 「청소비서 숨고 연동」에서 설치가 진행됩니다.');
        for (let i = 0; i < 24; i += 1) {
          await new Promise((r) => window.setTimeout(r, 2000));
          const s = await fetchSoomgoBridgeStatus(manifest, { lite: true });
          setStatus(s);
          if (s.updatePhase === 'downloading') {
            notify('업데이트 파일을 다운로드하는 중입니다…');
          } else if (s.updatePhase === 'installing') {
            notify('업데이트를 설치하는 중입니다. 프로그램이 잠시 재시작됩니다.');
            break;
          } else if (s.updatePhase === 'ready') {
            notify('업데이트 설치 준비가 완료되었습니다. 「지금 업데이트」를 다시 눌러 주세요.');
            break;
          } else if (
            isSoomgoBridgeAppAtLatest(s, manifest) &&
            !isSoomgoBridgeOutdated(s, manifest)
          ) {
            notify('숨고 연동 업데이트가 완료되었습니다.');
            break;
          }
        }
        await refreshStatus({ lite: true });
      } catch (e) {
        const msg = e instanceof Error ? e.message : '업데이트 요청에 실패했습니다.';
        notify(msg);
        setError(msg);
      } finally {
        updateInFlightRef.current = false;
        setUpdateBusy(false);
      }
    },
    [bridgeManifest, notify, refreshManifest, refreshStatus],
  );

  const openChatRoom = useCallback(
    async (chatId: string) => {
      setBusyAction('open');
      setError(null);
      try {
        const current = await refreshStatus({ lite: true });
        if (isSoomgoBridgeUseBlocked(current, bridgeManifest)) {
          throw new Error(soomgoBridgeOutdatedMessage(current, bridgeManifest));
        }
        notify('숨고 채팅방을 여는 중입니다…');
        await openSoomgoChatRoom(chatId);
        await refreshStatus();
        notify('숨고 채팅방을 열었습니다.');
        return true;
      } catch (e) {
        const msg = e instanceof Error ? e.message : '채팅방을 열지 못했습니다.';
        setError(msg);
        notify(msg);
        return false;
      } finally {
        setBusyAction(null);
      }
    },
    [bridgeManifest, notify, refreshStatus],
  );

  const openChatByNickname = useCallback(
    async (nickname: string, address?: string | null, customerName?: string | null) => {
      const query = nickname.trim();
      const customer = customerName?.trim() ?? '';
      if (query.length < 2 && customer.length < 2) return null;
      const label = query.length >= 2 ? query : customer;
      setBusyAction('open');
      setError(null);
      try {
        const current = await refreshStatus({ lite: true });
        if (!isSoomgoBridgeReachable(current)) {
          throw new Error(SOOMGO_BRIDGE_NOT_RUNNING_MESSAGE);
        }
        if (isSoomgoBridgeUseBlocked(current, bridgeManifest)) {
          throw new Error(soomgoBridgeOutdatedMessage(current, bridgeManifest));
        }
        notify(`숨고에서 「${label}」 채팅방을 찾는 중…`);
        const opened = await openSoomgoChatByNickname(
          query.length >= 2 ? query : customer,
          address,
          customer || null,
        );
        await refreshStatus();
        notify(`숨고 채팅방「${opened.nickname?.trim() || label}」으로 이동했습니다.`);
        return opened;
      } catch (e) {
        const msg = e instanceof Error ? e.message : '채팅방을 찾지 못했습니다.';
        setError(msg);
        notify(msg);
        return null;
      } finally {
        setBusyAction(null);
      }
    },
    [bridgeManifest, notify, refreshStatus],
  );

  const extract = useCallback(async () => {
    setBusyAction('extract');
    setError(null);
    try {
      const current = await refreshStatus({ lite: true });
      if (!isSoomgoBridgeReachable(current)) {
        throw new Error(SOOMGO_BRIDGE_NOT_RUNNING_MESSAGE);
      }
      if (isSoomgoBridgeUseBlocked(current, bridgeManifest)) {
        throw new Error(soomgoBridgeOutdatedMessage(current, bridgeManifest));
      }
      notify('숨고에서 고객 정보를 가져오는 중입니다. Chrome 창을 건드리지 마세요.');
      const data = await extractSoomgoCurrentChat();
      setPreview(data);
      onImport(data);
      captureSoomgoQuickSchedule(operatingCompanyId, data);
      if (data.phone?.trim()) {
        const result = await telecrmPrefillPhone(data.phone.trim(), { customerMatch: 'new' });
        const prefillNotice = telecrmDispatchNotice(result, 'prefill');
        if (prefillNotice) notify(prefillNotice);
      }
      onImportNotice?.(data);
      return data;
    } catch (e) {
      const msg = e instanceof Error ? e.message : '정보를 가져오지 못했습니다.';
      setError(msg);
      notify(msg);
      return null;
    } finally {
      setBusyAction(null);
    }
  }, [bridgeManifest, notify, onImport, onImportNotice, operatingCompanyId, refreshStatus]);

  const callFromChat = useCallback(async () => {
    setBusyAction('call');
    setError(null);
    try {
      notify('숨고 안심번호를 가져오는 중입니다. Chrome 창을 건드리지 마세요.');
      await openSoomgoCallModal();
      await new Promise((r) => window.setTimeout(r, 280));
      let phone: string | null = null;
      for (let i = 0; i < 3; i += 1) {
        try {
          phone = await extractSoomgoCallNumber();
          break;
        } catch {
          if (i < 2) await new Promise((r) => window.setTimeout(r, 250));
        }
      }
      if (!phone) throw new Error('안심번호가 없습니다. 채팅만 희망 고객일 수 있습니다.');
      await applyCallPhone(phone);
    } catch (e) {
      const msg = e instanceof Error ? e.message : '안심번호를 가져오지 못했습니다.';
      setError(msg);
      notify(msg);
    } finally {
      setBusyAction(null);
    }
  }, [applyCallPhone, notify]);

  const openChatRoomAndExtract = useCallback(
    async (chatId: string) => {
      setBusyAction('open');
      setError(null);
      try {
        let current = await refreshStatus({ lite: true });
        if (isSoomgoBridgeUseBlocked(current, bridgeManifest)) {
          throw new Error(soomgoBridgeOutdatedMessage(current, bridgeManifest));
        }
        if (!isSoomgoBridgeReachable(current)) {
          throw new Error(SOOMGO_BRIDGE_NOT_RUNNING_MESSAGE);
        }
        if (!current.loggedIn) {
          setBusyAction(null);
          const opened = await openSoomgo();
          if (!opened) {
            throw new Error('숨고 로그인 후 다시 시도해 주세요.');
          }
          current = (await refreshStatus({ lite: true })) ?? current;
        }
        setBusyAction('open');
        notify('숨고 채팅방을 여는 중입니다…');
        await openSoomgoChatRoom(chatId);
        let ready = false;
        for (let i = 0; i < 30; i += 1) {
          await new Promise((r) => window.setTimeout(r, 500));
          const s = await fetchSoomgoBridgeStatus(bridgeManifest, { lite: true });
          if (s.inChatRoom && s.chatId === chatId) {
            ready = true;
            break;
          }
        }
        if (!ready) {
          throw new Error('채팅방이 열리지 않았습니다. 숨고 창을 확인해 주세요.');
        }
        setBusyAction('extract');
        notify('숨고에서 고객 정보를 가져오는 중입니다. Chrome 창을 건드리지 마세요.');
        const data = await extractSoomgoCurrentChat();
        setPreview(data);
        onImport(data);
        captureSoomgoQuickSchedule(operatingCompanyId, data);
        if (data.phone?.trim()) {
          const result = await telecrmPrefillPhone(data.phone.trim(), { customerMatch: 'new' });
          const prefillNotice = telecrmDispatchNotice(result, 'prefill');
          if (prefillNotice) notify(prefillNotice);
        }
        onImportNotice?.(data);
        await refreshStatus();
        notify('숨고 채팅을 열고 고객 정보를 가져왔습니다.');
        return data;
      } catch (e) {
        const msg = e instanceof Error ? e.message : '채팅 열기·정보 가져오기에 실패했습니다.';
        setError(msg);
        notify(msg);
        return null;
      } finally {
        setBusyAction(null);
      }
    },
    [bridgeManifest, notify, onImport, onImportNotice, openSoomgo, operatingCompanyId, refreshStatus],
  );

  const restartBridge = useCallback(async () => {
    setBusyAction('open');
    setError(null);
    try {
      await requestSoomgoBridgeRestart('bridge');
      notify('숨고 연동 프로그램 재시작을 요청했습니다.');
      await new Promise((r) => window.setTimeout(r, 1200));
      await refreshStatus();
    } catch (e) {
      const msg = e instanceof Error ? e.message : '재시작 요청에 실패했습니다.';
      setError(msg);
      notify(msg);
    } finally {
      setBusyAction(null);
    }
  }, [notify, refreshStatus]);

  const bridgeUp = isSoomgoBridgeReachable(status);
  const busy = busyAction != null;
  const busyLabel = busyAction ? SOOMGO_BUSY_LABELS[busyAction] : null;

  return {
    status,
    preview,
    busy,
    busyAction,
    busyLabel,
    updateBusy,
    error,
    bridgeUp,
    refreshStatus,
    openSoomgo,
    extract,
    callFromChat,
    restartBridge,
    openChatRoom,
    openChatByNickname,
    openChatRoomAndExtract,
    returnToChatList,
    requestBridgeUpdate,
    chatAlertsSupported: isSoomgoBridgeChatAlertsSupported(status),
  };
}

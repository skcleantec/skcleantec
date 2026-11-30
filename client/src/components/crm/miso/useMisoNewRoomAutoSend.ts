/**
 * 미소 새 방 자동 메시지 — 새 고객이 요청을 올려 미소에 새 채팅방이 생기면,
 * 상담원이 미소 목록에서 대기 중일 때(idleOnList) 브랜드에 정한 문구를 그 방에 한 번 보낸다.
 * 상담원이 방 안에 있으면 보내지 않고 기다린다. 여러 PC·마케터가 같은 방에 두 번 보내지 않게 서버 기록·잠금을 쓴다.
 */
import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import type { MisoBridgeStatus, MisoChatAlert } from '@shared/misoBridge';
import { ackMisoChatAlerts, misoBridgeUserMessage, sendMisoSequence } from '../../../api/misoBridge';
import {
  claimMisoAutoMessage,
  fetchMisoAutoMessageSentChatIds,
  fetchMisoMessagePresets,
  fetchMisoNewRoomAutoMessage,
  logMisoAutoMessage,
  misoPresetToSendSteps,
  MisoApiError,
} from '../../../api/telecrmMisoMessagePresets';
import { getToken } from '../../../stores/auth';
import type { MisoSelfNav } from './useMisoRoomLeave';

const SETTING_REFRESH_MS = 60_000;
/** 잠금은 서버에서 5분 유지된다 — 내가 잡은 방은 그 안에 다시 잡지 않는다 */
const MY_CLAIM_MS = 4.5 * 60_000;

type AutoConfig = { presetId: string; label: string; steps: ReturnType<typeof misoPresetToSendSteps> } | null;

export type MisoAutoSendState = {
  /** 켜져 있고 보낼 문구가 있음 */
  active: boolean;
  /** 보낼 차례를 기다리는 새 방 */
  waiting: { chatId: string; title: string }[];
  /** 지금 보내는 방 */
  sendingTitle: string | null;
};


type SendOutcome = 'done' | 'retry';

/** 새 방 하나에 자동 메시지를 보낸다. 'retry' 면 다음에 다시(상담 중·잠시 오류) */
async function sendNewRoomAutoMessage(args: {
  alert: MisoChatAlert;
  cfg: NonNullable<AutoConfig>;
  brandId: string;
  myClaims: Map<string, number>;
  selfNavRef: MutableRefObject<MisoSelfNav | null>;
  setSendingTitle: (t: string | null) => void;
  notify: (msg: string) => void;
}): Promise<SendOutcome> {
  const { alert, cfg, brandId, myClaims, selfNavRef, setSendingTitle, notify } = args;
  const token = getToken();
  if (!token) return 'retry';
  const chatId = alert.chatId;
  const title = alert.title || '새 고객';
  const serviceSummary = alert.serviceSummary ?? '';
  const now = () => Date.now();

  // 1) 이미 누가 보냈나
  const sent = await fetchMisoAutoMessageSentChatIds(token, brandId, [chatId]).catch(() => null);
  if (sent == null) return 'retry';
  if (sent.has(chatId)) return 'done';

  // 2) 잠금 — 다른 사람이 잡았으면 그 사람이 보낸다
  const claimedAt = myClaims.get(chatId);
  if (!claimedAt || now() - claimedAt > MY_CLAIM_MS) {
    try {
      await claimMisoAutoMessage(token, brandId, chatId);
      myClaims.set(chatId, now());
    } catch (e) {
      return e instanceof MisoApiError && e.status === 409 ? 'done' : 'retry';
    }
  }

  // 3) 목록에서 그 방을 열어 보내고 목록으로 돌아온다
  setSendingTitle(title);
  selfNavRef.current = { until: now() + 90_000, kind: 'auto-send' };
  const res = await sendMisoSequence(cfg.steps, chatId, { fromList: true });
  selfNavRef.current = { until: now() + 5_000, kind: 'auto-send' };
  setSendingTitle(null);
  if (!res.ok && res.code === 'BUSY_IN_ROOM') return 'retry';

  const skipped = !res.ok && (res.code === 'NOT_ON_FIRST_SCREEN' || res.code === 'SAME_NAME');
  const reason = res.ok ? undefined : misoBridgeUserMessage(res.code, res.error);
  await logMisoAutoMessage(token, {
    operatingCompanyId: brandId,
    chatId,
    title,
    serviceSummary,
    presetId: cfg.presetId,
    result: res.ok ? 'sent' : skipped ? 'skipped' : 'failed',
    error: reason,
  }).catch(() => null);
  notify(
    res.ok
      ? `새 고객 「${title}」에게 자동 메시지 「${cfg.label}」를 보냈습니다.`
      : skipped
        ? `새 고객 「${title}」 자동 메시지를 건너뛰었습니다. ${reason}`
        : `새 고객 「${title}」 자동 메시지를 보내지 못했습니다. ${reason}`,
  );
  return 'done';
}

function newRoomAlerts(status: MisoBridgeStatus | null): MisoChatAlert[] {
  return (status?.chatAlerts ?? []).filter((a) => a.kind === 'new_room' && a.chatId);
}

export function useMisoNewRoomAutoSend({
  enabled,
  operatingCompanyId,
  status,
  busy,
  selfNavRef,
  refreshStatus,
  notify,
}: {
  /** 미소 바가 열려 있고 PC 화면일 때만 */
  enabled: boolean;
  operatingCompanyId: string | null;
  status: MisoBridgeStatus | null;
  /** 정보 갖고오기·보내기 등 다른 미소 작업 중 */
  busy: boolean;
  selfNavRef: MutableRefObject<MisoSelfNav | null>;
  refreshStatus: (options?: { lite?: boolean }) => Promise<MisoBridgeStatus>;
  notify: (msg: string) => void;
}): MisoAutoSendState {
  const [loaded, setLoaded] = useState<{ brandId: string; config: AutoConfig } | null>(null);
  const [sendingTitle, setSendingTitle] = useState<string | null>(null);
  const [done, setDone] = useState<ReadonlySet<string>>(() => new Set());
  const runningRef = useRef(false);
  const myClaimsRef = useRef<Map<string, number>>(new Map());

  // 브랜드 설정(켜짐·문구) 읽기 — 1분마다 다시 읽어 설정 변경을 따라간다
  useEffect(() => {
    if (!enabled || !operatingCompanyId) return;
    const token = getToken();
    if (!token) return;
    let alive = true;
    const load = async () => {
      try {
        const setting = await fetchMisoNewRoomAutoMessage(token, operatingCompanyId);
        if (!setting.enabled || !setting.presetId) {
          if (alive) setLoaded({ brandId: operatingCompanyId, config: null });
          return;
        }
        const presets = await fetchMisoMessagePresets(token, operatingCompanyId, { scope: 'work' });
        const preset = presets.find((p) => p.id === setting.presetId && p.isActive);
        const steps = preset ? misoPresetToSendSteps(preset.steps) : [];
        if (alive)
          setLoaded({
            brandId: operatingCompanyId,
            config: preset && steps.length ? { presetId: preset.id, label: preset.label, steps } : null,
          });
      } catch {
        /* 다음 주기에 다시 */
      }
    };
    void load();
    const timer = window.setInterval(() => void load(), SETTING_REFRESH_MS);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [enabled, operatingCompanyId]);

  // 브랜드를 바꾸면 그 브랜드 설정을 다시 읽을 때까지 보내지 않는다
  const config = enabled && loaded && loaded.brandId === operatingCompanyId ? loaded.config : null;
  const pending = config ? newRoomAlerts(status).filter((a) => !done.has(a.chatId)) : [];

  const idle = Boolean(status?.bridgeRunning && status.idleOnList);
  const nextAlert = pending[0] ?? null;

  useEffect(() => {
    if (!enabled || !config || !operatingCompanyId || !idle || busy || !nextAlert || runningRef.current) return;
    runningRef.current = true;
    const alert = nextAlert;
    void sendNewRoomAutoMessage({
      alert,
      cfg: config,
      brandId: operatingCompanyId,
      myClaims: myClaimsRef.current,
      selfNavRef,
      setSendingTitle,
      notify,
    })
      .then((outcome) => {
        if (outcome !== 'done') return;
        setDone((prev) => new Set(prev).add(alert.chatId));
        void ackMisoChatAlerts([alert.chatId]);
      })
      .finally(() => {
        runningRef.current = false;
        void refreshStatus({ lite: true });
      });
  }, [enabled, config, operatingCompanyId, idle, busy, nextAlert, selfNavRef, notify, refreshStatus]);

  return {
    active: Boolean(enabled && config),
    waiting: pending.map((a) => ({ chatId: a.chatId, title: a.title || '새 고객' })),
    sendingTitle,
  };
}

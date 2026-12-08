/**
 * 미소 새 방 자동 메시지(크롬 확장 방식) — 미소 창 목록에 처음 보는 고객의 견적 문의가 올라오면,
 * 상담원이 목록에 있고(방을 열지 않았고) 접수란이 비어 있을 때, 브랜드에 정한 문구를 그 방에 한 번 보낸다.
 * 여러 PC·마케터가 같은 방에 두 번 보내지 않게 서버 기록·잠금(5분)을 쓴다.
 * 방을 열고 보내는 동안에는 CRM 의 자동 정보 갖고오기·저장 질문이 끼지 않게 pauseRef 를 켠다.
 */
import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import {
  claimMisoAutoMessage,
  fetchMisoAutoMessageSentChatIds,
  fetchMisoMessagePresets,
  fetchMisoNewRoomAutoMessage,
  logMisoAutoMessage,
  misoPresetToSendSteps,
  MisoApiError,
} from '../../../api/telecrmMisoMessagePresets';
import { misoWebBackToList, misoWebOpenRoom, misoWebSendSteps } from '../../../api/misoWeb';
import type { MisoWebAlert } from '../../../hooks/useMisoWebAlerts';
import { getToken } from '../../../stores/auth';

const SETTING_REFRESH_MS = 60_000;
const MY_CLAIM_MS = 4.5 * 60_000;
/** 같은 방을 너무 자주 다시 시도하지 않게 */
const RETRY_GAP_MS = 60_000;

type AutoConfig = { presetId: string; label: string; steps: ReturnType<typeof misoPresetToSendSteps> } | null;

export type MisoWebAutoSendState = {
  active: boolean;
  waiting: number;
  sendingTitle: string | null;
};

type Outcome = 'done' | 'retry';

async function sendOne(args: {
  alert: MisoWebAlert;
  cfg: NonNullable<AutoConfig>;
  brandId: string;
  myClaims: Map<string, number>;
  pauseRef: MutableRefObject<boolean>;
  setSendingTitle: (t: string | null) => void;
  notify: (msg: string) => void;
}): Promise<Outcome> {
  const { alert, cfg, brandId, myClaims, pauseRef, setSendingTitle, notify } = args;
  const token = getToken();
  if (!token) return 'retry';
  const chatId = alert.customerId;
  const title = alert.title || '새 고객';

  // 1) 이미 누가 보냈나
  const sent = await fetchMisoAutoMessageSentChatIds(token, brandId, [chatId]).catch(() => null);
  if (sent == null) return 'retry';
  if (sent.has(chatId)) return 'done';

  // 2) 잠금 — 다른 사람이 잡았으면 그 사람이 보낸다
  const claimedAt = myClaims.get(chatId);
  if (!claimedAt || Date.now() - claimedAt > MY_CLAIM_MS) {
    try {
      await claimMisoAutoMessage(token, brandId, chatId);
      myClaims.set(chatId, Date.now());
    } catch (e) {
      return e instanceof MisoApiError && e.status === 409 ? 'done' : 'retry';
    }
  }

  // 3) 그 방을 열어 보내고 목록으로 돌아온다
  setSendingTitle(title);
  pauseRef.current = true;
  let result: { ok: boolean; error?: string; skipped?: boolean };
  try {
    const opened = await misoWebOpenRoom(chatId);
    const openedId = opened.ok ? (opened as { room?: { customerId?: string } }).room?.customerId : null;
    if (!opened.ok || openedId !== chatId) {
      result = { ok: false, skipped: true, error: opened.ok ? '다른 방이 열려 보내지 않았습니다.' : opened.error ?? '방을 열지 못했습니다.' };
    } else {
      const res = await misoWebSendSteps(chatId, cfg.steps);
      result = res.ok ? { ok: true } : { ok: false, error: res.error ?? '보내지 못했습니다.' };
    }
  } finally {
    await misoWebBackToList().catch(() => null);
    // 목록으로 돌아온 방 바뀜 알림이 지나간 뒤에 다시 켠다
    await new Promise((r) => window.setTimeout(r, 1500));
    pauseRef.current = false;
    setSendingTitle(null);
  }

  await logMisoAutoMessage(token, {
    operatingCompanyId: brandId,
    chatId,
    title,
    serviceSummary: alert.preview ?? '',
    presetId: cfg.presetId,
    result: result.ok ? 'sent' : result.skipped ? 'skipped' : 'failed',
    error: result.error,
  }).catch(() => null);
  notify(
    result.ok
      ? `새 고객 「${title}」에게 자동 메시지 「${cfg.label}」를 보냈습니다.`
      : `새 고객 「${title}」 자동 메시지를 보내지 못했습니다. ${result.error ?? ''}`.trim(),
  );
  return 'done';
}

export function useMisoWebNewRoomAutoSend({
  enabled,
  operatingCompanyId,
  alerts,
  idle,
  pauseRef,
  notify,
}: {
  /** 미소 웹 모드(PC·크롬 확장)일 때만 */
  enabled: boolean;
  operatingCompanyId: string | null;
  alerts: MisoWebAlert[];
  /** 상담원이 미소 목록에 있고(방 없음) 다른 미소 작업·저장 질문이 없고 접수란이 비었을 때 */
  idle: boolean;
  /** 자동으로 방을 여는 동안 자동 정보 갖고오기·저장 질문을 쉬게 하는 표시 */
  pauseRef: MutableRefObject<boolean>;
  notify: (msg: string) => void;
}): MisoWebAutoSendState {
  const [loaded, setLoaded] = useState<{ brandId: string; config: AutoConfig } | null>(null);
  const [sendingTitle, setSendingTitle] = useState<string | null>(null);
  const [done, setDone] = useState<ReadonlySet<string>>(() => new Set());
  const [retryAt, setRetryAt] = useState<ReadonlyMap<string, number>>(() => new Map());
  const [nowMs, setNowMs] = useState(() => Date.now());
  const runningRef = useRef(false);
  const myClaimsRef = useRef<Map<string, number>>(new Map());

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

  // 다시 시도 시각이 지나면 다시 본다
  useEffect(() => {
    if (retryAt.size === 0) return;
    const t = window.setInterval(() => setNowMs(Date.now()), 15_000);
    return () => window.clearInterval(t);
  }, [retryAt]);

  const config = enabled && loaded && loaded.brandId === operatingCompanyId ? loaded.config : null;
  const pending = config
    ? alerts.filter(
        (a) => a.kind === 'new_inquiry' && !done.has(a.customerId) && (retryAt.get(a.customerId) ?? 0) <= nowMs,
      )
    : [];
  const nextAlert = pending[0] ?? null;

  useEffect(() => {
    if (!enabled || !config || !operatingCompanyId || !idle || !nextAlert || runningRef.current) return;
    runningRef.current = true;
    const alert = nextAlert;
    void sendOne({
      alert,
      cfg: config,
      brandId: operatingCompanyId,
      myClaims: myClaimsRef.current,
      pauseRef,
      setSendingTitle,
      notify,
    })
      .then((outcome) => {
        if (outcome === 'done') setDone((prev) => new Set(prev).add(alert.customerId));
        else setRetryAt((prev) => new Map(prev).set(alert.customerId, Date.now() + RETRY_GAP_MS));
      })
      .catch(() => setRetryAt((prev) => new Map(prev).set(alert.customerId, Date.now() + RETRY_GAP_MS)))
      .finally(() => {
        runningRef.current = false;
      });
  }, [enabled, config, operatingCompanyId, idle, nextAlert, pauseRef, notify]);

  return { active: Boolean(enabled && config), waiting: pending.length, sendingTitle };
}

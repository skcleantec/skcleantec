import { useEffect, useRef, useState } from 'react';
import { getToken } from '../../../stores/auth';
import { callAiBotHuman, claimAiBotDraft, fetchAiBotOutbox, reportAiBotDraftResult, syncAiBotRoom, type AiBotTurn } from '../../../api/aiChatbot';
import { isMisoWebExtensionReady, misoWebExtensionVersion, misoWebBackToList, misoWebPlace, misoWebListSnapshot, misoWebOpenRoom, misoWebSendSteps, misoWebStatus, misoWebTranscript, type MisoWebTranscript } from '../../../api/misoWeb';
import { aiChatbotActiveStage, type AiChatbotSettings } from '@shared/aiChatbot';
import { brandOf } from './aiBotShared';
import { useAiBotLive } from './useAiBotLive';

const TICK_MS = 20_000;
const sleep = (ms: number) => new Promise((r) => window.setTimeout(r, ms));

/** 시험용: 여기에 적힌 고객 번호의 방만 건드린다(쉼표로 여러 개). 비어 있으면 모든 방 */
function onlyIds(): Set<string> | null {
  try {
    const v = (localStorage.getItem('cb_aibot_miso_only') || '').split(',').map((x) => x.replace(/\D/g, '')).filter(Boolean);
    return v.length ? new Set(v) : null;
  } catch {
    return null;
  }
}

function canRead(v: string | null): boolean {
  const [a = 0, b = 0, c = 0] = (v ?? '').split('.').map((n) => parseInt(n, 10) || 0);
  return a > 0 || b > 8 || (b === 8 && c >= 15);
}

function turnsOf(tr: MisoWebTranscript): AiBotTurn[] {
  return tr.messages.filter((m) => m.from === 'c' || m.from === 'p').map((m) => ({ from: m.from as 'c' | 'p', text: m.text }));
}
function sigOf(tr: MisoWebTranscript): string {
  const last = tr.messages[tr.messages.length - 1];
  return `${tr.messages.length}|${last?.id ?? ''}|${last?.text.length ?? 0}`;
}

/**
 * 미소 채팅 연동 — 숨고 봇 돌리기와 같은 켜짐/꺼짐을 따른다(브랜드 설정에서 「미소」 채널을 켠 경우에만).
 * 미소 창(청소비서 미소 연동)에서 새 고객 말이 온 방을 읽어 관제로 올리고, 보내기로 한 글을 대신 보낸다.
 * 상담사가 미소 창에서 방을 보고 있는 동안에는 방을 옮기지 않고, 보고 있는 그 방만 읽는다.
 */
export function useAiBotMisoRunner(brandId: string, settings: AiChatbotSettings, running: boolean): { misoLog: string; misoOn: boolean } {
  const [log, setLog] = useState('');
  const on = running && brandOf(settings, brandId).channels.miso;
  const lockRef = useRef(false);
  const busyRef = useRef(false);
  const againRef = useRef(false);
  const onRef = useRef(on);
  onRef.current = on;
  /** 방마다 마지막으로 올린 대화 모양 / 목록에서 본 모양 */
  const sentSigRef = useRef<Map<string, string>>(new Map());
  const rowSigRef = useRef<Map<string, string>>(new Map());
  const reopenAtRef = useRef(0);

  const upload = async (t: string, tr: MisoWebTranscript) => {
    const sig = sigOf(tr);
    if (sentSigRef.current.get(tr.room.customerId) === sig) return false;
    const messages = turnsOf(tr);
    if (!messages.length) return false;
    await syncAiBotRoom(t, {
      operatingCompanyId: brandId,
      channel: 'miso',
      chatId: tr.room.customerId,
      customerName: tr.room.title.replace(/\s*고객님\s*$/, '').trim() || null,
      hiredOther: tr.hiredOther,
      hiredMe: tr.contract,
      messages,
    });
    sentSigRef.current.set(tr.room.customerId, sig);
    return true;
  };

  const tick = async () => {
    const t = getToken();
    if (!t || !onRef.current || !lockRef.current) return;
    if (busyRef.current) {
      againRef.current = true;
      return;
    }
    busyRef.current = true;
    againRef.current = false;
    try {
      if (!isMisoWebExtensionReady()) return setLog('미소 연동 프로그램이 없어요.');
      // 대화 읽기는 0.8.15 부터 — 옛 버전이면 방을 건드리지 않는다
      if (!canRead(misoWebExtensionVersion())) return setLog('미소 연동 프로그램을 최신으로 올려야 해요(0.8.15 이상).');
      const st = await misoWebStatus();
      if (!st.ok) {
        // 봇이 켜져 있는데 미소 창이 닫혔으면 바로 다시 띄운다(2분에 한 번까지)
        if (Date.now() - reopenAtRef.current > 120_000) {
          reopenAtRef.current = Date.now();
          const opened = await misoWebPlace({ left: 580, top: 0, width: 480, height: 920 }, false);
          againRef.current = opened.ok;
          return setLog(opened.ok ? '미소 창이 닫혀 있어 다시 열었어요.' : '미소 창이 닫혀 있어요. 「미소 창 열기」를 눌러 주세요.');
        }
        return setLog('미소 창이 닫혀 있어요. 「미소 창 열기」를 눌러 주세요.');
      }
      if (!st.loggedIn) {
        // 미소는 전화번호 문자 인증으로 로그인한다 — 자동으로 못 하니 사람을 부른다(30분에 한 번)
        await callAiBotHuman(t, { channel: 'miso', reason: 'login' }).catch(() => null);
        return setLog('미소 로그인이 풀렸어요. 담당자를 호출했어요 — 미소 창에서 문자 인증으로 로그인해 주세요.');
      }
      const only = onlyIds();
      const allowed = (id: string) => !only || only.has(id);
      const open = st.room ?? null;

      // 1) 보내기로 한 글
      const out = await fetchAiBotOutbox(t, brandId, 'miso');
      const job = out.items.find((j) => allowed(j.chatId) && (!open || open.customerId === j.chatId));
      if (job && job.finalText) {
        if (!(await claimAiBotDraft(t, job.id))) {
          againRef.current = true;
          return setLog('다른 곳에서 보내는 중이에요.');
        }
        setLog('미소로 보내는 중…');
        try {
          const opened = await misoWebOpenRoom(job.chatId);
          if (!opened.ok) throw new Error(opened.error || '미소 채팅방을 열지 못했어요.');
          await sleep(500);
          const steps = [job.disclosure, job.finalText, ...(job.forms ?? []).flatMap((f) => f.messages)].filter((x): x is string => Boolean(x && x.trim())).map((text) => ({ type: 'text' as const, text }));
          const r = await misoWebSendSteps(job.chatId, steps);
          if (!r.ok) throw new Error(r.error || '보내지 못했어요.');
          await reportAiBotDraftResult(t, job.id, true);
        } catch (e) {
          await reportAiBotDraftResult(t, job.id, false, e instanceof Error ? e.message : '보내지 못했어요.').catch(() => undefined);
        }
        if (!open) await misoWebBackToList();
        againRef.current = true;
        return setLog('미소로 한 건 보냈어요.');
      }

      // 2) 상담사가 방을 보고 있으면 — 그 방만 읽고, 옮기지 않는다
      if (open) {
        if (!allowed(open.customerId)) return setLog('미소 창에서 상담사가 방을 보고 있어 기다려요.');
        const tr = await misoWebTranscript(open.customerId);
        if (tr.ok && (await upload(t, tr))) return setLog('미소: 열려 있는 방의 대화를 올렸어요.');
        return setLog('미소: 열려 있는 방을 지켜보는 중이에요.');
      }

      // 3) 목록에서 새 말이 온 방 하나 → 열어서 읽고 목록으로
      if (!aiChatbotActiveStage(settings, brandId)) return setLog('미소: 쉬는 시간이에요.');
      const snap = await misoWebListSnapshot();
      if (!snap.ok) return setLog('미소 채팅 목록을 읽지 못했어요.');
      const row = snap.rows.find((r) => r.customerId && allowed(r.customerId) && (r.unread ?? 0) > 0 && rowSigRef.current.get(r.customerId) !== `${r.timeLabel ?? ''}|${r.preview ?? ''}`);
      if (!row) return setLog(`미소: 새 고객 말을 기다리는 중이에요. (목록 ${snap.rows.length}개)`);
      rowSigRef.current.set(row.customerId, `${row.timeLabel ?? ''}|${row.preview ?? ''}`);
      setLog('미소: 새 고객 말을 읽는 중…');
      const opened = await misoWebOpenRoom(row.customerId);
      if (!opened.ok) return setLog(opened.error || '미소 채팅방을 열지 못했어요.');
      await sleep(1200);
      const tr = await misoWebTranscript(row.customerId);
      await misoWebBackToList();
      if (!tr.ok) return setLog(tr.error || '미소 대화를 읽지 못했어요.');
      await upload(t, tr);
      againRef.current = true;
      setLog('미소: 대화 한 건을 올렸어요.');
    } catch (e) {
      setLog(e instanceof Error ? `미소: ${e.message}` : '미소 연동 중 문제가 생겼어요.');
    } finally {
      busyRef.current = false;
      if (againRef.current && onRef.current) window.setTimeout(() => void tickRef.current(), 400);
    }
  };
  const tickRef = useRef(tick);
  tickRef.current = tick;

  // 보낼 글이 생기면 바로
  useAiBotLive((what) => {
    if (onRef.current && what === 'outbox') void tickRef.current();
  });

  useEffect(() => {
    if (!on) {
      setLog('');
      return;
    }
    let release: (() => void) | null = null;
    let gone = false;
    const locks = (navigator as Navigator & { locks?: LockManager }).locks;
    if (locks) {
      void locks.request('cb_aibot_miso_runner', () => {
        if (gone) return undefined;
        lockRef.current = true;
        void tickRef.current();
        return new Promise<void>((resolve) => {
          release = resolve;
        });
      });
    } else {
      lockRef.current = true;
    }
    // 미소 목록이 바뀌면(새 말) 바로 한 바퀴
    const onMsg = (e: MessageEvent) => {
      if (e.source !== window || e.origin !== window.location.origin) return;
      const d = e.data as { __cbMiso?: string; event?: { type?: string } } | null;
      if (d && d.__cbMiso === 'event' && (d.event?.type === 'list' || d.event?.type === 'room')) void tickRef.current();
    };
    window.addEventListener('message', onMsg);
    void tickRef.current();
    const id = window.setInterval(() => void tickRef.current(), TICK_MS);
    return () => {
      gone = true;
      window.clearInterval(id);
      window.removeEventListener('message', onMsg);
      lockRef.current = false;
      release?.();
    };
  }, [on]);

  return { misoLog: log, misoOn: on };
}

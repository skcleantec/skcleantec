import { useEffect, useRef, useState } from 'react';
import { getToken } from '../../../stores/auth';
import { callAiBotHuman, claimAiBotDraft, misoLoginRunner, fetchAiBotOutbox, fetchAiBotRooms, pushAiBotLive, reportAiBotDraftResult, syncAiBotRoom, type AiBotTurn } from '../../../api/aiChatbot';
import { isMisoWebExtensionReady, misoWebExtensionVersion, misoWebBackToList, misoWebPlace, misoWebListSnapshot, misoWebOpenRoom, misoWebSendSteps, misoWebStatus, misoWebTranscript, type MisoWebOrder, type MisoWebTranscript } from '../../../api/misoWeb';
import { aiChatbotActiveStage, type AiChatbotSettings } from '@shared/aiChatbot';
import { brandOf } from './aiBotShared';
import { useAiBotLive } from './useAiBotLive';
import { botEvery, botSleep } from './botTimers';
import { holdBotSeat, releaseBotSeat, otherPcNote } from './botSeat';
import { misoWebRequest } from '../../../api/misoWeb';

/** 목록 다시 보기 — 방을 열지 않는 가벼운 확인이라 자주 본다(새 글은 미소 창이 알려 줄 때 바로 읽는다) */
const TICK_MS = 5_000;
const sleep = botSleep;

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

const flat = (v: string) => v.replace(/\s+/g, '');

function turnsOf(tr: MisoWebTranscript): AiBotTurn[] {
  return tr.messages
    .filter((m) => m.from === 'c' || m.from === 'p')
    .map((m) => ({ from: m.from as 'c' | 'p', text: m.text, ...(m.images?.length ? { images: m.images } : {}) }));
}
/** 미소 주문 상세 정보 → 관제에 보이고 봇이 참고하는 글(숨고 요청서 자리) */
export function misoOrderText(o: MisoWebOrder | null | undefined): string {
  if (!o) return '';
  const pyeong = (o.pyeong ?? '').trim();
  const lines = [
    o.serviceType || o.service ? `서비스: ${o.serviceType || o.service}` : '',
    pyeong ? `평수: ${/평|㎡|m2/i.test(pyeong) ? pyeong : `${pyeong}평`}` : '',
    o.rooms ? `방: ${o.rooms}` : '',
    o.residence ? `건물: ${o.residence}` : '',
    o.address ? `지역: ${o.address}` : '',
    o.serviceDate ? `희망 날짜: ${o.serviceDate}` : '',
    o.quote ? `우리가 낸 견적: ${o.quote}` : '',
    o.deposit ? `계약금: ${o.deposit}` : '',
  ].filter(Boolean);
  return lines.length ? `[미소 주문 정보]\n${lines.join('\n')}` : '';
}
/** 연동 프로그램이 새로 깔리면 이 화면과의 연결이 끊긴다 — 화면을 새로 열어야 다시 붙는다(1분에 한 번만) */
export function reloadIfExtensionReloaded(code: string | undefined): boolean {
  if (code !== 'EXT_RELOADED') return false;
  try {
    const last = Number(sessionStorage.getItem('cb_aibot_ext_reload') || 0);
    if (Date.now() - last < 60_000) return false;
    sessionStorage.setItem('cb_aibot_ext_reload', String(Date.now()));
  } catch {
    /* 저장이 안 돼도 새로 연다 */
  }
  // 고치던 글이 있으면(대화 창이 열려 있으면) 날리지 않는다
  if (document.querySelector('[role="dialog"] textarea, [data-cb-keep]')) return false;
  window.location.reload();
  return true;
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
  const roleAtRef = useRef(0);
  const loginOkRef = useRef(0);
  const busyRef = useRef(false);
  const againRef = useRef(false);
  const onRef = useRef(on);
  onRef.current = on;
  /** 방마다 마지막으로 올린 대화 모양 / 목록에서 본 모양 */
  const sentSigRef = useRef<Map<string, string>>(new Map());
  const rowSigRef = useRef<Map<string, string>>(new Map());
  const reopenAtRef = useRef(0);
  /** 실시간으로 받아 이미 올린 글 / 관제에 있는 미소 방 / 봇을 켠 시각 / 실시간으로 올린 방의 마지막 글(목록에서 또 읽지 않게) */
  const liveDoneRef = useRef<Set<string>>(new Set());
  const activeRef = useRef<{ at: number; ids: Set<string> }>({ at: 0, ids: new Set() });
  const startedRef = useRef(Date.now());
  const livePreviewRef = useRef<Map<string, string>>(new Map());
  const liveFileAtRef = useRef<Map<string, number>>(new Map());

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
      ...(misoOrderText(tr.order) ? { requestInfo: misoOrderText(tr.order) } : {}),
    });
    sentSigRef.current.set(tr.room.customerId, sig);
    return true;
  };

  const tick = async () => {
    const t = getToken();
    if (!t || !onRef.current || !lockRef.current) return;
    // 다른 컴퓨터가 봇을 돌리고 있으면 이 컴퓨터는 쉰다
    if (!(await holdBotSeat(t, 'miso', brandId))) return setLog(otherPcNote());
    // 미소 창 제목줄에 「상담봇」 표시 — 재접촉·견적접촉 창이나 사람이 켠 창과 헷갈리지 않게(1분마다 다시 알린다)
    if (Date.now() - roleAtRef.current > 60_000) {
      roleAtRef.current = Date.now();
      void misoWebRequest('setRole', { role: 'bot' }, 5000).catch(() => undefined);
    }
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
      if (!st.ok && reloadIfExtensionReloaded(st.code)) return setLog('미소 연동 프로그램이 새로 깔려 화면을 다시 여는 중…');
      if (!st.ok && st.code === 'EXT_RELOADED') return setLog('미소 연동 프로그램이 새로 깔렸어요. 이 화면을 새로고침해 주세요.');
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
        // 미소는 전화번호 문자 인증으로 로그인한다 — 관제에서 「인증번호 받기」를 누르면 저장한 번호를 넣고,
        // 사람이 받은 인증번호를 관제에 넣으면 여기서 미소 창에 넣는다
        loginOkRef.current = 0;
        await callAiBotHuman(t, { channel: 'miso', reason: 'login' }).catch(() => null);
        const job = await misoLoginRunner(t, { brandId }).catch(() => null);
        if (job?.action === 'phone') {
          const r = await misoWebRequest<{ pressed?: string[] }>('loginPhone', { phone: job.phone, name: job.name, birth: job.birth }, 30000);
          await misoLoginRunner(t, r.ok ? { brandId, report: 'sent' } : { brandId, report: 'fail', msg: r.error || '번호를 넣지 못했어요.' }).catch(() => null);
          return setLog(r.ok ? '미소 창에 이름·생년월일·전화번호를 넣고 인증번호를 요청했어요. 문자로 온 인증번호를 관제에 넣어 주세요.' : `미소 로그인: ${r.error || '번호를 넣지 못했어요.'}`);
        }
        if (job?.action === 'code') {
          const r = await misoWebRequest<{ loggedIn?: boolean }>('loginCode', { code: job.code }, 25000);
          const inNow = r.ok && r.loggedIn !== false;
          await misoLoginRunner(t, inNow ? { brandId, report: 'in' } : { brandId, report: 'fail', msg: r.ok ? '인증번호를 넣었지만 로그인이 안 됐어요. 번호를 확인하고 다시 받아 주세요.' : r.error || '인증번호를 넣지 못했어요.' }).catch(() => null);
          againRef.current = inNow;
          return setLog(inNow ? '미소 로그인이 됐어요.' : '미소 로그인: 인증번호를 넣었지만 로그인이 안 됐어요.');
        }
        return setLog('미소 로그인이 풀렸어요. 관제에서 「인증번호 받기」를 누르고, 문자로 온 번호를 넣어 주세요.');
      }
      // 로그인돼 있다고 서버에 알린다(1분에 한 번 — 관제의 로그인 알림을 내린다)
      if (Date.now() - loginOkRef.current > 60_000) {
        loginOkRef.current = Date.now();
        void misoLoginRunner(t, { brandId, report: 'in' }).catch(() => null);
      }
      const only = onlyIds();
      const allowed = (id: string) => !only || only.has(id);
      const open = st.room ?? null;

      // 0) 미소가 실시간으로 알려 준 새 글 — 방에 들어가지 않고 관제에 바로 붙인다(여러 방을 한 번에).
      //    관제에 이미 있는 방의 글자 메시지만. 새 고객 방·사진은 아래에서 방에 들어가 읽는다(주문 정보·사진 포함).
      const evs = (st.chatEvents ?? []).filter((e) => e && e.id && allowed(e.customerId) && (e.capturedAt ?? e.at) >= startedRef.current - 60_000 && !liveDoneRef.current.has(e.id));
      if (evs.length) {
        if (Date.now() - activeRef.current.at > 30_000) {
          const act = await fetchAiBotRooms(t).catch(() => null);
          if (act) activeRef.current = { at: Date.now(), ids: new Set(act.items.filter((r) => r.channel === 'miso').map((r) => r.chatId)) };
        }
        // 글자 메시지, 그리고 사진 주소까지 받은 사진 메시지(주소를 못 받은 사진은 방에 들어가 읽는다)
        const quick = evs.filter((e) => ((e.kind === 'TEXT' && e.text.trim()) || (e.kind === 'FILE' && (e.images?.length ?? 0) > 0)) && activeRef.current.ids.has(e.customerId));
        if (quick.length) {
          const pushed = await pushAiBotLive(t, {
            operatingCompanyId: brandId,
            channel: 'miso',
            events: quick.map((e) => ({ chatId: e.customerId, from: e.from, text: e.kind === 'FILE' ? '[사진]' : e.text, at: e.at, name: e.name ?? null, ...(e.images?.length ? { images: e.images } : {}) })),
          }).catch(() => null);
          if (pushed) {
            const need = new Set(pushed.needRead);
            for (const e of quick) {
              if (need.has(e.customerId)) continue;
              liveDoneRef.current.add(e.id);
              // 목록에서 같은 글을 보고 방에 또 들어가지 않게 — 사진은 목록 미리보기 글이 달라 표시해 둘 수 없으므로 시각으로 막는다
              if (e.from === 'c') {
                if (e.kind === 'FILE') liveFileAtRef.current.set(e.customerId, Date.now());
                else livePreviewRef.current.set(e.customerId, flat(e.text).slice(0, 12));
              }
            }
            if (liveDoneRef.current.size > 2000) liveDoneRef.current = new Set([...liveDoneRef.current].slice(-1000));
            if (pushed.appended) setLog(`미소: 새 글 ${pushed.appended}개를 바로 올렸어요 (방 ${pushed.rooms}개${pushed.drafting ? ` · 초안 ${pushed.drafting}개 쓰는 중` : ''}).`);
          }
        }
      }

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
      const row = snap.rows.find((r) => {
        if (!r.customerId || !allowed(r.customerId) || !((r.unread ?? 0) > 0)) return false;
        if (rowSigRef.current.get(r.customerId) === `${r.timeLabel ?? ''}|${r.preview ?? ''}`) return false;
        // 이 방의 마지막 글을 실시간으로 이미 올렸으면 방에 들어가지 않는다
        const live = livePreviewRef.current.get(r.customerId);
        if (live && flat(r.preview ?? '').includes(live)) return false;
        // 방금(1분 안) 사진을 실시간으로 올린 방도 들어가지 않는다
        return Date.now() - (liveFileAtRef.current.get(r.customerId) ?? 0) > 60_000;
      });
      if (!row) return setLog(`미소: 새 고객 말을 기다리는 중이에요. (목록 ${snap.rows.length}개)`);
      rowSigRef.current.set(row.customerId, `${row.timeLabel ?? ''}|${row.preview ?? ''}`);
      setLog('미소: 새 고객 말을 읽는 중…');
      const opened = await misoWebOpenRoom(row.customerId);
      if (!opened.ok) return setLog(opened.error || '미소 채팅방을 열지 못했어요.');
      await sleep(300);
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
      if (d && d.__cbMiso === 'event' && (d.event?.type === 'list' || d.event?.type === 'room' || d.event?.type === 'chat')) void tickRef.current();
    };
    window.addEventListener('message', onMsg);
    void tickRef.current();
    const stopEvery = botEvery(TICK_MS, () => void tickRef.current());
    return () => {
      gone = true;
      stopEvery();
      window.removeEventListener('message', onMsg);
      lockRef.current = false;
      release?.();
      releaseBotSeat(getToken(), 'miso', brandId);
    };
  }, [on, brandId]);

  return { misoLog: log, misoOn: on };
}

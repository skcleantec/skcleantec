import { useCallback, useEffect, useRef, useState } from 'react';
import { getToken } from '../../../stores/auth';
import { pickRequestGapRoom } from './requestGap';
import { attachTurnTimes } from './turnTimes';
import { fetchTelecrmSoomgoCredentials } from '../../../api/telecrmSoomgo';
import { botEvery, botSleep } from './botTimers';
import { holdBotSeat, releaseBotSeat, otherPcNote, readBotRunner } from './botSeat';
import { reloadIfExtensionReloaded } from './useAiBotMisoRunner';
import { soomgoExtRequest } from '../../../api/soomgoExtension';
import { checkAiBotRooms, reportAiBotRoomFavorite, type AiBotListMeta, pushAiBotLive, callAiBotHuman, markAiBotRoomLeft, claimAiBotDraft, fetchAiBotOutbox, fetchAiBotRooms, reportAiBotDraftResult, syncAiBotRoom, tickAiBotRooms, type AiBotTurn } from '../../../api/aiChatbot';
import { aiChatbotActiveStage, splitAiChatbotFormBody, type AiChatbotSettings } from '@shared/aiChatbot';
import { useAiBotLive } from './useAiBotLive';

const sleep = botSleep;
// 평소에는 서버·확장이 알려 줄 때 바로 움직인다. 아래 주기는 알림을 놓쳤을 때를 위한 것
const TICK_MS = 45_000;
export type AiBotRequestInfo = { pyeong?: number | string | null; region?: string | null; preferredDate?: string | null; serviceType?: string | null; memo?: string | null };
/** 요청서 내용을 봇에게 알려 줄 글로 */
export function requestInfoText(r: AiBotRequestInfo | null | undefined): string {
  if (!r) return '';
  const lines: string[] = [];
  if (r.serviceType) lines.push(`서비스: ${r.serviceType}`);
  if (r.pyeong) lines.push(`평수: ${String(r.pyeong).replace(/\s*평$/, '')}평`);
  if (r.region) lines.push(`지역: ${r.region}`);
  if (r.preferredDate) lines.push(`희망 날짜: ${r.preferredDate}`);
  if (r.memo) lines.push(`요청서 내용:\n${r.memo}`);
  return lines.join('\n').slice(0, 1900);
}
const REQ_KEY = 'cb_aibot_req';
function requestTries(): Record<string, number> {
  try {
    const v = JSON.parse(localStorage.getItem(REQ_KEY) || '{}') as Record<string, number>;
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}
function saveRequestTries(map: Record<string, number>) {
  try {
    const keys = Object.keys(map);
    const keep = keys.length > 400 ? Object.fromEntries(keys.slice(-300).map((k) => [k, map[k]])) : map;
    localStorage.setItem(REQ_KEY, JSON.stringify(keep));
  } catch {
    /* 저장 못 해도 동작에는 지장 없다 */
  }
}
/** 요청서 다시 읽기 — 방마다 몇 번, 마지막 시도가 언제였는지 */
const REQ_RETRY_KEY = 'cb_aibot_req_retry';
function requestRetries(): Record<string, { n: number; at: number }> {
  try {
    const v = JSON.parse(localStorage.getItem(REQ_RETRY_KEY) || '{}') as Record<string, { n: number; at: number }>;
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}
function saveRequestRetries(map: Record<string, { n: number; at: number }>) {
  try {
    const keys = Object.keys(map);
    const keep = keys.length > 400 ? Object.fromEntries(keys.slice(-300).map((k) => [k, map[k]])) : map;
    localStorage.setItem(REQ_RETRY_KEY, JSON.stringify(keep));
  } catch {
    /* 저장 못 해도 동작에는 지장 없다 */
  }
}
const RUN_KEY = 'cb_aibot_run';
/** 숨고가 실시간으로 알려 준 메시지 한 건(확장이 옆에서 들은 것) */
type ChatEvent = { id: string; chatId: string; from: 'c' | 'p' | 's'; name?: string | null; text?: string; kind?: string; files?: number; at?: number; capturedAt?: number };
type InboxRow = { chatId?: string; customerName?: string | null; unreadCount?: number; previewKind?: string; messagePreview?: string | null; previewText?: string; capturedAt?: number; hiredMe?: boolean; hiredOther?: boolean; serviceRegion?: string | null };

/** 수집이 제대로 되고 있는지 — 관제 화면에 그대로 보여 준다 */
export type AiBotHealth = {
  /** 마지막으로 살핀 시각 */
  at: number;
  /** ok 정상 · room 숨고 창이 방 안에 있어 목록을 못 본다 · closed 창이 닫혀 다시 여는 중 · login 로그인 안 됨 · brand 다른 계정 */
  state: 'ok' | 'room' | 'closed' | 'login' | 'brand';
  /** 숨고 목록에서 견준 방 수 / 그중 관제에 있는 방 수 / 마지막 말이 달랐던 방 수 */
  listCount: number;
  known: number;
  stale: number;
  /** 켠 뒤 지금까지: 새 말을 읽어 올린 횟수 / 달라서 다시 읽은 횟수 */
  collected: number;
  healed: number;
  /** 마지막으로 대화를 올린 시각 */
  lastSyncAt: number;
  /** 목록을 못 본 채로 지난 시간(분) */
  blindMin: number;
  /** 숨고가 실시간으로 알려 준 고객 말 수 / 그중 아직 읽어 올리지 못하고 기다리는 방 수 (-1 이면 이 PC 확장이 실시간 신호를 아직 못 듣는다) */
  liveCustomer: number;
  livePending: number;
  /** 진행 중인 방을 돌아가며 다시 읽어 확인한 횟수 / 진행 중인 방 수 / 그중 최근 20분 안에 확인한 방 수 */
  verified: number;
  active: number;
  fresh: number;
};

export type AiBotRunner = {
  running: boolean;
  setRunning: (on: boolean) => void;
  runLog: string;
  health: AiBotHealth | null;
  /** 미소 연동이 지금 하는 일(미소 채널을 켠 브랜드만) */
  misoLog?: string;
  /** 사람이 숨고 창을 직접 쓰는 동안(문구·사진 보내기) 봇이 끼어들지 않게 한다 */
  hold: <T>(fn: () => Promise<T>) => Promise<T>;
  /** 숨고 창이 다른 브랜드 계정으로 연결돼 있다 — 「이 브랜드로 바꾸기」 단추를 보여 준다 */
  brandMismatch?: boolean;
  /** 숨고 창을 지금 고른 브랜드 계정으로 바꾼다(저장해 둔 숨고 계정으로 로그인) */
  switchSoomgoBrand?: () => Promise<{ ok: boolean; error?: string }>;
};

/** 켜 둔 상태를 이 PC 에 기억한다 — 다른 메뉴에 다녀와도 이어서 돈다 */
function readRun(brandId: string): number {
  try {
    const v = JSON.parse(localStorage.getItem(RUN_KEY) || 'null') as { brandId?: string; at?: number } | null;
    return v && v.brandId === brandId && typeof v.at === 'number' ? v.at : 0;
  } catch {
    return 0;
  }
}
function writeRun(brandId: string, at: number): void {
  try {
    if (at) localStorage.setItem(RUN_KEY, JSON.stringify({ brandId, at }));
    else localStorage.removeItem(RUN_KEY);
  } catch {
    /* 기억 못 해도 돌리는 데는 문제없다 */
  }
}

/**
 * 「이 PC에서 봇 돌리기」 — 숨고 창에서 새 고객 말을 읽어 올리고, 보내기로 한 글을 대신 보낸다.
 * AI 상담봇 메뉴 전체에서 살아 있다(관제 밖의 다른 화면을 봐도 멈추지 않는다).
 */
export function useAiBotRunner(brandId: string, settings: AiChatbotSettings, brandLabel?: string | null): AiBotRunner {
  const brandLabelRef = useRef(brandLabel ?? null);
  brandLabelRef.current = brandLabel ?? null;
  const [running, setRun] = useState(() => readRun(brandId) > 0);
  const [runLog, setRunLog] = useState('');
  const [health, setHealth] = useState<AiBotHealth | null>(null);
  const [brandMismatch, setBrandMismatch] = useState(false);
  const namedRef = useRef(''); // 숨고 창 위 이름표를 채워 준 브랜드
  const statsRef = useRef({ collected: 0, healed: 0, lastSyncAt: 0, lastListAt: 0, lastReopenAt: 0, known: 0, listCount: 0, stale: 0, verified: 0, active: 0, fresh: 0, lastRotateAt: 0 });
  /** 실시간 신호: 이미 처리한 메시지 / 고객 말로 센 메시지 / 진행 중인 방 번호(우리가 보낸 말은 이 방들만 다시 읽는다) */
  const liveDoneRef = useRef<Set<string>>(new Set());
  const liveCountedRef = useRef<Set<string>>(new Set());
  const activeIdsRef = useRef<{ at: number; ids: Set<string>; photoGap?: string[]; requestGap?: string[] }>({ at: 0, ids: new Set() });
  /** 사진 채우려고 다시 읽은 방 — 이번에 켠 동안 한 방에 한 번만 */
  const photoFixedRef = useRef<Set<string>>(new Set());
  const liveRef = useRef({ customer: 0, pending: -1 });
  /** 방마다 이 창이 마지막으로 대화를 읽어 올린 때 — 진행 중인 방을 돌아가며 다시 확인하는 데 쓴다 */
  const readAtRef = useRef<Map<string, number>>(new Map());
  /** 달라서 다시 읽은 방 — 같은 방을 계속 다시 읽지 않게(10분에 한 번) */
  const healRef = useRef<Map<string, number>>(new Map());
  /** 다시 읽어도 계속 「다르다」고 나오는 방(목록 글이 견줄 수 없는 모양) — 두 번 해 보고 6시간 쉰다 */
  const healCountRef = useRef<Map<string, number>>(new Map());
  const report = (state: AiBotHealth['state']) => {
    const st = statsRef.current;
    const since = st.lastListAt || startedRef.current || Date.now();
    setHealth({ at: Date.now(), state, listCount: st.listCount, known: st.known, stale: st.stale, collected: st.collected, healed: st.healed, lastSyncAt: st.lastSyncAt, verified: st.verified, active: st.active, fresh: st.fresh, liveCustomer: liveRef.current.customer, livePending: liveRef.current.pending, blindMin: state === 'ok' ? 0 : Math.floor((Date.now() - since) / 60000) });
  };
  /** 자동 로그인 시도 — 마지막 시각·횟수 */
  const loginRef = useRef({ at: 0, tries: 0 });
  const seenRef = useRef<Map<string, number>>(new Map());
  const startedRef = useRef(readRun(brandId));
  const tickingRef = useRef(false);
  const lockRef = useRef(false);
  const roleAtRef = useRef(0);
  const againRef = useRef(false);
  const runningRef = useRef(running);
  runningRef.current = running;
  // 관제가 시키는 일 — 봇을 돌리는 이 창이 숨고 창으로 처리한다(즐겨찾기 켜고 끄기)
  useEffect(() => {
    const onCmd = (e: Event) => {
      const d = (e as CustomEvent<{ cmd?: string; roomId?: string; chatId?: string; channel?: string; on?: boolean }>).detail;
      if (!runningRef.current || !d || d.cmd !== 'setFavorite' || d.channel !== 'soomgo' || !d.roomId || !d.chatId) return;
      const t = getToken();
      if (!t) return;
      void (async () => {
        try {
          const r = (await soomgoExtRequest('setFavorite', { chatId: d.chatId, on: d.on === true }, 40000)) as { ok?: boolean; favorite?: boolean | null };
          await reportAiBotRoomFavorite(t, d.roomId as string, { favorite: typeof r?.favorite === 'boolean' ? r.favorite : null, ...(r?.ok ? {} : { error: '숨고 창이 처리하지 못했어요.' }) });
        } catch (err) {
          await reportAiBotRoomFavorite(t, d.roomId as string, { favorite: null, error: err instanceof Error ? err.message : '숨고 창이 처리하지 못했어요.' }).catch(() => undefined);
        }
      })();
    };
    window.addEventListener('cb-aibot-cmd', onCmd);
    return () => window.removeEventListener('cb-aibot-cmd', onCmd);
  }, []);

  const setRunning = useCallback(
    (on: boolean) => {
      const at = on ? Date.now() : 0;
      startedRef.current = at;
      seenRef.current = new Map();
      writeRun(brandId, at);
      setRun(on);
      if (!on) setRunLog('');
      if (!on) setHealth(null);
      statsRef.current = { collected: 0, healed: 0, lastSyncAt: 0, lastListAt: 0, lastReopenAt: 0, known: 0, listCount: 0, stale: 0, verified: 0, active: 0, fresh: 0, lastRotateAt: 0 };
      readAtRef.current = new Map();
      liveDoneRef.current = new Set();
      liveCountedRef.current = new Set();
      liveRef.current = { customer: 0, pending: -1 };
      healRef.current = new Map();
      healCountRef.current = new Map();
    },
    [brandId],
  );

  // 수집 설정(서버)에 맞춘다 — 이 컴퓨터가 「수집하는 컴퓨터」이고 봇이 켜져 있을 때만 돈다.
  // 다른 컴퓨터에서 봇을 켜고 꺼도, 수집하는 컴퓨터를 바꿔도 20초 안에 따라간다.
  const setRunningRef = useRef(setRunning);
  setRunningRef.current = setRunning;
  useEffect(() => {
    let gone = false;
    const sync = () => {
      const t = getToken();
      if (!t) return;
      void readBotRunner(t, brandId)
        .then((v) => {
          if (gone || !v.runner) return;
          const want = v.mine && v.runner.on;
          if (want !== runningRef.current) setRunningRef.current(want);
        })
        .catch(() => undefined);
    };
    sync();
    const stop = botEvery(20_000, sync);
    window.addEventListener('cb-aibot-runner', sync);
    return () => {
      gone = true;
      stop();
      window.removeEventListener('cb-aibot-runner', sync);
    };
  }, [brandId]);

  // 브랜드를 바꾸면 그 브랜드에 켜 둔 상태를 따른다
  useEffect(() => {
    const at = readRun(brandId);
    startedRef.current = at;
    setRun(at > 0);
  }, [brandId]);

  /** 한 바퀴 — 보낼 글 하나 보내고, 새 고객 말이 온 방 하나를 읽어 올리고, 답 없는 방을 살핀다 */
  const tick = useCallback(async () => {
    const t = getToken();
    if (!t) return;
    // 이 브라우저의 다른 창이 봇을 돌리고 있으면 이 창은 쉰다
    if (!lockRef.current) return setRunLog('다른 창에서 봇을 돌리고 있어요. 이 창은 보기만 해요.');
    // 다른 컴퓨터가 봇을 돌리고 있으면 이 컴퓨터는 쉰다
    if (!(await holdBotSeat(t, 'soomgo', brandId))) return setRunLog(otherPcNote());
    // 숨고 창 제목줄에 「상담봇」 표시 — 재접촉·견적접촉 창이나 사람이 켠 창과 헷갈리지 않게(1분마다 다시 알린다)
    if (Date.now() - roleAtRef.current > 60_000) {
      roleAtRef.current = Date.now();
      void soomgoExtRequest('setRole', { role: 'bot' }, 5000).catch(() => undefined);
    }
    if (tickingRef.current) {
      againRef.current = true; // 도는 중에 새 알림이 오면 끝나자마자 한 바퀴 더
      return;
    }
    tickingRef.current = true;
    againRef.current = false;
    try {
      const st = (await soomgoExtRequest('status', null, 15000)) as { window?: boolean; loggedIn?: boolean; page?: string | null; brand?: { key?: string; name?: string | null }; chatInbox?: InboxRow[]; chatListSnapshot?: InboxRow[]; chatMeta?: AiBotListMeta[]; chatEvents?: ChatEvent[]; chatId?: string | null; openRoom?: { chatId?: string; at?: number } | null };
      // 연동 프로그램이 새로 깔리면 이 화면과의 연결이 끊긴다 — 화면을 새로 열어 다시 붙는다
      if ((st as { code?: string }).code === 'EXT_RELOADED') {
        if (reloadIfExtensionReloaded('EXT_RELOADED')) return setRunLog('숨고 연동 프로그램이 새로 깔려 화면을 다시 여는 중…');
        return setRunLog('숨고 연동 프로그램이 새로 깔렸어요. 이 화면을 새로고침해 주세요.');
      }
      if (!st.window) {
        // 숨고 창이 닫혔으면 바로 다시 연다(봇이 켜져 있는 동안은 늘 떠 있어야 새 말을 읽는다) — 30초에 한 번만
        report('closed');
        if (Date.now() - statsRef.current.lastReopenAt > 30_000) {
          statsRef.current.lastReopenAt = Date.now();
          setRunLog('숨고 창이 닫혀 있어 다시 여는 중…');
          await soomgoExtRequest('place', { bounds: { left: 0, top: 0, width: 560, height: 920 } }, 25000).catch(() => undefined);
          againRef.current = true;
          return;
        }
        return setRunLog('숨고 창을 다시 열지 못했어요. 「숨고 창 열기」를 눌러 주세요.');
      }
      if (!st.loggedIn) {
        report('login');
        // 로그인이 풀렸으면 브랜드 설정에 저장해 둔 숨고 계정으로 다시 로그인한다(CRM 의 숨고 연동과 같은 방식).
        // 3분에 한 번, 세 번까지 — 그래도 안 되면(보안 확인·카카오 로그인·계정 미등록) 사람을 부른다.
        const lg = loginRef.current;
        if (lg.tries < 3 && Date.now() - lg.at > 3 * 60_000) {
          lg.at = Date.now();
          lg.tries += 1;
          setRunLog('숨고 로그인이 풀려서 다시 로그인하는 중…');
          const creds = await fetchTelecrmSoomgoCredentials(t, brandId).catch(() => null);
          if (creds && creds.loginMode === 'email') {
            const r = await soomgoExtRequest('useBrand', { key: brandId, name: st.brand?.key === brandId ? (st.brand?.name ?? null) : null, login: { email: creds.email, password: creds.password, mode: 'email' } }, 90000);
            if (r.ok && r.loggedIn) {
              lg.tries = 0;
              againRef.current = true;
              return setRunLog('숨고 로그인이 풀려서 다시 로그인했어요.');
            }
          } else {
            lg.tries = 3; // 저장된 이메일 계정이 없다(카카오 로그인·미등록) — 자동으로는 못 한다
          }
        }
        if (lg.tries >= 3) {
          await callAiBotHuman(t, { channel: 'soomgo', reason: 'login', brandName: st.brand?.name ?? null }).catch(() => null);
          return setRunLog('숨고 자동 로그인이 안 됐어요. 담당자를 호출했어요 — 숨고 창에서 로그인해 주세요.');
        }
        return setRunLog('숨고 로그인이 풀렸어요. 잠시 뒤 다시 로그인해 볼게요.');
      }
      if (!st.brand?.key) {
        // 처음 쓰는 컴퓨터 — 숨고 창에 브랜드가 아직 없다. 저장해 둔 숨고 계정으로 이 브랜드를 연결한다(3분에 한 번, 세 번까지).
        report('brand');
        const lg = loginRef.current;
        if (lg.tries < 3 && Date.now() - lg.at > 3 * 60_000) {
          lg.at = Date.now();
          lg.tries += 1;
          setRunLog('숨고 창에 이 브랜드를 연결하는 중…');
          const creds = await fetchTelecrmSoomgoCredentials(t, brandId).catch(() => null);
          if (creds && creds.loginMode === 'email') {
            const r = await soomgoExtRequest('useBrand', { key: brandId, name: brandLabelRef.current, login: { email: creds.email, password: creds.password, mode: 'email' } }, 90000);
            if (r.ok && r.loggedIn) {
              lg.tries = 0;
              againRef.current = true;
              return setRunLog('숨고 창에 이 브랜드를 연결했어요.');
            }
          } else {
            lg.tries = 3;
          }
        }
        if (lg.tries >= 3) return setRunLog('숨고 창에 브랜드를 연결하지 못했어요. CRM 의 「숨고 연동」을 한 번 켜서 이 브랜드로 로그인해 주세요.');
        return setRunLog('숨고 창에 브랜드가 아직 연결되지 않았어요. 잠시 뒤 다시 해 볼게요.');
      }
      loginRef.current.tries = 0;
      setBrandMismatch(st.brand?.key !== brandId);
      // 숨고 창 위 이름표가 비어 있으면(처음 쓰는 컴퓨터) 브랜드 이름을 채워 준다 — 한 번만
      if (st.brand?.key === brandId && !st.brand?.name && brandLabelRef.current && namedRef.current !== brandId) {
        namedRef.current = brandId;
        await soomgoExtRequest('useBrand', { key: brandId, name: brandLabelRef.current }, 30000).catch(() => undefined);
      }
      if (st.brand?.key !== brandId) {
        report('brand');
        return setRunLog(`숨고 창이 ${st.brand?.name ?? '다른 브랜드'} 계정이에요. 위에서 그 브랜드를 고르거나 숨고 계정을 바꿔 주세요.`);
      }
      const onList = st.page === 'chat_list';
      if (onList) statsRef.current.lastListAt = Date.now();

      // 1) 보내기로 한 글
      const out = await fetchAiBotOutbox(t, brandId);
      const job = out.items[0];
      if (job && (job.finalText || job.forms?.length)) {
        // 다른 창·PC 가 먼저 잡았으면 넘어간다(같은 글이 두 번 나가지 않게)
        if (!(await claimAiBotDraft(t, job.id))) {
          againRef.current = true;
          return setRunLog('다른 곳에서 보내는 중이에요.');
        }
        setRunLog('보내기로 한 글을 보내는 중…');
        try {
          const opened = await soomgoExtRequest('openRoom', { chatId: job.chatId }, 40000);
          if (!opened.ok) {
            // 이미 나간 채팅방 — 보낼 수 없다. 관제에서 뺀다
            if (opened.code === 'ROOM_LEFT') await markAiBotRoomLeft(t, job.chatId).catch(() => null);
            throw new Error(opened.error || '채팅방을 열지 못했어요.');
          }
          // 사람이 「보내기」를 누른 글은 바로 보낸다(사람 속도로 기다리는 것은 봇이 스스로 보낼 때만)
          await sleep(500);
          if (job.disclosure) {
            const d = await soomgoExtRequest('sendText', { chatId: job.chatId, text: job.disclosure }, 40000);
            if (!d.ok) throw new Error(d.error || '안내를 보내지 못했어요.');
            await sleep(1800);
          }
          // 답 안에 `---` 줄이 있으면 따로따로 보낸다(예: 견적 뒤 추가 요금 사전 확인은 두 번째 메시지로)
          const parts = job.finalText ? splitAiChatbotFormBody(job.finalText) : [];
          for (let i = 0; i < parts.length; i++) {
            if (i > 0) await sleep(1500 + Math.random() * 1500);
            const s = await soomgoExtRequest('sendText', { chatId: job.chatId, text: parts[i] }, 40000);
            if (!s.ok) throw new Error(s.error || '보내지 못했어요.');
          }
          for (const f of job.forms ?? []) {
            for (const m of f.messages) {
              await sleep(1500 + Math.random() * 1500);
              const fs = await soomgoExtRequest('sendText', { chatId: job.chatId, text: m }, 40000);
              if (!fs.ok) throw new Error(fs.error || `서식 「${f.name}」을 보내지 못했어요.`);
            }
          }
          await reportAiBotDraftResult(t, job.id, true);
        } catch (e) {
          await reportAiBotDraftResult(t, job.id, false, e instanceof Error ? e.message : '보내지 못했어요.').catch(() => undefined);
        }
        await soomgoExtRequest('backToList', null, 30000);
        againRef.current = true; // 보낼 글이 더 있을 수 있다
        return setRunLog('한 건 보냈어요.');
      }

      // 1.5) 실시간으로 받은 글(내용 포함)은 방에 들어가지 않고 바로 관제에 붙인다 — 여러 방을 한 번에, 숨고 창이 어디에 있든.
      //      관제에 이미 있는 방의 글자 메시지만. 새 고객 방·사진은 아래에서 방에 들어가 제대로 읽는다(요청서 포함).
      if (Array.isArray(st.chatEvents) && st.chatEvents.length) {
        if (Date.now() - activeIdsRef.current.at > 60_000) {
          const act = await fetchAiBotRooms(t).catch(() => null);
          if (act) activeIdsRef.current = { at: Date.now(), ids: new Set(act.items.filter((r) => r.channel === 'soomgo').map((r) => r.chatId)), photoGap: act.items.filter((r) => r.channel === 'soomgo' && r.photoGap).map((r) => r.chatId), requestGap: act.items.filter((r) => r.channel === 'soomgo' && r.requestGap).map((r) => r.chatId) };
        }
        const quick = st.chatEvents.filter(
          (e) =>
            e && e.id && e.chatId && (e.capturedAt ?? e.at ?? 0) >= startedRef.current - 60_000 && !liveDoneRef.current.has(e.id) &&
            (e.from === 'c' || e.from === 'p') && Boolean(e.text && e.text.trim()) && (!e.kind || e.kind === 'TEXT') && activeIdsRef.current.ids.has(e.chatId),
        );
        if (quick.length) {
          const pushed = await pushAiBotLive(t, {
            operatingCompanyId: brandId,
            events: quick.map((e) => ({ chatId: e.chatId, from: e.from as 'c' | 'p', text: String(e.text), at: e.at ?? e.capturedAt ?? Date.now(), name: e.name ?? null })),
          }).catch(() => null);
          if (pushed) {
            const need = new Set(pushed.needRead);
            const now = Date.now();
            for (const e of quick) {
              if (need.has(e.chatId)) continue;
              liveDoneRef.current.add(e.id);
              if (e.from === 'c' && !liveCountedRef.current.has(e.id)) {
                liveCountedRef.current.add(e.id);
                liveRef.current.customer++;
              }
              // 「안 읽음」으로도 같은 글이 잡히므로, 이 방은 방금 읽은 것으로 해 둔다(방에 다시 들어가지 않게)
              seenRef.current.set(e.chatId, now + 20_000);
              readAtRef.current.set(e.chatId, now);
            }
            if (pushed.appended) {
              statsRef.current.collected += pushed.rooms;
              statsRef.current.lastSyncAt = now;
              setRunLog(`새 글 ${pushed.appended}개를 바로 올렸어요 (방 ${pushed.rooms}개${pushed.drafting ? ` · 초안 ${pushed.drafting}개 쓰는 중` : ''}).`);
            }
          }
        }
      }

      // 2) 새 고객 말이 온 방 → 대화를 읽어 올린다(초안은 서버가 쓴다)
      const fresh = (st.chatInbox ?? []).filter((r) => {
        if (!r.chatId) return false;
        const hired = r.hiredMe || r.hiredOther;
        if (!hired && !(Number(r.unreadCount) > 0)) return false;
        if (!hired && (r.previewKind === 'quote_read' || r.previewKind === 'smart_quote')) return false;
        if ((r.capturedAt ?? 0) < startedRef.current - 60_000) return false; // 켜기 전에 쌓인 것은 건드리지 않는다
        return (r.capturedAt ?? 0) > (seenRef.current.get(r.chatId) ?? 0); // 이 방에서 이미 읽어 올린 뒤에 온 것만
      });
      // 2-가) 숨고가 실시간으로 알려 준 메시지 — 「안 읽음」 표시가 없어도(상담사가 보고 있거나 먼저 읽어도) 그 방을 읽어 올린다
      //       고객 말은 모두, 우리가 보낸 말은 관제에 진행 중인 방만(자동 견적이 나간 새 방까지 다 읽지 않게)
      let liveRow: InboxRow | null = null;
      if (Array.isArray(st.chatEvents)) {
        if (Date.now() - activeIdsRef.current.at > 60_000) {
          const act = await fetchAiBotRooms(t).catch(() => null);
          if (act) activeIdsRef.current = { at: Date.now(), ids: new Set(act.items.filter((r) => r.channel === 'soomgo').map((r) => r.chatId)), photoGap: act.items.filter((r) => r.channel === 'soomgo' && r.photoGap).map((r) => r.chatId), requestGap: act.items.filter((r) => r.channel === 'soomgo' && r.requestGap).map((r) => r.chatId) };
        }
        const events = st.chatEvents.filter((e) => e && e.id && e.chatId && (e.capturedAt ?? e.at ?? 0) >= startedRef.current - 60_000);
        for (const e of events) {
          if (e.from === 'c' && !liveCountedRef.current.has(e.id)) {
            liveCountedRef.current.add(e.id);
            liveRef.current.customer++;
          }
        }
        // 지금 숨고 창에 열려 있는 방의 말은 화면을 옮기지 않고 그대로 올라간다(열어 둔 방 올리기) — 여기서는 건드리지 않는다
        if (st.page === 'chat_room' && st.chatId) {
          for (const e of events) if (e.chatId === String(st.chatId)) liveDoneRef.current.add(e.id);
        }
        const todo = events.filter((e) => !liveDoneRef.current.has(e.id) && (e.from === 'c' || (e.from === 'p' && activeIdsRef.current.ids.has(e.chatId))));
        const rooms = [...new Set(todo.map((e) => e.chatId))];
        liveRef.current.pending = rooms.length;
        const firstId = rooms[0];
        if (firstId) {
          const inOtherRoom = st.page === 'chat_room';
          // 상담사가 다른 방을 보고 있으면 끼어들지 않는다 — 그 방에서 3분 넘게 오간 말이 없을 때만 목록으로 돌려 읽는다
          const quietMs = Date.now() - (st.openRoom?.at ?? 0);
          if (inOtherRoom && quietMs < 3 * 60_000) {
            report('room');
            setRunLog(`새 말이 온 방 ${rooms.length}개를 기다리는 중 — 숨고 창이 다른 채팅방에 있어요.`);
          } else {
            const mine = todo.filter((e) => e.chatId === firstId);
            for (const e of mine) liveDoneRef.current.add(e.id);
            const named = [...mine].reverse().find((e) => e.name)?.name ?? null;
            liveRow = { chatId: firstId, customerName: named, capturedAt: Date.now(), unreadCount: 1, previewKind: 'message' };
            liveRef.current.pending = rooms.length - 1;
          }
        }
        if (liveDoneRef.current.size > 2000) liveDoneRef.current = new Set([...liveDoneRef.current].slice(-1000));
        if (liveCountedRef.current.size > 2000) liveCountedRef.current = new Set([...liveCountedRef.current].slice(-1000));
      }
      const row = liveRow ?? fresh[0];
      // 3) 할 일이 없을 때 — 사진 글자만 있고 사진이 안 들어온 방을 한 번씩 다시 읽어 사진을 채운다(초안·시간은 건드리지 않는다)
      if (!row?.chatId && st.page !== 'chat_room') {
        if (Date.now() - activeIdsRef.current.at > 60_000) {
          const act = await fetchAiBotRooms(t).catch(() => null);
          if (act) activeIdsRef.current = { at: Date.now(), ids: new Set(act.items.filter((r) => r.channel === 'soomgo').map((r) => r.chatId)), photoGap: act.items.filter((r) => r.channel === 'soomgo' && r.photoGap).map((r) => r.chatId), requestGap: act.items.filter((r) => r.channel === 'soomgo' && r.requestGap).map((r) => r.chatId) };
        }
        const gapId = (activeIdsRef.current.photoGap ?? []).find((id) => !photoFixedRef.current.has(id));
        if (gapId) {
          photoFixedRef.current.add(gapId);
          setRunLog('사진이 안 들어온 방을 다시 읽는 중…');
          const tr = await soomgoExtRequest('learnReadTranscript', { chatId: gapId, withRequest: false }, 90000);
          await soomgoExtRequest('backToList', null, 30000);
          if (tr.ok) {
            const data = tr as unknown as { messages: (AiBotTurn & { from: string })[] };
            const messages = attachTurnTimes(data.messages ?? []).filter((m) => m.from === 'c' || m.from === 'p' || m.from === 's') as AiBotTurn[];
            if (messages.length) await syncAiBotRoom(t, { operatingCompanyId: brandId, chatId: gapId, customerName: null, messages, refreshOnly: true }).catch(() => null);
          }
          againRef.current = true;
          return setRunLog('사진이 안 들어온 방을 다시 읽었어요.');
        }
        // 4) 요청서를 못 읽은 방 — 한가할 때 요청서를 다시 열어 읽는다(방마다 3시간 간격, 최대 5번). 끝내 없으면 요청서가 없는 방으로 본다.
        const retries = requestRetries();
        const reqId = pickRequestGapRoom(activeIdsRef.current.requestGap ?? [], retries);
        if (reqId) {
          const prev = retries[reqId];
          saveRequestRetries({ ...retries, [reqId]: { n: (prev?.n ?? 0) + 1, at: Date.now() } });
          setRunLog('요청서를 못 읽은 방을 다시 읽는 중…');
          const tr = await soomgoExtRequest('learnReadTranscript', { chatId: reqId, withRequest: true }, 90000);
          await soomgoExtRequest('backToList', null, 30000);
          if (tr.ok) {
            const data = tr as unknown as { messages: (AiBotTurn & { from: string })[]; request?: AiBotRequestInfo | null };
            const requestInfo = requestInfoText(data.request);
            const messages = attachTurnTimes(data.messages ?? []).filter((m) => m.from === 'c' || m.from === 'p' || m.from === 's') as AiBotTurn[];
            if (messages.length) await syncAiBotRoom(t, { operatingCompanyId: brandId, chatId: reqId, customerName: null, messages, ...(requestInfo ? { requestInfo } : {}), refreshOnly: true }).catch(() => null);
            if (requestInfo) activeIdsRef.current.requestGap = (activeIdsRef.current.requestGap ?? []).filter((id) => id !== reqId);
            againRef.current = true;
            return setRunLog(requestInfo ? '요청서를 읽어 채웠어요.' : '요청서가 아직 안 읽혀요 — 나중에 다시 봐요.');
          }
          if (!tr.ok && tr.code === 'ROOM_LEFT') await markAiBotRoomLeft(t, reqId).catch(() => null);
          againRef.current = true;
          return setRunLog('요청서를 못 읽은 방을 다시 읽지 못했어요.');
        }
      }
      if (row?.chatId) {
        // 같은 방에 쌓인 알림은 한 번 읽으면 모두 처리된 것으로 본다
        // (읽는 동안 새로 온 말은 이보다 늦게 잡히므로 다음 바퀴에 다시 읽는다)
        seenRef.current.set(row.chatId, Math.max(row.capturedAt ?? 0, ...(st.chatInbox ?? []).filter((x) => x.chatId === row.chatId).map((x) => x.capturedAt ?? 0)));
        setRunLog('새 고객 말을 읽는 중…');
        // 요청서(평수·날짜 등)는 방마다 처음 한 번만 읽는다(두 번까지 시도)
        const reqTries = requestTries();
        const withRequest = (reqTries[row.chatId] ?? 0) < 2;
        const tr = await soomgoExtRequest('learnReadTranscript', { chatId: row.chatId, withRequest }, 90000);
        await soomgoExtRequest('backToList', null, 30000);
        if (!tr.ok && tr.code === 'ROOM_LEFT') {
          await markAiBotRoomLeft(t, row.chatId).catch(() => null);
          againRef.current = true;
          return setRunLog('이미 나간 채팅방이라 관제에서 뺐어요.');
        }
        if (!tr.ok) return setRunLog(tr.error || '대화를 읽지 못했어요.');
        const data = tr as unknown as { customerName: string | null; hiredOther?: boolean; messages: (AiBotTurn & { from: string })[]; request?: AiBotRequestInfo | null };
        const requestInfo = withRequest ? requestInfoText(data.request) : '';
        if (withRequest) saveRequestTries({ ...reqTries, [row.chatId]: requestInfo ? 2 : (reqTries[row.chatId] ?? 0) + 1 });
        const messages = attachTurnTimes(data.messages ?? []).filter((m) => m.from === 'c' || m.from === 'p' || m.from === 's') as AiBotTurn[];
        // 봇은 근무 시간에만 초안을 쓴다 — 시간 밖에도 대화는 올려 둔다(관제에 보이게)
        const r = await syncAiBotRoom(t, {
          operatingCompanyId: brandId,
          chatId: row.chatId,
          // 목록에서 읽은 이름이 먼저 — 방 안 제목은 좁은 창에서 메뉴 글자가 잡힐 때가 있다
          customerName: row.customerName?.trim() || (data.customerName && !/견적요청|고수찾기|둘러보기/.test(data.customerName) ? data.customerName : null),
          meta: row.serviceRegion ?? null,
          hiredMe: Boolean(row.hiredMe),
          hiredOther: Boolean(row.hiredOther || data.hiredOther),
          messages,
          ...(requestInfo ? { requestInfo } : {}),
        });
        statsRef.current.collected++;
        statsRef.current.lastSyncAt = Date.now();
        readAtRef.current.set(row.chatId, Date.now());
        report(onList ? 'ok' : 'room');
        againRef.current = true; // 새 말이 온 방이 더 있을 수 있다
        return setRunLog(r.ended === 'hired_me' ? '우리를 고용한 방을 닫았어요 — 고객이 다시 말하면 사후관리로 살아나요.' : r.ended ? '다른 고수를 고용한 방을 끝냈어요.' : r.draft === 'writing' ? '대화를 올렸어요. 초안은 쓰는 중이에요.' : r.draft === 'created' ? '초안 하나를 썼어요.' : r.draft === 'not_customer' ? '고객 말이 없는 방이라 넘어갔어요.' : r.draft === 'off' ? '근무 시간 밖이라 초안은 쓰지 않았어요.' : '대화를 올렸어요.');
      }

      // 2.5) 수집 점검 — 숨고 목록의 마지막 말과 관제에 저장된 말을 견줘, 다른 방은 다시 읽어 맞춘다
      //      (상담사가 먼저 읽어 「안 읽음」이 사라진 방, 우리가 답한 뒤 올라오지 않은 방)
      if (onList) {
        const list = (st.chatListSnapshot ?? []).filter((r) => r.chatId).slice(0, 40);
        // 목록 줄의 접속 중·즐겨찾기·고용 상태도 같이 올린다(확장이 화면 자료·실시간 신호에서 읽은 것)
        const meta = (st.chatMeta ?? []).filter((m) => m && m.chatId).slice(0, 80);
        if (list.length || meta.length) {
          const chk = await checkAiBotRooms(t, list.map((r) => ({ chatId: String(r.chatId), preview: String(r.previewText ?? r.messagePreview ?? '') })), meta).catch(() => null);
          if (chk) {
            statsRef.current.listCount = chk.checked;
            statsRef.current.known = chk.known;
            statsRef.current.stale = chk.stale.length;
            const now = Date.now();
            const target = chk.stale.find((id) => now - (healRef.current.get(id) ?? 0) > ((healCountRef.current.get(id) ?? 0) >= 2 ? 6 * 3600_000 : 10 * 60_000));
            if (target) {
              healRef.current.set(target, now);
              healCountRef.current.set(target, (healCountRef.current.get(target) ?? 0) + 1);
              setRunLog('관제와 다른 방을 다시 읽는 중…');
              const row = list.find((r) => String(r.chatId) === target);
              const tr = await soomgoExtRequest('learnReadTranscript', { chatId: target }, 90000);
              await soomgoExtRequest('backToList', null, 30000);
              if (!tr.ok && tr.code === 'ROOM_LEFT') {
                await markAiBotRoomLeft(t, target).catch(() => null);
                return setRunLog('이미 나간 채팅방이라 관제에서 뺐어요.');
              }
              if (tr.ok) {
                const data = tr as unknown as { customerName: string | null; hiredOther?: boolean; messages: (AiBotTurn & { from: string })[] };
                const messages = attachTurnTimes(data.messages ?? []).filter((m) => m.from === 'c' || m.from === 'p' || m.from === 's') as AiBotTurn[];
                await syncAiBotRoom(t, {
                  operatingCompanyId: brandId,
                  chatId: target,
                  customerName: row?.customerName?.trim() || (data.customerName && !/견적요청|고수찾기|둘러보기/.test(data.customerName) ? data.customerName : null),
                  meta: row?.serviceRegion ?? null,
                  hiredMe: Boolean(row?.hiredMe),
                  hiredOther: Boolean(row?.hiredOther || data.hiredOther),
                  messages,
                });
                statsRef.current.healed++;
                statsRef.current.lastSyncAt = Date.now();
                readAtRef.current.set(target, Date.now());
                statsRef.current.stale = Math.max(0, chk.stale.length - 1);
              }
              report('ok');
              againRef.current = chk.stale.length > 1;
              return setRunLog('관제와 달랐던 방을 다시 읽어 맞췄어요.');
            }
          }
        }
      }
      // 2.6) 돌아가며 확인 — 진행 중인 방을 3분에 하나씩 다시 읽어, 관제에 저장된 대화가 숨고와 같은지 맞춘다
      //      (목록 위쪽에 안 보이는 방, 다른 PC 에서 답한 방도 20분 안에는 한 번씩 확인된다)
      if (onList && Date.now() - statsRef.current.lastRotateAt > 3 * 60_000) {
        const active = (await fetchAiBotRooms(t).catch(() => ({ items: [] }))).items.filter((r) => r.channel === 'soomgo' && r.operatingCompanyId === brandId);
        const now = Date.now();
        const VERIFY_MS = 20 * 60_000;
        statsRef.current.active = active.length;
        statsRef.current.fresh = active.filter((r) => now - (readAtRef.current.get(r.chatId) ?? 0) < VERIFY_MS).length;
        const due = active.filter((r) => now - (readAtRef.current.get(r.chatId) ?? 0) >= VERIFY_MS).sort((a, b) => (readAtRef.current.get(a.chatId) ?? 0) - (readAtRef.current.get(b.chatId) ?? 0))[0];
        if (due) {
          statsRef.current.lastRotateAt = now;
          readAtRef.current.set(due.chatId, now);
          setRunLog('진행 중인 방을 다시 확인하는 중…');
          const tr = await soomgoExtRequest('learnReadTranscript', { chatId: due.chatId }, 90000);
          await soomgoExtRequest('backToList', null, 30000);
          if (!tr.ok && tr.code === 'ROOM_LEFT') {
            await markAiBotRoomLeft(t, due.chatId).catch(() => null);
            return setRunLog('이미 나간 채팅방이라 관제에서 뺐어요.');
          }
          if (tr.ok) {
            const data = tr as unknown as { hiredOther?: boolean; messages: (AiBotTurn & { from: string })[] };
            const messages = attachTurnTimes(data.messages ?? []).filter((m) => m.from === 'c' || m.from === 'p' || m.from === 's') as AiBotTurn[];
            if (messages.length) {
              await syncAiBotRoom(t, { operatingCompanyId: brandId, chatId: due.chatId, customerName: null, hiredOther: Boolean(data.hiredOther), messages });
              statsRef.current.verified++;
              statsRef.current.fresh = Math.min(active.length, statsRef.current.fresh + 1);
              statsRef.current.lastSyncAt = Date.now();
            }
          }
          report('ok');
          return setRunLog('진행 중인 방 하나를 다시 확인했어요.');
        }
      }
      report(onList ? 'ok' : 'room');

      // 3) 답 없는 방 살피기 (1·2시간에 한 번 여쭙기, 3시간이면 끝내기)
      if (aiChatbotActiveStage(settings, brandId)) {
        await tickAiBotRooms(t);
      }
      setRunLog(onList ? '새 고객 말을 기다리는 중…' : '숨고 창이 채팅방 안에 있어요. 목록으로 돌아오면 다른 방의 새 말을 읽어요.');
    } catch (e) {
      setRunLog(e instanceof Error ? e.message : '잠깐 문제가 있었어요. 다음 바퀴에 다시 해요.');
    } finally {
      tickingRef.current = false;
      if (againRef.current && runningRef.current) window.setTimeout(() => void tickRef.current(), 300);
    }
  }, [brandId, settings]);
  const tickRef = useRef(tick);
  tickRef.current = tick;

  // 실시간: 보낼 글이 생기거나 숨고에 새 말이 오면 바로 움직인다
  useAiBotLive((what) => {
    if (runningRef.current && (what === 'outbox' || what === 'chat')) void tickRef.current();
  });

  useEffect(() => {
    if (!running) return;
    // 같은 브라우저의 여러 창 가운데 한 창만 봇을 돌린다(잠금을 가진 창)
    let release: (() => void) | null = null;
    let gone = false;
    const locks = (navigator as Navigator & { locks?: LockManager }).locks;
    if (locks) {
      void locks.request('cb_aibot_runner', () => {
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
    void tickRef.current();
    const stopEvery = botEvery(TICK_MS, () => void tickRef.current());
    return () => {
      gone = true;
      stopEvery();
      lockRef.current = false;
      release?.();
      releaseBotSeat(getToken(), 'soomgo', brandId);
    };
  }, [running, brandId]);

  const hold = useCallback(async <T,>(fn: () => Promise<T>): Promise<T> => {
    // 봇이 한 바퀴 도는 중이면 끝날 때까지 기다린다(최대 1분)
    for (let i = 0; i < 300 && tickingRef.current; i++) await sleep(200);
    tickingRef.current = true;
    try {
      return await fn();
    } finally {
      tickingRef.current = false;
      if (runningRef.current) window.setTimeout(() => void tickRef.current(), 300);
    }
  }, []);

  const switchSoomgoBrand = useCallback(async (): Promise<{ ok: boolean; error?: string }> => {
    const t = getToken();
    if (!t) return { ok: false, error: '로그인이 필요해요.' };
    const creds = await fetchTelecrmSoomgoCredentials(t, brandId).catch(() => null);
    const login = creds && creds.loginMode === 'email' ? { email: creds.email, password: creds.password, mode: 'email' as const } : null;
    const r = (await soomgoExtRequest('useBrand', { key: brandId, name: brandLabelRef.current, ...(login ? { login } : {}) }, 90000)) as { ok?: boolean; loggedIn?: boolean; error?: string };
    if (!r.ok) return { ok: false, error: r.error || '숨고 창을 바꾸지 못했어요.' };
    if (!r.loggedIn) return { ok: false, error: '브랜드는 바꿨지만 로그인이 안 됐어요. 숨고 창에서 직접 로그인해 주세요.' };
    setBrandMismatch(false);
    void tickRef.current();
    return { ok: true };
  }, [brandId]);

  return { running, setRunning, runLog, health, hold, brandMismatch, switchSoomgoBrand };
}

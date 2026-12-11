import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getToken } from '../../../stores/auth';
import { toast, confirmDialog } from '../../../components/ui/Toast';
import { Button } from '../../../components/ui/Button';
import { SegmentedControl } from '../../../components/ui/SegmentedControl';
import { OnOffSwitch } from '../../../components/ui/OnOffSwitch';
import { soomgoExtRequest, soomgoExtensionVersion } from '../../../api/soomgoExtension';
import {
  decideAiBotDraft,
  fetchAiBotOutbox,
  fetchAiBotRoom,
  fetchAiBotRooms,
  patchAiBotRoom,
  reportAiBotDraftResult,
  sayInAiBotRoom,
  syncAiBotRoom,
  tickAiBotRooms,
  type AiBotDraft,
  type AiBotRoomCard,
  type AiBotRoomDetail,
  type AiBotRoomState,
  type AiBotTurn,
} from '../../../api/aiChatbot';
import { aiChatbotActiveStage } from '@shared/aiChatbot';
import { Modal } from './AiChatbotKnowledge';
import { OrderModal } from './AiBotDrafts';
import { CARD, type AiBotCtx } from './aiBotShared';
import { useAiBotLive } from './useAiBotLive';

const sleep = (ms: number) => new Promise((r) => window.setTimeout(r, ms));
// 평소에는 서버·확장이 알려 줄 때 바로 움직인다. 아래 주기는 알림을 놓쳤을 때를 위한 것
const TICK_MS = 45_000;
type InboxRow = { chatId?: string; customerName?: string | null; unreadCount?: number; previewKind?: string; messagePreview?: string | null; previewText?: string; capturedAt?: number; hiredMe?: boolean; hiredOther?: boolean; serviceRegion?: string | null };

const STATE: Record<AiBotRoomState, { label: string; dot: string; chip: string }> = {
  wait: { label: '확인 기다림', dot: 'bg-amber-600', chip: 'bg-amber-100 text-amber-900' },
  bot: { label: '봇 응대 중', dot: 'bg-blue-700', chip: 'bg-blue-100 text-blue-900' },
  human: { label: '사람이 응대', dot: 'bg-violet-600', chip: 'bg-violet-100 text-violet-900' },
  idle: { label: '고객 답 기다림', dot: 'bg-slate-400', chip: 'bg-slate-200 text-slate-700' },
};
const STEPS = ['견적', '예약', '입금', '발주서'];
/** 채널 이름표 — 색으로 바로 구분 */
const CHANNEL: Record<string, { label: string; cls: string }> = {
  soomgo: { label: '숨고', cls: 'bg-violet-600 text-white' },
  miso: { label: '미소', cls: 'bg-teal-600 text-white' },
  kakao: { label: '카카오', cls: 'bg-yellow-300 text-slate-900' },
};
/** 브랜드 이름표 — 브랜드마다 다른 색(순서대로) */
const BRAND_TONES = ['bg-blue-700 text-white', 'bg-emerald-600 text-white', 'bg-rose-600 text-white', 'bg-orange-500 text-white', 'bg-slate-700 text-white'];

function ago(iso: string | null): string {
  if (!iso) return '';
  const m = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
  if (m < 1) return '방금';
  if (m < 60) return `${m}분`;
  return `${Math.floor(m / 60)}시간 ${m % 60}분`;
}

export function Tag({ cls, children }: { cls: string; children: React.ReactNode }) {
  return <span className={`inline-flex shrink-0 items-center rounded-lg px-1.5 py-0.5 text-fluid-2xs font-bold ${cls}`}>{children}</span>;
}

/**
 * 관제 — 진행 중인 모든 대화를 카드로 보고, 눌러서 바로 개입한다.
 * 「이 PC에서 봇 돌리기」를 켠 PC 가 숨고 창에서 새 고객 말을 읽어 올리고, 보내기로 한 글을 대신 보낸다.
 */
export function AiBotControl({ ctx, brands, onPending }: { ctx: AiBotCtx; brands: { id: string; name: string }[]; onPending?: (n: number) => void }) {
  const { brandId, brandName, settings, canEdit } = ctx;
  const [rooms, setRooms] = useState<AiBotRoomCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<AiBotRoomState | 'all'>('all');
  const [channel, setChannel] = useState('all');
  const [brandFilter, setBrandFilter] = useState('all');
  const [openId, setOpenId] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [runLog, setRunLog] = useState('');
  const seenRef = useRef<Set<string>>(new Set());
  const startedRef = useRef(0);
  const tickingRef = useRef(false);
  const againRef = useRef(false);

  const brandTag = useCallback(
    (id: string | null) => {
      const i = brands.findIndex((b) => b.id === id);
      return i < 0 ? null : { name: brands[i].name, cls: BRAND_TONES[i % BRAND_TONES.length] };
    },
    [brands],
  );

  const reload = useCallback(async () => {
    const t = getToken();
    if (!t) return;
    try {
      const r = await fetchAiBotRooms(t);
      setRooms(r.items);
      onPending?.(r.items.filter((x) => x.state === 'wait').length);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '대화 목록을 불러오지 못했어요.');
    } finally {
      setLoading(false);
    }
  }, [onPending]);

  useEffect(() => {
    void reload();
    const id = window.setInterval(() => void reload(), 30_000);
    return () => window.clearInterval(id);
  }, [reload]);

  /** 한 바퀴 — 보낼 글 하나 보내고, 새 고객 말이 온 방 하나를 읽어 올리고, 답 없는 방을 살핀다 */
  const tick = useCallback(async () => {
    const t = getToken();
    if (!t) return;
    if (tickingRef.current) {
      againRef.current = true; // 도는 중에 새 알림이 오면 끝나자마자 한 바퀴 더
      return;
    }
    tickingRef.current = true;
    againRef.current = false;
    try {
      const st = (await soomgoExtRequest('status', null, 15000)) as { window?: boolean; loggedIn?: boolean; brand?: { key?: string; name?: string | null }; chatInbox?: InboxRow[] };
      if (!st.window) return setRunLog('숨고 창이 없어요. 「숨고 창 열기」를 눌러 주세요.');
      if (!st.loggedIn) return setRunLog('숨고 창에 로그인되어 있지 않아요.');
      if (st.brand?.key !== brandId) return setRunLog(`숨고 창이 ${st.brand?.name ?? '다른 브랜드'} 계정이에요. 위에서 그 브랜드를 고르거나 숨고 계정을 바꿔 주세요.`);

      // 1) 보내기로 한 글
      const out = await fetchAiBotOutbox(t, brandId);
      const job = out.items[0];
      if (job && (job.finalText || job.forms?.length)) {
        setRunLog('보내기로 한 글을 보내는 중…');
        try {
          const opened = await soomgoExtRequest('openRoom', { chatId: job.chatId }, 40000);
          if (!opened.ok) throw new Error(opened.error || '채팅방을 열지 못했어요.');
          // 사람이 「보내기」를 누른 글은 바로 보낸다(사람 속도로 기다리는 것은 봇이 스스로 보낼 때만)
          await sleep(500);
          if (job.disclosure) {
            const d = await soomgoExtRequest('sendText', { chatId: job.chatId, text: job.disclosure }, 40000);
            if (!d.ok) throw new Error(d.error || '안내를 보내지 못했어요.');
            await sleep(1800);
          }
          if (job.finalText) {
            const s = await soomgoExtRequest('sendText', { chatId: job.chatId, text: job.finalText }, 40000);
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
        await reload();
        againRef.current = true; // 보낼 글이 더 있을 수 있다
        return setRunLog('한 건 보냈어요.');
      }

      // 2) 새 고객 말이 온 방 → 대화를 읽어 올린다(초안은 서버가 쓴다)
      const fresh = (st.chatInbox ?? []).filter((r) => {
        if (!r.chatId) return false;
        const hired = r.hiredMe || r.hiredOther;
        if (!hired && !(Number(r.unreadCount) > 0)) return false;
        if (!hired && (r.previewKind === 'quote_read' || r.previewKind === 'smart_quote')) return false;
        if ((r.capturedAt ?? 0) < startedRef.current - 60_000) return false; // 켜기 전에 쌓인 것은 건드리지 않는다
        return !seenRef.current.has(`${r.chatId}|${r.messagePreview ?? r.previewText ?? ''}|${hired ? 'h' : ''}`);
      });
      const row = fresh[0];
      if (row?.chatId) {
        seenRef.current.add(`${row.chatId}|${row.messagePreview ?? row.previewText ?? ''}|${row.hiredMe || row.hiredOther ? 'h' : ''}`);
        setRunLog('새 고객 말을 읽는 중…');
        const tr = await soomgoExtRequest('learnReadTranscript', { chatId: row.chatId }, 60000);
        await soomgoExtRequest('backToList', null, 30000);
        if (!tr.ok) return setRunLog(tr.error || '대화를 읽지 못했어요.');
        const data = tr as unknown as { customerName: string | null; hiredOther?: boolean; messages: (AiBotTurn & { from: string })[] };
        const messages = (data.messages ?? []).filter((m) => m.from === 'c' || m.from === 'p' || m.from === 's') as AiBotTurn[];
        // 봇은 근무 시간에만 초안을 쓴다 — 시간 밖에도 대화는 올려 둔다(관제에 보이게)
        const r = await syncAiBotRoom(t, {
          operatingCompanyId: brandId,
          chatId: row.chatId,
          customerName: data.customerName ?? row.customerName ?? null,
          meta: row.serviceRegion ?? null,
          hiredMe: Boolean(row.hiredMe),
          hiredOther: Boolean(row.hiredOther || data.hiredOther),
          messages,
        });
        await reload();
        againRef.current = true; // 새 말이 온 방이 더 있을 수 있다
        return setRunLog(r.ended ? '고용이 정해진 방을 끝냈어요.' : r.draft === 'created' ? '초안 하나를 썼어요.' : r.draft === 'off' ? '근무 시간 밖이라 초안은 쓰지 않았어요.' : '대화를 올렸어요.');
      }

      // 3) 답 없는 방 살피기 (1·2시간에 한 번 여쭙기, 3시간이면 끝내기)
      if (aiChatbotActiveStage(settings, brandId)) {
        const k = await tickAiBotRooms(t);
        if (k.ended || k.nudged) await reload();
      }
      setRunLog('새 고객 말을 기다리는 중…');
    } catch (e) {
      setRunLog(e instanceof Error ? e.message : '잠깐 문제가 있었어요. 다음 바퀴에 다시 해요.');
    } finally {
      tickingRef.current = false;
      if (againRef.current && runningRef.current) window.setTimeout(() => void tickRef.current(), 300);
    }
  }, [brandId, settings, reload]);
  const tickRef = useRef(tick);
  tickRef.current = tick;
  const runningRef = useRef(running);
  runningRef.current = running;

  // 실시간: 서버가 바뀌었다고 알리면 바로 다시 그리고, 보낼 글·새 고객 말이면 봇도 바로 움직인다
  const liveTimer = useRef(0);
  useAiBotLive((what) => {
    if (what !== 'chat') {
      window.clearTimeout(liveTimer.current);
      liveTimer.current = window.setTimeout(() => void reload(), 150);
    }
    if (runningRef.current && (what === 'outbox' || what === 'chat')) void tickRef.current();
  });

  useEffect(() => {
    if (!running) return;
    startedRef.current = Date.now();
    void tick();
    const id = window.setInterval(() => void tick(), TICK_MS);
    return () => window.clearInterval(id);
  }, [running, tick]);

  const openSoomgo = async () => {
    const st = (await soomgoExtRequest('status', null, 10000)) as { window?: boolean };
    const r = await soomgoExtRequest('place', st.window ? { focus: true } : { bounds: { left: 0, top: 0, width: 560, height: 920 }, focus: true }, 25000);
    if (!r.ok) toast.error(r.error || '숨고 창을 열지 못했어요.');
  };

  const scoped = useMemo(() => rooms.filter((r) => (channel === 'all' || r.channel === channel) && (brandFilter === 'all' || r.operatingCompanyId === brandFilter)), [rooms, channel, brandFilter]);
  const order: AiBotRoomState[] = ['wait', 'human', 'bot', 'idle'];
  const shown = scoped.filter((r) => filter === 'all' || r.state === filter).sort((a, b) => order.indexOf(a.state) - order.indexOf(b.state));
  const counts: [AiBotRoomState | 'all', string, string][] = [
    ['all', '전체', 'bg-slate-900'],
    ['wait', '확인 기다림', 'bg-amber-600'],
    ['bot', '봇 응대 중', 'bg-blue-700'],
    ['human', '사람이 응대', 'bg-violet-600'],
    ['idle', '고객 답 기다림', 'bg-slate-400'],
  ];
  const ext = soomgoExtensionVersion();

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <SegmentedControl
          ariaLabel="채널"
          value={channel}
          onChange={setChannel}
          options={[
            { value: 'all', label: '전체' },
            { value: 'soomgo', label: '숨고' },
            { value: 'miso', label: '미소', disabled: true },
            { value: 'kakao', label: '카카오', disabled: true },
          ]}
        />
        {brands.length > 1 ? (
          <SegmentedControl ariaLabel="브랜드" value={brandFilter} onChange={setBrandFilter} options={[{ value: 'all', label: '모든 브랜드' }, ...brands.map((b) => ({ value: b.id, label: b.name }))]} />
        ) : null}
        <span className="flex-1" />
        {canEdit ? (
          ext ? (
            <div className="flex flex-wrap items-center gap-2">
              {running ? (
                <span className="text-fluid-xs text-blue-800" aria-live="polite">
                  {runLog || '시작하는 중…'}
                </span>
              ) : (
                <span className="text-fluid-xs text-slate-500">이 PC에서 {brandName} 봇 돌리기</span>
              )}
              <Button onClick={() => void openSoomgo()}>숨고 창 열기</Button>
              <OnOffSwitch checked={running} onChange={setRunning} />
            </div>
          ) : (
            <span className="text-fluid-xs text-slate-500">봇은 숨고 연동 확장이 있는 PC에서 돌려요 (여기서는 보기·개입만)</span>
          )
        ) : null}
      </div>

      <section aria-label="상태별 개수" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {counts.map(([k, label, dot]) => (
          <button
            key={k}
            type="button"
            aria-pressed={filter === k}
            onClick={() => setFilter(k)}
            className={`${CARD} flex flex-col gap-1.5 px-4 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 ${filter === k ? 'ring-2 ring-inset ring-slate-900' : ''}`}
          >
            <span className="inline-flex items-center gap-1.5 text-fluid-xs text-slate-600">
              <span aria-hidden className={`size-2 rounded-full ${dot}`} />
              {label}
            </span>
            <span className="text-fluid-2xl font-bold tabular-nums text-slate-900">{k === 'all' ? scoped.length : scoped.filter((r) => r.state === k).length}</span>
          </button>
        ))}
      </section>

      {loading ? (
        <p className="py-10 text-center text-fluid-sm text-slate-400">불러오는 중…</p>
      ) : shown.length === 0 ? (
        <p className={`${CARD} px-5 py-10 text-center text-fluid-sm leading-relaxed text-slate-500`}>
          {rooms.length === 0 ? '진행 중인 대화가 없어요. 봇을 돌리는 PC 가 새 고객 말을 읽으면 여기에 카드가 생겨요.' : '이 조건에 맞는 대화가 없어요.'}
        </p>
      ) : (
        <section aria-label="진행 중인 대화" className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {shown.map((r) => {
            const s = STATE[r.state];
            const ch = CHANNEL[r.channel] ?? { label: r.channel, cls: 'bg-slate-700 text-white' };
            const bt = brandTag(r.operatingCompanyId);
            const quietMs = r.lastOurAt && (!r.lastCustomerAt || r.lastOurAt >= r.lastCustomerAt) ? Date.now() - new Date(r.lastCustomerAt ?? r.lastOurAt).getTime() : 0;
            const time = r.state === 'wait' && r.draft ? `${ago(r.draft.createdAt)} 기다림` : r.state === 'idle' ? `답 없음 ${ago(r.lastCustomerAt ?? r.lastOurAt)}` : ago(r.lastOurAt && r.lastCustomerAt ? (r.lastOurAt > r.lastCustomerAt ? r.lastOurAt : r.lastCustomerAt) : (r.lastCustomerAt ?? r.lastOurAt));
            const urgent = r.state === 'wait' || quietMs > 2 * 3600 * 1000;
            const botLine = r.draft ? (r.draft.handoffReason ? `사람에게 넘김: ${r.draft.handoffReason}` : `초안: ${r.draft.draftText}`) : r.lastOur;
            return (
              <button
                key={r.id}
                type="button"
                onClick={() => setOpenId(r.id)}
                className={`${CARD} flex flex-col gap-3 p-4 text-left hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 ${r.state === 'wait' ? 'ring-2 ring-inset ring-amber-500' : ''}`}
              >
                <span className="flex items-center gap-1.5">
                  <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-fluid-2xs font-bold ${s.chip}`}>
                    <span aria-hidden className={`size-1.5 rounded-full ${s.dot}`} />
                    {s.label}
                  </span>
                  <span className="flex-1" />
                  <Tag cls={ch.cls}>{ch.label}</Tag>
                  {bt ? <Tag cls={bt.cls}>{bt.name}</Tag> : null}
                </span>
                <span className="flex min-w-0 items-baseline gap-2">
                  <span className="text-fluid-sm font-bold text-slate-900">{r.customerLabel}</span>
                  <span className="truncate text-fluid-2xs text-slate-500">{r.meta ?? ''}</span>
                </span>
                <span className="flex min-h-[84px] flex-col gap-1.5">
                  {r.lastCustomer ? <span className="line-clamp-2 max-w-[88%] self-start rounded-xl bg-slate-100 px-2.5 py-1.5 text-fluid-xs leading-relaxed text-slate-900">{r.lastCustomer}</span> : null}
                  {botLine ? (
                    <span
                      className={`line-clamp-2 max-w-[88%] self-end rounded-xl px-2.5 py-1.5 text-fluid-xs leading-relaxed ${
                        r.state === 'wait' ? 'bg-white text-slate-900 ring-1 ring-inset ring-amber-500' : r.state === 'human' ? 'bg-violet-800 text-white' : 'bg-slate-900 text-white'
                      }`}
                    >
                      {botLine}
                    </span>
                  ) : null}
                </span>
                <span className="flex flex-col gap-1.5">
                  <span aria-hidden className="grid grid-cols-4 gap-1">
                    {STEPS.map((_, i) => (
                      <span key={i} className={`h-1 rounded-full ${i < r.step ? 'bg-slate-900' : i === r.step ? 'bg-blue-300' : 'bg-slate-200'}`} />
                    ))}
                  </span>
                  <span className="flex items-center gap-2 text-fluid-2xs">
                    <span className="text-slate-700">{STEPS[Math.min(r.step, 3)]} 단계</span>
                    <span className="flex-1" />
                    <span className={`tabular-nums ${urgent ? 'font-bold text-amber-700' : 'text-slate-500'}`}>{r.sending ? '보내는 중…' : time}</span>
                  </span>
                </span>
              </button>
            );
          })}
        </section>
      )}
      <p className="text-fluid-2xs text-slate-500">끝난 대화(우리 업체 고용 · 다른 고수 고용 · 3시간 동안 답 없음 · 고객이 끝내자고 함)는 여기서 사라져요.</p>

      {openId ? <RoomModal id={openId} ctx={ctx} brandTag={brandTag} onClose={() => setOpenId(null)} onChanged={reload} /> : null}
    </div>
  );
}

function RoomModal({ id, ctx, brandTag, onClose, onChanged }: { id: string; ctx: AiBotCtx; brandTag: (id: string | null) => { name: string; cls: string } | null; onClose: () => void; onChanged: () => Promise<void> }) {
  const { canEdit } = ctx;
  const [room, setRoom] = useState<AiBotRoomDetail | null>(null);
  const [drafts, setDrafts] = useState<AiBotDraft[]>([]);
  const [text, setText] = useState('');
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [orderFor, setOrderFor] = useState<AiBotDraft | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  const load = useCallback(async () => {
    const t = getToken();
    if (!t) return;
    try {
      const r = await fetchAiBotRoom(t, id);
      setRoom(r.room);
      setDrafts(r.drafts);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '대화를 불러오지 못했어요.');
    }
  }, [id]);
  useEffect(() => {
    void load();
    const i = window.setInterval(() => void load(), 30_000);
    return () => window.clearInterval(i);
  }, [load]);
  useAiBotLive((what) => {
    if (what !== 'chat') void load();
  });

  const pending = drafts.find((d) => d.status === 'PENDING') ?? null;
  const sending = drafts.some((d) => d.status === 'APPROVED');
  // 초안이 새로 오면 입력칸에 채운다(사람이 고치는 중이면 건드리지 않는다)
  useEffect(() => {
    if (!touched) setText(pending?.draftText ?? '');
  }, [pending?.id, pending?.draftText, touched]);
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'nearest' });
  }, [room?.messages.length]);

  const run = async (fn: (t: string) => Promise<void>, done?: string) => {
    const t = getToken();
    if (!t || busy) return;
    setBusy(true);
    try {
      await fn(t);
      if (done) toast.success(done);
      setTouched(false);
      await load();
      await onChanged();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '처리하지 못했어요.');
      await load();
    } finally {
      setBusy(false);
    }
  };
  const send = () => {
    const body = text.trim();
    if (pending && (body || pending.forms?.length)) return run((t) => decideAiBotDraft(t, pending.id, 'send', body), '보내기로 했어요. 봇을 돌리는 PC 가 곧 보내요.');
    if (body && room) return run((t) => sayInAiBotRoom(t, room.id, body), '보내기로 했어요. 봇을 돌리는 PC 가 곧 보내요.');
    return undefined;
  };
  const endRoom = async () => {
    if (!room) return;
    const ok = await confirmDialog({ title: '이 상담을 끝낼까요?', body: '관제에서 사라져요. 고객이 다시 말을 걸면 다시 나타나요.', confirmLabel: '상담 끝내기' });
    if (!ok) return;
    await run((t) => patchAiBotRoom(t, room.id, { end: true }), '상담을 끝냈어요.');
    onClose();
  };

  const ch = room ? (CHANNEL[room.channel] ?? { label: room.channel, cls: 'bg-slate-700 text-white' }) : null;
  const bt = room ? brandTag(room.operatingCompanyId) : null;
  const notes = drafts.filter((d) => d.note).slice(0, 3);
  const order = pending?.action?.type === 'orderform' ? pending : null;

  return (
    <Modal title={room ? `${room.customerLabel} 님과의 대화` : '대화'} onClose={onClose}>
      {!room ? (
        <p className="py-10 text-center text-fluid-sm text-slate-400">불러오는 중…</p>
      ) : (
        <div className="flex flex-col gap-4 py-1 lg:flex-row">
          <div className="flex min-w-0 flex-[3] flex-col gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {ch ? <Tag cls={ch.cls}>{ch.label}</Tag> : null}
              {bt ? <Tag cls={bt.cls}>{bt.name}</Tag> : null}
              <span className="text-fluid-xs text-slate-500">{room.meta ?? ''}</span>
            </div>
            <div className="flex h-[340px] flex-col gap-2 overflow-y-auto rounded-xl bg-canvas p-3">
              {room.messages.map((m, i) => (
                <p key={i} className={`max-w-[84%] whitespace-pre-wrap rounded-xl px-3 py-2 text-fluid-xs leading-relaxed ${m.from === 'p' ? 'self-end bg-slate-900 text-white' : 'self-start bg-white text-slate-900'}`}>
                  {m.text.length > 600 ? `${m.text.slice(0, 600)}…` : m.text}
                </p>
              ))}
              {notes.map((d) => (
                <p key={d.id} className="self-center rounded-full bg-emerald-100 px-3 py-1 text-fluid-2xs text-emerald-900">
                  {d.note}
                </p>
              ))}
              <div ref={endRef} />
            </div>
            {canEdit ? (
              <div className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <label htmlFor="aibot-room-reply" className={`text-fluid-xs font-bold ${pending ? 'text-amber-800' : 'text-slate-700'}`}>
                    {pending ? (pending.handoffReason ? `사람이 답해야 해요 — ${pending.handoffReason}` : '봇이 쓴 초안 (고쳐서 보낼 수 있어요)') : '직접 답하기'}
                  </label>
                  {sending ? <span className="text-fluid-2xs text-blue-800">앞서 보낸 글을 보내는 중…</span> : null}
                </div>
                <textarea
                  id="aibot-room-reply"
                  rows={4}
                  maxLength={2000}
                  value={text}
                  onChange={(e) => {
                    setText(e.target.value);
                    setTouched(true);
                  }}
                  placeholder="고객에게 보낼 글"
                  className={`w-full resize-none rounded-lg px-3 py-2.5 text-fluid-sm leading-relaxed text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-300 ${pending ? 'bg-amber-50 ring-1 ring-inset ring-amber-500' : 'bg-field'}`}
                />
                {(pending?.forms ?? []).map((f) => (
                  <p key={f.name} className="rounded-xl bg-blue-50 px-3 py-2 text-fluid-xs text-slate-800">
                    <span className="font-bold text-blue-900">이어서 보낼 서식 「{f.name}」</span>
                  </p>
                ))}
                <div className="flex flex-wrap items-center gap-2">
                  {order ? (
                    <Button variant="primary" disabled={busy} onClick={() => setOrderFor(order)}>
                      발주서 확인하고 보내기
                    </Button>
                  ) : null}
                  <Button variant={order ? 'secondary' : 'primary'} disabled={busy || (!text.trim() && !(pending?.forms ?? []).length)} onClick={() => void send()}>
                    {order ? '발주서 없이 글만 보내기' : '보내기'}
                  </Button>
                  {pending ? (
                    <Button
                      variant="quiet"
                      disabled={busy}
                      onClick={() =>
                        void run(async (t) => {
                          await decideAiBotDraft(t, pending.id, 'dismiss');
                          setText('');
                        }, '초안을 버렸어요.')
                      }
                    >
                      초안 버리기
                    </Button>
                  ) : null}
                  <span className="flex-1" />
                  <OnOffSwitch checked={room.humanTakeover} disabled={busy} label="이 방은 내가 맡기" showState={false} onChange={(v) => void run((t) => patchAiBotRoom(t, room.id, { humanTakeover: v }), v ? '이 방은 봇이 초안을 쓰지 않아요.' : '다시 봇이 초안을 써요.')} />
                </div>
              </div>
            ) : null}
          </div>

          <aside aria-label="상담 요약" className="flex min-w-0 flex-[2] flex-col gap-4">
            <div className="flex flex-col gap-2.5">
              <h3 className="text-fluid-sm font-bold text-slate-900">진행 단계</h3>
              {STEPS.map((name, i) => (
                <div key={name} className="flex items-center gap-2.5">
                  <span aria-hidden className={`size-3 shrink-0 rounded-full ${i < room.step ? 'bg-slate-900' : i === room.step ? 'bg-white ring-[3px] ring-inset ring-blue-700' : 'bg-slate-200'}`} />
                  <span className={`text-fluid-xs ${i <= room.step ? 'font-bold text-slate-900' : 'text-slate-500'}`}>{name}</span>
                </div>
              ))}
            </div>
            {order ? (
              <div className="flex flex-col gap-1.5">
                <h3 className="text-fluid-sm font-bold text-slate-900">봇이 모은 내용</h3>
                <p className="text-fluid-xs leading-relaxed text-slate-700">
                  {[order.action!.fields.name || '이름 없음', order.action!.fields.pyeong ? `공급 ${order.action!.fields.pyeong}평` : '', order.action!.fields.date, order.action!.fields.time, order.action!.fields.total ? `${order.action!.fields.total.toLocaleString('ko-KR')}원` : '', order.action!.fields.phone ? '전화번호 받음' : '전화번호 없음']
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
            ) : null}
            <div className="flex flex-col gap-1.5">
              <h3 className="text-fluid-sm font-bold text-slate-900">답이 없을 때</h3>
              <p className="text-fluid-xs leading-relaxed text-slate-600">
                1시간마다 한 번 여쭙고(지금까지 {room.nudges}번), 3시간 동안 답이 없으면 끝내요. 「생각해 볼게요」라고 하시면 「일단 채팅을 종료해도 될까요?」라고 여쭙고 답하신 대로 해요.
              </p>
            </div>
            {canEdit ? (
              <div className="mt-auto flex flex-wrap gap-2">
                <Button disabled={busy} onClick={() => void endRoom()}>
                  상담 끝내기
                </Button>
              </div>
            ) : null}
          </aside>
        </div>
      )}
      {orderFor ? (
        <OrderModal
          draft={orderFor}
          brandId={room?.operatingCompanyId ?? ctx.brandId}
          onClose={() => setOrderFor(null)}
          onIssued={async () => {
            const d = orderFor;
            setOrderFor(null);
            await run((t) => decideAiBotDraft(t, d.id, 'send', text.trim() || undefined), '발주서를 보냈고, 답도 보내기로 했어요.');
          }}
        />
      ) : null}
    </Modal>
  );
}

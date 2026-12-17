import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { getToken } from '../../../stores/auth';
import { toast } from '../../ui/Toast';
import { useTenantCapabilities } from '../../../hooks/useTenantCapabilities';
import { fetchAiBotRooms, fetchAiBotStaffView, type AiBotRoomCard, type AiBotRoomState } from '../../../api/aiChatbot';
import { AI_CHATBOT_DEFAULT_MODEL, DEFAULT_AI_CHATBOT_BRAND } from '@shared/aiChatbot';
import { useAiBotLive } from '../../../pages/admin/ai-chatbot/useAiBotLive';
import { RoomModal } from '../../../pages/admin/ai-chatbot/AiBotControl';
import type { AiBotCtx } from '../../../pages/admin/ai-chatbot/aiBotShared';
import type { AiBotRunner } from '../../../pages/admin/ai-chatbot/useAiBotRunner';

/** 사람이 봐야 하는 상태 — 단추 숫자와 알림은 이것만 */
const NEEDS: AiBotRoomState[] = ['wait', 'turn'];
const STATE: Record<AiBotRoomState, { label: string; chip: string }> = {
  wait: { label: '확인 기다림', chip: 'bg-amber-100 text-amber-900' },
  turn: { label: '답할 차례', chip: 'bg-rose-100 text-rose-900' },
  human: { label: '마케터가 맡음', chip: 'bg-violet-200 text-violet-950' },
  marketer: { label: '마케터 응대 중', chip: 'bg-violet-100 text-violet-900' },
  bot: { label: '봇 응대 중', chip: 'bg-blue-100 text-blue-900' },
  idle: { label: '고객 답 기다림', chip: 'bg-slate-200 text-slate-700' },
};
const ORDER: AiBotRoomState[] = ['wait', 'turn', 'human', 'marketer', 'bot', 'idle'];
const CHANNEL: Record<string, string> = { soomgo: '숨고', miso: '미소', kakao: '카카오' };

function ago(iso: string | null): string {
  if (!iso) return '';
  const m = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
  if (m < 1) return '방금';
  if (m < 60) return `${m}분 전`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}시간 전` : `${Math.floor(h / 24)}일 전`;
}

/** 지금 누가 이 고객과 이야기하고 있는지 한 줄 */
function whoLine(r: AiBotRoomCard): string {
  if (r.takeoverBy) return `${r.takeoverBy} 접촉 중`;
  if (r.draft?.handoffReason) return `봇이 넘김 · ${r.draft.handoffReason}`;
  if (r.lastBy?.who === 'person') return r.lastBy.name ? `마지막 응대 · ${r.lastBy.name}` : '마지막 응대 · 숨고에서 직접';
  if (r.lastBy?.who === 'bot') return '마지막 응대 · 봇';
  return '';
}

const NOOP_RUNNER: AiBotRunner = { running: false, setRunning: () => undefined, runLog: '', health: null, hold: (fn) => fn() };

/** 상담봇 대화 목록 데이터 — CRM 단추·새 창이 같이 쓴다 */
function useAiBotInbox(brandId: string | null, notify: boolean) {
  const { features } = useTenantCapabilities();
  const enabled = Boolean(features?.includes('mod_ai_chatbot'));
  const [allowed, setAllowed] = useState(false);
  const [rooms, setRooms] = useState<AiBotRoomCard[]>([]);
  const seen = useRef<Set<string> | null>(null);

  // 관리자가 「CRM 에 상담봇 알림 띄우기」를 켰는지
  const readAllowed = useCallback(() => {
    const t = getToken();
    if (!t || !enabled) return;
    void fetchAiBotStaffView(t)
      .then((v) => setAllowed(v.crm && v.canWork))
      .catch(() => setAllowed(false));
  }, [enabled]);
  useEffect(() => {
    readAllowed();
    window.addEventListener('cb-aibot-settings', readAllowed);
    return () => window.removeEventListener('cb-aibot-settings', readAllowed);
  }, [readAllowed]);

  const reload = useCallback(async () => {
    const t = getToken();
    if (!t || !allowed) return;
    try {
      const r = await fetchAiBotRooms(t);
      setRooms(r.items);
    } catch {
      /* 잠깐 못 불러오면 다음에 다시 — CRM 일을 방해하지 않게 조용히 */
    }
  }, [allowed]);
  useEffect(() => {
    void reload();
    const id = window.setInterval(() => void reload(), 60_000);
    return () => window.clearInterval(id);
  }, [reload]);
  const liveTimer = useRef(0);
  useAiBotLive((what) => {
    if (what !== 'rooms' || !allowed) return;
    window.clearTimeout(liveTimer.current);
    liveTimer.current = window.setTimeout(() => void reload(), 300);
  });

  const mine = useMemo(() => rooms.filter((r) => !brandId || r.operatingCompanyId === brandId), [rooms, brandId]);
  const needs = useMemo(() => mine.filter((r) => NEEDS.includes(r.state)), [mine]);

  // 사람이 볼 대화가 새로 생기면 알린다(처음 불러올 때는 조용히)
  useEffect(() => {
    if (!allowed || !notify) return;
    const key = (r: AiBotRoomCard) => `${r.id}|${r.state}|${r.lastCustomerAt ?? ''}`;
    if (seen.current) {
      const fresh = needs.filter((r) => !seen.current!.has(key(r)));
      if (fresh.length === 1) {
        const r = fresh[0];
        toast.info(`상담봇 · ${r.customerLabel} 님 — ${r.draft?.handoffReason ? `봇이 넘겼어요: ${r.draft.handoffReason}` : STATE[r.state].label}`);
      } else if (fresh.length > 1) {
        toast.info(`상담봇 · 사람이 볼 대화 ${fresh.length}개가 새로 생겼어요.`);
      }
    }
    seen.current = new Set(needs.map(key));
  }, [needs, allowed, notify]);

  return { enabled, allowed, mine, needs, reload };
}

function useWorkCtx(brandId: string | null, brandName: string | null): AiBotCtx {
  return useMemo(
    () => ({
      settings: { brands: {}, paused: false, model: AI_CHATBOT_DEFAULT_MODEL },
      brandId: brandId ?? '',
      brandName: brandName ?? '브랜드',
      brand: DEFAULT_AI_CHATBOT_BRAND,
      canEdit: false,
      canWork: true,
      saveBrand: async () => false,
      applyChanges: async () => false,
      saveModel: async () => false,
    }),
    [brandId, brandName],
  );
}

/** 목록 — 한 줄에 상태·이름·시간, 아래 한 줄에 고객 말(또는 접촉 중). 많이 보이게 촘촘하게 */
function InboxList({ mine, needs, onOpen }: { mine: AiBotRoomCard[]; needs: AiBotRoomCard[]; onOpen: (id: string) => void }) {
  const [only, setOnly] = useState<'needs' | 'all'>('needs');
  const list = (only === 'needs' ? needs : mine).slice().sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state) || (b.lastCustomerAt ?? '').localeCompare(a.lastCustomerAt ?? ''));
  return (
    <>
      <div className="flex shrink-0 gap-1 px-3 pt-2" role="group" aria-label="보기">
        {(
          [
            ['needs', `사람이 볼 것 ${needs.length}`],
            ['all', `전체 ${mine.length}`],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            aria-pressed={only === k}
            onClick={() => setOnly(k)}
            className={`rounded-lg px-2.5 py-1 text-fluid-2xs ${only === k ? 'bg-slate-900 font-bold text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}
          >
            {label}
          </button>
        ))}
      </div>
      <ul className="flex min-h-0 flex-1 flex-col overflow-y-auto px-1.5 py-1.5">
        {list.length === 0 ? (
          <li className="py-10 text-center text-fluid-sm text-slate-500">{only === 'needs' ? '지금 사람이 볼 대화가 없어요.' : '진행 중인 대화가 없어요.'}</li>
        ) : (
          list.map((r) => {
            const s = STATE[r.state];
            const who = whoLine(r);
            const line = r.takeoverBy ? who : r.lastCustomer ?? who;
            return (
              <li key={r.id} className="border-b border-slate-100 last:border-b-0">
                <button
                  type="button"
                  onClick={() => onOpen(r.id)}
                  title={[r.lastCustomer, who].filter(Boolean).join('\n')}
                  className="flex w-full flex-col gap-0.5 rounded-lg px-1.5 py-1.5 text-left hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
                >
                  <span className="flex min-w-0 items-center gap-1.5">
                    <span className={`shrink-0 rounded px-1.5 text-fluid-2xs font-bold leading-5 ${s.chip}`}>{s.label}</span>
                    <span className="truncate text-fluid-xs font-bold text-slate-900">{r.customerLabel}</span>
                    {r.channel !== 'soomgo' ? <span className="shrink-0 text-fluid-2xs text-slate-500">{CHANNEL[r.channel] ?? r.channel}</span> : null}
                    <span className="flex-1" />
                    <span className="shrink-0 text-fluid-2xs tabular-nums text-slate-500">{ago(r.lastCustomerAt)}</span>
                  </span>
                  {line ? <span className={`truncate text-fluid-2xs ${r.takeoverBy ? 'font-bold text-violet-800' : 'text-slate-600'}`}>{line}</span> : null}
                </button>
              </li>
            );
          })
        )}
      </ul>
    </>
  );
}

/** 새 창으로 열기 — 듀얼 모니터 옆 화면에 세로로 길게 */
function openAiBotWindow(brandId: string | null, brandName: string | null) {
  const q = new URLSearchParams();
  if (brandId) q.set('brand', brandId);
  if (brandName) q.set('name', brandName);
  const w = 420;
  const h = Math.max(600, (window.screen?.availHeight ?? 900) - 40);
  const left = Math.max(0, (window.screenX ?? 0) + (window.outerWidth ?? 1200));
  const win = window.open(`${window.location.origin}/admin/crm/aibot-window?${q}`, 'cbiseo-aibot-inbox', `popup=yes,width=${w},height=${h},left=${left},top=0`);
  if (!win) toast.error('새 창이 막혔어요. 주소창 오른쪽에서 팝업을 허용해 주세요.');
  else win.focus();
}

/**
 * CRM 위쪽 「상담봇」 — AI 상담봇 관제에 올라온 대화를 마케터도 본다.
 * 숫자는 사람이 볼 대화(확인 기다림·답할 차례), 새로 생기면 알림. 누르면 대화 창이 열리고,
 * 그 창에서 숨고·미소 방을 열면 그 방은 이 마케터가 맡은 것으로 바뀐다(봇이 끼어들지 않게).
 */
export function CrmAiBotInbox({ brandId, brandName }: { brandId: string | null; brandName: string | null }) {
  const { enabled, allowed, mine, needs, reload } = useAiBotInbox(brandId, true);
  const [open, setOpen] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const ctx = useWorkCtx(brandId, brandName);

  if (!enabled || !allowed) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        title="AI 상담봇 관제에 올라온 고객 대화"
        className={`relative inline-flex h-8 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-fluid-xs font-semibold whitespace-nowrap ${
          needs.length ? 'border-amber-300/70 bg-amber-500/25 text-amber-50 hover:bg-amber-500/35' : 'border-slate-400/40 bg-white/10 text-slate-100 hover:bg-white/20'
        }`}
      >
        상담봇
        {needs.length ? <span className="rounded-full bg-amber-300 px-1.5 text-fluid-2xs font-bold tabular-nums text-slate-900">{needs.length}</span> : null}
      </button>
      {open
        ? createPortal(
            <aside
              aria-label="상담봇 대화"
              className="fixed right-0 top-0 z-[800] flex h-full w-[min(360px,100vw)] flex-col bg-white text-slate-900 shadow-2xl"
              style={{ paddingTop: 'env(safe-area-inset-top, 0px)', paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
            >
              <header className="flex shrink-0 items-center gap-1.5 border-b border-slate-200 px-3 py-2">
                <h2 className="text-fluid-sm font-bold">상담봇 대화</h2>
                {brandName ? <span className="truncate text-fluid-2xs text-slate-500">{brandName}</span> : null}
                <span className="flex-1" />
                <button
                  type="button"
                  onClick={() => {
                    openAiBotWindow(brandId, brandName);
                    setOpen(false);
                  }}
                  className="rounded-lg px-2 py-1 text-fluid-xs text-slate-700 hover:bg-slate-100"
                >
                  새 창으로
                </button>
                <button type="button" onClick={() => setOpen(false)} className="rounded-lg px-2 py-1 text-fluid-xs text-slate-700 hover:bg-slate-100">
                  닫기
                </button>
              </header>
              <InboxList mine={mine} needs={needs} onOpen={setOpenId} />
            </aside>,
            document.body,
          )
        : null}
      {openId ? <RoomModal id={openId} ctx={ctx} runner={NOOP_RUNNER} brandTag={() => null} claimOnOpen onClose={() => setOpenId(null)} onChanged={reload} /> : null}
    </>
  );
}

/** 새 창 — 목록만 세로로 길게. 대화를 누르면 같은 창에 대화 창이 뜬다 */
export function CrmAiBotWindowPage() {
  const params = new URLSearchParams(window.location.search);
  const brandId = params.get('brand');
  const brandName = params.get('name');
  const { enabled, allowed, mine, needs, reload } = useAiBotInbox(brandId, true);
  const [openId, setOpenId] = useState<string | null>(null);
  const ctx = useWorkCtx(brandId, brandName);
  useEffect(() => {
    document.title = `상담봇 대화${brandName ? ` · ${brandName}` : ''} (${needs.length})`;
  }, [needs.length, brandName]);

  return (
    <div className="flex h-dvh flex-col bg-white text-slate-900" style={{ paddingTop: 'env(safe-area-inset-top, 0px)', paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}>
      <header className="flex shrink-0 items-center gap-1.5 border-b border-slate-200 px-3 py-2">
        <h1 className="text-fluid-sm font-bold">상담봇 대화</h1>
        {brandName ? <span className="truncate text-fluid-2xs text-slate-500">{brandName}</span> : null}
        <span className="flex-1" />
        <button type="button" onClick={() => void reload()} className="rounded-lg px-2 py-1 text-fluid-xs text-slate-700 hover:bg-slate-100">
          새로고침
        </button>
      </header>
      {!enabled || !allowed ? (
        <p className="p-6 text-center text-fluid-sm text-slate-500">{enabled ? '관리자가 CRM 상담봇 알림을 꺼 두었어요.' : 'AI 상담봇을 쓰는 업체만 볼 수 있어요.'}</p>
      ) : (
        <InboxList mine={mine} needs={needs} onOpen={setOpenId} />
      )}
      {openId ? <RoomModal id={openId} ctx={ctx} runner={NOOP_RUNNER} brandTag={() => null} claimOnOpen onClose={() => setOpenId(null)} onChanged={reload} /> : null}
    </div>
  );
}

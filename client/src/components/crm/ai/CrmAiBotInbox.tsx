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

/**
 * CRM 위쪽 「상담봇」 — AI 상담봇 관제에 올라온 대화를 마케터도 본다.
 * 숫자는 사람이 볼 대화(확인 기다림·답할 차례), 새로 생기면 알림. 누르면 대화 창이 열리고,
 * 그 창에서 숨고·미소 방을 열면 그 방은 이 마케터가 맡은 것으로 바뀐다(봇이 끼어들지 않게).
 */
export function CrmAiBotInbox({ brandId, brandName }: { brandId: string | null; brandName: string | null }) {
  const { features } = useTenantCapabilities();
  const enabled = Boolean(features?.includes('mod_ai_chatbot'));
  const [allowed, setAllowed] = useState(false);
  const [rooms, setRooms] = useState<AiBotRoomCard[]>([]);
  const [open, setOpen] = useState(false);
  const [only, setOnly] = useState<'needs' | 'all'>('needs');
  const [openId, setOpenId] = useState<string | null>(null);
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
    if (!allowed) return;
    const ids = new Set(needs.map((r) => `${r.id}|${r.state}|${r.lastCustomerAt ?? ''}`));
    if (seen.current) {
      const fresh = needs.filter((r) => !seen.current!.has(`${r.id}|${r.state}|${r.lastCustomerAt ?? ''}`));
      if (fresh.length === 1) {
        const r = fresh[0];
        toast.info(`상담봇 · ${r.customerLabel} 님 — ${r.draft?.handoffReason ? `봇이 넘겼어요: ${r.draft.handoffReason}` : STATE[r.state].label}`);
      } else if (fresh.length > 1) {
        toast.info(`상담봇 · 사람이 볼 대화 ${fresh.length}개가 새로 생겼어요.`);
      }
    }
    seen.current = ids;
  }, [needs, allowed]);

  const ctx: AiBotCtx = useMemo(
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

  if (!enabled || !allowed) return null;
  const list = (only === 'needs' ? needs : mine).slice().sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state));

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
              className="fixed right-0 top-0 z-[800] flex h-full w-[min(400px,100vw)] flex-col bg-white text-slate-900 shadow-2xl"
              style={{ paddingTop: 'env(safe-area-inset-top, 0px)', paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
            >
              <header className="flex items-center gap-2 border-b border-slate-200 px-4 py-3">
                <h2 className="text-fluid-base font-bold">상담봇 대화</h2>
                {brandName ? <span className="text-fluid-xs text-slate-500">{brandName}</span> : null}
                <span className="flex-1" />
                <button type="button" onClick={() => setOpen(false)} className="rounded-lg px-2 py-1 text-fluid-sm text-slate-600 hover:bg-slate-100">
                  닫기
                </button>
              </header>
              <div className="flex gap-1 px-4 pt-3" role="group" aria-label="보기">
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
                    className={`rounded-lg px-3 py-1.5 text-fluid-xs ${only === k ? 'bg-slate-900 font-bold text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <ul className="flex flex-1 flex-col gap-2 overflow-y-auto px-4 py-3">
                {list.length === 0 ? (
                  <li className="py-10 text-center text-fluid-sm text-slate-500">{only === 'needs' ? '지금 사람이 볼 대화가 없어요.' : '진행 중인 대화가 없어요.'}</li>
                ) : (
                  list.map((r) => {
                    const s = STATE[r.state];
                    const who = whoLine(r);
                    return (
                      <li key={r.id}>
                        <button
                          type="button"
                          onClick={() => setOpenId(r.id)}
                          className={`flex w-full flex-col gap-1.5 rounded-xl px-3 py-2.5 text-left hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 ${
                            r.state === 'wait' ? 'ring-1 ring-inset ring-amber-500' : 'ring-1 ring-inset ring-slate-200'
                          }`}
                        >
                          <span className="flex items-center gap-1.5">
                            <span className={`rounded-full px-2 py-0.5 text-fluid-2xs font-bold ${s.chip}`}>{s.label}</span>
                            <span className="text-fluid-2xs text-slate-500">{CHANNEL[r.channel] ?? r.channel}</span>
                            <span className="flex-1" />
                            <span className="text-fluid-2xs tabular-nums text-slate-500">{ago(r.lastCustomerAt)}</span>
                          </span>
                          <span className="text-fluid-sm font-bold">{r.customerLabel}</span>
                          {r.lastCustomer ? <span className="line-clamp-2 text-fluid-xs leading-relaxed text-slate-700">{r.lastCustomer}</span> : null}
                          {who ? <span className={`text-fluid-2xs font-bold ${r.takeoverBy ? 'text-violet-800' : 'text-slate-500'}`}>{who}</span> : null}
                        </button>
                      </li>
                    );
                  })
                )}
              </ul>
              <p className="border-t border-slate-200 px-4 py-2.5 text-fluid-2xs leading-relaxed text-slate-500">대화 창에서 「숨고 채팅방 열기」를 누르면 그 방은 내가 맡은 것으로 바뀌고, 봇은 그 방에 초안을 쓰지 않아요.</p>
            </aside>,
            document.body,
          )
        : null}
      {openId ? (
        <RoomModal
          id={openId}
          ctx={ctx}
          runner={NOOP_RUNNER}
          brandTag={() => null}
          claimOnOpen
          onClose={() => setOpenId(null)}
          onChanged={reload}
        />
      ) : null}
    </>
  );
}

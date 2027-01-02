import { useCallback, useEffect, useMemo, useState } from 'react';
import { getToken } from '../../../stores/auth';
import { toast, confirmDialog } from '../../../components/ui/Toast';
import { Button } from '../../../components/ui/Button';
import { fetchAiBotEvents, hideAiBotRoom, patchAiBotRoom, type AiBotRoomEvent } from '../../../api/aiChatbot';
import { CARD } from './aiBotShared';
import { useAiBotLive } from './useAiBotLive';

/** 작업 종류 이름 */
export const EVENT_LABEL: Record<string, string> = {
  remove: '목록에서 뺌',
  takeover: '맡음',
  release: '봇에게 돌려줌',
  send: '직접 답',
  draft_send: '초안 보냄',
  draft_dismiss: '초안 버림',
  phrase: '내 문구',
  photo: '사진',
  quote: '견적보내기',
  action: '고용요청·일정',
  redraft: '초안 다시 쓰기',
  favorite: '즐겨찾기',
  call_done: '통화 완료',
  revise: '고쳐 쓰기',
  done: '상담 완료',
  reopen: '다시 올림',
  hide: '닫기(본인만)',
  step: '단계 바꿈',
};
const EVENT_TONE: Record<string, string> = {
  remove: 'bg-rose-100 text-rose-900',
  done: 'bg-emerald-100 text-emerald-900',
  hide: 'bg-slate-200 text-slate-700',
  takeover: 'bg-violet-100 text-violet-900',
  release: 'bg-blue-100 text-blue-900',
  quote: 'bg-emerald-100 text-emerald-900',
  draft_dismiss: 'bg-slate-200 text-slate-700',
};

function when(iso: string): string {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/**
 * 목록에서 빼기 — 관제·CRM 목록에서 사라진다(고객이 다시 말을 걸면 다시 나타난다).
 * 누가 뺐는지는 작업 기록에 남는다. 뺐으면 true
 */
export async function removeRoomFromList(roomId: string, customerLabel: string): Promise<boolean> {
  const t = getToken();
  if (!t) return false;
  const ok = await confirmDialog({
    title: `${customerLabel} 님 대화를 목록에서 뺄까요?`,
    body: '관제·CRM 상담봇 목록에서 사라지고, 기다리던 봇 초안은 버려요. 고객이 다시 말을 걸면 다시 나타나요. 누가 뺐는지는 작업 기록에 남아요.',
    confirmLabel: '목록에서 빼기',
  });
  if (!ok) return false;
  try {
    await patchAiBotRoom(t, roomId, { end: true });
    toast.success(`${customerLabel} 님 대화를 목록에서 뺐어요.`);
    return true;
  } catch (e) {
    toast.error(e instanceof Error ? e.message : '빼지 못했어요.');
    return false;
  }
}

/**
 * 카드·줄 안의 「닫기」(×) — 내 목록에서만 사라진다(다른 직원 목록에는 그대로). 고객이 새로 말하면 내 목록에도 다시 나타난다.
 * 모두의 목록에서 내리는 것은 대화창의 「상담 완료」. 카드(단추) 안에 들어가므로 눌리는 글자로
 */
export function RemoveRoomButton({ roomId, customerLabel, onRemoved, compact }: { roomId: string; customerLabel: string; onRemoved?: () => void; compact?: boolean }) {
  const go = async (e: { stopPropagation: () => void; preventDefault: () => void }) => {
    e.stopPropagation();
    e.preventDefault();
    const t = getToken();
    if (!t) return;
    try {
      // 확인 창 없이 바로 닫는다(여러 방을 연달아 닫기 좋게) — 고객이 다시 말하면 다시 뜬다
      await hideAiBotRoom(t, roomId);
      onRemoved?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '닫지 못했어요.');
    }
  };
  return (
    <span
      role="button"
      tabIndex={0}
      aria-label={`${customerLabel} 님 대화 내 목록에서 닫기`}
      title="닫기 — 내 목록에서만 사라져요"
      onClick={(e) => void go(e)}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && void go(e)}
      className={`inline-flex shrink-0 cursor-pointer items-center justify-center rounded-md text-slate-400 hover:bg-rose-50 hover:text-rose-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 ${compact ? 'size-5 text-fluid-xs' : 'size-6 text-fluid-sm'}`}
    >
      ✕
    </span>
  );
}

/** 기록 줄들 */
export function EventRows({ items, showCustomer }: { items: AiBotRoomEvent[]; showCustomer?: boolean }) {
  if (!items.length) return <p className="py-3 text-center text-fluid-xs text-slate-500">아직 기록이 없어요.</p>;
  return (
    <ul className="flex flex-col">
      {items.map((e) => (
        <li key={e.id} className="flex min-w-0 items-baseline gap-2 border-b border-slate-100 py-1.5 last:border-b-0">
          <span className="shrink-0 text-fluid-2xs tabular-nums text-slate-500">{when(e.createdAt)}</span>
          <span className="shrink-0 text-fluid-xs font-bold text-slate-900">{e.userName || '알 수 없음'}</span>
          <span className={`shrink-0 rounded px-1.5 text-fluid-2xs font-bold leading-5 ${EVENT_TONE[e.action] ?? 'bg-slate-100 text-slate-800'}`}>{EVENT_LABEL[e.action] ?? e.action}</span>
          {showCustomer ? (
            <span className="shrink-0 text-fluid-xs text-slate-700">
              {e.customerLabel || '고객'}
              <span className="ml-1 text-fluid-2xs text-slate-500">{e.channel === 'miso' ? '미소' : '숨고'}</span>
            </span>
          ) : null}
          {e.detail ? <span className="min-w-0 truncate text-fluid-2xs text-slate-500" title={e.detail}>{e.detail}</span> : null}
        </li>
      ))}
    </ul>
  );
}

/** 한 방의 작업 기록 — 대화 창 안 */
export function RoomEventLog({ chatId, channel }: { chatId: string; channel: string }) {
  const [items, setItems] = useState<AiBotRoomEvent[] | null>(null);
  const load = useCallback(() => {
    const t = getToken();
    if (!t) return;
    void fetchAiBotEvents(t, { chatId, channel })
      .then((r) => setItems(r.items))
      .catch(() => setItems([]));
  }, [chatId, channel]);
  useEffect(load, [load]);
  useAiBotLive((what, chats) => {
    if ((what === 'rooms' || what === 'outbox') && (!chats || chats.includes(`${channel}:${chatId}`))) load();
  });
  return (
    <details className="flex flex-col gap-1.5">
      <summary className="cursor-pointer text-fluid-sm font-bold text-slate-900">작업 기록 {items ? items.length : ''}</summary>
      <div className="mt-1.5 max-h-56 overflow-y-auto">{items ? <EventRows items={items} /> : <p className="text-fluid-xs text-slate-400">불러오는 중…</p>}</div>
    </details>
  );
}

/** 「작업 기록」 화면 — 누가 어떤 채팅방을 빼고·맡고·보냈는지 */
export function AiBotWorkLog() {
  const [items, setItems] = useState<AiBotRoomEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [action, setAction] = useState('');
  const [user, setUser] = useState('');
  const [q, setQ] = useState('');
  const load = useCallback(() => {
    const t = getToken();
    if (!t) return;
    setLoading(true);
    void fetchAiBotEvents(t, { action: action || undefined })
      .then((r) => setItems(r.items))
      .catch((e) => toast.error(e instanceof Error ? e.message : '불러오지 못했어요.'))
      .finally(() => setLoading(false));
  }, [action]);
  useEffect(load, [load]);
  const users = useMemo(() => [...new Set(items.map((e) => e.userName).filter(Boolean))], [items]);
  const shown = items.filter((e) => (!user || e.userName === user) && (!q.trim() || e.customerLabel.includes(q.trim()) || e.detail.includes(q.trim())));
  const sel = 'h-9 rounded-lg bg-field px-3 text-fluid-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-300';
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label="작업" value={action} onChange={(e) => setAction(e.target.value)} className={sel}>
          <option value="">모든 작업</option>
          {Object.entries(EVENT_LABEL).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <select aria-label="직원" value={user} onChange={(e) => setUser(e.target.value)} className={sel}>
          <option value="">모든 직원</option>
          {users.map((u) => (
            <option key={u} value={u}>
              {u}
            </option>
          ))}
        </select>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="고객 이름·내용 찾기" aria-label="찾기" className={`${sel} w-48`} />
        <span className="flex-1" />
        <Button size="sm" onClick={load}>
          새로고침
        </Button>
      </div>
      <div className={`${CARD} px-4 py-2`}>{loading ? <p className="py-6 text-center text-fluid-sm text-slate-400">불러오는 중…</p> : <EventRows items={shown} showCustomer />}</div>
      <p className="text-fluid-2xs text-slate-500">최근 500건까지 보여요. 기록은 지워지지 않아요.</p>
    </div>
  );
}

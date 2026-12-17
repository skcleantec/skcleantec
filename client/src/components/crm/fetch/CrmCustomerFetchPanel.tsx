import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { getToken } from '../../../stores/auth';
import { soomgoExtRequest } from '../../../api/soomgoExtension';
import {
  DEFAULT_CUSTOMER_FETCH_CONFIG,
  clearCustomerFetch,
  deleteCustomerFetchItems,
  getCustomerFetch,
  matchCustomerFetchRow,
  saveCustomerFetchConfig,
  setCustomerFetchItemStatus,
  submitCustomerFetchScan,
  type CustomerFetchConfig,
  type CustomerFetchItem,
  type CustomerFetchState,
  type SoomgoListRow,
} from '../../../api/crmCustomerFetch';

/** CRM 화면이 배지 숫자를 보여 주고 창을 여닫을 수 있게 — 목록은 여기서 한 번만 들고 있는다 */
export function useCrmCustomerFetch(operatingCompanyId: string | null, enabled: boolean) {
  const [state, setState] = useState<CustomerFetchState | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const token = getToken();
    if (!token || !enabled) return;
    try {
      setState(await getCustomerFetch(token, operatingCompanyId));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : '목록을 불러오지 못했어요.');
    }
  }, [enabled, operatingCompanyId]);

  useEffect(() => {
    setState(null);
    void reload();
  }, [reload]);

  const todoCount = useMemo(() => (state?.items ?? []).filter((it) => it.status === 'todo').length, [state]);
  return { state, setState, error, setError, reload, todoCount };
}

export type CrmCustomerFetchStore = ReturnType<typeof useCrmCustomerFetch>;

export function CrmIconCustomerFetch({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 5h16M4 10h10M4 15h7" />
      <circle cx="17" cy="16" r="3.2" />
      <path d="M19.4 18.4L21.5 20.5" />
    </svg>
  );
}

const smallBtn = 'shrink-0 rounded-md border px-2 py-0.5 text-[11px] leading-[18px] touch-manipulation disabled:opacity-40';
const rowBtn = 'shrink-0 rounded border bg-white px-1.5 text-[10px] leading-[18px] disabled:opacity-40';

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** 걸린 말을 노랗게 */
function highlight(text: string, words: string[]): ReactNode {
  const list = words.filter((w) => w && !w.startsWith('📷') && w !== '안 읽음');
  if (!list.length) return text;
  // 이모지는 「모양 고르기」 표시가 있든 없든 칠해지게
  const re = new RegExp(`(${list.map((w) => [...w.replace(/[\uFE0E\uFE0F]/g, '')].map((ch) => `${escapeRe(ch)}[\\uFE0E\\uFE0F]?`).join('')).join('|')})`, 'gi');
  return text.split(re).map((part, i) =>
    i % 2 === 1 ? (
      <mark key={i} className="rounded-sm bg-amber-200 px-0.5 text-amber-900">
        {part}
      </mark>
    ) : (
      part
    ),
  );
}

function hhmm(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

type Tab = 'todo' | 'done' | 'all';

export function CrmCustomerFetchPanel({
  open,
  onClose,
  store,
  operatingCompanyId,
  brandName,
  /** 숨고 연동 확장으로 연결돼 있을 때만 스캔할 수 있다 */
  canScan,
  onOpenChat,
}: {
  open: boolean;
  onClose: () => void;
  store: CrmCustomerFetchStore;
  operatingCompanyId: string | null;
  brandName?: string | null;
  canScan: boolean;
  onOpenChat: (chatId: string) => void;
}) {
  const { state, setState, error, setError, reload } = store;
  const [tab, setTab] = useState<Tab>('todo');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const scanRun = useRef(0);

  useEffect(() => {
    if (open) void reload();
  }, [open, reload]);

  const config = state?.config ?? DEFAULT_CUSTOMER_FETCH_CONFIG;
  const items = state?.items ?? [];
  const todo = items.filter((it) => it.status === 'todo');
  const done = items.filter((it) => it.status === 'done');
  const shown = tab === 'todo' ? todo : tab === 'done' ? done : items;
  const newCount = todo.filter((it) => it.isNew).length;
  const hasCondition = config.include.length > 0 || config.photo || config.unread;

  const run = useCallback(
    async (fn: (token: string) => Promise<CustomerFetchState>) => {
      const token = getToken();
      if (!token) return;
      setBusy(true);
      try {
        const next = await fn(token);
        setState(next);
        setError(null);
        return next;
      } catch (e) {
        setError(e instanceof Error ? e.message : '처리하지 못했어요.');
        return undefined;
      } finally {
        setBusy(false);
      }
    },
    [setState, setError],
  );

  const scan = useCallback(async () => {
    if (!hasCondition) {
      setSettingsOpen(true);
      return;
    }
    const token = getToken();
    if (!token) return;
    const my = ++scanRun.current;
    setScanning(true);
    setNotice(null);
    setError(null);
    try {
      const res = await soomgoExtRequest('learnListRooms', { limit: config.limit }, 420000);
      if (my !== scanRun.current) return;
      if (!res.ok) throw new Error(res.error ?? '숨고 목록을 읽지 못했어요.');
      const rows = ((res as { rows?: SoomgoListRow[] }).rows ?? []).filter((r) => r && r.chatId);
      const matched = rows
        .map((r) => ({ r, hit: matchCustomerFetchRow(r, config) }))
        .filter((x) => x.hit.length > 0)
        .map(({ r, hit }) => ({
          chatId: String(r.chatId),
          customerName: r.customerName ?? null,
          preview: r.preview ?? null,
          region: r.region ?? null,
          timeText: r.timeText ?? null,
          matched: hit,
        }));
      const next = await submitCustomerFetchScan(token, operatingCompanyId, rows.length, matched);
      if (my !== scanRun.current) return;
      setState(next);
      setTab('todo');
      setNotice(
        matched.length === 0
          ? `${rows.length}개 방을 훑었는데 조건에 걸린 사람이 없어요. 조건의 말·이모지를 숨고 목록에 보이는 그대로 넣었는지 확인해 주세요.`
          : `${rows.length}개 방을 훑어 ${matched.length}명이 걸렸고, 새로 ${next.added ?? 0}명을 넣었어요.`,
      );
    } catch (e) {
      if (my === scanRun.current) setError(e instanceof Error ? e.message : '스캔하지 못했어요.');
    } finally {
      if (my === scanRun.current) setScanning(false);
    }
  }, [config, hasCondition, operatingCompanyId, setError, setState]);

  const stopScan = () => {
    scanRun.current += 1;
    setScanning(false);
    setNotice('스캔을 멈췄어요. 목록은 그대로예요.');
  };

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const allShownSelected = shown.length > 0 && shown.every((it) => selected.has(it.id));
  const toggleAll = () => setSelected(allShownSelected ? new Set() : new Set(shown.map((it) => it.id)));

  const removeIds = async (ids: string[]) => {
    if (!ids.length) return;
    await run((t) => deleteCustomerFetchItems(t, operatingCompanyId, ids));
    setSelected((prev) => new Set([...prev].filter((id) => !ids.includes(id))));
  };

  const openChat = (it: CustomerFetchItem) => {
    setActiveChatId(it.chatId);
    onOpenChat(it.chatId);
  };

  if (typeof document === 'undefined') return null;

  const selectedCount = [...selected].filter((id) => items.some((it) => it.id === id)).length;

  return createPortal(
    <>
      {/* 뒤 화면(접수란·스크립트)을 그대로 쓸 수 있게 어두운 막 없이 오른쪽에 붙는다 */}
      <aside
        className={[
          'fixed right-0 top-0 z-[170] flex h-full w-[min(540px,96vw)] flex-col border-l border-slate-200 bg-white shadow-2xl',
          'transition-transform duration-300 ease-out motion-reduce:transition-none',
          open ? 'translate-x-0' : 'pointer-events-none translate-x-full',
        ].join(' ')}
        role="dialog"
        aria-label="고객 갖고오기"
        aria-hidden={!open}
      >
        {/* 머리 */}
        <div className="flex shrink-0 items-center gap-2 border-b border-slate-200 px-3 py-2">
          <h2 className="shrink-0 text-fluid-sm font-bold text-slate-900">고객 갖고오기</h2>
          <span className="min-w-0 flex-1 truncate text-[11px] text-slate-400">
            {brandName ? `${brandName} · ` : ''}
            {state?.lastScanAt ? `스캔 ${hhmm(state.lastScanAt)} · ${state.lastScanCount ?? 0}개 훑음` : '아직 스캔 안 함'}
          </span>
          <button
            type="button"
            onClick={() => void scan()}
            disabled={scanning || busy || !canScan}
            title={canScan ? '숨고 채팅 목록을 훑어 조건에 맞는 고객을 넣어요' : '숨고 연동(크롬 확장)이 연결돼 있을 때 쓸 수 있어요'}
            className={`${smallBtn} border-indigo-600 bg-indigo-600 font-semibold text-white hover:bg-indigo-700`}
          >
            {scanning ? '스캔 중…' : '지금 스캔'}
          </button>
          <button type="button" onClick={onClose} className={`${smallBtn} border-slate-300 text-slate-600 hover:bg-slate-50`}>
            닫기
          </button>
        </div>

        {/* 조건 한 줄 — 많으면 옆으로 넘긴다 */}
        <div className="flex shrink-0 items-center gap-1.5 border-b border-slate-200 bg-slate-50 px-3 py-1.5">
          {scanning ? (
            <>
              <div className="h-1 min-w-0 flex-1 overflow-hidden rounded-full bg-slate-200">
                <div className="h-1 w-1/3 animate-pulse rounded-full bg-indigo-500" />
              </div>
              <span className="shrink-0 text-[10px] text-slate-500">숨고 목록 {config.limit}개 읽는 중 — 숨고 창을 그대로 두세요</span>
              <button type="button" onClick={stopScan} className="shrink-0 text-[10px] text-rose-600 underline">
                멈추기
              </button>
            </>
          ) : (
            <>
              <span className="shrink-0 text-[10px] font-semibold text-slate-500">조건</span>
              <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto whitespace-nowrap [scrollbar-width:thin]">
                {!hasCondition ? <span className="text-[11px] text-slate-400">찾을 말·이모지를 「설정」에서 넣어 주세요</span> : null}
                {config.include.map((w) => (
                  <span key={`i-${w}`} className="shrink-0 rounded-full border border-indigo-200 bg-white px-1.5 py-px text-[11px] text-indigo-800">
                    {w}
                  </span>
                ))}
                {config.photo ? <span className="shrink-0 rounded-full border border-indigo-200 bg-white px-1.5 py-px text-[11px] text-indigo-800">📷 사진 보냄</span> : null}
                {config.unread ? <span className="shrink-0 rounded-full border border-indigo-200 bg-white px-1.5 py-px text-[11px] text-indigo-800">안 읽음</span> : null}
                {config.exclude.map((w) => (
                  <span key={`x-${w}`} className="shrink-0 rounded-full border border-slate-200 bg-white px-1.5 py-px text-[11px] text-slate-400 line-through">
                    {w}
                  </span>
                ))}
              </div>
              <button type="button" onClick={() => setSettingsOpen(true)} className={`${smallBtn} border-slate-300 bg-white text-slate-700 hover:bg-slate-50`}>
                설정
              </button>
            </>
          )}
        </div>

        {/* 탭 */}
        <div className="flex shrink-0 items-center gap-1 border-b border-slate-200 px-3 py-1">
          {(
            [
              ['todo', `남은 ${todo.length}`],
              ['done', `완료 ${done.length}`],
              ['all', `전체 ${items.length}`],
            ] as [Tab, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`rounded-md px-2 py-0.5 text-[11px] ${tab === id ? 'bg-slate-900 font-semibold text-white' : 'text-slate-600 hover:bg-slate-100'}`}
            >
              {label}
            </button>
          ))}
          {newCount > 0 ? <span className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-px text-[10px] text-emerald-700">새로 {newCount}명</span> : null}
          <span className="flex-1" />
          <label className="flex items-center gap-1 text-[10px] text-slate-500">
            <input type="checkbox" className="h-3 w-3 rounded" checked={allShownSelected} onChange={toggleAll} disabled={!shown.length} /> 전체
          </label>
        </div>

        {error ? <p className="shrink-0 border-b border-rose-100 bg-rose-50 px-3 py-1 text-[11px] text-rose-700">{error}</p> : null}
        {notice && !error ? <p className="shrink-0 border-b border-emerald-100 bg-emerald-50 px-3 py-1 text-[11px] text-emerald-800">{notice}</p> : null}

        {/* 목록 — 한 사람 한 줄 */}
        <div className="min-h-0 flex-1 divide-y divide-slate-100 overflow-y-auto text-[12px]">
          {shown.length === 0 ? (
            <div className="px-4 py-8 text-center">
              <p className="text-fluid-xs font-semibold text-slate-700">
                {items.length === 0 ? '아직 갖고온 고객이 없어요' : tab === 'todo' ? '남은 사람이 없어요' : '완료한 사람이 없어요'}
              </p>
              {items.length === 0 ? <p className="mt-1 text-[11px] text-slate-500">「설정」에서 찾을 말·이모지를 넣고 「지금 스캔」을 눌러 주세요.</p> : null}
            </div>
          ) : (
            shown.map((it) => {
              const isDone = it.status === 'done';
              const active = activeChatId === it.chatId && !isDone;
              return (
                <div
                  key={it.id}
                  className={`flex h-[26px] items-center gap-1.5 px-3 ${active ? 'bg-indigo-50' : isDone ? 'bg-slate-50 text-slate-400' : 'hover:bg-slate-50'}`}
                >
                  <input type="checkbox" className="h-3 w-3 shrink-0 rounded" checked={selected.has(it.id)} onChange={() => toggle(it.id)} />
                  <span className={`w-5 shrink-0 text-center text-[10px] font-bold tabular-nums ${isDone ? 'text-emerald-600' : active ? 'text-indigo-600' : 'text-slate-400'}`}>
                    {isDone ? '✓' : it.seq}
                  </span>
                  <span className={`w-[64px] shrink-0 truncate font-semibold ${isDone ? 'line-through' : 'text-slate-900'}`} title={it.customerName ?? ''}>
                    {it.customerName || '(이름 없음)'}
                  </span>
                  <span className={`min-w-0 flex-1 truncate ${isDone ? '' : 'text-slate-600'}`} title={[it.preview, it.region].filter(Boolean).join(' · ')}>
                    {it.preview ? (isDone ? it.preview : highlight(it.preview, it.matched)) : <span className="text-slate-400">{it.matched.join(' · ')}</span>}
                  </span>
                  {active ? <span className="shrink-0 rounded bg-indigo-600 px-1 text-[9px] font-semibold text-white">여는 중</span> : null}
                  {it.isNew && !isDone && !active ? <span className="shrink-0 rounded border border-emerald-200 bg-emerald-50 px-1 text-[9px] text-emerald-700">새로</span> : null}
                  <span className="shrink-0 text-right text-[10px] text-slate-400">
                    {isDone ? `${hhmm(it.doneAt)} ${it.doneByName ?? ''}`.trim() : it.timeText ?? ''}
                  </span>
                  {isDone ? (
                    <button type="button" disabled={busy} onClick={() => void run((t) => setCustomerFetchItemStatus(t, it.id, 'todo'))} className={`${rowBtn} border-slate-200 text-slate-500`}>
                      되돌리기
                    </button>
                  ) : (
                    <>
                      <button type="button" onClick={() => openChat(it)} className={`${rowBtn} border-slate-200 text-slate-600 hover:bg-slate-50`} title="숨고 방을 열고 접수란에 불러와요">
                        열기
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void run((t) => setCustomerFetchItemStatus(t, it.id, 'done'))}
                        className={`${rowBtn} border-emerald-300 font-semibold text-emerald-700 hover:bg-emerald-50`}
                      >
                        완료
                      </button>
                    </>
                  )}
                  <button type="button" disabled={busy} onClick={() => void removeIds([it.id])} className="shrink-0 px-0.5 text-[11px] text-slate-300 hover:text-rose-500" title="목록에서 빼기" aria-label="목록에서 빼기">
                    ✕
                  </button>
                </div>
              );
            })
          )}
        </div>

        {/* 아래 단추 — 시스템 바에 가리지 않게 아래 여백 */}
        <div className="flex shrink-0 items-center gap-1.5 border-t border-slate-200 px-3 py-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))]">
          <button type="button" disabled={busy || selectedCount === 0} onClick={() => void removeIds([...selected])} className={`${smallBtn} border-slate-300 text-slate-700 hover:bg-slate-50`}>
            선택 삭제{selectedCount ? ` ${selectedCount}` : ''}
          </button>
          <button type="button" disabled={busy || done.length === 0} onClick={() => void run((t) => clearCustomerFetch(t, operatingCompanyId, 'done'))} className={`${smallBtn} border-slate-300 text-slate-700 hover:bg-slate-50`}>
            완료 지우기
          </button>
          <span className="flex-1" />
          <button type="button" disabled={busy || items.length === 0} onClick={() => setResetOpen(true)} className={`${smallBtn} border-rose-200 font-semibold text-rose-600 hover:bg-rose-50`}>
            초기화
          </button>
          <button type="button" onClick={onClose} className={`${smallBtn} border-slate-900 bg-slate-900 font-semibold text-white`}>
            닫기
          </button>
        </div>
      </aside>

      {settingsOpen ? (
        <SettingsModal
          config={config}
          saving={busy}
          onClose={() => setSettingsOpen(false)}
          onSave={async (next) => {
            const ok = await run((t) => saveCustomerFetchConfig(t, operatingCompanyId, next));
            if (ok) setSettingsOpen(false);
          }}
        />
      ) : null}

      {resetOpen ? (
        <div className="fixed inset-0 z-[240] flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
          <div className="w-[300px] rounded-2xl border border-slate-200 bg-white p-4 text-center shadow-xl">
            <div className="mx-auto flex h-9 w-9 items-center justify-center rounded-full bg-rose-50 text-rose-600">!</div>
            <p className="mt-2 text-fluid-sm font-bold text-slate-900">목록을 모두 비울까요?</p>
            <p className="mt-1 text-fluid-2xs text-slate-500">
              남은 사람 {todo.length}명, 완료 {done.length}명이 모두 지워져요. 찾는 조건은 그대로 남아요.
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setResetOpen(false)} className="rounded-lg border border-slate-300 py-1.5 text-fluid-2xs">
                취소
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  await run((t) => clearCustomerFetch(t, operatingCompanyId, 'all'));
                  setSelected(new Set());
                  setActiveChatId(null);
                  setResetOpen(false);
                }}
                className="rounded-lg bg-rose-600 py-1.5 text-fluid-2xs font-semibold text-white disabled:opacity-50"
              >
                비우기
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>,
    document.body,
  );
}

function ChipInput({ values, onChange, placeholder, tone }: { values: string[]; onChange: (next: string[]) => void; placeholder: string; tone: 'indigo' | 'slate' }) {
  const [draft, setDraft] = useState('');
  const add = () => {
    const parts = draft
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (!parts.length) return;
    onChange(Array.from(new Set([...values, ...parts])).slice(0, 60));
    setDraft('');
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    // 한글 조합 중 Enter 는 글자 확정이라 넘긴다
    if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
      e.preventDefault();
      add();
    } else if (e.key === 'Backspace' && !draft && values.length) {
      onChange(values.slice(0, -1));
    }
  };
  const chip = tone === 'indigo' ? 'border-indigo-200 bg-indigo-50 text-indigo-800' : 'border-slate-200 bg-slate-100 text-slate-600';
  return (
    <div className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 p-1.5">
      {values.map((w) => (
        <button key={w} type="button" onClick={() => onChange(values.filter((v) => v !== w))} className={`rounded-full border px-2 py-0.5 text-fluid-2xs ${chip}`} title="눌러서 지우기">
          {w} ✕
        </button>
      ))}
      <input
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={onKey}
        onBlur={add}
        placeholder={placeholder}
        className="min-w-[140px] flex-1 border-0 bg-transparent px-1 py-0.5 text-fluid-2xs outline-none placeholder:text-slate-400"
      />
    </div>
  );
}

function SettingsModal({ config, saving, onClose, onSave }: { config: CustomerFetchConfig; saving: boolean; onClose: () => void; onSave: (next: CustomerFetchConfig) => void }) {
  const [draft, setDraft] = useState<CustomerFetchConfig>(config);
  const set = <K extends keyof CustomerFetchConfig>(key: K, value: CustomerFetchConfig[K]) => setDraft((d) => ({ ...d, [key]: value }));
  const check = 'flex items-center gap-1.5 text-fluid-2xs text-slate-700';
  return (
    <div className="fixed inset-0 z-[240] flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label="찾는 조건">
      <div className="flex max-h-[88vh] w-[min(440px,96vw)] flex-col rounded-2xl border border-slate-200 bg-white shadow-xl">
        <div className="shrink-0 border-b border-slate-200 px-4 py-3">
          <p className="text-fluid-sm font-bold text-slate-900">찾는 조건</p>
          <p className="text-[11px] text-slate-500">숨고 채팅 목록에 보이는 고객 이름·마지막 말 한 줄에서 찾아요.</p>
        </div>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
          <div>
            <p className="mb-1 text-[11px] font-semibold text-slate-600">
              이 말·이모지가 있으면 갖고오기 <span className="font-normal text-slate-400">(하나라도 있으면)</span>
            </p>
            <ChipInput values={draft.include} onChange={(v) => set('include', v)} placeholder="말이나 이모지 입력 후 Enter" tone="indigo" />
          </div>
          <div>
            <p className="mb-1 text-[11px] font-semibold text-slate-600">목록에 이런 표시가 있는 방도 갖고오기</p>
            <div className="flex flex-wrap gap-1.5">
              <label className={`${check} rounded-lg border px-2 py-1 ${draft.photo ? 'border-indigo-300 bg-indigo-50' : 'border-slate-200'}`}>
                <input type="checkbox" className="rounded" checked={draft.photo} onChange={(e) => set('photo', e.target.checked)} /> 📷 사진 보냄
              </label>
              <label className={`${check} rounded-lg border px-2 py-1 ${draft.unread ? 'border-indigo-300 bg-indigo-50' : 'border-slate-200'}`}>
                <input type="checkbox" className="rounded" checked={draft.unread} onChange={(e) => set('unread', e.target.checked)} /> 안 읽은 방
              </label>
            </div>
          </div>
          <div>
            <p className="mb-1 text-[11px] font-semibold text-slate-600">이 말이 있으면 빼기</p>
            <ChipInput values={draft.exclude} onChange={(v) => set('exclude', v)} placeholder="입력 후 Enter" tone="slate" />
          </div>
          <div>
            <p className="mb-1 text-[11px] font-semibold text-slate-600">훑을 범위 (위에서부터)</p>
            <div className="flex gap-1">
              {[100, 200, 500].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => set('limit', n)}
                  className={`rounded-lg border px-2 py-1 text-fluid-2xs ${draft.limit === n ? 'border-indigo-400 bg-indigo-50 font-semibold text-indigo-800' : 'border-slate-200 text-slate-700'}`}
                >
                  {n}개
                </button>
              ))}
            </div>
            <p className="mt-1 text-[10px] text-slate-400">숨고가 20개씩 보여 줘서 200개는 20초쯤, 500개는 1분쯤 걸려요.</p>
          </div>
          <label className={check}>
            <input type="checkbox" className="rounded" checked={draft.skipBooked} onChange={(e) => set('skipBooked', e.target.checked)} /> 이미 서비스 접수(예약)된 고객은 빼기
          </label>
          <label className={check}>
            <input type="checkbox" className="rounded" checked={draft.skipDoneAgain} onChange={(e) => set('skipDoneAgain', e.target.checked)} /> 「완료」한 사람은 다시 스캔해도 안 넣기
            <span className="text-slate-400">(새 말이 오면 다시 넣음)</span>
          </label>
        </div>
        <div className="flex shrink-0 justify-end gap-2 border-t border-slate-200 px-4 py-3">
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-3 py-1.5 text-fluid-2xs">
            취소
          </button>
          <button type="button" disabled={saving} onClick={() => onSave(draft)} className="rounded-lg bg-indigo-600 px-3 py-1.5 text-fluid-2xs font-semibold text-white disabled:opacity-50">
            {saving ? '저장 중…' : '저장'}
          </button>
        </div>
      </div>
    </div>
  );
}

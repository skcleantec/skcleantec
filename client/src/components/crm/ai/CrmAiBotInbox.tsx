import { MisoLoginBar } from '../../../pages/admin/ai-chatbot/AiBotMisoLogin';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { getToken } from '../../../stores/auth';
import { toast } from '../../ui/Toast';
import { useTenantCapabilities } from '../../../hooks/useTenantCapabilities';
import { fetchAiBotStaffView, type AiBotRoomCard, type AiBotRoomState } from '../../../api/aiChatbot';
import { AI_CHATBOT_DEFAULT_MODEL, DEFAULT_AI_CHATBOT_BRAND } from '@shared/aiChatbot';
import { useAiBotRooms } from '../../../pages/admin/ai-chatbot/useAiBotRooms';
import { AI_BOT_STATE_SHORT, CallWantedTag, FavoriteHeart, HiredTag, PresenceDot, StateChip } from '../../../pages/admin/ai-chatbot/aiBotShared';
import { BRAND_TONES, CHANNEL as CHANNEL_TAG, CrmMatchTag, RoomModal, Tag } from '../../../pages/admin/ai-chatbot/AiBotControl';
import { fetchMyOperatingCompanies } from '../../../api/operatingCompanies';
import { RemoveRoomButton } from '../../../pages/admin/ai-chatbot/AiBotEvents';
import { usePersistentState, type AiBotCtx } from '../../../pages/admin/ai-chatbot/aiBotShared';
import type { AiBotRunner } from '../../../pages/admin/ai-chatbot/useAiBotRunner';

/** 사람이 봐야 하는 상태 — 단추 숫자와 알림은 이것만 */
const NEEDS: AiBotRoomState[] = ['wait', 'turn'];
/** 고객이 마지막으로 말했고 우리가 아직 답하지 않은 방 */
const customerSpokeLast = (r: AiBotRoomCard) => Boolean(r.lastCustomerAt) && Date.parse(r.lastCustomerAt!) > (r.lastOurAt ? Date.parse(r.lastOurAt) : 0);
const STATE: Record<AiBotRoomState, { label: string; chip: string }> = {
  wait: { label: '확인 기다림', chip: 'bg-amber-100 text-amber-900' },
  turn: { label: '답할 차례', chip: 'bg-rose-100 text-rose-900' },
  human: { label: '마케터가 맡음', chip: 'bg-violet-200 text-violet-950' },
  marketer: { label: '마케터 응대 중', chip: 'bg-violet-100 text-violet-900' },
  bot: { label: '봇 응대 중', chip: 'bg-blue-100 text-blue-900' },
  idle: { label: '고객 답 기다림', chip: 'bg-slate-200 text-slate-700' },
};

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
/** base: 이 필터가 어느 CRM 상태(연동한 플랫폼|작업 브랜드)에서 자동으로 맞춰진 것인지 — 상태가 바뀌면 다시 기본으로 맞춘다 */
type InboxFilter = { channel: string; brand: string; base?: string };
type LinkedChannel = 'soomgo' | 'miso' | null;
/**
 * 기본 필터 — 숨고를 연동했으면 숨고, 미소를 연동했으면 미소, 브랜드는 지금 작업 브랜드.
 * 마케터가 직접 바꾼 필터는 연동·작업 브랜드가 바뀔 때까지 그대로 둔다.
 */
export function inboxFilterForCrm(cur: InboxFilter, linked: LinkedChannel, brandId: string | null): InboxFilter {
  const base = `${linked ?? '-'}|${brandId ?? '-'}`;
  if (cur.base === base) return cur;
  return { channel: linked ?? 'all', brand: brandId ?? 'all', base };
}
const FILTER_KEY = 'cb_aibot_f_crm';
const FILTER_ALL: InboxFilter = { channel: 'all', brand: 'all' };

function useAiBotInbox(filter: InboxFilter, notify: boolean) {
  const { features } = useTenantCapabilities();
  const enabled = Boolean(features?.includes('mod_ai_chatbot'));
  const [allowed, setAllowed] = useState(false);
  const [me, setMe] = useState<string | null>(null);
  // 처음 한 번 불러오기 전에는 알리지 않는다(열자마자 전부 「새로」로 뜨지 않게)
  // 브랜드 이름·색 — 관제와 같은 순서·같은 색
  const [brands, setBrands] = useState<{ id: string; name: string }[]>([]);
  const seen = useRef<Set<string> | null>(null);
  /** 새 대화 알림 — 팝업 대신 위쪽 띠로 잠깐 보였다 들어간다(상담 중인 화면을 가리지 않게) */
  const [notice, setNotice] = useState<{ text: string; roomId: string | null; at: number } | null>(null);

  // 관리자가 「CRM 에 상담봇 알림 띄우기」를 켰는지
  const readAllowed = useCallback(() => {
    const t = getToken();
    if (!t || !enabled) return;
    void fetchAiBotStaffView(t)
      .then((v) => {
        setAllowed(v.crm && v.canWork);
        setMe(v.me ?? null);
      })
      .catch(() => setAllowed(false));
  }, [enabled]);
  useEffect(() => {
    const t = getToken();
    if (!t || !enabled) return;
    void fetchMyOperatingCompanies(t)
      .then((r) => setBrands(r.items.filter((b) => b.isActive).map((b) => ({ id: b.operatingCompanyId, name: b.displayName || b.name }))))
      .catch(() => undefined);
  }, [enabled]);
  useEffect(() => {
    readAllowed();
    window.addEventListener('cb-aibot-settings', readAllowed);
    return () => window.removeEventListener('cb-aibot-settings', readAllowed);
  }, [readAllowed]);

  // 바뀐 방만 다시 읽는다. 잠깐 못 불러오면 다음에 다시 — CRM 일을 방해하지 않게 조용히
  const { rooms, loaded, reload } = useAiBotRooms(allowed);

  // 플랫폼·브랜드 필터(기억해 둔 것) — 숫자·알림·목록이 모두 이 필터를 따른다
  const mine = useMemo(() => rooms.filter((r) => (filter.channel === 'all' || r.channel === filter.channel) && (filter.brand === 'all' || r.operatingCompanyId === filter.brand)), [rooms, filter.channel, filter.brand]);
  // 사람이 볼 것 — 봇이 넘긴 방·답할 차례 방 + 내가 맡은 방 가운데 고객이 마지막으로 말한 방(내가 답해야 하는 방)
  const needs = useMemo(
    () => mine.filter((r) => NEEDS.includes(r.state) || (r.state === 'human' && Boolean(me) && r.takeoverById === me && customerSpokeLast(r))),
    [mine, me],
  );
  // 통화를 원하는 방(마케터가 전화해야 함) — 단추에 빨간 전화 표시
  const calls = useMemo(() => mine.filter((r) => Boolean(r.callWantedAt)), [mine]);
  // 내가 맡은 방(내 접촉 중)
  const myContacts = useMemo(() => mine.filter((r) => Boolean(me) && r.takeoverById === me), [mine, me]);

  // 사람이 볼 대화가 새로 생기면 알린다(처음 불러올 때는 조용히)
  useEffect(() => {
    if (!allowed || !loaded) return;
    const key = (r: AiBotRoomCard) => `${r.id}|${r.state}|${r.lastCustomerAt ?? ''}`;
    if (seen.current && notify) {
      const fresh = needs.filter((r) => !seen.current!.has(key(r)));
      if (fresh.length === 1) {
        const r = fresh[0];
        setNotice({ text: `${r.customerLabel} 님 — ${r.draft?.handoffReason ? `봇이 넘겼어요: ${r.draft.handoffReason}` : r.lastCustomer ?? STATE[r.state].label}`, roomId: r.id, at: Date.now() });
      } else if (fresh.length > 1) {
        setNotice({ text: `사람이 볼 대화 ${fresh.length}개가 새로 생겼어요.`, roomId: null, at: Date.now() });
      }
    }
    seen.current = new Set(needs.map(key));
  }, [needs, allowed, notify, loaded]);

  return { enabled, allowed, me, brands, mine, needs, calls, myContacts, reload, notice, clearNotice: () => setNotice(null) };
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

/** 작은 필터 단추 묶음 — 「플랫폼 전체·숨고·미소」 */
function FilterChips({ label, value, options, onChange }: { label: string; value: string; options: [string, string][]; onChange: (v: string) => void }) {
  return (
    <span role="group" aria-label={label} className="inline-flex items-center gap-1">
      <span className="text-fluid-2xs text-slate-500">{label}</span>
      {options.map(([k, name]) => (
        <button
          key={k}
          type="button"
          aria-pressed={value === k}
          onClick={() => onChange(k)}
          className={`rounded-md px-2 py-0.5 text-fluid-2xs ${value === k ? 'bg-slate-800 font-bold text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}
        >
          {name}
        </button>
      ))}
    </span>
  );
}

/** 새 고객 말이 온 방이 맨 위 — 실시간으로 다시 불러올 때마다 이 순서로 */
const byNewest = (a: AiBotRoomCard, b: AiBotRoomCard) =>
  (b.lastCustomerAt ?? b.lastOurAt ?? '').localeCompare(a.lastCustomerAt ?? a.lastOurAt ?? '');

type Tab = 'needs' | 'mine' | 'all';

/**
 * 목록 — 「사람이 볼 것 · 내 접촉 중 · 전체」, 새 고객 말이 온 방이 맨 위.
 * list: CRM 옆 서랍(한 사람 두 줄로 촘촘하게) · grid: 새 창(관제처럼 카드)
 */
function InboxList({
  mine,
  needs,
  myContacts,
  onOpen,
  layout = 'list',
  cols = 0,
  brands = [],
  onRemoved,
  filter = FILTER_ALL,
  onFilter,
}: {
  mine: AiBotRoomCard[];
  needs: AiBotRoomCard[];
  myContacts: AiBotRoomCard[];
  onOpen: (id: string) => void;
  layout?: 'list' | 'grid';
  /** 카드 보기에서 한 줄에 놓을 카드 수 — 0 이면 창 폭에 맞춰 자동 */
  cols?: number;
  brands?: { id: string; name: string }[];
  onRemoved?: () => void;
  filter?: InboxFilter;
  onFilter?: (f: InboxFilter) => void;
}) {
  // 플랫폼(숨고·미소)·브랜드 이름표 — 관제와 같은 색
  const tags = (r: AiBotRoomCard) => {
    const ch = CHANNEL_TAG[r.channel] ?? { label: r.channel, cls: 'bg-slate-700 text-white' };
    const i = brands.findIndex((b) => b.id === r.operatingCompanyId);
    // 좁은 칸에 맞게 짧게 — 플랫폼 한 글자(숨·미), 브랜드 두 글자(SK·타나). 마우스를 올리면 전체 이름
    return (
      <>
        <span title={ch.label} className="inline-flex shrink-0">
          <Tag cls={ch.cls}>{ch.label.slice(0, 1)}</Tag>
        </span>
        {i >= 0 ? (
          <span title={brands[i].name} className="inline-flex shrink-0">
            <Tag cls={BRAND_TONES[i % BRAND_TONES.length]}>{Array.from(brands[i].name.replace(/\s+/g, '')).slice(0, 2).join('')}</Tag>
          </span>
        ) : null}
      </>
    );
  };
  const [tab, setTab] = useState<Tab>('needs');
  const src = tab === 'needs' ? needs : tab === 'mine' ? myContacts : mine;
  // 통화를 원하는 방이 가장 위, 그다음 새 글 순
  const list = src.slice().sort((a, b) => Number(Boolean(b.callWantedAt)) - Number(Boolean(a.callWantedAt)) || byNewest(a, b));
  const tabs: [Tab, string][] = [
    ['needs', `사람이 볼 것 ${needs.length}`],
    ['mine', `내 접촉 중 ${myContacts.length}`],
    ['all', `전체 ${mine.length}`],
  ];
  const empty = tab === 'needs' ? '지금 사람이 볼 대화가 없어요.' : tab === 'mine' ? '내가 맡은 대화가 없어요. 대화 창에서 숨고 방을 열거나 직접 답하면 여기로 와요.' : '진행 중인 대화가 없어요.';
  return (
    <>
      <div className={`flex shrink-0 flex-wrap gap-1 ${layout === 'grid' ? 'px-5 pt-4' : 'px-3 pt-2'}`} role="group" aria-label="보기">
        {tabs.map(([k, label]) => (
          <button
            key={k}
            type="button"
            aria-pressed={tab === k}
            onClick={() => setTab(k)}
            className={`rounded-lg ${layout === 'grid' ? 'px-3 py-1.5 text-fluid-xs' : 'px-2.5 py-1 text-fluid-2xs'} ${tab === k ? 'bg-slate-900 font-bold text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}
          >
            {label}
          </button>
        ))}
      </div>
      {onFilter ? (
        <div className={`flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 ${layout === 'grid' ? 'px-5 pt-2' : 'px-3 pt-1.5'}`}>
          <FilterChips
            label="플랫폼"
            value={filter.channel}
            options={[
              ['all', '전체'],
              ['soomgo', '숨고'],
              ['miso', '미소'],
            ]}
            onChange={(v) => onFilter({ ...filter, channel: v })}
          />
          {brands.length > 1 ? (
            <FilterChips label="브랜드" value={filter.brand} options={[['all', '전체'], ...brands.map((b) => [b.id, b.name] as [string, string])]} onChange={(v) => onFilter({ ...filter, brand: v })} />
          ) : null}
        </div>
      ) : null}
      {list.length === 0 ? (
        <p className="flex-1 px-4 py-10 text-center text-fluid-sm text-slate-500">{empty}</p>
      ) : layout === 'grid' ? (
        <ul
          className={`grid min-h-0 flex-1 auto-rows-min gap-3 overflow-y-auto px-5 py-4 ${cols ? '' : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4'}`}
          style={cols ? { gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` } : undefined}
        >
          {list.map((r) => {
            const s = STATE[r.state];
            const who = whoLine(r);
            const ours = r.draft ? (r.draft.handoffReason ? `봇이 넘김: ${r.draft.handoffReason}` : `초안: ${r.draft.draftText}`) : r.lastOur;
            return (
              <li key={r.id}>
                <button
                  type="button"
                  onClick={() => onOpen(r.id)}
                  className={`flex h-full w-full flex-col gap-2 rounded-2xl bg-white p-3.5 text-left shadow-card hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 ${r.state === 'wait' ? 'ring-2 ring-inset ring-amber-500' : ''}`}
                >
                  <span data-cb-chiprow className="flex h-5 min-w-0 items-center gap-x-1.5 overflow-hidden">
                    <StateChip cls={s.chip} label={s.label} short={AI_BOT_STATE_SHORT[r.state]} />
                    {tags(r)}
                    <span className="min-w-2 flex-1" />
                    <span className="shrink-0 text-fluid-2xs tabular-nums text-slate-500">{ago(r.lastCustomerAt)}</span>
                    <RemoveRoomButton roomId={r.id} customerLabel={r.customerLabel} onRemoved={onRemoved} compact />
                  </span>
                  <span className="flex h-6 min-w-0 items-center gap-x-1.5 overflow-hidden">
                    <span className="max-w-[60%] shrink-0 truncate whitespace-nowrap text-fluid-sm font-bold text-slate-900">{r.customerLabel}</span>
                    <FavoriteHeart favorite={r.favorite} />
                    <CallWantedTag callWantedAt={r.callWantedAt} compact />
                    <HiredTag hiredAt={r.hiredAt} compact />
                    <PresenceDot online={r.online} onlineAt={r.onlineAt} checkedAt={r.onlineCheckedAt} compact />
                    <span className="min-w-0 truncate text-fluid-2xs text-slate-500">{r.meta ?? ''}</span>
                    <span className="flex-1" />
                    <CrmMatchTag crm={r.crm} size="xs" />
                  </span>
                  {r.lastCustomer ? <span className="line-clamp-2 self-start rounded-xl bg-slate-100 px-2.5 py-1.5 text-fluid-xs leading-relaxed text-slate-900">{r.lastCustomer}</span> : null}
                  {ours && r.state !== 'turn' ? (
                    <span className={`line-clamp-2 self-end rounded-xl px-2.5 py-1.5 text-fluid-xs leading-relaxed ${r.state === 'wait' ? 'bg-white text-slate-900 ring-1 ring-inset ring-amber-500' : 'bg-slate-900 text-white'}`}>{ours}</span>
                  ) : null}
                  {who ? <span className={`mt-auto text-fluid-2xs font-bold ${r.takeoverBy ? 'text-violet-800' : 'text-slate-500'}`}>{who}</span> : null}
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <ul className="flex min-h-0 flex-1 flex-col overflow-y-auto px-1.5 py-1.5">
          {list.map((r) => {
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
                  <span data-cb-chiprow className="flex h-5 min-w-0 items-center gap-1.5 overflow-hidden">
                    {tags(r)}
                    <StateChip cls={s.chip} label={s.label} short={AI_BOT_STATE_SHORT[r.state]} />
                    <CallWantedTag callWantedAt={r.callWantedAt} compact />
                    <HiredTag hiredAt={r.hiredAt} compact />
                    {/* 좁은 줄: CRM 표시(접수·부재 등)가 있으면 지난 접속 시각은 뺀다 — 표시와 ✕가 잘리지 않게. 그래도 모자라면 이름이 줄어든다 */}
                    <PresenceDot online={r.online} onlineAt={r.onlineAt} checkedAt={r.onlineCheckedAt} compact dotOnly={Boolean(r.crm)} />
                    <span className={`min-w-[3.5em] truncate whitespace-nowrap text-fluid-xs font-bold text-slate-900 ${r.crm ? 'shrink' : 'shrink-0'}`}>{r.customerLabel}</span>
                    <CrmMatchTag crm={r.crm} size="xs" short />
                    <span className="min-w-1 flex-1" />
                    <span className="shrink-0 text-fluid-2xs tabular-nums text-slate-500">{ago(r.lastCustomerAt)}</span>
                    <RemoveRoomButton roomId={r.id} customerLabel={r.customerLabel} onRemoved={onRemoved} compact />
                  </span>
                  {line ? <span className={`truncate text-fluid-2xs ${r.takeoverBy ? 'font-bold text-violet-800' : 'text-slate-600'}`}>{line}</span> : null}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

/** 새 대화 알림 띠 — 화면 위쪽 가운데에서 내려왔다가 6초 뒤 들어간다. 누르면 그 대화를 연다 */
function NoticeBar({ notice, onOpen, onClose }: { notice: { text: string; roomId: string | null; at: number } | null; onOpen: (roomId: string | null) => void; onClose: () => void }) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!notice) return;
    setShown(true);
    const hide = window.setTimeout(() => setShown(false), 6000);
    const gone = window.setTimeout(onClose, 6500);
    return () => {
      window.clearTimeout(hide);
      window.clearTimeout(gone);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notice?.at]);
  if (!notice) return null;
  return createPortal(
    <div
      role="status"
      aria-live="polite"
      className={`pointer-events-none fixed inset-x-0 top-0 z-[950] flex justify-center px-4 transition-transform duration-300 ease-out motion-reduce:transition-none ${shown ? 'translate-y-0' : '-translate-y-full'}`}
      style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 6px)' }}
    >
      <button
        type="button"
        onClick={() => {
          onOpen(notice.roomId);
          setShown(false);
        }}
        className="pointer-events-auto flex max-w-[560px] items-center gap-2 rounded-full bg-slate-900/95 px-4 py-1.5 text-left text-fluid-xs text-white shadow-lg ring-1 ring-amber-400/60"
      >
        <span aria-hidden className="size-2 shrink-0 rounded-full bg-amber-400" />
        <span className="shrink-0 font-bold text-amber-300">상담봇</span>
        <span className="truncate">{notice.text}</span>
      </button>
    </div>,
    document.body,
  );
}

/** 이 마케터가 상담봇 알림을 받을지 — 서버·수집은 그대로, 내 화면에만 적용(이 컴퓨터에 기억) */
const PERSONAL_KEY = (me: string | null) => `cb_aibot_crm_on_${me ?? 'anon'}`;
function readPersonalOn(me: string | null): boolean {
  try {
    return localStorage.getItem(PERSONAL_KEY(me)) !== '0';
  } catch {
    return true;
  }
}

/** 새 창으로 열기 — 듀얼 모니터 옆 화면에 세로로 길게 */
function openAiBotWindow(brandId: string | null, brandName: string | null) {
  const q = new URLSearchParams();
  if (brandId) q.set('brand', brandId);
  if (brandName) q.set('name', brandName);
  // 관제처럼 큰 창 — 모니터 폭에 맞춰 넓게(듀얼 모니터면 옆 화면으로 끌어다 두면 된다)
  const w = Math.min(1440, Math.max(900, (window.screen?.availWidth ?? 1440) - 80));
  const h = Math.max(640, (window.screen?.availHeight ?? 900) - 40);
  const left = Math.max(0, (window.screenX ?? 0) + 40);
  const win = window.open(`${window.location.origin}/admin/crm/aibot-window?${q}`, 'cbiseo-aibot-inbox', `popup=yes,width=${w},height=${h},left=${left},top=0`);
  if (!win) toast.error('새 창이 막혔어요. 주소창 오른쪽에서 팝업을 허용해 주세요.');
  else win.focus();
}

/**
 * CRM 위쪽 「상담봇」 — AI 상담봇 관제에 올라온 대화를 마케터도 본다.
 * 숫자는 사람이 볼 대화(확인 기다림·답할 차례), 새로 생기면 알림. 누르면 대화 창이 열리고,
 * 그 창에서 숨고·미소 방을 열면 그 방은 이 마케터가 맡은 것으로 바뀐다(봇이 끼어들지 않게).
 */
export function CrmAiBotInbox({ brandId, brandName, linkedChannel = null }: { brandId: string | null; brandName: string | null; /** CRM 에서 지금 연동한 플랫폼(숨고 연동·미소 연동) */ linkedChannel?: LinkedChannel }) {
  const [personalOn, setPersonalOn] = useState(true);
  const [filter, setFilter] = usePersistentState<InboxFilter>(FILTER_KEY, FILTER_ALL);
  // 기본 필터: 연동한 플랫폼 + 작업 브랜드 — 연동·브랜드가 바뀔 때만 다시 맞춘다(직접 고른 필터는 그때까지 유지)
  useEffect(() => {
    const next = inboxFilterForCrm(filter, linkedChannel, brandId);
    if (next !== filter) setFilter(next);
  }, [filter, linkedChannel, brandId, setFilter]);
  const { enabled, allowed, me, brands, mine, needs, calls, myContacts, reload, notice, clearNotice } = useAiBotInbox(filter, personalOn);
  const [open, setOpen] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const ctx = useWorkCtx(brandId, brandName);
  useEffect(() => setPersonalOn(readPersonalOn(me)), [me]);
  const togglePersonal = (on: boolean) => {
    setPersonalOn(on);
    try {
      localStorage.setItem(PERSONAL_KEY(me), on ? '1' : '0');
    } catch {
      /* 기억 못 해도 지금 화면에는 적용 */
    }
    if (!on) {
      clearNotice();
      setOpen(false);
    }
  };

  if (!enabled || !allowed) return null;

  return (
    <>
      <span
        className={`inline-flex h-8 shrink-0 items-center gap-2 rounded-xl border pl-2 pr-1 text-fluid-xs whitespace-nowrap ${
          !personalOn ? 'border-slate-500/50 bg-white/5 text-slate-300' : calls.length ? 'border-rose-300/80 bg-rose-600/40 text-rose-50' : needs.length ? 'border-amber-300/70 bg-amber-500/25 text-amber-50' : 'border-slate-400/40 bg-white/10 text-slate-100'
        }`}
      >
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className={`size-2 rounded-full ${personalOn ? 'bg-emerald-400' : 'bg-slate-400'}`} />
          {personalOn ? '받는 중' : '안 받음'}
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={personalOn}
          aria-label="상담봇 대화 받기"
          title={personalOn ? '나는 상담봇 대화를 받지 않기(봇은 계속 돌아요)' : '상담봇 대화 다시 받기'}
          onClick={() => togglePersonal(!personalOn)}
          className={`relative h-5 w-9 shrink-0 rounded-full transition-colors motion-reduce:transition-none ${personalOn ? 'bg-emerald-500' : 'bg-slate-500'}`}
        >
          <span className={`absolute top-0.5 size-4 rounded-full bg-white transition-[left] motion-reduce:transition-none ${personalOn ? 'left-[18px]' : 'left-0.5'}`} />
        </button>
        <span aria-hidden className="h-4 w-px bg-current opacity-30" />
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          title="AI 상담봇 관제에 올라온 고객 대화"
          className="inline-flex h-7 items-center gap-1.5 rounded-lg px-1.5 font-semibold hover:bg-white/10"
        >
          상담봇
          {personalOn && calls.length ? (
            <span className="inline-flex items-center gap-0.5 rounded-full bg-rose-500 px-1.5 text-fluid-2xs font-bold tabular-nums text-white" title={`통화를 원하는 고객 ${calls.length}명 — 전화해 주세요`}>
              <svg aria-hidden viewBox="0 0 24 24" className="size-3 fill-current"><path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25c1.1.37 2.3.57 3.6.57a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.6a1 1 0 0 1-.25 1L6.6 10.8z" /></svg>
              {calls.length}
            </span>
          ) : null}
          {personalOn && needs.length ? <span className="rounded-full bg-amber-300 px-1.5 text-fluid-2xs font-bold tabular-nums text-slate-900">{needs.length}</span> : null}
        </button>
      </span>
      {personalOn ? <NoticeBar notice={notice} onClose={clearNotice} onOpen={(id) => (id ? setOpenId(id) : setOpen(true))} /> : null}
      {open
        ? createPortal(
            <aside
              aria-label="상담봇 대화"
              className="fixed right-0 top-0 z-[800] flex h-full w-[min(360px,100vw)] flex-col bg-white text-slate-900 shadow-2xl"
              style={{ paddingTop: 'env(safe-area-inset-top, 0px)', paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
            >
              <header className="flex shrink-0 items-center gap-1.5 border-b border-slate-200 px-3 py-2">
                <h2 className="text-fluid-sm font-bold">상담봇 대화</h2>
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
              {!personalOn ? <p className="shrink-0 bg-slate-100 px-3 py-1.5 text-fluid-2xs text-slate-600">지금은 「안 받음」이라 새 대화 알림이 오지 않아요. 목록은 볼 수 있어요.</p> : null}
              <InboxList mine={mine} needs={needs} myContacts={myContacts} onOpen={setOpenId} brands={brands} onRemoved={() => void reload()} filter={filter} onFilter={setFilter} />
            </aside>,
            document.body,
          )
        : null}
      {openId ? <RoomModal id={openId} ctx={ctx} runner={NOOP_RUNNER} brandTag={() => null} claimOnOpen onClose={() => setOpenId(null)} onChanged={reload} /> : null}
    </>
  );
}

const VIEW_KEY = 'cb_aibot_window_view';
type WindowView = { layout: 'grid' | 'list'; cols: number };
function readWindowView(): WindowView {
  try {
    const v = JSON.parse(localStorage.getItem(VIEW_KEY) || 'null') as Partial<WindowView> | null;
    return { layout: v?.layout === 'list' ? 'list' : 'grid', cols: typeof v?.cols === 'number' && v.cols >= 0 && v.cols <= 8 ? v.cols : 0 };
  } catch {
    return { layout: 'grid', cols: 0 };
  }
}

/** 보기 설정(톱니바퀴) — 카드/목록, 한 줄에 몇 개. 이 컴퓨터에 기억한다 */
function WindowViewMenu({ view, onChange }: { view: WindowView; onChange: (v: WindowView) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('mousedown', off);
    window.addEventListener('keydown', esc);
    return () => {
      window.removeEventListener('mousedown', off);
      window.removeEventListener('keydown', esc);
    };
  }, [open]);
  const pill = (on: boolean) => `rounded-lg px-2.5 py-1 text-fluid-xs ${on ? 'bg-slate-900 font-bold text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`;
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label="보기 설정"
        title="보기 설정"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex size-8 items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100 ${open ? 'bg-slate-100' : ''}`}
      >
        <svg aria-hidden viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
      </button>
      {open ? (
        <div role="dialog" aria-label="보기 설정" className="absolute right-0 top-10 z-[700] flex w-72 flex-col gap-3 rounded-2xl bg-white p-4 shadow-xl ring-1 ring-slate-200">
          <div className="flex flex-col gap-1.5">
            <span className="text-fluid-xs font-bold text-slate-700">보기 방식</span>
            <div className="flex gap-1">
              <button type="button" aria-pressed={view.layout === 'grid'} className={pill(view.layout === 'grid')} onClick={() => onChange({ ...view, layout: 'grid' })}>
                카드
              </button>
              <button type="button" aria-pressed={view.layout === 'list'} className={pill(view.layout === 'list')} onClick={() => onChange({ ...view, layout: 'list' })}>
                목록(촘촘하게)
              </button>
            </div>
          </div>
          {view.layout === 'grid' ? (
            <div className="flex flex-col gap-1.5">
              <span className="text-fluid-xs font-bold text-slate-700">한 줄에 몇 개</span>
              <div className="flex flex-wrap gap-1">
                {[0, 2, 3, 4, 5, 6].map((n) => (
                  <button key={n} type="button" aria-pressed={view.cols === n} className={pill(view.cols === n)} onClick={() => onChange({ ...view, cols: n })}>
                    {n ? `${n}개` : '자동'}
                  </button>
                ))}
              </div>
              <span className="text-fluid-2xs text-slate-500">자동은 창 폭에 맞춰 바뀌어요. 이 컴퓨터에 기억해요.</span>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** 새 창 — 관제처럼 크게. 대화를 누르면 같은 창에 대화 창이 뜬다 */
export function CrmAiBotWindowPage() {
  const params = new URLSearchParams(window.location.search);
  const brandId = params.get('brand');
  const brandName = params.get('name');
  const [personalOn, setPersonalOn] = useState(true);
  const [filter, setFilter] = usePersistentState<InboxFilter>(FILTER_KEY, FILTER_ALL);
  const { enabled, allowed, me, brands, mine, needs, calls, myContacts, reload, notice, clearNotice } = useAiBotInbox(filter, personalOn);
  useEffect(() => setPersonalOn(readPersonalOn(me)), [me]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [view, setView] = useState<WindowView>(readWindowView);
  const ctx = useWorkCtx(brandId, brandName);
  useEffect(() => {
    document.title = `${calls.length ? `📞${calls.length} ` : ''}상담봇 대화 (${needs.length})`;
  }, [needs.length, calls.length]);
  const changeView = (v: WindowView) => {
    setView(v);
    try {
      localStorage.setItem(VIEW_KEY, JSON.stringify(v));
    } catch {
      /* 기억 못 해도 지금 창에는 적용 */
    }
  };

  return (
    <div className={`flex h-dvh flex-col text-slate-900 ${view.layout === 'grid' ? 'bg-canvas' : 'bg-white'}`} style={{ paddingTop: 'env(safe-area-inset-top, 0px)', paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}>
      <header className="flex shrink-0 items-center gap-1.5 border-b border-slate-200 bg-white px-5 py-3">
        <h1 className="text-fluid-lg font-bold">상담봇 대화</h1>
        <span className="flex-1" />
        <button type="button" onClick={() => void reload()} className="rounded-lg px-2 py-1 text-fluid-xs text-slate-700 hover:bg-slate-100">
          새로고침
        </button>
        <WindowViewMenu view={view} onChange={changeView} />
      </header>
      {enabled && allowed ? <MisoLoginBar className="mx-5 mt-3" brandName={(id) => brands.find((b) => b.id === id)?.name ?? ''} /> : null}
      {!enabled || !allowed ? (
        <p className="p-6 text-center text-fluid-sm text-slate-500">{enabled ? '관리자가 CRM 상담봇 알림을 꺼 두었어요.' : 'AI 상담봇을 쓰는 업체만 볼 수 있어요.'}</p>
      ) : (
        <InboxList mine={mine} needs={needs} myContacts={myContacts} onOpen={setOpenId} layout={view.layout} cols={view.cols} brands={brands} onRemoved={() => void reload()} filter={filter} onFilter={setFilter} />
      )}
      {personalOn ? <NoticeBar notice={notice} onClose={clearNotice} onOpen={(id) => id && setOpenId(id)} /> : null}
      {openId ? <RoomModal id={openId} ctx={ctx} runner={NOOP_RUNNER} brandTag={() => null} claimOnOpen onClose={() => setOpenId(null)} onChanged={reload} /> : null}
    </div>
  );
}

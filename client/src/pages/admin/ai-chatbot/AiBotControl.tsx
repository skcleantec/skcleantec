import { MisoLoginBar } from './AiBotMisoLogin';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getToken } from '../../../stores/auth';
import { toast, confirmDialog } from '../../../components/ui/Toast';
import { Button } from '../../../components/ui/Button';
import { SegmentedControl } from '../../../components/ui/SegmentedControl';
import { soomgoExtRequest, soomgoExtensionVersion } from '../../../api/soomgoExtension';
import { isMisoWebExtensionReady, misoWebOpenRoom, misoWebPlace, misoWebSendSteps, misoWebShow, misoWebStatus } from '../../../api/misoWeb';
import {
  markAiBotRoomCallDone,
  setAiBotRoomFavorite,
  decideAiBotDraft,
  fetchAiBotRoom,
  fetchAiBotRooms,
  type AiBotRoomCard,
  patchAiBotRoom,
  AiBotRoomTakenError,
  reportAiBotRoomSent,
  hideAiBotRoom,
  sayInAiBotRoom,
  type AiBotDraft,
  type AiBotRoomDetail,
  type AiBotRoomState,
  type AiBotLastBy,
  type AiBotCrmMatch,
  redraftAiBotRoom,
  syncAiBotRoom,
  type AiBotTurn,
} from '../../../api/aiChatbot';
import { Modal } from './AiChatbotKnowledge';
import { OrderModal } from './AiBotDrafts';
import { AI_BOT_STATE_SHORT, CARD, CallWantedTag, FavoriteHeart, HiredTag, LostTag, PresenceDot, StateChip, TurnBubble, usePersistentState, type AiBotCtx } from './aiBotShared';
import { useAiBotLive } from './useAiBotLive';
import { useAiBotRooms } from './useAiBotRooms';
import { readBotRunner } from './botSeat';
import { useSearchParams } from 'react-router-dom';
import type { AiBotRunnerView } from '../../../api/aiChatbot';
import { applyAiBotChanges, reviseAiBotRoom, teachAiBot } from '../../../api/aiChatbot';
import { describeAiChatbotChange, type AiChatbotChange } from '@shared/aiChatbot';
import { PhraseModal } from './AiBotPhrases';
import { AiBotRoomQuote } from './AiBotRoomQuote';
import { RemoveRoomButton, RoomEventLog, removeRoomFromList } from './AiBotEvents';
import type { SoomgoMessageStep } from '@shared/soomgoMessagePresets';
import { uploadTelecrmSoomgoPresetImage } from '../../../api/telecrmSoomgoMessagePresets';
import { requestInfoText, type AiBotHealth, type AiBotRequestInfo, type AiBotRunner } from './useAiBotRunner';
import { attachTurnTimes } from './turnTimes';
import { turnTimeLabel, turnDayLabel, sameTurnDay } from './turnTimes';


const STATE: Record<AiBotRoomState, { label: string; dot: string; chip: string }> = {
  wait: { label: '확인 기다림', dot: 'bg-amber-600', chip: 'bg-amber-100 text-amber-900' },
  turn: { label: '답할 차례', dot: 'bg-rose-600', chip: 'bg-rose-100 text-rose-900' },
  bot: { label: '봇 응대 중', dot: 'bg-blue-700', chip: 'bg-blue-100 text-blue-900' },
  marketer: { label: '마케터 응대 중', dot: 'bg-violet-600', chip: 'bg-violet-100 text-violet-900' },
  human: { label: '마케터가 맡음', dot: 'bg-violet-900', chip: 'bg-violet-200 text-violet-950' },
  idle: { label: '고객 답 기다림', dot: 'bg-slate-400', chip: 'bg-slate-200 text-slate-700' },
};
/** 카드의 우리 말풍선 위에 붙는 한 줄 — 마지막 답을 누가 보냈는지 */
function lastByText(b: AiBotLastBy | null, channel: string): string {
  if (!b) return '';
  if (b.who === 'bot') return b.how === 'botEdit' ? `봇 초안 · ${b.name || '직원'} 님이 고쳐 보냄` : '봇이 보냄';
  if (!b.how) return `마케터 · ${channel === 'miso' ? '미소' : '숨고'}에서 직접`;
  return `마케터 · ${b.name || '직원'}`;
}
const STEPS = ['견적', '예약', '입금', '발주서'];
/** 채널 이름표 — 색으로 바로 구분 */
export const CHANNEL: Record<string, { label: string; cls: string }> = {
  soomgo: { label: '숨고', cls: 'bg-violet-600 text-white' },
  miso: { label: '미소', cls: 'bg-teal-600 text-white' },
  kakao: { label: '카카오', cls: 'bg-yellow-300 text-slate-900' },
};
/** 브랜드 이름표 — 브랜드마다 다른 색(순서대로) */
export const BRAND_TONES = ['bg-blue-700 text-white', 'bg-emerald-600 text-white', 'bg-rose-600 text-white', 'bg-orange-500 text-white', 'bg-slate-700 text-white'];

/** 서비스접수·부재보류에서 찾은 같은 고객 이름표 — 누르면 그 접수(또는 부재보류)를 새 탭으로 연다 */
export function CrmMatchTag({ crm, size = 'sm', short }: { crm: AiBotCrmMatch | null | undefined; size?: 'sm' | 'xs'; /** 좁은 목록 줄 — 상태 두세 글자만, 잘리지 않게(전체 내용은 마우스를 올리면) */ short?: boolean }) {
  if (!crm) return null;
  const href = crm.kind === 'inquiry' ? `/admin/inquiries?openInquiry=${encodeURIComponent(crm.id)}` : `/admin/crm?panel=followup&followupId=${encodeURIComponent(crm.id)}`;
  const where = crm.kind === 'inquiry' ? '서비스접수' : '부재·보류';
  const tone = crm.ambiguous
    ? 'bg-amber-100 text-amber-900 ring-1 ring-inset ring-amber-400'
    : crm.weak
    ? 'bg-slate-100 text-slate-700 ring-1 ring-inset ring-dashed ring-slate-400'
    : crm.kind === 'inquiry'
      ? 'bg-emerald-100 text-emerald-900'
      : 'bg-sky-100 text-sky-900';
  const text = crm.ambiguous ? `⚠ ${where} ${crm.label} · 확인 필요` : crm.weak ? `비슷한 고객 · ${where} ${crm.label}` : `${crm.kind === 'inquiry' ? '' : '부재보류 · '}${crm.label}${crm.date ? ` ${crm.date.slice(5).replace('-', '/')}` : ''}`;
  const shortText = `${crm.ambiguous ? '⚠ ' : crm.weak ? '비슷 ' : ''}${crm.label}`;
  // 카드(단추) 안에도 들어가므로 링크 대신 눌리는 글자로 — 누르면 카드가 열리지 않고 접수 화면이 새 탭으로 열린다
  const open = (e: { stopPropagation: () => void; preventDefault: () => void }) => {
    e.stopPropagation();
    e.preventDefault();
    window.open(href, '_blank', 'noopener');
  };
  return (
    <span
      role="link"
      tabIndex={0}
      onClick={open}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && open(e)}
      title={(short ? `${text}\n` : '') + (crm.ambiguous ? `이름이 같은 다른 고객이 ${crm.ambiguous}명 있어요 — 봇은 이 기록을 쓰지 않아요. ${where}에서 누구인지 확인해 보세요` : crm.weak ? `이름은 같지만 지역이 달라요 — ${where}에서 확인해 보세요` : `${where}에서 찾은 같은 고객 — 눌러서 열기`)}
      className={`inline-block cursor-pointer truncate whitespace-nowrap rounded-lg px-1.5 py-0.5 font-bold leading-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 ${short ? 'shrink-0 text-fluid-2xs' : size === 'xs' ? 'max-w-[55%] shrink text-fluid-2xs' : 'shrink-0 text-fluid-xs'} ${tone}`}
    >
      {short ? shortText : text}
    </span>
  );
}

function ago(iso: string | null): string {
  if (!iso) return '';
  const m = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
  if (m < 1) return '방금';
  if (m < 60) return `${m}분`;
  return `${Math.floor(m / 60)}시간 ${m % 60}분`;
}

export function Tag({ cls, children }: { cls: string; children: React.ReactNode }) {
  return (
    <span data-cb-chip className={`inline-flex h-5 shrink-0 items-center whitespace-nowrap rounded-lg px-1.5 text-fluid-2xs font-bold ${cls}`}>
      {children}
    </span>
  );
}

const showListError = (message: string) => void toast.error(message);

/**
 * 관제 — 진행 중인 모든 대화를 카드로 보고, 눌러서 바로 개입한다.
 * 「이 PC에서 봇 돌리기」를 켠 PC 가 숨고 창에서 새 고객 말을 읽어 올리고, 보내기로 한 글을 대신 보낸다.
 */
export function AiBotControl({ ctx, brands, runner, onPending }: { ctx: AiBotCtx; brands: { id: string; name: string }[]; runner: AiBotRunner; onPending?: (n: number) => void }) {
  const { brandName, canEdit } = ctx;
  const { running, runLog, health, misoLog } = runner;
  const { rooms, loaded, reload } = useAiBotRooms(true, showListError);
  const loading = !loaded;
  const pendingCount = loaded ? rooms.filter((x) => x.state === 'wait').length : null;
  useEffect(() => {
    if (pendingCount != null) onPending?.(pendingCount);
  }, [pendingCount, onPending]);
  // 수집하는 컴퓨터(한 대) — 20초마다 다시 본다
  const [pc, setPc] = useState<AiBotRunnerView | null>(null);
  const [, setParams] = useSearchParams();
  useEffect(() => {
    let gone = false;
    const read = () => {
      const t = getToken();
      if (!t) return;
      void readBotRunner(t, ctx.brandId)
        .then((v) => {
          if (!gone) setPc(v);
        })
        .catch(() => undefined);
    };
    read();
    const id = window.setInterval(read, 20_000);
    window.addEventListener('cb-aibot-runner', read);
    return () => {
      gone = true;
      window.clearInterval(id);
      window.removeEventListener('cb-aibot-runner', read);
    };
  }, [ctx.brandId]);
  // 상태·플랫폼·브랜드 필터 — 이 컴퓨터에 기억해서 다른 방·메뉴에 다녀와도 바꿀 때까지 그대로
  const [saved, setSaved] = usePersistentState<{ state: AiBotRoomState | 'all' | 'hired' | 'lost'; channel: string; brand: string }>('cb_aibot_f_control', { state: 'all', channel: 'all', brand: 'all' });
  const filter = saved.state;
  const channel = saved.channel;
  const brandFilter = saved.brand !== 'all' && !brands.some((b) => b.id === saved.brand) ? 'all' : saved.brand;
  const setFilter = (v: AiBotRoomState | 'all' | 'hired' | 'lost') => setSaved({ ...saved, state: v });
  // 「타업체 고용」 — 고객이 다른 업체로 정했다고 말했거나 숨고에 다른 고수 고용 표시가 뜬 방. 목록에서 내려가고 이 필터에서만 보인다(최근 60일)
  const [lost, setLost] = useState<AiBotRoomCard[]>([]);
  useEffect(() => {
    let gone = false;
    const read = () => {
      const t = getToken();
      if (!t) return;
      fetchAiBotRooms(t, undefined, 'hired_other')
        .then((r) => !gone && setLost(r.items))
        .catch(() => undefined);
    };
    read();
    const id = window.setInterval(read, 60_000);
    return () => {
      gone = true;
      window.clearInterval(id);
    };
  }, [filter]);
  const setChannel = (v: string) => setSaved({ ...saved, channel: v });
  const setBrandFilter = (v: string) => setSaved({ ...saved, brand: v });
  const [openId, setOpenId] = useState<string | null>(null);

  const brandTag = useCallback(
    (id: string | null) => {
      const i = brands.findIndex((b) => b.id === id);
      return i < 0 ? null : { name: brands[i].name, cls: BRAND_TONES[i % BRAND_TONES.length] };
    },
    [brands],
  );

  const openSoomgo = async () => {
    const st = (await soomgoExtRequest('status', null, 10000)) as { window?: boolean };
    // here: 숨고 창이 다른 가상 데스크톱에 있어도 지금 보고 있는 화면으로 가져온다
    const r = await soomgoExtRequest('place', st.window ? { focus: true, here: true } : { bounds: { left: 0, top: 0, width: 560, height: 920 }, focus: true }, 25000);
    if (!r.ok) toast.error(r.error || '숨고 창을 열지 못했어요.');
  };

  /** 미소 창 열기 — 닫혀 있으면 새로 띄우고, 떠 있으면 앞으로 가져온다 */
  const openMiso = async () => {
    const st = await misoWebStatus();
    const r = st.ok ? await misoWebShow() : await misoWebPlace({ left: 580, top: 0, width: 480, height: 920 }, true);
    if (!r.ok) toast.error(r.error || '미소 창을 열지 못했어요.');
  };

  const scoped = useMemo(() => rooms.filter((r) => (channel === 'all' || r.channel === channel) && (brandFilter === 'all' || r.operatingCompanyId === brandFilter)), [rooms, channel, brandFilter]);
  const lostScoped = useMemo(() => lost.filter((r) => (channel === 'all' || r.channel === channel) && (brandFilter === 'all' || r.operatingCompanyId === brandFilter)).sort((a, b) => (b.endedAt ?? '').localeCompare(a.endedAt ?? '')), [lost, channel, brandFilter]);
  const order: AiBotRoomState[] = ['wait', 'turn', 'human', 'marketer', 'bot', 'idle'];
  // 같은 무리 안에서는 새 고객 글이 온 방이 위 — CRM 상담봇 목록과 같은 기준(고객 글 시각, 없으면 우리 글 시각)
  const newest = (r: (typeof rooms)[number]) => r.lastCustomerAt ?? r.lastOurAt ?? '';
  // 통화를 원하는 방이 가장 위, 그다음 사람이 손볼 방(확인 기다림·답할 차례), 그 안에서는 새 고객 글 순
  const urgent = (r: (typeof rooms)[number]) => (r.callWantedAt ? 0 : r.state === 'wait' || r.state === 'turn' ? 1 : 2);
  const shown =
    filter === 'lost'
      ? lostScoped
      : scoped
          .filter((r) => filter === 'all' || (filter === 'hired' ? Boolean(r.hiredAt) : r.state === filter))
          .sort((a, b) => urgent(a) - urgent(b) || newest(b).localeCompare(newest(a)));
  const counts: [AiBotRoomState | 'all' | 'hired' | 'lost', string, string][] = [
    ['all', '전체', 'bg-slate-900'],
    ...order.map((k) => [k, STATE[k].label, STATE[k].dot] as [AiBotRoomState, string, string]),
    ['hired', '사후관리(내 고용)', 'bg-emerald-600'],
    ['lost', '타업체 고용', 'bg-slate-400'],
  ];
  const ext = soomgoExtensionVersion();
  // 수집 상태 한 줄(점 + 글자)
  const collect = (() => {
    const r = pc?.runner;
    if (!pc) return { dot: 'bg-slate-300', text: '수집 상태 확인 중…' };
    if (!r) return { dot: 'bg-amber-500', text: '수집하는 컴퓨터를 정하지 않았어요' };
    if (!r.on) return { dot: 'bg-slate-400', text: '봇 꺼짐' };
    if (pc.mine) return { dot: 'bg-emerald-500', text: `이 컴퓨터(${r.name})에서 수집 중` };
    const quietMin = Math.round((r.quietSec ?? 0) / 60);
    if (r.quietSec == null || r.quietSec > 180) return { dot: 'bg-rose-500', text: `${r.name} · ${r.quietSec == null ? '소식 없음' : `${quietMin}분째 소식 없음`}` };
    return { dot: 'bg-emerald-500', text: `${r.name}에서 수집 중` };
  })();

  return (
    <div className="flex flex-col gap-4">
      <MisoLoginBar brandName={(id) => brands.find((b) => b.id === id)?.name ?? ''} />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <SegmentedControl
          ariaLabel="채널"
          value={channel}
          onChange={setChannel}
          options={[
            { value: 'all', label: '전체' },
            { value: 'soomgo', label: '숨고' },
            { value: 'miso', label: '미소' },
          ]}
        />
        {brands.length > 1 ? (
          <SegmentedControl ariaLabel="브랜드" value={brandFilter} onChange={setBrandFilter} options={[{ value: 'all', label: '모든 브랜드' }, ...brands.map((b) => ({ value: b.id, label: b.name }))]} />
        ) : null}
        <span className="flex-1" />
        {/* 수집 상태 한 줄 — 점 + 글자. 켜고 끄기·컴퓨터 바꾸기는 「수집 설정」에서 */}
        <span className="inline-flex items-center gap-1.5 text-fluid-xs text-slate-700" title="숨고·미소 창을 움직여 고객 글을 모으는 컴퓨터는 한 대예요.">
          <span aria-hidden className={`size-2 rounded-full ${collect.dot}`} />
          {collect.text}
        </span>
        {canEdit && ext && pc?.mine && running ? (
          <>
            <Button variant="quiet" size="sm" onClick={() => void openSoomgo()}>
              숨고 창
            </Button>
            {isMisoWebExtensionReady() ? (
              <Button variant="quiet" size="sm" onClick={() => void openMiso()}>
                미소 창
              </Button>
            ) : null}
          </>
        ) : null}
        {canEdit ? <Button onClick={() => setParams((p) => { const n = new URLSearchParams(p); n.set('view', 'collect'); return n; })}>수집 설정</Button> : null}
      </div>

      {canEdit && pc?.mine && running ? (
        <div className="-mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-fluid-2xs text-slate-500" aria-live="polite">
          <span>{runLog || '시작하는 중…'}</span>
          {misoLog ? <span>{misoLog}</span> : null}
          {runner.brandMismatch && runner.switchSoomgoBrand ? (
            <Button
              variant="primary"
              size="sm"
              onClick={() =>
                void (async () => {
                  if (!(await confirmDialog({ title: `숨고 창을 ${brandName} 계정으로 바꿀까요?`, body: '지금 숨고 창의 로그인을 내보내고, 저장해 둔 이 브랜드의 숨고 계정으로 다시 로그인해요.', confirmLabel: '바꾸기' }))) return;
                  const r = await runner.switchSoomgoBrand!();
                  if (r.ok) toast.success(`숨고 창을 ${brandName} 계정으로 바꿨어요.`);
                  else toast.error(r.error || '바꾸지 못했어요.');
                })()
              }
            >
              숨고를 이 브랜드로 바꾸기
            </Button>
          ) : null}
        </div>
      ) : null}

      {running && health ? <HealthBar health={health} onBackToList={() => void soomgoExtRequest('backToList', null, 30000)} /> : null}

      <section aria-label="상태별 개수" className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-9">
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
            <span className="text-fluid-2xl font-bold tabular-nums text-slate-900">{k === 'all' ? scoped.length : k === 'hired' ? scoped.filter((r) => r.hiredAt).length : k === 'lost' ? lostScoped.length : scoped.filter((r) => r.state === k).length}</span>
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
            const urgent = r.state === 'wait' || r.state === 'turn' || quietMs > 2 * 3600 * 1000;
            const byLine = r.draft ? '' : lastByText(r.lastBy, r.channel);
            const botLine = r.draft ? (r.draft.handoffReason ? `사람에게 넘김: ${r.draft.handoffReason}` : `초안: ${r.draft.draftText}`) : r.lastOur;
            return (
              <button
                key={r.id}
                type="button"
                onClick={() => setOpenId(r.id)}
                className={`${CARD} flex flex-col gap-3 p-4 text-left hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 ${r.state === 'wait' ? 'ring-2 ring-inset ring-amber-500' : ''}`}
              >
                <span data-cb-chiprow className="flex h-5 min-w-0 items-center gap-1.5 overflow-hidden">
                  <StateChip cls={s.chip} dot={s.dot} label={s.label} short={AI_BOT_STATE_SHORT[r.state]} />
                  {r.takeoverBy ? (
                    <span className="min-w-0 truncate text-fluid-2xs font-bold leading-none text-violet-800" title={`${r.takeoverBy} 접촉 중`}>
                      <span data-cb-chip-long>{r.takeoverBy} 접촉 중</span>
                      <span data-cb-chip-short aria-hidden>
                        {r.takeoverBy}
                      </span>
                    </span>
                  ) : null}
                  <span className="min-w-2 flex-1" />
                  <CallWantedTag callWantedAt={r.callWantedAt} />
                  <HiredTag hiredAt={r.hiredAt} />
                  <LostTag endedReason={r.endedReason} endedAt={r.endedAt} />
                  <Tag cls={ch.cls}>{ch.label}</Tag>
                  {bt ? <Tag cls={bt.cls}>{bt.name}</Tag> : null}
                  {ctx.canWork ?? canEdit ? <RemoveRoomButton roomId={r.id} customerLabel={r.customerLabel} onRemoved={() => void reload()} /> : null}
                </span>
                {/* 이름 줄 — 한 줄 고정: 이름은 줄바꿈 없이, 집 정보는 남는 폭만큼 줄이고, CRM 표시는 길면 … 으로 */}
                <span data-cb-chiprow className="flex h-6 min-w-0 items-center gap-1.5 overflow-hidden">
                  <span className="max-w-[60%] shrink-0 truncate whitespace-nowrap text-fluid-sm font-bold text-slate-900">{r.customerLabel}</span>
                  <FavoriteHeart favorite={r.favorite} />
                  <PresenceDot online={r.online} onlineAt={r.onlineAt} checkedAt={r.onlineCheckedAt} compact />
                  <span className="min-w-0 flex-1 truncate text-fluid-2xs text-slate-500">{r.meta ?? ''}</span>
                  <CrmMatchTag crm={r.crm} size="xs" />
                </span>
                <span className="flex min-h-[84px] flex-col gap-1.5">
                  {r.lastCustomer ? <span className="line-clamp-2 max-w-[88%] self-start rounded-xl bg-slate-100 px-2.5 py-1.5 text-fluid-xs leading-relaxed text-slate-900">{r.lastCustomer}</span> : null}
                  {botLine && r.state !== 'turn' ? (
                    <span className="flex max-w-[88%] flex-col items-end gap-0.5 self-end">
                      {byLine ? <span className={`text-fluid-2xs font-bold ${r.lastBy?.who === 'bot' ? 'text-blue-800' : 'text-violet-800'}`}>{byLine}</span> : null}
                      <span
                        className={`line-clamp-2 rounded-xl px-2.5 py-1.5 text-fluid-xs leading-relaxed ${
                          r.state === 'wait' ? 'bg-white text-slate-900 ring-1 ring-inset ring-amber-500' : r.lastBy?.who === 'person' ? 'bg-violet-800 text-white' : 'bg-slate-900 text-white'
                        }`}
                      >
                        {botLine}
                      </span>
                    </span>
                  ) : null}
                  {r.state === 'turn' ? <span className="self-end text-fluid-2xs font-bold text-rose-700">아직 아무도 답하지 않았어요</span> : null}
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
      <p className="text-fluid-2xs text-slate-500">끝난 대화(우리 업체 고용 · 다른 고수 고용 · 3시간 동안 답 없음 · 고객이 끝내자고 함)와 대화창에서 「상담 완료」·「빼기」한 대화는 모두의 목록에서 사라져요. 줄의 ✕(닫기)는 내 목록에서만 닫고, 고객이 다시 말하면 다시 떠요. 누가 했는지는 「작업 기록」에 남아요.</p>

      {openId ? <RoomModal id={openId} ctx={ctx} runner={runner} brandTag={brandTag} onClose={() => setOpenId(null)} onChanged={reload} /> : null}
    </div>
  );
}

/** 우리가 보낸 글 위에 붙는 한 줄 — 누가, 어떻게 보냈는지 */
/** 대화방 머리·초안 칸의 작은 테두리 단추 — 높이 30, 한 줄 */
const XS_NAVY = 'inline-flex h-6 shrink-0 items-center whitespace-nowrap rounded-md border-[1.5px] border-slate-900 bg-slate-900 px-2.5 text-fluid-2xs font-bold text-white hover:bg-[#0c2a6b] disabled:opacity-50';
const XS_WARN = 'inline-flex h-6 shrink-0 items-center whitespace-nowrap rounded-md border-[1.5px] border-[#8f2d05] bg-white px-2 text-fluid-2xs font-bold text-[#8f2d05] hover:bg-[#ffe9dd] disabled:opacity-50';
const SEG = 'h-full min-w-0 flex-1 truncate px-2 text-center text-fluid-2xs font-bold hover:bg-[#e3f1ff] disabled:opacity-50';
const HEAD_BTN = 'inline-flex h-7 shrink-0 items-center whitespace-nowrap rounded-[7px] border-[1.5px] border-slate-900 bg-white px-2.5 text-fluid-xs font-bold text-slate-900 hover:bg-[#e3f1ff] disabled:opacity-50';
function senderLabel(m: { by?: string | null; how?: string }, channel?: string): string {
  const who = m.by?.trim() || '직원';
  switch (m.how) {
    case 'bot':
      return `봇 초안 · ${who} 확인`;
    case 'botEdit':
      return `봇 초안을 ${who} 님이 고침`;
    case 'manual':
      return `${who} · 직접 씀`;
    case 'form':
      return `서식 · ${who} 확인`;
    case 'phrase':
      return `${who} · 내 문구`;
    case 'photo':
      return `${who} · 사진`;
    case 'crm':
      return `${who} · CRM에서`;
    case 'action':
      return `${who}`;
    default:
      return channel === 'miso' ? '미소에서 직접' : '숨고에서 직접';
  }
}

export function RoomModal({
  id,
  ctx,
  runner,
  brandTag,
  onClose,
  onChanged,
  claimOnOpen,
}: {
  id: string;
  ctx: AiBotCtx;
  runner: AiBotRunner;
  brandTag: (id: string | null) => { name: string; cls: string } | null;
  onClose: () => void;
  onChanged: () => Promise<void>;
  /** CRM 에서 열었을 때 — 숨고·미소 창에서 방을 열면 이 방을 내가 맡은 것으로 한다(봇이 끼어들지 않게) */
  claimOnOpen?: boolean;
}) {
  // 채팅방 안의 일은 마케터도 한다
  const canEdit = ctx.canWork ?? ctx.canEdit;
  const [room, setRoom] = useState<AiBotRoomDetail | null>(null);
  const [drafts, setDrafts] = useState<AiBotDraft[]>([]);
  const [text, setText] = useState('');
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [orderFor, setOrderFor] = useState<AiBotDraft | null>(null);
  const [phraseOpen, setPhraseOpen] = useState(false);
  const [schedOpen, setSchedOpen] = useState(false);
  const [schedDate, setSchedDate] = useState('');
  const [schedTime, setSchedTime] = useState('09:00');
  const photoRef = useRef<HTMLInputElement | null>(null);
  const hasExt = Boolean(soomgoExtensionVersion());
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
  // 이 방이 바뀌었을 때만 다시 읽는다(어느 방인지 모르는 알림이면 읽는다)
  const myKey = room ? `${room.channel}:${room.chatId}` : null;
  useAiBotLive((what, chats) => {
    if (what !== 'chat' && (!chats || !myKey || chats.includes(myKey))) void load();
  });

  const pending = drafts.find((d) => d.status === 'PENDING') ?? null;
  const sending = drafts.some((d) => d.status === 'APPROVED' || (d.status as string) === 'SENDING');
  const lastIsCustomer = Boolean(room && room.messages.length && room.messages[room.messages.length - 1].from === 'c');
  // 초안이 새로 오면 입력칸에 채운다(사람이 고치는 중이면 건드리지 않는다)
  const textRef = useRef(text);
  textRef.current = text;
  useEffect(() => {
    // 입력칸이 비어 있으면 손댄 적이 있어도 새 초안을 채운다(초안이 와 있는데 빈칸으로 보이지 않게)
    if (!touched || !textRef.current.trim()) {
      setText(pending?.draftText ?? '');
      if (touched) setTouched(false);
    }
  }, [pending?.id, pending?.draftText, touched]);
  /** 숨고 창으로 바로 보낸다(문구 묶음·사진). 봇이 도는 중이면 끝나길 기다렸다 보낸다 */
  /**
   * CRM 상담봇 목록에서 연 방(claimOnOpen)은 마케터가 답을 보내면 그 마케터 목록에서 자동으로 내린다.
   * 고객이 다시 말하면 다시 뜬다. 관제에서는 하지 않는다(관리자는 전체 흐름을 본다).
   */
  const hideAfterReply = async (t: string) => {
    if (!claimOnOpen || !room) return;
    await hideAiBotRoom(t, room.id, { auto: true }).catch(() => undefined);
  };
  const sendSteps = async (steps: SoomgoMessageStep[], done: string, kind: 'phrase' | 'photo' | 'quote' = 'phrase', label?: string) => {
    const t = getToken();
    if (!room || !t || busy || !steps.length) return;
    setBusy(true);
    try {
      await runner.hold(async () => {
        const opened = await soomgoExtRequest('openRoom', { chatId: room.chatId }, 45000);
        if (!opened.ok) throw new Error(opened.error || '숨고 채팅방을 열지 못했어요.');
        const r = await soomgoExtRequest('sendSteps', { steps, chatId: room.chatId }, 180000);
        if (!r.ok) throw new Error(r.error || '숨고로 보내지 못했어요.');
        await soomgoExtRequest('backToList', null, 30000);
      });
      await reportAiBotRoomSent(
        t,
        room.id,
        steps.map((s) => (s.type === 'text' ? s.text : `(사진 ${s.urls.length}장)`)),
        kind,
        label,
      ).catch(() => undefined);
      await hideAfterReply(t);
      toast.success(done);
      await load();
      await onChanged();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '보내지 못했어요.');
    } finally {
      setBusy(false);
    }
  };
  /** 미소 방으로 바로 보낸다(이 컴퓨터의 미소 창) — 견적보내기 등 */
  const sendMisoSteps = async (steps: SoomgoMessageStep[], done: string, kind: 'phrase' | 'photo' | 'quote' = 'phrase', label?: string) => {
    const t = getToken();
    if (!room || !t || busy || !steps.length) return;
    setBusy(true);
    try {
      const opened = await misoWebOpenRoom(room.chatId);
      if (!opened.ok) throw new Error(opened.error || '미소 채팅방을 열지 못했어요.');
      const flat: { type: 'text'; text: string } | { type: 'image'; url: string } extends infer _ ? ({ type: 'text'; text: string } | { type: 'image'; url: string })[] : never = [];
      for (const st of steps) {
        if (st.type === 'text') flat.push({ type: 'text', text: st.text });
        else for (const url of st.urls) flat.push({ type: 'image', url });
      }
      const r = await misoWebSendSteps(room.chatId, flat);
      if (!r.ok) throw new Error(r.error || '미소로 보내지 못했어요.');
      await reportAiBotRoomSent(
        t,
        room.id,
        steps.map((s) => (s.type === 'text' ? s.text : `(사진 ${s.urls.length}장)`)),
        kind,
        label,
      ).catch(() => undefined);
      await hideAfterReply(t);
      toast.success(done);
      await load();
      await onChanged();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '보내지 못했어요.');
    } finally {
      setBusy(false);
    }
  };
  const onPhotos = async (files: FileList | null) => {
    const t = getToken();
    const list = Array.from(files ?? []).filter((f) => f.type.startsWith('image/')).slice(0, 10);
    if (photoRef.current) photoRef.current.value = '';
    if (!t || !list.length) return;
    const ok = await confirmDialog({ title: `사진 ${list.length}장을 보낼까요?`, body: `${room?.customerLabel ?? '고객'} 님 숨고 채팅방으로 바로 보내요.`, confirmLabel: '보내기' });
    if (!ok) return;
    try {
      const urls: string[] = [];
      for (const f of list) urls.push(await uploadTelecrmSoomgoPresetImage(t, f));
      await sendSteps([{ type: 'images', urls, mode: 'bundle' }], `사진 ${urls.length}장을 보냈어요.`, 'photo');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '사진을 올리지 못했어요.');
    }
  };
  /** 숨고 「고용 요청」 — 고객에게 실제로 간다 */
  // 숨고 즐겨찾기(하트) — 수집 컴퓨터의 숨고 창이 방을 열고 하트를 누른다. 결과는 방 목록이 새로 읽히며 반영된다
  /** 통화 완료 — 마케터가 전화한 뒤 전화 표시를 내린다 */
  const callDone = async () => {
    const t = getToken();
    if (!t || !room) return;
    try {
      await markAiBotRoomCallDone(t, room.id);
      const r = await fetchAiBotRoom(t, room.id);
      setRoom(r.room);
      setDrafts(r.drafts);
      toast.success('통화 완료로 바꿨어요.');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '통화 완료로 바꾸지 못했어요.');
    }
  };
  const [favBusy, setFavBusy] = useState(false);
  const toggleFavorite = async () => {
    const t = getToken();
    if (!t || !room) return;
    const on = !(room.favorite === true);
    setFavBusy(true);
    try {
      await setAiBotRoomFavorite(t, room.id, on);
      toast.success(on ? '즐겨찾기를 켜 달라고 숨고 창에 부탁했어요.' : '즐겨찾기를 꺼 달라고 숨고 창에 부탁했어요.');
      // 결과가 오면 방 목록 알림으로 다시 읽힌다 — 20초 안에 안 오면 알려 준다
      const before = room.favorite;
      window.setTimeout(() => {
        void (async () => {
          const tk = getToken();
          const r = tk ? await fetchAiBotRoom(tk, room.id).catch(() => null) : null;
          if (r) {
            setRoom(r.room);
            setDrafts(r.drafts);
          }
          setFavBusy(false);
          if (!r || r.room.favorite === before) toast.error('숨고 창이 아직 처리하지 못했어요. 봇을 돌리는 컴퓨터가 켜져 있는지 봐 주세요.');
        })();
      }, 20_000);
    } catch (e) {
      setFavBusy(false);
      toast.error(e instanceof Error ? e.message : '즐겨찾기를 바꾸지 못했어요.');
    }
  };
  const hireRequest = async () => {
    const t = getToken();
    if (!room || !t || busy) return;
    const ok = await confirmDialog({ title: `${room.customerLabel} 님에게 고용을 요청할까요?`, body: '숨고에서 고객에게 고용 요청이 가요. 고용이 확정되면 리뷰를 받을 수 있고 고용 수가 올라가요.', confirmLabel: '고용 요청하기' });
    if (!ok) return;
    setBusy(true);
    try {
      await runner.hold(async () => {
        const opened = await soomgoExtRequest('openRoom', { chatId: room.chatId }, 45000);
        if (!opened.ok) throw new Error(opened.error || '숨고 채팅방을 열지 못했어요.');
        const r = await soomgoExtRequest('hireRequest', { chatId: room.chatId }, 40000);
        if (!r.ok) throw new Error(r.error || '고용 요청을 보내지 못했어요.');
        await soomgoExtRequest('backToList', null, 30000);
      });
      await reportAiBotRoomSent(t, room.id, ['(숨고 고용 요청을 보냈어요)'], 'action').catch(() => undefined);
      toast.success('고용 요청을 보냈어요. 이어서 서비스 일정을 등록할 수 있어요.');
      await load();
      setSchedOpen(true); // 숨고도 고용 요청 뒤에 일정을 묻는다
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '고용 요청을 보내지 못했어요.');
      await soomgoExtRequest('backToList', null, 30000).catch(() => undefined);
    } finally {
      setBusy(false);
    }
  };
  /** 숨고 「일정 등록」 — 시작 날짜·시간. 등록해 두면 시작 시간에 고용이 자동 확정된다 */
  const registerSchedule = async () => {
    const t = getToken();
    if (!room || !t || busy || !schedDate || !schedTime) return;
    setBusy(true);
    try {
      let registered = '';
      await runner.hold(async () => {
        const opened = await soomgoExtRequest('openRoom', { chatId: room.chatId }, 45000);
        if (!opened.ok) throw new Error(opened.error || '숨고 채팅방을 열지 못했어요.');
        const r = await soomgoExtRequest('registerSchedule', { chatId: room.chatId, ymd: schedDate, time: schedTime }, 60000);
        if (!r.ok) throw new Error(r.error || '일정을 등록하지 못했어요.');
        registered = typeof r.registered === 'string' ? r.registered : `${schedDate} ${schedTime}`;
        await soomgoExtRequest('backToList', null, 30000);
      });
      await reportAiBotRoomSent(t, room.id, [`(숨고 일정 등록: ${registered})`], 'action').catch(() => undefined);
      toast.success(`일정을 등록했어요 — ${registered}`);
      setSchedOpen(false);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '일정을 등록하지 못했어요.');
      await soomgoExtRequest('backToList', null, 30000).catch(() => undefined);
    } finally {
      setBusy(false);
    }
  };
  /** 숨고에서 이 고객의 요청서(평수·날짜·요청 사항)를 읽어 온다 — 봇이 도는 중이면 끝나길 기다렸다 읽는다 */
  const [reqBusy, setReqBusy] = useState(false);
  const loadRequest = async () => {
    const t = getToken();
    if (!room || !t || reqBusy || !room.operatingCompanyId) return;
    setReqBusy(true);
    try {
      const got = await runner.hold(async () => {
        const tr = await soomgoExtRequest('learnReadTranscript', { chatId: room.chatId, withRequest: true }, 90000);
        await soomgoExtRequest('backToList', null, 30000);
        return tr;
      });
      if (!got.ok) throw new Error(got.error || '숨고에서 읽지 못했어요.');
      const data = got as unknown as { hiredOther?: boolean; messages: (AiBotTurn & { from: string })[]; request?: AiBotRequestInfo | null };
      const info = requestInfoText(data.request);
      const messages = attachTurnTimes(data.messages ?? []).filter((m) => m.from === 'c' || m.from === 'p' || m.from === 's') as AiBotTurn[];
      // 대화(사진 포함)는 요청서가 없어도 새로 읽은 것으로 바꾼다 — 초안·시간은 그대로
      if (!info) {
        if (!messages.length) throw new Error('이 방에서는 대화와 요청서를 찾지 못했어요. 「숨고 채팅방 열기」로 직접 확인해 주세요.');
        await syncAiBotRoom(t, { operatingCompanyId: room.operatingCompanyId, chatId: room.chatId, customerName: null, messages, refreshOnly: true });
        await load();
        toast.success('대화를 다시 읽었어요 (요청서는 찾지 못했어요).');
        return;
      }
      await syncAiBotRoom(t, { operatingCompanyId: room.operatingCompanyId, chatId: room.chatId, customerName: null, hiredOther: Boolean(data.hiredOther), messages, requestInfo: info, refreshOnly: true });
      await load();
      toast.success('요청서와 대화(사진 포함)를 다시 읽었어요.');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '요청서를 불러오지 못했어요.');
    } finally {
      setReqBusy(false);
    }
  };
  /** 초안 다시 쓰기 — 가르친 것이 반영됐는지 보려고 지금 설정으로 새로 쓴다. 바로 전 초안은 아래에 견줘 볼 수 있게 남긴다 */
  const [redrafting, setRedrafting] = useState(false);
  const [prevDraft, setPrevDraft] = useState<string | null>(null);
  /** 「이렇게 고쳐」 — 이번 답만 고쳐 쓰기. 끝에 「앞으로도·계속·항상」이 있으면 규칙으로 남기는 창까지 이어 간다 */
  const [reviseText, setReviseText] = useState('');
  const [revising, setRevising] = useState(false);
  const [reviseCount, setReviseCount] = useState(0);
  const [lastRevise, setLastRevise] = useState<{ instruction: string; before: string; after: string } | null>(null);
  const [teach, setTeach] = useState<{ reply: string; changes: AiChatbotChange[]; on: boolean[] } | null>(null);
  const [teachBusy, setTeachBusy] = useState(false);
  const [teachAll, setTeachAll] = useState<boolean>(() => {
    try {
      return localStorage.getItem('cb_aibot_teach_all') !== '0';
    } catch {
      return true;
    }
  });
  const roomBrandId = room?.operatingCompanyId ?? ctx.brandId;
  const otherBrandIds = Object.keys(ctx.brandNames ?? {}).filter((b) => b !== roomBrandId);
  const lastCustomerText = room ? [...room.messages].reverse().find((m) => m.from === 'c')?.text ?? '' : '';
  const revise = async () => {
    const t = getToken();
    const instruction = reviseText.trim();
    if (!t || !room || !instruction || revising) return;
    const standing = /(앞으로도|앞으로|계속|항상)\s*[.!~요]*\s*$/.test(instruction);
    const before = text;
    setRevising(true);
    try {
      const r = await reviseAiBotRoom(t, room.id, instruction, before);
      setPrevDraft(r.previous ?? before);
      setTouched(false);
      setReviseText('');
      setReviseCount((n) => n + 1);
      const after = r.item.draftText;
      setLastRevise({ instruction, before, after });
      await load();
      await onChanged();
      if (standing && ctx.canEdit) await openTeach({ instruction, before, after });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '초안을 고쳐 쓰지 못했어요.');
    } finally {
      setRevising(false);
    }
  };
  /** 「앞으로도 이렇게」 — 방금 지시와 전·후 초안을 말로 가르치기에 넘겨 변경 목록을 받는다 */
  const openTeach = async (rv: { instruction: string; before: string; after: string }) => {
    const t = getToken();
    if (!t || !room || teachBusy) return;
    setTeachBusy(true);
    setTeach(null);
    try {
      const r = await teachAiBot(t, roomBrandId, [{ role: 'user', text: `방금 초안을 「${rv.instruction}」라고 고쳤어요. 앞으로 같은 상황에서는 이렇게 답하게 규칙으로 남겨 주세요.` }], { customerMessage: lastCustomerText, instruction: rv.instruction, before: rv.before, after: rv.after });
      setTeach({ reply: r.reply, changes: r.changes, on: r.changes.map(() => true) });
      if (!r.changes.length) toast.error(r.reply || '규칙으로 만들 것을 찾지 못했어요.');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '규칙을 만들지 못했어요.');
    } finally {
      setTeachBusy(false);
    }
  };
  /** 변경 목록을 저장하고, 지시 없이 초안을 다시 써서 같은 결과가 나오는지 바로 보여 준다 */
  const applyTeach = async () => {
    const t = getToken();
    if (!t || !room || !teach || teachBusy) return;
    const picked = teach.changes.filter((_, i) => teach.on[i]);
    if (!picked.length) return;
    setTeachBusy(true);
    try {
      await applyAiBotChanges(t, roomBrandId, picked, { source: '대화방에서 가르침', instruction: `${room.customerLabel} 방 — ${lastRevise?.instruction ?? ''}` }, teachAll && otherBrandIds.length ? otherBrandIds : undefined);
      setTeach(null);
      toast.success(`규칙으로 남겼어요${teachAll && otherBrandIds.length ? ' (모든 브랜드)' : ''}. 지시 없이 초안을 다시 써 볼게요.`);
      await redraft();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '규칙을 저장하지 못했어요.');
    } finally {
      setTeachBusy(false);
    }
  };
  const redraft = async () => {
    const t = getToken();
    if (!t || !room || redrafting) return;
    setRedrafting(true);
    try {
      const r = await redraftAiBotRoom(t, room.id);
      setPrevDraft(r.previous);
      setTouched(false);
      await load();
      await onChanged();
      toast.success('지금 설정으로 초안을 다시 썼어요.');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '초안을 다시 쓰지 못했어요.');
    } finally {
      setRedrafting(false);
    }
  };
  /**
   * 방을 열었는데 고객이 마지막으로 말했고 그 말에 대한 초안이 없으면(봇이 꺼져 있었거나 사람이 맡은 뒤 온 글 등)
   * 한 번 조용히 써서 「직접 답하기」 칸에 넣는다 — 관제·CRM 어디서 열어도 추천 답이 들어가 있게.
   */
  const autoDrafted = useRef<string | null>(null);
  useEffect(() => {
    if (!room || !canEdit || pending || sending || !lastIsCustomer || redrafting) return;
    if (autoDrafted.current === room.id) return;
    const lastC = room.lastCustomerAt ? Date.parse(room.lastCustomerAt) : 0;
    // 이 고객 말 뒤에 이미 쓴 초안(보냈거나 거둔 것)이 있으면 다시 쓰지 않는다
    if (drafts.some((d) => Date.parse(d.createdAt) >= lastC - 1000)) return;
    autoDrafted.current = room.id;
    const t = getToken();
    if (!t) return;
    setRedrafting(true);
    void redraftAiBotRoom(t, room.id)
      .then(() => load())
      .catch(() => undefined)
      .finally(() => setRedrafting(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room?.id, room?.lastCustomerAt, canEdit, pending?.id, sending, lastIsCustomer, drafts.length]);
  /** 이 방을 내가 맡는다 — 다른 사람이 맡고 있으면 한 번 더 묻는다 */
  const takeOver = async (opts: { keepDraft?: boolean; quiet?: boolean } = {}): Promise<boolean> => {
    const t = getToken();
    if (!t || !room) return false;
    try {
      await patchAiBotRoom(t, room.id, { humanTakeover: true, keepDraft: opts.keepDraft });
      return true;
    } catch (e) {
      if (e instanceof AiBotRoomTakenError) {
        if (opts.quiet) return false;
        const ok = await confirmDialog({ title: `${e.takenBy || '다른 직원'} 님이 접촉 중이에요`, body: '이 방을 내가 맡을까요? 관제와 CRM 에 내 이름으로 바뀌어 보여요.', confirmLabel: '내가 맡기' });
        if (!ok) return false;
        await patchAiBotRoom(t, room.id, { humanTakeover: true, keepDraft: opts.keepDraft, force: true });
        return true;
      }
      throw e;
    }
  };
  const claimAfterOpen = async () => {
    if (!claimOnOpen || !room || room.humanTakeover) return;
    try {
      if (await takeOver({ keepDraft: true, quiet: true })) {
        toast.success('이 방은 내가 맡았어요. 봇은 이 방에 초안을 쓰지 않아요.');
        await load();
        await onChanged();
      }
    } catch {
      /* 맡기를 못 해도 방은 열어 둔다 */
    }
  };
  const openInMiso = async () => {
    if (!room) return;
    const r = await misoWebOpenRoom(room.chatId);
    if (!r.ok) return void toast.error(r.error || '미소 채팅방을 열지 못했어요.');
    await misoWebShow();
    await claimAfterOpen();
  };
  const openInSoomgo = async () => {
    if (!room) return;
    const r = await soomgoExtRequest('openRoom', { chatId: room.chatId }, 40000);
    if (!r.ok) return void toast.error(r.error || '숨고 채팅방을 열지 못했어요.');
    await soomgoExtRequest('place', { focus: true, here: true }, 25000);
    await claimAfterOpen();
  };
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
    if (pending && (body || pending.forms?.length))
      return run(async (t) => {
        await decideAiBotDraft(t, pending.id, 'send', body);
        await hideAfterReply(t);
      }, '보내기로 했어요. 봇을 돌리는 PC 가 곧 보내요.');
    if (body && room)
      return run(async (t) => {
        await sayInAiBotRoom(t, room.id, body);
        await hideAfterReply(t);
      }, '보내기로 했어요. 봇을 돌리는 PC 가 곧 보내요.');
    return undefined;
  };
  /** 한 줄 채팅 — 초안과 상관없이 마케터가 바로 써서 보낸다 */
  const [quick, setQuick] = useState('');
  const sendQuick = () => {
    const body = quick.trim();
    if (!body || !room) return undefined;
    return run(async (t) => {
      await sayInAiBotRoom(t, room.id, body);
      await hideAfterReply(t);
      setQuick('');
    }, '보내기로 했어요. 봇을 돌리는 PC 가 곧 보내요.');
  };
  /** 상담 완료 — 사유 없이 바로 목록에서 내린다(고객이 다시 말을 걸면 되살아난다) */
  const finishRoom = async () => {
    if (!room) return;
    const t = getToken();
    if (!t || busy) return;
    setBusy(true);
    try {
      const r = await patchAiBotRoom(t, room.id, { end: true, done: true });
      toast.success(r.crmDone ? `${room.customerLabel} 님 상담을 완료했어요. CRM 부재·보류 ${r.crmDone}건도 상담완료로 바꿨어요.` : `${room.customerLabel} 님 상담을 완료했어요.`);
      await onChanged();
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '완료하지 못했어요.');
    } finally {
      setBusy(false);
    }
  };
  const endRoom = async () => {
    if (!room) return;
    if (!(await removeRoomFromList(room.id, room.customerLabel))) return;
    await onChanged();
    onClose();
  };

  const ch = room ? (CHANNEL[room.channel] ?? { label: room.channel, cls: 'bg-slate-700 text-white' }) : null;
  const bt = room ? brandTag(room.operatingCompanyId) : null;
  const notes = drafts.filter((d) => d.note).slice(0, 3);
  const order = pending?.action?.type === 'orderform' ? pending : null;

  return (
    <Modal
      title={room ? `${room.customerLabel} 님과의 대화` : '대화'}
      onClose={onClose}
      wide
      brand
      head={
        room ? (
          <>
            {ch ? <Tag cls={ch.cls}>{ch.label}</Tag> : null}
            {bt ? <Tag cls={bt.cls}>{bt.name}</Tag> : null}
            <PresenceDot online={room.online} onlineAt={room.onlineAt} checkedAt={room.onlineCheckedAt} compact />
            <CallWantedTag callWantedAt={room.callWantedAt} />
            {room.callWantedAt && (ctx.canWork ?? canEdit) ? (
              <button type="button" disabled={busy} onClick={() => void callDone()} className={XS_WARN} title="마케터가 전화한 뒤 누르면 전화 표시가 내려가요">
                통화 완료
              </button>
            ) : null}
            <HiredTag hiredAt={room.hiredAt} />
            <span className="min-w-0 flex-1" />
            {canEdit ? (
              <label className={`inline-flex h-6 shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-md border-[1.5px] px-2 text-fluid-2xs font-bold ${room.humanTakeover ? 'border-slate-900 bg-[#bfe0ff] text-slate-900' : 'border-slate-900 bg-white text-slate-900 hover:bg-[#e3f1ff]'}`} title={room.humanTakeover ? '봇에게 돌려주면 다시 봇이 초안을 써요' : '내가 맡으면 봇은 이 방에 초안을 쓰지 않아요'}>
                <input
                  type="checkbox"
                  className="size-3.5 accent-[#058cf9]"
                  checked={room.humanTakeover}
                  disabled={busy}
                  onChange={(e) => {
                    const v = e.target.checked;
                    void run(async (t) => {
                      if (v) {
                        if (!(await takeOver())) throw new Error('맡지 않았어요.');
                      } else await patchAiBotRoom(t, room.id, { humanTakeover: false });
                    }, v ? '이 방은 내가 맡았어요. 봇은 초안을 쓰지 않아요.' : '봇에게 돌려줬어요. 다시 봇이 초안을 써요.');
                  }}
                />
                {room.humanTakeover && room.takeoverBy ? `${room.takeoverBy} 맡음` : '내가 맡기'}
              </label>
            ) : null}
            {canEdit ? (
              <button type="button" disabled={busy} onClick={() => void finishRoom()} className={XS_NAVY} title="상담을 끝내고 목록에서 내려요. 고객이 다시 말을 걸면 다시 올라와요.">
                상담 완료
              </button>
            ) : null}
          </>
        ) : null
      }
    >
      {!room ? (
        <p className="py-10 text-center text-fluid-sm text-slate-400">불러오는 중…</p>
      ) : (
        <div className="flex flex-col gap-4 py-1 lg:flex-row">
          <div className="flex min-w-0 flex-[3] flex-col gap-2.5">
            <div className="flex flex-nowrap items-center gap-x-2.5 overflow-hidden" aria-label="진행 단계">
              <span role="group" aria-label="진행 단계 — 눌러서 바꾸기" className="inline-flex h-6 shrink-0 items-center overflow-hidden rounded-md border-[1.5px] border-slate-900">
                {STEPS.map((name, i) => {
                  const on = i === room.step;
                  const passed = i < room.step;
                  return (
                    <button
                      key={name}
                      type="button"
                      disabled={busy || !canEdit}
                      aria-pressed={on}
                      title={canEdit ? `${name} 단계로 바꾸기` : `${name} 단계`}
                      onClick={() => {
                        if (i !== room.step) void run(async (t) => { await patchAiBotRoom(t, room.id, { step: i }); }, `${name} 단계로 바꿨어요.`);
                      }}
                      className={`inline-flex h-full items-center gap-1 px-2.5 text-fluid-2xs font-bold transition-colors disabled:cursor-default ${on ? 'bg-[#058cf9] text-slate-900 shadow-[inset_0_0_0_1.5px_#e3f1ff]' : passed ? 'bg-[#bfe0ff] text-slate-900' : 'bg-white text-slate-600 hover:bg-[#e3f1ff]'} ${i > 0 ? 'border-l-[1.5px] border-slate-900' : ''}`}
                    >
                      {passed ? <span aria-hidden>✓</span> : null}
                      {name}
                    </button>
                  );
                })}
              </span>
              <span className="min-w-0 flex-1 truncate text-fluid-2xs text-slate-600" title={room.meta ?? ''}>{room.meta ?? ''}</span>
              <CrmMatchTag crm={room.crm} size="xs" />
              {room.schedule && room.schedule.kind !== 'none' ? (
                <span
                  className={`inline-flex h-5 shrink-0 items-center whitespace-nowrap rounded-md px-1.5 text-fluid-2xs font-bold ${room.schedule.state === '가능' ? 'bg-[#e3f1ff] text-slate-900' : room.schedule.state === '불가' ? 'bg-[#ffe9dd] text-[#8f2d05]' : 'bg-[#ffe9dd] text-[#8f2d05]'}`}
                  title={`희망 날짜와 자리${room.schedule.state ? ` — ${room.schedule.state}` : ''}`}
                >
                  희망 {room.schedule.ymd ? `${Number(room.schedule.ymd.slice(5, 7))}/${Number(room.schedule.ymd.slice(8, 10))}` : `「${room.schedule.text ?? ''}」`}
                  {room.schedule.slot ? ` ${room.schedule.slot === 'any' ? '아무 때나' : room.schedule.slot}` : ''}
                  {room.schedule.am != null && room.schedule.pm != null ? ` · 자리 오전 ${room.schedule.am} 오후 ${room.schedule.pm}` : ''}
                  {room.schedule.state ? ` · ${room.schedule.state}` : ''}
                </span>
              ) : null}
            </div>
            {room.endedAt ? (
              <p className="flex items-center gap-2 rounded-lg bg-[#ffe9dd] px-3 py-1.5 text-fluid-xs font-bold text-[#8f2d05]">
                <span className="min-w-0 flex-1">{room.endedReason === 'hired_other' ? '타업체 고용으로 닫힌 방이에요' : room.endedReason === 'hired_me' ? '고용으로 닫힌 방이에요' : '닫힌 방이에요'} — 목록에는 안 보이고, 고객이 다시 말을 걸면 올라와요.</span>
                {canEdit ? (
                  <button type="button" disabled={busy} onClick={() => void run(async (t) => { await patchAiBotRoom(t, room.id, { reopen: true }); }, '목록에 다시 올렸어요.')} className={XS_WARN}>
                    다시 올리기
                  </button>
                ) : null}
              </p>
            ) : null}
            {room.humanTakeover ? (
              <p className="rounded-lg bg-[#e3f1ff] px-3 py-1.5 text-fluid-xs font-bold text-slate-900">
                {room.takeoverBy ? `${room.takeoverBy} 님이 접촉 중이에요` : '사람이 맡은 방이에요'} — 봇은 이 방에 초안을 쓰지 않아요.
              </p>
            ) : null}
            {(room.channel === 'soomgo' && (ctx.canWork ?? canEdit)) || (room.channel === 'miso' && isMisoWebExtensionReady()) || canEdit ? (
              <div className="flex h-6 items-center gap-1.5" aria-label="숨고·미소 동작">
                {room.channel === 'soomgo' && (ctx.canWork ?? canEdit) ? (
                  <button
                    type="button"
                    disabled={favBusy}
                    aria-pressed={room.favorite === true}
                    title={room.favorite === true ? '숨고 즐겨찾기 끄기' : room.favorite === false ? '숨고 즐겨찾기 켜기' : '숨고 즐겨찾기(아직 모름) — 누르면 켜요'}
                    onClick={() => void toggleFavorite()}
                    className="inline-flex h-6 w-7 shrink-0 items-center justify-center rounded-md border-[1.5px] border-slate-900 bg-white text-[#b93a06] hover:bg-[#ffe9dd] disabled:opacity-50"
                  >
                    <svg aria-hidden viewBox="0 0 24 24" className="size-3.5" fill={room.favorite ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round">
                      <path d="M12 20.5s-7.5-4.6-9.3-9.2C1.5 8.2 3.6 4.5 7.2 4.5c2 0 3.6 1.1 4.8 2.7 1.2-1.6 2.8-2.7 4.8-2.7 3.6 0 5.7 3.7 4.5 6.8-1.8 4.6-9.3 9.2-9.3 9.2z" />
                    </svg>
                  </button>
                ) : null}
                <span role="group" className="flex h-6 min-w-0 flex-1 overflow-hidden rounded-md border-[1.5px] border-slate-900 bg-white text-fluid-2xs font-bold text-slate-900">
                  {room.channel === 'soomgo' && soomgoExtensionVersion() ? (
                    <>
                      {canEdit ? (
                        <>
                          <button type="button" className={SEG} disabled={busy} onClick={() => void hireRequest()}>고용 요청</button>
                          <button type="button" className={`${SEG} border-l-[1.5px] border-slate-900`} disabled={busy} onClick={() => setSchedOpen(true)}>일정 등록</button>
                        </>
                      ) : null}
                      <button type="button" className={`${SEG} ${canEdit ? 'border-l-[1.5px] border-slate-900' : ''}`} onClick={() => void openInSoomgo()}>숨고에서 열기</button>
                    </>
                  ) : null}
                  {room.channel === 'miso' && isMisoWebExtensionReady() ? (
                    <button type="button" className={SEG} onClick={() => void openInMiso()}>미소에서 열기</button>
                  ) : null}
                  {canEdit ? (
                    <button type="button" className={`${SEG} bg-[#ffe9dd] text-[#8f2d05] hover:bg-[#ffdcc8] ${(room.channel === 'soomgo' && soomgoExtensionVersion()) || (room.channel === 'miso' && isMisoWebExtensionReady()) ? 'border-l-[1.5px] border-slate-900' : ''}`} disabled={busy} onClick={() => void endRoom()} title="사유를 적고 목록에서 빼요">
                      사유 적고 빼기
                    </button>
                  ) : null}
                </span>
              </div>
            ) : null}
            <div className="flex h-[clamp(220px,38vh,340px)] flex-col gap-2 overflow-y-auto rounded-xl border-[1.5px] border-[#c7d7ea] bg-[#f3f8fd] p-3">
              {room.messages.map((m, i) => {
                const when = m.ts ?? (m.at ? new Date(m.at).getTime() : undefined);
                const prevWhen = i > 0 ? (room.messages[i - 1].ts ?? (room.messages[i - 1].at ? new Date(room.messages[i - 1].at as string).getTime() : undefined)) : undefined;
                const dayLine = when != null && !sameTurnDay(when, prevWhen) ? turnDayLabel(when) : null;
                return (
                  <Fragment key={i}>
                    {dayLine ? <span className="self-center rounded-full bg-[#e3f1ff] px-3 py-0.5 text-fluid-2xs text-slate-600">{dayLine}</span> : null}
                    <div className={`flex max-w-[84%] flex-col gap-0.5 ${m.from === 'p' ? 'items-end self-end' : 'items-start self-start'}`}>
                      {m.from === 'p' ? (
                        <span className={`text-fluid-2xs font-bold ${m.how ? 'text-slate-900' : 'text-slate-600'}`}>{senderLabel(m, room.channel)}</span>
                      ) : i === 0 || room.messages[i - 1].from !== 'c' ? (
                        <span className="text-fluid-2xs font-bold text-[#058cf9]">{room.customerLabel}</span>
                      ) : null}
                      <TurnBubble text={m.text} images={m.images} mine={m.from === 'p'} clip={600} brand />
                      {when != null ? <span className="text-[10px] text-slate-600">{turnTimeLabel(when)}</span> : null}
                    </div>
                  </Fragment>
                );
              })}
              {notes.map((d) => (
                <p key={d.id} className="self-center rounded-full bg-emerald-100 px-3 py-1 text-fluid-2xs text-emerald-900">
                  {d.note}
                </p>
              ))}
              <div ref={endRef} />
            </div>
            {canEdit ? (
              <div className="flex flex-col gap-2">
                <form
                  className="flex items-center gap-1.5"
                  autoComplete="off"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void sendQuick();
                  }}
                >
                  <label htmlFor="aibot-room-quick" className="sr-only">
                    바로 보내기
                  </label>
                  <input
                    id="aibot-room-quick"
                    value={quick}
                    onChange={(e) => setQuick(e.target.value)}
                    placeholder="바로 보낼 말 한 줄 (Enter로 보내기)"
                    className="h-8 min-w-0 flex-1 rounded-lg border-[1.5px] border-[#c7d7ea] bg-white px-3 text-fluid-sm text-slate-900 placeholder:text-slate-400 focus:border-[#058cf9] focus:outline-none"
                  />
                  <Button size="sm" variant="secondary" type="submit" disabled={busy || !quick.trim()}>
                    보내기
                  </Button>
                </form>
                <div className={`flex flex-col gap-2 rounded-xl border-[1.5px] p-3 ${pending ? 'border-[#8f2d05] bg-[#ffe9dd]' : 'border-[#c7d7ea] bg-white'}`}>
                  <div className="flex flex-wrap items-center gap-2 text-fluid-xs">
                    <span className={`inline-flex h-5 items-center rounded-md px-1.5 text-fluid-2xs font-bold ${pending ? 'bg-[#8f2d05] text-white' : 'bg-slate-900 text-white'}`}>{pending ? '봇 초안' : '직접 답하기'}</span>
                    {reviseCount > 0 ? <span className="inline-flex h-5 items-center rounded-md bg-[#e3f1ff] px-1.5 text-fluid-2xs font-bold text-slate-900">고쳐 씀 {reviseCount}회</span> : null}
                    <label htmlFor="aibot-room-reply" className={`font-bold ${pending ? 'text-[#8f2d05]' : 'text-slate-600'}`}>
                      {pending ? (pending.handoffReason ? `사람이 답해야 해요 — ${pending.handoffReason}` : '고쳐서 보낼 수 있어요') : ''}
                    </label>
                    {sending ? <span className="text-fluid-2xs text-blue-800">앞서 보낸 글을 보내는 중…</span> : null}
                    {redrafting && !pending ? <span className="text-fluid-2xs text-amber-800">AI 초안 쓰는 중…</span> : null}
                    <span className="flex-1" />
                    {lastRevise ? <span className="max-w-[40%] truncate text-fluid-2xs text-slate-500" title={lastRevise.instruction}>지시: 「{lastRevise.instruction}」</span> : null}
                    {prevDraft ? (
                      <button
                        type="button"
                        className="text-fluid-2xs font-semibold text-slate-600 underline underline-offset-2 hover:text-slate-900"
                        onClick={() => {
                          setText(prevDraft);
                          setTouched(true);
                          setPrevDraft(null);
                        }}
                      >
                        되돌리기
                      </button>
                    ) : null}
                  </div>
                  <textarea
                    id="aibot-room-reply"
                    // 초안이 길어도 끝까지 한눈에 보이게 글 길이에 맞춰 칸을 키운다
                    rows={Math.min(16, Math.max(4, text.split('\n').reduce((n, line) => n + 1 + Math.floor(line.length / 34), 0)))}
                    maxLength={2000}
                    value={text}
                    onChange={(e) => {
                      setText(e.target.value);
                      setTouched(true);
                    }}
                    placeholder="고객에게 보낼 글"
                    className="w-full resize-none rounded-lg border-[1.5px] border-[#c7d7ea] bg-white px-3 py-2.5 text-fluid-sm leading-relaxed text-slate-900 focus:border-[#058cf9] focus:outline-none"
                  />
                  {prevDraft ? (
                    <details className="rounded-lg border border-dashed border-slate-200 bg-white px-3 py-1.5 text-fluid-xs text-slate-700">
                      <summary className="cursor-pointer font-semibold text-slate-500">고치기 전 초안 보기</summary>
                      <p className="mt-1.5 whitespace-pre-wrap leading-relaxed text-slate-600">{prevDraft}</p>
                    </details>
                  ) : null}
                  {(pending?.forms ?? []).map((f) => (
                    <p key={f.name} className="rounded-lg bg-[#e3f1ff] px-3 py-1.5 text-fluid-xs text-slate-900">
                      <span className="font-bold text-slate-900">이어서 보낼 서식 「{f.name}」</span>
                    </p>
                  ))}
                  {lastIsCustomer ? (
                    <form
                      className="flex items-center gap-1.5"
                      autoComplete="off"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void revise();
                      }}
                    >
                      <label htmlFor="aibot-room-revise" className="shrink-0 text-fluid-xs font-bold text-slate-700">
                        이렇게 고쳐
                      </label>
                      <input
                        id="aibot-room-revise"
                        value={reviseText}
                        disabled={revising || busy}
                        onChange={(e) => setReviseText(e.target.value)}
                        placeholder={ctx.canEdit ? '예: 더 짧게 · 금액 빼 · 끝에 「앞으로도」를 붙이면 규칙으로 남아요' : '예: 더 짧게 · 금액 빼고 날짜만 물어봐'}
                        className="h-8 min-w-0 flex-1 rounded-lg border-[1.5px] border-[#c7d7ea] bg-white px-2.5 text-fluid-sm text-slate-900 placeholder:text-slate-400 focus:border-[#058cf9] focus:outline-none"
                      />
                      <button type="submit" disabled={revising || busy || !reviseText.trim()} className="inline-flex h-8 shrink-0 items-center rounded-lg border-[1.5px] border-slate-900 bg-white px-3 text-fluid-xs font-bold text-slate-900 hover:bg-[#e3f1ff] disabled:opacity-50">
                        {revising ? '고치는 중…' : '고쳐 쓰기'}
                      </button>
                      {ctx.canEdit && lastRevise ? (
                        <button type="button" disabled={teachBusy || revising} onClick={() => void openTeach(lastRevise)} className="inline-flex h-8 shrink-0 items-center rounded-lg border-[1.5px] border-slate-900 bg-slate-900 px-3 text-fluid-xs font-bold text-white hover:bg-[#0c2a6b] disabled:opacity-50" title="방금 지시를 봇 규칙으로 남겨요 — 다음 초안부터 적용">
                          {teachBusy ? '정리 중…' : '앞으로도 이렇게'}
                        </button>
                      ) : null}
                    </form>
                  ) : null}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {order ? (
                      <Button variant="primary" disabled={busy} onClick={() => setOrderFor(order)}>
                        발주서 확인하고 보내기
                      </Button>
                    ) : null}
                    <Button size={order ? 'sm' : 'md'} variant={order ? 'secondary' : 'primary'} disabled={busy || (!text.trim() && !(pending?.forms ?? []).length)} onClick={() => void send()}>
                      {order ? '발주서 없이 글만 보내기' : '보내기'}
                    </Button>
                    {hasExt && room.channel === 'soomgo' ? (
                      <>
                        <button type="button" className={HEAD_BTN} disabled={busy} onClick={() => setPhraseOpen(true)}>
                          내 문구
                        </button>
                        <button type="button" className={HEAD_BTN} disabled={busy} onClick={() => photoRef.current?.click()}>
                          사진
                        </button>
                        <input ref={photoRef} type="file" accept="image/*" multiple hidden onChange={(e) => void onPhotos(e.target.files)} />
                      </>
                    ) : null}
                    <span className="flex-1" />
                    {lastIsCustomer ? (
                      <button type="button" disabled={busy || redrafting} title="방금 가르친 것·바꾼 규칙으로 초안을 새로 써요. 고객에게는 나가지 않아요." onClick={() => void redraft()} className="h-8 rounded-lg px-2 text-fluid-xs font-semibold text-slate-600 underline underline-offset-[3px] hover:text-slate-900 disabled:opacity-50">
                        {redrafting ? '다시 쓰는 중…' : pending ? '초안 다시 쓰기' : '초안 쓰기'}
                      </button>
                    ) : null}
                    {pending ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void run(async (t) => {
                            await decideAiBotDraft(t, pending.id, 'dismiss');
                            setText('');
                          }, '초안을 버렸어요.')
                        }
                        className="h-7 rounded-[7px] border-[1.5px] border-[#b93a06] bg-white px-2.5 text-fluid-xs font-bold text-[#a53305] hover:bg-[#ffe9dd] disabled:opacity-50"
                      >
                        버리기
                      </button>
                    ) : null}
                  </div>
                </div>
                {teach ? (
                  <section aria-label="앞으로도 이렇게" className="flex flex-col gap-2 rounded-xl border-[1.5px] border-slate-900 bg-[#e3f1ff] p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-fluid-sm font-bold text-slate-900">앞으로도 이렇게 — 봇 규칙으로 남기기</span>
                      <span className="flex-1" />
                      {otherBrandIds.length ? (
                        <label className="inline-flex items-center gap-1.5 text-fluid-xs font-semibold text-slate-900">
                          <input
                            type="checkbox"
                            className="size-3.5"
                            checked={teachAll}
                            onChange={(e) => {
                              setTeachAll(e.target.checked);
                              try {
                                localStorage.setItem('cb_aibot_teach_all', e.target.checked ? '1' : '0');
                              } catch {
                                /* 못 남겨도 그대로 */
                              }
                            }}
                          />
                          모든 브랜드에
                        </label>
                      ) : null}
                    </div>
                    {teach.reply ? <p className="text-fluid-xs leading-relaxed text-slate-600">{teach.reply}</p> : null}
                    {teach.changes.length ? (
                      <div className="flex flex-col gap-1.5">
                        {teach.changes.map((c, i) => (
                          <label key={i} className="flex items-start gap-2 rounded-lg border-[1.5px] border-[#c7d7ea] bg-white px-2.5 py-2 text-fluid-xs leading-relaxed text-slate-900">
                            <input type="checkbox" className="mt-0.5 size-3.5" checked={teach.on[i]} onChange={(e) => setTeach((p) => (p ? { ...p, on: p.on.map((v, j) => (j === i ? e.target.checked : v)) } : p))} />
                            <span>{describeAiChatbotChange(c, ctx.brand)}</span>
                          </label>
                        ))}
                      </div>
                    ) : null}
                    <div className="flex flex-wrap items-center gap-1.5">
                      {teach.changes.length ? (
                        <button type="button" disabled={teachBusy || !teach.on.some(Boolean)} onClick={() => void applyTeach()} className="inline-flex h-8 items-center rounded-lg border-[1.5px] border-slate-900 bg-[#058cf9] px-3 text-fluid-xs font-bold text-white hover:bg-[#0580e3] disabled:opacity-50">
                          {teachBusy ? '저장 중…' : '적용하고 다시 쓰기'}
                        </button>
                      ) : null}
                      <button type="button" disabled={teachBusy} onClick={() => setTeach(null)} className={HEAD_BTN}>
                        안 남기기
                      </button>
                      <span className="flex-1" />
                      <span className="text-fluid-2xs text-slate-500">가르친 것 목록에 「{room.customerLabel} 방에서」로 남아요</span>
                    </div>
                  </section>
                ) : null}
              </div>
            ) : null}
          </div>

          <aside aria-label="상담 요약" className="flex min-w-0 flex-[2] flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-fluid-sm font-bold text-slate-900">{room.channel === 'miso' ? '고객 주문 정보' : '고객 요청서'}</h3>
                {canEdit && hasExt && room.channel !== 'miso' ? (
                  <button type="button" className={HEAD_BTN} disabled={reqBusy} onClick={() => void loadRequest()}>
                    {reqBusy ? '읽는 중…' : room.requestInfo ? '다시 읽기' : '숨고에서 읽기'}
                  </button>
                ) : null}
              </div>
              {room.requestInfo ? (
                <p className="max-h-64 overflow-y-auto whitespace-pre-wrap break-words rounded-lg bg-[#f3f8fd] px-3 py-2 text-fluid-xs leading-relaxed text-slate-900">{room.requestInfo}</p>
              ) : (
                <p className="text-fluid-xs leading-relaxed text-slate-500">{room.channel === 'miso' ? '아직 읽어 온 주문 정보가 없어요. 미소 방을 읽을 때 평수·서비스·주소를 자동으로 가져와요.' : '아직 읽어 온 요청서가 없어요. 새 고객 말이 올 때 한 번 자동으로 읽고, 위 버튼으로 지금 불러올 수도 있어요.'}</p>
              )}
            </div>
            {canEdit && ((hasExt && room.channel === 'soomgo') || (room.channel === 'miso' && isMisoWebExtensionReady())) ? (
              <AiBotRoomQuote
                channelLabel={room.channel === 'miso' ? '미소' : '숨고'}
                brandId={room.operatingCompanyId}
                customerLabel={room.customerLabel}
                requestInfo={room.requestInfo}
                meta={room.meta}
                facts={room.quoteFacts ?? null}
                busy={busy}
                onSend={(steps, done, label) => (room.channel === 'miso' ? sendMisoSteps(steps, done, 'quote', label) : sendSteps(steps, done, 'quote', label))}
              />
            ) : null}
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
            <RoomEventLog chatId={room.chatId} channel={room.channel} />
            <div className="flex flex-col gap-1.5">
              <h3 className="text-fluid-sm font-bold text-slate-900">답이 없을 때</h3>
              <p className="text-fluid-xs leading-relaxed text-slate-600">
                1시간마다 한 번 여쭙고(지금까지 {room.nudges}번), 3시간 동안 답이 없으면 끝내요. 「생각해 볼게요」라고 하시면 「일단 채팅을 종료해도 될까요?」라고 여쭙고 답하신 대로 해요.
              </p>
            </div>
          </aside>
        </div>
      )}
      {schedOpen && room ? (
        <Modal
          narrow
          title="숨고 일정 등록"
          onClose={() => setSchedOpen(false)}
          footer={
            <>
              <Button disabled={busy} onClick={() => setSchedOpen(false)}>
                닫기
              </Button>
              <Button variant="primary" disabled={busy || !schedDate || !schedTime} onClick={() => void registerSchedule()}>
                {busy ? '등록하는 중…' : '일정 등록'}
              </Button>
            </>
          }
        >
          <div className="flex flex-col gap-4 py-1">
            <p className="text-fluid-xs leading-relaxed text-slate-600">{room.customerLabel} 님과 정한 서비스 시작 날짜와 시간을 넣어 주세요. 숨고에 등록해 두면 시작 시간에 고용이 자동 확정되고, 고객에게도 일정이 보여요.</p>
            <div className="grid grid-cols-[88px_minmax(0,1fr)] items-center gap-x-4 gap-y-3">
              <label htmlFor="aibot-sched-date" className="text-fluid-xs text-slate-500">
                시작 날짜
              </label>
              <input id="aibot-sched-date" type="date" value={schedDate} min={new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10)} onChange={(e) => setSchedDate(e.target.value)} className="h-10 w-full max-w-[220px] rounded-lg bg-field px-3 text-fluid-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-300" />
              <label htmlFor="aibot-sched-time" className="text-fluid-xs text-slate-500">
                시작 시간
              </label>
              <input id="aibot-sched-time" type="time" value={schedTime} onChange={(e) => setSchedTime(e.target.value)} className="h-10 w-full max-w-[220px] rounded-lg bg-field px-3 text-fluid-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-300" />
            </div>
          </div>
        </Modal>
      ) : null}
      {phraseOpen && room ? (
        <PhraseModal
          customerName={room.customerLabel}
          busy={busy}
          onClose={() => setPhraseOpen(false)}
          onFill={(t) => {
            setText(t);
            setTouched(true);
            setPhraseOpen(false);
          }}
          onSend={async (steps, label) => {
            setPhraseOpen(false);
            await sendSteps(steps, `「${label}」을(를) 보냈어요.`, 'phrase', `내 문구 「${label}」`);
          }}
        />
      ) : null}
      {orderFor ? (
        <OrderModal
          draft={orderFor}
          brandId={room?.operatingCompanyId ?? ctx.brandId}
          onClose={() => setOrderFor(null)}
          onIssued={async () => {
            const d = orderFor;
            setOrderFor(null);
            await run(async (t) => {
              await decideAiBotDraft(t, d.id, 'send', text.trim() || undefined);
              await hideAfterReply(t);
            }, '발주서를 보냈고, 답도 보내기로 했어요.');
          }}
        />
      ) : null}
    </Modal>
  );
}

function hm(ms: number): string {
  return ms ? new Date(ms).toLocaleTimeString('ko-KR', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hour12: false }) : '—';
}
/** 수집 상태 — 새 말을 제대로 읽어 오고 있는지 한 줄로 보여 준다 */
function HealthBar({ health, onBackToList }: { health: AiBotHealth; onBackToList: () => void }) {
  const ok = health.state === 'ok' && health.stale === 0;
  const tone = ok ? 'bg-emerald-50 text-emerald-900 ring-emerald-200' : health.state === 'ok' ? 'bg-amber-50 text-amber-900 ring-amber-300' : 'bg-rose-50 text-rose-900 ring-rose-300';
  const head =
    health.state === 'closed'
      ? '숨고 창이 닫혀 있어요 — 다시 여는 중이에요'
      : health.state === 'login'
        ? '숨고에 로그인되어 있지 않아 읽지 못하고 있어요'
        : health.state === 'brand'
          ? '숨고 창이 다른 브랜드 계정이라 읽지 못하고 있어요'
          : health.state === 'room'
            ? `숨고 창이 채팅방 안에 있어 다른 방의 새 말을 못 보고 있어요${health.blindMin ? ` (${health.blindMin}분째)` : ''}`
            : health.stale > 0
              ? `관제와 다른 방 ${health.stale}개 — 다시 읽어 맞추는 중이에요`
              : '수집 정상';
  return (
    <div role="status" className={`flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl px-3 py-2 text-fluid-xs ring-1 ring-inset ${tone}`}>
      <span className="font-bold">{head}</span>
      <span className="tabular-nums">
        {health.livePending < 0 ? '실시간 신호 없음(확장 프로그램 새 버전이 필요해요)' : `숨고가 실시간으로 알려 준 고객 말 ${health.liveCustomer}건 · 읽기를 기다리는 방 ${health.livePending}개`} · 마지막 점검 {hm(health.at)} · 진행 중인 방 {health.active}개 가운데 최근 20분 안에 다시 확인한 방 {health.fresh}개 · 새 말 읽음 {health.collected}번 · 다시 확인 {health.verified + health.healed}번 · 마지막으로 올린 때 {hm(health.lastSyncAt)}
      </span>
      {health.state === 'room' ? (
        <Button size="sm" onClick={onBackToList}>
          목록으로 돌리기
        </Button>
      ) : null}
    </div>
  );
}

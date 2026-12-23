import { SegmentedControl } from '../../../components/ui/SegmentedControl';
import { AI_CHATBOT_WORK_STAGE_SHORT, aiChatbotPlanForDate, type AiChatbotStage } from '@shared/aiChatbot';
import { useEffect, useState, type ReactNode } from 'react';
import { fetchAiBotRooms, fetchAiBotUsage, type AiBotRoomCard, type AiBotUsageRow, type AiChatbotDocSummary } from '../../../api/aiChatbot';
import { getToken } from '../../../stores/auth';
import { fmtChars } from './AiChatbotKnowledge';
import { CARD, DOW, MonthGrid, StageLegend, todayYmdKst, type AiBotCtx } from './aiBotShared';

const STAGE_TITLE: Record<AiChatbotStage, string> = {
  off: '꺼짐 — 봇이 아무것도 하지 않아요',
  draft: '초안만 쓰기 — 사람이 보고 보냅니다',
  partial: '쉬운 질문만 자동 — 나머지는 초안으로',
  full: '24시간 자동 — 텔레그램에는 알림만',
};

/** 대시보드 — 지금 상태·단계·학습 자료·이번 달 근무를 한 화면에 */
export function AiBotDashboard({
  ctx,
  docs,
  totalChars,
  onGo,
}: {
  ctx: AiBotCtx;
  docs: AiChatbotDocSummary[];
  totalChars: number;
  onGo: (v: 'schedule' | 'knowledge' | 'rules' | 'control') => void;
}) {
  const { brand, brandName, canEdit, saveBrand } = ctx;
  const today = todayYmdKst();
  const [y, m] = today.split('-').map(Number);
  const todayPlan = aiChatbotPlanForDate(brand, today).plan;
  const dow = new Date(`${today}T00:00:00Z`).getUTCDay();
  const count = (kind: string) => docs.filter((d) => d.kind === kind).length;
  const rulesOn = brand.rules.filter((r) => r.on).length;
  const stats: { label: string; value: string; sub: string; go: 'knowledge' | 'rules'; icon: ReactNode }[] = [
    { label: '학습 자료', value: `${docs.length}`, sub: `쓰는 자료 ${fmtChars(totalChars)}`, go: 'knowledge', icon: <BookIcon className="size-5" /> },
    { label: '숨고 채팅 기록', value: `${count('CHAT_LOG')}`, sub: '실제 고객 대화', go: 'knowledge', icon: <ChatIcon className="size-5" /> },
    { label: '통화 기록', value: `${count('CALL_LOG')}`, sub: `교본 ${count('MANUAL')} · 견적 기준 ${count('PRICE')}`, go: 'knowledge', icon: <PhoneIcon className="size-5" /> },
    { label: '켜진 규칙', value: `${rulesOn}`, sub: `전체 ${brand.rules.length}개`, go: 'rules', icon: <RuleIcon className="size-5" /> },
  ];

  const [rooms, setRooms] = useState<AiBotRoomCard[] | null>(null);
  useEffect(() => {
    const t = getToken();
    if (!t) return;
    let alive = true;
    const load = () => fetchAiBotRooms(t).then((r) => alive && setRooms(r.items)).catch(() => alive && setRooms([]));
    void load();
    const id = window.setInterval(load, 60_000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, []);
  const mine = (rooms ?? []).filter((r) => !r.operatingCompanyId || r.operatingCompanyId === ctx.brandId);
  const nState = (st: AiBotRoomCard['state']) => mine.filter((r) => r.state === st).length;
  const nowMin = (() => {
    const d = new Date(Date.now() + 9 * 3600_000);
    return d.getUTCHours() * 60 + d.getUTCMinutes();
  })();
  const toMin = (hm: string) => {
    const [h, mm] = hm.split(':').map(Number);
    return (h || 0) * 60 + (mm || 0);
  };
  const dayPct = todayPlan.on ? Math.max(0, Math.min(100, ((nowMin - toMin(todayPlan.from)) / Math.max(1, toMin(todayPlan.to) - toMin(todayPlan.from))) * 100)) : 0;
  const working = todayPlan.on && nowMin >= toMin(todayPlan.from) && nowMin < toMin(todayPlan.to);
  const tone = STAGE_TONE[brand.stage];

  return (
    <div className="flex flex-col gap-3">
      {/* 1. 지금 상태 — 단계 · 오늘 근무 · 채널 */}
      <section aria-label="응대 단계" className={`${CARD} flex flex-col gap-3 px-4 py-3`}>
        <div className="flex flex-wrap items-center gap-3">
          <span className={`flex size-11 shrink-0 items-center justify-center rounded-2xl ${tone.bg}`}>
            <BotIcon className={`size-6 ${tone.fg}`} />
          </span>
          <div className="flex min-w-[200px] flex-1 flex-col">
            <span className="text-fluid-2xs text-slate-500">지금 응대 단계 · {brandName}</span>
            <span className="text-fluid-base font-bold text-slate-900">{STAGE_TITLE[brand.stage]}</span>
          </div>
          <SegmentedControl<AiChatbotStage>
            ariaLabel="응대 단계"
            value={brand.stage}
            onChange={(stage) => {
              if (canEdit) void saveBrand({ ...brand, stage }, '응대 단계를 바꿨어요.');
            }}
            options={[
              { value: 'off', label: '끄기', disabled: !canEdit },
              { value: 'draft', label: '초안만', disabled: !canEdit },
              { value: 'partial', label: '쉬운 질문만 자동', disabled: !canEdit },
              { value: 'full', label: '24시간 자동', disabled: !canEdit },
            ]}
          />
        </div>
        <div className="grid gap-2 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <div className="flex items-center gap-2.5 rounded-xl bg-slate-50 px-3 py-2">
            <ClockIcon className="size-4 shrink-0 text-slate-500" />
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <div className="flex items-baseline justify-between gap-2 text-fluid-xs">
                <span className="font-semibold text-slate-800">
                  오늘 {m}/{Number(today.slice(8))}({DOW[dow]}) {todayPlan.on ? `${todayPlan.from}–${todayPlan.to}` : '쉬는 날'}
                </span>
                <span className={`shrink-0 rounded-full px-2 text-fluid-2xs font-semibold leading-5 ${working ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'}`}>
                  {working ? `근무 중 · ${AI_CHATBOT_WORK_STAGE_SHORT[todayPlan.stage]}` : todayPlan.on ? '근무 시간 밖' : '쉬는 날'}
                </span>
              </div>
              {todayPlan.on ? (
                <div className="h-1.5 overflow-hidden rounded-full bg-slate-200" role="img" aria-label={`오늘 근무 ${Math.round(dayPct)}% 지남`}>
                  <div className="h-full rounded-full bg-emerald-500" style={{ width: `${dayPct}%` }} />
                </div>
              ) : null}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 rounded-xl bg-slate-50 px-3 py-2 text-fluid-2xs">
            <ChannelChip on={brand.channels.soomgo} label="숨고" />
            <ChannelChip on={brand.channels.miso} label="미소" />
            <span className="inline-flex min-w-0 items-center gap-1 text-slate-600" title={brand.regions.allow.join('·')}>
              <PinIcon className="size-3.5 shrink-0 text-slate-500" />
              <span className="truncate">{brand.regions.allow.join('·') || '지역 없음'}</span>
            </span>
          </div>
        </div>
      </section>

      {/* 2. 지금 관제 — 손이 필요한 방부터 */}
      <section aria-label="지금 관제" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiTile icon={<InboxIcon className="size-5" />} tone="amber" label="확인 기다림" value={rooms ? nState('wait') : null} sub="봇 초안을 보고 보내기" onClick={() => onGo('control')} />
        <KpiTile icon={<ChatIcon className="size-5" />} tone="rose" label="답할 차례" value={rooms ? nState('turn') : null} sub="고객이 기다리는 방" onClick={() => onGo('control')} />
        <KpiTile icon={<PersonIcon className="size-5" />} tone="violet" label="사람이 응대" value={rooms ? nState('human') + nState('marketer') : null} sub="맡았거나 직접 답한 방" onClick={() => onGo('control')} />
        <KpiTile icon={<SparkIcon className="size-5" />} tone="blue" label="관제의 방" value={rooms ? mine.length : null} sub={rooms ? `고객 답 기다림 ${nState('idle')} · 봇 ${nState('bot')}` : ''} onClick={() => onGo('control')} />
      </section>
      {rooms && mine.length ? <RoomStateBar rooms={mine} /> : null}

      {/* 3. AI 사용량 — 오늘 돈 · 기억 비율 · 7일 그래프 */}
      <AiBotUsageCard />

      {/* 4. 준비된 것 */}
      <section aria-label="준비된 것" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((s) => (
          <button
            key={s.label}
            type="button"
            onClick={() => onGo(s.go)}
            className={`${CARD} flex items-center gap-3 px-4 py-3 text-left hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300`}
          >
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600">{s.icon}</span>
            <span className="flex min-w-0 flex-col">
              <span className="text-fluid-2xs text-slate-500">{s.label}</span>
              <span className="text-fluid-lg font-bold leading-tight tabular-nums text-slate-900">{s.value}</span>
              <span className="truncate text-fluid-2xs text-slate-500">{s.sub}</span>
            </span>
          </button>
        ))}
      </section>

      {/* 5. 이번 달 근무 */}
      <section aria-label="이번 달 근무" className={`${CARD} flex min-w-0 flex-col gap-3 px-4 py-3`}>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <CalendarIcon className="size-4 text-slate-500" />
          <h2 className="text-fluid-sm font-bold text-slate-900">
            {y}년 {m}월 근무
          </h2>
          <StageLegend />
          <span className="flex-1" />
          <button type="button" onClick={() => onGo('schedule')} className="text-fluid-xs text-blue-700 hover:underline">
            일정 고치기 ›
          </button>
        </div>
        <MonthGrid year={y} month={m} brand={brand} onPick={() => onGo('schedule')} />
        <p className="flex items-center gap-1.5 text-fluid-2xs text-slate-500">
          <MoonIcon className="size-3.5 shrink-0" />
          근무 시간 밖: {brand.afterHours.on ? `「${brand.afterHours.text}」로 답해요` : '답하지 않고 초안만 써 둬요'}
        </p>
      </section>
    </div>
  );
}

const STAGE_TONE: Record<AiChatbotStage, { bg: string; fg: string }> = {
  off: { bg: 'bg-slate-100', fg: 'text-slate-500' },
  draft: { bg: 'bg-blue-50', fg: 'text-blue-700' },
  partial: { bg: 'bg-violet-50', fg: 'text-violet-700' },
  full: { bg: 'bg-emerald-50', fg: 'text-emerald-700' },
};
const KPI_TONE = {
  amber: 'bg-amber-50 text-amber-700',
  rose: 'bg-rose-50 text-rose-700',
  violet: 'bg-violet-50 text-violet-700',
  blue: 'bg-blue-50 text-blue-700',
} as const;

function KpiTile({ icon, tone, label, value, sub, onClick }: { icon: ReactNode; tone: keyof typeof KPI_TONE; label: string; value: number | null; sub: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={`${CARD} flex items-center gap-3 px-4 py-3 text-left hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300`}>
      <span className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${KPI_TONE[tone]}`}>{icon}</span>
      <span className="flex min-w-0 flex-col">
        <span className="text-fluid-2xs text-slate-500">{label}</span>
        <span className="text-fluid-2xl font-bold leading-none tabular-nums text-slate-900">{value ?? '–'}</span>
        <span className="mt-0.5 truncate text-fluid-2xs text-slate-500">{sub}</span>
      </span>
    </button>
  );
}

const ROOM_BAR: { st: AiBotRoomCard['state']; label: string; cls: string }[] = [
  { st: 'turn', label: '답할 차례', cls: 'bg-rose-500' },
  { st: 'wait', label: '확인 기다림', cls: 'bg-amber-500' },
  { st: 'human', label: '마케터가 맡음', cls: 'bg-violet-700' },
  { st: 'marketer', label: '마케터 응대 중', cls: 'bg-violet-400' },
  { st: 'bot', label: '봇 응대 중', cls: 'bg-blue-500' },
  { st: 'idle', label: '고객 답 기다림', cls: 'bg-slate-300' },
];

/** 관제 방들을 상태별로 한 줄 막대에 — 손이 필요한 것(빨강·노랑)이 얼마나 되는지 한눈에 */
function RoomStateBar({ rooms }: { rooms: AiBotRoomCard[] }) {
  const parts = ROOM_BAR.map((p) => ({ ...p, n: rooms.filter((r) => r.state === p.st).length })).filter((p) => p.n > 0);
  return (
    <section aria-label="관제 방 상태" className={`${CARD} flex flex-col gap-2 px-4 py-3`}>
      <div className="flex h-3 gap-0.5 overflow-hidden rounded-full" role="img" aria-label={parts.map((p) => `${p.label} ${p.n}`).join(', ')}>
        {parts.map((p) => (
          <div key={p.st} className={`${p.cls} first:rounded-l-full last:rounded-r-full`} style={{ flexGrow: p.n }} title={`${p.label} ${p.n}개`} />
        ))}
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-1 text-fluid-2xs text-slate-600">
        {parts.map((p) => (
          <span key={p.st} className="inline-flex items-center gap-1">
            <span aria-hidden className={`size-2 rounded-full ${p.cls}`} />
            {p.label} <b className="tabular-nums text-slate-900">{p.n}</b>
          </span>
        ))}
      </div>
    </section>
  );
}

function ChannelChip({ on, label }: { on: boolean; label: string }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 font-semibold leading-5 ${on ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-500 line-through'}`}>
      <span aria-hidden className={`size-1.5 rounded-full ${on ? 'bg-emerald-600' : 'bg-slate-400'}`} />
      {label}
    </span>
  );
}

const USAGE_KIND: Record<string, string> = { draft: '초안', practice: '연습', compare: '비교', teach: '가르치기', rules: '규칙 후보', quote: 'CRM AI 견적', 'quote-rules': 'AI 견적 가르치기' };
const tok = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1000 ? `${Math.round(n / 1000)}k` : `${n}`);
/** 모델별 표 가격(100만 토큰당 달러) — 대략 값. 새로 읽음 · 1시간 기억에 넣기 · 기억에서 꺼냄 · 답 */
type Price = { input: number; write: number; read: number; out: number };
const PRICE_SONNET: Price = { input: 2, write: 4, read: 0.1, out: 10 };
const PRICE_HAIKU: Price = { input: 0.1, write: 0.2, read: 0.01, out: 0.5 };
const PRICE_OPUS: Price = { input: 5, write: 10, read: 0.5, out: 25 };
const priceOf = (model: string): Price => (/haiku/i.test(model) ? PRICE_HAIKU : /opus/i.test(model) ? PRICE_OPUS : PRICE_SONNET);
const usd = (n: number) => (n >= 10 ? `$${n.toFixed(1)}` : n >= 0.1 ? `$${n.toFixed(2)}` : `$${n.toFixed(3)}`);
/** 토큰 수와, 줄마다 그 모델 가격으로 셈한 돈(달러)을 함께 더한다 */
type Sum = { calls: number; input: number; write: number; read: number; out: number; fresh$: number; read$: number; out$: number; saved$: number };
const costOf = (x: Sum) => ({ fresh: x.fresh$, read: x.read$, out: x.out$ });
// 그래프 색 — 검증한 기본 범주색 1~3번(파랑·청록·주황). 값은 글자로도 함께 보여 준다
const SERIES = [
  { key: 'fresh', label: '새로 읽음', color: '#257de0' },
  { key: 'read', label: '기억에서 꺼냄', color: '#00b894' },
  { key: 'out', label: '답 쓰기', color: '#f47230' },
] as const;

/** AI 에 쓴 양 — 오늘 쓴 돈(대략)·기억 비율·최근 7일 그래프 */
function AiBotUsageCard() {
  const [rows, setRows] = useState<AiBotUsageRow[] | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  useEffect(() => {
    const t = getToken();
    if (!t) return;
    fetchAiBotUsage(t, 7).then(setRows).catch(() => setRows([]));
  }, []);
  if (!rows) return null;
  const today = todayYmdKst();
  const sum = (xs: AiBotUsageRow[]): Sum =>
    xs.reduce((a, r) => {
      const p = priceOf(r.model);
      return {
        calls: a.calls + r.calls,
        input: a.input + r.inputTokens,
        write: a.write + r.cacheWrite,
        read: a.read + r.cacheRead,
        out: a.out + r.outputTokens,
        fresh$: a.fresh$ + (r.inputTokens * p.input + r.cacheWrite * p.write) / 1e6,
        read$: a.read$ + (r.cacheRead * p.read) / 1e6,
        out$: a.out$ + (r.outputTokens * p.out) / 1e6,
        saved$: a.saved$ + (r.cacheRead * (p.input - p.read)) / 1e6,
      };
    }, { calls: 0, input: 0, write: 0, read: 0, out: 0, fresh$: 0, read$: 0, out$: 0, saved$: 0 });
  const t = sum(rows.filter((r) => r.day === today));
  const c = costOf(t);
  const total = c.fresh + c.read + c.out;
  // 기억이 없었다면 — 꺼낸 몫을 제값(2)으로 읽었을 때와의 차이
  const saved = t.saved$;
  const allIn = t.input + t.write + t.read;
  const hit = allIn ? Math.round((t.read / allIn) * 100) : 0;
  const kinds = [...new Set(rows.filter((r) => r.day === today).map((r) => r.kind))];
  // 최근 7일(빈 날 포함)
  const days = Array.from({ length: 7 }, (_, k) => new Date(Date.now() + 9 * 3600_000 - (6 - k) * 86400_000).toISOString().slice(0, 10));
  const daily = days.map((d) => {
    const x = sum(rows.filter((r) => r.day === d));
    const cc = costOf(x);
    return { d, x, cc, total: cc.fresh + cc.read + cc.out };
  });
  const max = Math.max(0.01, ...daily.map((v) => v.total));
  const H = 96;
  const hv = daily.find((v) => v.d === hover) ?? null;

  return (
    <section aria-label="AI 사용량" className={`${CARD} grid gap-4 px-4 py-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]`}>
      <div className="flex flex-col gap-2.5">
        <div className="flex items-center gap-2">
          <CoinIcon className="size-4 text-slate-500" />
          <h2 className="text-fluid-sm font-bold text-slate-900">오늘 AI 사용량</h2>
          <span className="text-fluid-2xs text-slate-500">모델별 표 가격 기준 대략</span>
        </div>
        <div className="flex flex-wrap items-end gap-x-4 gap-y-1">
          <span className="text-fluid-3xl font-bold leading-none tabular-nums text-slate-900">{usd(total)}</span>
          <span className="pb-0.5 text-fluid-xs text-slate-600">
            {t.calls}번 부름{saved > 0.001 ? <> · <b className="text-emerald-700">{usd(saved)} 아낌</b></> : null}
          </span>
        </div>
        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between text-fluid-2xs text-slate-600">
            <span>기억에서 꺼낸 비율</span>
            <span className="font-bold tabular-nums text-slate-900">{hit}%</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-slate-200" role="img" aria-label={`기억에서 꺼낸 비율 ${hit}%`}>
            <div className="h-full rounded-full" style={{ width: `${hit}%`, background: '#00b894' }} />
          </div>
          <span className="text-fluid-2xs text-slate-500">높을수록 싸요 — 가격·규칙·자료를 다시 읽는 값이 1/20이에요. 80% 넘으면 잘 되는 거예요.</span>
        </div>
        <dl className="grid grid-cols-3 gap-1.5 text-center">
          {SERIES.map((sr) => (
            <div key={sr.key} className="rounded-lg bg-slate-50 px-1.5 py-1.5">
              <dt className="flex items-center justify-center gap-1 text-fluid-2xs text-slate-500">
                <span aria-hidden className="size-2 rounded-sm" style={{ background: sr.color }} />
                {sr.label}
              </dt>
              <dd className="text-fluid-xs font-bold tabular-nums text-slate-900">
                {sr.key === 'fresh' ? tok(t.input + t.write) : sr.key === 'read' ? tok(t.read) : tok(t.out)}
                <span className="ml-1 font-normal text-slate-500">{usd(c[sr.key])}</span>
              </dd>
            </div>
          ))}
        </dl>
        {kinds.length ? (
          <div className="flex flex-wrap gap-1">
            {kinds.map((k) => (
              <span key={k} className="rounded-full bg-slate-100 px-2 text-fluid-2xs leading-5 text-slate-700">
                {USAGE_KIND[k] ?? k} <b className="tabular-nums">{sum(rows.filter((r) => r.day === today && r.kind === k)).calls}</b>번
              </span>
            ))}
          </div>
        ) : null}
      </div>

      <div className="flex min-w-0 flex-col gap-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="text-fluid-xs font-semibold text-slate-800">최근 7일 (하루 쓴 돈)</span>
          <span className="flex-1" />
          {SERIES.map((sr) => (
            <span key={sr.key} className="inline-flex items-center gap-1 text-fluid-2xs text-slate-600">
              <span aria-hidden className="size-2 rounded-sm" style={{ background: sr.color }} />
              {sr.label}
            </span>
          ))}
        </div>
        <div className="relative">
          <div className="flex h-[96px] items-end gap-2 border-b border-slate-200" onMouseLeave={() => setHover(null)}>
            {daily.map((v) => {
              const h = (v.total / max) * H;
              return (
                <button
                  key={v.d}
                  type="button"
                  aria-label={`${v.d.slice(5).replace('-', '/')} ${usd(v.total)}, ${v.x.calls}번`}
                  onMouseEnter={() => setHover(v.d)}
                  onFocus={() => setHover(v.d)}
                  onBlur={() => setHover(null)}
                  className="flex h-full min-w-0 flex-1 flex-col-reverse items-stretch justify-start focus-visible:outline-none"
                >
                  <span className="flex flex-col-reverse gap-[2px] overflow-hidden rounded-t" style={{ height: `${Math.max(v.total > 0 ? 2 : 0, h)}px` }}>
                    {SERIES.map((sr) =>
                      v.cc[sr.key] > 0 ? <span key={sr.key} style={{ flexGrow: v.cc[sr.key], background: sr.color, opacity: hover && hover !== v.d ? 0.45 : 1 }} /> : null,
                    )}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="mt-1 flex gap-2 text-center text-fluid-2xs tabular-nums text-slate-500">
            {daily.map((v) => (
              <span key={v.d} className={`min-w-0 flex-1 truncate ${v.d === today ? 'font-bold text-slate-900' : ''}`}>
                {v.d === today ? '오늘' : `${Number(v.d.slice(5, 7))}/${Number(v.d.slice(8))}`}
              </span>
            ))}
          </div>
          {hv ? (
            <div className="pointer-events-none absolute right-0 top-0 rounded-lg bg-slate-900/90 px-2.5 py-1.5 text-fluid-2xs leading-relaxed text-white shadow-lg">
              <b>{hv.d.slice(5).replace('-', '/')}</b> · {usd(hv.total)} · {hv.x.calls}번
              <br />새로 {tok(hv.x.input + hv.x.write)} · 기억 {tok(hv.x.read)} · 답 {tok(hv.x.out)}
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}

/* ───── 작은 아이콘(선 아이콘, 글자색을 따름) ───── */
type IconP = { className?: string };
const sv = (className: string | undefined, d: ReactNode) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
    {d}
  </svg>
);
function BotIcon({ className }: IconP) {
  return sv(className, <><rect x="4" y="8" width="16" height="11" rx="3" /><path d="M12 4v4M9 13h.01M15 13h.01M9.5 16.5h5" /></>);
}
function ClockIcon({ className }: IconP) {
  return sv(className, <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>);
}
function PinIcon({ className }: IconP) {
  return sv(className, <><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11Z" /><circle cx="12" cy="10" r="2.3" /></>);
}
function InboxIcon({ className }: IconP) {
  return sv(className, <><path d="M4 13.5 6.5 5h11l2.5 8.5V19H4v-5.5Z" /><path d="M4 13.5h4.5l1.5 2h4l1.5-2H20" /></>);
}
function ChatIcon({ className }: IconP) {
  return sv(className, <path d="M5 5h14v10H10l-4 3.5V15H5V5Z" />);
}
function PersonIcon({ className }: IconP) {
  return sv(className, <><circle cx="12" cy="8.5" r="3.5" /><path d="M5 19.5c1.2-3.3 3.9-5 7-5s5.8 1.7 7 5" /></>);
}
function SparkIcon({ className }: IconP) {
  return sv(className, <path d="M12 3.5 13.8 9l5.7 1.8-5.7 1.8L12 18.5l-1.8-5.9L4.5 10.8 10.2 9 12 3.5Z" />);
}
function CoinIcon({ className }: IconP) {
  return sv(className, <><ellipse cx="12" cy="7" rx="7" ry="3" /><path d="M5 7v5c0 1.7 3.1 3 7 3s7-1.3 7-3V7M5 12v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5" /></>);
}
function BookIcon({ className }: IconP) {
  return sv(className, <><path d="M5 5.5A2.5 2.5 0 0 1 7.5 3H19v15H7.5A2.5 2.5 0 0 0 5 20.5v-15Z" /><path d="M5 20.5A2.5 2.5 0 0 1 7.5 18H19v3H7.5" /></>);
}
function PhoneIcon({ className }: IconP) {
  return sv(className, <path d="M6.5 4h3l1.5 4-2 1.3a10 10 0 0 0 5.7 5.7l1.3-2 4 1.5v3a2 2 0 0 1-2.2 2A16 16 0 0 1 4.5 6.2 2 2 0 0 1 6.5 4Z" />);
}
function RuleIcon({ className }: IconP) {
  return sv(className, <><path d="M9 6h11M9 12h11M9 18h11" /><path d="m3.5 6 1.2 1.2L7 5M3.5 12l1.2 1.2L7 11M3.5 18l1.2 1.2L7 17" /></>);
}
function CalendarIcon({ className }: IconP) {
  return sv(className, <><rect x="4" y="5.5" width="16" height="14" rx="2.5" /><path d="M8 3.5v4M16 3.5v4M4 10h16" /></>);
}
function MoonIcon({ className }: IconP) {
  return sv(className, <path d="M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5Z" />);
}

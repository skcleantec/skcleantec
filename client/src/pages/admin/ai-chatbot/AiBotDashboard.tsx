import { SegmentedControl } from '../../../components/ui/SegmentedControl';
import { AI_CHATBOT_WORK_STAGE_SHORT, aiChatbotPlanForDate, type AiChatbotStage } from '@shared/aiChatbot';
import { useEffect, useState } from 'react';
import { fetchAiBotUsage, type AiBotUsageRow, type AiChatbotDocSummary } from '../../../api/aiChatbot';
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
  const stats: { label: string; value: string; sub: string; go: 'knowledge' | 'rules' }[] = [
    { label: '학습 자료', value: `${docs.length}`, sub: `쓰는 자료 ${fmtChars(totalChars)}`, go: 'knowledge' },
    { label: '숨고 채팅 기록', value: `${count('CHAT_LOG')}`, sub: '실제 고객 대화', go: 'knowledge' },
    { label: '통화 기록', value: `${count('CALL_LOG')}`, sub: `교본 ${count('MANUAL')} · 견적 기준 ${count('PRICE')}`, go: 'knowledge' },
    { label: '켜진 규칙', value: `${rulesOn}`, sub: `전체 ${brand.rules.length}개`, go: 'rules' },
  ];

  return (
    <div className="flex flex-col gap-4">
      <section aria-label="응대 단계" className={`${CARD} flex flex-wrap items-center gap-x-5 gap-y-3 px-5 py-4`}>
        <div className="flex min-w-[240px] flex-1 flex-col gap-1">
          <span className="text-fluid-xs text-slate-500">지금 응대 단계 · {brandName}</span>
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
        <p className="flex w-full items-center gap-1.5 text-fluid-xs text-amber-800">
          <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-amber-600" />
          지금은 어느 단계를 골라도 봇이 초안만 써요. 고객에게는 사람이 「보내기」를 눌러야 나가요. (자동으로 보내기는 다음 단계에서 붙여요)
        </p>
      </section>

      <AiBotUsageCard />
      <section aria-label="준비된 것" className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {stats.map((s) => (
          <button key={s.label} type="button" onClick={() => onGo(s.go)} className={`${CARD} flex flex-col gap-1 px-5 py-4 text-left hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300`}>
            <span className="text-fluid-xs text-slate-500">{s.label}</span>
            <span className="text-fluid-2xl font-bold tabular-nums text-slate-900">{s.value}</span>
            <span className="text-fluid-2xs text-slate-500">{s.sub}</span>
          </button>
        ))}
      </section>

      <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
        <section aria-label="이번 달 근무" className={`${CARD} flex min-w-0 flex-[3] flex-col gap-3 px-5 py-4`}>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <h2 className="text-fluid-base font-bold text-slate-900">
              {y}년 {m}월 근무
            </h2>
            <StageLegend />
            <span className="flex-1" />
            <button type="button" onClick={() => onGo('schedule')} className="text-fluid-xs text-blue-700 hover:underline">
              일정 고치기 ›
            </button>
          </div>
          <MonthGrid year={y} month={m} brand={brand} onPick={() => onGo('schedule')} />
        </section>

        <div className="flex min-w-0 flex-[2] flex-col gap-4">
          <section aria-label="오늘" className={`${CARD} flex flex-col gap-3 px-5 py-4`}>
            <h2 className="text-fluid-base font-bold text-slate-900">
              오늘 {m}월 {Number(today.slice(8))}일 ({DOW[dow]})
            </h2>
            <dl className="grid grid-cols-[72px_minmax(0,1fr)] gap-x-3 gap-y-2 text-fluid-xs">
              <dt className="text-slate-500">근무 시간</dt>
              <dd className="tabular-nums text-slate-900">{todayPlan.on ? `${todayPlan.from} – ${todayPlan.to}` : '쉬는 날'}</dd>
              <dt className="text-slate-500">단계</dt>
              <dd className="text-slate-900">{todayPlan.on ? AI_CHATBOT_WORK_STAGE_SHORT[todayPlan.stage] : '—'}</dd>
              <dt className="text-slate-500">채널</dt>
              <dd className="text-slate-900">{[brand.channels.soomgo ? '숨고' : '', brand.channels.miso ? '미소' : ''].filter(Boolean).join(' · ') || '없음'}</dd>
              <dt className="text-slate-500">지역</dt>
              <dd className="text-slate-900">
                {brand.regions.allow.join('·') || '없음'}
                {brand.regions.deny.length ? ` · ${brand.regions.deny.slice(0, 3).join('·')}${brand.regions.deny.length > 3 ? ' 등' : ''} 제외` : ''}
              </dd>
              <dt className="text-slate-500">시간 밖</dt>
              <dd className="text-slate-900">{brand.afterHours.on ? `「${brand.afterHours.text}」` : '답하지 않음'}</dd>
            </dl>
          </section>
          <section aria-label="확인 기다리는 초안" className={`${CARD} flex flex-col gap-2 px-5 py-4`}>
            <h2 className="text-fluid-base font-bold text-slate-900">확인 기다리는 초안</h2>
            <p className="text-fluid-xs leading-relaxed text-slate-500">봇이 쓴 답은 관제에 모여요. 「그대로 보내기」·「고쳐서 보내기」로 보내요.</p>
            <button type="button" onClick={() => onGo('control')} className="w-fit text-fluid-xs text-blue-700 hover:underline">
              관제 열기 ›
            </button>
          </section>
        </div>
      </div>
    </div>
  );
}

const USAGE_KIND: Record<string, string> = { draft: '초안', practice: '연습', compare: '비교', teach: '가르치기', rules: '규칙 후보', quote: 'CRM AI 견적', 'quote-rules': 'AI 견적 가르치기' };
const tok = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1000 ? `${Math.round(n / 1000)}k` : `${n}`);

/** AI 에 쓴 양 — 오늘과 최근 7일. 「기억에서 꺼냄」은 값이 1/20 이라 많을수록 싸다 */
function AiBotUsageCard() {
  const [rows, setRows] = useState<AiBotUsageRow[] | null>(null);
  useEffect(() => {
    const t = getToken();
    if (!t) return;
    fetchAiBotUsage(t, 7).then(setRows).catch(() => setRows([]));
  }, []);
  if (!rows) return null;
  const today = todayYmdKst();
  const sum = (xs: AiBotUsageRow[]) =>
    xs.reduce(
      (a, r) => ({ calls: a.calls + r.calls, input: a.input + r.inputTokens, write: a.write + r.cacheWrite, read: a.read + r.cacheRead, out: a.out + r.outputTokens }),
      { calls: 0, input: 0, write: 0, read: 0, out: 0 },
    );
  const t = sum(rows.filter((r) => r.day === today));
  const allIn = t.input + t.write + t.read;
  const hit = allIn ? Math.round((t.read / allIn) * 100) : 0;
  const days = [...new Set(rows.map((r) => r.day))].sort().reverse();
  const kinds = [...new Set(rows.filter((r) => r.day === today).map((r) => r.kind))];
  return (
    <section aria-label="AI 사용량" className={`${CARD} flex flex-col gap-2 px-5 py-3`}>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="text-fluid-sm font-bold text-slate-900">오늘 AI 사용량</span>
        <span className="text-fluid-xs text-slate-600">
          {t.calls}번 · 새로 읽음 {tok(t.input + t.write)} · 기억에서 꺼냄 {tok(t.read)}({hit}%) · 답 {tok(t.out)}
        </span>
        {kinds.length ? (
          <span className="text-fluid-2xs text-slate-500">
            {kinds.map((k) => `${USAGE_KIND[k] ?? k} ${sum(rows.filter((r) => r.day === today && r.kind === k)).calls}번`).join(' · ')}
          </span>
        ) : null}
      </div>
      <p className="text-fluid-2xs leading-snug text-slate-500">
        「기억에서 꺼냄」은 가격·규칙·자료처럼 매번 같은 내용을 다시 읽은 몫이라 값이 1/20이에요. 이 비율이 높을수록 싸게 쓰고 있어요.
      </p>
      {days.length > 1 ? (
        <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-fluid-2xs tabular-nums text-slate-500">
          {days.slice(0, 7).map((d) => {
            const x = sum(rows.filter((r) => r.day === d));
            return (
              <span key={d}>
                {d.slice(5).replace('-', '/')} {x.calls}번 · 새로 {tok(x.input + x.write)}
              </span>
            );
          })}
        </div>
      ) : null}
    </section>
  );
}

import { useState } from 'react';
import { Button } from '../../../components/ui/Button';
import { SegmentedControl } from '../../../components/ui/SegmentedControl';
import { AI_CHATBOT_WORK_STAGE_SHORT, aiChatbotPlanForDate, type AiChatbotDayPlan, type AiChatbotWorkStage } from '@shared/aiChatbot';
import { Modal } from './AiChatbotKnowledge';
import { CARD, DOW, FIELD_INPUT, MonthGrid, StageLegend, planBarClass, todayYmdKst, type AiBotCtx } from './aiBotShared';

type Target = { kind: 'date'; ymd: string } | { kind: 'weekly'; dow: number };

/** 근무 일정 — 매주 기본 근무 + 달력. 요일·날짜를 누르면 팝업에서 고친다 */
export function AiBotSchedule({ ctx }: { ctx: AiBotCtx }) {
  const { brand, canEdit } = ctx;
  const today = todayYmdKst();
  const [ym, setYm] = useState(() => ({ y: Number(today.slice(0, 4)), m: Number(today.slice(5, 7)) }));
  const [target, setTarget] = useState<Target | null>(null);
  const move = (d: number) =>
    setYm(({ y, m }) => {
      const n = m + d;
      return n < 1 ? { y: y - 1, m: 12 } : n > 12 ? { y: y + 1, m: 1 } : { y, m: n };
    });

  return (
    <div className="flex flex-col gap-4">
      <section aria-label="매주 기본 근무" className={`${CARD} flex flex-col gap-3 px-5 py-4`}>
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 className="text-fluid-base font-bold text-slate-900">매주 기본 근무</h2>
          <span className="text-fluid-xs text-slate-500">달력에서 따로 고치지 않은 날은 이대로 일해요 · 요일을 누르면 설정 창이 열려요</span>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
          {[1, 2, 3, 4, 5, 6, 0].map((dow) => {
            const p = brand.weekly[dow];
            return (
              <button
                key={dow}
                type="button"
                onClick={() => setTarget({ kind: 'weekly', dow })}
                className={`flex flex-col gap-1 rounded-xl p-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 ${planBarClass(p)}`}
              >
                <span className="text-fluid-xs font-bold">{DOW[dow]}</span>
                <span className="text-fluid-xs tabular-nums">{p.on ? `${p.from}–${p.to}` : '—'}</span>
                <span className="text-fluid-2xs opacity-80">{p.on ? AI_CHATBOT_WORK_STAGE_SHORT[p.stage] : '쉼'}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section aria-label="달력" className={`${CARD} flex flex-col gap-3 px-5 py-4`}>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <div className="inline-flex items-center gap-1">
            <Button icon aria-label="이전 달" onClick={() => move(-1)}>
              ‹
            </Button>
            <span className="px-2 text-fluid-base font-bold tabular-nums text-slate-900">
              {ym.y}년 {ym.m}월
            </span>
            <Button icon aria-label="다음 달" onClick={() => move(1)}>
              ›
            </Button>
          </div>
          <StageLegend />
          <span className="flex-1" />
          <span className="text-fluid-xs text-slate-500">날짜를 누르면 설정 창이 열려요</span>
        </div>
        <MonthGrid year={ym.y} month={ym.m} brand={brand} tall selected={target?.kind === 'date' ? target.ymd : null} onPick={(d) => setTarget({ kind: 'date', ymd: d })} />
      </section>

      {target ? <DayPlanModal ctx={ctx} target={target} canEdit={canEdit} onClose={() => setTarget(null)} /> : null}
    </div>
  );
}

function DayPlanModal({ ctx, target, canEdit, onClose }: { ctx: AiBotCtx; target: Target; canEdit: boolean; onClose: () => void }) {
  const { brand, saveBrand } = ctx;
  const dow = target.kind === 'weekly' ? target.dow : new Date(`${target.ymd}T00:00:00Z`).getUTCDay();
  const base = brand.weekly[dow];
  const cur = target.kind === 'weekly' ? base : aiChatbotPlanForDate(brand, target.ymd);
  const initial: AiChatbotDayPlan = target.kind === 'weekly' ? base : (cur as { plan: AiChatbotDayPlan }).plan;
  const isCustom = target.kind === 'date' && (cur as { custom: boolean }).custom;
  const [plan, setPlan] = useState<AiChatbotDayPlan>(initial);
  const [scope, setScope] = useState<'date' | 'weekly'>(target.kind);
  const bookNow = target.kind === 'date' ? brand.booking[target.ymd] : undefined;
  const [book, setBook] = useState<'open' | 'limited' | 'closed'>(bookNow?.state ?? 'open');
  const [bookCond, setBookCond] = useState(bookNow?.condition ?? '');
  const bookBad = target.kind === 'date' && book === 'limited' && !bookCond.trim();
  /** 이 날 예약 받기를 반영한 표 */
  const bookingNext = () => {
    const booking = { ...brand.booking };
    if (target.kind !== 'date') return booking;
    if (book === 'open') delete booking[target.ymd];
    else booking[target.ymd] = { state: book, condition: bookCond.trim() };
    return booking;
  };
  const [saving, setSaving] = useState(false);
  const title = target.kind === 'weekly' ? `매주 ${DOW[dow]}요일 근무` : `${Number(target.ymd.slice(5, 7))}월 ${Number(target.ymd.slice(8))}일 (${DOW[dow]}) 근무`;
  const timeBad = plan.on && plan.to <= plan.from;
  const sameAsBase = plan.on === base.on && plan.from === base.from && plan.to === base.to && plan.stage === base.stage && !plan.memo;

  const run = async (next: typeof brand, msg: string) => {
    setSaving(true);
    const ok = await saveBrand(next, msg);
    setSaving(false);
    if (ok) onClose();
  };
  const onSave = () => {
    const clean: AiChatbotDayPlan = { on: plan.on, from: plan.from, to: plan.to, stage: plan.stage, ...(plan.memo?.trim() ? { memo: plan.memo.trim() } : {}) };
    if (scope === 'weekly') {
      const weekly = brand.weekly.map((p, i) => (i === dow ? { on: clean.on, from: clean.from, to: clean.to, stage: clean.stage } : p));
      // 그 요일 기본을 바꾸면, 이 날짜에 따로 정해 둔 것은 지운다(같은 값이 두 번 남지 않게)
      const dates = { ...brand.dates };
      if (target.kind === 'date') delete dates[target.ymd];
      void run({ ...brand, weekly, dates, booking: bookingNext() }, `매주 ${DOW[dow]}요일 근무를 바꿨어요.`);
    } else if (target.kind === 'date') {
      // 근무가 기본과 같으면 따로 정한 날로 남기지 않는다(예약 받기만 바꾼 경우)
      const dates = { ...brand.dates };
      if (sameAsBase) delete dates[target.ymd];
      else dates[target.ymd] = clean;
      void run({ ...brand, dates, booking: bookingNext() }, '이 날 설정을 저장했어요.');
    }
  };
  const onReset = () => {
    if (target.kind !== 'date') return;
    const dates = { ...brand.dates };
    delete dates[target.ymd];
    void run({ ...brand, dates }, '기본 근무로 되돌렸어요.');
  };

  return (
    <Modal
      narrow
      title={title}
      onClose={onClose}
      footer={
        canEdit ? (
          <>
            {isCustom ? (
              <Button variant="quiet" size="lg" disabled={saving} onClick={onReset}>
                기본값으로 되돌리기
              </Button>
            ) : null}
            <span className="flex-1" />
            <Button size="lg" onClick={onClose}>
              닫기
            </Button>
            <Button variant="primary" size="lg" disabled={saving || timeBad || bookBad} onClick={onSave}>
              저장
            </Button>
          </>
        ) : (
          <Button size="lg" className="flex-1" onClick={onClose}>
            닫기
          </Button>
        )
      }
    >
      <div className="flex flex-col gap-4 py-1">
        {target.kind === 'date' ? (
          <p className={`flex items-center gap-1.5 text-fluid-xs ${sameAsBase ? 'text-slate-500' : 'text-amber-800'}`}>
            {sameAsBase ? null : <span aria-hidden className="size-1.5 rounded-full bg-amber-600" />}
            {sameAsBase ? '기본값' : `기본은 ${base.on ? `${base.from}–${base.to} ${AI_CHATBOT_WORK_STAGE_SHORT[base.stage]}` : '쉼'}이에요`}
          </p>
        ) : null}
        <div className="grid grid-cols-[72px_minmax(0,1fr)] items-center gap-x-3 gap-y-4">
          <span className="text-fluid-xs text-slate-500">근무</span>
          <SegmentedControl
            className="justify-self-start"
            ariaLabel="근무 여부"
            value={plan.on ? 'on' : 'off'}
            onChange={(v) => setPlan((p) => ({ ...p, on: v === 'on' }))}
            options={[
              { value: 'on', label: '일함', disabled: !canEdit },
              { value: 'off', label: '쉼', disabled: !canEdit },
            ]}
          />
          {plan.on ? (
            <>
              <label htmlFor="aibot-from" className="text-fluid-xs text-slate-500">
                시간
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <input id="aibot-from" type="time" aria-label="시작 시간" disabled={!canEdit} value={plan.from} onChange={(e) => setPlan((p) => ({ ...p, from: e.target.value || p.from }))} className={`${FIELD_INPUT} w-[148px]`} />
                <span className="text-slate-400">–</span>
                <input type="time" aria-label="끝 시간" disabled={!canEdit} value={plan.to === '24:00' ? '23:59' : plan.to} onChange={(e) => setPlan((p) => ({ ...p, to: e.target.value || p.to }))} className={`${FIELD_INPUT} w-[148px]`} />
                {timeBad ? <span className="text-fluid-xs text-rose-700">끝 시간이 시작보다 늦어야 해요</span> : null}
              </div>
              <span className="text-fluid-xs text-slate-500">단계</span>
              <SegmentedControl<AiChatbotWorkStage>
                className="justify-self-start"
                ariaLabel="단계"
                value={plan.stage}
                onChange={(stage) => setPlan((p) => ({ ...p, stage }))}
                options={[
                  { value: 'draft', label: '초안만', disabled: !canEdit },
                  { value: 'partial', label: '쉬운 질문만', disabled: !canEdit },
                  { value: 'full', label: '자동', disabled: !canEdit },
                ]}
              />
            </>
          ) : null}
          {target.kind === 'date' ? (
            <>
              <label htmlFor="aibot-memo" className="text-fluid-xs text-slate-500">
                메모
              </label>
              <input id="aibot-memo" type="text" maxLength={60} disabled={!canEdit} value={plan.memo ?? ''} onChange={(e) => setPlan((p) => ({ ...p, memo: e.target.value }))} placeholder="예: 일찍 마감" className={`${FIELD_INPUT} w-full max-w-[320px]`} />
              <span className="text-fluid-xs text-slate-500">예약 받기</span>
              <div className="flex flex-col gap-2">
                <SegmentedControl
                  className="justify-self-start"
                  ariaLabel="이 날 예약 받기"
                  value={book}
                  onChange={(v) => setBook(v as 'open' | 'limited' | 'closed')}
                  options={[
                    { value: 'open', label: '받음', disabled: !canEdit },
                    { value: 'limited', label: '조건부', disabled: !canEdit },
                    { value: 'closed', label: '마감', disabled: !canEdit },
                  ]}
                />
                {book === 'limited' ? (
                  <input type="text" aria-label="받는 조건" maxLength={200} disabled={!canEdit} value={bookCond} onChange={(e) => setBookCond(e.target.value)} placeholder="예: 원룸만 가능 / 22평 이상만 가능" className={`${FIELD_INPUT} w-full max-w-[320px]`} />
                ) : null}
                <span className="text-fluid-2xs leading-relaxed text-slate-500">
                  {book === 'closed' ? '고객이 이 날 청소를 원하면 봇이 「예약이 다 찼다」고 하고 다른 날을 여쭤요.' : book === 'limited' ? '조건에 맞는 집만 받는다고 봇이 안내해요.' : '평소대로 받아요.'}
                </span>
              </div>
              <span className="text-fluid-xs text-slate-500">적용</span>
              <div role="radiogroup" aria-label="적용 범위" className="flex flex-col gap-2 text-fluid-sm text-slate-800">
                <label className="flex items-center gap-2">
                  <input type="radio" name="aibot-scope" disabled={!canEdit} checked={scope === 'date'} onChange={() => setScope('date')} /> 이 날만
                </label>
                <label className="flex items-center gap-2">
                  <input type="radio" name="aibot-scope" disabled={!canEdit} checked={scope === 'weekly'} onChange={() => setScope('weekly')} /> 매주 {DOW[dow]}요일
                </label>
              </div>
            </>
          ) : null}
        </div>
        <p className="text-fluid-2xs leading-relaxed text-slate-500">
          대시보드의 응대 단계가 이보다 낮으면 낮은 쪽을 따라요. (대시보드가 「초안만」이면 여기서 「자동」이어도 초안만 써요)
        </p>
      </div>
    </Modal>
  );
}

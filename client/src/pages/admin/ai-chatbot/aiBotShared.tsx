import { useEffect, useState, type ReactNode } from 'react';
import {
  AI_CHATBOT_WORK_STAGE_SHORT,
  aiChatbotBrandFor,
  aiChatbotPlanForDate,
  type AiChatbotBrandSettings,
  type AiChatbotDayPlan,
  type AiChatbotSettings,
} from '@shared/aiChatbot';
import type { AiChatbotChange } from '@shared/aiChatbot';

/** AI 상담봇 화면들이 함께 쓰는 값 — 고른 브랜드와 저장 */
export type AiBotCtx = {
  settings: AiChatbotSettings;
  brandId: string;
  brandName: string;
  brand: AiChatbotBrandSettings;
  canEdit: boolean;
  /** 채팅방 안의 일(보내기·버리기·맡기·사진·문구) — 관리자와 마케터 */
  canWork?: boolean;
  /** 브랜드 id → 이름(다른 브랜드에서 가져오기 등) */
  brandNames?: Record<string, string>;
  /** 고른 브랜드 설정을 바꿔 저장한다. 성공하면 true */
  saveBrand: (next: AiChatbotBrandSettings, doneMessage?: string, learn?: { source: string; instruction?: string }) => Promise<boolean>;
  /** 바뀔 것만 서버의 지금 설정에 얹어 저장한다 — 말로 가르치기·학습 내용 고치기 */
  applyChanges: (changes: AiChatbotChange[], doneMessage?: string, learn?: { source: string; instruction?: string }, moreBrandIds?: string[]) => Promise<boolean>;
  /** 서식을 브랜드별로 한꺼번에 저장한다 (브랜드 id → 서식 목록) */
  saveForms?: (byBrand: Record<string, AiChatbotBrandSettings['forms']>, doneMessage?: string) => Promise<boolean>;
  /** 답을 쓰는 AI 모델을 바꾼다 (모든 브랜드 공통) */
  saveModel: (model: string) => Promise<boolean>;
};

export function brandOf(settings: AiChatbotSettings, brandId: string): AiChatbotBrandSettings {
  return aiChatbotBrandFor(settings, brandId);
}

export const CARD = 'rounded-2xl bg-white shadow-card';

/** 상태 이름 — 긴 이름과 카드가 좁을 때 쓰는 짧은 이름 */
export const AI_BOT_STATE_SHORT: Record<string, string> = { wait: '확인', turn: '답할 차례', human: '맡음', marketer: '마케터', bot: '봇', idle: '기다림' };

/**
 * 상태 칩 — 글자를 줄 바꾸지 않고, 카드가 좁아지면(카드 줄에 data-cb-chiprow) 짧은 이름으로 바뀐다.
 * 카드 윗줄이 세로로 커지지 않게 하는 용도.
 */
export function StateChip({ cls, label, short, dot }: { cls: string; label: string; short?: string; dot?: string }) {
  return (
    <span data-cb-chip className={`inline-flex h-5 items-center gap-1.5 rounded-full px-2 text-fluid-2xs font-bold ${cls}`}>
      {dot ? <span aria-hidden className={`size-1.5 shrink-0 rounded-full ${dot}`} /> : null}
      {short && short !== label ? (
        <>
          <span data-cb-chip-long>{label}</span>
          <span data-cb-chip-short aria-hidden>
            {short}
          </span>
        </>
      ) : (
        label
      )}
    </span>
  );
}

/**
 * 이 컴퓨터에 기억하는 화면 상태(필터 등) — 다른 방에 다녀오거나 창을 닫았다 열어도 바꿀 때까지 그대로.
 * 같은 열쇠를 쓰는 다른 창(CRM·새 창)과도 바로 맞춰진다.
 */
export function usePersistentState<T>(key: string, initial: T): [T, (next: T) => void] {
  const read = (): T => {
    try {
      const raw = localStorage.getItem(key);
      return raw ? ({ ...(initial as object), ...(JSON.parse(raw) as object) } as T) : initial;
    } catch {
      return initial;
    }
  };
  const [v, setV] = useState<T>(read);
  useEffect(() => {
    const on = (e: StorageEvent) => {
      if (e.key === key) setV(read());
    };
    window.addEventListener('storage', on);
    return () => window.removeEventListener('storage', on);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const set = (next: T) => {
    setV(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      /* 기억 못 해도 지금 화면에는 적용 */
    }
  };
  return [v, set];
}
export const FIELD_INPUT =
  'h-9 rounded-lg bg-field px-3 text-fluid-sm text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-slate-300 disabled:opacity-60';

export function Chip({ tone, children }: { tone: 'on' | 'info' | 'lock' | 'warn'; children: ReactNode }) {
  const cls = {
    on: 'bg-emerald-100 text-emerald-900',
    info: 'bg-blue-100 text-blue-900',
    lock: 'bg-slate-200 text-slate-700',
    warn: 'bg-amber-100 text-amber-900',
  }[tone];
  return <span className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-fluid-2xs font-bold ${cls}`}>{children}</span>;
}

/** 한국 시간 기준 오늘 (YYYY-MM-DD) */
export function todayYmdKst(): string {
  return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
}
export function ymd(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}
export const DOW = ['일', '월', '화', '수', '목', '금', '토'];

export function planText(p: AiChatbotDayPlan): string {
  return p.on ? `${p.from.replace(':00', '')}–${p.to.replace(':00', '')}` : '쉼';
}
export function planBarClass(p: AiChatbotDayPlan): string {
  if (!p.on) return 'bg-slate-200 text-slate-600';
  return p.stage === 'full' ? 'bg-blue-700 text-white' : p.stage === 'partial' ? 'bg-blue-400 text-white' : 'bg-blue-100 text-blue-900';
}

/** 달력 — 한 달치 칸. 날짜를 누르면 onPick */
export function MonthGrid({
  year,
  month,
  brand,
  selected,
  onPick,
  tall,
}: {
  year: number;
  month: number;
  brand: AiChatbotBrandSettings;
  selected?: string | null;
  onPick?: (ymd: string) => void;
  tall?: boolean;
}) {
  const first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const today = todayYmdKst();
  const cells: (number | null)[] = [...Array.from({ length: first }, () => null), ...Array.from({ length: last }, (_, i) => i + 1)];
  return (
    <div className="grid grid-cols-7 gap-1.5">
      {DOW.map((w) => (
        <span key={w} className="px-1 text-fluid-2xs text-slate-500">
          {w}
        </span>
      ))}
      {cells.map((d, i) => {
        if (d == null) return <span key={`b${i}`} />;
        const key = ymd(year, month, d);
        const { plan, custom } = aiChatbotPlanForDate(brand, key);
        const isToday = key === today;
        const isSel = key === selected;
        const body = (
          <>
            <span className="flex items-center justify-between">
              <span className={`text-fluid-xs tabular-nums ${isToday ? 'font-bold text-blue-700' : 'text-slate-700'}`}>{d}</span>
              {custom ? <span aria-label="이 날만 따로 정함" className="size-1.5 rounded-full bg-amber-600" /> : null}
            </span>
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className={`w-fit rounded-lg px-1.5 py-0.5 text-fluid-2xs tabular-nums ${planBarClass(plan)}`}>
                {planText(plan)}
                {plan.on ? <span className="sr-only"> {AI_CHATBOT_WORK_STAGE_SHORT[plan.stage]}</span> : null}
              </span>
              {brand.booking[key] ? (
                <span className={`w-fit max-w-full truncate rounded-lg px-1.5 py-0.5 text-fluid-2xs font-bold ${brand.booking[key].state === 'closed' ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-amber-900'}`}>
                  {brand.booking[key].state === 'closed' ? '예약 마감' : tall ? brand.booking[key].condition : '조건부'}
                </span>
              ) : null}
              {tall ? <span className="truncate text-fluid-2xs text-slate-500">{plan.memo ?? ''}</span> : null}
            </span>
          </>
        );
        const cls = `flex ${tall ? 'min-h-[96px]' : 'min-h-[68px]'} flex-col justify-between gap-1.5 rounded-xl p-2 text-left ${
          isSel || isToday ? 'bg-blue-50 ring-2 ring-inset ring-blue-700' : 'bg-slate-50'
        }`;
        return onPick ? (
          <button key={key} type="button" onClick={() => onPick(key)} className={`${cls} hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400`}>
            {body}
          </button>
        ) : (
          <div key={key} className={cls}>
            {body}
          </div>
        );
      })}
    </div>
  );
}

export function StageLegend() {
  return (
    <div className="flex flex-wrap items-center gap-3 text-fluid-2xs text-slate-600">
      {(
        [
          ['bg-blue-700', '자동'],
          ['bg-blue-400', '쉬운 질문만'],
          ['bg-blue-100', '초안만'],
          ['bg-slate-200', '쉼'],
        ] as const
      ).map(([c, t]) => (
        <span key={t} className="inline-flex items-center gap-1">
          <span aria-hidden className={`size-2.5 rounded-lg ${c}`} />
          {t}
        </span>
      ))}
      <span className="inline-flex items-center gap-1">
        <span aria-hidden className="size-1.5 rounded-full bg-amber-600" />이 날만 따로 정함
      </span>
    </div>
  );
}

/** 대화 한 줄 — 글과 사진. 사진이 있으면 「[사진 N장]」 글 대신 작은 그림을 보여 준다(누르면 크게) */
export function TurnBubble({ text, images, mine, clip = 800 }: { text: string; images?: string[]; mine: boolean; clip?: number }) {
  const pics = images ?? [];
  const [full, setFull] = useState(false);
  // 예전에 읽은 대화에는 숨고의 「전체보기」 글자가 끝에 남아 있다 — 누를 수 없는 글자라 지운다
  const body = (pics.length ? text.replace(/\n?\[사진 \d+장\]$/, '') : text).replace(/\n전체보기$/, '').trim();
  const long = body.length > clip;
  return (
    <>
      {body ? (
        <p className={`whitespace-pre-wrap break-words rounded-xl px-3 py-2 text-fluid-xs leading-relaxed ${mine ? 'bg-slate-900 text-white' : 'bg-white text-slate-900'}`}>
          {long && !full ? `${body.slice(0, clip)}…` : body}
          {long ? (
            <button type="button" onClick={() => setFull((v) => !v)} className={`ml-1 font-bold underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 ${mine ? 'text-slate-200' : 'text-blue-800'}`}>
              {full ? '접기' : '전체보기'}
            </button>
          ) : null}
        </p>
      ) : null}
      {pics.length ? (
        <div className={`grid max-w-[16rem] gap-1 ${pics.length === 1 ? 'grid-cols-1' : pics.length === 2 ? 'grid-cols-2' : 'grid-cols-3'}`}>
          {pics.map((u, i) => (
            <a key={i} href={u} target="_blank" rel="noreferrer noopener" title="크게 보기" className="block overflow-hidden rounded-lg bg-slate-200">
              <img src={u} alt={`사진 ${i + 1}`} loading="lazy" referrerPolicy="no-referrer" className={`w-full object-cover ${pics.length === 1 ? 'max-h-48' : 'aspect-square'}`} />
            </a>
          ))}
        </div>
      ) : null}
    </>
  );
}

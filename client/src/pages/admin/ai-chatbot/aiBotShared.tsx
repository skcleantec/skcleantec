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

/** 「○분 전」 — 접속 표시용 짧은 시간 */
function agoShort(iso: string | null | undefined): string {
  if (!iso) return '';
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms) || ms < 0) return '';
  const m = Math.floor(ms / 60_000);
  if (m < 1) return '방금';
  if (m < 60) return `${m}분 전`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}시간 전`;
  return `${Math.floor(h / 24)}일 전`;
}
/**
 * 고객 접속 표시 — 숨고 목록의 초록 점과 같은 뜻. 접속 중이면 초록 점 + 「접속 중」, 아니면 회색 「○분 전 접속」, 모르면 아무것도 없음.
 * 확인한 지 10분이 지난 「접속 중」은 믿지 않고 회색으로 보인다.
 */
export function PresenceDot({ online, onlineAt, checkedAt, compact, dotOnly }: { /** 자리가 좁을 때 — 접속 중일 때만 표시(지난 접속 시각은 뺀다) */ dotOnly?: boolean; online?: boolean | null; onlineAt?: string | null; checkedAt?: string | null; compact?: boolean }) {
  if (online == null && !onlineAt) return null;
  const fresh = checkedAt ? Date.now() - new Date(checkedAt).getTime() < 10 * 60_000 : false;
  const on = online === true && fresh;
  const since = agoShort(onlineAt);
  const label = on ? '접속 중' : since ? `${since} 접속` : '';
  if (!label) return null;
  // 자리가 좁은 줄: 지금 접속 중일 때만 보여 준다(지난 접속 시각은 자리를 내준다)
  if (dotOnly && !on) return null;
  return (
    <span data-cb-chip className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-fluid-2xs font-bold ${on ? 'text-emerald-700' : 'text-slate-400'}`} title={on ? '고객이 지금 숨고에 접속해 있어요' : `마지막 접속 ${since || '모름'}`}>
      <span aria-hidden className={`size-2 rounded-full ${on ? 'bg-emerald-500 ring-2 ring-emerald-200' : 'bg-slate-300'}`} />
      {compact ? (on ? '접속' : since ? `${since}` : null) : label}
    </span>
  );
}
/** 고객이 통화를 원하는 방 — 전화 표시(마케터가 전화한 뒤 「통화 완료」로 내린다) */
export function CallWantedTag({ callWantedAt, compact }: { callWantedAt?: string | null; compact?: boolean }) {
  if (!callWantedAt) return null;
  return (
    <span data-cb-chip className="inline-flex h-5 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-rose-600 px-1.5 text-fluid-2xs font-bold text-white" title="고객이 통화를 원해요 — 마케터가 전화해 주세요. 전화한 뒤 「통화 완료」를 누르면 내려가요">
      <svg aria-hidden viewBox="0 0 24 24" className="size-3 fill-current"><path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25c1.1.37 2.3.57 3.6.57a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.6a1 1 0 0 1-.25 1L6.6 10.8z" /></svg>
      {compact ? '' : '통화 원함'}
    </span>
  );
}
/** 우리를 고용한 고객(사후관리) 태그 */
export function HiredTag({ hiredAt, compact }: { hiredAt?: string | null; compact?: boolean }) {
  if (!hiredAt) return null;
  return (
    <span data-cb-chip className="inline-flex h-5 shrink-0 items-center whitespace-nowrap rounded-lg bg-emerald-600 px-1.5 text-fluid-2xs font-bold text-white" title="고객이 우리를 고용한 방 — 고객이 다시 말을 걸어 살아난 방이고, 봇은 사후관리 채팅만 해요">
      {compact ? '고용' : '내 고용'}
    </span>
  );
}
/** 타업체 고용으로 닫힌 방 표시(관제 「타업체 고용」 필터에서) */
export function LostTag({ endedReason, endedAt }: { endedReason?: string | null; endedAt?: string | null }) {
  if (endedReason !== 'hired_other') return null;
  const d = endedAt ? new Date(endedAt) : null;
  return (
    <span data-cb-chip className="inline-flex h-5 shrink-0 items-center whitespace-nowrap rounded-lg bg-slate-500 px-1.5 text-fluid-2xs font-bold text-white" title="고객이 다른 업체로 정했다고 했거나 숨고에 다른 고수 고용 표시가 뜬 방 — 목록에서 내려가 있어요">
      타업체 고용{d && !Number.isNaN(d.getTime()) ? ` · ${d.getMonth() + 1}/${d.getDate()}` : ''}
    </span>
  );
}
/** 숨고 즐겨찾기 하트(보기만) */
export function FavoriteHeart({ favorite }: { favorite?: boolean | null }) {
  if (!favorite) return null;
  return (
    <span aria-label="즐겨찾기" title="숨고 즐겨찾기" className="inline-flex shrink-0 text-rose-500">
      ♥
    </span>
  );
}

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
export function TurnBubble({ text, images, mine, clip = 800, brand }: { text: string; images?: string[]; mine: boolean; clip?: number; /** 청소비서 v4 — 우리 풍선 연파랑, 고객 풍선 흰색+남색 테두리 */ brand?: boolean }) {
  const pics = images ?? [];
  const [full, setFull] = useState(false);
  // 예전에 읽은 대화에는 숨고의 「전체보기」 글자가 끝에 남아 있다 — 누를 수 없는 글자라 지운다
  const body = (pics.length ? text.replace(/\n?\[사진 \d+장\]$/, '') : text).replace(/\n전체보기$/, '').trim();
  const long = body.length > clip;
  return (
    <>
      {body ? (
        <p className={`whitespace-pre-wrap break-words rounded-xl px-3 py-2 text-fluid-xs leading-relaxed ${brand ? (mine ? 'border-[1.5px] border-[#bfe0ff] bg-[#e3f1ff] text-slate-900' : 'border-[1.5px] border-[#c7d7ea] bg-white text-slate-900') : mine ? 'bg-slate-900 text-white' : 'bg-white text-slate-900'}`}>
          {long && !full ? `${body.slice(0, clip)}…` : body}
          {long ? (
            <button type="button" onClick={() => setFull((v) => !v)} className={`ml-1 font-bold underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 ${mine && !brand ? 'text-slate-200' : 'text-blue-800'}`}>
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

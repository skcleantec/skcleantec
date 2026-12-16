import { useEffect, useMemo, useState } from 'react';
import { getScheduleStats, type ScheduleStatsByDate } from '../../../api/dayoffs';
import { getToken } from '../../../stores/auth';
import { weekdayKoFromYmd } from '../../../utils/dateFormat';

function weekdayOf(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  return weekdayKoFromYmd(y, m, d);
}

/** 희망일 앞뒤로 보여 줄 날 수 */
const AROUND_DAYS = 3;

function shiftYmd(ymd: string, days: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m ?? 1) - 1, d ?? 1));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

function isFullDayClosure(s: ScheduleStatsByDate | undefined): boolean {
  if (!s) return false;
  if (s.closureScope === 'FULL') return true;
  if (s.closureScope === 'MORNING' || s.closureScope === 'AFTERNOON') return false;
  return Boolean(s.manualClosed);
}

type DaySummary = {
  ymd: string;
  morning: number;
  afternoon: number;
  closed: boolean;
  closedLabel: string | null;
  names: string[];
};

function summarize(ymd: string, s: ScheduleStatsByDate | undefined): DaySummary {
  const closed = isFullDayClosure(s);
  const morning = closed || s?.closureScope === 'MORNING' ? 0 : Math.max(0, s?.assignableMorning ?? 0);
  const afternoon = closed || s?.closureScope === 'AFTERNOON' ? 0 : Math.max(0, s?.assignableAfternoonSlot ?? 0);
  const names = Array.from(new Set([...(s?.availableMorningNames ?? []), ...(s?.availableAfternoonNames ?? [])]));
  const closedLabel = closed
    ? '일정 마감(전체)'
    : s?.closureScope === 'MORNING'
      ? '오전 마감'
      : s?.closureScope === 'AFTERNOON'
        ? '오후 마감'
        : null;
  return { ymd, morning, afternoon, closed, closedLabel, names };
}

type Tone = 'ok' | 'low' | 'none';

function toneOf(d: DaySummary): Tone {
  const total = d.morning + d.afternoon;
  if (d.closed || total <= 0) return 'none';
  // 오전·오후 중 한쪽이라도 1명 이하면 「자리 적음」
  if (d.morning <= 1 || d.afternoon <= 1) return 'low';
  return 'ok';
}

const TONE_BOX: Record<Tone, string> = {
  ok: 'border-emerald-200 bg-emerald-50',
  low: 'border-amber-200 bg-amber-50',
  none: 'border-red-200 bg-red-50',
};
const TONE_DOT: Record<Tone, string> = { ok: 'bg-emerald-500', low: 'bg-amber-500', none: 'bg-red-500' };
const TONE_TITLE: Record<Tone, string> = { ok: 'text-emerald-900', low: 'text-amber-900', none: 'text-red-900' };
const TONE_CHIP: Record<Tone, string> = { ok: 'border-emerald-200', low: 'border-amber-200', none: 'border-red-200' };
const TONE_NUM: Record<Tone, string> = { ok: 'text-emerald-600', low: 'text-amber-600', none: 'text-red-500' };

function mdw(ymd: string): string {
  const [, m, d] = ymd.split('-').map(Number);
  return `${m}/${d}(${weekdayOf(ymd)})`;
}

/**
 * 접수란 「입주청소 희망일」 아래 — 그날 스케줄 표의 남은 팀장 수(오전·오후)와 앞뒤 날짜.
 * 숫자는 스케줄 메뉴 달력의 잔여 TO와 같은 계산(휴무·수동 슬롯·일정 마감 반영).
 */
export function CrmDateAvailabilityHint({
  ymd,
  onPickDate,
  disabled,
}: {
  ymd: string;
  onPickDate: (ymd: string) => void;
  disabled?: boolean;
}) {
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(ymd);
  const [byDate, setByDate] = useState<Record<string, ScheduleStatsByDate> | null>(null);
  const [rangeKey, setRangeKey] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // 앞뒤 칩을 눌러 날짜만 바뀌면 이미 불러온 범위에서 다시 쓰고, 범위를 벗어날 때만 새로 불러온다
  const needFetch = useMemo(() => {
    if (!valid) return null;
    if (byDate && rangeKey) {
      const [s, e] = rangeKey.split('~');
      if (shiftYmd(ymd, -AROUND_DAYS) >= s && shiftYmd(ymd, AROUND_DAYS) <= e) return null;
    }
    return { start: shiftYmd(ymd, -AROUND_DAYS - 3), end: shiftYmd(ymd, AROUND_DAYS + 3) };
  }, [valid, ymd, byDate, rangeKey]);

  useEffect(() => {
    if (!needFetch) return;
    const token = getToken();
    if (!token) return;
    let alive = true;
    setLoading(true);
    setError(null);
    void getScheduleStats(token, needFetch.start, needFetch.end)
      .then((res) => {
        if (!alive) return;
        setByDate(res.byDate);
        setRangeKey(`${needFetch.start}~${needFetch.end}`);
      })
      .catch(() => {
        if (alive) setError('스케줄 현황을 불러오지 못했어요.');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [needFetch]);

  if (!valid) {
    return (
      <p className="mt-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-fluid-2xs text-slate-500">
        희망일을 넣으면 그날 배정 가능한 팀장 수가 여기 보여요
      </p>
    );
  }

  if (error) {
    return <p className="mt-1.5 text-fluid-2xs text-slate-500">{error}</p>;
  }

  if (!byDate || (loading && !byDate[ymd])) {
    return <p className="mt-1.5 text-fluid-2xs text-slate-400">그날 스케줄 확인 중…</p>;
  }

  const today = summarize(ymd, byDate[ymd]);
  const tone = toneOf(today);
  const around = Array.from({ length: AROUND_DAYS * 2 + 1 }, (_, i) => shiftYmd(ymd, i - AROUND_DAYS)).map((d) =>
    summarize(d, byDate[d]),
  );
  const scheduleHref = `/admin/schedule?date=${ymd}`;
  const title =
    tone === 'none'
      ? `${mdw(ymd)} 배정 불가${today.closedLabel ? ` — ${today.closedLabel}` : ''}`
      : tone === 'low'
        ? `${mdw(ymd)} 자리 적음`
        : `${mdw(ymd)} 배정 가능`;

  return (
    <div className="mt-1.5">
      <div className={`rounded-lg border px-2 py-1.5 ${TONE_BOX[tone]}`}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className={`inline-block h-2 w-2 shrink-0 rounded-full ${TONE_DOT[tone]}`} aria-hidden />
            <span className={`truncate text-fluid-2xs font-semibold ${TONE_TITLE[tone]}`}>{title}</span>
          </div>
          <a
            href={scheduleHref}
            target="_blank"
            rel="noreferrer"
            className="shrink-0 text-fluid-2xs text-slate-600 underline underline-offset-2 hover:text-slate-900"
          >
            스케줄 열기
          </a>
        </div>
        {tone === 'none' ? (
          <p className="mt-1 text-fluid-2xs text-red-800">앞뒤 날짜에서 다른 날을 골라 안내해 주세요</p>
        ) : (
          <div className="mt-1 flex min-w-0 items-center gap-1.5 text-fluid-2xs">
            <span className={`shrink-0 rounded-md border bg-white px-1.5 py-0.5 text-slate-800 ${TONE_CHIP[tone]}`}>
              오전 <b className="tabular-nums">{today.morning}</b>명
            </span>
            <span className={`shrink-0 rounded-md border bg-white px-1.5 py-0.5 text-slate-800 ${TONE_CHIP[tone]}`}>
              오후 <b className="tabular-nums">{today.afternoon}</b>명
            </span>
            {today.names.length > 0 ? (
              <span className="min-w-0 truncate text-slate-500" title={today.names.join(', ')}>
                {today.names.join('·')}
              </span>
            ) : null}
          </div>
        )}
      </div>

      <div className="mt-1.5 flex items-center gap-1 overflow-x-auto pb-0.5">
        <span className="shrink-0 text-[10px] text-slate-400">앞뒤</span>
        {around.map((d) => {
          const t = toneOf(d);
          const selected = d.ymd === ymd;
          const [, , dd] = d.ymd.split('-').map(Number);
          return (
            <button
              key={d.ymd}
              type="button"
              disabled={disabled || selected}
              onClick={() => onPickDate(d.ymd)}
              title={`${mdw(d.ymd)} 오전 ${d.morning} · 오후 ${d.afternoon}${d.closedLabel ? ` · ${d.closedLabel}` : ''}`}
              className={`shrink-0 rounded-md px-1.5 py-0.5 text-center text-[11px] leading-tight ${
                selected
                  ? 'border-2 border-emerald-500 bg-emerald-50 text-emerald-900'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              <div className="whitespace-nowrap">
                {dd} {weekdayOf(d.ymd)}
              </div>
              <div className={`font-semibold tabular-nums ${TONE_NUM[t]}`}>
                {d.closed ? '마감' : `${d.morning}·${d.afternoon}`}
              </div>
            </button>
          );
        })}
      </div>
      <p className="mt-0.5 text-[10px] text-slate-400">칩을 누르면 희망일이 그 날로 바뀌어요 · 숫자는 오전·오후 남은 팀장 수</p>
    </div>
  );
}

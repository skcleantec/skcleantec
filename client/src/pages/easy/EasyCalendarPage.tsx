import { useState } from 'react';
import { Link } from 'react-router-dom';
import { getEasyMonth, type EasyMonth } from '../../api/easy';
import { JobLine } from './EasyTodayPage';
import { Card, dayLabel, easyBtn, EasyIcon, LoadFailed, Loading, PageHead, todayKst } from './easyUi';
import { useEasyData } from './useEasyData';

const shiftYm = (ym: string, d: number) => {
  const [y, m] = ym.split('-').map(Number);
  const t = new Date(y!, m! - 1 + d, 1);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}`;
};

export function EasyCalendarPage() {
  const [ym, setYm] = useState(() => todayKst().slice(0, 7));
  const { data, error, reload } = useEasyData((t) => getEasyMonth(t, ym), ym);
  const shown = data?.ym === ym ? data : null;
  const thisYear = todayKst().slice(0, 4);
  const [y, m] = ym.split('-');
  return (
    <>
      <PageHead
        title={y === thisYear ? `${Number(m)}월` : `${y}년 ${Number(m)}월`}
        sub={shown ? `이 달 예약 ${shown.jobs.length}집` : '불러오는 중'}
        right={
          <div className="-mb-1.5 -mr-1 flex">
            {([['back', '지난달', -1], ['next', '다음 달', 1]] as const).map(([icon, label, d]) => (
              <button key={icon} type="button" aria-label={label} onClick={() => setYm((v) => shiftYm(v, d))} className="easy-tap flex h-11 w-11 items-center justify-center text-easy-navy">
                <EasyIcon name={icon} className="h-[26px] w-[26px]" bold />
              </button>
            ))}
          </div>
        }
      />
      {shown ? <EasyCalendarBox key={ym} month={shown} /> : error ? <LoadFailed message={error} onRetry={() => void reload()} /> : <Loading />}
    </>
  );
}

export function EasyCalendarBox({ month, compact = false }: { month: EasyMonth; compact?: boolean }) {
  const [y, m] = month.ym.split('-').map(Number);
  const inMonth = month.today.startsWith(month.ym);
  const [picked, setPicked] = useState<string | null>(inMonth ? month.today : null);
  const lead = new Date(y!, m! - 1, 1).getDay();
  const days = Array.from({ length: new Date(y!, m!, 0).getDate() }, (_, i) => `${month.ym}-${String(i + 1).padStart(2, '0')}`);
  const list = picked ? month.jobs.filter((j) => j.date === picked) : [];
  return (
    <div className={compact ? 'space-y-3' : 'space-y-3 lg:flex lg:items-start lg:gap-5 lg:space-y-0'}>
      <Card className={`px-2 pb-2 pt-3.5 ${compact ? '' : 'lg:w-[460px] lg:shrink-0'}`}>
        {compact ? <h2 className="px-2 pb-2 text-fluid-xs font-bold">{m}월</h2> : null}
        <div className="grid grid-cols-7 pb-1 text-center text-fluid-2xs" aria-hidden>
          {'일월화수목금토'.split('').map((d, i) => (
            <span key={d} className={i === 0 ? 'text-red-700' : i === 6 ? 'text-easy-link' : 'text-easy-sub'}>
              {d}
            </span>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-0.5">
          {Array.from({ length: lead }, (_, i) => (
            <span key={`e${i}`} />
          ))}
          {days.map((d) => {
            const n = month.jobs.filter((j) => j.date === d).length;
            const on = picked === d;
            const past = d < month.today;
            return (
              <button
                key={d}
                type="button"
                aria-pressed={on}
                aria-label={`${dayLabel(d)}, ${n ? `${n}집` : '예약 없음'}`}
                onClick={() => setPicked(d)}
                className={`easy-tap flex flex-col items-center justify-center rounded-xl ${compact ? 'h-11' : 'h-[3.125rem]'} ${
                  on ? 'easy-block border-2 border-easy-navy bg-easy-blue text-easy-navy' : n && !past ? 'bg-easy-pick2 text-easy-navy' : past ? 'text-easy-sub' : 'text-easy-navy'
                }`}
              >
                <span className="text-fluid-sm font-bold leading-5 tabular-nums">{Number(d.slice(8))}</span>
                <span className={`h-4 text-fluid-2xs font-bold leading-4 ${on ? 'text-easy-navy' : past ? 'text-easy-sub' : 'text-easy-link'}`}>{n ? `${n}집` : ''}</span>
              </button>
            );
          })}
        </div>
      </Card>
      {picked ? (
        <Card className="min-w-0 flex-1 px-4 pb-1.5 pt-3.5">
          <h2 className="text-fluid-xs font-bold">
            {dayLabel(picked)}
            {list.length === 0 ? ', 비어 있어요' : ''}
          </h2>
          {list.map((j) => (
            <JobLine key={j.id} job={j} />
          ))}
          {picked >= month.today ? (
            <Link to={`/admin/easy/new?date=${picked}`} className={easyBtn('soft', 'md', 'my-2.5 w-full')}>
              이날 예약 넣기
            </Link>
          ) : null}
        </Card>
      ) : (
        <p className="px-1 text-fluid-xs text-easy-sub">날짜를 누르면 예약이 나와요.</p>
      )}
    </div>
  );
}

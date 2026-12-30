import { useEffect, useState } from 'react';
import { searchEasyCustomers, type EasyJob } from '../../api/easy';
import { getToken } from '../../stores/auth';
import { EasyDialog } from './easyJobActions';
import { dayLabel, EasyIcon } from './easyUi';

export const FIELD =
  'h-[50px] w-full rounded-xl border-2 border-easy-navy bg-white px-3.5 text-fluid-base font-medium text-easy-navy outline-none placeholder:text-easy-sub focus:ring-2 focus:ring-easy-blue';

export function jobSub(job: EasyJob): string {
  return [job.date ? dayLabel(job.date) : '날짜 미정', job.areaPyeong ? `${job.areaPyeong}평` : ''].filter(Boolean).join(', ');
}

/** 고른 예약을 보여 주고, 누르면 다시 고른다 */
export function WhoCard({ job, name, empty, onClick }: { job: EasyJob | null; name?: string; empty: string; onClick: () => void }) {
  const title = job ? `${job.name} 고객님` : name ? `${name} 고객님` : empty;
  return (
    <button type="button" onClick={onClick} className="easy-tap flex w-full items-center gap-3 rounded-2xl border-2 border-easy-navy bg-white px-3.5 py-2.5 text-left">
      <span className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-xl border-2 border-easy-navy bg-easy-blue text-white">
        <EasyIcon name="user" bold />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-fluid-sm font-bold">{title}</span>
        {job ? <span className="block truncate text-fluid-2xs text-easy-sub">{jobSub(job)}</span> : null}
      </span>
      <span className="shrink-0 text-fluid-xs font-bold text-easy-link">{job || name ? '바꾸기' : '고르기'}</span>
    </button>
  );
}

/** 예약에서 고르거나 이름만 적는다 */
export function CustomerDialog({ onClose, onPick, onName, bookingOnly = false }: { bookingOnly?: boolean; onClose: () => void; onPick: (job: EasyJob) => void; onName: (name: string) => void }) {
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<EasyJob[] | null>(null);
  useEffect(() => {
    let off = false;
    const timer = window.setTimeout(() => {
      const token = getToken();
      if (!token) return;
      searchEasyCustomers(token, q)
        .then((r) => !off && setRows(r.items.slice(0, 20)))
        .catch(() => !off && setRows([]));
    }, q ? 250 : 0);
    return () => {
      off = true;
      window.clearTimeout(timer);
    };
  }, [q]);
  const name = q.trim();
  return (
    <EasyDialog title={bookingOnly ? '어느 예약인가요?' : '어느 고객인가요?'} onClose={onClose}>
      <input aria-label="이름이나 전화번호 뒷자리" className={FIELD} value={q} onChange={(e) => setQ(e.target.value)} placeholder="이름이나 전화번호 뒷자리" />
      {!bookingOnly && name && !/^[\d-]+$/.test(name) ? (
        <button type="button" onClick={() => onName(name)} className="easy-tap mt-3 min-h-11 w-full rounded-xl bg-easy-tint px-3.5 py-2 text-left text-fluid-xs font-bold">
          예약 없이 「{name}」 이름으로
        </button>
      ) : null}
      <div className="mt-1.5 max-h-[42vh] overflow-y-auto overscroll-contain">
        {(rows ?? []).map((j) => (
          <button key={j.id} type="button" onClick={() => onPick(j)} className="easy-tap flex min-h-[54px] w-full items-center gap-2.5 border-t border-easy-line py-2 text-left first:border-t-0">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-fluid-sm font-bold">{j.name} 고객님</span>
              <span className="block truncate text-fluid-2xs text-easy-sub">{jobSub(j)}</span>
            </span>
            <EasyIcon name="next" className="h-5 w-5 text-easy-sub" />
          </button>
        ))}
        {rows && rows.length === 0 ? <p className="py-3 text-fluid-xs text-easy-sub">찾는 예약이 없어요.</p> : null}
      </div>
    </EasyDialog>
  );
}

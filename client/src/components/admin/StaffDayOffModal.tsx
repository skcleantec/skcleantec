import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { ModalCloseButton } from './ModalCloseButton';
import { Z_ABOVE_MOBILE_FLOATING_MENU } from '../layout/MobileFloatingMenuButton';
import { SegmentedControl } from '../ui/SegmentedControl';
import { Button } from '../ui/Button';
import { getStaffDayOffs, putStaffDayOffs, type StaffDayOffRole } from '../../api/dayoffs';
import { isPublicHoliday } from '../../utils/holidays';

type Props = {
  open: boolean;
  onClose: () => void;
  token: string;
  /** 처음 열 달 (yyyy, 1~12) */
  initialYear: number;
  initialMonth: number;
  /** 저장이 한 번이라도 일어나면 닫을 때 호출 */
  onChanged: () => void;
};

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

function ymd(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function monthCells(y: number, m: number): (number | null)[] {
  const pad = new Date(y, m - 1, 1).getDay();
  const last = new Date(y, m, 0).getDate();
  const cells: (number | null)[] = Array.from({ length: pad }, () => null);
  for (let d = 1; d <= last; d++) cells.push(d);
  while (cells.length % 7) cells.push(null);
  return cells;
}

const ROLE_LABEL: Record<StaffDayOffRole, string> = { TEAM_LEADER: '팀장', MARKETER: '마케터' };

/** 관리자가 팀장·마케터 휴무를 날짜를 눌러 바로 넣고 빼는 창 */
export function StaffDayOffModal({ open, onClose, token, initialYear, initialMonth, onChanged }: Props) {
  const [role, setRole] = useState<StaffDayOffRole>('TEAM_LEADER');
  const [year, setYear] = useState(initialYear);
  const [month, setMonth] = useState(initialMonth);
  const [people, setPeople] = useState<{ id: string; name: string }[]>([]);
  const [offsByUser, setOffsByUser] = useState<Record<string, string[]>>({});
  const [userId, setUserId] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [busyDay, setBusyDay] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [changed, setChanged] = useState(false);

  useEffect(() => {
    if (!open) return;
    setYear(initialYear);
    setMonth(initialMonth);
    setChanged(false);
    setError(null);
  }, [open, initialYear, initialMonth]);

  const load = useCallback(async () => {
    const last = new Date(year, month, 0).getDate();
    setLoading(true);
    setError(null);
    try {
      const res = await getStaffDayOffs(token, role, ymd(year, month, 1), ymd(year, month, last));
      setPeople(res.people);
      setOffsByUser(res.offsByUser);
      setUserId((cur) => (res.people.some((p) => p.id === cur) ? cur : res.people[0]?.id ?? ''));
    } catch (e) {
      setError(e instanceof Error ? e.message : '불러오기에 실패했습니다.');
    } finally {
      setLoading(false);
    }
  }, [token, role, year, month]);

  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  const offSet = useMemo(() => new Set(offsByUser[userId] ?? []), [offsByUser, userId]);
  const selectedName = people.find((p) => p.id === userId)?.name ?? '';

  const toggleDay = async (key: string) => {
    if (!userId || busyDay) return;
    const wasOff = offSet.has(key);
    const apply = (off: boolean) =>
      setOffsByUser((prev) => {
        const cur = new Set(prev[userId] ?? []);
        if (off) cur.add(key);
        else cur.delete(key);
        return { ...prev, [userId]: [...cur].sort() };
      });
    apply(!wasOff);
    setBusyDay(key);
    setError(null);
    try {
      await putStaffDayOffs(token, { userId, add: wasOff ? [] : [key], remove: wasOff ? [key] : [] });
      setChanged(true);
    } catch (e) {
      apply(wasOff);
      setError(e instanceof Error ? e.message : '저장에 실패했습니다.');
    } finally {
      setBusyDay(null);
    }
  };

  const close = () => {
    if (busyDay) return;
    if (changed) onChanged();
    onClose();
  };

  const moveMonth = (delta: number) => {
    const d = new Date(year, month - 1 + delta, 1);
    setYear(d.getFullYear());
    setMonth(d.getMonth() + 1);
  };

  if (!open) return null;

  const cells = monthCells(year, month);
  const now = new Date();
  const todayKey = ymd(now.getFullYear(), now.getMonth() + 1, now.getDate());

  return createPortal(
    <div
      className={`fixed inset-0 ${Z_ABOVE_MOBILE_FLOATING_MENU} flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/40`}
      role="dialog"
      aria-modal
      aria-labelledby="staff-day-off-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div
        className="relative w-full max-w-md max-h-[calc(100dvh-env(safe-area-inset-top,0px)-8px)] sm:max-h-[min(92vh,760px)] rounded-t-2xl sm:rounded-2xl bg-white shadow-xl border border-gray-200 overflow-hidden flex flex-col"
        style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
      >
        <div className="flex items-center justify-between gap-2 pl-4 pr-14 py-3 border-b border-gray-200 shrink-0">
          <div className="min-w-0">
            <h2 id="staff-day-off-title" className="text-[15px] font-semibold text-gray-900">
              휴무 직접 설정
            </h2>
            <p className="text-xs text-gray-500 mt-0.5">날짜를 누르면 바로 저장돼요. 한 번 더 누르면 풀려요.</p>
          </div>
          <ModalCloseButton onClick={close} />
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3 flex flex-col gap-3">
          <SegmentedControl<StaffDayOffRole>
            ariaLabel="휴무를 넣을 사람 종류"
            value={role}
            onChange={(v) => {
              setRole(v);
              setUserId('');
            }}
            options={[
              { value: 'TEAM_LEADER', label: '팀장' },
              { value: 'MARKETER', label: '마케터' },
            ]}
          />

          <div>
            <p className="text-xs font-medium text-gray-500 mb-1.5">{ROLE_LABEL[role]} 선택</p>
            {loading && people.length === 0 ? (
              <p className="text-sm text-gray-500 py-2">불러오는 중…</p>
            ) : people.length === 0 ? (
              <p className="text-sm text-gray-500 py-2">이 달에 근무하는 {ROLE_LABEL[role]}이 없어요.</p>
            ) : (
              <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={`${ROLE_LABEL[role]} 선택`}>
                {people.map((p) => {
                  const on = p.id === userId;
                  const n = offsByUser[p.id]?.length ?? 0;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => setUserId(p.id)}
                      className={`h-9 rounded-lg px-3 text-sm border transition-colors ${
                        on
                          ? 'border-[#111a2b] bg-[#111a2b] text-white font-semibold'
                          : 'border-[#dde3ea] bg-white text-[#141b26] hover:bg-[#eef2f7]'
                      }`}
                    >
                      {p.name}
                      {n > 0 ? <span className={`ml-1 tabular-nums ${on ? 'text-white/80' : 'text-gray-500'}`}>{n}</span> : null}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-2">
            <Button size="sm" variant="secondary" onClick={() => moveMonth(-1)} aria-label="이전 달">
              ‹
            </Button>
            <span className="text-sm font-semibold text-gray-900 tabular-nums">
              {year}년 {month}월
            </span>
            <Button size="sm" variant="secondary" onClick={() => moveMonth(1)} aria-label="다음 달">
              ›
            </Button>
          </div>

          <div className={`rounded-lg border border-gray-200 overflow-hidden ${!userId ? 'opacity-50 pointer-events-none' : ''}`}>
            <div className="grid grid-cols-7 bg-gray-50 border-b border-gray-200">
              {WEEKDAYS.map((w, i) => (
                <div
                  key={w}
                  className={`text-center text-xs font-medium py-1.5 ${i === 0 ? 'text-red-600' : i === 6 ? 'text-blue-600' : 'text-gray-600'}`}
                >
                  {w}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7">
              {cells.map((d, i) => {
                if (d == null) return <div key={`p${i}`} className="h-11 border-b border-r border-gray-100 bg-gray-50/60" />;
                const key = ymd(year, month, d);
                const off = offSet.has(key);
                const wday = i % 7;
                const holiday = isPublicHoliday(year, month, d);
                return (
                  <button
                    key={key}
                    type="button"
                    disabled={!userId || busyDay === key}
                    onClick={() => void toggleDay(key)}
                    aria-pressed={off}
                    aria-label={`${month}월 ${d}일 ${off ? '휴무 (누르면 해제)' : '근무 (누르면 휴무)'}`}
                    className={`h-11 border-b border-r border-gray-100 flex flex-col items-center justify-center text-sm tabular-nums transition-colors ${
                      off
                        ? 'bg-amber-100 text-amber-950 font-semibold'
                        : `hover:bg-gray-50 ${wday === 0 || holiday ? 'text-red-600' : wday === 6 ? 'text-blue-600' : 'text-gray-900'}`
                    } ${key === todayKey ? 'underline decoration-2 underline-offset-2' : ''} ${busyDay === key ? 'opacity-60' : ''}`}
                  >
                    {d}
                    {off ? <span className="text-[10px] leading-none mt-0.5">휴무</span> : null}
                  </button>
                );
              })}
            </div>
          </div>

          {error ? (
            <div className="text-sm text-red-700 bg-red-50 border border-red-100 rounded px-3 py-2">{error}</div>
          ) : null}

          {userId ? (
            <p className="text-xs text-gray-600">
              {selectedName} · {month}월 휴무 <span className="font-semibold tabular-nums">{offSet.size}일</span>
              {role === 'TEAM_LEADER' ? ' · 팀장 앱 휴무 달력과 스케줄에 바로 반영돼요.' : ''}
            </p>
          ) : null}
        </div>

        <div className="flex justify-end gap-2 px-4 py-3 border-t border-gray-200 shrink-0">
          <Button variant="primary" size="md" onClick={close} disabled={!!busyDay}>
            완료
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

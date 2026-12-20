import type { ScheduleItem } from '../../api/schedule';
import type { ScheduleStatsByDate } from '../../api/dayoffs';
import { getScheduleTimeBucket } from '../../utils/scheduleTimeBucket';

/**
 * 스케줄 「인원·슬롯 상세」 — 팀장 한 줄에 오전·오후 칸을 나란히 두고, 칸마다 맡은 건과 같이 가는 팀원을 보여 준다.
 * 모바일에서도 한 팀장이 한 줄(작은 글씨)만 차지하게 컴팩트하게.
 */

type Cell = { kind: 'job'; items: ScheduleItem[] } | { kind: 'free' } | { kind: 'off' };

/** 「인천 부평구 …」 → 「부평」 · 평수 */
function shortPlace(item: ScheduleItem): string {
  const parts = (item.address ?? '').split(/\s+/).filter(Boolean);
  const gu = parts.slice(1).find((p) => /(구|군|시)$/.test(p)) ?? parts.find((p) => /(구|군|시)$/.test(p)) ?? parts[0] ?? '';
  const place = gu.length > 2 ? gu.replace(/(구|군|시)$/, '') : gu;
  const py = item.areaPyeong ? `${item.areaPyeong}평` : '';
  return [place, py].filter(Boolean).join(' ') || item.customerName || '접수';
}

function crewOf(item: ScheduleItem, leaderId: string): { names: string[]; missing: boolean } {
  const names = (item.crewLeaderAssignments ?? []).filter((a) => a.teamLeaderId === leaderId).map((a) => a.crewMemberName);
  if (names.length) return { names, missing: false };
  const note = (item.crewMemberNote ?? '').trim();
  if (note) return { names: [note], missing: false };
  const noCrew = item.assignments.find((a) => a.teamLeader.id === leaderId)?.noCrewMembers;
  return { names: [], missing: !noCrew };
}

function JobLine({ item, leaderId, onOpen, prefix }: { item: ScheduleItem; leaderId: string; onOpen: (i: ScheduleItem) => void; prefix?: string }) {
  const crew = crewOf(item, leaderId);
  return (
    <button
      type="button"
      onClick={() => onOpen(item)}
      className="block w-full break-keep text-left text-[11px] leading-[1.35] text-blue-950 hover:underline"
      title={`${shortPlace(item)} ${crew.names.join(', ')}`}
    >
      {prefix ? <span className="text-slate-500">{prefix} </span> : null}
      <span className="font-semibold">{shortPlace(item)}</span>{' '}
      {crew.names.length ? <span className="text-slate-700">{crew.names.join('·')}</span> : crew.missing ? <span className="font-semibold text-rose-700">팀원없음</span> : null}
    </button>
  );
}

function CellView({ cell, leaderId, onOpen, span }: { cell: Cell; leaderId: string; onOpen: (i: ScheduleItem) => void; span?: boolean }) {
  const base = `min-w-0 rounded px-1.5 py-[3px] ${span ? 'col-span-2' : ''}`;
  if (cell.kind === 'off') return <div className={`${base} bg-slate-100 text-[11px] leading-[1.35] text-slate-400`}>휴무</div>;
  if (cell.kind === 'free') return <div className={`${base} bg-emerald-50 text-[11px] leading-[1.35] text-emerald-700`}>비어 있음</div>;
  return (
    <div className={`${base} bg-blue-50`}>
      {cell.items.map((it) => (
        <JobLine key={it.id} item={it} leaderId={leaderId} onOpen={onOpen} prefix={span ? '종일' : getScheduleTimeBucket(it) === 'other' ? '시간미정' : undefined} />
      ))}
    </div>
  );
}

export function ScheduleSlotLeaderBoard({
  stats,
  items,
  onOpen,
}: {
  stats: ScheduleStatsByDate;
  /** 그날 자사 팀장이 맡은 접수(취소·보류 제외) */
  items: ScheduleItem[];
  onOpen: (item: ScheduleItem) => void;
}) {
  // 팀장: 이름 기준(근무 표시용 이름 목록 + 실제 배정된 팀장)
  const leaders = new Map<string, { id: string; name: string }>();
  for (const it of items) for (const a of it.assignments) if (!a.teamLeader.externalCompany) leaders.set(a.teamLeader.name, { id: a.teamLeader.id, name: a.teamLeader.name });
  for (const n of [...(stats.morningWorkingNames ?? []), ...(stats.afternoonWorkingNames ?? []), ...(stats.offNames ?? [])]) if (!leaders.has(n)) leaders.set(n, { id: '', name: n });

  const am = new Set(stats.morningWorkingNames ?? []);
  const pm = new Set(stats.afternoonWorkingNames ?? []);
  const rows = [...leaders.values()].map((l) => {
    const mine = items.filter((it) => it.assignments.some((a) => a.teamLeader.name === l.name));
    const allday = mine.filter((it) => getScheduleTimeBucket(it) === 'allday');
    const morning = mine.filter((it) => ['morning', 'other'].includes(getScheduleTimeBucket(it)));
    const afternoon = mine.filter((it) => getScheduleTimeBucket(it) === 'afternoon');
    const cellOf = (list: ScheduleItem[], working: boolean): Cell => (list.length ? { kind: 'job', items: list } : working ? { kind: 'free' } : { kind: 'off' });
    return {
      ...l,
      allday,
      morning: cellOf(morning, am.has(l.name)),
      afternoon: cellOf(afternoon, pm.has(l.name)),
      busy: mine.length,
    };
  });
  // 일 있는 팀장 먼저, 그다음 빈 자리 있는 팀장, 휴무는 맨 아래
  rows.sort((a, b) => {
    const score = (r: (typeof rows)[number]) => (r.busy ? 0 : r.morning.kind === 'off' && r.afternoon.kind === 'off' ? 2 : 1);
    return score(a) - score(b) || a.name.localeCompare(b.name, 'ko');
  });

  const freeAm = stats.availableMorningMemberNames ?? [];
  const freePm = stats.availableAfternoonMemberNames ?? [];

  return (
    <div className="rounded-lg border border-slate-200 bg-white px-2 py-1.5">
      <div className="grid grid-cols-[3.4rem_minmax(0,1fr)_minmax(0,1fr)] gap-x-1 pb-0.5 text-[10px] text-slate-500">
        <span>팀장</span>
        <span className="pl-1.5">오전</span>
        <span className="pl-1.5">오후</span>
      </div>
      {rows.map((r) => (
        <div key={r.name} className="grid grid-cols-[3.4rem_minmax(0,1fr)_minmax(0,1fr)] items-start gap-x-1 gap-y-0.5 border-t border-slate-100 py-[3px]">
          <span className="truncate pt-[3px] text-[11px] font-semibold leading-[1.35] text-slate-900" title={r.name}>
            {r.name}
          </span>
          {r.allday.length ? (
            <>
              <CellView cell={{ kind: 'job', items: r.allday }} leaderId={r.id} onOpen={onOpen} span />
              {r.morning.kind === 'job' || r.afternoon.kind === 'job' ? (
                <>
                  <span />
                  {r.morning.kind === 'job' ? <CellView cell={r.morning} leaderId={r.id} onOpen={onOpen} /> : <span />}
                  {r.afternoon.kind === 'job' ? <CellView cell={r.afternoon} leaderId={r.id} onOpen={onOpen} /> : <span />}
                </>
              ) : null}
            </>
          ) : (
            <>
              <CellView cell={r.morning} leaderId={r.id} onOpen={onOpen} />
              <CellView cell={r.afternoon} leaderId={r.id} onOpen={onOpen} />
            </>
          )}
        </div>
      ))}
      <div className="mt-0.5 space-y-px border-t border-slate-200 pt-1 text-[11px] leading-[1.4]">
        <p className="break-keep">
          <span className="font-semibold text-slate-500">안 붙은 팀원 오전 ({freeAm.length}명) </span>
          <span className="text-amber-800">{freeAm.length ? freeAm.join(', ') : '없음'}</span>
        </p>
        <p className="break-keep">
          <span className="font-semibold text-slate-500">안 붙은 팀원 오후 ({freePm.length}명) </span>
          <span className="text-amber-800">{freePm.length ? freePm.join(', ') : '없음'}</span>
        </p>
      </div>
    </div>
  );
}

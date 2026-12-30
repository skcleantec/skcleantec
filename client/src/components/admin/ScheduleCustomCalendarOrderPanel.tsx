import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import type { UserCustomCalendarItem } from '../../api/userCustomCalendars';
import { customCalendarColorTokens } from '../../constants/customCalendarColors';
import { Button } from '../ui/Button';
import { toast } from '../ui/Toast';

type Group = { title: string; items: UserCustomCalendarItem[] };

export type ScheduleCustomCalendarOrderPanelProps = {
  regionCalendars: readonly UserCustomCalendarItem[];
  companyCalendars: readonly UserCustomCalendarItem[];
  partnerCalendars: readonly UserCustomCalendarItem[];
  /** 위에서부터 보일 순서대로 캘린더 id */
  onSave: (orderedIds: string[]) => Promise<void>;
  onClose: () => void;
};

function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  const next = [...list];
  const [picked] = next.splice(from, 1);
  if (picked !== undefined) next.splice(to, 0, picked);
  return next;
}

function scrollParentOf(el: HTMLElement | null): HTMLElement | null {
  let cur = el?.parentElement ?? null;
  while (cur) {
    if (/(auto|scroll)/.test(getComputedStyle(cur).overflowY) && cur.scrollHeight > cur.clientHeight) return cur;
    cur = cur.parentElement;
  }
  return null;
}

/** 맞춤 캘린더 표시 순서 바꾸기 — 손잡이를 끌거나 ▲▼ (휴대폰·PC 공용). 「저장」을 눌러야 반영 */
export function ScheduleCustomCalendarOrderPanel({
  regionCalendars,
  companyCalendars,
  partnerCalendars,
  onSave,
  onClose,
}: ScheduleCustomCalendarOrderPanelProps) {
  const [groups, setGroups] = useState<Group[]>(() =>
    [
      { title: '지역별', items: [...regionCalendars] },
      { title: '업체별', items: [...companyCalendars] },
      { title: '파트너별', items: [...partnerCalendars] },
    ].filter((g) => g.items.length > 0),
  );
  const [dragging, setDragging] = useState<{ groupIndex: number; index: number } | null>(null);
  const [saving, setSaving] = useState(false);
  const listRefs = useRef<(HTMLUListElement | null)[]>([]);

  const move = (groupIndex: number, from: number, to: number) => {
    setGroups((prev) =>
      prev.map((g, i) =>
        i !== groupIndex || from === to || to < 0 || to >= g.items.length
          ? g
          : { ...g, items: moveItem(g.items, from, to) },
      ),
    );
  };

  const handleDragMove = (e: ReactPointerEvent<HTMLElement>) => {
    if (!dragging) return;
    const { groupIndex, index: from } = dragging;
    const rows = Array.from(listRefs.current[groupIndex]?.children ?? []);
    if (rows.length === 0) return;
    // 줄 높이가 모두 같으므로, 손가락이 지나간 줄 수 = 옮겨 갈 자리
    const passed = rows.filter((row) => e.clientY > row.getBoundingClientRect().bottom).length;
    const to = Math.min(passed, rows.length - 1);
    if (to !== from) {
      move(groupIndex, from, to);
      setDragging({ groupIndex, index: to });
    }

    const box = scrollParentOf(e.currentTarget);
    if (box) {
      const r = box.getBoundingClientRect();
      if (e.clientY < r.top + 56) box.scrollBy(0, -8);
      else if (e.clientY > r.bottom - 28) box.scrollBy(0, 8);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave(groups.flatMap((g) => g.items.map((c) => c.id)));
      toast.success('캘린더 순서를 저장했습니다.');
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '캘린더 순서를 저장하지 못했습니다.');
      setSaving(false);
    }
  };

  return (
    <div>
      <div className="sticky top-0 z-10 -mx-1 mb-2 flex items-center gap-1 bg-white px-1 py-1">
        <span className="min-w-0 flex-1 truncate text-fluid-xs font-semibold text-slate-900">순서 바꾸기</span>
        <Button variant="quiet" size="sm" onClick={onClose} disabled={saving}>
          취소
        </Button>
        <Button variant="primary" size="sm" onClick={() => void handleSave()} disabled={saving}>
          {saving ? '저장 중' : '저장'}
        </Button>
      </div>
      {groups.map((group, groupIndex) => (
        <section key={group.title} className="mb-4">
          <h3 className="mb-1.5 px-1 text-fluid-2xs font-bold leading-none text-slate-500">{group.title}</h3>
          <ul
            ref={(el) => {
              listRefs.current[groupIndex] = el;
            }}
            className="space-y-1"
            role="list"
          >
            {group.items.map((cal, index) => {
              const isDragging = dragging?.groupIndex === groupIndex && dragging.index === index;
              return (
                <li
                  // 자리(번호) 기준 key — 끄는 동안 줄 요소가 옮겨지면 끌기가 끊긴다
                  key={index}
                  className={`flex min-h-[40px] items-center rounded-lg ${
                    isDragging ? 'bg-white shadow-card ring-2 ring-slate-300' : 'bg-field'
                  }`}
                >
                  <span
                    onPointerDown={(e) => {
                      if (saving || (e.pointerType === 'mouse' && e.button !== 0)) return;
                      e.preventDefault();
                      e.currentTarget.setPointerCapture(e.pointerId);
                      setDragging({ groupIndex, index });
                    }}
                    onPointerMove={handleDragMove}
                    onPointerUp={() => setDragging(null)}
                    onPointerCancel={() => setDragging(null)}
                    onLostPointerCapture={() => setDragging(null)}
                    className="flex min-w-0 flex-1 cursor-grab touch-none select-none items-center gap-2 self-stretch pl-2 active:cursor-grabbing"
                    title="끌어서 순서 바꾸기"
                  >
                    <svg width="10" height="14" viewBox="0 0 10 14" aria-hidden className="shrink-0 text-slate-400">
                      {[2.5, 7, 11.5].map((y) => (
                        <g key={y} fill="currentColor">
                          <circle cx="2.5" cy={y} r="1.2" />
                          <circle cx="7.5" cy={y} r="1.2" />
                        </g>
                      ))}
                    </svg>
                    <span
                      className={`h-2 w-2 shrink-0 rounded-full border border-black/10 ${customCalendarColorTokens(cal.colorKey).dot}`}
                    />
                    <span className="min-w-0 flex-1 truncate text-fluid-xs text-slate-700">{cal.name}</span>
                  </span>
                  {([-1, 1] as const).map((step) => (
                    <button
                      key={step}
                      type="button"
                      disabled={saving || index + step < 0 || index + step >= group.items.length}
                      onClick={() => move(groupIndex, index, index + step)}
                      aria-label={`${cal.name} ${step < 0 ? '위로' : '아래로'}`}
                      className="flex w-8 shrink-0 touch-manipulation items-center justify-center self-stretch rounded-lg text-slate-500 hover:text-slate-900 disabled:opacity-25"
                    >
                      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                        <path
                          d={step < 0 ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6'}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </button>
                  ))}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

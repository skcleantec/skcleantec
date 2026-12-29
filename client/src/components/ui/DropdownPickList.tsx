/**
 * 늘어나는 목록(팀장·그룹 등)에서 여러 개 고르기 — 드롭다운으로 골라 추가, 고른 것만 태그(× 빼기)로 보여 준다.
 * 이름 단추를 늘어놓지 않는다(project-standards 7, 표마왕 2026-12-29).
 */
export type DropdownPickOption = { id: string; label: string; hint?: string };

export function DropdownPickList(props: {
  id: string;
  label: string;
  options: readonly DropdownPickOption[];
  value: readonly string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
  /** 자동으로 들어와 뺄 수 없는 항목(예: 그룹으로 들어온 팀장) — 태그만 보여 줌 */
  locked?: ReadonlyArray<{ id: string; label: string; note?: string }>;
  emptyText?: string;
  tone?: 'sky' | 'violet';
}) {
  const { options, value, onChange, locked = [], tone = 'sky' } = props;
  const lockedIds = new Set(locked.map((l) => l.id));
  const selectable = options.filter((o) => !value.includes(o.id) && !lockedIds.has(o.id));
  const labelOf = (id: string) => options.find((o) => o.id === id)?.label ?? '(목록에 없음)';
  const tagCls =
    tone === 'violet'
      ? 'border-violet-300 bg-violet-50 text-violet-900'
      : 'border-sky-300 bg-sky-50 text-sky-900';
  return (
    <div className="space-y-1.5">
      <select
        id={props.id}
        aria-label={props.label}
        value=""
        disabled={selectable.length === 0}
        onChange={(e) => {
          const v = e.target.value;
          if (v && !value.includes(v)) onChange([...value, v]);
        }}
        className="w-full rounded border border-gray-300 bg-white px-3 py-2 text-fluid-sm disabled:bg-gray-50 disabled:text-gray-400"
      >
        <option value="">
          {selectable.length === 0 ? '더 고를 항목이 없어요' : props.placeholder ?? '골라서 추가'}
        </option>
        {selectable.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
            {o.hint ? ` · ${o.hint}` : ''}
          </option>
        ))}
      </select>
      {value.length > 0 || locked.length > 0 ? (
        <ul className="flex flex-wrap gap-1.5" aria-label={`${props.label} — 고른 항목`}>
          {locked.map((l) => (
            <li
              key={`locked-${l.id}`}
              className="inline-flex items-center gap-1 rounded-full border border-violet-200 bg-violet-100 px-2.5 py-0.5 text-fluid-xs text-violet-900"
              title={l.note}
            >
              {l.label}
              {l.note ? <span className="text-violet-600">· {l.note}</span> : null}
            </li>
          ))}
          {value.map((id) => (
            <li
              key={id}
              className={`inline-flex items-center gap-1 rounded-full border py-0.5 pl-2.5 pr-1 text-fluid-xs ${tagCls}`}
            >
              {labelOf(id)}
              <button
                type="button"
                aria-label={`${labelOf(id)} 빼기`}
                onClick={() => onChange(value.filter((x) => x !== id))}
                className="inline-flex h-5 w-5 items-center justify-center rounded-full text-gray-500 hover:bg-red-50 hover:text-red-600"
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      ) : props.emptyText ? (
        <p className="text-fluid-xs text-gray-500">{props.emptyText}</p>
      ) : null}
    </div>
  );
}

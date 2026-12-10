import { useEffect, useRef } from 'react';

/** 통화 중 한 번 눌러 넣는 자주 쓰는 전달 사항 */
const QUICK_NOTES = [
  '주차 어려움',
  '엘리베이터 없음',
  '반려동물 있음',
  '거주 중(짐 있음)',
  '곰팡이·찌든 때 심함',
  '도착 전 전화',
  '현관 비밀번호 받기',
  '아이 있음',
];

/**
 * 팀장 전달 메모 — 통화 중 팀장에게 넘길 내용을 적는 메모판.
 * 고객마다 따로 남고, 발주서를 발급하면 그 접수의 「마케터 메모」로 들어가 담당 팀장 화면에 보인다.
 * 어디서든 Alt+M 으로 바로 적을 수 있다.
 */
export function CrmLeaderMemoPad({
  value,
  onChange,
  saved,
}: {
  value: string;
  onChange: (next: string) => void;
  /** 이 고객 이름으로 기억됐는지(번호·채팅방이 잡혔는지) */
  saved: boolean;
}) {
  const areaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.code !== 'KeyM') return;
      e.preventDefault();
      const el = areaRef.current;
      if (!el) return;
      el.scrollIntoView({ block: 'nearest' });
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // 줄 수에 맞춰 칸이 늘어난다(최대 10줄)
  useEffect(() => {
    const el = areaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`;
  }, [value]);

  const addQuick = (note: string) => {
    const lines = value.split('\n').map((l) => l.trim());
    if (lines.includes(note)) return;
    const base = value.replace(/\s+$/, '');
    onChange(base ? `${base}\n${note}` : note);
    window.setTimeout(() => areaRef.current?.focus(), 0);
  };

  const lineCount = value.trim() ? value.trim().split('\n').length : 0;

  return (
    <section
      aria-label="팀장 전달 메모"
      className="rounded-xl border border-indigo-200 bg-indigo-50/60 px-2.5 py-2"
    >
      <div className="flex items-center gap-2">
        <p className="text-fluid-xs font-semibold text-indigo-950">팀장 전달 메모</p>
        {lineCount > 0 ? (
          <span className="rounded-full bg-indigo-600 px-1.5 text-fluid-2xs font-semibold tabular-nums text-white">{lineCount}</span>
        ) : null}
        <kbd className="ml-auto rounded border border-indigo-200 bg-white px-1 text-fluid-2xs text-indigo-700" title="어느 칸에 있든 Alt+M 을 누르면 여기로 와요">
          Alt+M
        </kbd>
      </div>
      <textarea
        ref={areaRef}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        rows={2}
        placeholder="통화하며 팀장님께 알릴 내용을 적어 주세요 (예: 오전 9시 전 도착 불가, 베란다 곰팡이 사진 받음)"
        className="mt-1.5 w-full resize-none rounded-lg border border-indigo-200 bg-white px-2.5 py-1.5 text-fluid-sm leading-relaxed shadow-sm focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-200"
      />
      <div className="mt-1 flex flex-wrap gap-1">
        {QUICK_NOTES.map((note) => {
          const on = value.split('\n').some((l) => l.trim() === note);
          return (
            <button
              key={note}
              type="button"
              onClick={() => addQuick(note)}
              disabled={on}
              className={`rounded-full border px-2 py-0.5 text-fluid-2xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300 ${
                on
                  ? 'border-indigo-300 bg-indigo-100 text-indigo-500'
                  : 'border-indigo-200 bg-white text-indigo-800 hover:bg-indigo-100'
              }`}
            >
              {on ? '✓ ' : '+ '}
              {note}
            </button>
          );
        })}
      </div>
      <p className="mt-1 text-fluid-2xs leading-snug text-indigo-900/70">
        {saved ? '이 고객 메모로 자동 저장돼요 · ' : '번호나 채팅방이 잡히면 이 고객 메모로 저장돼요 · '}
        발주서를 발급하면 담당 팀장 화면 「마케터 메모」에 들어가요
      </p>
    </section>
  );
}

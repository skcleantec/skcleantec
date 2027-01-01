import { useEffect, useRef, useState } from 'react';
import { Button } from '../ui/Button';

/** 휴대폰 접수 목록 — 등록 단추 3개를 「+ 등록」 하나로 모은 메뉴 */
export function InquiryRegisterMenu({
  onAi,
  onManual,
  onGeneral,
  className = '',
}: {
  onAi: () => void;
  onManual: () => void;
  onGeneral: () => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const items = [
    { label: '일반 등록', hint: '부재·보류·입금 대기', run: onGeneral },
    { label: '수동접수', hint: '접수 내용 직접 입력', run: onManual },
    { label: 'AI 빠른등록', hint: '글을 붙여 넣어 채우기', run: onAi },
  ];
  return (
    <div ref={ref} className={`relative ${className}`}>
      <Button size="md" variant="primary" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        + 등록
      </Button>
      {open ? (
        <div role="menu" aria-label="등록 방법" className="absolute right-0 top-full z-[60] mt-2 w-56 overflow-hidden rounded-xl border-2 border-easy-navy bg-white shadow-lg">
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              className="flex min-h-11 w-full items-center justify-between gap-2 border-b border-slate-200 px-3 text-left last:border-b-0 hover:bg-slate-50 focus-visible:bg-slate-100 focus-visible:outline-none"
              onClick={() => {
                setOpen(false);
                item.run();
              }}
            >
              <span className="shrink-0 text-fluid-sm font-bold text-slate-900">{item.label}</span>
              <span className="truncate text-fluid-2xs text-slate-500">{item.hint}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

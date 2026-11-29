import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/** PC는 가운데 네모 창, 폰은 아래에서 올라오는 창 */
export function NoticeSheet({
  title,
  onClose,
  children,
  labelledBy,
  widthClass = 'md:w-[400px]',
  zIndex = 1100,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  labelledBy: string;
  widthClass?: string;
  zIndex?: number;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return createPortal(
    <div
      className="fixed inset-0 flex items-end justify-center bg-slate-900/50 md:items-center"
      style={{ zIndex }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        className={`max-h-[86vh] w-full overflow-y-auto rounded-t-2xl bg-white p-4 shadow-2xl md:rounded-2xl md:p-5 ${widthClass}`}
        style={{ paddingBottom: 'max(16px, env(safe-area-inset-bottom, 0px))' }}
      >
        <h3 id={labelledBy} className="text-[16px] font-extrabold text-slate-900">
          {title}
        </h3>
        {children}
      </div>
    </div>,
    document.body,
  );
}

/** 결과 알림처럼 폰에서도 화면 가운데 뜨는 작은 창 */
export function NoticeCenterDialog({
  onClose,
  children,
  labelledBy,
  zIndex = 1150,
}: {
  onClose: () => void;
  children: ReactNode;
  labelledBy: string;
  zIndex?: number;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return createPortal(
    <div
      className="fixed inset-0 flex items-center justify-center bg-slate-900/50 p-4"
      style={{ zIndex }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        className="max-h-[86vh] w-full max-w-[380px] overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl"
      >
        {children}
      </div>
    </div>,
    document.body,
  );
}

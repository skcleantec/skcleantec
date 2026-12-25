import { useEffect } from 'react';
import { createPortal } from 'react-dom';

/**
 * 고객 발주서 — 빠진 내용·확인할 점을 지금 보고 있는 화면 가운데에 띄우는 알림 창.
 * 화면 위·아래의 작은 글씨는 놓치기 쉬워서, 고객이 눌러야 닫히는 창으로 알려 준다.
 */
export function OrderFormNoticePopup({
  message,
  title = '확인해 주세요',
  confirmLabel = '확인',
  onClose,
}: {
  /** 보여 줄 내용 — 줄바꿈으로 여러 항목을 나눌 수 있다. null 이면 창을 띄우지 않는다 */
  message: string | null;
  title?: string;
  confirmLabel?: string;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!message) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [message, onClose]);

  if (!message) return null;
  const lines = message
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  return createPortal(
    <div
      className="fixed inset-0 z-[1200] flex items-center justify-center bg-black/50 px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-[max(1.25rem,env(safe-area-inset-top))] backdrop-blur-[2px] animate-[fadeIn_150ms_ease-out]"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="order-notice-popup-title"
      aria-describedby="order-notice-popup-desc"
    >
      <div className="max-h-full w-full max-w-sm overflow-y-auto overscroll-y-contain rounded-2xl bg-white shadow-2xl ring-1 ring-black/5 animate-[popIn_180ms_cubic-bezier(0.2,0.7,0.2,1.2)]">
        <div className="flex flex-col items-center px-6 pb-5 pt-7 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-amber-50 ring-8 ring-amber-50/60" aria-hidden>
            <svg
              className="h-7 w-7 text-amber-500"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M12 9v4" />
              <path d="M12 17h.01" />
              <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" />
            </svg>
          </div>
          <h2 id="order-notice-popup-title" className="mt-4 text-base font-semibold tracking-tight text-gray-900">
            {title}
          </h2>
          <div
            id="order-notice-popup-desc"
            className="mt-2 w-full space-y-1.5 break-keep text-[15px] leading-relaxed text-gray-700"
          >
            {lines.map((line, index) => (
              <p key={`${index}-${line.slice(0, 16)}`} className="break-words">
                {line}
              </p>
            ))}
          </div>
        </div>
        <div className="border-t border-gray-100 bg-gray-50/60 px-4 py-3">
          <button
            type="button"
            onClick={onClose}
            autoFocus
            className="min-h-12 w-full rounded-xl bg-gray-900 px-4 py-3 text-fluid-sm font-semibold text-white shadow-sm transition hover:bg-gray-800 active:scale-[0.99]"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

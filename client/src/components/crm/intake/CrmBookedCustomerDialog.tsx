import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import type { OrderFollowupBooking } from '../../../api/orderFollowups';
import { FollowupBookingNote } from '../../order-followup/FollowupBookingNote';

/**
 * 부재·보류에 저장하려는 고객이 이미 서비스 접수(발주서 작성·예약 등)에 있을 때 — 그래도 저장할지 묻는다.
 * 그냥 저장하면 「이미 예약했는데 왜 또 전화하냐」는 일이 생기므로 기본은 저장하지 않는 쪽.
 */
export function CrmBookedCustomerDialog({
  booking,
  customerLabel,
  busy,
  onSaveAnyway,
  onClose,
}: {
  booking: OrderFollowupBooking;
  customerLabel: string;
  busy: boolean;
  onSaveAnyway: () => void;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const sure = booking.level === 'booked' || booking.level === 'otherBrand';
  const title = sure ? '이미 서비스 접수에 있는 고객이에요' : '서비스 접수에 같은 고객이 있는 것 같아요';
  const lead =
    booking.level === 'otherBrand'
      ? `「${customerLabel}」은(는) ${booking.operatingCompanyName ?? '다른 브랜드'}로 이미 접수돼 있어요.`
      : sure
        ? `「${customerLabel}」은(는) 이미 서비스 접수에 있어요. 부재·보류에 또 저장하면 마케터가 다시 전화할 수 있어요.`
        : `「${customerLabel}」과 비슷한 고객이 서비스 접수에 있어요. 같은 고객인지 확인해 주세요.`;

  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="중복 고객 확인">
      <button type="button" aria-label="닫기" onClick={onClose} className="absolute inset-0 cursor-default bg-slate-900/40" />
      <div className="relative flex w-[min(440px,100%)] flex-col rounded-2xl bg-white shadow-2xl">
        <div className="border-b border-slate-200 px-4 py-3">
          <p className="text-fluid-sm font-bold text-slate-900">{title}</p>
          <p className="mt-1 text-fluid-2xs leading-relaxed text-slate-600">{lead}</p>
        </div>
        <div className="px-4 py-3">
          <FollowupBookingNote booking={booking} variant="banner" />
          <p className="mt-2 text-fluid-2xs leading-relaxed text-slate-500">그래도 부재·보류에 저장할까요?</p>
        </div>
        <div className="flex items-center justify-end gap-2 border-t border-slate-200 px-4 py-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={onSaveAnyway}
            className="inline-flex h-8 items-center rounded-lg border border-slate-300 bg-white px-2.5 text-fluid-2xs font-semibold text-slate-800 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300 disabled:opacity-50"
          >
            그래도 저장
          </button>
          <button
            type="button"
            autoFocus
            disabled={busy}
            onClick={onClose}
            className="inline-flex h-8 items-center rounded-lg bg-slate-900 px-3 text-fluid-2xs font-semibold text-white hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 disabled:opacity-50"
          >
            저장 안 함
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

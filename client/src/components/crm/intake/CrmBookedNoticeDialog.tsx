import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import type { TelecrmCustomerLookupDto } from '../../../api/telecrm';
import { INQUIRY_STATUS_LABELS } from '../../inquiries/inquiriesUiParts';
import { formatDateCompactWithWeekday } from '../../../utils/dateFormat';

/** 같은 브랜드에서 「이미 예약한 고객」으로 보는 접수 상태 */
const BOOKED_STATUSES = new Set([
  'DEPOSIT_PENDING',
  'DEPOSIT_COMPLETED',
  'ORDER_FORM_PENDING',
  'RECEIVED',
  'ASSIGNED',
  'IN_PROGRESS',
  'ON_HOLD',
  'CS_PROCESSING',
]);

export type CrmBookedNotice = {
  /** sure: 같은 브랜드에 살아 있는 접수가 있음 / maybe: 선접수(대기)만 있거나 비슷한 고객이 접수에 있음 */
  level: 'sure' | 'maybe';
  customerLabel: string;
  inquiryId: string | null;
  statusLabel: string;
  preferredDate: string | null;
  preferredTime: string | null;
  createdAt: string | null;
  address: string | null;
  /** 부재·보류 쪽 판정에서 온 경우 그 접수번호 */
  inquiryNumber: string | null;
};

/** 고객 조회 결과에서 「이미 예약한 고객」인지 판단. 없으면 null */
export function detectCrmBookedNotice(data: TelecrmCustomerLookupDto | null | undefined): CrmBookedNotice | null {
  if (!data || data.match !== 'existing') return null;
  const customerLabel = data.customer.name?.trim() || data.customer.nickname?.trim() || data.customer.phone || '이 고객';
  const live = (data.inquiries ?? [])
    .filter((q) => BOOKED_STATUSES.has(q.status))
    .sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
  if (live[0]) {
    const q = live[0];
    return {
      level: 'sure',
      customerLabel,
      inquiryId: q.id,
      statusLabel: INQUIRY_STATUS_LABELS[q.status] ?? q.status,
      preferredDate: q.preferredDate,
      preferredTime: q.preferredTime,
      createdAt: q.createdAt,
      address: q.address || null,
      inquiryNumber: null,
    };
  }
  // 부재·보류 줄에 붙은 예약 판정(번호가 달라도 이름·주소·구조로 잡힌 것)
  const judged = (data.followups ?? [])
    .map((f) => (f as { booking?: { level?: string; inquiryId?: string; inquiryNumber?: string | null; status?: string | null; preferredDate?: string | null } | null }).booking)
    .filter((b): b is NonNullable<typeof b> => Boolean(b && (b.level === 'booked' || b.level === 'suspect')));
  const booked = judged.find((b) => b.level === 'booked') ?? judged[0];
  if (booked) {
    return {
      level: booked.level === 'booked' ? 'sure' : 'maybe',
      customerLabel,
      inquiryId: booked.inquiryId ?? null,
      statusLabel: booked.status ? (INQUIRY_STATUS_LABELS[booked.status] ?? booked.status) : '접수',
      preferredDate: booked.preferredDate ?? null,
      preferredTime: null,
      createdAt: null,
      address: null,
      inquiryNumber: booked.inquiryNumber ?? null,
    };
  }
  const pending = (data.inquiries ?? []).find((q) => q.status === 'PENDING');
  if (pending) {
    return {
      level: 'maybe',
      customerLabel,
      inquiryId: pending.id,
      statusLabel: INQUIRY_STATUS_LABELS.PENDING,
      preferredDate: pending.preferredDate,
      preferredTime: pending.preferredTime,
      createdAt: pending.createdAt,
      address: pending.address || null,
      inquiryNumber: null,
    };
  }
  return null;
}

function fmtDate(iso: string | null): string {
  if (!iso) return '—';
  try {
    return formatDateCompactWithWeekday(iso);
  } catch {
    return iso.slice(0, 10);
  }
}

/**
 * 숨고·미소 방에 들어가 고객이 채워진 직후 — 이미 서비스 접수에 있는 고객이면 먼저 알린다.
 * 마케터가 「이미 예약했는데 왜 또 전화하냐」는 소리를 듣지 않게.
 */
export function CrmBookedNoticeDialog({
  notice,
  onOpenInquiry,
  onClose,
}: {
  notice: CrmBookedNotice;
  onOpenInquiry: (inquiryId: string) => void;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const sure = notice.level === 'sure';
  const title = sure ? '이미 예약완료된 고객이에요' : '이미 접수된 고객일 수 있어요';
  const lead = sure
    ? `「${notice.customerLabel}」은(는) 서비스 접수에 있어요. 다시 상담하거나 부재·보류로 저장하지 마세요.`
    : `「${notice.customerLabel}」과 같은 고객이 서비스 접수에 있는 것 같아요. 같은 고객인지 확인해 주세요.`;
  const when = [notice.preferredDate ? fmtDate(notice.preferredDate) : null, notice.preferredTime?.trim() || null].filter(Boolean).join(' ');

  return createPortal(
    <div className="fixed inset-0 z-[230] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="예약 고객 안내">
      <button type="button" aria-label="닫기" onClick={onClose} className="absolute inset-0 cursor-default bg-slate-900/45" />
      <div className="relative w-[min(420px,100%)] overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className={`px-5 pt-5 pb-4 text-center ${sure ? 'bg-rose-50' : 'bg-amber-50'}`}>
          <div className={`mx-auto flex h-11 w-11 items-center justify-center rounded-full ${sure ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-800'}`}>
            <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <path d="M12 9v4m0 4h.01M10.3 3.9 2.6 17a2 2 0 0 0 1.7 3h15.4a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
            </svg>
          </div>
          <p className={`mt-2 text-fluid-base font-bold ${sure ? 'text-rose-900' : 'text-amber-900'}`}>{title}</p>
          <p className="mt-1 text-fluid-2xs leading-relaxed text-slate-700">{lead}</p>
        </div>
        <dl className="grid grid-cols-[72px_1fr] gap-x-3 gap-y-1.5 px-5 py-3 text-fluid-xs">
          <dt className="text-slate-500">접수 상태</dt>
          <dd className="font-semibold text-slate-900">
            {notice.statusLabel}
            {notice.inquiryNumber ? <span className="ml-1 font-normal text-slate-500">· {notice.inquiryNumber}</span> : null}
          </dd>
          <dt className="text-slate-500">청소일</dt>
          <dd className="text-slate-800">{when || '—'}</dd>
          {notice.address ? (
            <>
              <dt className="text-slate-500">주소</dt>
              <dd className="truncate text-slate-800" title={notice.address}>
                {notice.address}
              </dd>
            </>
          ) : null}
          {notice.createdAt ? (
            <>
              <dt className="text-slate-500">접수일</dt>
              <dd className="text-slate-800">{fmtDate(notice.createdAt)}</dd>
            </>
          ) : null}
        </dl>
        <div className="flex gap-2 border-t border-slate-200 px-5 py-3">
          {notice.inquiryId ? (
            <button
              type="button"
              onClick={() => {
                onOpenInquiry(notice.inquiryId as string);
                onClose();
              }}
              className="inline-flex h-9 flex-1 items-center justify-center rounded-lg border border-slate-300 bg-white text-fluid-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              접수 보기
            </button>
          ) : null}
          <button
            type="button"
            autoFocus
            onClick={onClose}
            className={`inline-flex h-9 flex-1 items-center justify-center rounded-lg text-fluid-xs font-semibold text-white ${sure ? 'bg-rose-600 hover:bg-rose-700' : 'bg-amber-600 hover:bg-amber-700'}`}
          >
            확인
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

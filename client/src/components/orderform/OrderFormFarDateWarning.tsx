import { createPortal } from 'react-dom';
import { kstTodayYmd, parseKstYmdParts, weekdayKoFromYmd } from '../../utils/dateFormat';

/** 오늘부터 이 개월 수 이상 먼 희망일이면 고객에게 한 번 더 확인받는다 */
export const ORDER_FORM_FAR_DATE_MONTHS = 3;

function ymd(year: number, month1to12: number, day: number): string {
  return `${year}-${String(month1to12).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** 오늘(한국 날짜)에서 달력으로 N개월 뒤 날짜 — 그 달에 같은 날이 없으면 말일 */
export function orderFormFarDateThresholdYmd(todayYmd: string = kstTodayYmd()): string {
  const parts = parseKstYmdParts(todayYmd);
  if (!parts) return '';
  const monthIndex = parts.month - 1 + ORDER_FORM_FAR_DATE_MONTHS;
  const year = parts.year + Math.floor(monthIndex / 12);
  const month = (monthIndex % 12) + 1;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return ymd(year, month, Math.min(parts.day, lastDay));
}

/** 희망일이 오늘부터 3개월 이상 먼 날짜인지 */
export function isOrderFormFarDate(dateYmd: string, todayYmd: string = kstTodayYmd()): boolean {
  const threshold = orderFormFarDateThresholdYmd(todayYmd);
  return Boolean(dateYmd && threshold && dateYmd >= threshold);
}

function daysBetween(fromYmd: string, toYmd: string): number | null {
  const a = parseKstYmdParts(fromYmd);
  const b = parseKstYmdParts(toYmd);
  if (!a || !b) return null;
  const ms = Date.UTC(b.year, b.month - 1, b.day) - Date.UTC(a.year, a.month - 1, a.day);
  return Math.round(ms / 86_400_000);
}

function longDateLabel(dateYmd: string): string {
  const parts = parseKstYmdParts(dateYmd);
  if (!parts) return dateYmd;
  return `${parts.year}년 ${parts.month}월 ${parts.day}일 (${weekdayKoFromYmd(parts.year, parts.month, parts.day)})`;
}

/**
 * 고객 발주서 — 희망일을 3개월 이상 먼 날짜로 골랐을 때 뜨는 확인 창.
 * 「날짜 다시 고르기」가 기본 단추이고, 「네, 이 날짜가 맞아요」를 눌러야 그 날짜가 들어간다.
 */
export function OrderFormFarDateWarning({
  dateYmd,
  onConfirm,
  onRepick,
}: {
  dateYmd: string | null;
  onConfirm: () => void;
  onRepick: () => void;
}) {
  if (!dateYmd) return null;
  const days = daysBetween(kstTodayYmd(), dateYmd);
  return createPortal(
    <div
      className="fixed inset-0 z-[1100] flex items-center justify-center bg-black/50 px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-[max(1.25rem,env(safe-area-inset-top))] backdrop-blur-[2px] animate-[fadeIn_150ms_ease-out]"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="order-far-date-title"
      aria-describedby="order-far-date-desc"
    >
      <div className="max-h-full w-full max-w-sm overflow-y-auto overscroll-y-contain rounded-2xl bg-white shadow-2xl ring-1 ring-black/5 animate-[popIn_180ms_cubic-bezier(0.2,0.7,0.2,1.2)]">
        <div className="flex flex-col items-center gap-3 px-5 pb-4 pt-6 text-center">
          <div className="flex h-[52px] w-[52px] items-center justify-center rounded-2xl bg-red-50" aria-hidden>
            <svg
              className="h-7 w-7 text-red-700"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M12 9v4" />
              <path d="M12 17h.01" />
              <path d="M10.3 3.9 2.6 17.2A2 2 0 0 0 4.3 20h15.4a2 2 0 0 0 1.7-2.8L13.7 3.9a2 2 0 0 0-3.4 0Z" />
            </svg>
          </div>
          <h2 id="order-far-date-title" className="text-lg font-bold leading-snug text-gray-900">
            이 날짜가 맞으신가요?
          </h2>
          <p className="break-keep text-fluid-sm leading-relaxed text-gray-600">
            희망일이 오늘부터 {ORDER_FORM_FAR_DATE_MONTHS}개월 넘게 남았어요.
          </p>
        </div>

        <div className="mx-5 flex flex-col items-center gap-1 rounded-xl border border-gray-200 bg-gray-50 px-3.5 py-3">
          <span className="text-fluid-xs text-gray-500">선택하신 날짜</span>
          <span className="text-xl font-bold tabular-nums tracking-tight text-gray-900">{longDateLabel(dateYmd)}</span>
          {days != null && days > 0 ? (
            <span className="text-fluid-xs font-semibold text-red-700">오늘부터 {days}일 뒤</span>
          ) : null}
        </div>

        <p
          id="order-far-date-desc"
          className="mx-5 mt-3 break-keep rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-center text-fluid-sm leading-relaxed text-red-900 [text-wrap:balance]"
        >
          날짜를 잘못 적으면 <b>책임은 전적으로 고객님께</b> 있고, 변경·취소 때 <b>위약금이 발생</b>합니다.
        </p>

        <div className="flex flex-col gap-2 px-5 pb-5 pt-4">
          <button
            type="button"
            onClick={onRepick}
            autoFocus
            className="h-[50px] w-full rounded-xl bg-gray-900 text-fluid-base font-bold text-white transition hover:bg-gray-800 active:scale-[0.99]"
          >
            날짜 다시 고르기
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="h-[50px] w-full rounded-xl border border-gray-300 bg-white text-fluid-base font-semibold text-gray-900 transition hover:bg-gray-50 active:scale-[0.99]"
          >
            네, 이 날짜가 맞아요
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

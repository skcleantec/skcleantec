import type { OrderFollowupItem } from '../../api/orderFollowups';
import { CrmHoverTextPreview } from '../crm/CrmHoverTextPreview';
import {
  ORDER_FOLLOWUP_STATUS_LABEL,
  type OrderFollowupStatus,
} from '../../constants/orderFollowupStatus';
import { formatDateCompactWithWeekday } from '../../utils/dateFormat';

export function displayFollowupPhone(phone: string | null | undefined): string {
  const t = phone?.trim() ?? '';
  return t ? t : '—';
}

export function followupLeadSourceLabel(row: OrderFollowupItem): string {
  const fromInquiry = row.inquiry?.source?.trim();
  if (fromInquiry) return fromInquiry;
  const direct = row.leadSource?.trim();
  return direct || '—';
}

function statusToneClass(status: OrderFollowupStatus): string {
  return status === 'FULFILLED'
    ? 'bg-emerald-50 text-emerald-900 border border-emerald-200'
    : status === 'RESERVED'
      ? 'bg-blue-50 text-blue-900 border border-blue-200'
      : status === 'REQUESTED'
        ? 'bg-sky-50 text-sky-950 border border-sky-200'
        : status === 'CHAT'
          ? 'bg-violet-600 text-white border border-violet-700'
        : status === 'CONSULT_DONE'
          ? 'bg-teal-600 text-white border border-teal-700'
        : status === 'ON_HOLD'
          ? 'bg-amber-50 text-amber-950 border border-amber-200'
          : status === 'DEPOSIT_PENDING'
            ? 'bg-orange-50 text-orange-900 border border-orange-200'
            : 'bg-gray-100 text-gray-800 border border-gray-200';
}

/** 칸이 좁아져도 줄바꿈하지 않고 칸 폭 안에서 줄어든다(글자는 말줄임) */
const STATUS_BADGE_BASE =
  'inline-flex max-w-full min-w-0 items-center whitespace-nowrap rounded-md px-1.5 py-0.5 text-fluid-2xs font-semibold leading-tight tabular-nums';

/** 채팅·상담완료는 아이콘을 붙여 한눈에 구분 */
export function FollowupStatusIcon({ status }: { status: OrderFollowupStatus }) {
  if (status === 'CHAT') {
    return (
      <svg aria-hidden viewBox="0 0 16 16" className="mr-0.5 h-3 w-3 shrink-0" fill="currentColor">
        <path d="M8 1.5c-3.6 0-6.5 2.4-6.5 5.4 0 1.7.9 3.2 2.4 4.2l-.6 2.6 2.9-1.6c.6.1 1.2.2 1.8.2 3.6 0 6.5-2.4 6.5-5.4S11.6 1.5 8 1.5Z" />
      </svg>
    );
  }
  if (status === 'CONSULT_DONE') {
    return (
      <svg aria-hidden viewBox="0 0 16 16" className="mr-0.5 h-3 w-3 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 8.5l3.2 3L13 4.5" />
      </svg>
    );
  }
  return null;
}

export function FollowupStatusBadge({ status }: { status: OrderFollowupStatus }) {
  return (
    <span className={`${STATUS_BADGE_BASE} ${statusToneClass(status)}`}>
      <FollowupStatusIcon status={status} />
      <span className="min-w-0 truncate">{ORDER_FOLLOWUP_STATUS_LABEL[status] ?? status}</span>
    </span>
  );
}

export function FollowupStatusBadgeWithMemo({
  row,
  onOpenMemo,
}: {
  row: OrderFollowupItem;
  onOpenMemo?: (row: OrderFollowupItem) => void;
}) {
  const memo = row.memo?.trim();
  if (!memo || !onOpenMemo) {
    return <FollowupStatusBadge status={row.status} />;
  }
  const preview = memo.length > 140 ? `${memo.slice(0, 140)}…` : memo;
  return (
    <span className="relative group inline-flex max-w-full min-w-0">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onOpenMemo(row);
        }}
        aria-label={`${ORDER_FOLLOWUP_STATUS_LABEL[row.status]} · 메모 보기`}
        className={`${STATUS_BADGE_BASE} ${statusToneClass(
          row.status,
        )} cursor-pointer pr-1.5 ring-offset-1 hover:brightness-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-gray-400`}
      >
        <FollowupStatusIcon status={row.status} />
        <span className="min-w-0 truncate">{ORDER_FOLLOWUP_STATUS_LABEL[row.status]}</span>
        <svg
          className="ml-0.5 h-3 w-3 shrink-0 opacity-70"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden
        >
          <path d="M4 5h16v11H7l-3 3V5z" />
        </svg>
      </button>
      <span className="pointer-events-none absolute right-0 left-auto top-full z-30 mt-1 hidden w-64 max-w-[min(18rem,80vw)] whitespace-pre-wrap break-all rounded-md border border-gray-200 bg-white px-3 py-2 text-left text-[12px] leading-5 text-gray-700 shadow-lg group-hover:block">
        <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-gray-400">
          메모
        </span>
        {preview}
      </span>
    </span>
  );
}

export function FollowupMemoCell({
  row,
  onOpenMemo,
}: {
  row: OrderFollowupItem;
  onOpenMemo?: (row: OrderFollowupItem) => void;
}) {
  const memo = row.memo?.trim();
  if (!memo) {
    return <span className="text-slate-300">—</span>;
  }
  const short = memo.length > 56 ? `${memo.slice(0, 56)}…` : memo;
  if (!onOpenMemo) {
    return <span className="block truncate text-[12px] text-slate-700">{short}</span>;
  }
  return (
    <CrmHoverTextPreview text={memo} label="메모 · 숨고 요청·견적">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onOpenMemo(row);
        }}
        className="mx-auto block max-w-full truncate text-[12px] text-slate-700 hover:text-sky-800"
      >
        {short}
      </button>
    </CrmHoverTextPreview>
  );
}

export function followupRowGoldClass(goldDb: boolean, selected: boolean): string {
  if (selected) return 'bg-amber-50 ring-1 ring-inset ring-amber-300';
  if (goldDb) return 'bg-amber-50/40 border-l-[3px] border-l-amber-500';
  return 'hover:bg-slate-50/80';
}

export { formatDateCompactWithWeekday };

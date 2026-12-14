import { Fragment, useState } from 'react';
import type { OrderFollowupItem } from '../../api/orderFollowups';
import { FollowupHotMarkPopover } from '../crm/followup/FollowupHotMarkPopover';
import { HotStarButton } from '../ui/FollowupHotMarkUi';
import { formatHotWhen, hotReasonLabel, isHotOverdue } from '../../utils/orderFollowupHotMark';
import {
  displayFollowupPhone,
  FollowupMemoCell,
  FollowupStatusBadgeWithMemo,
  followupRowGoldClass,
  followupLeadSourceLabel,
  formatDateCompactWithWeekday,
} from './followupListDisplay';
import { SafePhoneExpiryBadge } from './SafePhoneExpiryBadge';
import { OtherBrandsNote } from './OtherBrandsNote';
import { FollowupBookingNote } from './FollowupBookingNote';

/** 부재·보류 목록 — 관리 표와 동일 열 (작업 열 제외) */
export function FollowupListTable({
  items,
  selectedId,
  onSelect,
  onOpenMemo,
  hotToken,
  hotEditable = true,
  onHotChanged,
  brandNameById,
}: {
  items: OrderFollowupItem[];
  selectedId?: string | null;
  onSelect: (row: OrderFollowupItem) => void;
  onOpenMemo?: (row: OrderFollowupItem) => void;
  hotToken?: string | null;
  hotEditable?: boolean;
  onHotChanged?: () => void;
  /** 브랜드가 2개 이상일 때만 넘긴다 — 줄마다 브랜드 이름표 */
  brandNameById?: Record<string, string>;
}) {
  const [hotAnchor, setHotAnchor] = useState<{ id: string; rect: DOMRect } | null>(null);
  const hotRow = hotAnchor ? items.find((row) => row.id === hotAnchor.id) ?? null : null;
  return (
    <div className="overflow-x-auto overscroll-x-contain" style={{ WebkitOverflowScrolling: 'touch' }}>
      <table className="w-full min-w-[780px] border-collapse text-center text-[12px] table-fixed">
        <colgroup>
          <col style={{ width: '12%' }} />
          <col style={{ width: '10%' }} />
          <col style={{ width: '8%' }} />
          <col style={{ width: '10%' }} />
          <col style={{ width: '6%' }} />
          <col style={{ width: '8%' }} />
          <col style={{ width: '9%' }} />
          <col style={{ width: '9%' }} />
          <col style={{ width: '28%' }} />
        </colgroup>
        <thead>
          <tr className="border-b border-slate-200/60 bg-slate-50/80">
            <th className="py-2 px-1.5 font-semibold text-slate-500">고객</th>
            <th className="py-2 px-1.5 font-semibold text-slate-500">연락처</th>
            <th className="py-2 px-1.5 font-semibold text-slate-500">유입</th>
            <th className="py-2 px-1.5 font-semibold text-slate-500">상태</th>
            <th className="py-2 px-1.5 font-semibold text-slate-500">부재</th>
            <th className="py-2 px-1.5 font-semibold text-slate-500">담당</th>
            <th className="py-2 px-1.5 font-semibold text-slate-500">등록일</th>
            <th className="py-2 px-1.5 font-semibold text-slate-500">희망일</th>
            <th className="py-2 px-1.5 font-semibold text-slate-500">메모</th>
          </tr>
        </thead>
        <tbody>
          {items.map((row) => {
            const selected = row.id === selectedId;
            const rowClass = `cursor-pointer border-b border-slate-100/80 transition-colors ${followupRowGoldClass(row.goldDb, selected)}`;
            return (
              <Fragment key={row.id}>
              <tr
                role="button"
                tabIndex={0}
                onClick={() => onSelect(row)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelect(row);
                  }
                }}
                className={rowClass}
              >
                <td className="py-2 px-1.5 font-medium text-slate-900">
                  <div className="flex min-w-0 items-center justify-center gap-0.5">
                    {hotToken ? (
                      <HotStarButton
                        marked={Boolean(row.myHotMark)}
                        onClick={(event) => {
                          event.stopPropagation();
                          if (!hotEditable) return;
                          const rect = event.currentTarget.getBoundingClientRect();
                          setHotAnchor((prev) => (prev?.id === row.id ? null : { id: row.id, rect }));
                        }}
                      />
                    ) : null}
                    <span className="min-w-0 truncate font-semibold">{row.customerName}</span>
                  </div>
                  {!row.myHotMark && row.nickname?.trim() ? (
                    <span className="block truncate text-[11px] font-normal text-slate-500">{row.nickname}</span>
                  ) : null}
                </td>
                <td className="py-2 px-1.5 tabular-nums text-slate-800 font-medium">
                  <span className={`block truncate ${row.booking?.level === 'booked' ? 'text-slate-400 line-through' : ''}`}>
                    {displayFollowupPhone(row.customerPhone)}
                  </span>
                  <FollowupBookingNote booking={row.booking} className="mt-0.5" />
                  <SafePhoneExpiryBadge
                    phones={[row.customerPhone, row.customerPhone2]}
                    createdAt={row.createdAt}
                    className="mt-0.5"
                  />
                  <OtherBrandsNote otherBrands={row.otherBrands} className="mt-0.5" />
                </td>
                <td className="py-2 px-1.5 text-slate-700" title={followupLeadSourceLabel(row)}>
                  <span className="block truncate">{followupLeadSourceLabel(row)}</span>
                  {brandNameById && row.operatingCompanyId && brandNameById[row.operatingCompanyId] ? (
                    <span className="mt-0.5 inline-block max-w-full truncate rounded border border-indigo-200 bg-indigo-50 px-1 text-[10px] font-semibold text-indigo-700">
                      {brandNameById[row.operatingCompanyId]}
                    </span>
                  ) : null}
                </td>
                <td className="py-2 px-1.5">
                  <FollowupStatusBadgeWithMemo row={row} onOpenMemo={onOpenMemo} />
                </td>
                <td className="py-2 px-1.5 tabular-nums text-slate-800 font-medium">{row.deferCount}</td>
                <td className="py-2 px-1.5 text-slate-700 truncate font-medium">
                  {row.handledBy?.name ?? '—'}
                </td>
                <td
                  className="py-2 px-1.5 text-slate-500 tabular-nums truncate"
                  title={formatDateCompactWithWeekday(row.createdAt)}
                >
                  {formatDateCompactWithWeekday(row.createdAt)}
                </td>
                <td
                  className="py-2 px-1.5 text-slate-500 tabular-nums truncate"
                  title={
                    row.preferredMoveInCleaningDate
                      ? formatDateCompactWithWeekday(row.preferredMoveInCleaningDate)
                      : ''
                  }
                >
                  {row.preferredMoveInCleaningDate
                    ? formatDateCompactWithWeekday(row.preferredMoveInCleaningDate)
                    : '—'}
                </td>
                <td className="py-2 px-1.5 max-w-0">
                  <FollowupMemoCell row={row} onOpenMemo={onOpenMemo} />
                </td>
              </tr>
              {row.myHotMark ? (
                <tr className={rowClass} onClick={() => onSelect(row)}>
                  <td colSpan={9} className="px-2 pb-2 pt-0 text-left">
                    <p className="whitespace-normal break-words text-fluid-2xs font-normal leading-snug text-slate-600">
                      {hotReasonLabel(row.myHotMark.reason)}
                      {formatHotWhen(row.myHotMark.nextContactAt)
                        ? ` · ${formatHotWhen(row.myHotMark.nextContactAt)}`
                        : ''}
                      {isHotOverdue(row.myHotMark.nextContactAt) ? (
                        <span className="ml-1 inline-flex rounded-full bg-[#fdecea] px-1.5 text-[#b42318]">늦음</span>
                      ) : null}
                    </p>
                  </td>
                </tr>
              ) : null}
              </Fragment>
            );
          })}
        </tbody>
      </table>
      {hotToken && hotAnchor && hotRow ? (
        <FollowupHotMarkPopover
          token={hotToken}
          followupId={hotRow.id}
          current={hotRow.myHotMark ?? null}
          anchor={hotAnchor.rect}
          onClose={() => setHotAnchor(null)}
          onSaved={() => onHotChanged?.()}
        />
      ) : null}
    </div>
  );
}

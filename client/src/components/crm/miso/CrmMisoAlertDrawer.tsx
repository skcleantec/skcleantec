import { useState } from 'react';
import { CrmSlideDrawer } from '../layout/CrmSlideDrawer';
import { CrmChatHistoryList } from '../inbox/CrmChatHistoryList';
import type { ChatHistoryEntry } from '../../../utils/crmChatMessageHistory';
import type { MisoWebAlert } from '../../../hooks/useMisoWebAlerts';

/** 미소 알림함 — 지금 답할 「새 문의·새 메시지」와, 고객이 보낸 글 기록(우리 글·안내 글 제외) */
export function CrmMisoAlertDrawer({
  open,
  onClose,
  alerts,
  history,
  openingId,
  onOpen,
  onDismiss,
  onClearHistory,
}: {
  open: boolean;
  onClose: () => void;
  alerts: MisoWebAlert[];
  history: ChatHistoryEntry[];
  openingId?: string | null;
  onOpen: (customerId: string) => void;
  onDismiss: (customerIds?: string[]) => void;
  onClearHistory?: () => void;
}) {
  const [tab, setTab] = useState<'pending' | 'history'>('pending');
  return (
    <CrmSlideDrawer
      open={open}
      onClose={onClose}
      title="미소 알림함"
      subtitle="고객이 보낸 글만 모아요 · 우리가 보낸 글·안내 글은 빼요"
      widthClass="w-[min(720px,calc(98vw-3rem))]"
      dockAfterToolNav
    >
      <div className="flex min-h-[min(72vh,640px)] flex-col gap-2">
        <div role="tablist" aria-label="미소 알림함 보기" className="flex shrink-0 gap-1">
          {(
            [
              ['pending', `대기 ${alerts.length}`],
              ['history', `받은 메시지 기록 ${history.length}`],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={tab === k}
              onClick={() => setTab(k)}
              className={[
                'rounded-lg border px-2.5 py-1 text-fluid-2xs font-semibold',
                tab === k ? 'border-rose-600 bg-rose-600 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50',
              ].join(' ')}
            >
              {label}
            </button>
          ))}
          {tab === 'pending' && alerts.length > 0 ? (
            <button
              type="button"
              onClick={() => onDismiss()}
              className="ml-auto rounded-lg border border-slate-300 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-600 hover:bg-slate-50"
            >
              모두 확인
            </button>
          ) : null}
        </div>
        {tab === 'history' ? (
          <CrmChatHistoryList entries={history} openLabel="미소에서 열기" onOpen={onOpen} onClear={onClearHistory} />
        ) : alerts.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/80 px-4 py-10 text-center">
            <p className="text-fluid-2xs font-medium text-slate-700">대기 중인 알림이 없어요</p>
            <p className="mt-1 text-fluid-2xs text-slate-500">지난 글은 「받은 메시지 기록」에서 볼 수 있어요.</p>
          </div>
        ) : (
          <ul className="min-h-0 flex-1 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200 bg-white">
            {alerts.map((a) => (
              <li key={a.customerId} className="flex items-start gap-2 px-2 py-1.5">
                <span
                  className={`mt-0.5 shrink-0 rounded-full px-1.5 text-[9px] font-bold ${a.kind === 'new_inquiry' ? 'bg-rose-600 text-white' : 'bg-sky-100 text-sky-800'}`}
                >
                  {a.kind === 'new_inquiry' ? '새 문의' : `새 메시지${a.unread > 0 ? ` ${a.unread}` : ''}`}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-fluid-2xs font-semibold text-slate-900">{a.title}</p>
                  <p className="whitespace-pre-wrap break-words text-fluid-2xs leading-snug text-slate-700">{a.preview}</p>
                </div>
                <span className="shrink-0 text-[10px] tabular-nums text-slate-400">{a.timeLabel}</span>
                <button
                  type="button"
                  disabled={openingId === a.customerId}
                  onClick={() => onOpen(a.customerId)}
                  className="shrink-0 rounded-lg border border-sky-400 bg-sky-600 px-1.5 py-0.5 text-[9px] font-semibold text-white hover:bg-sky-700 disabled:opacity-40"
                >
                  {openingId === a.customerId ? '여는 중' : '미소에서 열기'}
                </button>
                <button
                  type="button"
                  onClick={() => onDismiss([a.customerId])}
                  className="shrink-0 rounded-lg border border-slate-300 bg-white px-1.5 py-0.5 text-[9px] text-slate-700 hover:bg-slate-50"
                >
                  확인
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </CrmSlideDrawer>
  );
}

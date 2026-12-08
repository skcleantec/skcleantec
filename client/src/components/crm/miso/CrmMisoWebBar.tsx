import type { MisoWebStatus } from '../../../api/misoWeb';
import type { MisoWebAlert } from '../../../hooks/useMisoWebAlerts';
import { CrmIconMiso } from '../crmUi';

const btn =
  'rounded-lg border border-violet-200 bg-white px-2.5 py-1 text-fluid-2xs font-semibold text-violet-800 hover:bg-violet-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50';
const btnPrimary =
  'rounded-lg bg-violet-600 px-3 py-1 text-fluid-2xs font-semibold text-white hover:bg-violet-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50';

/**
 * 미소 웹 모드 위쪽 줄 — 크롬 확장 「청소비서 미소 연동」이 띄운 미소 창(좁은 화면)과 이어진 상태.
 * LD플레이어 안내는 보이지 않는다.
 */
export function CrmMisoWebBar({
  onClose,
  version,
  status,
  busyLabel,
  onShow,
  onPlace,
  onExtract,
  alerts = [],
  openingId = null,
  onOpenAlert,
  onDismissAlerts,
  autoSendLine = null,
}: {
  onClose: () => void;
  version: string | null;
  status: MisoWebStatus | null;
  busyLabel: string | null;
  onShow: () => void;
  onPlace: () => void;
  onExtract: () => void;
  /** 확장 0.4.0~: 미소 창 목록에서 고른 새 문의·새 메시지 */
  alerts?: MisoWebAlert[];
  openingId?: string | null;
  onOpenAlert?: (alert: MisoWebAlert) => void;
  onDismissAlerts?: (customerIds?: string[]) => void;
  /** 새 방 자동 메시지 진행 안내 */
  autoSendLine?: string | null;
}) {
  const noWindow = status != null && !status.ok && (status.code === 'NO_MISO_WINDOW' || status.code === 'MISO_NOT_READY');
  const loggedOut = status?.ok === true && status.loggedIn === false;
  const room = status?.ok ? status.room ?? null : null;

  let text: string;
  let tone: 'ok' | 'warn' | 'muted' = 'muted';
  if (status == null) {
    text = '미소 창을 확인하는 중…';
  } else if (noWindow) {
    text = '미소 창이 닫혀 있습니다. 「미소 창 다시 붙이기」를 눌러 주세요.';
    tone = 'warn';
  } else if (!status.ok) {
    text = status.error ?? '미소 창과 연결하지 못했습니다.';
    tone = 'warn';
  } else if (loggedOut) {
    text = '미소 웹 로그인이 풀렸습니다. 오른쪽 미소 창에서 다시 로그인해 주세요.';
    tone = 'warn';
  } else if (room) {
    text = `열린 방: ${room.title} (${room.customerId})`;
    tone = 'ok';
  } else {
    text = '오른쪽 미소 창에서 고객을 누르면 여기서 정보 갖고오기·보내기를 할 수 있습니다.';
  }

  return (
    <div className="shrink-0 border-b border-violet-200/90 bg-gradient-to-r from-violet-50 via-fuchsia-50/40 to-violet-50 shadow-sm">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2 sm:px-4">
        <div className="flex min-w-0 items-center gap-2">
          <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-violet-600 text-white">
            <CrmIconMiso className="h-4 w-4" />
          </span>
          <span className="text-fluid-xs font-bold text-violet-950">미소 웹</span>
          {version ? <span className="text-[10px] tabular-nums text-violet-400">{version}</span> : null}
        </div>
        <p
          className={`min-w-0 flex-1 truncate text-fluid-2xs ${
            tone === 'warn' ? 'font-semibold text-amber-800' : tone === 'ok' ? 'font-semibold text-violet-900' : 'text-slate-600'
          }`}
          title={text}
        >
          {busyLabel ?? text}
        </p>
        <div className="ml-auto flex shrink-0 flex-wrap items-center gap-1.5">
          <button type="button" className={btnPrimary} disabled={!room || busyLabel != null || loggedOut} onClick={onExtract}>
            정보 갖고오기
          </button>
          <button type="button" className={btn} onClick={onShow}>
            미소 창 보기
          </button>
          <button type="button" className={btn} onClick={onPlace} title="CRM 오른쪽에 미소 창을 다시 붙입니다">
            미소 창 다시 붙이기
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-violet-200 bg-white px-2.5 py-1 text-fluid-2xs text-slate-600 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 focus-visible:ring-offset-2"
            aria-label="미소 연동 바 닫기"
          >
            닫기
          </button>
        </div>
      </div>
      {autoSendLine ? (
        <p className="border-t border-amber-200 bg-amber-50 px-3 py-1.5 text-fluid-2xs font-semibold text-amber-900 sm:px-4" role="status">
          {autoSendLine}
        </p>
      ) : null}
      {alerts.length > 0 ? (
        <MisoWebAlertStrip alerts={alerts} openingId={openingId} onOpen={onOpenAlert} onDismiss={onDismissAlerts} />
      ) : null}
    </div>
  );
}

function MisoWebAlertStrip({
  alerts,
  openingId,
  onOpen,
  onDismiss,
}: {
  alerts: MisoWebAlert[];
  openingId: string | null;
  onOpen?: (alert: MisoWebAlert) => void;
  onDismiss?: (customerIds?: string[]) => void;
}) {
  const inquiries = alerts.filter((a) => a.kind === 'new_inquiry').length;
  const messages = alerts.length - inquiries;
  const head = [inquiries ? `새 문의 ${inquiries}` : '', messages ? `새 메시지 ${messages}` : ''].filter(Boolean).join(' · ');
  return (
    <div className="border-t border-rose-200 bg-rose-50 px-3 py-2 sm:px-4" role="status" aria-live="polite">
      <div className="flex flex-wrap items-center gap-2">
        <span className="relative flex h-2.5 w-2.5 shrink-0">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-400 opacity-75 motion-reduce:animate-none" />
          <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-rose-500" />
        </span>
        <b className="text-fluid-xs text-rose-900">{head}</b>
        <span className="text-fluid-2xs text-rose-700/80">미소 창 목록 기준 · 「바로 열기」를 누르면 그 고객 방이 열립니다</span>
        {onDismiss ? (
          <button
            type="button"
            onClick={() => onDismiss()}
            className="ml-auto rounded-lg px-2 py-0.5 text-fluid-2xs font-semibold text-rose-800 hover:bg-white/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
          >
            모두 확인
          </button>
        ) : null}
      </div>
      <ul className="mt-1.5 flex flex-col gap-1">
        {alerts.slice(0, 4).map((a) => (
          <li
            key={a.customerId}
            className="flex min-w-0 items-center gap-2 rounded-lg border border-rose-200/80 bg-white px-2.5 py-1.5"
          >
            <span
              className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                a.kind === 'new_inquiry' ? 'bg-rose-600 text-white' : 'bg-amber-100 text-amber-900'
              }`}
            >
              {a.kind === 'new_inquiry' ? '새 문의' : a.unread > 0 ? `메시지 ${a.unread}` : '새 메시지'}
            </span>
            <span className="shrink-0 text-fluid-2xs font-semibold text-slate-900">
              {a.title} <span className="font-normal tabular-nums text-slate-500">({a.customerId})</span>
            </span>
            <span className="min-w-0 flex-1 truncate text-fluid-2xs text-slate-600" title={a.preview}>
              {a.preview}
            </span>
            {a.timeLabel ? <span className="shrink-0 text-[10px] text-slate-400">{a.timeLabel}</span> : null}
            {onOpen ? (
              <button
                type="button"
                disabled={openingId != null}
                onClick={() => onOpen(a)}
                className="shrink-0 rounded-lg bg-rose-600 px-2.5 py-1 text-fluid-2xs font-semibold text-white hover:bg-rose-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 focus-visible:ring-offset-1 disabled:opacity-50"
              >
                {openingId === a.customerId ? '여는 중…' : '바로 열기'}
              </button>
            ) : null}
            {onDismiss ? (
              <button
                type="button"
                onClick={() => onDismiss([a.customerId])}
                aria-label={`${a.title} 알림 확인`}
                className="shrink-0 rounded-md px-1.5 py-1 text-fluid-2xs text-slate-400 hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
              >
                ✕
              </button>
            ) : null}
          </li>
        ))}
        {alerts.length > 4 ? <li className="px-1 text-[10px] text-rose-700">외 {alerts.length - 4}건</li> : null}
      </ul>
    </div>
  );
}

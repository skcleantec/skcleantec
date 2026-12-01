import type { MisoWebStatus } from '../../../api/misoWeb';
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
}: {
  onClose: () => void;
  version: string | null;
  status: MisoWebStatus | null;
  busyLabel: string | null;
  onShow: () => void;
  onPlace: () => void;
  onExtract: () => void;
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
    </div>
  );
}

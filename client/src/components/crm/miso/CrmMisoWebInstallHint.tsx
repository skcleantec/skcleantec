import { useState } from 'react';
import { MISO_WEB_SETUP_URL, MISO_WEB_STORE_URL } from '../../../api/misoWeb';
import { CrmIconMiso } from '../crmUi';

const DISMISS_KEY = 'cb.misoWebInstallHint.dismissed';

function readDismissed(): boolean {
  try {
    return window.localStorage.getItem(DISMISS_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * 크롬 확장 「청소비서 미소 연동」이 없는 PC — LD플레이어 줄 위에 한 줄로 설치를 권한다.
 * 설치 파일을 실행하면 크롬이 확장을 자동으로 깔고, 업데이트도 알아서 한다.
 */
export function CrmMisoWebInstallHint() {
  const [hidden, setHidden] = useState(readDismissed);
  if (hidden) return null;

  const close = () => {
    setHidden(true);
    try {
      window.localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      /* 저장 못 해도 이번 화면에서는 닫는다 */
    }
  };

  const link =
    'rounded-lg border border-violet-200 bg-white px-2.5 py-1 text-fluid-2xs font-semibold text-violet-800 hover:bg-violet-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 focus-visible:ring-offset-2';

  return (
    <div className="shrink-0 border-b border-violet-200/90 bg-violet-50/80">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2 sm:px-4">
        <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-violet-600 text-white">
          <CrmIconMiso className="h-3.5 w-3.5" />
        </span>
        <p className="min-w-0 flex-1 text-fluid-2xs text-violet-950">
          <b>LD플레이어 없이</b> 크롬 창으로 미소를 쓸 수 있습니다. 설치 파일을 한 번 실행하고 크롬을 다시 열어 주세요.
        </p>
        <div className="ml-auto flex shrink-0 flex-wrap items-center gap-1.5">
          <a
            href={MISO_WEB_SETUP_URL}
            className="rounded-lg bg-violet-600 px-3 py-1 text-fluid-2xs font-semibold text-white hover:bg-violet-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 focus-visible:ring-offset-2"
          >
            설치 파일 받기
          </a>
          <a href={MISO_WEB_STORE_URL} target="_blank" rel="noreferrer" className={link}>
            크롬 스토어에서 추가
          </a>
          <button
            type="button"
            onClick={close}
            className="rounded-lg px-2 py-1 text-fluid-2xs text-slate-500 hover:bg-white/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
            aria-label="미소 웹 설치 안내 닫기"
          >
            닫기
          </button>
        </div>
      </div>
    </div>
  );
}

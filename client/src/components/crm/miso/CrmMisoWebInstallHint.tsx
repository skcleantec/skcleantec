import { useState } from 'react';
import { MISO_WEB_SETUP_URL } from '../../../api/misoWeb';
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
 * 크롬 확장 「청소비서 미소 연동」이 없는 PC — 미소 연동은 이 확장으로만 한다(LD플레이어 안 씀).
 * 설치 파일을 실행하면 크롬이 확장을 자동으로 깔고, 업데이트도 알아서 한다.
 */
export function CrmMisoWebInstallHint({ onClose }: { onClose?: () => void }) {
  const [hidden, setHidden] = useState(readDismissed);
  // 확장이 없으면 미소 연동을 쓸 수 없으므로 「닫기」는 미소 바 자체를 닫는다
  if (hidden && !onClose) return null;

  const close = () => {
    if (onClose) {
      onClose();
      return;
    }
    setHidden(true);
    try {
      window.localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      /* 저장 못 해도 이번 화면에서는 닫는다 */
    }
  };

  return (
    <div className="shrink-0 border-b border-violet-200/90 bg-violet-50/80">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2 sm:px-4">
        <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-violet-600 text-white">
          <CrmIconMiso className="h-3.5 w-3.5" />
        </span>
        <p className="min-w-0 flex-1 text-fluid-2xs text-violet-950">
          미소 연동은 크롬 확장 <b>「청소비서 미소 연동」</b>으로 합니다. 이 PC에는 아직 없어요. 설치 묶음을 받아 압축을 풀고 <b>install.bat</b>을 실행한 뒤, 검은 창 안내대로 크롬에 한 번 넣고 이 화면을 새로고침해 주세요. 새 버전은 저절로 받아요.
        </p>
        <div className="ml-auto flex shrink-0 flex-wrap items-center gap-1.5">
          <a
            href={MISO_WEB_SETUP_URL}
            className="rounded-lg bg-violet-600 px-3 py-1 text-fluid-2xs font-semibold text-white hover:bg-violet-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 focus-visible:ring-offset-2"
          >
            설치 묶음 받기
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

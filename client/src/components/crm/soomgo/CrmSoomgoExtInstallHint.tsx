import { useEffect, useState } from 'react';
import { SOOMGO_EXT_SETUP_URL, soomgoExtensionVersion } from '../../../api/soomgoExtension';

/**
 * 크롬 확장 「청소비서 숨고 연동」이 없는 PC — 업체 숨고 연동 방식이 「크롬 확장」일 때 CRM 숨고 줄 아래에 설치를 안내한다.
 * 확장이 깔려 있으면(페이지에 표시가 생기면) 저절로 사라진다.
 */
export function CrmSoomgoExtInstallHint() {
  const [installed, setInstalled] = useState(() => Boolean(soomgoExtensionVersion()));
  useEffect(() => {
    if (installed) return;
    const t = window.setInterval(() => {
      if (soomgoExtensionVersion()) setInstalled(true);
    }, 2000);
    return () => window.clearInterval(t);
  }, [installed]);
  if (installed) return null;
  return (
    <div className="shrink-0 border-b border-cyan-200/90 bg-cyan-50/80">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2 sm:px-4">
        <p className="min-w-0 flex-1 text-fluid-2xs text-cyan-950">
          숨고 연동은 크롬 확장 <b>「청소비서 숨고 연동」</b>으로 합니다. 이 PC에는 아직 없어요. 설치 묶음을 받아 압축을 풀고{' '}
          <b>install.bat</b>을 실행한 뒤, 검은 창 안내대로 크롬에 한 번 넣고 이 화면을 새로고침해 주세요. 새 버전은 저절로 받아요.
        </p>
        <a
          href={SOOMGO_EXT_SETUP_URL}
          className="ml-auto shrink-0 rounded-lg bg-cyan-600 px-3 py-1 text-fluid-2xs font-semibold text-white hover:bg-cyan-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 focus-visible:ring-offset-2"
        >
          설치 묶음 받기
        </a>
      </div>
    </div>
  );
}

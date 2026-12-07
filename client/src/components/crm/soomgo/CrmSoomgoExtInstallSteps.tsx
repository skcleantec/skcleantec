import { SOOMGO_EXT_SETUP_URL } from '../../../api/soomgoExtension';

const STEPS: { title: string; body: string }[] = [
  {
    title: '설치 묶음 받기',
    body: '아래 「설치 묶음 받기」를 눌러 SoomgoExtension-Install.zip 을 받습니다.',
  },
  {
    title: '압축 풀고 install.bat 실행',
    body: '압축을 풀고 install.bat 을 두 번 누릅니다. 「Windows의 PC 보호」 창이 뜨면 「추가 정보」 → 「실행」을 누릅니다.',
  },
  {
    title: '크롬에 넣기 (처음 한 번만)',
    body: '검은 창이 크롬 확장 화면을 엽니다(안 열리면 주소창에 chrome://extensions). 오른쪽 위 「개발자 모드」를 켜고, 왼쪽 위 「압축해제된 확장 프로그램을 로드합니다」 → 폴더 창 위쪽 주소칸에 Ctrl+V → Enter → 「폴더 선택」. 목록에 「청소비서 숨고 연동」이 생기면 됩니다.',
  },
  {
    title: 'CRM 새로고침 → 「숨고 연동」 켜기',
    body: '이 화면을 새로고침(F5)하고 위쪽 「숨고 연동」을 켜면 옆에 숨고 창이 뜹니다.',
  },
  {
    title: '브랜드마다 처음 한 번 숨고 로그인',
    body: '설정 → 숨고에 이메일 계정을 넣어 두면 저절로 로그인합니다. 카카오 로그인 계정은 숨고 창에서 「카카오로 시작하기」를 직접 누릅니다. 한 번 로그인하면 기억해서, 브랜드를 바꿔도 다시 로그인하지 않습니다.',
  },
];

/** 크롬 확장 「청소비서 숨고 연동」 처음 설치 순서 — CRM 안내 줄·설정 화면에서 같이 쓴다 */
export function CrmSoomgoExtInstallSteps({ compact = false }: { compact?: boolean }) {
  return (
    <div className={compact ? 'space-y-2' : 'space-y-2.5'}>
      <ol className="space-y-1.5">
        {STEPS.map((s, i) => (
          <li key={s.title} className="flex gap-2">
            <span
              className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-cyan-600 text-[11px] font-bold text-white"
              aria-hidden
            >
              {i + 1}
            </span>
            <span className="min-w-0 text-fluid-2xs leading-relaxed text-slate-700">
              <b className="text-slate-900">{s.title}</b> — {s.body}
            </span>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap items-center gap-2 pl-7">
        <a
          href={SOOMGO_EXT_SETUP_URL}
          className="rounded-lg bg-cyan-600 px-3 py-1 text-fluid-2xs font-semibold text-white hover:bg-cyan-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 focus-visible:ring-offset-2"
        >
          설치 묶음 받기
        </a>
        <span className="text-fluid-2xs text-slate-500">
          크롬을 켤 때 「개발자 모드 확장 프로그램 사용 중지」 안내가 뜨면 X로 닫으세요(끄지 마세요). 새 버전은 저절로 받아집니다.
        </span>
      </div>
    </div>
  );
}

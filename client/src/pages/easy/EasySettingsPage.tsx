import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { setEasyUiMode } from '../../api/easy';
import { invalidateAuthMeCache } from '../../api/auth';
import { clearAuthMeSnapshot } from '../../api/authMeSnapshot';
import { confirmDialog, toast } from '../../components/ui/Toast';
import { getToken } from '../../stores/auth';
import { openHelpCenterWindow } from '../../utils/openHelpCenterWindow';
import { performStaffLogout } from '../../utils/staffLogout';
import { useEasySession } from './easySession';
import { BackHead, Card, EasyButton, EasyIcon, type EasyIconName } from './easyUi';

/** 모드를 바꾸면 로그인 정보가 달라지므로 화면을 새로 연다. */
async function changeMode(mode: 'simple' | 'full'): Promise<boolean> {
  const token = getToken();
  if (!token) return false;
  try {
    await setEasyUiMode(token, mode);
    invalidateAuthMeCache();
    clearAuthMeSnapshot();
    window.location.replace(mode === 'simple' ? '/admin/easy' : '/admin/dashboard');
    return true;
  } catch (e) {
    toast.error({ title: '바꾸지 못했어요', body: e instanceof Error ? e.message : undefined });
    return false;
  }
}

const LINKS = [
  ['업체 이름과 연락처', '/admin/team-leaders/company-profile/business'],
  ['발주서 안내 문구', '/admin/inquiries/order-customer-link'],
  ['알림', '/admin/notification-settings'],
] as const;

export function EasySettingsPage() {
  const navigate = useNavigate();
  const { uiMode } = useEasySession();
  const simple = uiMode === 'simple';
  const row = 'easy-tap flex min-h-[52px] w-full items-center gap-2.5 border-t border-easy-line text-left text-fluid-sm font-medium first:border-t-0';
  const next = <EasyIcon name="next" className="h-5 w-5 text-easy-sub" />;
  return (
    <div className="lg:max-w-[560px]">
      <BackHead title="설정" />
      <div className="easy-tail space-y-3">
        <Card className="p-4">
          <h2 className="text-fluid-base font-bold">{simple ? '지금은 간편 화면이에요' : '간편 화면을 둘러보는 중이에요'}</h2>
          <p className="pb-3.5 pt-1 text-fluid-xs text-easy-sub">
            {simple
              ? '직원이 생기거나 더 많은 기능이 필요하면 전체 화면으로 바꾸세요. 예약과 고객은 그대로 있고, 언제든 돌아올 수 있어요.'
              : '간편 화면으로 정하면 로그인할 때 이 화면이 먼저 나와요. 예약과 고객은 그대로예요.'}
          </p>
          <EasyButton
            tone="line"
            className="w-full"
            onClick={() =>
              void (async () => {
                if (!simple) return changeMode('simple');
                if (await confirmDialog({ title: '전체 화면으로 바꿀까요?', body: '메뉴가 많아져요. 오른쪽 위 내 메뉴에서 「간편 화면」을 누르면 돌아올 수 있어요.', confirmLabel: '바꾸기' })) await changeMode('full');
              })()
            }
          >
            {simple ? '전체 화면으로 바꾸기' : '간편 화면으로 정하기'}
          </EasyButton>
        </Card>
        <Card className="px-4 py-0.5">
          {LINKS.map(([t, to]) => (
            <Link key={to} to={to} className={row}>
              <span className="flex-1">{t}</span>
              {next}
            </Link>
          ))}
          <button type="button" className={row} onClick={() => openHelpCenterWindow()}>
            <span className="flex-1">도움말</span>
            {next}
          </button>
          <button type="button" className={row} onClick={() => void performStaffLogout().finally(() => navigate('/login'))}>
            <span className="flex-1">로그아웃</span>
            {next}
          </button>
        </Card>
      </div>
    </div>
  );
}

export function EasyStartPage() {
  const [busy, setBusy] = useState(false);
  const choose = (mode: 'simple' | 'full') => {
    if (busy) return;
    setBusy(true);
    void changeMode(mode).then((ok) => !ok && setBusy(false));
  };
  const items: { mode: 'simple' | 'full'; icon: EasyIconName; title: string; sub: string }[] = [
    { mode: 'simple', icon: 'user', title: '혼자 일해요', sub: '꼭 필요한 것만 보여 드려요' },
    { mode: 'full', icon: 'team', title: '직원이 있어요', sub: '팀장 배정과 정산까지 다 써요' },
  ];
  return (
    <div className="easy-tail space-y-4 lg:mx-auto lg:max-w-[480px]">
      <header className="easy-band -mb-9 px-1.5 pb-[66px] pt-10">
        <img src="/brand/logo/wordmark-on-dark.png" alt="청소비서" className="-ml-1 w-[188px]" />
        <h1 className="easy-display easy-sign pt-8">
          청소, 혼자 하세요?
          <br />
          직원이 있으세요?
        </h1>
      </header>
      {items.map((it) => (
        <button key={it.mode} type="button" disabled={busy} onClick={() => choose(it.mode)} className="easy-tap flex w-full items-center gap-3.5 easy-block relative rounded-2xl border-2 border-easy-navy bg-white px-4 py-5 text-left disabled:opacity-60">
          <span className="flex h-[52px] w-[52px] items-center justify-center rounded-xl border-2 border-easy-navy bg-easy-blue text-white">
            <EasyIcon name={it.icon} className="h-[27px] w-[27px]" bold />
          </span>
          <span className="flex-1">
            <span className="block text-fluid-base font-bold">{it.title}</span>
            <span className="block text-fluid-xs text-easy-sub">{it.sub}</span>
          </span>
          <EasyIcon name="next" className="h-[22px] w-[22px] text-easy-sub" />
        </button>
      ))}
      <p className="px-1 pt-1 text-fluid-xs text-easy-sub">나중에 설정에서 바꿀 수 있어요.</p>
    </div>
  );
}

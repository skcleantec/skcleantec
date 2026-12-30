import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { setEasyUiMode } from '../../api/easy';
import { invalidateAuthMeCache } from '../../api/auth';
import { clearAuthMeSnapshot } from '../../api/authMeSnapshot';
import { toast } from '../../components/ui/Toast';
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
  ['요금제 바꾸기', '/admin/easy/plan'],
  ['업체 이름과 연락처', '/admin/team-leaders/company-profile/business'],
  ['발주서 안내 문구', '/admin/inquiries/order-customer-link'],
  ['알림 받기 설정', '/admin/notification-settings'],
] as const;

const MODES = [
  { mode: 'simple', title: '1인 화면', sub: '혼자 일할 때. 지금 보는 쉬운 화면' },
  { mode: 'full', title: '업체 화면', sub: '직원이 있을 때. 모든 메뉴가 있는 화면' },
] as const;

export function EasySettingsPage() {
  const navigate = useNavigate();
  const { uiMode } = useEasySession();
  const saved = uiMode === 'simple' ? 'simple' : 'full';
  const [picked, setPicked] = useState<'simple' | 'full' | null>(null);
  const [busy, setBusy] = useState(false);
  const mode = picked ?? saved;
  const row = 'easy-tap flex min-h-[52px] w-full items-center gap-2.5 border-t border-easy-line text-left text-fluid-sm font-medium first:border-t-0';
  const next = <EasyIcon name="next" className="h-5 w-5 text-easy-sub" />;
  const save = async () => {
    if (mode === saved) {
      toast.success({ title: `${mode === 'simple' ? '1인 화면' : '업체 화면'}으로 저장돼 있어요` });
      return;
    }
    setBusy(true);
    if (!(await changeMode(mode))) setBusy(false);
  };
  return (
    <div className="lg:max-w-[560px]">
      <BackHead title="간편 화면 설정" />
      <div className="easy-tail space-y-3.5">
        <h2 className="text-fluid-base font-bold">로그인하면 어느 화면을 열까요?</h2>
        {MODES.map((m) => {
          const on = mode === m.mode;
          return (
            <button key={m.mode} type="button" aria-pressed={on} onClick={() => setPicked(m.mode)} className={`easy-tap flex w-full items-center gap-3.5 rounded-2xl border-2 border-easy-navy px-4 py-4 text-left ${on ? 'easy-block bg-easy-pick' : 'bg-white'}`}>
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 border-easy-navy bg-white">
                {on ? <span className="h-4 w-4 rounded-full bg-easy-blue" /> : null}
              </span>
              <span className="min-w-0">
                <span className="block text-fluid-base font-bold">{m.title}</span>
                <span className="block text-fluid-xs">{m.sub}</span>
              </span>
            </button>
          );
        })}
        <p className="text-fluid-xs text-easy-sub">한 번 저장하면 다음부터 묻지 않고 바로 열려요. 이 아이디에만 적용되고, 예약과 고객은 그대로예요.</p>
        <EasyButton size="lg" className="w-full" disabled={busy} onClick={() => void save()}>
          저장
        </EasyButton>
        <Card className="!mt-6 px-4 py-0.5">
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

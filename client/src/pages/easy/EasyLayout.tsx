import { useEffect, useState } from 'react';
import { Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { getMe, isAuthSessionExpiredError } from '../../api/auth';
import { bootstrapAuthMeFromLocal, type AuthMeSnapshot } from '../../api/authMeSnapshot';
import { StaffAppUpdateBanner } from '../../components/staff/StaffAppUpdateBanner';
import { StaffAppUpdateProvider } from '../../components/staff/StaffAppUpdateProvider';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { useStaffAppNativePushRegister } from '../../hooks/useStaffAppNativePushRegister';
import { getToken } from '../../stores/auth';
import { isCbiseoStaffNativeApp } from '../../utils/cbiseoNativeApp';
import { performStaffLogout } from '../../utils/staffLogout';
import { EasySessionContext } from './easySession';
import { EasyIcon, Loading, type EasyIconName } from './easyUi';
import './easy.css';

const TABS: { to: string; label: string; icon: EasyIconName; end?: boolean }[] = [
  { to: '/admin/easy', label: '홈', icon: 'today', end: true },
  { to: '/admin/easy/calendar', label: '일정', icon: 'cal' },
  { to: '/admin/easy/customers', label: '고객', icon: 'user' },
  { to: '/admin/easy/money', label: '돈', icon: 'won' },
];
/** 아래 메뉴 대신 큰 버튼이나 뒤로가기를 쓰는 화면 */
const NO_NAV = /^\/admin\/easy\/(new|start|settings|menu|plan|alerts|quotes|talk|receipts|job\/)/;

export function EasyLayout() {
  const token = getToken();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [me, setMe] = useState<AuthMeSnapshot | null>(() => (token ? bootstrapAuthMeFromLocal(token) : null));
  const [checked, setChecked] = useState(false);
  useStaffAppNativePushRegister(token);
  const tenant = me?.tenant as { slug?: string; name?: string; displayName?: string; plan?: string; uiMode?: string | null } | null | undefined;
  const tenantName = tenant?.displayName || tenant?.name || null;
  useDocumentTitle(tenantName);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove('cbiseo-team-app');
    // 공용 알림·확인 팝업도 이 동안만 간편 화면 모양으로 (easy.css)
    root.classList.add('easy-mode');
    if (isCbiseoStaffNativeApp()) root.classList.add('cbiseo-staff-app');
    return () => root.classList.remove('easy-mode');
  }, []);
  useEffect(() => {
    if (!token) return;
    let off = false;
    getMe(token)
      .then((u) => {
        if (!off) setMe(u);
      })
      .catch((e) => {
        if (!off && isAuthSessionExpiredError(e)) {
          void performStaffLogout().finally(() => navigate('/login', { replace: true, state: { sessionExpired: true } }));
        }
      })
      .finally(() => {
        if (!off) setChecked(true);
      });
    return () => {
      off = true;
    };
  }, [token, navigate]);

  if (me?.role && me.role !== 'ADMIN') return <Navigate to="/admin/dashboard" replace />;
  if (!checked && !tenant) {
    return (
      <div className="easy-app min-h-0 flex-1 bg-easy-sky p-3">
        <Loading />
      </div>
    );
  }
  const showNav = !NO_NAV.test(pathname);
  const start = pathname === '/admin/easy/start';

  return (
    <StaffAppUpdateProvider>
      <EasySessionContext.Provider value={{ tenantSlug: tenant?.slug ?? null, tenantName, uiMode: tenant?.uiMode ?? null, plan: tenant?.plan ?? null, features: me?.features ?? null, solo: me?.soloOperation === true }}>
        <div className="easy-app flex h-full min-h-0 flex-1 bg-easy-sky text-easy-navy">
          {start ? null : (
            <aside className="hidden w-[196px] shrink-0 flex-col gap-1 overflow-y-auto bg-easy-navy px-3 py-5 lg:flex">
              <img src="/brand/logo/wordmark-on-dark.png" alt="청소비서" className="mb-3 ml-1.5 w-[132px]" />
              {TABS.map((t) => (
                <NavLink key={t.to} to={t.to} end={t.end} className={sideClass}>
                  <EasyIcon name={t.icon} className="h-5 w-5" />
                  {t.label}
                </NavLink>
              ))}
              <span className="flex-1" />
              <NavLink to="/admin/easy/menu" className={sideClass}>
                <EasyIcon name="menu" className="h-5 w-5" />
                전체 메뉴
              </NavLink>
              <NavLink to="/admin/easy/settings" className={sideClass}>
                <EasyIcon name="gear" className="h-5 w-5" />
                설정
              </NavLink>
            </aside>
          )}
          <div className="easy-shell flex min-h-0 min-w-0 flex-1 flex-col">
            <main className="min-h-0 flex-1 overflow-y-auto overflow-x-clip overscroll-y-contain bg-easy-sky pb-6 pl-3.5 pr-4 lg:px-7">
              <div className="mx-auto w-full max-w-[560px] lg:mx-0 lg:max-w-[944px]">
                <StaffAppUpdateBanner />
                <Outlet />
              </div>
            </main>
            {showNav ? (
              <nav aria-label="메뉴" className="flex shrink-0 border-t-2 border-easy-navy bg-white easy-nav relative z-10 px-2 pt-1.5 lg:hidden">
                {TABS.slice(0, 2).map((t) => (
                  <Tab key={t.to} {...t} />
                ))}
                <NavLink to="/admin/easy/new" className="easy-tap flex h-14 flex-1 items-center justify-center">
                  <span className="flex easy-block -mt-5 h-[54px] w-[60px] flex-col items-center justify-center gap-px rounded-2xl border-2 border-easy-navy bg-easy-blue text-white">
                    <EasyIcon name="plus" bold />
                    <span className="text-fluid-2xs font-bold leading-4">예약</span>
                  </span>
                </NavLink>
                {TABS.slice(2).map((t) => (
                  <Tab key={t.to} {...t} />
                ))}
              </nav>
            ) : null}
          </div>
        </div>
      </EasySessionContext.Provider>
    </StaffAppUpdateProvider>
  );
}

const sideClass = ({ isActive }: { isActive: boolean }) =>
  `flex h-11 items-center gap-2.5 rounded-lg px-3 text-fluid-xs font-bold ${isActive ? 'bg-easy-blue text-white' : 'text-easy-pick hover:bg-white/10'}`;

function Tab({ to, label, icon, end }: (typeof TABS)[number]) {
  return (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }) =>
        `easy-tap flex h-14 flex-1 flex-col items-center justify-center gap-[3px] ${isActive ? 'text-easy-navy' : 'text-easy-sub'}`
      }
    >
      {({ isActive }) => (
        <>
          <span className={`flex h-7 w-11 items-center justify-center rounded-lg ${isActive ? 'border-2 border-easy-navy bg-easy-blue text-white' : ''}`}>
            <EasyIcon name={icon} className={isActive ? 'h-5 w-5' : 'h-[23px] w-[23px]'} bold={isActive} />
          </span>
          <span className="text-fluid-2xs font-bold leading-4">{label}</span>
        </>
      )}
    </NavLink>
  );
}

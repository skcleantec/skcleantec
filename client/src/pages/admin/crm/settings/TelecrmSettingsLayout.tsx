import { NavLink, Outlet, useLocation, useSearchParams } from 'react-router-dom';
import { Link } from 'react-router-dom';
import { openTelecrmWindow } from '../../../../utils/openTelecrmWindow';
import { TelecrmCatalogScopeSegment } from '../../../../components/crm/settings/telecrmSettingsUi';
import { ScriptBrandEditProvider, ScriptBrandEditSlot } from '../../../../components/crm/settings/scriptBrandEditContext';
import { useMarketerPermissions } from '../../../../hooks/useMarketerPermissions';
import { useAdminStaffSession } from '../../../../hooks/useAdminStaffSession';
import { resolveEffectiveStaffAdminFromMe } from '../../../../utils/staffAdminAccess';
import { PageTitleWithFavorite } from '../../../../components/layout/NavFavoritePageTitle';

const NAV = [
  { to: '/admin/crm/settings/scripts', label: '상담 스크립트' },
  { to: '/admin/crm/settings/pricing', label: '가격 항목' },
  { to: '/admin/crm/settings/quote-learning', label: 'AI 견적 학습' },
  { to: '/admin/crm/settings/general', label: '기본 단가(평당가)' },
  {
    to: '/admin/crm/settings/lead-sources',
    label: '유입 경로',
    formConfigOnly: true,
  },
  { to: '/admin/crm/settings/soomgo', label: '숨고 연동' },
  { to: '/admin/crm/settings/soomgo-presets', label: '숨고 메시지' },
  { to: '/admin/crm/settings/call-activity', label: '통화 현황', adminOnly: true },
  { to: '/admin/crm/settings/response-cards', label: '대응 카드', adminOnly: true },
] as const;

export function TelecrmSettingsLayout() {
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const permissions = useMarketerPermissions();
  const { staffMe } = useAdminStaffSession();
  const isAdmin = resolveEffectiveStaffAdminFromMe(staffMe);
  const canShared = permissions.has('crm.settings');
  const canPersonal = permissions.has('crm.view');
  const canEditLeadSources = permissions.has('orderform.formConfig');
  const isCatalogRoute =
    location.pathname.endsWith('/scripts') ||
    location.pathname.endsWith('/pricing') ||
    (location.pathname.endsWith('/soomgo-presets') && searchParams.get('view') !== 'auto');
  const catalogScope = searchParams.get('catalog') === 'shared' ? 'shared' : 'personal';

  const setCatalogScope = (scope: 'shared' | 'personal') => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('catalog', scope);
        return next;
      },
      { replace: true },
    );
  };

  const visibleNav = NAV.filter((item) => {
    if ('adminOnly' in item && item.adminOnly && !isAdmin) return false;
    if ('formConfigOnly' in item && item.formConfigOnly && !canEditLeadSources) return false;
    if (item.to === '/admin/crm/settings/general') return canShared;
    if (item.to === '/admin/crm/settings/soomgo') return canShared;
    if (item.to === '/admin/crm/settings/soomgo-presets') return canShared || canPersonal;
    return true;
  });

  return (
    <ScriptBrandEditProvider>
    <div className="min-w-0 w-full max-w-5xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <PageTitleWithFavorite label="텔레CRM 설정">
            <h1 className="text-xl font-semibold text-slate-800">텔레CRM 설정</h1>
          </PageTitleWithFavorite>
          <p className="mt-1 text-fluid-sm text-slate-500">
            개인 스크립트·가격과 업체 공통 설정을 등록하면 텔레CRM 작업 화면에 바로 반영됩니다.
          </p>
        </div>
        <div className="flex gap-2">
          <Link
            to="/admin/ai-chatbot"
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-fluid-sm text-slate-800 hover:bg-slate-50"
          >
            AI 상담봇
          </Link>
          <button
            type="button"
            onClick={() => openTelecrmWindow()}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-fluid-sm text-slate-800 hover:bg-slate-50"
          >
            텔레CRM 열기
          </button>
          <Link
            to="/admin/dashboard"
            className="rounded-lg border border-slate-300 px-4 py-2 text-fluid-sm text-slate-600 hover:bg-slate-50"
          >
            대시보드
          </Link>
        </div>
      </div>

      <nav className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
        {visibleNav.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            className={({ isActive }) =>
              `rounded-lg px-4 py-2 text-fluid-sm font-medium ${
                isActive ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`
            }
          >
            {item.label}
          </NavLink>
        ))}
      </nav>

      {isCatalogRoute && (canShared || canPersonal) ? (
        <div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <TelecrmCatalogScopeSegment
              value={catalogScope}
              onChange={setCatalogScope}
              showPersonal={canPersonal}
              showShared={canShared}
            />
            {location.pathname.endsWith('/scripts') ? <ScriptBrandEditSlot /> : null}
          </div>
          {location.pathname.endsWith('/soomgo-presets') ? (
            <p className="mt-2 text-fluid-2xs text-slate-500">
              {catalogScope === 'personal'
                ? '본인 숨고 메시지 프리셋입니다.'
                : '업체 공유 숨고 메시지 프리셋입니다.'}
            </p>
          ) : null}
        </div>
      ) : null}

      <Outlet />
    </div>
    </ScriptBrandEditProvider>
  );
}

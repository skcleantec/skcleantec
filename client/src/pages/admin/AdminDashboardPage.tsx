import { openMobileCrm, shouldOverlayMobileCrm } from '../../components/layout/MobileCrmOverlay';
import { useTenantCapabilities } from '../../hooks/useTenantCapabilities';
import { canAccessTelecrm } from '../../utils/telecrmDashboardAccess';
import { useState, useEffect, useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { getDashboardStats, getDashboardInquiryBreakdown, type DashboardStats, type DashboardInquiryBreakdown } from '../../api/dashboard';
import { getToken } from '../../stores/auth';
import { useAdminStaffSession } from '../../hooks/useAdminStaffSession';
import { runWhenIdle } from '../../utils/deferWhenIdle';
import { DashboardChangeHistory } from '../../components/admin/DashboardChangeHistory';
import { DashboardOpsHourlyStrip } from '../../components/admin/DashboardOpsHourlyStrip';
import { DashboardDrilldownModal } from '../../components/admin/dashboard/DashboardDrilldownModal';
import {
  DashboardAuxBlocksGrid,
  DashboardKpiGrid,
  DashboardSalesAnalyticsGrid,
} from '../../components/admin/dashboard/DashboardPageSections';
import type { DashboardDrillKind, DashboardDrillRequest } from '../../components/admin/dashboard/dashboardDrilldownTypes';
import { kstMonthKeyNow } from '../../components/admin/dashboard/dashboardDrilldownTypes';
import { useTelecrmDashboardVisible } from '../../hooks/useTelecrmDashboardVisible';
import { usePlatformPromos, filterPromosForMobile, filterPromosForDesktop } from '../../hooks/usePlatformPromos';
import { PlatformPromoCarousel, PlatformPromoDashboardCard } from '../../components/platformPromo/PlatformPromoDisplay';
import { PageTitleWithFavorite } from '../../components/layout/NavFavoritePageTitle';
import { StartGuideCard } from '../../components/admin/start-guide/StartGuideCard';
import { useStartGuideCard } from '../../hooks/useStartGuideCard';

export function AdminDashboardPage() {
  const navigate = useNavigate();
  const token = getToken();
  const { tenantName } = useAdminStaffSession();
  const showTelecrmDashboard = useTelecrmDashboardVisible();
  const tenantCaps = useTenantCapabilities();
  const startGuide = useStartGuideCard();
  const { items: promoItems } = usePlatformPromos('admin');
  const mobilePromoItems = useMemo(() => filterPromosForMobile(promoItems), [promoItems]);
  const desktopPromoItems = useMemo(() => filterPromosForDesktop(promoItems), [promoItems]);
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [breakdown, setBreakdown] = useState<DashboardInquiryBreakdown | null>(null);
  const [loading, setLoading] = useState(true);
  const [breakdownLoading, setBreakdownLoading] = useState(true);
  const [breakdownError, setBreakdownError] = useState<string | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);
  const [loadBreakdown, setLoadBreakdown] = useState(false);
  const [drillOpen, setDrillOpen] = useState(false);
  const [drillRequest, setDrillRequest] = useState<DashboardDrillRequest | null>(null);

  const openDrill = (kind: DashboardDrillKind, initialMonth?: string, range?: { fromYmd: string; toYmd: string }) => {
    setDrillRequest({
      kind,
      initialMonth: initialMonth ?? kstMonthKeyNow(),
      initialFromYmd: range?.fromYmd,
      initialToYmd: range?.toYmd,
    });
    setDrillOpen(true);
  };

  useEffect(() => {
    if (!token) return;
    return runWhenIdle(() => setLoadBreakdown(true));
  }, [token]);

  useEffect(() => {
    if (!token) return;
    getDashboardStats(token)
      .then((data) => {
        setStats(data);
        setApiError(null);
      })
      .catch((err) => {
        setStats({
          todayCount: 0,
          unassignedCount: 0,
          todaySales: 0,
          monthSales: 0,
          salesByTeamLeader: [],
          dailySales: [],
          happyCallOverdueCount: 0,
          happyCallPendingBeforeDeadlineCount: 0,
          teamLeaderWorkloadThisMonth: [],
          teamLeaderDayOffToday: [],
          teamMembersDailyRosterRestToday: [],
          dailyRosterModeActive: false,
        });
        setApiError(err instanceof Error ? err.message : '서버에 연결할 수 없습니다.');
      })
      .finally(() => setLoading(false));
  }, [token]);

  useEffect(() => {
    if (!token || !loadBreakdown) {
      if (!token) {
        setBreakdown(null);
        setBreakdownLoading(false);
      }
      return;
    }
    setBreakdownLoading(true);
    getDashboardInquiryBreakdown(token)
      .then((data) => {
        setBreakdown(data);
        setBreakdownError(null);
      })
      .catch((err) => {
        setBreakdown(null);
        setBreakdownError(err instanceof Error ? err.message : '접수 분석을 불러올 수 없습니다.');
      })
      .finally(() => setBreakdownLoading(false));
  }, [token, loadBreakdown]);

  const salesAnalytics = (
    <DashboardSalesAnalyticsGrid
      stats={stats}
      loading={loading}
      breakdown={breakdown}
      breakdownLoading={breakdownLoading}
      breakdownError={breakdownError}
      onOpenDrill={(kind, initialMonth) => openDrill(kind, initialMonth)}
    />
  );

  return (
    <div className="min-w-0 w-full">
      <div className={`${startGuide.visible ? 'mb-3 lg:mb-4' : 'mb-6 lg:mb-8'} flex flex-wrap items-center gap-2 lg:gap-3 min-w-0`}>
        <PageTitleWithFavorite label="대시보드">
          <h1 className="text-fluid-xl lg:text-fluid-2xl font-extrabold tracking-tight text-slate-900 flex items-baseline gap-2 whitespace-nowrap min-w-0">
            <span className="truncate">{tenantName ? tenantName : 'Dashboard'}</span>
            {tenantName ? <span className="text-fluid-lg font-medium text-slate-400 tracking-normal shrink-0">Dashboard</span> : null}
          </h1>
        </PageTitleWithFavorite>
        <span className="shrink-0 inline-flex items-center rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-bold text-indigo-600 tracking-widest uppercase ring-1 ring-inset ring-indigo-500/10">
          Workspace
        </span>
        <span className="text-[12px] font-medium text-slate-400 hidden sm:block shrink-0">
          {new Date().toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: 'long', day: 'numeric', weekday: 'short' })}
        </span>
      </div>

      {startGuide.visible ? <StartGuideCard progress={startGuide.progress} onDismiss={startGuide.dismiss} /> : null}

      {apiError ? (
        <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-lg text-red-700 text-fluid-sm">
          {apiError}
        </div>
      ) : null}

      {/* 모바일 — 기존 세로 순서 유지 */}
      <div className="lg:hidden space-y-4">
        {showTelecrmDashboard && canAccessTelecrm(tenantCaps.telecrm) ? (
          <Link
            to="/m/quote"
            onClick={(e) => {
              if (!shouldOverlayMobileCrm()) return;
              e.preventDefault();
              openMobileCrm();
            }}
            className="block rounded-2xl bg-[#1f4fb8] px-3 py-2 text-fluid-sm font-semibold text-white shadow-card"
          >
            📱 모바일 CRM · 견적 문구 · 내 문구 · AI 견적 · 평수 ›
          </Link>
        ) : null}
        {mobilePromoItems.length > 0 ? <PlatformPromoCarousel items={mobilePromoItems} /> : null}
        <DashboardAuxBlocksGrid showTelecrmDashboard={showTelecrmDashboard} />
        <DashboardOpsHourlyStrip onOpenDetail={(range) => openDrill('ops-hourly', undefined, range)} />
        <DashboardKpiGrid stats={stats} loading={loading} navigate={navigate} compact />
        {salesAnalytics}
        {token ? <DashboardChangeHistory token={token} compact /> : null}
      </div>

      {/* PC — 왼쪽은 배너(운영 시간대와 같은 폭) + 본문, 오른쪽은 숫자 카드 2열 2행 */}
      <div className="hidden lg:grid lg:grid-cols-[minmax(0,1fr)_468px] lg:gap-5 lg:items-start">
        <div className="min-w-0 space-y-5">
          {desktopPromoItems.length > 0 ? (
            <PlatformPromoDashboardCard items={desktopPromoItems} layout="banner" />
          ) : null}
          <DashboardOpsHourlyStrip onOpenDetail={(range) => openDrill('ops-hourly', undefined, range)} />
          {salesAnalytics}
        </div>
        <aside className="min-w-0 self-start space-y-5">
          <DashboardKpiGrid stats={stats} loading={loading} navigate={navigate} compact columns={2} />
          <DashboardAuxBlocksGrid showTelecrmDashboard={showTelecrmDashboard} />
          {token ? <DashboardChangeHistory token={token} variant="sidebar" /> : null}
        </aside>
      </div>

      <DashboardDrilldownModal
        open={drillOpen}
        request={drillRequest}
        onClose={() => setDrillOpen(false)}
        authToken={token}
      />
    </div>
  );
}

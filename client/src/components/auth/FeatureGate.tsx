import { Navigate, useLocation } from 'react-router-dom';
import type { ReactNode } from 'react';
import type { TenantFeatureModuleId } from '@shared/tenantFeatureModules';
import { getModuleVisibility } from '@shared/tenantModuleVisibility';
import { useTenantCapabilities } from '../../hooks/useTenantCapabilities';
import { PlanLockedNotice } from './PlanLockedNotice';

type Props = {
  module: TenantFeatureModuleId;
  children: ReactNode;
  /** 기능 off 시 이동 경로 (기본: 관리자 대시보드) */
  redirectTo?: string;
  /** 기능 off 시 redirect 대신 표시 (팝업 등) */
  fallback?: ReactNode;
  /** 플랜 잠금일 때 잠금 안내 대신 보여 줄 화면 (예: 메시지 → 운영팀 대화만) */
  lockedFallback?: ReactNode;
};

/** 테넌트 기능 모듈 off 시 redirectTo 로 돌려보냄 */
export function FeatureGate({ module, children, redirectTo = '/admin/dashboard', fallback, lockedFallback }: Props) {
  const { features, plan } = useTenantCapabilities();
  const location = useLocation();

  if (features === null) {
    return (
      <div className="p-8 text-center text-fluid-sm text-gray-500">메뉴 권한 확인 중…</div>
    );
  }

  const visibility = plan ? getModuleVisibility(module, plan, features) : null;
  if (visibility?.state === 'enabled' || (!visibility && features.includes(module))) {
    return <>{children}</>;
  }
  if (visibility?.state === 'locked') {
    if (lockedFallback) return <>{lockedFallback}</>;
    return <PlanLockedNotice module={module} planLabel={visibility.requiredPlanLabel ?? ''} />;
  }

  if (fallback) return <>{fallback}</>;
  const target =
    redirectTo.startsWith('/team') && !redirectTo.includes('?') && location.search
      ? `${redirectTo}${location.search}`
      : redirectTo;
  return (
    <Navigate
      to={target}
      replace
      state={{ featureDisabled: module, from: location.pathname + location.search }}
    />
  );
}

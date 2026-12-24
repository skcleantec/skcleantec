import { useEffect } from 'react';
import { markOrderFormSettingsSeen, startGuideScope } from '../utils/startGuideStorage';
import { useAdminStaffSession } from './useAdminStaffSession';
import { useTenantCapabilities } from './useTenantCapabilities';

/** 발주서설정 화면을 열었다는 것을 이 브라우저에 적어 둔다 — 대시보드 시작 카드의 「발주서 문구 확인」 단계 */
export function useMarkOrderFormSettingsSeen(): void {
  const { tenantSlug } = useTenantCapabilities();
  const { userId } = useAdminStaffSession();
  const scope = startGuideScope(tenantSlug, userId);
  useEffect(() => {
    markOrderFormSettingsSeen(scope);
  }, [scope]);
}

import { Navigate, useLocation } from 'react-router-dom';
import { isCbiseoStaffNativeApp } from '../../../utils/cbiseoNativeApp';

/**
 * `www.cbiseo.com/crm` — CRM만 쓰는 입구.
 * 휴대폰·직원 앱은 모바일 CRM(/m/quote), PC는 관리자 메뉴 없이 텔레CRM(/admin/crm?standalone=1)으로 보낸다.
 * 로그인이 안 돼 있으면 각 화면이 로그인 뒤 그 화면으로 다시 돌아온다.
 */
export function CrmShortcutEntry() {
  const location = useLocation();
  const phone =
    isCbiseoStaffNativeApp() ||
    (typeof window !== 'undefined' && !window.matchMedia('(min-width: 1024px)').matches);
  if (phone) return <Navigate to="/m/quote" replace />;
  const params = new URLSearchParams(location.search);
  params.set('standalone', '1');
  return <Navigate to={`/admin/crm?${params.toString()}`} replace />;
}

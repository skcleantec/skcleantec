import { Navigate, useLocation } from 'react-router-dom';
import { isCbiseoStaffNativeApp } from '../../../utils/cbiseoNativeApp';
import { getToken } from '../../../stores/auth';
import { rememberResumeTarget } from '../../../api/sessionGate';

/**
 * `www.cbiseo.com/crm` — CRM만 쓰는 입구.
 * 휴대폰·직원 앱은 모바일 CRM(/m/quote), PC는 관리자 메뉴 없이 텔레CRM(/admin/crm?standalone=1)으로 보낸다.
 * 로그인이 풀려 있으면 곧장 로그인 화면으로 보내고, 로그인(아이디·카카오·구글)이 끝나면 그 CRM으로 돌아온다.
 */
export function CrmShortcutEntry() {
  const location = useLocation();
  const phone =
    isCbiseoStaffNativeApp() ||
    (typeof window !== 'undefined' && !window.matchMedia('(min-width: 1024px)').matches);
  let pathname = '/m/quote';
  let search = '';
  if (!phone) {
    const params = new URLSearchParams(location.search);
    params.set('standalone', '1');
    pathname = '/admin/crm';
    search = `?${params.toString()}`;
  }
  if (!getToken()) {
    rememberResumeTarget(pathname, search);
    return <Navigate to="/login" state={{ from: { pathname, search, hash: '' } }} replace />;
  }
  return <Navigate to={`${pathname}${search}`} replace />;
}

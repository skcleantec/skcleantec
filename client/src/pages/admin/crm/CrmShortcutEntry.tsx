import { Navigate, useLocation } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { isCbiseoStaffNativeApp } from '../../../utils/cbiseoNativeApp';
import { getToken } from '../../../stores/auth';
import { rememberResumeTarget } from '../../../api/sessionGate';
import { tryRestoreCrmSession } from '../../../auth/crmSessionRestore';

/**
 * `www.cbiseo.com/crm` — CRM만 쓰는 입구.
 * 휴대폰·직원 앱은 모바일 CRM(/m/quote), PC는 관리자 메뉴 없이 텔레CRM(/admin/crm?standalone=1)으로 보낸다.
 * 로그인이 풀려 있으면 곧장 로그인 화면으로 보내고, 로그인(아이디·카카오·구글)이 끝나면 그 CRM으로 돌아온다.
 */
export function CrmShortcutEntry() {
  const location = useLocation();
  const [ready, setReady] = useState(() => Boolean(getToken()));
  const phone =
    isCbiseoStaffNativeApp() ||
    (typeof window !== 'undefined' && !window.matchMedia('(min-width: 1024px)').matches);
  // 오토봇 「CRM에서 채팅방 열기」(/crm?miso=고객번호) — 휴대폰은 텔레CRM 앱의 미소 방으로 보낸다
  const misoId = (new URLSearchParams(location.search).get('miso') ?? '').replace(/\D/g, '');
  const phoneMiso = phone && /^\d{5,10}$/.test(misoId);

  useEffect(() => {
    if (phoneMiso) window.location.replace(`/go/miso.html?id=${misoId}`);
  }, [phoneMiso, misoId]);

  useEffect(() => {
    if (getToken()) return; // 이미 로그인 — ready 는 처음부터 true
    let cancel = false;
    void tryRestoreCrmSession().finally(() => {
      if (!cancel) setReady(true);
    });
    return () => {
      cancel = true;
    };
  }, []);
  let pathname = '/m/quote';
  let search = '';
  if (!phone) {
    const params = new URLSearchParams(location.search);
    params.set('standalone', '1');
    pathname = '/admin/crm';
    search = `?${params.toString()}`;
  }
  if (phoneMiso || !ready) return null;
  if (!getToken()) {
    rememberResumeTarget(pathname, search);
    return <Navigate to="/login" state={{ from: { pathname, search, hash: '' } }} replace />;
  }
  return <Navigate to={`${pathname}${search}`} replace />;
}

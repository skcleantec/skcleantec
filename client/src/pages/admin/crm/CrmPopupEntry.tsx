import { useEffect, useState, useSyncExternalStore } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { getToken, subscribeAdminAuth } from '../../../stores/auth';
import { tryRestoreCrmSession } from '../../../auth/crmSessionRestore';
import {
  TenantCapabilitiesProvider,
} from '../../../hooks/useTenantCapabilities';
import { useStandaloneTenantCapabilities } from '../../../hooks/useStandaloneTenantCapabilities';
import { arrangeCrmPopupLeftHalf, fitCrmPopupWindow } from '../../../utils/crmSoomgoSplitLayout';
import { StaffAppPcOnlyScreen } from '../../../components/auth/StaffAppPcOnlyScreen';
import { isCbiseoStaffNativeApp } from '../../../utils/cbiseoNativeApp';
import { registerTelecrmPopupWindow } from '../../../utils/openTelecrmWindow';
import { BankDepositLiveToast } from '../../../components/bank-deposit/BankDepositLiveToast';
import { CrmPage } from './CrmPage';
import { useCrmSessionKeepAlive } from '../../../hooks/useCrmSessionKeepAlive';

/**
 * 텔레CRM 전용 진입 — 팝업·세션 만료 시 로그인 후 `/admin/crm?popup=1` 복귀.
 * AdminLayout 밖에서 동작하므로 인증·테넌트 기능 목록을 여기서 제공한다.
 */
export function CrmPopupEntry() {
  const location = useLocation();
  const token = useSyncExternalStore(subscribeAdminAuth, getToken, () => null);
  const [restoreSettled, setRestoreSettled] = useState(() => Boolean(getToken()));
  const tenantCapabilities = useStandaloneTenantCapabilities(token);
  useCrmSessionKeepAlive(Boolean(token));

  useEffect(() => {
    if (token) {
      setRestoreSettled(true);
      return;
    }
    let cancel = false;
    void tryRestoreCrmSession().finally(() => {
      if (!cancel) setRestoreSettled(true);
    });
    return () => {
      cancel = true;
    };
  }, [token]);

  useEffect(() => {
    registerTelecrmPopupWindow();
  }, []);

  useEffect(() => {
    document.documentElement.dataset.telecrmPopup =
      new URLSearchParams(location.search).get('popup') === '1' ? '1' : '';
    return () => {
      delete document.documentElement.dataset.telecrmPopup;
    };
  }, [location.search]);

  useEffect(() => {
    if (new URLSearchParams(location.search).get('popup') !== '1') return;
    // 미소 연동 중에는 창 배치를 미소 쪽(CrmPage)이 맡는다 — 여기서 꽉 채우면 줄인 창이 도로 커진다.
    if (new URLSearchParams(location.search).get('misoBar') === '1') return;
    const soomgoBar = new URLSearchParams(location.search).get('soomgoBar') === '1';
    const run = () => {
      if (soomgoBar) {
        arrangeCrmPopupLeftHalf();
      } else {
        fitCrmPopupWindow();
      }
    };
    run();
    const t = window.setTimeout(run, 150);
    const t2 = window.setTimeout(run, 450);
    return () => {
      window.clearTimeout(t);
      window.clearTimeout(t2);
    };
  }, [location.search]);

  if (!token && !restoreSettled) return null;
  if (!token) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (isCbiseoStaffNativeApp()) {
    return <StaffAppPcOnlyScreen />;
  }

  return (
    <TenantCapabilitiesProvider value={tenantCapabilities}>
      <CrmPage />
      {/* PC CRM 전용 — 통화 중에도 입금이 들어오면 바로 안다 */}
      <BankDepositLiveToast
        token={token}
        enabled={Boolean(tenantCapabilities.features?.includes('mod_bank_deposit'))}
        className="max-lg:hidden"
        onOpen={() => window.open('/admin/inquiries/deposits', '_blank', 'noopener')}
      />
    </TenantCapabilitiesProvider>
  );
}

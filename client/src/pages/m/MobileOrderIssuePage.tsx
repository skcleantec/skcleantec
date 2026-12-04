import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { getToken } from '../../stores/auth';
import { getMe } from '../../api/auth';
import type { AuthMeSnapshot } from '../../api/authMeSnapshot';
import { AdminStaffSessionProvider } from '../../hooks/useAdminStaffSession';
import { TenantCapabilitiesProvider } from '../../hooks/useTenantCapabilities';
import { useCrmSessionKeepAlive } from '../../hooks/useCrmSessionKeepAlive';
import { OrderIssueInlinePanel, type CrmOrderIssueSeed } from '../../components/orderform/OrderIssueInlinePanel';
import type { TelecrmUserCapabilities } from '@shared/telecrmTenantPolicy';

/**
 * 모바일 발주서 발급 — 마케터 앱(통화 상세·접수 상세·부재보류)에서 연다.
 * 주소 뒤 값으로 미리 채움: inquiryId, name, phone, address, pyeong, date(YYYY-MM-DD), source, total(원)
 * 발급 후 화면(링크 복사·문자·알림톡·새로 발급)은 PC CRM 발주서 발급과 같다.
 */
export function MobileOrderIssuePage() {
  const [params] = useSearchParams();
  const token = getToken();
  const [me, setMe] = useState<AuthMeSnapshot | null>(null);
  useCrmSessionKeepAlive();

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    void getMe(token)
      .then((snap) => {
        if (!cancelled) setMe(snap);
      })
      .catch(() => {
        if (!cancelled) setMe({});
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const seed = useMemo<CrmOrderIssueSeed>(() => {
    const pick = (k: string) => params.get(k)?.trim() || undefined;
    return {
      customerName: pick('name'),
      customerPhone: pick('phone'),
      address: pick('address'),
      areaPyeong: pick('pyeong'),
      preferredDate: pick('date'),
      leadSource: pick('source'),
      totalAmount: pick('total'),
    };
  }, [params]);
  const inquiryId = params.get('inquiryId')?.trim() || undefined;

  if (!me) {
    return <p className="px-4 py-10 text-center text-fluid-sm text-slate-500">불러오는 중</p>;
  }

  return (
    <TenantCapabilitiesProvider
      value={{
        features: Array.isArray(me.features) ? me.features : null,
        plan: me.tenant?.plan ?? null,
        tenantSlug: me.tenant?.slug ?? null,
        telecrm: (me.telecrm as TelecrmUserCapabilities | undefined) ?? null,
      }}
    >
      <AdminStaffSessionProvider
        value={{
          ready: Boolean(me.role),
          tenantName: me.tenant?.displayName ?? me.tenant?.name ?? null,
          role: me.role ?? null,
          staffMe: null,
          isTenantOwner: Boolean(me.isTenantOwner),
          isSuperAdmin: Boolean(me.isSuperAdmin),
          canCrmSettings: false,
          userId: me.id ?? null,
          userName: me.name ?? null,
          userPhone: me.phone ?? null,
          userEmail: me.email ?? null,
        }}
      >
        <div className="mx-auto w-full max-w-[560px] bg-white px-3 pb-24 pt-3">
          <OrderIssueInlinePanel pendingInquiryId={inquiryId} crmSeed={seed} compact hideTitle />
        </div>
      </AdminStaffSessionProvider>
    </TenantCapabilitiesProvider>
  );
}

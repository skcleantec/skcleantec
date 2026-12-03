import { prisma } from '../../lib/prisma.js';
import { assertTenantStaffLoginAllowed } from '../tenants/tenant.service.js';
import { touchCrmRefreshCookie } from './crmRefreshSession.db.js';
import type { CrmRenewAccount, CrmRenewDeps } from './crmSessionRenew.js';

/** 토큰의 사용자·업체로만 조회한다. id만으로 찾지 않는다. */
export async function loadCrmRenewAccount(userId: string, tenantId: string): Promise<CrmRenewAccount | null> {
  const user = await prisma.user.findFirst({
    where: { id: userId, tenantId },
    select: {
      id: true,
      email: true,
      role: true,
      isActive: true,
      isTenantOwner: true,
      platformSupportAccessId: true,
      tenantId: true,
      hireDate: true,
      resignationDate: true,
      staffAuthVersion: true,
      tenant: {
        select: {
          id: true,
          status: true,
          suspendReason: true,
          billingAccessBlockedAt: true,
        },
      },
    },
  });
  if (!user) return null;
  return user;
}

export const crmSessionRenewDeps: CrmRenewDeps = {
  loadAccount: loadCrmRenewAccount,
  assertTenantAllowed: (tenant) => assertTenantStaffLoginAllowed(tenant),
  persistCrmRefresh: touchCrmRefreshCookie,
};

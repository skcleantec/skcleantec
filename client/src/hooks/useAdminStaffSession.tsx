import { createContext, useContext, type ReactNode } from 'react';
import type { StaffAdminMeFields } from '../utils/staffAdminAccess';
import { hasMarketerPermission } from '@shared/marketerPermissions';

export type AdminStaffSessionValue = {
  /** /auth/me 완료 전 */
  ready: boolean;
  tenantName: string | null;
  role: string | null;
  staffMe: StaffAdminMeFields | null;
  isTenantOwner: boolean;
  isSuperAdmin: boolean;
  /** 플랫폼 「지원 접속」으로 들어온 세션 — 업체 사용자용 안내를 띄우지 않는다 */
  isPlatformSupportAccess?: boolean;
  canCrmSettings: boolean;
  userId: string | null;
  userName: string | null;
  userPhone: string | null;
  userEmail: string | null;
};

const defaultValue: AdminStaffSessionValue = {
  ready: false,
  tenantName: null,
  role: null,
  staffMe: null,
  isTenantOwner: false,
  isSuperAdmin: false,
  canCrmSettings: false,
  userId: null,
  userName: null,
  userPhone: null,
  userEmail: null,
};

const AdminStaffSessionContext = createContext<AdminStaffSessionValue>(defaultValue);

export function AdminStaffSessionProvider({
  value,
  children,
}: {
  value: AdminStaffSessionValue;
  children: ReactNode;
}) {
  return <AdminStaffSessionContext.Provider value={value}>{children}</AdminStaffSessionContext.Provider>;
}

export function useAdminStaffSession(): AdminStaffSessionValue {
  return useContext(AdminStaffSessionContext);
}

/** /auth/me 응답에서 CRM 설정 링크 노출 여부 */
export function resolveCanCrmSettingsFromMe(u: {
  role?: string;
  marketerPermissions?: StaffAdminMeFields['marketerPermissions'];
}): boolean {
  const role = typeof u.role === 'string' ? u.role : null;
  if (role === 'ADMIN') return true;
  if (role === 'MARKETER' && u.marketerPermissions) {
    return hasMarketerPermission(role, u.marketerPermissions, 'crm.settings');
  }
  return false;
}

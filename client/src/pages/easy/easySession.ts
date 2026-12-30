import { createContext, useContext } from 'react';

export type EasySession = {
  tenantSlug: string | null;
  tenantName: string | null;
  uiMode: string | null;
  plan: string | null;
  /** 켜져 있는 기능. 아직 모르면 null — 그동안은 잠그지 않는다 */
  features: readonly string[] | null;
  /** 사장이 현장 담당인 업체 */
  solo: boolean;
};
export const EasySessionContext = createContext<EasySession>({ tenantSlug: null, tenantName: null, uiMode: null, plan: null, features: null, solo: false });
export const useEasySession = () => useContext(EasySessionContext);

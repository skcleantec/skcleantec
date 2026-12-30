import { createContext, useContext } from 'react';

export type EasySession = { tenantSlug: string | null; tenantName: string | null; uiMode: string | null };
export const EasySessionContext = createContext<EasySession>({ tenantSlug: null, tenantName: null, uiMode: null });
export const useEasySession = () => useContext(EasySessionContext);

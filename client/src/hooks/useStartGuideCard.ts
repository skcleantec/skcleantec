import { useCallback, useEffect, useState } from 'react';
import {
  START_GUIDE_CHANGE_EVENT,
  dismissStartGuide,
  getStartGuideState,
  markStartGuideCompleted,
  startGuideScope,
} from '../utils/startGuideStorage';
import { useAdminStaffSession } from './useAdminStaffSession';
import { useTenantCapabilities } from './useTenantCapabilities';
import { useTenantStartProgress, type TenantStartProgress } from './useTenantStartProgress';

export type StartGuideCardState = {
  /** 카드를 그릴지 — 관리자(ADMIN)이고, 닫지 않았고, 마지막 단계 전일 때만 */
  visible: boolean;
  progress: TenantStartProgress;
  dismiss: () => void;
};

/** 대시보드 「시작 카드」 노출 판단. 닫았거나 이미 끝난 업체는 서버에 묻지 않는다 */
export function useStartGuideCard(): StartGuideCardState {
  const { ready, role, userId, isPlatformSupportAccess } = useAdminStaffSession();
  const { tenantSlug } = useTenantCapabilities();
  const scope = startGuideScope(tenantSlug, userId);

  const [stored, setStored] = useState(() => getStartGuideState(scope));
  useEffect(() => {
    const sync = () => setStored(getStartGuideState(scope));
    sync();
    window.addEventListener(START_GUIDE_CHANGE_EVENT, sync);
    return () => window.removeEventListener(START_GUIDE_CHANGE_EVENT, sync);
  }, [scope]);

  const eligible =
    ready &&
    role === 'ADMIN' &&
    !isPlatformSupportAccess &&
    Boolean(scope) &&
    !stored.dismissed &&
    !stored.completed;

  const progress = useTenantStartProgress({ enabled: eligible });

  const finished = !progress.loading && !progress.error && progress.hasOrderForm;
  useEffect(() => {
    if (eligible && finished) markStartGuideCompleted(scope);
  }, [eligible, finished, scope]);

  const dismiss = useCallback(() => dismissStartGuide(scope), [scope]);

  return {
    visible: eligible && !progress.loading && !progress.error && !progress.hasOrderForm,
    progress,
    dismiss,
  };
}

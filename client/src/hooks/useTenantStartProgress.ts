import { useEffect, useState } from 'react';
import { getInquiries } from '../api/inquiries';
import { getOrderForms } from '../api/orderform';
import { getToken } from '../stores/auth';
import {
  START_GUIDE_CHANGE_EVENT,
  getStartGuideState,
  startGuideScope,
} from '../utils/startGuideStorage';
import { useAdminStaffSession } from './useAdminStaffSession';
import { useTenantCapabilities } from './useTenantCapabilities';

export type TenantStartProgress = {
  /** 아직 확인 전(또는 enabled=false) — 이 동안에는 아무것도 그리지 않는다 */
  loading: boolean;
  /** 확인 실패 — 안내를 띄우지 않는다 */
  error: boolean;
  hasInquiry: boolean;
  hasOrderForm: boolean;
  sawOrderFormSettings: boolean;
  /** 가입(항상 완료) 포함 0~4 */
  doneCount: number;
  allDone: boolean;
};

type Options = {
  /** false 면 서버에 묻지 않는다 */
  enabled?: boolean;
  /** 접수가 있는지만 확인 (발주서 목록은 묻지 않음) */
  inquiryOnly?: boolean;
};

type Counts = { status: 'idle' | 'loading' | 'done' | 'error'; hasInquiry: boolean; hasOrderForm: boolean };

const IDLE: Counts = { status: 'idle', hasInquiry: false, hasOrderForm: false };

function hasAny(body: unknown): boolean {
  if (!body || typeof body !== 'object') return false;
  const row = body as { total?: unknown; items?: unknown };
  if (typeof row.total === 'number' && row.total > 0) return true;
  return Array.isArray(row.items) && row.items.length > 0;
}

/**
 * 새 업체의 시작 단계 진행 — 접수·발주서가 한 건이라도 있는지만 가볍게 확인한다.
 * 기존 목록 주소를 1건만 요청해 `total` 을 읽는다 (화면이 열릴 때 한 번, 다시 묻지 않음).
 */
export function useTenantStartProgress(options: Options = {}): TenantStartProgress {
  const enabled = options.enabled !== false;
  const inquiryOnly = options.inquiryOnly === true;
  const token = getToken();
  const { tenantSlug } = useTenantCapabilities();
  const { userId } = useAdminStaffSession();
  const scope = startGuideScope(tenantSlug, userId);

  const [counts, setCounts] = useState<Counts>(IDLE);
  const [sawOrderFormSettings, setSawOrderFormSettings] = useState(
    () => getStartGuideState(scope).sawOrderFormSettings,
  );

  useEffect(() => {
    const sync = () => setSawOrderFormSettings(getStartGuideState(scope).sawOrderFormSettings);
    sync();
    window.addEventListener(START_GUIDE_CHANGE_EVENT, sync);
    return () => window.removeEventListener(START_GUIDE_CHANGE_EVENT, sync);
  }, [scope]);

  useEffect(() => {
    if (!enabled || !token) {
      setCounts(IDLE);
      return;
    }
    let cancelled = false;
    setCounts({ ...IDLE, status: 'loading' });
    Promise.all([
      getInquiries(token, { datePreset: 'all', limit: 1 }) as Promise<unknown>,
      inquiryOnly ? Promise.resolve(null) : getOrderForms(token, { limit: 1 }),
    ])
      .then(([inquiries, orderForms]) => {
        if (cancelled) return;
        setCounts({ status: 'done', hasInquiry: hasAny(inquiries), hasOrderForm: hasAny(orderForms) });
      })
      .catch(() => {
        if (!cancelled) setCounts({ ...IDLE, status: 'error' });
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, inquiryOnly, token]);

  const doneCount =
    1 + (sawOrderFormSettings ? 1 : 0) + (counts.hasInquiry ? 1 : 0) + (counts.hasOrderForm ? 1 : 0);

  return {
    loading: counts.status === 'idle' || counts.status === 'loading',
    error: counts.status === 'error',
    hasInquiry: counts.hasInquiry,
    hasOrderForm: counts.hasOrderForm,
    sawOrderFormSettings,
    doneCount,
    allDone: doneCount >= 4,
  };
}

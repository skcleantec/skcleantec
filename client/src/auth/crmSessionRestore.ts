import { API } from '../api/apiPrefix';
import { getToken, setToken } from '../stores/auth';
import { isCrmLongSessionPath } from '@shared/staffSessionEnd';

export type CrmRestoreResult = 'restored' | 'rejected' | 'unavailable';

let flight: Promise<CrmRestoreResult> | null = null;

async function postRestoreOnce(): Promise<CrmRestoreResult> {
  let res: Response;
  try {
    res = await fetch(`${API}/auth/crm-session/restore`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
    });
  } catch {
    return 'unavailable';
  }
  if (res.status === 401) return 'rejected';
  if (!res.ok) return 'unavailable';
  const data = (await res.json().catch(() => null)) as { token?: unknown } | null;
  const next = typeof data?.token === 'string' ? data.token : '';
  if (!next) return 'rejected';
  setToken(next);
  return 'restored';
}

async function restoreOnce(): Promise<CrmRestoreResult> {
  const first = await postRestoreOnce();
  if (first !== 'unavailable') return first;
  await new Promise((resolve) => setTimeout(resolve, 400));
  return postRestoreOnce();
}

/**
 * 저장소가 비었거나 접근 토큰이 거절됐을 때 httpOnly 쿠키로 다시 로그인한다.
 * 여러 호출이 겹치면 한 번만 요청한다.
 */
export function tryRestoreCrmSession(opts?: { replace?: boolean }): Promise<CrmRestoreResult> {
  if (typeof window === 'undefined') return Promise.resolve('rejected');
  if (!isCrmLongSessionPath(window.location.pathname)) return Promise.resolve('rejected');
  if (!opts?.replace && getToken()) return Promise.resolve('restored');
  if (flight) return flight;
  flight = restoreOnce().finally(() => {
    flight = null;
  });
  return flight;
}

export async function logoutCrmRefreshCookie(): Promise<void> {
  try {
    await fetch(`${API}/auth/crm-session/logout`, {
      method: 'POST',
      credentials: 'include',
      keepalive: true,
    });
  } catch {
    /* 네트워크가 끊겨도 로컬 세션은 비운다 */
  }
}

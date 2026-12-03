import { useEffect } from 'react';
import { API } from '../api/apiPrefix';
import { getToken, setToken } from '../stores/auth';
import { tryRestoreCrmSession } from '../auth/crmSessionRestore';
import { shouldEndStaffSessionOnHttp } from '@shared/staffSessionEnd';

/**
 * CRM을 쓰는 동안 로그인을 계속 이어 준다.
 * 서버가 지금 로그인을 확인하고 새 로그인 열쇠(기간 연장)를 내주면 바꿔 끼운다.
 * 실패(서버 준비 전·네트워크)는 조용히 넘긴다 — 로그아웃시키지 않는다.
 */
const LAST_KEY = 'sk_crm_session_renewed_at';
const MIN_GAP_MS = 60 * 60 * 1000; // 1시간에 한 번까지
const TICK_MS = 6 * 60 * 60 * 1000; // 켜 둔 채면 6시간마다

let inFlight: Promise<void> | null = null;

function readLast(): number {
  try {
    return Number(localStorage.getItem(LAST_KEY) || 0) || 0;
  } catch {
    return 0;
  }
}

function writeLast(at: number) {
  try {
    localStorage.setItem(LAST_KEY, String(at));
  } catch {
    /* ignore */
  }
}

export function renewCrmSession(force = false): Promise<void> {
  if (inFlight) return inFlight;
  inFlight = runRenew(force).finally(() => {
    inFlight = null;
  });
  return inFlight;
}

async function postRenew(token: string): Promise<Response> {
  return fetch(`${API}/auth/renew-session`, {
    method: 'POST',
    credentials: 'include',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ scope: 'crm' }),
  });
}

async function runRenew(force: boolean): Promise<void> {
  const token = getToken();
  if (!token) {
    await tryRestoreCrmSession();
    return;
  }
  if (!force && Date.now() - readLast() < MIN_GAP_MS) return;
  try {
    let res: Response;
    try {
      res = await postRenew(token);
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 400));
      try {
        res = await postRenew(token);
      } catch {
        return;
      }
    }
    if (!res.ok && !shouldEndStaffSessionOnHttp(res.status)) {
      await new Promise((resolve) => setTimeout(resolve, 400));
      try {
        res = await postRenew(token);
      } catch {
        return;
      }
      if (!res.ok) return;
    }
    if (res.status === 401) {
      await tryRestoreCrmSession({ replace: true });
      return;
    }
    if (!res.ok) return;
    const data = (await res.json().catch(() => null)) as { token?: unknown } | null;
    const next = typeof data?.token === 'string' ? data.token : '';
    if (next && getToken() === token) {
      setToken(next);
      writeLast(Date.now());
    }
  } catch {
    /* 네트워크 오류로는 로그아웃하지 않는다 */
  }
}

export function useCrmSessionKeepAlive(enabled = true) {
  useEffect(() => {
    if (!enabled) return;
    void renewCrmSession();
    const timer = window.setInterval(() => void renewCrmSession(), TICK_MS);
    const onVis = () => {
      if (document.visibilityState === 'visible') void renewCrmSession();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [enabled]);
}

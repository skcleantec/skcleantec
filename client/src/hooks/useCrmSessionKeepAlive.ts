import { useEffect } from 'react';
import { API } from '../api/apiPrefix';
import { getToken, setToken } from '../stores/auth';

/**
 * CRM을 쓰는 동안 로그인을 계속 이어 준다.
 * 서버가 지금 로그인을 확인하고 새 로그인 열쇠(기간 연장)를 내주면 바꿔 끼운다.
 * 실패(서버 준비 전·네트워크)는 조용히 넘긴다 — 로그아웃시키지 않는다.
 */
const LAST_KEY = 'sk_crm_session_renewed_at';
const MIN_GAP_MS = 60 * 60 * 1000; // 1시간에 한 번까지
const TICK_MS = 6 * 60 * 60 * 1000; // 켜 둔 채면 6시간마다

let inFlight = false;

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

export async function renewCrmSession(force = false): Promise<void> {
  const token = getToken();
  if (!token || inFlight) return;
  if (!force && Date.now() - readLast() < MIN_GAP_MS) return;
  inFlight = true;
  try {
    const res = await fetch(`${API}/auth/renew-session`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ scope: 'crm' }),
    });
    if (!res.ok) return;
    const data = (await res.json().catch(() => null)) as { token?: unknown } | null;
    const next = typeof data?.token === 'string' ? data.token : '';
    // 그사이 로그아웃·다른 계정 로그인이 있었으면 바꾸지 않는다.
    if (next && getToken() === token) {
      setToken(next);
      writeLast(Date.now());
    }
  } catch {
    /* ignore */
  } finally {
    inFlight = false;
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

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  isMisoWebExtensionReady,
  misoWebExtensionVersion,
  misoWebPlace,
  misoWebSplitBounds,
  misoWebStatus,
  type MisoWebStatus,
} from '../api/misoWeb';

/**
 * 미소 웹(크롬 확장) 연결 상태.
 * - available: 확장이 깔려 있고 버전이 맞음 → 미소 모드는 LD 대신 웹으로 일한다.
 * - status: 미소 창 로그인·열린 방 (6초마다)
 */
export function useMisoWeb(enabled: boolean) {
  const [available, setAvailable] = useState(() => isMisoWebExtensionReady());
  const [version, setVersion] = useState<string | null>(() => misoWebExtensionVersion());
  const [status, setStatus] = useState<MisoWebStatus | null>(null);
  const aliveRef = useRef(true);

  // 확장은 페이지보다 늦게 표시를 남길 수 있어 잠깐 동안 다시 본다
  useEffect(() => {
    let n = 0;
    const t = window.setInterval(() => {
      n += 1;
      const ready = isMisoWebExtensionReady();
      setAvailable(ready);
      setVersion(misoWebExtensionVersion());
      if (ready || n > 10) window.clearInterval(t);
    }, 500);
    return () => window.clearInterval(t);
  }, []);

  const refresh = useCallback(async () => {
    if (!isMisoWebExtensionReady()) return null;
    const res = await misoWebStatus();
    if (!aliveRef.current) return null;
    const next: MisoWebStatus = res.ok
      ? { ok: true, loggedIn: res.loggedIn, page: res.page, room: res.room ?? null }
      : { ok: false, code: res.code, error: res.error };
    setStatus(next);
    return next;
  }, []);

  useEffect(() => {
    aliveRef.current = true;
    if (!enabled || !available) return;
    const first = window.setTimeout(() => void refresh(), 0);
    const t = window.setInterval(() => void refresh(), 6000);
    return () => {
      aliveRef.current = false;
      window.clearTimeout(first);
      window.clearInterval(t);
    };
  }, [enabled, available, refresh]);

  /** CRM 창(팝업이면)을 줄이고 미소 창을 오른쪽에 붙인다 */
  const place = useCallback(async (opts: { resizeCrm: boolean; focus?: boolean }) => {
    const split = misoWebSplitBounds();
    if (!split) return false;
    if (opts.resizeCrm) {
      try {
        const s = window.screen as Screen & { availLeft?: number; availTop?: number };
        window.moveTo(Number(s.availLeft ?? 0), Number(s.availTop ?? 0));
        window.resizeTo(split.crmWidth, s.availHeight);
      } catch {
        /* 팝업이 아니면 창 크기를 못 바꾼다 */
      }
    }
    const res = await misoWebPlace(split.miso, opts.focus);
    window.setTimeout(() => void refresh(), 1500);
    return res.ok;
  }, [refresh]);

  return { available, version, status, refresh, place };
}

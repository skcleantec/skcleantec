import { useCallback, useEffect, useRef, useState } from 'react';
import { getToken } from '../../stores/auth';

/** 화면을 열 때와 앱으로 돌아올 때 다시 읽는다. 늦게 온 옛 답은 버린다. */
export function useEasyData<T>(load: (token: string) => Promise<T>, key: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);
  const loadRef = useRef(load);
  loadRef.current = load;

  const reload = useCallback(async () => {
    const token = getToken();
    if (!token) return;
    const mine = ++seq.current;
    try {
      const next = await loadRef.current(token);
      if (mine !== seq.current) return;
      setData(next);
      setError(null);
    } catch (e) {
      if (mine !== seq.current) return;
      setError(e instanceof Error ? e.message : '불러오지 못했어요.');
    }
  }, []);

  useEffect(() => {
    void reload();
    const onShow = () => {
      if (document.visibilityState === 'visible') void reload();
    };
    document.addEventListener('visibilitychange', onShow);
    return () => {
      seq.current += 1;
      document.removeEventListener('visibilitychange', onShow);
    };
  }, [key, reload]);

  return { data, error, reload, setData };
}

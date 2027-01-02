import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fetchAiBotRooms, type AiBotRoomCard } from '../../../api/aiChatbot';
import { getToken } from '../../../stores/auth';
import { ageRooms, isRoomHiddenForMe, mergeRooms } from './aiBotRoomList.logic';
import { useAiBotLive } from './useAiBotLive';

/** 알림이 잇달아 오면 모아서 한 번에 읽는다 */
const GATHER_MS = 150;
/** 한 번에 이보다 많이 바뀌면 전체를 읽는다(서버 MAX_PICK 과 같게) */
const MAX_PICK = 40;
/** 실시간 연결이 살아 있을 때 — 혹시 놓친 것이 있을까 봐 전체를 맞춰 보는 간격 */
const FULL_EVERY_MS = 5 * 60_000;
const TICK_MS = 30_000;

/**
 * 상담봇 방 목록 — 처음에 한 번 전체를 읽고, 그 뒤에는 서버가 「이 방이 바뀌었다」고 알려 준 방만 다시 읽는다.
 * 전체를 다시 읽는 때: 실시간 연결이 (다시) 붙었을 때 · 어느 방인지 모르는 알림 · 창을 오랜만에 다시 볼 때 · 5분마다.
 * 실시간 연결이 끊겨 있으면 30초마다 전체를 읽는다(예전 방식).
 */
export function useAiBotRooms(enabled: boolean, onError?: (message: string) => void, opts?: { /** 내가 「닫기」한 방도 그대로 보여 준다(전체 숫자를 세는 화면) */ keepHidden?: boolean }) {
  const [allRooms, setRooms] = useState<AiBotRoomCard[]>([]);
  /** 내가 「닫기」한 방 → 닫은 시각 */
  const [hidden, setHidden] = useState<Record<string, string>>({});
  const [loaded, setLoaded] = useState(false);
  const pending = useRef<{ all: boolean; chats: Set<string> }>({ all: false, chats: new Set() });
  const running = useRef<Promise<void> | null>(null);
  const timer = useRef(0);
  const lastFull = useRef(0);
  const online = useRef(false);
  const alive = useRef(true);
  const on = useRef(enabled);
  on.current = enabled;
  const fail = useRef(onError);
  fail.current = onError;

  /** 쌓인 것을 차례로 읽는다 — 한 번에 하나만(늦게 온 옛 답이 새 답을 덮지 않게) */
  const flush = useCallback((): Promise<void> => {
    window.clearTimeout(timer.current);
    if (running.current) return running.current;
    const run = (async () => {
      while (alive.current && on.current && (pending.current.all || pending.current.chats.size)) {
        const t = getToken();
        if (!t) return;
        const asked = [...pending.current.chats];
        const all = pending.current.all || asked.length > MAX_PICK;
        pending.current = { all: false, chats: new Set() };
        try {
          const r = await fetchAiBotRooms(t, all ? undefined : asked);
          if (!alive.current) return;
          if (r.hidden) setHidden(r.hidden);
          if (all) {
            lastFull.current = Date.now();
            setRooms(r.items);
            setLoaded(true);
          } else setRooms((cur) => mergeRooms(cur, asked, r.items));
        } catch (e) {
          // 놓친 채로 두지 않게 다음에 전체를 읽는다
          lastFull.current = 0;
          if (all) fail.current?.(e instanceof Error ? e.message : '대화 목록을 불러오지 못했어요.');
          return;
        }
      }
    })().finally(() => {
      running.current = null;
    });
    running.current = run;
    return run;
  }, []);

  const later = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void flush(), GATHER_MS);
  }, [flush]);

  /** 목록 전체를 다시 읽는다 — 이미 읽는 중이면 끝난 뒤 한 번 더 */
  const reload = useCallback(async () => {
    pending.current.all = true;
    await flush();
    if (pending.current.all) await flush();
  }, [flush]);

  useAiBotLive(
    (what, chats) => {
      if (what === 'chat' || !on.current) return;
      if (chats) for (const c of chats) pending.current.chats.add(c);
      else pending.current.all = true;
      later();
    },
    (connected) => {
      online.current = connected;
      if (!connected || !on.current) return;
      pending.current.all = true;
      later();
    },
  );

  useEffect(() => {
    alive.current = true;
    if (!enabled) return;
    void reload();
    const id = window.setInterval(() => {
      setRooms((cur) => ageRooms(cur, Date.now()));
      if (!online.current || Date.now() - lastFull.current >= FULL_EVERY_MS) void reload();
    }, TICK_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastFull.current > 60_000) void reload();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(id);
      window.clearTimeout(timer.current);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [enabled, reload]);
  useEffect(() => () => void (alive.current = false), []);

  const keepHidden = opts?.keepHidden === true;
  const rooms = useMemo(() => (keepHidden ? allRooms : allRooms.filter((r) => !isRoomHiddenForMe(r, hidden))), [allRooms, hidden, keepHidden]);

  return { rooms, loaded, reload };
}

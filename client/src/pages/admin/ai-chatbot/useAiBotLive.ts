import { useEffect, useRef } from 'react';
import { devDirectWsOrigin } from '../../../api/apiPrefix';
import { getToken } from '../../../stores/auth';

function wsUrl(token: string): string {
  const base = (import.meta.env.VITE_WS_URL as string | undefined)?.trim();
  const origin = base ? base.replace(/\/$/, '') : devDirectWsOrigin() || `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}`;
  return `${origin}/ws?token=${encodeURIComponent(token)}`;
}

/**
 * AI 상담봇 실시간 — 서버가 「대화·초안이 바뀌었다(rooms)」「보낼 글이 생겼다(outbox)」고 알리면 바로 부른다.
 * 숨고 연동 확장이 「새 고객 말이 왔다(chat)」고 알릴 때도 부른다. 연결이 끊기면 다시 붙는다.
 * chats: 바뀐 방들(「soomgo:123」). 없으면 어느 방인지 모르는 것 — 전체가 바뀌었다고 본다.
 * onConnected: 실시간 연결이 붙거나 끊길 때
 */
export function useAiBotLive(onEvent: (what: 'rooms' | 'outbox' | 'chat', chats?: string[]) => void, onConnected?: (connected: boolean) => void): void {
  const cb = useRef(onEvent);
  cb.current = onEvent;
  const conn = useRef(onConnected);
  conn.current = onConnected;
  useEffect(() => {
    let ws: WebSocket | null = null;
    let closed = false;
    let retry = 0;
    let timer = 0;
    const connect = () => {
      const token = getToken();
      if (closed || !token) return;
      try {
        ws = new WebSocket(wsUrl(token));
      } catch {
        return;
      }
      ws.onopen = () => {
        retry = 0;
        conn.current?.(true);
      };
      ws.onmessage = (ev) => {
        try {
          const d = JSON.parse(String(ev.data)) as { type?: string; what?: string; title?: string; body?: string; cmd?: string; roomId?: string; chatId?: string; channel?: string; on?: boolean; chats?: unknown };
          // 봇이 사람을 부를 때 — 관제를 보고 있는 화면에 바로 띄운다
          if (d.type === 'aibot:telegram') window.dispatchEvent(new Event('cb-aibot-telegram'));
          if (d.type === 'aibot:settings') window.dispatchEvent(new Event('cb-aibot-settings'));
          if (d.type === 'aibot:runner') window.dispatchEvent(new Event('cb-aibot-runner'));
          if (d.type === 'aibot:alert') window.dispatchEvent(new CustomEvent('cb-aibot-alert', { detail: { title: d.title ?? '', body: d.body ?? '' } }));
          // 관제가 수집 컴퓨터에 시키는 일(즐겨찾기 켜고 끄기 등) — 봇을 돌리는 창만 받아 처리한다
          if (d.type === 'aibot:cmd') window.dispatchEvent(new CustomEvent('cb-aibot-cmd', { detail: d }));
          if (d.type === 'aibot:changed' && (d.what === 'rooms' || d.what === 'outbox')) cb.current(d.what, Array.isArray(d.chats) ? d.chats.filter((c): c is string => typeof c === 'string') : undefined);
        } catch {
          /* 다른 알림은 넘어간다 */
        }
      };
      ws.onclose = (ev) => {
        if (!closed) conn.current?.(false);
        // 인증 거부(4001·4002)면 다시 붙지 않는다 — 로그인은 다른 곳이 처리한다
        if (closed || ev.code === 4001 || ev.code === 4002) return;
        retry = Math.min(retry + 1, 6);
        timer = window.setTimeout(connect, 1000 * 2 ** retry);
      };
    };
    connect();
    const onExt = (e: MessageEvent) => {
      if (e.source !== window || e.origin !== window.location.origin) return;
      const d = e.data as { __cbSoomgo?: string; event?: { type?: string } } | null;
      if (d && d.__cbSoomgo === 'event' && d.event?.type === 'chat') cb.current('chat');
    };
    window.addEventListener('message', onExt);
    return () => {
      closed = true;
      window.clearTimeout(timer);
      window.removeEventListener('message', onExt);
      try {
        ws?.close();
      } catch {
        /* 이미 닫힘 */
      }
    };
  }, []);
}

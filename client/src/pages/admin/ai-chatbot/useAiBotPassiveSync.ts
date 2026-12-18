import { useEffect } from 'react';
import { getToken } from '../../../stores/auth';
import { isSoomgoExtensionReady, soomgoExtRequest } from '../../../api/soomgoExtension';
import { observeAiBotRoom, type AiBotTurn } from '../../../api/aiChatbot';

type OpenRoom = { chatId?: string; sig?: string; at?: number };
type Status = { window?: boolean; loggedIn?: boolean; brand?: { key?: string }; openRoom?: OpenRoom | null };

/** 이 브라우저에서 이미 올린 방 모양(방 번호 → 대화 모양). 창을 여러 개 띄워도 같은 것을 두 번 올리지 않게 같이 쓴다 */
const KEY = 'cb_aibot_observed';
function readSeen(): Record<string, string> {
  try {
    const v = JSON.parse(sessionStorage.getItem(KEY) || '{}') as Record<string, string>;
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}
function writeSeen(map: Record<string, string>) {
  try {
    const keys = Object.keys(map);
    sessionStorage.setItem(KEY, JSON.stringify(keys.length > 200 ? Object.fromEntries(keys.slice(-150).map((k) => [k, map[k]])) : map));
  } catch {
    /* 기억 못 해도 서버가 같은 말에는 초안을 한 번만 쓴다 */
  }
}

/**
 * 상담사가 숨고 창에서 열어 둔 방의 대화를 관제로 그대로 올린다(화면은 옮기지 않고 읽기만 한다).
 * 상담사가 보고 있는 방은 「안 읽음」 표시가 생기지 않아 봇 돌리기가 놓치므로, CRM·AI 상담봇 화면이 떠 있는 동안 이쪽에서 채운다.
 * AI 상담봇을 쓰지 않는 업체면(서버가 거절) 그 뒤로는 아무것도 하지 않는다.
 */
export function useAiBotPassiveSync(enabled = true): void {
  useEffect(() => {
    if (!enabled) return;
    let stopped = false;
    let busy = false;
    let again = false;
    let timer = 0;

    const run = async () => {
      if (stopped) return;
      if (busy) {
        again = true;
        return;
      }
      const t = getToken();
      if (!t || !isSoomgoExtensionReady()) return;
      busy = true;
      again = false;
      try {
        const st = (await soomgoExtRequest('status', null, 15000)) as Status;
        const open = st.openRoom;
        const brandId = st.brand?.key;
        if (!st.window || !st.loggedIn || !brandId || !open?.chatId || !open.sig) return;
        const seen = readSeen();
        if (seen[open.chatId] === open.sig) return;
        const tr = await soomgoExtRequest('readOpenTranscript', null, 30000);
        if (!tr.ok) return;
        const data = tr as unknown as { chatId: string; customerName: string | null; hiredOther?: boolean; messages: (AiBotTurn & { from: string })[] };
        if (data.chatId !== open.chatId) return;
        const messages = (data.messages ?? []).filter((m) => m.from === 'c' || m.from === 'p' || m.from === 's') as AiBotTurn[];
        if (!messages.length) return;
        const name = data.customerName && !/견적요청|고수찾기|둘러보기/.test(data.customerName) ? data.customerName : null;
        try {
          await observeAiBotRoom(t, { operatingCompanyId: brandId, chatId: data.chatId, customerName: name, hiredOther: Boolean(data.hiredOther), messages });
          writeSeen({ ...readSeen(), [open.chatId]: open.sig });
        } catch (e) {
          // 이 업체는 AI 상담봇을 쓰지 않는다(또는 권한이 없다) — 더 올리지 않는다
          if (e instanceof Error && /403|404|쓸 수 없|켜져 있지/.test(e.message)) stopped = true;
        }
      } catch {
        /* 확장이 바쁘거나 창이 없으면 다음 신호에 다시 */
      } finally {
        busy = false;
        if (again && !stopped) schedule(800);
      }
    };
    const schedule = (ms: number) => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void run(), ms);
    };
    const onExt = (e: MessageEvent) => {
      if (e.source !== window || e.origin !== window.location.origin) return;
      const d = e.data as { __cbSoomgo?: string; event?: { type?: string } } | null;
      // 말이 연달아 올 때 한 번에 읽도록 잠깐 모았다가 올린다
      if (d && d.__cbSoomgo === 'event' && d.event?.type === 'chat') schedule(1500);
    };
    window.addEventListener('message', onExt);
    // 신호를 놓쳐도 채워지도록 가끔 한 번씩 본다
    const every = window.setInterval(() => void run(), 30000);
    schedule(3000);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      window.clearInterval(every);
      window.removeEventListener('message', onExt);
    };
  }, [enabled]);
}

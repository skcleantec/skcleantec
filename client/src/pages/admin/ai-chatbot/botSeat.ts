import { holdAiBotRunnerSeat } from '../../../api/aiChatbot';

/**
 * 봇 돌리는 자리 — 컴퓨터가 달라도 한 대만 봇을 돌리게 한다.
 * (같은 브라우저 안의 여러 창은 브라우저 잠금으로 막지만, 컴퓨터가 다르면 서로 모른다.)
 * 20초마다 서버에 알리고, 다른 컴퓨터가 돌리고 있으면 false — 그 컴퓨터는 보기만 한다.
 */
const CHECK_MS = 20_000;
const seats = new Map<string, { at: number; mine: boolean }>();

function deviceId(): string {
  try {
    let v = localStorage.getItem('cb_aibot_device');
    if (!v) {
      v = `d${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem('cb_aibot_device', v);
    }
    return v;
  } catch {
    return 'nostore';
  }
}

/** 이 컴퓨터가 봇을 돌려도 되는가. 서버에 못 물어봤으면 직전 답을 따른다(처음이면 돌린다 — 서버가 잠깐 끊겨도 봇이 서지 않게) */
export async function holdBotSeat(token: string, channel: 'soomgo' | 'miso', brandId: string): Promise<boolean> {
  const key = `${channel}|${brandId}`;
  const cur = seats.get(key);
  if (cur && Date.now() - cur.at < CHECK_MS) return cur.mine;
  seats.set(key, { at: Date.now(), mine: cur ? cur.mine : true });
  try {
    const r = await holdAiBotRunnerSeat(token, { channel, brandId, device: deviceId() });
    seats.set(key, { at: Date.now(), mine: r.mine });
    return r.mine;
  } catch {
    return cur ? cur.mine : true;
  }
}

/** 봇을 끄거나 화면을 닫을 때 자리를 내놓는다 — 다른 컴퓨터가 바로 이어받게 */
export function releaseBotSeat(token: string | null, channel: 'soomgo' | 'miso', brandId: string): void {
  const key = `${channel}|${brandId}`;
  const cur = seats.get(key);
  seats.delete(key);
  if (!token || !cur?.mine) return;
  void holdAiBotRunnerSeat(token, { channel, brandId, device: deviceId(), release: true }).catch(() => undefined);
}

export const OTHER_PC_NOTE = '다른 컴퓨터에서 봇을 돌리고 있어요. 이 컴퓨터는 보기만 해요.';

import { chooseAiBotRunner, fetchAiBotRunner, holdAiBotRunnerSeat, setAiBotRunnerPower, type AiBotRunnerView } from '../../../api/aiChatbot';

/**
 * 수집하는 컴퓨터 — 업체마다 한 대를 정해 두고 그 컴퓨터만 봇(숨고·미소 창 움직이기)을 돌린다.
 * (같은 브라우저 안의 여러 창은 브라우저 잠금으로 막지만, 컴퓨터가 다르면 서로 모른다.)
 * 20초마다 서버에 묻고, 이 컴퓨터가 「수집하는 컴퓨터」가 아니면 false — 보기만 한다.
 */
const CHECK_MS = 20_000;
let last: { at: number; view: AiBotRunnerView } | null = null;
/** 채널·브랜드마다 따로 기억한다 — 숨고는 브랜드마다 맡은 컴퓨터(크롬 프로필)가 다를 수 있다 */
const lastBy = new Map<string, { at: number; view: AiBotRunnerView }>();
const askingBy = new Map<string, Promise<AiBotRunnerView | null>>();

export function botDeviceId(): string {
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

/** 이 컴퓨터 이름 — 따로 정하지 않았으면 「맥 (abc)」「윈도우 PC (abc)」 */
export function botDeviceName(): string {
  try {
    const saved = (localStorage.getItem('cb_aibot_device_name') ?? '').trim();
    if (saved) return saved.slice(0, 30);
  } catch {
    /* 넘어간다 */
  }
  const ua = navigator.userAgent;
  const kind = /Mac/i.test(ua) ? '맥' : /Windows/i.test(ua) ? '윈도우 PC' : '컴퓨터';
  return `${kind} (${botDeviceId().slice(-3)})`;
}
export function setBotDeviceName(name: string): void {
  try {
    localStorage.setItem('cb_aibot_device_name', name.trim().slice(0, 30));
  } catch {
    /* 넘어간다 */
  }
}

/** 이 컴퓨터가 봇을 돌려도 되는가. 서버에 못 물어봤으면 직전 답을 따른다(한 번도 못 물어봤으면 돌리지 않는다 — 두 컴퓨터가 같이 도는 것보다 낫다) */
export async function holdBotSeat(token: string, channel: 'soomgo' | 'miso', brandId: string): Promise<boolean> {
  const key = `${channel}|${channel === 'miso' ? '' : brandId}`;
  const prev = lastBy.get(key);
  if (prev && Date.now() - prev.at < CHECK_MS) return prev.view.mine && prev.view.runner?.on !== false;
  let asking = askingBy.get(key);
  if (!asking) {
    asking = holdAiBotRunnerSeat(token, { channel, device: botDeviceId(), name: botDeviceName(), brandId: channel === 'miso' ? undefined : brandId })
      .then((view) => {
        const v = { at: Date.now(), view };
        lastBy.set(key, v);
        last = v;
        return view;
      })
      .catch(() => null)
      .finally(() => {
        askingBy.delete(key);
      });
    askingBy.set(key, asking);
  }
  const view = await asking;
  const v = view ?? lastBy.get(key)?.view ?? null;
  return Boolean(v && v.mine && v.runner?.on !== false);
}

/** 예전에는 자리를 내놓았다 — 이제 수집하는 컴퓨터는 사람이 바꿀 때만 바뀐다 */
export function releaseBotSeat(_token: string | null, _channel: 'soomgo' | 'miso', _brandId: string): void {
  /* 할 일 없음 */
}

/** 보기만 하는 컴퓨터에 보여 줄 한 줄 */
export function otherPcNote(): string {
  const name = last?.view.runner?.name;
  return name ? `수집은 「${name}」에서 해요. 이 컴퓨터는 보기만 해요.` : '다른 컴퓨터에서 봇을 돌리고 있어요. 이 컴퓨터는 보기만 해요.';
}

/** 지금 어느 컴퓨터가 수집하는지(관제 화면 표시용) */
export async function readBotRunner(token: string, brandId?: string): Promise<AiBotRunnerView> {
  const view = await fetchAiBotRunner(token, botDeviceId(), brandId);
  last = { at: last?.at ?? 0, view };
  return view;
}

/** 「이 컴퓨터에서 수집하기」 */
export async function takeBotRunner(token: string, brandId?: string, clear?: boolean): Promise<AiBotRunnerView> {
  const view = await chooseAiBotRunner(token, { device: botDeviceId(), name: botDeviceName(), brandId, clear });
  last = { at: Date.now(), view };
  lastBy.clear();
  notifyRunnerChanged();
  return view;
}

/** 봇 켜기·끄기 */
export async function powerBotRunner(token: string, on: boolean): Promise<AiBotRunnerView> {
  const view = await setAiBotRunnerPower(token, { on, device: botDeviceId() });
  last = { at: Date.now(), view };
  lastBy.clear();
  notifyRunnerChanged();
  return view;
}

/** 수집 설정이 바뀌었음을 이 화면의 봇에게 바로 알린다(20초를 기다리지 않게) */
export function notifyRunnerChanged(): void {
  window.dispatchEvent(new Event('cb-aibot-runner'));
}

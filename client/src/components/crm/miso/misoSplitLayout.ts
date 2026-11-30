/**
 * 미소 전용 — 텔레CRM(왼쪽) + LD플레이어(오른쪽) 나란히 배치.
 * 숨고 창 배치(utils/crmSoomgoSplitLayout)와 따로 둔다. LD플레이어 폭은 연동 프로그램이 휴대폰 비율로 정한다.
 */

/** CRM 3열이 잘리지 않는 최소 폭 */
export const MISO_CRM_MIN_WIDTH = 1280;

/** 휴대폰 화면 900×1600 비율 + LD 옆 메뉴 */
const PHONE_RATIO = 900 / 1600;
const LD_SIDE_MENU_PX = 46;

export type MisoSplitScreenBounds = {
  availLeft: number;
  availTop: number;
  availWidth: number;
  availHeight: number;
  /** CRM 창 폭 */
  crmWidth: number;
  /** LD플레이어 창 폭(예상) */
  soomgoWidth: number;
  /** LD플레이어 왼쪽 X — CRM 창 실제 오른쪽 끝 (연동 프로그램이 이 값을 먼저 쓴다) */
  soomgoLeft?: number;
};

type ScreenWithAvail = Screen & { availLeft?: number; availTop?: number };

function readScreen() {
  const s = window.screen as ScreenWithAvail;
  return {
    availLeft: s.availLeft ?? 0,
    availTop: s.availTop ?? 0,
    availWidth: s.availWidth || 1920,
    availHeight: s.availHeight || 1080,
  };
}

/** LD플레이어 예상 폭 = 작업 영역 높이에 맞춘 휴대폰 폭 + 옆 메뉴 */
export function misoPlayerWidth(availHeight: number): number {
  return Math.round(availHeight * PHONE_RATIO) + LD_SIDE_MENU_PX;
}

function plannedCrmWidth(availWidth: number, availHeight: number): number {
  const ld = misoPlayerWidth(availHeight);
  return Math.min(availWidth, Math.max(MISO_CRM_MIN_WIDTH, availWidth - ld));
}

/** CRM 팝업을 왼쪽에 놓고 LD플레이어 자리를 비운다. 팝업이 아니면 브라우저가 막아 그대로다. */
function placeCrmLeft(): void {
  const { availLeft, availTop, availWidth, availHeight } = readScreen();
  try {
    window.moveTo(availLeft, availTop);
    window.resizeTo(plannedCrmWidth(availWidth, availHeight), availHeight);
  } catch {
    /* 일반 창은 옮길 수 없다 */
  }
}

/** CRM 창의 실제 위치·폭으로 LD플레이어 자리를 계산한다. */
export function readMisoSplitBounds(): MisoSplitScreenBounds {
  const { availLeft, availTop, availWidth, availHeight } = readScreen();
  const winLeft = Number.isFinite(window.screenX) ? window.screenX : availLeft;
  const winOuter = window.outerWidth > 0 ? window.outerWidth : plannedCrmWidth(availWidth, availHeight);
  return {
    availLeft,
    availTop,
    availWidth,
    availHeight,
    crmWidth: winOuter,
    soomgoWidth: misoPlayerWidth(availHeight),
    soomgoLeft: winLeft + winOuter,
  };
}

const SETTLE_MS = 80;

/** CRM 왼쪽 배치 → LD플레이어를 CRM 오른쪽에 붙이게 연동 프로그램에 요청 */
export async function applyMisoSplitLayout(
  arrange: (screen: MisoSplitScreenBounds) => Promise<unknown>,
  options?: { resizeCrm?: boolean },
): Promise<MisoSplitScreenBounds> {
  if (options?.resizeCrm !== false) placeCrmLeft();
  await new Promise((r) => window.setTimeout(r, SETTLE_MS));
  const screen = readMisoSplitBounds();
  try {
    await arrange(screen);
  } catch {
    /* 연동 프로그램이 꺼져 있음 */
  }
  return screen;
}

/** 텔레CRM 팝업(좌) + 숨고 Chrome(우) 2분할 배치 */

/** CRM 3열이 넉넉하게 보이는 폭 — 화면이 이보다 넓으면 CRM 에 이만큼은 준다 */
export const CRM_LAYOUT_MIN_WIDTH = 1280;

/** 노트북처럼 좁은 화면에서 CRM 이 줄어들 수 있는 가장 좁은 폭 (화면이 폭에 맞춰 2단으로 바뀐다) */
export const CRM_LAYOUT_NARROW_MIN_WIDTH = 760;

/** 숨고 채팅 목록·채팅방에 필요한 최소 가로 폭 */
export const SOOMGO_SPLIT_MIN_WIDTH = 420;

/** 숨고 우측 패널 권장 폭 (채팅 목록 가독성) */
export const SOOMGO_SPLIT_PREFERRED_WIDTH = 480;

export type SoomgoSplitScreenBounds = {
  availLeft: number;
  availTop: number;
  availWidth: number;
  availHeight: number;
  /** CRM 팝업 가로 폭 (브릿지 우측 배치 계산용) */
  crmWidth: number;
  /** 숨고 Chrome 가로 폭 */
  soomgoWidth: number;
  /** 숨고 Chrome 좌측 X — CRM 창 실제 오른쪽 끝 (있으면 브릿지가 우선 사용) */
  soomgoLeft?: number;
  /** 숨고 창 위쪽 Y·높이 — CRM 창과 위아래를 똑같이 맞춘다 (있으면 우선 사용) */
  soomgoTop?: number;
  soomgoHeight?: number;
};

type ScreenWithAvail = Screen & { availLeft?: number; availTop?: number };

export function computeSoomgoSplitLayout(availWidth: number): { crmWidth: number; soomgoWidth: number } {
  const minSoomgo = SOOMGO_SPLIT_MIN_WIDTH;
  const minCrm = CRM_LAYOUT_MIN_WIDTH;

  // 노트북 화면: 두 창이 화면 안에 나란히 들어가게 CRM 을 줄인다(숨고 창이 화면 밖으로 나가지 않게).
  if (availWidth < minCrm + minSoomgo) {
    if (availWidth < CRM_LAYOUT_NARROW_MIN_WIDTH + minSoomgo) {
      // 아주 좁은 화면 — 나란히 둘 수 없으니 CRM 이 화면을 다 쓰고, 숨고 창은 오른쪽 끝에 겹쳐 둔다
      return { crmWidth: availWidth, soomgoWidth: Math.min(minSoomgo, availWidth) };
    }
    return { crmWidth: availWidth - minSoomgo, soomgoWidth: minSoomgo };
  }

  let soomgoWidth = Math.min(
    SOOMGO_SPLIT_PREFERRED_WIDTH,
    Math.max(minSoomgo, Math.floor(availWidth * 0.28)),
  );
  let crmWidth = availWidth - soomgoWidth;

  if (crmWidth < minCrm) {
    crmWidth = minCrm;
    soomgoWidth = availWidth - crmWidth;
  }

  return { crmWidth, soomgoWidth };
}

export function readSoomgoSplitScreenBounds(): SoomgoSplitScreenBounds {
  const s = window.screen as ScreenWithAvail;
  const availLeft = s.availLeft ?? 0;
  const availTop = s.availTop ?? 0;
  const availWidth = s.availWidth || 1920;
  const availHeight = s.availHeight || 1080;
  const { crmWidth, soomgoWidth } = computeSoomgoSplitLayout(availWidth);
  return {
    availLeft,
    availTop,
    availWidth,
    availHeight,
    crmWidth,
    soomgoWidth,
  };
}

/**
 * CRM 팝업 resize 직후 — 실제 창 위치·폭 기준으로 숨고 배치 좌표를 만든다.
 * (이론적 crmWidth만 쓰면 CRM resize 실패 시 숨고가 CRM 안쪽에 가려짐)
 */
export function readSoomgoSplitBoundsAfterCrmResize(): SoomgoSplitScreenBounds {
  const base = readSoomgoSplitScreenBounds();
  if (typeof window === 'undefined') return base;

  const winLeft = Number.isFinite(window.screenX) ? window.screenX : base.availLeft;
  const winOuter = window.outerWidth > 0 ? window.outerWidth : base.crmWidth;
  const availRight = base.availLeft + base.availWidth;
  let soomgoLeft = winLeft + winOuter;
  let soomgoWidth = base.soomgoWidth;

  if (soomgoLeft + soomgoWidth > availRight + 2) {
    soomgoWidth = Math.min(base.availWidth, Math.max(SOOMGO_SPLIT_MIN_WIDTH, availRight - soomgoLeft));
    // CRM 창을 줄이지 못했더라도 숨고 창은 화면 안에 둔다(오른쪽 끝에 붙임)
    if (soomgoLeft + soomgoWidth > availRight) soomgoLeft = Math.max(base.availLeft, availRight - soomgoWidth);
  }

  // 위아래는 CRM 창과 똑같이 — 화면 밖으로 나가지 않게만 다듬는다
  const availBottom = base.availTop + base.availHeight;
  const winTop = Number.isFinite(window.screenY) ? window.screenY : base.availTop;
  const soomgoTop = Math.min(Math.max(base.availTop, winTop), Math.max(base.availTop, availBottom - 480));
  const winHeight = window.outerHeight > 0 ? window.outerHeight : base.availHeight;
  const soomgoHeight = Math.max(480, Math.min(winHeight, availBottom - soomgoTop));

  return {
    ...base,
    crmWidth: winOuter,
    soomgoWidth,
    soomgoLeft,
    soomgoTop,
    soomgoHeight,
  };
}

const SPLIT_LAYOUT_SETTLE_MS = 80;

function waitForSplitLayoutSettle(): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, SPLIT_LAYOUT_SETTLE_MS));
}

/** CRM 팝업을 작업 영역 전체(또는 최소 레이아웃 폭)로 맞춰 3열이 잘리지 않게 한다. */
export function fitCrmPopupWindow(): boolean {
  if (typeof window === 'undefined') return false;
  const { availLeft, availTop, availWidth, availHeight } = readSoomgoSplitScreenBounds();
  // 화면보다 크게 잡지 않는다 — 노트북에서 창이 화면 밖으로 나가 아래·오른쪽이 잘렸다
  const width = availWidth;
  try {
    window.moveTo(availLeft, availTop);
    window.resizeTo(width, availHeight);
    return true;
  } catch {
    return false;
  }
}

/** 숨고 연동 시 CRM 팝업을 좌측 넓게, 숨고는 우측 최소 폭으로 맞춘다. */
export function arrangeCrmPopupLeftHalf(): boolean {
  if (typeof window === 'undefined') return false;
  const { availLeft, availTop, availHeight, crmWidth, availWidth } = readSoomgoSplitScreenBounds();
  const width = Math.min(availWidth, crmWidth);
  try {
    window.moveTo(availLeft, availTop);
    window.resizeTo(width, availHeight);
    return true;
  } catch {
    return false;
  }
}

/** CRM 좁히기 → 숨고 Chrome 우측 배치 (브릿지 API 콜백 주입) */
export async function applyTelecrmSoomgoSplitLayout(
  arrangeBridge: (screen: SoomgoSplitScreenBounds) => Promise<unknown>,
  options?: { resizeCrm?: boolean },
): Promise<SoomgoSplitScreenBounds> {
  if (options?.resizeCrm !== false) {
    arrangeCrmPopupLeftHalf();
  }
  await waitForSplitLayoutSettle();
  const screen = readSoomgoSplitBoundsAfterCrmResize();
  try {
    await arrangeBridge(screen);
  } catch {
    /* Chrome·브릿지 미기동 */
  }
  return screen;
}

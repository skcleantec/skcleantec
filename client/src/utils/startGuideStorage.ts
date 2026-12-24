/** 대시보드 「시작 카드」 — 닫기·진행 표시를 브라우저(localStorage)에만 저장. 업체+사용자별로 나눈다 */

export const START_GUIDE_CHANGE_EVENT = 'cbiseo:start-guide-change';

const STORAGE_KEY = 'cbiseo.startGuide.v1';

type ScopeState = {
  /** 「닫기」를 눌렀다 */
  dismissed: boolean;
  /** 발주서설정 화면을 한 번이라도 열었다 */
  sawOrderFormSettings: boolean;
  /** 마지막 단계(발주서 보내기)까지 끝났다 — 다시 확인하지 않는다 */
  completed: boolean;
};

type Store = Record<string, ScopeState>;

const DEFAULT_STATE: ScopeState = { dismissed: false, sawOrderFormSettings: false, completed: false };

/** 업체 코드 + 사용자 id. 둘 중 하나라도 없으면 null (저장·표시하지 않음) */
export function startGuideScope(
  tenantSlug: string | null | undefined,
  userId: string | null | undefined,
): string | null {
  const slug = (tenantSlug ?? '').trim();
  const uid = (userId ?? '').trim();
  if (!slug || !uid) return null;
  return `${slug}:${uid}`;
}

function readStore(): Store {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Store = {};
    for (const [key, row] of Object.entries(parsed as Record<string, Partial<ScopeState> | null>)) {
      if (!row || typeof row !== 'object') continue;
      out[key] = {
        dismissed: row.dismissed === true,
        sawOrderFormSettings: row.sawOrderFormSettings === true,
        completed: row.completed === true,
      };
    }
    return out;
  } catch {
    /* Safari 사설 모드 등 */
    return {};
  }
}

function writeStore(store: Store): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    /* ignore */
  }
  try {
    window.dispatchEvent(new Event(START_GUIDE_CHANGE_EVENT));
  } catch {
    /* ignore */
  }
}

export function getStartGuideState(scope: string | null): ScopeState {
  if (!scope) return { ...DEFAULT_STATE };
  return readStore()[scope] ?? { ...DEFAULT_STATE };
}

function patchStartGuideState(scope: string | null, patch: Partial<ScopeState>): void {
  if (!scope) return;
  const store = readStore();
  const prev = store[scope] ?? { ...DEFAULT_STATE };
  const next = { ...prev, ...patch };
  if (
    prev.dismissed === next.dismissed &&
    prev.sawOrderFormSettings === next.sawOrderFormSettings &&
    prev.completed === next.completed
  ) {
    return;
  }
  store[scope] = next;
  writeStore(store);
}

export function dismissStartGuide(scope: string | null): void {
  patchStartGuideState(scope, { dismissed: true });
}

export function markOrderFormSettingsSeen(scope: string | null): void {
  patchStartGuideState(scope, { sawOrderFormSettings: true });
}

export function markStartGuideCompleted(scope: string | null): void {
  patchStartGuideState(scope, { completed: true });
}

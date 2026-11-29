/**
 * 수정 창이 열린 채로 같은 접수를 다시 읽어 올 때 쓴다.
 * 사용자가 마지막 동기화 뒤에 고친 칸(prev ≠ base)은 그대로 두고, 나머지만 서버 값(next)으로 바꾼다.
 * base 가 없으면(처음 열기·다른 접수) next 를 그대로 쓴다.
 */
export function keepUnsavedEditFields<T extends object>(prev: T, base: T | null, next: T): T {
  if (!base) return next;
  const out = { ...next } as Record<string, unknown>;
  const p = prev as Record<string, unknown>;
  const b = base as Record<string, unknown>;
  for (const key of Object.keys(out)) {
    if (!sameValue(p[key], b[key])) out[key] = p[key];
  }
  return out as T;
}

function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a == null || b == null) return false;
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}

/** 간편 화면에서 카드 결제창으로 나갔다는 표시. 결제창에서 돌아오는 공용 화면이 이 표시를 보고 원래 화면으로 보낸다. */
const KEY = 'cbiseo-easy-pay';
const KEEP_MS = 60 * 60 * 1000;
export type EasyPayReturn = { ok: string; fail: string };

export function markEasyPay(to: EasyPayReturn): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...to, at: Date.now() }));
  } catch {
    /* 표시가 없으면 공용 결과 화면이 나온다 */
  }
}
export function takeEasyPay(): EasyPayReturn | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as (EasyPayReturn & { at: number }) | null;
    localStorage.removeItem(KEY);
    const inside = (p: unknown) => typeof p === 'string' && p.startsWith('/admin/easy');
    return v && inside(v.ok) && inside(v.fail) && Date.now() - v.at < KEEP_MS ? { ok: v.ok, fail: v.fail } : null;
  } catch {
    return null;
  }
}

/** 간편 화면에서 요금제 결제창으로 나갔다는 표시. 결제창에서 돌아오는 화면이 이 표시를 보고 간편 화면으로 보낸다. */
const KEY = 'cbiseo-easy-plan-pay';
const KEEP_MS = 60 * 60 * 1000;

export function markEasyPlanPay(): void {
  try {
    localStorage.setItem(KEY, String(Date.now()));
  } catch {
    /* 표시가 없으면 공용 결과 화면이 나온다 */
  }
}
export function takeEasyPlanPay(): boolean {
  try {
    const at = Number(localStorage.getItem(KEY) ?? 0);
    localStorage.removeItem(KEY);
    return at > 0 && Date.now() - at < KEEP_MS;
  } catch {
    return false;
  }
}

/**
 * 같은 요청이 한꺼번에 몰릴 때(실시간 알림 뒤 열린 화면이 모두 다시 읽기) 계산을 합친다.
 * - 진행 중인 계산이 없으면 바로 시작.
 * - 진행 중이면, 그 계산이 끝난 뒤 시작하는 「다음 계산」 하나를 여럿이 함께 기다린다.
 *   → 요청이 도착한 뒤에 읽은 자료만 받으므로 옛 자료를 받는 일은 없다. N건 → 많아야 2번 계산.
 */
type Slot<T> = { running: Promise<T>; next: Promise<T> | null };

export function createTrailingCoalescer<T>() {
  const slots = new Map<string, Slot<T>>();

  function start(key: string, fn: () => Promise<T>): Promise<T> {
    const running = fn();
    const slot: Slot<T> = { running, next: null };
    slots.set(key, slot);
    const done = () => {
      if (slots.get(key) === slot && !slot.next) slots.delete(key);
    };
    running.then(done, done);
    return running;
  }

  return function run(key: string, fn: () => Promise<T>): Promise<T> {
    const slot = slots.get(key);
    if (!slot) return start(key, fn);
    if (!slot.next) {
      const after = () => start(key, fn);
      slot.next = slot.running.then(after, after);
    }
    return slot.next;
  };
}

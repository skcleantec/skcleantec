/**
 * 봇용 시계 — 봇 화면이 다른 탭 뒤에 가려져 있으면 크롬이 화면의 타이머를 늦춘다(1초, 오래 가려지면 1분에 한 번).
 * 그러면 「0.5초 쉬고 보내기」가 몇 분이 걸린다. 따로 도는 일꾼(Worker)의 시계는 늦춰지지 않으므로 그것을 쓴다.
 * 일꾼을 못 만들면 보통 타이머로 돌아간다.
 */
let worker: Worker | null = null;
let failed = false;
let seq = 0;
const waiting = new Map<number, () => void>();
const repeating = new Map<number, () => void>();

function getWorker(): Worker | null {
  if (worker || failed) return worker;
  try {
    const src = `const iv = {};
onmessage = (e) => {
  const d = e.data;
  if (d.t === 'once') setTimeout(() => postMessage({ id: d.id }), d.ms);
  else if (d.t === 'every') iv[d.id] = setInterval(() => postMessage({ id: d.id, every: 1 }), d.ms);
  else if (d.t === 'stop') { clearInterval(iv[d.id]); delete iv[d.id]; }
};`;
    worker = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
    worker.onmessage = (e: MessageEvent<{ id: number; every?: number }>) => {
      const { id, every } = e.data;
      if (every) return void repeating.get(id)?.();
      const done = waiting.get(id);
      waiting.delete(id);
      done?.();
    };
    worker.onerror = () => {
      failed = true;
      worker = null;
      for (const done of waiting.values()) done();
      waiting.clear();
    };
  } catch {
    failed = true;
    worker = null;
  }
  return worker;
}

/** 가려진 탭에서도 제시간에 깨는 쉬기 */
export function botSleep(ms: number): Promise<void> {
  const w = getWorker();
  if (!w) return new Promise((r) => window.setTimeout(r, ms));
  return new Promise((resolve) => {
    const id = ++seq;
    waiting.set(id, resolve);
    w.postMessage({ t: 'once', id, ms });
  });
}

/** 가려진 탭에서도 제때 도는 되풀이 — 돌려주는 함수를 부르면 멈춘다 */
export function botEvery(ms: number, fn: () => void): () => void {
  const w = getWorker();
  if (!w) {
    const t = window.setInterval(fn, ms);
    return () => window.clearInterval(t);
  }
  const id = ++seq;
  repeating.set(id, fn);
  w.postMessage({ t: 'every', id, ms });
  return () => {
    repeating.delete(id);
    w.postMessage({ t: 'stop', id });
  };
}

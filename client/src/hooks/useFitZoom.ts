import { useLayoutEffect, useRef } from 'react';

/**
 * 칸이 좁아지면 안의 내용(글자·버튼·입력칸)을 같은 비율로 함께 줄인다.
 * - baseWidth: 이 너비면 원래 크기(1배)
 * - minZoom: 이보다 작게는 줄이지 않음(글자가 너무 작아지지 않게)
 * CSS zoom 을 쓰므로 줄인 만큼 안쪽 배치 너비가 넓어져 찌그러지지 않는다.
 */
export function useFitZoom<T extends HTMLElement>(baseWidth: number, minZoom = 0.78) {
  const ref = useRef<T | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const host = el?.parentElement;
    if (!el || !host || typeof ResizeObserver === 'undefined') return;
    const apply = () => {
      const cs = getComputedStyle(host);
      const avail = host.clientWidth - parseFloat(cs.paddingLeft || '0') - parseFloat(cs.paddingRight || '0');
      if (!(avail > 0)) return;
      const z = Math.max(minZoom, Math.min(1, avail / baseWidth));
      const next = z >= 0.999 ? '' : z.toFixed(3);
      if (el.style.zoom !== next) el.style.zoom = next;
    };
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(host);
    return () => ro.disconnect();
  }, [baseWidth, minZoom]);
  return ref;
}

import { useLayoutEffect } from 'react';

/** 줄임 단계 — 0(넉넉함) ~ 3(가장 촘촘) */
const MAX_LEVEL = 3;

/**
 * CRM 상단 바를 창 너비에 맞춘다.
 * 창이 좁아져 단추·업무 현황이 한 줄에 다 안 들어가면 글자·여백·아이콘을 단계적으로 줄인다
 * (모양은 index.css 의 [data-crm-app-header][data-dense] 가 맡는다).
 * 창이 다시 넓어지면 원래 크기로 돌아온다.
 */
export function useCrmHeaderFit(header: HTMLElement | null, enabled = true) {
  useLayoutEffect(() => {
    if (!header || !enabled) return;
    let raf = 0;
    let lastWidth = -1;

    const overflows = () => {
      if (header.scrollWidth > header.clientWidth + 1) return true;
      const stats = header.querySelector<HTMLElement>('[data-crm-header-stats]');
      return Boolean(stats && stats.scrollWidth > stats.clientWidth + 1);
    };

    const fit = () => {
      raf = 0;
      // 넉넉한 쪽부터 다시 재 본다 — 창이 넓어졌으면 원래 크기로
      for (let level = 0; level <= MAX_LEVEL; level++) {
        const next = String(level);
        if (header.dataset.dense !== next) header.dataset.dense = next;
        if (!overflows()) break;
      }
      lastWidth = header.clientWidth;
    };
    const schedule = () => {
      if (!raf) raf = window.requestAnimationFrame(fit);
    };

    fit();
    const ro = new ResizeObserver(() => {
      if (header.clientWidth !== lastWidth) schedule();
    });
    ro.observe(header);
    // 단추가 생기거나 사라지고, 숫자·글자가 바뀌어 길이가 달라질 때도 다시 맞춘다
    const mo = new MutationObserver(schedule);
    mo.observe(header, { childList: true, subtree: true, characterData: true });
    return () => {
      ro.disconnect();
      mo.disconnect();
      if (raf) window.cancelAnimationFrame(raf);
      delete header.dataset.dense;
    };
  }, [header, enabled]);
}

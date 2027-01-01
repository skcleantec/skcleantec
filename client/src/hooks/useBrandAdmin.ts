import { useLayoutEffect } from 'react';

const FONT_ID = 'brand-display-font';
const FONT_HREF = 'https://fonts.googleapis.com/css2?family=Black+Han+Sans&display=swap';

/** 관리자 화면에서만 브랜드 모양(styles/brandAdmin.css)을 켠다. 간판 글씨는 화면이 뜬 뒤 따로 받아 첫 화면을 막지 않는다. */
export function useBrandAdmin(): void {
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.classList.add('brand-admin');
    if (!document.getElementById(FONT_ID)) {
      const link = document.createElement('link');
      link.id = FONT_ID;
      link.rel = 'stylesheet';
      link.href = FONT_HREF;
      document.head.appendChild(link);
    }
    // 휴대폰 상태 바 색도 메뉴줄과 이어지게
    const theme = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    const before = theme?.content;
    if (theme) theme.content = '#058CF9';
    return () => {
      root.classList.remove('brand-admin');
      if (theme && before) theme.content = before;
    };
  }, []);
}

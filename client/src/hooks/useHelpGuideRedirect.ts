import { useEffect } from 'react';
import type { SetURLSearchParams } from 'react-router-dom';
import { HELP_GUIDE_QUERY_KEY, resolveHelpGuideArticle } from '../utils/helpStartGuide';

/**
 * `/help?guide=start` → `?category=usage&section=…&article=…` 로 주소를 바꾼다 (뒤로가기에 남기지 않음).
 * 바뀌기 전 첫 화면에서도 같은 글을 그리도록 열어야 할 글을 돌려준다. 해당 없으면 null.
 */
export function useHelpGuideRedirect(
  searchParams: URLSearchParams,
  setSearchParams: SetURLSearchParams,
): { section: string; slug: string } | null {
  const target = resolveHelpGuideArticle(searchParams.get(HELP_GUIDE_QUERY_KEY));
  const section = target?.section ?? null;
  const slug = target?.slug ?? null;

  useEffect(() => {
    if (!section || !slug) return;
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams();
        next.set('category', 'usage');
        next.set('section', section);
        next.set('article', slug);
        /** 유입 표시(utm 등)는 남기고, 다른 화면을 가리키는 값은 버린다 */
        const drop = new Set([HELP_GUIDE_QUERY_KEY, 'category', 'section', 'article', 'role', 'chapter', 'q', 'post', 'ui']);
        prev.forEach((value, key) => {
          if (!drop.has(key)) next.append(key, value);
        });
        return next;
      },
      { replace: true },
    );
  }, [section, slug, setSearchParams]);

  return target;
}

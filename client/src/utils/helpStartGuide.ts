/** 고객센터 「처음 30분」 시작 가이드 — 주소 한 곳에서만 정한다 (대시보드 카드·빈 접수 목록·알림톡 링크 공통) */

import { HELP_HOME_AUDIENCE } from '@shared/helpHomeConfig';
import { helpUsageArticlePath } from '../components/help-cms/helpCmsUsagePaths';
import { openHelpCenterWindow } from './openHelpCenterWindow';

/** 짧은 링크 — `/help?guide=start` */
export const HELP_GUIDE_QUERY_KEY = 'guide';
export const HELP_GUIDE_START = 'start';

type HelpGuideArticle = { section: string; slug: string };

/** 고객센터 첫 화면 「처음 왔어요」 카드가 여는 글과 같은 글 */
function startGuideArticle(): HelpGuideArticle {
  for (const card of HELP_HOME_AUDIENCE) {
    if (card.kind === 'article') return { section: card.sectionSlug, slug: card.articleSlug };
  }
  return { section: 'start', slug: 'start-first-day' };
}

/** `guide` 쿼리 값 → 열어야 할 글. 모르는 값이면 null */
export function resolveHelpGuideArticle(guide: string | null | undefined): HelpGuideArticle | null {
  if ((guide ?? '').trim().toLowerCase() !== HELP_GUIDE_START) return null;
  return startGuideArticle();
}

/** 시작 가이드 글 주소 (`/help?category=usage&section=start&article=start-first-day`) */
export function helpStartGuidePath(): string {
  const { section, slug } = startGuideArticle();
  return helpUsageArticlePath(section, slug);
}

/** 관리자 화면에서 시작 가이드를 새 창으로 연다 (상단 「고객센터」 단추와 같은 방식) */
export function openHelpStartGuide(): void {
  openHelpCenterWindow(helpStartGuidePath());
}

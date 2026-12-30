/** /help 사용법 홈 — 문구·slug (플랫폼 CMS 글과 맞춤, 시드 아님) */

export const HELP_HOME_HERO = {
  title: '무엇을 도와드릴까요?',
  subtitle: '입주청소·이사청소 업체가 청소비서를 쓰다 막히는 곳을 모았어요.',
  searchPlaceholder: '예: 현금영수증, 팀장 배정, 알림톡 충전',
  popularChips: ['현금영수증', '배정', '발주서 링크', '카드결제', '월정산표'] as const,
} as const;

/** 첫 화면 검색 영역 — 처음 온 업체에게 가장 먼저 보여 줄 글 */
export const HELP_HOME_INTRO_ARTICLE = {
  section: 'start',
  slug: 'start-what-is',
  eyebrow: '청소비서가 처음이세요?',
  label: '청소비서는 어떤 프로그램인가요',
} as const;

export const HELP_HOME_AUDIENCE = [
  {
    id: 'newcomer',
    title: '처음 왔어요',
    desc: '가입하고 첫 접수까지',
    art: '/help/art/role-new.svg',
    cta: '30분 만에 시작하기',
    tone: 'navy' as const,
    kind: 'article' as const,
    articleSlug: 'start-first-day',
    sectionSlug: 'start',
    mobileOrder: 2,
  },
  {
    id: 'admin',
    title: '사장님·관리자·마케터',
    desc: '접수, 배정, 결제, 정산',
    art: '/help/art/role-admin.svg',
    cta: '접수부터 정산까지',
    tone: 'navy' as const,
    kind: 'scrollCategories' as const,
    mobileOrder: 3,
  },
  {
    id: 'team',
    title: '팀장님',
    desc: '현장 사진, 잔금, 가계부',
    art: '/help/art/role-team.svg',
    cta: '팀장 앱 쓰는 법',
    tone: 'green' as const,
    kind: 'section' as const,
    sectionSlug: 'team-app',
    mobileOrder: 1,
  },
] as const;

/** 분류 slug → 그림·연한 바탕·진한 글자 색 (없는 slug면 그림 없이) */
export const HELP_CATEGORY_ART: Record<string, { icon: string; tint: string; ink: string }> = {
  start: { icon: '/help/art/cat-start.svg', tint: '#e0f2fe', ink: '#0369a1' },
  easy: { icon: '/help/art/cat-easy.svg', tint: '#dbeafe', ink: '#1d4ed8' },
  intake: { icon: '/help/art/cat-intake.svg', tint: '#e0e7ff', ink: '#4338ca' },
  'order-form': { icon: '/help/art/cat-order-form.svg', tint: '#ede9fe', ink: '#6d28d9' },
  schedule: { icon: '/help/art/cat-schedule.svg', tint: '#ccfbf1', ink: '#0f766e' },
  'team-app': { icon: '/help/art/cat-team-app.svg', tint: '#d1fae5', ink: '#047857' },
  customer: { icon: '/help/art/cat-customer.svg', tint: '#fef3c7', ink: '#b45309' },
  payment: { icon: '/help/art/cat-payment.svg', tint: '#ffe4e6', ink: '#be123c' },
  settle: { icon: '/help/art/cat-settle.svg', tint: '#ffedd5', ink: '#c2410c' },
  account: { icon: '/help/art/cat-account.svg', tint: '#e2e8f0', ink: '#334155' },
  faq: { icon: '/help/art/cat-faq.svg', tint: '#cffafe', ink: '#0e7490' },
};

export const HELP_ART = {
  hero: '/help/art/hero.svg',
  contact: '/help/art/contact.svg',
  roleNew: '/help/art/role-new.svg',
  roleAdmin: '/help/art/role-admin.svg',
  roleTeam: '/help/art/role-team.svg',
  /** 검색 영역 사진 — PC 2400×1018, 휴대폰 1000×800 */
  heroPhoto: '/help/art/help-hero.jpg',
  heroPhotoMobile: '/help/art/help-hero-m.jpg',
  /** 고객센터 영역 사진 1200×896 */
  contactPhoto: '/help/art/help-contact.jpg',
} as const;

export const HELP_HOME_POPULAR_ARTICLES = [
  { slug: 'intake-new', section: 'intake' },
  { slug: 'schedule-assign', section: 'schedule' },
  { slug: 'order-form-send', section: 'order-form' },
  { slug: 'receipt-cash', section: 'payment' },
  { slug: 'pay-card-pg', section: 'payment' },
  { slug: 'plans-and-costs', section: 'settle' },
] as const;

export const HELP_HOME_FAQ_ARTICLE = {
  slug: 'faq-top',
  section: 'faq',
  prompts: [
    '로그인이 안 돼요',
    '메뉴가 잠겨 보여요',
    '팀장이 배정을 못 봐요',
    '알림톡이 안 가요',
  ],
} as const;

export const HELP_HOME_TROUBLE_ARTICLES = [
  { slug: 'fix-alimtalk', section: 'faq', label: '알림톡이 안 가요' },
  { slug: 'fix-card', section: 'faq', label: '카드결제가 안 돼요' },
  { slug: 'fix-team-cant-see', section: 'faq', label: '팀장이 배정을 못 봐요' },
  { slug: 'fix-menu-locked', section: 'faq', label: '메뉴가 잠겨 보여요' },
] as const;

export const HELP_HOME_CONTACT = {
  title: '찾는 답이 없으신가요?',
  hours: '평일 오전 10시~오후 7시에 답해 드려요.',
  phone: '010-6862-8692',
  phoneTel: 'tel:01068628692',
  email: 'cto@service-bridges.com',
} as const;

export const HELP_INQUIRY_SUGGEST_ARTICLES = [
  { slug: 'fix-login', section: 'faq', label: '로그인이 안 돼요' },
  { slug: 'fix-menu-locked', section: 'faq', label: '메뉴가 잠겨 보여요' },
  { slug: 'fix-team-cant-see', section: 'faq', label: '팀장이 배정을 못 봐요' },
] as const;

export function helpCmsArticlePath(section: string, article: string): string {
  const sp = new URLSearchParams({
    category: 'usage',
    section,
    article,
  });
  return `/help?${sp.toString()}`;
}

/** /help 첫 화면 「새 기능·공지」 배너 — 공지 분류 라벨별 바탕·글자 색 (없으면 사용 방법 색) */
export const HELP_NOTICE_BANNER_TINT: Record<string, { bg: string; ink: string }> = {
  '사용 방법': { bg: '#e0f2fe', ink: '#0369a1' },
  업데이트: { bg: '#d1fae5', ink: '#047857' },
  공지사항: { bg: '#fef3c7', ink: '#b45309' },
  결재관련: { bg: '#ffe4e6', ink: '#be123c' },
};
export const HELP_NOTICE_BANNER_DEFAULT_TINT = HELP_NOTICE_BANNER_TINT['사용 방법']!;

/** 공지 제목을 처음 나오는 ` — ` / ` - ` / `, ` 에서 나눠 큰 제목·작은 설명으로 */
export function splitNoticeBannerTitle(
  title: string,
  excerpt?: string | null,
): { head: string; sub: string | null } {
  const t = String(title ?? '').trim();
  let cut = -1;
  let sepLen = 0;
  for (const sep of [' — ', ' - ', ', ']) {
    const i = t.indexOf(sep);
    if (i > 0 && (cut < 0 || i < cut)) {
      cut = i;
      sepLen = sep.length;
    }
  }
  if (cut > 0) {
    const head = t.slice(0, cut).trim();
    const sub = t.slice(cut + sepLen).trim();
    if (head && sub) return { head, sub };
  }
  const ex = String(excerpt ?? '').trim();
  return { head: t, sub: ex || null };
}

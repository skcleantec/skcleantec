/** 청소비서 채널 승인본을 업체 채널용 문구로 바꾼다. 발송·DB 호출 없음. */

export type BrandTemplateButton = {
  type: string;
  name: string;
  mobileUrl: string;
  pcUrl: string;
};

export type BrandTemplateSource = {
  name: string;
  category: string;
  emphasizeType: string;
  title: string;
  extra: string;
  content: string;
  buttons: BrandTemplateButton[];
};

const PLATFORM_EXTRA = '고객관리 솔루션 - 청소비서';
const BRAND_EXTRA = '청소 예약 안내';
const BRAND_CLOSING = '궁금한 점은 이 대화방에 바로 남겨 주세요.';

/** 발송 서비스 강조 유형. 0 강조 없음, 1 강조표기형, 2 이미지형. */
export function emphasizeTypeLabel(type: number | null | undefined): string {
  if (type === 1) return '강조표기형';
  if (type === 2) return '이미지형';
  return '강조 없음';
}

/** 승인 화면 기준. 발송 서비스 목록에는 카테고리가 없고, 강조 숫자는 화면과 한 칸 어긋난다. */
const BRAND_TEMPLATE_COPY_META: Record<string, { emphasizeType: string; category: string; platformExtra: string }> = {
  CBISEO_CUST_ORDER_DONE: {
    emphasizeType: '강조표기형',
    category: '예약 > 예약완료/예약내역',
    platformExtra: PLATFORM_EXTRA,
  },
  CBISEO_CUST_ORDER_LINK: {
    emphasizeType: '강조 없음',
    category: '예약 > 예약완료/예약내역',
    platformExtra: '',
  },
  CBISEO_CUST_SCHEDULE_D2: {
    emphasizeType: '강조표기형',
    category: '예약 > 예약상태',
    platformExtra: PLATFORM_EXTRA,
  },
  CBISEO_CUST_CHANGE: {
    emphasizeType: '강조 없음',
    category: '예약 > 예약상태',
    platformExtra: '',
  },
};

export function brandTemplateCopyMeta(code: string): { emphasizeType: string; category: string; platformExtra: string } {
  return BRAND_TEMPLATE_COPY_META[code] ?? {
    emphasizeType: '강조 없음',
    category: '예약 > 예약상태',
    platformExtra: '',
  };
}

export function brandTemplateCategory(code: string): string {
  return brandTemplateCopyMeta(code).category;
}

/** 보조문구는 강조표기형만. 자막이 없으면 부가문구를 쓴다. */
export function readBrandExtra(emphasizeType: string, subtitle: string, extra: string): string {
  if (emphasizeType !== '강조표기형') return '';
  const raw = subtitle.trim() || extra.trim();
  return raw.split(PLATFORM_EXTRA).join(BRAND_EXTRA);
}
const TOKEN_RE = /#\{[^}]+\}/g;

export function templateTokens(source: Pick<BrandTemplateSource, 'title' | 'extra' | 'content' | 'buttons'>): string[] {
  const chunks = [
    source.title,
    source.extra,
    source.content,
    ...source.buttons.flatMap((button) => [button.name, button.mobileUrl, button.pcUrl]),
  ];
  const found = chunks.join('\n').match(TOKEN_RE) ?? [];
  return [...new Set(found)];
}

/** 「본 알림은」으로 시작하는 문단부터 지우고, 끝의 빈 줄을 없앤다. */
export function stripPlatformDisclaimer(content: string): string {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const start = lines.findIndex((line) => line.trim().startsWith('본 알림은'));
  const kept = start >= 0 ? lines.slice(0, start) : lines;
  return kept.join('\n').replace(/\n+$/g, '');
}

function withBrandClosing(content: string): string {
  const body = stripPlatformDisclaimer(content);
  const already = body.split('\n').some((line) => line.trim() === BRAND_CLOSING);
  if (already) return body;
  return `${body}\n\n${BRAND_CLOSING}`;
}

export function buildBrandTemplateVariant(platformTemplate: BrandTemplateSource): BrandTemplateSource {
  return {
    name: platformTemplate.name,
    category: platformTemplate.category,
    emphasizeType: platformTemplate.emphasizeType,
    title: platformTemplate.title,
    extra: readBrandExtra(platformTemplate.emphasizeType, '', platformTemplate.extra),
    content: withBrandClosing(platformTemplate.content),
    buttons: platformTemplate.buttons.map((button) => ({ ...button })),
  };
}

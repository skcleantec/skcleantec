import {
  OPERATING_COMPANY_BADGE_COLOR_KEYS,
  type OperatingCompanyBadgeColorKey,
} from '../../../shared/operatingCompanyConfig';

export { OPERATING_COMPANY_BADGE_COLOR_KEYS, type OperatingCompanyBadgeColorKey };

const PALETTE: Record<
  OperatingCompanyBadgeColorKey,
  { bg: string; text: string; ring: string; swatch: string }
> = {
  indigo: {
    bg: 'bg-indigo-50',
    text: 'text-indigo-900',
    ring: 'ring-indigo-200/80',
    swatch: 'bg-indigo-500',
  },
  emerald: {
    bg: 'bg-emerald-50',
    text: 'text-emerald-900',
    ring: 'ring-emerald-200/80',
    swatch: 'bg-emerald-500',
  },
  amber: {
    bg: 'bg-amber-50',
    text: 'text-amber-900',
    ring: 'ring-amber-200/80',
    swatch: 'bg-amber-500',
  },
  rose: {
    bg: 'bg-rose-50',
    text: 'text-rose-900',
    ring: 'ring-rose-200/80',
    swatch: 'bg-rose-500',
  },
  sky: {
    bg: 'bg-sky-50',
    text: 'text-sky-900',
    ring: 'ring-sky-200/80',
    swatch: 'bg-sky-500',
  },
  violet: {
    bg: 'bg-violet-50',
    text: 'text-violet-900',
    ring: 'ring-violet-200/80',
    swatch: 'bg-violet-500',
  },
  teal: {
    bg: 'bg-teal-50',
    text: 'text-teal-900',
    ring: 'ring-teal-200/80',
    swatch: 'bg-teal-500',
  },
  orange: {
    bg: 'bg-orange-50',
    text: 'text-orange-900',
    ring: 'ring-orange-200/80',
    swatch: 'bg-orange-500',
  },
  fuchsia: {
    bg: 'bg-fuchsia-50',
    text: 'text-fuchsia-900',
    ring: 'ring-fuchsia-200/80',
    swatch: 'bg-fuchsia-500',
  },
  cyan: {
    bg: 'bg-cyan-50',
    text: 'text-cyan-900',
    ring: 'ring-cyan-200/80',
    swatch: 'bg-cyan-500',
  },
};

const PALETTE_LIST = OPERATING_COMPANY_BADGE_COLOR_KEYS.map((key) => ({ key, ...PALETTE[key] }));

function stablePaletteIndex(key: string): number {
  let h = 0;
  for (let i = 0; i < key.length; i++) {
    h = (Math.imul(31, h) + key.charCodeAt(i)) >>> 0;
  }
  return h % PALETTE_LIST.length;
}

export function isOperatingCompanyBadgeColorKey(
  value: string | null | undefined,
): value is OperatingCompanyBadgeColorKey {
  return !!value && (OPERATING_COMPANY_BADGE_COLOR_KEYS as readonly string[]).includes(value);
}

export function operatingCompanyBadgeColorOptions() {
  return PALETTE_LIST;
}

export function operatingCompanyBadgeColorClasses(input: {
  id?: string | null;
  slug?: string | null;
  name?: string | null;
  badgeColorKey?: string | null;
  inactive?: boolean;
}): string {
  if (input.inactive) {
    return 'bg-gray-100 text-gray-500 line-through ring-1 ring-inset ring-gray-200/80';
  }
  if (isOperatingCompanyBadgeColorKey(input.badgeColorKey)) {
    const { bg, text, ring } = PALETTE[input.badgeColorKey];
    return `${bg} ${text} ring-1 ring-inset ${ring}`;
  }
  const key = (input.id ?? input.slug ?? input.name ?? '').trim().toLowerCase();
  if (!key) {
    return 'bg-gray-100 text-gray-700 ring-1 ring-inset ring-gray-200/80';
  }
  const { bg, text, ring } = PALETTE_LIST[stablePaletteIndex(key)];
  return `${bg} ${text} ring-1 ring-inset ${ring}`;
}

/** 접수 목록용 — 눈에 확 띄는 진한 배지. 클래스는 Tailwind 가 찾을 수 있게 글자 그대로 둔다 */
const VIVID: Record<OperatingCompanyBadgeColorKey, string> = {
  indigo: 'bg-indigo-600 text-white ring-indigo-700',
  emerald: 'bg-emerald-600 text-white ring-emerald-700',
  amber: 'bg-amber-400 text-amber-950 ring-amber-500',
  rose: 'bg-rose-600 text-white ring-rose-700',
  sky: 'bg-sky-600 text-white ring-sky-700',
  violet: 'bg-violet-600 text-white ring-violet-700',
  teal: 'bg-teal-600 text-white ring-teal-700',
  orange: 'bg-orange-500 text-white ring-orange-600',
  fuchsia: 'bg-fuchsia-600 text-white ring-fuchsia-700',
  cyan: 'bg-cyan-400 text-cyan-950 ring-cyan-500',
};

/** 보색끼리 먼저 — 브랜드가 둘이면 남색·주황, 셋이면 + 초록 … */
const VIVID_ORDER: OperatingCompanyBadgeColorKey[] = [
  'indigo',
  'orange',
  'emerald',
  'rose',
  'sky',
  'amber',
  'violet',
  'teal',
  'fuchsia',
  'cyan',
];

/**
 * 브랜드마다 서로 다른 진한 색을 정한다. 업체가 고른 색이 있으면 그 색을 쓰되,
 * 두 브랜드가 같은 색이면 뒤 브랜드는 아직 안 쓴 보색으로 바꾼다.
 */
export function assignDistinctBrandColors(
  companies: { id: string; badgeColorKey?: string | null }[],
): Map<string, OperatingCompanyBadgeColorKey> {
  const used = new Set<OperatingCompanyBadgeColorKey>();
  const out = new Map<string, OperatingCompanyBadgeColorKey>();
  for (const c of companies) {
    if (isOperatingCompanyBadgeColorKey(c.badgeColorKey) && !used.has(c.badgeColorKey)) {
      out.set(c.id, c.badgeColorKey);
      used.add(c.badgeColorKey);
    }
  }
  for (const c of companies) {
    if (out.has(c.id)) continue;
    const next = VIVID_ORDER.find((k) => !used.has(k)) ?? VIVID_ORDER[out.size % VIVID_ORDER.length];
    out.set(c.id, next);
    used.add(next);
  }
  return out;
}

export function operatingCompanyVividClasses(key: OperatingCompanyBadgeColorKey): string {
  return `${VIVID[key]} ring-1 ring-inset`;
}

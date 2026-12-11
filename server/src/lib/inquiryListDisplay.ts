/** shared/inquiryListDisplay.ts 와 같은 내용 — 서버는 shared 를 바로 못 읽어 따로 둔다 */
/**
 * 서비스접수 목록 보기 설정 — 업체 전체가 같이 쓴다(관리자가 바꾼다).
 * 보이는 칸, 브랜드 색, 지역 강조, 추천 강조(예약일 임박·팀장 미배정)
 */
export const INQUIRY_LIST_COLUMN_KEYS = [
  'marketer',
  'service',
  'source',
  'customer',
  'phone',
  'address',
  'area',
  'preferredDate',
  'timeDistance',
  'status',
  'deposit',
  'notes',
  'photos',
  'inspection',
  'leader',
] as const;
export type InquiryListColumnKey = (typeof INQUIRY_LIST_COLUMN_KEYS)[number];

export const INQUIRY_LIST_COLUMN_LABEL: Record<InquiryListColumnKey, string> = {
  marketer: '접수자',
  service: '서비스',
  source: '유입',
  customer: '고객',
  phone: '연락처',
  address: '주소',
  area: '평수',
  preferredDate: '예약일',
  timeDistance: '시간·거리',
  status: '상태',
  deposit: '예약금',
  notes: '특이사항',
  photos: '사진첨부',
  inspection: '현장검수',
  leader: '팀장',
};

/** 강조 색 — 글자색·배경색으로 쓴다 */
export const INQUIRY_HIGHLIGHT_COLORS = ['red', 'orange', 'amber', 'green', 'teal', 'blue', 'indigo', 'purple', 'pink', 'slate'] as const;
export type InquiryHighlightColor = (typeof INQUIRY_HIGHLIGHT_COLORS)[number];

export const INQUIRY_HIGHLIGHT_COLOR_LABEL: Record<InquiryHighlightColor, string> = {
  red: '빨강',
  orange: '주황',
  amber: '노랑',
  green: '초록',
  teal: '청록',
  blue: '파랑',
  indigo: '남색',
  purple: '보라',
  pink: '분홍',
  slate: '회색',
};

export type InquiryRegionRule = {
  id: string;
  /** 주소에 이 글이 들어 있으면 강조 (예: 「강남구」, 「인천 연수구」, 「송도」) */
  keyword: string;
  textColor: InquiryHighlightColor | null;
  bgColor: InquiryHighlightColor | null;
  bold: boolean;
  underline: boolean;
  /** 주소 칸만 / 줄 전체 배경 */
  scope: 'address' | 'row';
};

export type InquiryListDisplaySettings = {
  hiddenColumns: InquiryListColumnKey[];
  /** 브랜드(운영 업체 id) → 배지 색. 없으면 자동으로 서로 다른 색 */
  brandColors: Record<string, string>;
  regionRules: InquiryRegionRule[];
  /** 추천: 예약일이 N일 안이면 예약일 칸 강조 (0 = 끔) */
  soonDays: number;
  /** 추천: 예약 확정인데 팀장 미배정이면 팀장 칸 빨갛게 */
  highlightUnassignedLeader: boolean;
  /** 추천: 특이사항 있는 줄 표시 강조 */
  highlightNotes: boolean;
  /** 칸 순서 (접수일·작업은 늘 맨 앞·맨 뒤) */
  columnOrder: InquiryListColumnKey[];
  /** 유입경로 이름(목록에 보이는 글) → 색 */
  sourceColors: Record<string, InquiryHighlightColor>;
  /** 금액이 이 이상이면 고객 칸 강조 (minWon 0 = 끔) */
  amountRule: { minWon: number; color: InquiryHighlightColor; bold: boolean };
  /** 줄 간격 */
  density: InquiryListDensity;
  /** 스케쥴 목록에도 색·강조(브랜드 색·지역 강조·큰 금액) 적용 */
  applyToSchedule: boolean;
};

export type InquiryListDensity = 'compact' | 'normal' | 'relaxed';
export const INQUIRY_LIST_DENSITY_LABEL: Record<InquiryListDensity, string> = {
  compact: '촘촘히',
  normal: '보통',
  relaxed: '넉넉히',
};

export const DEFAULT_INQUIRY_LIST_DISPLAY: InquiryListDisplaySettings = {
  hiddenColumns: [],
  brandColors: {},
  regionRules: [],
  soonDays: 0,
  highlightUnassignedLeader: false,
  highlightNotes: false,
  columnOrder: [...INQUIRY_LIST_COLUMN_KEYS],
  sourceColors: {},
  amountRule: { minWon: 0, color: 'purple', bold: true },
  density: 'normal',
  applyToSchedule: false,
};

/** 순서 목록을 모든 칸이 한 번씩 들어가게 맞춘다 */
export function normalizeInquiryColumnOrder(raw: unknown): InquiryListColumnKey[] {
  const known = INQUIRY_LIST_COLUMN_KEYS as readonly string[];
  const out: InquiryListColumnKey[] = [];
  if (Array.isArray(raw)) {
    for (const k of raw) {
      const v = String(k);
      if (known.includes(v) && !out.includes(v as InquiryListColumnKey)) out.push(v as InquiryListColumnKey);
    }
  }
  for (const k of INQUIRY_LIST_COLUMN_KEYS) if (!out.includes(k)) out.push(k);
  return out;
}

const BRAND_COLOR_KEYS = ['indigo', 'emerald', 'amber', 'rose', 'sky', 'violet', 'teal', 'orange', 'fuchsia', 'cyan'];

function isColor(v: unknown): v is InquiryHighlightColor {
  return typeof v === 'string' && (INQUIRY_HIGHLIGHT_COLORS as readonly string[]).includes(v);
}

/** 저장·읽기 때 모양을 맞춘다(모르는 값은 버림) */
export function sanitizeInquiryListDisplay(raw: unknown): InquiryListDisplaySettings {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const hidden = Array.isArray(o.hiddenColumns)
    ? (o.hiddenColumns.filter((k) => (INQUIRY_LIST_COLUMN_KEYS as readonly string[]).includes(String(k))) as InquiryListColumnKey[])
    : [];
  const brandColors: Record<string, string> = {};
  if (o.brandColors && typeof o.brandColors === 'object') {
    for (const [id, c] of Object.entries(o.brandColors as Record<string, unknown>)) {
      if (/^[0-9a-f-]{8,40}$/i.test(id) && typeof c === 'string' && BRAND_COLOR_KEYS.includes(c)) brandColors[id] = c;
    }
  }
  const regionRules: InquiryRegionRule[] = [];
  if (Array.isArray(o.regionRules)) {
    for (const r of o.regionRules.slice(0, 30)) {
      if (!r || typeof r !== 'object') continue;
      const x = r as Record<string, unknown>;
      const keyword = typeof x.keyword === 'string' ? x.keyword.replace(/\s+/g, ' ').trim().slice(0, 30) : '';
      if (!keyword) continue;
      regionRules.push({
        id: typeof x.id === 'string' && x.id ? x.id.slice(0, 40) : `r${regionRules.length}`,
        keyword,
        textColor: isColor(x.textColor) ? x.textColor : null,
        bgColor: isColor(x.bgColor) ? x.bgColor : null,
        bold: x.bold === true,
        underline: x.underline === true,
        scope: x.scope === 'row' ? 'row' : 'address',
      });
    }
  }
  const soon = Number(o.soonDays);
  const sourceColors: Record<string, InquiryHighlightColor> = {};
  if (o.sourceColors && typeof o.sourceColors === 'object') {
    for (const [label, c] of Object.entries(o.sourceColors as Record<string, unknown>).slice(0, 40)) {
      const k = label.trim().slice(0, 30);
      if (k && isColor(c)) sourceColors[k] = c;
    }
  }
  const ar = o.amountRule && typeof o.amountRule === 'object' ? (o.amountRule as Record<string, unknown>) : {};
  const minWon = Number(ar.minWon);
  const density = o.density === 'compact' || o.density === 'relaxed' ? o.density : 'normal';
  return {
    hiddenColumns: [...new Set(hidden)],
    brandColors,
    regionRules,
    soonDays: Number.isFinite(soon) ? Math.min(14, Math.max(0, Math.round(soon))) : 0,
    highlightUnassignedLeader: o.highlightUnassignedLeader === true,
    highlightNotes: o.highlightNotes === true,
    columnOrder: normalizeInquiryColumnOrder(o.columnOrder),
    sourceColors,
    amountRule: {
      minWon: Number.isFinite(minWon) ? Math.min(100_000_000, Math.max(0, Math.round(minWon))) : 0,
      color: isColor(ar.color) ? ar.color : 'purple',
      bold: ar.bold !== false,
    },
    density,
    applyToSchedule: o.applyToSchedule === true,
  };
}

/** 주소에 맞는 첫 지역 규칙 — 띄어쓰기는 무시하고 찾는다 */
export function matchInquiryRegionRule(address: string | null | undefined, rules: InquiryRegionRule[]): InquiryRegionRule | null {
  const a = String(address ?? '').replace(/\s+/g, '');
  if (!a) return null;
  for (const r of rules) {
    const k = r.keyword.replace(/\s+/g, '');
    if (k && a.includes(k)) return r;
  }
  return null;
}

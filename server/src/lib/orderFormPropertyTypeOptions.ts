/**
 * 건축물 유형 선택지(업체 공통) — 발급 화면 「건축물 유형」 톱니바퀴에서 저장.
 * 저장돼 있으면 모든 발주서 양식·고객 발주서·접수 수정·텔레CRM이 이 목록을 쓴다.
 * @see shared/orderFormPropertyTypeOptions.ts (클라이언트와 같은 내용으로 맞춘다)
 */

export type PropertyTypeOption = { value: string; label: string };

export const DEFAULT_PROPERTY_TYPE_OPTIONS: readonly PropertyTypeOption[] = [
  { value: '아파트', label: '아파트' },
  { value: '오피스텔', label: '오피스텔' },
  { value: '빌라(연립)', label: '빌라(연립)' },
  { value: '상가', label: '상가' },
  { value: '기타', label: '기타' },
];

export const PROPERTY_TYPE_OPTION_LABEL_MAX = 20;
export const PROPERTY_TYPE_OPTIONS_MAX = 20;

/** 「원/투룸」은 따로 고르는 칸이라 목록에 넣지 않는다 */
const RESERVED_LABELS = new Set(['원/투룸', '원투룸']);

/** DB 값 → 선택지 목록. 저장된 적 없으면 null */
export function parsePropertyTypeOptionsJson(raw: unknown): PropertyTypeOption[] | null {
  if (!Array.isArray(raw)) return null;
  const out = sanitizePropertyTypeOptionsList(raw);
  return out.length > 0 ? out : null;
}

export function sanitizePropertyTypeOptionsList(raw: unknown): PropertyTypeOption[] {
  if (!Array.isArray(raw)) return [];
  const out: PropertyTypeOption[] = [];
  const seenValue = new Set<string>();
  const seenLabel = new Set<string>();
  for (const item of raw) {
    let value = '';
    let label = '';
    if (typeof item === 'string') {
      value = item;
      label = item;
    } else if (item && typeof item === 'object' && !Array.isArray(item)) {
      const row = item as { value?: unknown; label?: unknown };
      label = String(row.label ?? '');
      value = String(row.value ?? '') || label;
    }
    label = label.trim().normalize('NFC').slice(0, PROPERTY_TYPE_OPTION_LABEL_MAX);
    value = value.trim().normalize('NFC').slice(0, 64);
    if (!label || !value || RESERVED_LABELS.has(label)) continue;
    if (seenValue.has(value) || seenLabel.has(label)) continue;
    seenValue.add(value);
    seenLabel.add(label);
    out.push({ value, label });
    if (out.length >= PROPERTY_TYPE_OPTIONS_MAX) break;
  }
  return out;
}

/** 저장 전 검사 — 문제가 있으면 사람이 읽는 오류 문장 */
export function validatePropertyTypeOptionsForSave(raw: unknown): { ok: true; options: PropertyTypeOption[] } | { ok: false; error: string } {
  if (!Array.isArray(raw)) return { ok: false, error: '건축물 유형 목록이 비어 있어요.' };
  const labels = raw.map((item) =>
    String(typeof item === 'string' ? item : (item as { label?: unknown } | null)?.label ?? '').trim(),
  );
  if (labels.some((l) => !l)) return { ok: false, error: '이름이 빈 건축물 유형이 있어요. 지우거나 이름을 적어 주세요.' };
  if (labels.some((l) => l.length > PROPERTY_TYPE_OPTION_LABEL_MAX)) {
    return { ok: false, error: `건축물 유형 이름은 ${PROPERTY_TYPE_OPTION_LABEL_MAX}자까지 적을 수 있어요.` };
  }
  if (labels.some((l) => RESERVED_LABELS.has(l))) return { ok: false, error: '「원/투룸」은 따로 고르는 칸이라 목록에 넣지 않아요.' };
  if (new Set(labels).size !== labels.length) return { ok: false, error: '같은 이름의 건축물 유형이 두 개 있어요.' };
  if (labels.length > PROPERTY_TYPE_OPTIONS_MAX) return { ok: false, error: `건축물 유형은 ${PROPERTY_TYPE_OPTIONS_MAX}개까지 넣을 수 있어요.` };
  const options = sanitizePropertyTypeOptionsList(raw);
  if (options.length === 0) return { ok: false, error: '건축물 유형을 한 개 이상 남겨 주세요.' };
  return { ok: true, options };
}

/**
 * 업체 공통 목록이 있으면 그것을, 없으면 양식(또는 기본) 목록을 쓴다.
 * 양식 쪽에 같은 값이 있으면 그 안내·그림은 살려 둔다.
 */
export function mergeTenantPropertyTypeOptions<T extends PropertyTypeOption>(
  tenant: PropertyTypeOption[] | null | undefined,
  fromTemplate: T[],
  extend: (o: PropertyTypeOption) => T,
): T[] {
  if (!tenant || tenant.length === 0) return fromTemplate;
  return tenant.map((o) => {
    const hit = fromTemplate.find((t) => t.value === o.value);
    return hit ? { ...hit, value: o.value, label: o.label } : extend(o);
  });
}

/** 접수 수정 등 — 이미 저장된 값이 목록에 없으면 맨 뒤에 붙여 그대로 보이게 */
export function propertyTypeOptionsWithCurrent(
  options: readonly PropertyTypeOption[],
  current: string | null | undefined,
): PropertyTypeOption[] {
  const list = [...options];
  const cur = String(current ?? '').trim();
  if (cur && !list.some((o) => o.value === cur)) {
    // 같은 이름이 목록에 있어도 저장값이 다르면(예전 방식으로 저장된 접수) 구분해서 보여 준다
    const dupName = list.some((o) => o.label === cur);
    list.push({ value: cur, label: dupName ? `${cur} (저장된 값)` : cur });
  }
  return list;
}

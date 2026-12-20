/** 오토봇 미소 딱지. 값은 바꾸지 않고, 여러 폰이 20초 안에 다시 물으면 오토봇을 다시 부르지 않는다. */
export const MISO_MARKS_CACHE_MS = 20_000;
export const MISO_MARKS_MAX_ITEMS = 200;
export const AUTOBOT_MISO_MARKS_URL = 'https://auto.skcleantec.com/api/v1/ext/miso/marks';

const ID_RE = /^\d{5,10}$/;

export type MisoMarkItem = {
  id: string;
  name: string;
  hired: boolean;
  contract: boolean;
  word?: string;
  /** 번호를 봤으면 true, 없음을 확인했으면 false. 번호 글자는 받지 않는다. */
  phone?: boolean;
  /** 서비스 희망일 YYYY-MM-DD. 빈 문자열이면 지움, 없으면 그대로 (오토봇 딱지 저장소 규칙) */
  date?: string;
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export type MisoMarksCache = {
  at: number;
  marks: Record<string, unknown>;
};

export function misoMarksTenantAllowed(slug: string | null | undefined): boolean {
  return slug?.trim().toLowerCase() === 'sk';
}

export function freshMarksCache(cache: MisoMarksCache | null, now: number): Record<string, unknown> | null {
  if (!cache) return null;
  if (now - cache.at >= MISO_MARKS_CACHE_MS) return null;
  return cache.marks;
}

export function parseMisoMarkItems(raw: unknown): { items: MisoMarkItem[] } | { error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { error: 'items 배열이 필요합니다.' };
  }
  const itemsRaw = (raw as { items?: unknown }).items;
  if (!Array.isArray(itemsRaw)) return { error: 'items 배열이 필요합니다.' };
  if (itemsRaw.length > MISO_MARKS_MAX_ITEMS) {
    return { error: '딱지는 한 번에 200건까지 보낼 수 있습니다.' };
  }
  const items: MisoMarkItem[] = [];
  for (const row of itemsRaw) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) {
      return { error: '딱지 항목 형식이 올바르지 않습니다.' };
    }
    const item = row as Record<string, unknown>;
    const id = typeof item.id === 'string' ? item.id.trim() : '';
    if (!ID_RE.test(id)) return { error: '고객번호는 5~10자리 숫자만 받을 수 있습니다.' };
    if (typeof item.name !== 'string' || item.name.length > 20) {
      return { error: '이름은 20자 이하만 받을 수 있습니다.' };
    }
    if (typeof item.hired !== 'boolean' || typeof item.contract !== 'boolean') {
      return { error: 'hired 와 contract 는 true 또는 false 여야 합니다.' };
    }
    const next: MisoMarkItem = { id, name: item.name, hired: item.hired, contract: item.contract };
    if ('word' in item) {
      if (typeof item.word !== 'string' || item.word.length > 12) {
        return { error: 'word 는 12자 이하만 받을 수 있습니다.' };
      }
      next.word = item.word;
    }
    if ('phone' in item) {
      if (typeof item.phone !== 'boolean') {
        return { error: 'phone 은 true 또는 false 여야 합니다.' };
      }
      next.phone = item.phone;
    }
    if ('date' in item) {
      if (typeof item.date !== 'string' || (item.date !== '' && !DATE_RE.test(item.date))) {
        return { error: 'date 는 YYYY-MM-DD 또는 빈 문자열이어야 합니다.' };
      }
      next.date = item.date;
    }
    items.push(next);
  }
  return { items };
}

export function marksCount(marks: Record<string, unknown> | null | undefined): number {
  if (!marks || typeof marks !== 'object') return 0;
  return Object.keys(marks).length;
}

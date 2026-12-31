import { kstText } from '../../lib/kstText.js';

/**
 * 접수 변경 이력 줄 → 고객 알림톡 #{변경내용}.
 * 청소일·시간·주소·금액·평수·구조·추가 청소만 남긴다.
 */

const WEEKDAY = ['일', '월', '화', '수', '목', '금', '토'] as const;

const CUSTOMER_FIELDS: Record<string, { display: string; kind: 'date' | 'plain' }> = {
  '청소 희망일': { display: '청소일', kind: 'date' },
  희망일: { display: '청소일', kind: 'date' },
  청소일: { display: '청소일', kind: 'date' },
  '희망 시간대': { display: '시간', kind: 'plain' },
  '희망 시간 상세': { display: '시간 상세', kind: 'plain' },
  주소: { display: '주소', kind: 'plain' },
  상세주소: { display: '상세주소', kind: 'plain' },
  총액: { display: '총액', kind: 'plain' },
  예약금: { display: '예약금', kind: 'plain' },
  잔금: { display: '잔금', kind: 'plain' },
  평수: { display: '평수', kind: 'plain' },
  방: { display: '방', kind: 'plain' },
  화장실: { display: '화장실', kind: 'plain' },
  베란다: { display: '베란다', kind: 'plain' },
  주방: { display: '주방', kind: 'plain' },
  '건물 유형': { display: '건물 유형', kind: 'plain' },
  '건물 구분': { display: '건물 구분', kind: 'plain' },
  '원/투룸 구분': { display: '원/투룸', kind: 'plain' },
  '원/투룸': { display: '원/투룸', kind: 'plain' },
  원룸: { display: '원/투룸', kind: 'plain' },
};

const DATE_LABELS = new Set(['청소 희망일', '희망일', '청소일']);

export type CustomerChangeSchedule = {
  date?: string | Date | null;
  timeSlot?: string | null;
};

function parseLabeled(line: string): { label: string; rest: string } | null {
  const idx = line.indexOf(':');
  if (idx <= 0) return null;
  return { label: line.slice(0, idx).trim(), rest: line.slice(idx + 1).trim() };
}

function splitArrow(rest: string): { before: string; after: string } | null {
  const idx = rest.indexOf(' → ');
  if (idx < 0) return null;
  return { before: rest.slice(0, idx).trim(), after: rest.slice(idx + 3).trim() };
}

function formatYmdLabel(ymd: string): string {
  const matched = ymd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!matched) return '';
  const year = Number(matched[1]);
  const month = Number(matched[2]);
  const day = Number(matched[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (dt.getUTCFullYear() !== year || dt.getUTCMonth() !== month - 1 || dt.getUTCDate() !== day) return '';
  const weekday = WEEKDAY[dt.getUTCDay()] ?? '';
  return `${month}/${day}(${weekday})`;
}

function formatCustomerDate(raw: string): string {
  const text = raw.trim();
  if (!text || text === '(없음)' || text === '없음') return '없음';
  const korean = text.match(/^(\d{4})년\s*(\d{1,2})월\s*(\d{1,2})일$/);
  if (korean) {
    const label = formatYmdLabel(
      `${korean[1]}-${korean[2].padStart(2, '0')}-${korean[3].padStart(2, '0')}`,
    );
    return label || text;
  }
  const iso = text.match(/^(\d{4}-\d{2}-\d{2})/);
  if (iso) return formatYmdLabel(iso[1]) || text;
  return text;
}

function plainValue(raw: string): string {
  const text = raw.trim();
  if (!text || text === '(없음)') return '없음';
  return text;
}

function formatScheduleDate(value: string | Date | null | undefined): string {
  if (value == null || value === '') return '';
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return '';
    const ymd = kstText(value).slice(0, 10);
    return formatYmdLabel(ymd);
  }
  const formatted = formatCustomerDate(String(value));
  return formatted === '없음' ? '' : formatted;
}

function shortSlot(raw: string | null | undefined): string {
  const text = String(raw ?? '').trim();
  if (!text || text === '(없음)' || text === '없음') return '';
  if (text.startsWith('오전')) return '오전';
  if (text.startsWith('오후')) return '오후';
  if (text.startsWith('사이')) return '사이청소';
  if (text.startsWith('조율')) return '조율';
  return text;
}

function isNewlyCancelled(line: string): boolean {
  const parsed = parseLabeled(line);
  if (!parsed || parsed.label !== '상태') return false;
  const parts = splitArrow(parsed.rest);
  if (!parts) return false;
  return parts.after === '취소' && parts.before !== '취소';
}

function valueFromLabeledLines(lines: string[], labels: Set<string>, side: 'before' | 'after'): string {
  for (const line of lines) {
    const parsed = parseLabeled(line);
    if (!parsed || !labels.has(parsed.label)) continue;
    const parts = splitArrow(parsed.rest);
    if (!parts) continue;
    return side === 'after' ? parts.after : parts.before;
  }
  return '';
}

function dateFromLines(lines: string[]): string {
  const after = formatCustomerDate(valueFromLabeledLines(lines, DATE_LABELS, 'after'));
  if (after && after !== '없음') return after;
  const before = formatCustomerDate(valueFromLabeledLines(lines, DATE_LABELS, 'before'));
  return before === '없음' ? '' : before;
}

function slotFromLines(lines: string[]): string {
  const labels = new Set(['희망 시간대']);
  const after = shortSlot(valueFromLabeledLines(lines, labels, 'after'));
  if (after) return after;
  return shortSlot(valueFromLabeledLines(lines, labels, 'before'));
}

function cancelSentence(lines: string[], schedule?: CustomerChangeSchedule | null): string {
  const date = formatScheduleDate(schedule?.date) || dateFromLines(lines);
  const slot = shortSlot(schedule?.timeSlot) || slotFromLines(lines);
  const bits = [date, slot].filter(Boolean);
  if (bits.length === 0) return '예약 취소';
  return `예약 취소 (${bits.join(' ')} 청소)`;
}

function formatExtraCharge(line: string): string | null {
  const added = line.match(/^추가 청소\/비용 추가:\s*(.+)$/);
  if (added) return `추가 청소 ${added[1].trim()}`;
  const removed = line.match(/^추가 청소\/비용 삭제:\s*(.+)$/);
  if (removed) return `추가 청소 삭제 ${removed[1].trim()}`;
  const changed = line.match(/^추가 청소\/비용 변경:\s*(.+)$/);
  if (changed) return `추가 청소 ${changed[1].trim()}`;
  return null;
}

/** 고객에게 보여줄 변경 줄. 없으면 null (알림 없음). */
export function buildCustomerChangeText(
  lines: readonly string[],
  schedule?: CustomerChangeSchedule | null,
): string | null {
  const list = lines.map((line) => line.trim()).filter(Boolean);
  if (list.some(isNewlyCancelled)) return cancelSentence(list, schedule);

  const out: string[] = [];
  for (const line of list) {
    const extra = formatExtraCharge(line);
    if (extra) {
      out.push(extra);
      continue;
    }
    const parsed = parseLabeled(line);
    if (!parsed) continue;
    const spec = CUSTOMER_FIELDS[parsed.label];
    if (!spec) continue;
    const parts = splitArrow(parsed.rest);
    if (!parts) continue;
    const before = spec.kind === 'date' ? formatCustomerDate(parts.before) : plainValue(parts.before);
    const after = spec.kind === 'date' ? formatCustomerDate(parts.after) : plainValue(parts.after);
    out.push(`${spec.display} ${before} → ${after}`);
  }
  return out.length > 0 ? out.join('\n') : null;
}

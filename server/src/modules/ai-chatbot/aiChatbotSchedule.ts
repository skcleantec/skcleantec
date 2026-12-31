/**
 * 상담봇 — 희망 날짜·시간대로 청소비서 스케줄 자리(TO)를 보고, 봇에게 줄 지침을 만든다.
 */
import { addDays, dowKo, readWantedDate, type WantedDate } from './aiChatbotScheduleRead.js';
import { buildScheduleStats, scheduleDayTo, type ScheduleDayTo } from '../dayoffs/dayoffs.routes.js';
import { kstDayRangeYmd } from '../inquiries/inquiryListDateRange.js';

export type { WantedDate, WantedSlot } from './aiChatbotScheduleRead.js';

export type ScheduleCheck = {
  wanted: WantedDate;
  /** 그날 자리 — 못 봤으면 null */
  to: { am: number; pm: number; closure: string | null } | null;
  /** 관제 한 줄 */
  state: '가능' | '불가' | '확인 필요' | '묻는 중' | '사이 통화' | null;
  /** 봇 지침 */
  note: string;
};

function dayLabel(ymd: string): string {
  return `${Number(ymd.slice(5, 7))}월 ${Number(ymd.slice(8, 10))}일(${dowKo(ymd)})`;
}

function toOf(row: ScheduleDayTo | null): { am: number; pm: number; closure: string | null } | null {
  if (!row) return null;
  return { am: Math.max(0, row.assignableMorning ?? 0), pm: Math.max(0, row.assignableAfternoonSlot ?? 0), closure: row.closureScope ?? null };
}

/** 오늘부터 며칠 안에 자리 있는 날 — 「가장 빠른 일정」 고객에게 제안할 것 */
async function earliestOpenDays(tenantId: string, todayYmd: string, days: number, take: number): Promise<{ ymd: string; am: number; pm: number }[]> {
  const start = addDays(todayYmd, 1);
  const end = addDays(todayYmd, days);
  const a = kstDayRangeYmd(start);
  const b = kstDayRangeYmd(end);
  if (!a || !b) return [];
  const stats = await buildScheduleStats(tenantId, { startYmd: start, endYmd: end, startDate: a.gte, endDate: b.lte });
  const out: { ymd: string; am: number; pm: number }[] = [];
  for (let i = 1; i <= days && out.length < take; i += 1) {
    const ymd = addDays(todayYmd, i);
    const t = toOf((stats.byDate[ymd] as ScheduleDayTo | undefined) ?? null);
    if (t && (t.am > 0 || t.pm > 0)) out.push({ ymd, am: t.am, pm: t.pm });
  }
  return out;
}

const ASK_SLOT = '오전·오후·사이(점심 전후) 중 어느 쪽이 편하신지';
const NOT_FIXED = '예약금 입금 전에는 자리를 확정해 드릴 수 없고, 입금이 확인되는 순서로 확정된다고 꼭 알린다';
const SLOT_HELP = '사이는 오전 팀이 끝나고 오후 팀이 오기 전 점심 전후 시간대';

/**
 * 방의 희망 날짜·시간대를 읽고 청소비서 스케줄에서 그날 자리를 본 뒤, 봇에게 줄 지침을 만든다.
 * 계산에 실패해도 초안은 써야 하므로 예외를 밖으로 내지 않는다.
 */
export async function scheduleCheckForRoom(args: { tenantId: string; requestInfo: string | null | undefined; customerTexts: string[]; todayYmd: string; /** 지금이 마케터 통화 가능 시간 안인지(사이청소 안내 방식) */ inCallHours?: boolean }): Promise<ScheduleCheck> {
  const wanted = readWantedDate(args.requestInfo, args.customerTexts, args.todayYmd);
  const lines: string[] = ['## 날짜·시간대 (청소비서 스케줄로 확인한 것 — 날짜·자리는 이 항목이 먼저다)'];
  const result: ScheduleCheck = { wanted, to: null, state: null, note: '' };
  const slotWord = wanted.slot === 'any' ? '아무 때나' : wanted.slot;
  try {
    if (wanted.kind === 'none' || wanted.kind === 'period') {
      result.state = '묻는 중';
      lines.push(wanted.kind === 'period' ? `- 고객 희망: 「${wanted.text}」 — 날짜가 정해지지 않았다.` : '- 고객이 아직 청소 날짜를 말하지 않았다.');
      lines.push(`- 원하시는 날짜와 ${ASK_SLOT}를 한 번에 여쭌다(${SLOT_HELP}). 날짜를 받으면 그날 자리를 확인해 안내한다고 말한다. 시간대를 이미 말했으면(${slotWord ?? '없음'}) 날짜만 여쭌다.`);
      if (wanted.kind === 'period' && /빠른|빨리|급|바로|이번\s*주|당장/.test(wanted.text ?? '')) {
        const open = await earliestOpenDays(args.tenantId, args.todayYmd, 10, 3);
        if (open.length) lines.push(`- 가장 빠른 일정을 원하니 자리 있는 가까운 날을 제안하며 여쭌다: ${open.map((o) => `${dayLabel(o.ymd)} ${[o.am > 0 ? '오전' : '', o.pm > 0 ? '오후' : ''].filter(Boolean).join('·')}`).join(' / ')}. 이 날짜들만 말하고, ${NOT_FIXED}.`);
        else lines.push('- 가장 빠른 일정을 원하지만 열흘 안에 자리가 없다. 「담당자가 가능한 가장 빠른 날짜를 확인해서 안내드릴게요」라고 하고 첫 줄에 `[넘김: 가까운 날짜 자리 없음]` 을 쓴다.');
      }
      result.note = lines.join('\n');
      return result;
    }
    const ymd = wanted.ymd!;
    const label = dayLabel(ymd);
    if (ymd < args.todayYmd) {
      result.state = '확인 필요';
      lines.push(`- 고객이 말한 날짜 ${label}(「${wanted.text}」)가 이미 지났다. 날짜를 다시 여쭌다(${ASK_SLOT}도 함께).`);
      result.note = lines.join('\n');
      return result;
    }
    const to = toOf(await scheduleDayTo(args.tenantId, ymd));
    result.to = to;
    if (!to) {
      result.state = '확인 필요';
      lines.push(`- 고객 희망: ${label}${slotWord ? ` ${slotWord}` : ''}. 그날 자리를 확인하지 못했다. 「일정 확인 후 안내드릴게요」라고만 하고 첫 줄에 \`[넘김: 일정 확인]\` 을 쓴다. 된다고 하지 않는다.`);
      result.note = lines.join('\n');
      return result;
    }
    const toLine = `- ${label} 자리: 오전 ${to.am} · 오후 ${to.pm}${to.closure === 'FULL' ? ' (관리자 전체 마감)' : to.closure === 'MORNING' ? ' (오전 마감)' : to.closure === 'AFTERNOON' ? ' (오후 마감)' : ''}`;
    lines.push(toLine);
    if (to.am <= 0 && to.pm <= 0) {
      result.state = '불가';
      lines.push(`- 고객 희망: ${label}${slotWord ? ` ${slotWord}` : ''} — 이 날은 오전·오후 모두 자리가 없다. 다른 날짜를 지어서 제안하지 않는다. 「${label}은 예약이 다 차서, 담당자가 가능한 날짜를 확인해서 바로 안내드릴게요」라고 하고 첫 줄에 \`[넘김: 일정 불가 ${ymd}]\` 을 쓴다.`);
      result.note = lines.join('\n');
      return result;
    }
    if (!wanted.slot) {
      result.state = '묻는 중';
      const closed = to.am <= 0 ? '오전은 이미 마감이라 오후·사이 중에서' : to.pm <= 0 ? '오후는 이미 마감이라 오전·사이 중에서' : '';
      lines.push(`- 고객 희망: ${label} — 시간대를 아직 모른다. ${closed || `${ASK_SLOT}`} 여쭌다(${SLOT_HELP}). 자리는 「${label} 가능해요」까지만 말하고, ${NOT_FIXED}.`);
      result.note = lines.join('\n');
      return result;
    }
    if (wanted.slot === '사이') {
      result.state = '사이 통화';
      const how = args.inCallHours === false
        ? '「사이 시간대는 추가 비용이 있어서 담당 마케터가 전화로 자세히 안내드릴게요. 지금은 상담 시간이 지나서, 휴대폰 번호와 통화 가능한 편한 시간을 남겨 주시면 업무시간에 전화드릴게요」라고 하고 번호·편한 시간을 한 번에 여쭌다'
        : '「사이 시간대는 추가 비용이 있어서 빠른 상담을 위해 담당 마케터에게 바로 전달드릴게요. 곧 전화드릴 거예요」라고 하고 휴대폰 번호를 여쭌다';
      lines.push('- 휴대폰 번호는 「## 통화 요청」 항목의 규칙대로(010 번호가 이미 있으면 안 묻고, 0504 안심번호뿐이면 휴대폰 번호를 여쭌다).');
      lines.push(`- 고객 희망: ${label} 사이 시간대. 사이청소는 추가 비용이 있어 담당 마케터가 전화로 안내해야 한다. ${how}. 첫 줄에 \`[넘김: 사이청소 통화 ${ymd}]\` 을 쓴다. 금액·가능 여부를 봇이 말하지 않는다.`);
      result.note = lines.join('\n');
      return result;
    }
    const slot: '오전' | '오후' = wanted.slot === 'any' ? (to.am >= to.pm ? '오전' : '오후') : wanted.slot;
    const left = slot === '오전' ? to.am : to.pm;
    if (left > 0) {
      result.state = '가능';
      lines.push(`- 고객 희망: ${label} ${slotWord}${wanted.slot === 'any' ? ` → 자리 있는 ${slot}으로 제안` : ''}. ${slot} 자리가 있다 → 「${label} ${slot} 가능해요」라고 안내하고 예약 진행(예약금·예약 방법 서식)으로 간다. ${NOT_FIXED}. 다른 시간대를 다시 묻지 않는다.`);
    } else {
      const other: '오전' | '오후' = slot === '오전' ? '오후' : '오전';
      result.state = '불가';
      lines.push(`- 고객 희망: ${label} ${slot} — ${slot}은 자리가 없고 ${other}은 ${other === '오전' ? to.am : to.pm}자리 남았다. 「${label} ${slot}은 마감이고 ${other}은 가능해요. ${other}으로 잡아 드릴까요?」라고 한 번 여쭌다(${NOT_FIXED}). ${other}도 어렵다고 하면 「담당자가 가능한 날짜를 확인해서 안내드릴게요」라고 하고 첫 줄에 \`[넘김: 일정 불가 ${ymd} ${slot}]\` 을 쓴다. 다른 날짜를 지어서 제안하지 않는다.`);
    }
    result.note = lines.join('\n');
    return result;
  } catch (e) {
    console.error('[ai-chatbot] schedule check failed', e instanceof Error ? e.message : e);
    result.state = wanted.kind === 'date' ? '확인 필요' : result.state;
    result.note = wanted.kind === 'date' ? `${lines[0]}\n- 그날 자리를 확인하지 못했다. 「일정 확인 후 안내드릴게요」라고만 하고 첫 줄에 \`[넘김: 일정 확인]\` 을 쓴다.` : '';
    return result;
  }
}

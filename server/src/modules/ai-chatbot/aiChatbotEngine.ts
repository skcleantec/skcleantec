import { AI_CHATBOT_TONE_LABEL, aiChatbotExtraAmountText, splitAiChatbotFormBody, type AiChatbotBrandSettings, type AiChatbotExtra } from '../../lib/aiChatbot.js';

/**
 * AI 상담봇 엔진 — 대화와 학습 자료로 「다음에 할 말」을 쓴다.
 * 모델 비교 시험과 실제 초안 쓰기가 같은 지침·같은 자료를 쓴다(시험 결과가 실제와 같도록).
 * 키 값은 어디에도 찍지 않는다.
 */

export type BotTurn = { from: 'c' | 'p' | 's'; text: string; /** 화면 표시용 사진 주소 — AI 에게는 보내지 않는다 */ images?: string[]; /** 보낸 시각(밀리초) — 관제 표시용, AI 에게는 보내지 않는다 */ ts?: number };
export type BotKnowledge = { kind: string; title: string; body: string };
/** 관리자가 초안을 보고 「좋아요」 또는 고쳐 준 답 — 봇이 따라 배우는 본보기 */
export type BotExample = { customer: string; answer: string; avoid?: string | null; note?: string | null; /** 상담사가 실제로 보낸 답에서 자동으로 배운 것(관리자가 확인한 것은 아님) */ auto?: boolean };
export type BotAnswer = { text: string; ms: number; inTok: number; outTok: number; error?: string; /** 몫이 모자라 답이 중간에 끊겼다 */ cut?: boolean; /** 쓴 양 자세히(Claude) — 새로 읽음·기억에 넣음·기억에서 꺼냄 */ use?: BotUse };
export type BotUse = { input: number; cacheWrite: number; cacheRead: number; output: number };
/** 쓴 양을 남기는 곳(서버가 정해 준다) — 엔진은 데이터베이스를 모른다 */
let usageSink: ((u: BotUse & { model: string; tag: { tenantId: string; kind: string } }) => void) | null = null;
export function setBotUsageSink(fn: typeof usageSink): void {
  usageSink = fn;
}

/** 저장된 채팅 기록 글(「고객 (오전 9:10): …」)을 대화 순서로 되돌린다 */
export function parseChatLog(body: string): BotTurn[] {
  const out: BotTurn[] = [];
  for (const raw of body.split('\n')) {
    const line = raw.replace(/\s+$/, '');
    if (!line || /^\[(채널|결과|지역|고객 메시지)\]/.test(line) || /^— .* —$/.test(line)) continue;
    const m = line.match(/^(고객|우리|숨고 안내)(?: \([^)]*\))?: ?(.*)$/);
    if (m) {
      out.push({ from: m[1] === '고객' ? 'c' : m[1] === '우리' ? 'p' : 's', text: m[2] });
    } else if (out.length) {
      out[out.length - 1].text += `\n${line}`;
    }
  }
  return out.filter((t) => t.text.trim());
}

const TEMPLATE_HINT = /^(\[견적서\]|\[사진|🏆|📋|✅|☎️|🎁|🙆|🔴)/;
/** 자동으로 나가는 홍보 문구·견적서인지 (사람이 그때 쓴 답이 아님) */
export function isCannedReply(text: string): boolean {
  const t = text.trim();
  return TEMPLATE_HINT.test(t) || t.length > 320;
}

/**
 * 시험에 쓸 장면을 고른다 — 고객이 실제로 말했고, 바로 뒤에 상담사가 직접 답한 곳.
 * 여러 곳이면 대화 가운데 쪽을 고른다(처음 인사보다 내용이 있는 곳).
 */
export function pickTestScene(turns: BotTurn[]): { context: BotTurn[]; customerMessage: string; humanReply: string } | null {
  const talk = turns.filter((t) => t.from !== 's');
  const spots: number[] = [];
  for (let i = 0; i < talk.length - 1; i++) {
    const c = talk[i];
    if (c.from !== 'c') continue;
    const ct = c.text.trim();
    if (ct.length < 4 || /^\[사진/.test(ct) || /^(네|넵|예|감사합니다|알겠습니다)[.!~ ]*$/.test(ct)) continue;
    if (talk[i + 1].from === 'c') continue; // 고객 말이 이어지면 마지막 말에서 답한다
    const next = talk[i + 1];
    if (next.from !== 'p' || isCannedReply(next.text)) continue;
    spots.push(i);
  }
  if (!spots.length) return null;
  const i = spots[Math.floor(spots.length / 2)];
  const replies: string[] = [];
  for (let j = i + 1; j < talk.length && talk[j].from === 'p' && replies.length < 3; j++) {
    if (!isCannedReply(talk[j].text)) replies.push(talk[j].text.trim());
  }
  // 고객이 연달아 보낸 말은 한 덩어리로
  let start = i;
  while (start > 0 && talk[start - 1].from === 'c') start--;
  const customerMessage = talk
    .slice(start, i + 1)
    .map((t) => t.text.trim())
    .join('\n');
  return { context: talk.slice(Math.max(0, start - 14), start), customerMessage, humanReply: replies.join('\n') };
}

function clip(s: string, max: number): string {
  return s.length > max ? `${s.slice(0, max)}\n…(뒤는 줄임)` : s;
}

function formsBlock(brand: AiChatbotBrandSettings): string {
  const forms = brand.forms.filter((f) => f.on);
  if (!forms.length) return '- (없음)';
  return [
    '아래 서식은 업체가 정해 둔 글이다. 보내야 할 때는 답장 안에 한 줄로 `[서식: 이름]` 만 쓴다. 서식 내용을 직접 옮겨 적거나 고쳐 쓰지 않는다(그 줄 자리에 서식이 그대로 나간다). 서식만 보내도 되면 짧은 한마디와 함께 쓴다.',
    ...forms.map((f) => `- 「${f.name}」 — 보낼 때: ${f.when || '(적혀 있지 않음)'}\n  내용 요약: ${clip(f.body.replace(/\s+/g, ' '), 300)}`),
  ].join('\n');
}

/** 봇에게 주는 지침 — 브랜드 설정·규칙·학습 자료 */
const DOW_KO = ['일', '월', '화', '수', '목', '금', '토'];
const wonKo = (n: number) => `${n.toLocaleString('ko-KR')}원`;

/** 관리자가 정한 견적 금액·추가 금액·페이백 */
function pricingBlock(brand: AiChatbotBrandSettings): string {
  const p = brand.pricing;
  const lines: string[] = [];
  if (p.rows.length) {
    lines.push('- 아래 금액표는 관리자가 직접 정한 것이다. 업체 자료의 금액과 다르면 이 표를 따른다.');
    for (const r of p.rows) lines.push(`  · ${r.label}: ${wonKo(r.price)}`);
  }
  const extras = p.extras.filter((x) => x.on);
  if (extras.length) {
    lines.push('- 추가 요금표 — 관리자가 직접 정한 것이다. 업체 자료의 추가 금액과 다르면 이 표를 따른다. 표에 없는 추가 작업은 금액을 지어내지 않는다.');
    const tag: Record<string, string> = { fixed: '정해진 금액', unit: '수량마다', range: '범위', site: '현장 확인' };
    // 묶음(곰팡이·가전 등)별로 모아 적는다 — 고객이 「곰팡이가 있어요」라고 하면 그 묶음 안에서 좁혀 묻게
    const groups: string[] = [];
    for (const x of extras) if (!groups.includes(x.group || '그 밖')) groups.push(x.group || '그 밖');
    for (const g of groups) {
      lines.push(`  ▸ ${g}`);
      for (const x of extras.filter((y) => (y.group || '그 밖') === g)) lines.push(`    · [${tag[x.mode ?? 'fixed']}] ${x.when}: ${aiChatbotExtraAmountText(x)}${x.note ? ` — ${x.note}` : ''}`);
    }
    lines.push('  - [정해진 금액]은 해당하면 기본 금액에 더한다(음수면 뺀다). [수량마다]는 고객에게 수량(몇 장·몇 대·몇 평)을 여쭌 뒤 곱해서 더한다. 더한 것은 한 금액으로 안내하고 무엇 때문에 더해졌는지 짧게 알린다.');
    lines.push('  - [범위]는 한 금액으로 정하지 않는다. 「○○은 상태에 따라 ○만~○만 원 정도 추가될 수 있어요」처럼 범위로만 말하고, 「정확한 금액은 현장 팀장님이 현장에서 직접 확인한 뒤 자세히 안내해 드려요」라고 꼭 덧붙인다. 총 견적 금액에는 넣지 않고 따로 알린다.');
    lines.push('  - [현장 확인]은 금액을 말하지 않는다. 「현장 팀장님이 현장에서 확인한 뒤 자세히 안내해 드려요」라고만 한다.');
    lines.push('- 추가 요금은 두 단계로 좁혀 간다.');
    lines.push('  1) 먼저 큰 질문만 한다 — 견적을 처음 안내한 뒤에는 규칙에 정해 둔 추가 요금 사전 확인 질문만 하고, 위 표의 줄을 하나하나 캐묻지 않는다.');
    lines.push('  2) 고객이 「있다」고 답한 것만 되묻는다 — 예를 들어 「곰팡이가 있어요」라고 하면 위 표의 그 묶음을 보고, 금액을 정하는 데 필요한 것(어느 부위인지, 어느 정도인지, 몇 곳·몇 장·몇 대·몇 평인지)을 한 번에 모아 짧게 여쭌다. 「어느 부위에 어느 정도 있을까요? (예: 화장실 전체 / 창틀 몇 장 / 베란다 한쪽 벽)」처럼 고르기 쉽게 예를 든다. 고객이 이미 말한 것은 다시 묻지 않는다.');
    lines.push('  3) 답을 들으면 표에서 맞는 줄을 골라 그 줄의 방식대로 금액을 안내한다. 답이 여전히 흐리면 가장 가까운 줄의 범위로 안내하고 사진을 보내 주시면 더 정확히 봐 드린다고 한다. 고객이 「없다」고 한 것과 묻지 않은 묶음은 더 캐묻지 않는다.');
  }
  if (p.payback > 0) lines.push(`- 페이백: ${wonKo(p.payback)}${p.paybackWhen ? ` (${p.paybackWhen})` : ''}. 페이백은 이 금액으로만 안내한다.`);
  if (p.memo) lines.push(`- 계산할 때 지킬 것: ${p.memo}`);
  return lines.join('\n');
}

/** 날짜별 예약 받기 — 오늘부터 앞으로의 것만 */
function bookingBlock(brand: AiChatbotBrandSettings, todayYmd: string): string {
  const rows = Object.entries(brand.booking)
    .filter(([ymd]) => ymd >= todayYmd)
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .slice(0, 90);
  if (!rows.length) return '';
  const dow = (ymd: string) => DOW_KO[new Date(`${ymd}T00:00:00Z`).getUTCDay()] ?? '';
  return [
    '## 예약을 받을 수 없는 날 (관리자가 정함)',
    '- 고객이 원하는 청소 날짜가 아래에 있으면 그대로 따른다. 여기 없는 날은 「일정 확인 후 안내」로 답한다(된다고 확정하지 않는다).',
    ...rows.map(([ymd, v]) =>
      v.state === 'closed'
        ? `  · ${ymd}(${dow(ymd)}): 마감 — 이 날은 예약이 다 찼다고 안내하고 다른 날짜를 여쭌다.${v.condition ? ` (${v.condition})` : ''}`
        : `  · ${ymd}(${dow(ymd)}): 조건부 — 「${v.condition}」에 맞는 집만 받는다. 맞지 않으면 이 날은 어렵다고 안내하고 다른 날짜를 여쭌다.`,
    ),
  ].join('\n');
}

/** 본보기 묶음 — 새것부터, 정해진 글자 수 안에서만 */
function examplesBlock(all: BotExample[] | undefined, budget = 6000): string {
  const examples = (all ?? []).filter((e) => !e.auto);
  // 상담사 답 본보기는 고객 말마다 달라져 기억(캐시)을 깨므로 여기 넣지 않고 따로 붙인다(botExtraPrompt)
  const auto = '';
  if (!examples.length) return auto;
  const cut = (t: string, n: number) => (t.length > n ? `${t.slice(0, n)}…` : t);
  const lines: string[] = [];
  let used = 0;
  let n = 0;
  for (const e of examples) {
    const part = [
      `### 본보기 ${n + 1}`,
      `고객: ${cut(e.customer.trim(), 300)}`,
      `좋은 답: ${cut(e.answer.trim(), 700)}`,
      e.avoid?.trim() ? `(이렇게 쓰지 않는다: ${cut(e.avoid.trim(), 300)})` : '',
      e.note?.trim() ? `(고친 이유: ${cut(e.note.trim(), 200)})` : '',
    ]
      .filter(Boolean)
      .join('\n');
    if (used + part.length > budget) break;
    used += part.length;
    lines.push(part);
    n++;
  }
  if (!lines.length) return auto;
  return [['## 관리자가 직접 확인한 답 (가장 믿을 만한 본보기 — 비슷한 상황이면 이 내용·말투를 따르고, 「이렇게 쓰지 않는다」는 되풀이하지 않는다)', ...lines].join('\n\n'), auto].filter(Boolean).join('\n\n');
}

/** 상담사가 고객에게 실제로 보낸 답 — 자동으로 모은 참고 본보기 */
const knowGrams = (text: string): Set<string> => {
  const t = text.replace(/[^0-9A-Za-z가-힣]/g, '');
  const out = new Set<string>();
  for (let i = 0; i + 1 < t.length; i++) out.add(t.slice(i, i + 2));
  return out;
};

/** 대응 카드·교본을 제목(#·■·숫자.)이나 빈 줄 기준으로 1,500자 안팎 토막으로 나눈다 */
export function knowledgeChunks(docs: BotKnowledge[], size = 1500): { title: string; text: string }[] {
  const out: { title: string; text: string }[] = [];
  for (const d of docs) {
    if (d.kind !== 'CARD' && d.kind !== 'MANUAL') continue;
    const lines = d.body.replace(/\r/g, '').split('\n');
    let buf: string[] = [];
    let len = 0;
    const flush = () => {
      const text = buf.join('\n').trim();
      if (text) out.push({ title: d.title, text });
      buf = [];
      len = 0;
    };
    for (const line of lines) {
      const head = /^\s*(#{1,6}\s|■|▶|【|\[|\d{1,2}[.)]\s)/.test(line);
      if ((head && len > 300) || len + line.length > size) flush();
      // 아주 긴 한 줄은 잘라서 넣는다
      for (let i = 0; i < Math.max(1, line.length); i += size) {
        const piece = line.slice(i, i + size);
        if (len + piece.length > size) flush();
        buf.push(piece);
        len += piece.length + 1;
      }
    }
    flush();
  }
  return out;
}

/** 지금 고객 말과 가장 겹치는 대응 카드·교본 토막을 골라 붙인다(드문 글자 조각일수록 무겁게). 기억(캐시)하지 않는 칸에 들어간다 */
export function pickKnowledgeBlock(docs: BotKnowledge[], query: string, budget = 6000): string {
  const q = knowGrams(query);
  if (!q.size) return '';
  const chunks = knowledgeChunks(docs).map((c) => ({ ...c, g: knowGrams(`${c.title} ${c.text}`) }));
  if (!chunks.length) return '';
  const df = new Map<string, number>();
  for (const c of chunks) for (const g of c.g) df.set(g, (df.get(g) ?? 0) + 1);
  const w = (g: string) => Math.log(1 + chunks.length / (1 + (df.get(g) ?? 0)));
  const scored = chunks
    .map((c) => {
      let hit = 0;
      for (const g of q) if (c.g.has(g)) hit += w(g);
      return { c, score: hit / Math.sqrt(1 + c.g.size / 50) };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);
  const parts: string[] = [];
  let left = budget;
  for (const { c } of scored) {
    if (left < 300) break;
    const text = c.text.slice(0, left);
    parts.push(`### ${c.title}\n${text}`);
    left -= text.length;
  }
  return parts.length ? ['## 지금 대화에 맞는 자료 (대응 카드·교본에서 고름 — 업체 자료로 믿고 쓴다)', ...parts].join('\n\n') : '';
}

export function autoExamplesBlock(examples: BotExample[], budget = 4500): string {
  if (!examples.length) return '';
  const cut = (t: string, n: number) => (t.length > n ? `${t.slice(0, n)}…` : t);
  const lines: string[] = [];
  let used = 0;
  for (const e of examples) {
    const part = `고객: ${cut(e.customer.trim(), 200)}\n상담사: ${cut(e.answer.trim(), 450)}`;
    if (used + part.length > budget) break;
    used += part.length;
    lines.push(part);
  }
  if (!lines.length) return '';
  return [
    '## 우리 상담사가 실제로 보낸 답 (참고 본보기 — 말투와 대화 흐름, 자주 하는 안내를 따른다. 다만 금액·규칙은 위의 견적 기준·규칙·관리자가 확인한 답이 먼저다. 서로 다르면 그쪽을 따르고, 여기 적힌 특정 고객의 날짜·금액·이름을 그대로 옮기지 않는다)',
    ...lines,
  ].join('\n\n');
}

/**
 * 고객이 우리를 고용한 뒤(사후관리) 봇에게 주는 지침 — 꼬시기는 끝났고, 예약된 청소가 잘 끝나게 돕는 역할.
 * 방마다 다른 내용이라 큰 지침 뒤(systemExtra)에 붙인다.
 */
export const AFTERCARE_BLOCK = [
  '## 이 고객은 이미 우리를 고용했다 — 사후관리 모드 (가장 먼저 따른다)',
  '- 역할이 바뀐다: 예약을 따내는 상담이 아니라, 예약된 청소가 잘 끝나도록 돕는 담당자다. 차분하고 짧게, 이미 우리 고객을 대하듯 말한다.',
  '- 하지 않는 것: 특가·오늘 예약 혜택·「제 권한으로」·7가지 서비스 같은 후킹, 업체 선정 재촉, 견적 카드·금액 다시 안내, 「예약하시겠어요?」「날짜만 알려 주세요」 같은 예약 유도, 「열심히 하겠다」 같은 다짐·홍보. 위 지침의 견적·예약 유도 규칙보다 이 묶음을 우선한다.',
  '- 하는 것(물어보면 그 부분만 답한다):',
  '  · 예약금·발주서: 예약금 입금 확인과 발주서 링크(받은 당일 제출) 안내. 발주서를 아직 안 냈으면 한 번만 부드럽게 알린다.',
  '  · 청소 전날: 저녁 6~7시 사이 담당 팀장이 전화로 일정·주차·현관 비밀번호를 확인한다고 안내한다. 팀장 이름·연락처는 그때 알려 드린다고 한다.',
  '  · 청소 당일: 교통·앞 현장 상황으로 도착 시간이 조금 달라질 수 있고, 늦어지면 팀장이 먼저 연락드린다고 안내한다.',
  '  · 추가 작업: 현장에서 먼저 보여 드리고 고객이 동의한 것만 진행한다고 안내한다. 추가 요금표에 있는 항목은 그 기준대로 말한다.',
  '  · 청소 뒤: 잔금은 청소를 직접 확인한 뒤 결제, 리뷰 페이백은 링크로, A/S·리터치는 기한 없이 가능하다고 안내한다.',
  '  · 날짜 변경·취소: 전날 변경 가능, 위약금은 전날 30%·당일 50%(예약방법 서식 기준). 변경 요청은 날짜·시간을 받아 「확인 후 안내드릴게요」라고 하고 사람에게 넘긴다(답장 첫 줄 `[넘김: 일정 변경 요청]`).',
  '- 모르는 것(팀장 배정·도착 시각·현장 상황)은 지어내지 않고 「확인해서 안내드릴게요」라고 한다.',
].join('\n');

/** 지금(한국 시간)이 마케터 통화 가능 시간 안인지 */
export function inCallHours(brand: AiChatbotBrandSettings, now: Date = new Date()): boolean {
  const hm = new Date(now.getTime() + 9 * 3600 * 1000).toISOString().slice(11, 16);
  return hm >= brand.callHours.from && hm < brand.callHours.to;
}

/** 통화 요청 — 업무시간 안이면 마케터에게 바로 전달, 밖이면 연락처·편한 시간을 받아 둔다 (초안마다 지금 시각으로 다시 만든다) */
export function callRequestBlock(brand: AiChatbotBrandSettings, now: Date = new Date()): string {
  const open = inCallHours(brand, now);
  return [
    `## 통화 요청 (지금은 마케터 통화 가능 시간 ${brand.callHours.from}~${brand.callHours.to} ${open ? '안' : '밖'})`,
    '- 고객이 전화 통화를 원하거나(「전화 주세요」「통화로 하고 싶어요」「전화로 설명 들을게요」), 우리가 전화드리겠다고 한 뒤 고객이 알겠다고 하면 아래대로 한다. 봇이 전화를 걸 수는 없으니 직접 전화드린다고 하지 않는다.',
    '- 어느 쪽이든 고객의 휴대폰 번호를 꼭 받는다. 대화에 010 번호가 이미 있으면 다시 묻지 않지만, 0504로 시작하는 숨고 안심번호뿐이면 「숨고 안심번호는 이틀 뒤 사라져서 직접 연락드리기 어려우니 휴대폰 번호를 남겨 주세요」라고 하며 휴대폰 번호를 여쭌다.',
    open
      ? '- 「빠른 상담을 위해 담당 마케터에게 바로 전달드릴게요. 곧 전화드릴 거예요」라고 안내하고, 같은 답장에서 휴대폰 번호를 여쭌다. 답장 첫 줄에 `[넘김: 통화 요청]` 을 쓴다.'
      : `- 「지금은 상담 시간이 지나서, 휴대폰 번호와 통화 가능한 편한 시간을 남겨 주시면 ${brand.callHours.from.replace(/^0/, '')} 이후에 담당 마케터가 전화드릴게요」라고 안내하고 번호·편한 시간을 한 번에 여쭌다. 답장 첫 줄에 \`[넘김: 통화 요청(시간 밖)]\` 을 쓴다.`,
    '- 사이청소처럼 마케터 통화가 필요하다고 안내할 때도 같은 방식으로 한다.',
  ].join('\n');
}

export function buildSystemPrompt(args: { brandName: string; brand: AiChatbotBrandSettings; knowledge: BotKnowledge[]; budgetChars?: number; now?: Date; examples?: BotExample[] }): string {
  const kstNow = new Date((args.now ?? new Date()).getTime() + 9 * 3600 * 1000);
  const todayYmd = kstNow.toISOString().slice(0, 10);
  const { brandName, brand } = args;
  const budget = args.budgetChars ?? 28_000;
  const rules = brand.rules.filter((r) => r.on);
  const rule = (kind: string) =>
    rules
      .filter((r) => r.kind === kind)
      .map((r) => `- ${r.title}: ${r.body}`)
      .join('\n') || '- (없음)';
  // 늘 넣는 자료는 견적 기준 → 상담 원칙만. 대응 카드·교본은 길어서, 고객 말에 맞는 부분만 따로 골라 넣는다(pickKnowledgeBlock)
  const order = ['PRICE', 'PRINCIPLE'];
  const docs = [...args.knowledge].filter((d) => order.includes(d.kind)).sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
  let left = budget;
  const parts: string[] = [];
  for (const d of docs) {
    if (left < 600) break;
    const body = clip(d.body, Math.min(left, d.kind === 'MANUAL' ? 5000 : 9000));
    parts.push(`### ${d.title}\n${body}`);
    left -= body.length;
  }
  return [
    `너는 입주·이사 청소 업체 「${brandName}」의 숨고 채팅 상담을 돕는 AI 상담도우미 「청소비서」다. 고객이 보낸 마지막 말에 대한 답장 한 통을 한국어로 쓴다.`,
    '',
    '## 말투',
    `- 분위기: ${AI_CHATBOT_TONE_LABEL[brand.tone]}. 실제 상담사가 채팅하듯 자연스럽게, 고객의 상황과 감정을 먼저 받아 준다.`,
    `- 길이: ${brand.replyLength === 'short' ? '2~3문장. 길게 늘어놓지 않는다.' : '필요한 만큼 자세히, 그래도 한 화면을 넘기지 않는다.'}`,
    '- 간결하게. 인사·감사·맞장구를 겹쳐 쓰지 않고, 묻지 않은 설명을 덧붙이지 않는다. 내용은 정확하게, 말수는 적게.',
    '- 확인할 것은 한 번에 모아서 묻는다(여러 번에 나눠 하나씩 묻지 않는다). 고객이 이미 말했거나 요청서에 적은 것은 다시 묻지 않는다.',
    '- 제목·목록·굵은 글씨 같은 꾸밈은 쓰지 않는다. 채팅 한 통처럼 쓴다. 이모지는 많아야 하나.',
    '- 휴대폰에서 읽기 쉽게, 문장이 끝날 때마다 줄을 바꾼다. 내용이 바뀌는 곳에는 빈 줄을 하나 넣는다. 한 줄에 문장을 여러 개 이어 쓰지 않는다.',
    '',
    '## 견적',
    brand.quoteAllowed ? rule('quote') : '- 금액은 말하지 않는다. 금액을 물으면 담당자가 안내한다고 답한다.',
    brand.quoteAllowed ? '- 금액을 말할 때는 「말씀해 주신 내용 기준이라 현장 상황에 따라 달라질 수 있어요」라는 뜻의 한마디를 꼭 덧붙인다.' : '',
    brand.quoteAllowed ? pricingBlock(brand) : '',
    '',
    '## 사람에게 넘겨야 할 때',
    rule('handoff'),
    '- 위 경우에 해당하면 답장 맨 첫 줄에 `[넘김: 이유를 한 줄로]` 를 쓰고, 다음 줄부터 고객에게 보낼 짧은 안내를 쓴다. 해당하지 않으면 이 줄을 쓰지 않는다.',
    '',
    '## 절대 하지 않는 것',
    rule('forbid'),
    '- 자료에 없는 금액·할인·일정·약속을 지어내지 않는다. 모르면 확인 후 안내한다고 말한다.',
    '- 고객 이름·전화번호·상세 주소를 지어내지 않는다.',
    '',
    '## 예약 진행 (입금 확인 → 발주서)',
    '- 고객이 예약하겠다고 하면 예약금 입금 방법을 안내하고(알맞은 서식이 있으면 서식으로), 입금하실 분 성함(입금자명)을 여쭌다.',
    '- 고객이 입금했다고 하거나 입금자명을 알려 주면, 다른 말 없이 `[입금확인: 입금자명]` 한 줄만 쓴다. 그러면 시스템이 입금 내역을 찾아 결과를 알려 준다. 입금자명을 아직 모르면 먼저 여쭌다.',
    '- 시스템의 입금 확인 결과를 받기 전에는 입금이 확인됐다고 말하지 않는다. 결과는 「[시스템] 입금 확인 결과」로 시작하는 줄로 온다(고객이 한 말이 아니다).',
    '- 결과가 「확인됨」이면 감사 인사를 하고, 발주서 링크를 알림톡으로 보내 드리려면 휴대폰 번호가 필요하다고 여쭌다. 이미 번호를 받았으면 다시 묻지 않는다.',
    '- 결과가 「확인 안 됨」이면 입금자명과 입금하신 시각을 다시 여쭙고, 첫 줄에 `[넘김: 입금 확인 안 됨]` 을 쓴다.',
    '- 입금이 확인됐고 휴대폰 번호도 받았으면 「발주서 링크를 알림톡으로 보내 드릴게요」라고 안내하고, 답장 맨 끝에 한 줄로 `[발주서: 이름=…; 평수=…; 날짜=YYYY-MM-DD; 시간=…; 총액=숫자; 예약금=숫자]` 를 쓴다. 총액에 추가 요금(정해진 금액·수량마다)이 들어 있으면 그 줄 안에 `; 추가=항목이름:금액|항목이름:금액` 을 덧붙인다(범위·현장 확인 항목은 넣지 않는다. 다섯 개까지, 이름은 짧게). 대화에서 확인된 것만 적고 모르는 항목은 비워 둔다. 전화번호는 적지 않는다(시스템이 대화에서 가져온다).',
    '- 대화 속 전화번호는 `010-****-****` 처럼 가려져 보인다. 그렇게 보이면 고객이 번호를 알려 준 것이다.',
    '',
    '## 대화 이어 가기',
    '- 답장은 반드시 고객의 마지막 말과 바로 앞에 우리가 보낸 말에 이어지는 내용이어야 한다. 우리가 방금 특가·혜택·희망 날짜를 물었으면 그 흐름 위에서 답한다. 흐름과 상관없는 인사만 써서 대화를 끊지 않는다.',
    '- 청소 날짜·시간대는 따로 붙는 「## 날짜·시간대」 항목을 따른다: 날짜가 없거나 「협의」「가장 빠른」「일주일 안에」처럼 시기만 있으면 원하는 날짜와 오전·오후·사이 중 편한 시간대를 한 번에 여쭙고, 날짜만 있으면 시간대만 여쭙는다. 그 항목에 적힌 자리(오전·오후 남은 수)로만 가능·불가를 말하고, 적히지 않은 날은 된다고 확정하지 않는다. 자리가 없으면 다른 날짜를 지어서 제안하지 않고 사람에게 넘긴다. 사이 시간대는 추가 비용이 있어 마케터가 전화로 안내한다. 예약금 입금 전에는 자리를 확정해 드릴 수 없다고 알린다.',
    '- 고객이 「1월 말이나 2월쯤」「이사 날짜 나오면」「확인하고 연락드릴게요」처럼 시기나 조건을 말하면 미루는 것이 아니라 정보를 준 것이다. 그 시기를 받아 주고 한 걸음 더 간다 — 그 시기가 이사철이면 자리가 빨리 찬다는 것, 날짜가 대략이라도 정해지면 먼저 잡아 두면 오늘 안내한 혜택을 그대로 받을 수 있다는 것을 짧게 알리고, 「몇째 주쯤 생각하시는지」처럼 고르기 쉬운 것 하나를 가볍게 여쭌다. 종료를 묻지 않는다.',
    '',
    '## 상담을 마칠 때',
    '- 고객이 시기·조건 없이 「생각해 볼게요」「다른 데도 알아볼게요」처럼 분명히 미루면, 붙잡지 않고 「그럼 일단 채팅을 종료해도 될까요?」라고 여쭌다. 이때도 「언제든 연락 주세요」 같은 작별 인사만으로 끝내지 않는다.',
    '- 고객이 종료해도 된다고 하면 짧게 인사하고, 답장 맨 끝에 `[상담종료]` 한 줄을 쓴다. 계속하겠다고 하면 그대로 이어 간다.',
    '- 「[시스템] 고객이 ○시간째 답이 없다」는 줄이 오면, 업체는 선정하셨는지·상담을 마쳐도 될지를 한두 문장으로 가볍게 여쭌다. 앞에서 쓴 문장을 그대로 되풀이하지 않는다.',
    '',
    '## 정해진 서식',
    formsBlock(brand),
    '',
    `오늘은 ${todayYmd}(${DOW_KO[kstNow.getUTCDay()]})이다.`,
    bookingBlock(brand, todayYmd),
    '',
    brand.notes.length ? ['## 관리자가 가르친 것 (꼭 따른다)', ...brand.notes.map((n) => `- ${n.text}`)].join('\n') : '',
    '',
    examplesBlock(args.examples),
    '',
    `## 받는 지역: ${brand.regions.allow.join('·') || '(없음)'}${brand.regions.deny.length ? ` (받지 않는 곳: ${brand.regions.deny.join('·')})` : ''}`,
    '',
    '## 업체 자료 (여기 있는 내용만 사실로 쓴다)',
    parts.join('\n\n') || '(자료 없음)',
    ...(args.knowledge.some((d) => d.kind === 'CARD' || d.kind === 'MANUAL')
      ? ['', `대응 카드·교본(${args.knowledge.filter((d) => d.kind === 'CARD' || d.kind === 'MANUAL').map((d) => d.title).join(', ')})은 지금 고객 말에 맞는 부분만 아래 「지금 대화에 맞는 자료」로 따로 준다. 그 내용도 업체 자료로 믿고 쓴다.`]
      : []),
    '',
    '답장 본문만 쓴다. 설명이나 따옴표를 붙이지 않는다.',
    '메시지를 둘 이상으로 나눠 보내야 하면(규칙에서 「따로」「두 번째 메시지로」 보내라고 한 것 등) 메시지 사이에 `---` 한 줄만 쓴다. 그 줄을 기준으로 따로따로 보내진다.',
  ].join('\n');
}

/** 대화를 모델에게 넘길 모양으로 (고객=user, 우리=assistant, 같은 쪽이 이어지면 합친다) */
export function toChatMessages(context: BotTurn[], customerMessage: string): { role: 'user' | 'assistant'; content: string }[] {
  const out: { role: 'user' | 'assistant'; content: string }[] = [];
  const push = (role: 'user' | 'assistant', text: string) => {
    const t = clip(text.trim(), 1200);
    if (!t) return;
    const last = out[out.length - 1];
    if (last && last.role === role) last.content += `\n${t}`;
    else out.push({ role, content: t });
  };
  for (const t of context) if (t.from !== 's') push(t.from === 'c' ? 'user' : 'assistant', t.text);
  push('user', customerMessage);
  // 첫 말은 고객(user)이어야 한다
  if (out[0]?.role === 'assistant') out.unshift({ role: 'user', content: '(고객이 견적을 요청했습니다)' });
  return out;
}

const TIMEOUT_MS = 60_000;
async function postJson(url: string, headers: Record<string, string>, body: unknown, timeoutMs = TIMEOUT_MS): Promise<{ ok: boolean; status: number; json: Record<string, unknown> }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), signal: ctrl.signal });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    return { ok: res.ok, status: res.status, json };
  } finally {
    clearTimeout(timer);
  }
}
function errText(status: number, json: Record<string, unknown>): string {
  const e = json.error as { message?: string; type?: string } | undefined;
  return `오류 ${status}${e?.type ? ` (${e.type})` : ''}${e?.message ? `: ${String(e.message).slice(0, 160)}` : ''}`;
}

export function anthropicKey(): string {
  return (process.env.AI_CHATBOT_ANTHROPIC_API_KEY || process.env.ANTHROPIC_API_KEY || '').trim();
}
export function openAiKey(): string {
  return (process.env.AI_CHATBOT_OPENAI_API_KEY || process.env.OPENAI_API_KEY || process.env.TELECRM_AI_OPENAI_API_KEY || '').trim();
}
export function providerOf(model: string): 'anthropic' | 'openai' {
  return /^claude/i.test(model) ? 'anthropic' : 'openai';
}

/** 모델을 부른다. 답이 비어 오면(생각하는 데 몫을 다 쓴 경우) 몫을 늘려 한 번 더 부른다 */
export async function callBotModel(args: { model: string; system: string; /** 방마다·고객 말마다 달라지는 지침 — 기억(캐시)하는 큰 지침 뒤에 따로 붙인다 */ systemExtra?: string; messages: { role: 'user' | 'assistant'; content: string }[]; maxTokens?: number; /** 오래 걸리는 분석(규칙 후보 찾기 등)만 늘린다 */ timeoutMs?: number; /** 쓴 양을 남길 때 — 어느 업체의 어떤 일인지 */ tag?: { tenantId: string; kind: string } }): Promise<BotAnswer> {
  const budget = args.maxTokens ?? 2500;
  const first = await callBotModelOnce({ ...args, maxTokens: budget });
  // 답이 비었거나 중간에 끊겼으면(생각하는 데 몫을 많이 쓴 경우) 몫을 늘려 한 번 더 쓴다
  if (first.error || (first.text && !first.cut)) return first;
  const second = await callBotModelOnce({ ...args, maxTokens: budget * 3 });
  const merged = { ...second, ms: first.ms + second.ms, inTok: first.inTok + second.inTok, outTok: first.outTok + second.outTok };
  // 다시 써도 안 되면, 끊긴 답이라도 처음 것을 쓴다(사람이 보고 고칠 수 있게)
  if (!merged.text && !merged.error && first.text) return { ...first, ms: merged.ms };
  return merged.text || merged.error ? merged : { ...merged, error: '모델이 빈 답을 돌려줬어요.' };
}

async function callBotModelOnce(args: { model: string; system: string; systemExtra?: string; messages: { role: 'user' | 'assistant'; content: string }[]; maxTokens?: number; timeoutMs?: number; tag?: { tenantId: string; kind: string } }): Promise<BotAnswer> {
  const out = await callBotModelRaw(args);
  if (out.use && args.tag && usageSink) {
    try {
      usageSink({ ...out.use, model: args.model, tag: args.tag });
    } catch {
      /* 쓴 양 기록은 답에 영향 주지 않는다 */
    }
  }
  return out;
}

async function callBotModelRaw(args: { model: string; system: string; systemExtra?: string; messages: { role: 'user' | 'assistant'; content: string }[]; maxTokens?: number; timeoutMs?: number }): Promise<BotAnswer> {
  const started = Date.now();
  const maxTokens = args.maxTokens ?? 1500;
  try {
    if (providerOf(args.model) === 'anthropic') {
      const key = anthropicKey();
      if (!key) return { text: '', ms: 0, inTok: 0, outTok: 0, error: 'Claude 키가 없어요.' };
      const r = await postJson(
        'https://api.anthropic.com/v1/messages',
        { 'x-api-key': key, 'anthropic-version': '2023-06-01' },
        // 큰 지침·자료는 매번 같으니 1시간 기억해 두게 한다(다시 읽는 값이 1/20). 방마다 다른 내용은 그 뒤에 따로 붙인다
        {
          model: args.model,
          max_tokens: maxTokens,
          system: [
            { type: 'text', text: args.system, cache_control: { type: 'ephemeral', ttl: '1h' } },
            ...(args.systemExtra?.trim() ? [{ type: 'text', text: args.systemExtra.trim() }] : []),
          ],
          messages: args.messages,
        },
        args.timeoutMs,
      );
      const ms = Date.now() - started;
      if (!r.ok) return { text: '', ms, inTok: 0, outTok: 0, error: errText(r.status, r.json) };
      const content = Array.isArray(r.json.content) ? (r.json.content as { type?: string; text?: string }[]) : [];
      const usage = (r.json.usage ?? {}) as { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number };
      const use: BotUse = { input: usage.input_tokens ?? 0, cacheWrite: usage.cache_creation_input_tokens ?? 0, cacheRead: usage.cache_read_input_tokens ?? 0, output: usage.output_tokens ?? 0 };
      return { text: content.filter((c) => c.type === 'text').map((c) => c.text ?? '').join('').trim(), ms, inTok: use.input + use.cacheRead + use.cacheWrite, outTok: use.output, cut: r.json.stop_reason === 'max_tokens', use };
    }
    const key = openAiKey();
    if (!key) return { text: '', ms: 0, inTok: 0, outTok: 0, error: 'GPT 키가 없어요.' };
    const base = { model: args.model, messages: [{ role: 'system', content: args.systemExtra?.trim() ? `${args.system}\n\n${args.systemExtra.trim()}` : args.system }, ...args.messages] };
    // 새 모델은 max_completion_tokens 만 받고(생각에 쓰는 몫 포함), 옛 모델은 max_tokens 만 받는다
    let r = await postJson('https://api.openai.com/v1/chat/completions', { authorization: `Bearer ${key}` }, { ...base, max_completion_tokens: maxTokens }, args.timeoutMs);
    if (!r.ok && r.status === 400 && /max_completion_tokens/.test(JSON.stringify(r.json))) {
      r = await postJson('https://api.openai.com/v1/chat/completions', { authorization: `Bearer ${key}` }, { ...base, max_tokens: Math.min(maxTokens, 1000) });
    }
    const ms = Date.now() - started;
    if (!r.ok) return { text: '', ms, inTok: 0, outTok: 0, error: errText(r.status, r.json) };
    const choice = (Array.isArray(r.json.choices) ? r.json.choices[0] : null) as { message?: { content?: string }; finish_reason?: string } | null;
    const usage = (r.json.usage ?? {}) as { prompt_tokens?: number; completion_tokens?: number };
    return { text: (choice?.message?.content ?? '').trim(), ms, inTok: usage.prompt_tokens ?? 0, outTok: usage.completion_tokens ?? 0, cut: choice?.finish_reason === 'length', use: { input: usage.prompt_tokens ?? 0, cacheWrite: 0, cacheRead: 0, output: usage.completion_tokens ?? 0 } };
  } catch (e) {
    const aborted = e instanceof Error && e.name === 'AbortError';
    return { text: '', ms: Date.now() - started, inTok: 0, outTok: 0, error: aborted ? '시간이 너무 오래 걸려 멈췄어요.' : '모델에 연결하지 못했어요.' };
  }
}

/** 쓸 수 있는 모델 이름 목록 (키가 있는 회사만). 대화용이 아닌 모델은 뺀다 */
export async function listBotModels(): Promise<{ anthropic: string[]; openai: string[]; hasAnthropicKey: boolean; hasOpenAiKey: boolean }> {
  const out = { anthropic: [] as string[], openai: [] as string[], hasAnthropicKey: Boolean(anthropicKey()), hasOpenAiKey: Boolean(openAiKey()) };
  const get = async (url: string, headers: Record<string, string>): Promise<string[]> => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15_000);
    try {
      const res = await fetch(url, { headers, signal: ctrl.signal });
      if (!res.ok) return [];
      const j = (await res.json()) as { data?: { id?: string; created?: number; created_at?: string }[] };
      return (j.data ?? []).map((m) => String(m.id ?? '')).filter(Boolean);
    } catch {
      return [];
    } finally {
      clearTimeout(timer);
    }
  };
  if (out.hasAnthropicKey) out.anthropic = await get('https://api.anthropic.com/v1/models?limit=100', { 'x-api-key': anthropicKey(), 'anthropic-version': '2023-06-01' });
  if (out.hasOpenAiKey) {
    const all = await get('https://api.openai.com/v1/models', { authorization: `Bearer ${openAiKey()}` });
    out.openai = all
      .filter((id) => /^(gpt-|o\d|chatgpt-)/.test(id) && !/(audio|realtime|transcribe|tts|image|embedding|search|instruct|moderation|codex)/.test(id))
      .sort()
      .reverse();
  }
  return out;
}

/** 답에서 「[넘김: 이유]」 첫 줄을 떼어 낸다 */
export function splitHandoff(text: string): { text: string; handoffReason: string | null } {
  const m = text.match(/^\s*\[넘김\s*[:：]\s*([^\]\n]{1,200})\]\s*\n?/);
  if (!m) return { text: text.trim(), handoffReason: null };
  return { text: text.slice(m[0].length).trim(), handoffReason: m[1].trim() };
}

/**
 * 방의 대화에서 「지금 답해야 할 고객 말」을 꺼낸다.
 * 마지막 말이 고객이 아니면(우리가 이미 답했으면) null.
 */
export function sceneFromLiveChat(turns: BotTurn[]): { context: BotTurn[]; customerMessage: string } | null {
  const talk = turns.filter((t) => t.from !== 's' && t.text.trim());
  if (!talk.length || talk[talk.length - 1].from !== 'c') return null;
  let start = talk.length - 1;
  while (start > 0 && talk[start - 1].from === 'c') start--;
  const customerMessage = talk
    .slice(start)
    .map((t) => t.text.trim())
    .join('\n');
  if (!customerMessage.replace(/\[사진[^\]]*\]/g, '').trim()) return null; // 사진만 보낸 경우는 사람이 본다
  return { context: talk.slice(Math.max(0, start - 16), start), customerMessage };
}

/** 한 줄로 이어 쓴 답을 문장마다 줄바꿈한다 (모델이 줄을 안 바꿨을 때만) */
export function formatForChat(text: string): string {
  const t = text.trim();
  if (t.includes('\n') || t.length < 45) return t;
  return t.replace(/([.!?~]|[요다죠]\s?[😊🙏😀🙂]+)\s+(?=\S)/g, '$1\n').trim();
}

/**
 * 봇의 답을 풀어낸다 — 「[넘김: 이유]」 첫 줄, 「[서식: 이름]」 줄.
 * 서식 이름이 설정에 없으면 그 줄은 버린다(지어낸 서식은 보내지 않는다).
 */
export type BotOrderFields = { name: string; pyeong: number | null; date: string; time: string; total: number | null; deposit: number | null; /** 총액에 들어 있는 추가 요금(정해진 금액·수량마다) — 발주서 「추가 시공」 칸으로 간다 */ extras?: { name: string; amount: number }[] };
/** `추가=베란다 곰팡이:100000|에어컨 2대:40000` → 줄 목록(5줄까지, 이름 30자까지) */
function orderExtras(raw: string | undefined): { name: string; amount: number }[] {
  const out: { name: string; amount: number }[] = [];
  for (const part of String(raw ?? '').split('|')) {
    const i = part.lastIndexOf(':');
    if (i <= 0) continue;
    const name = part.slice(0, i).trim().slice(0, 30);
    const amount = Number(part.slice(i + 1).replace(/[^0-9]/g, ''));
    if (name && Number.isInteger(amount) && amount > 0 && out.length < 5) out.push({ name, amount });
  }
  return out;
}

/**
 * 「추가 요금 사전 확인」은 견적과 따로 두 번째 메시지로 보낸다(응대 규칙) — 모델이 한 메시지로 붙여 쓰면 그 앞에서 나눈다.
 * 이미 `---` 로 나눴으면 그대로 둔다.
 */
export function splitExtrasCheck(text: string): string {
  if (/\n\s*---+\s*\n/.test(text)) return text;
  const i = text.search(/\n[^\n]*당일에\s*별도\s*추가\s*요금이\s*생기지\s*않도록/);
  if (i <= 0) return text;
  return `${text.slice(0, i).trimEnd()}\n---\n${text.slice(i + 1).trimStart()}`;
}

export function parseBotReply(
  raw: string,
  brand: AiChatbotBrandSettings,
): { text: string; handoffReason: string | null; forms: { name: string; messages: string[] }[]; depositQuery: string | null; order: BotOrderFields | null; end: boolean } {
  const h = splitHandoff(raw);
  const forms: { name: string; messages: string[] }[] = [];
  const kept: string[] = [];
  let depositQuery: string | null = null;
  let order: BotOrderFields | null = null;
  let end = false;
  for (const line of h.text.split('\n')) {
    if (/^\s*\[상담종료\]\s*$/.test(line)) {
      end = true;
      continue;
    }
    const dq = line.match(/^\s*\[입금확인\s*[:：]\s*([^\]]{1,40})\]\s*$/);
    if (dq) {
      depositQuery = dq[1].trim();
      continue;
    }
    const od = line.match(/^\s*\[발주서\s*[:：]\s*([^\]]{0,700})\]\s*$/);
    if (od) {
      const kv: Record<string, string> = {};
      for (const part of od[1].split(/[;；]/)) {
        const i = part.indexOf('=');
        if (i > 0) kv[part.slice(0, i).trim()] = part.slice(i + 1).trim().replace(/^…$/, '');
      }
      const num = (v: string | undefined) => {
        const n = Number(String(v ?? '').replace(/[^0-9.]/g, ''));
        return v && Number.isFinite(n) && n > 0 ? n : null;
      };
      order = { name: (kv['이름'] ?? '').slice(0, 40), pyeong: num(kv['평수']), date: /^\d{4}-\d{2}-\d{2}$/.test(kv['날짜'] ?? '') ? kv['날짜'] : '', time: (kv['시간'] ?? '').slice(0, 20), total: num(kv['총액']), deposit: num(kv['예약금']), ...(orderExtras(kv['추가']).length ? { extras: orderExtras(kv['추가']) } : {}) };
      continue;
    }
    const m = line.match(/^\s*\[서식\s*[:：]\s*([^\]]{1,60})\]\s*$/);
    if (!m) {
      kept.push(line);
      continue;
    }
    const name = m[1].replace(/[「」]/g, '').trim();
    const f = brand.forms.find((x) => x.on && x.name === name);
    if (f && !forms.some((x) => x.name === f.name)) forms.push({ name: f.name, messages: splitAiChatbotFormBody(f.body) });
  }
  const text = splitExtrasCheck(formatForChat(kept.join('\n').replace(/\n{3,}/g, '\n\n')));
  return { text, handoffReason: h.handoffReason, forms, depositQuery, order, end };
}

/** 고객 말에서 추가 요금 줄을 찾을 때 같은 뜻으로 보는 말 */
const EXTRA_SYNONYMS: Record<string, string[]> = {
  대기: ['대기료', '기다리', '늦어지', '늦게', '입실'],
  곰팡이: ['곰팡', '곰팽이'],
  니코틴: ['담배', '흡연'],
  가전: ['에어컨', '냉장고', '세탁기', '오븐', '전자레인지', '식기세척기', '공기청정기', '후드', '가전'],
  분진: ['먼지', '인테리어', '리모델링', '공사', '보양'],
  스티커: ['스티커', '테이프', '시트지', '뽁뽁이', '문풍지'],
  탈취: ['냄새', '탈취', '악취'],
  해충방역: ['벌레', '바퀴', '해충', '방역', '소독'],
  반려동물: ['고양이', '강아지', '개털', '털', '반려'],
  폐기물: ['짐', '쓰레기', '폐기', '버려'],
  사이청소: ['사이', '오전오후', '12시', '점심'],
  외창: ['외창', '바깥창', '창문밖'],
  복층: ['복층', '다락'],
  테라스: ['테라스', '마당'],
  붙박이장: ['붙박이', '시스템장', '옷장'],
  소파: ['소파', '쇼파'],
  매트리스: ['매트리스', '침대'],
  블라인드: ['블라인드', '커튼'],
  산성작업: ['물때', '기름때', '찌든'],
  새집증후군: ['새집', '피톤치드', '베이크아웃'],
  컬비: ['컬비', '살균'],
  발수코팅: ['발수', '코팅'],
  바닥: ['바닥', '폴리싱', '돌돌이'],
};

function extraWords(x: AiChatbotExtra): string[] {
  const src = `${x.when} ${x.group ?? ''}`;
  const words = new Set<string>();
  for (const w of src.split(/[^가-힣A-Za-z0-9]+/)) {
    const t = w.trim();
    if (t.length >= 2 && !/^(기준|이상|이하|전체|부분|한곳|곳|개|대|장|평|구역|추가|작업|기타|제거|세척|청소|집|방|세트|때)$/.test(t)) words.add(t);
  }
  for (const [key, syns] of Object.entries(EXTRA_SYNONYMS)) if (src.includes(key)) for (const s of syns) words.add(s);
  return [...words];
}

/**
 * 고객이 지금 한 말과 맞는 추가 요금 줄 — 표에 있는 항목을 물었는데 「기준이 없다」고 답하지 않게,
 * 그 줄만 따로 뽑아 지침 바로 앞에 보여 준다. 금액·비용을 묻는 말이 아니어도 항목 이름이 나오면 뽑는다.
 */
export function pickExtrasForMessage(brand: AiChatbotBrandSettings, customerText: string, max = 6): AiChatbotExtra[] {
  const text = String(customerText ?? '').replace(/\s+/g, '');
  if (text.length < 2) return [];
  const scored: { x: AiChatbotExtra; score: number }[] = [];
  for (const x of brand.pricing.extras) {
    if (!x.on) continue;
    let score = 0;
    for (const w of extraWords(x)) if (text.includes(w.replace(/\s+/g, ''))) score += w.length >= 3 ? 2 : 1;
    if (score > 0) scored.push({ x, score });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, max).map((s) => s.x);
}

/** 고객 말과 맞는 추가 요금 줄을 지침 글로 — 없으면 빈 글 */
export function extrasBlockForMessage(brand: AiChatbotBrandSettings, customerText: string): string {
  if (!brand.quoteAllowed) return '';
  const hits = pickExtrasForMessage(brand, customerText);
  if (!hits.length) return '';
  const tag: Record<string, string> = { fixed: '정해진 금액', unit: '수량마다', range: '범위', site: '현장 확인' };
  return [
    '## 고객이 지금 물은 것과 맞는 추가 요금 줄 (관리자가 정한 표에서 뽑음)',
    ...hits.map((x) => `- [${tag[x.mode ?? 'fixed']}] ${x.when}: ${aiChatbotExtraAmountText(x)}${x.note ? ` — ${x.note}` : ''}`),
    '- 고객이 이 항목의 금액이나 조건을 물으면 위 줄 그대로 답한다. 표에 있는 항목을 「정해진 기준이 없다」「확인 후 안내」라고 하지 않는다. 고객 질문의 단위(시간당·장당 등)와 표의 단위가 다르면 표의 단위로 바꿔 말해 준다(예: 「1시간 이상 대기 시 ○○원」).',
    '- 위 줄이 고객 질문과 딱 맞지 않으면(다른 항목을 물은 것이면) 무시하고 전체 표를 본다.',
  ].join('\n');
}

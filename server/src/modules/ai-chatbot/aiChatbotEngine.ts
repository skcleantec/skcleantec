import { AI_CHATBOT_TONE_LABEL, splitAiChatbotFormBody, type AiChatbotBrandSettings } from '../../lib/aiChatbot.js';

/**
 * AI 상담봇 엔진 — 대화와 학습 자료로 「다음에 할 말」을 쓴다.
 * 모델 비교 시험과 실제 초안 쓰기가 같은 지침·같은 자료를 쓴다(시험 결과가 실제와 같도록).
 * 키 값은 어디에도 찍지 않는다.
 */

export type BotTurn = { from: 'c' | 'p' | 's'; text: string };
export type BotKnowledge = { kind: string; title: string; body: string };
export type BotAnswer = { text: string; ms: number; inTok: number; outTok: number; error?: string };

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
export function buildSystemPrompt(args: { brandName: string; brand: AiChatbotBrandSettings; knowledge: BotKnowledge[]; budgetChars?: number }): string {
  const { brandName, brand } = args;
  const budget = args.budgetChars ?? 28_000;
  const rules = brand.rules.filter((r) => r.on);
  const rule = (kind: string) =>
    rules
      .filter((r) => r.kind === kind)
      .map((r) => `- ${r.title}: ${r.body}`)
      .join('\n') || '- (없음)';
  // 자료는 견적 기준 → 상담 원칙 → 대응 카드 → 교본 순으로, 정해진 분량까지만
  const order = ['PRICE', 'PRINCIPLE', 'CARD', 'MANUAL'];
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
    '- 한 번에 한 가지만 묻는다. 고객이 이미 말한 것은 다시 묻지 않는다.',
    '- 제목·목록·굵은 글씨 같은 꾸밈은 쓰지 않는다. 채팅 한 통처럼 쓴다. 이모지는 많아야 하나.',
    '- 휴대폰에서 읽기 쉽게, 문장이 끝날 때마다 줄을 바꾼다. 내용이 바뀌는 곳에는 빈 줄을 하나 넣는다. 한 줄에 문장을 여러 개 이어 쓰지 않는다.',
    '',
    '## 견적',
    brand.quoteAllowed ? rule('quote') : '- 금액은 말하지 않는다. 금액을 물으면 담당자가 안내한다고 답한다.',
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
    '## 정해진 서식',
    formsBlock(brand),
    '',
    `## 받는 지역: ${brand.regions.allow.join('·') || '(없음)'}${brand.regions.deny.length ? ` (받지 않는 곳: ${brand.regions.deny.join('·')})` : ''}`,
    '',
    '## 업체 자료 (여기 있는 내용만 사실로 쓴다)',
    parts.join('\n\n') || '(자료 없음)',
    '',
    '답장 본문만 쓴다. 설명이나 따옴표를 붙이지 않는다.',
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
async function postJson(url: string, headers: Record<string, string>, body: unknown): Promise<{ ok: boolean; status: number; json: Record<string, unknown> }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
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
export async function callBotModel(args: { model: string; system: string; messages: { role: 'user' | 'assistant'; content: string }[]; maxTokens?: number }): Promise<BotAnswer> {
  const first = await callBotModelOnce({ ...args, maxTokens: args.maxTokens ?? 1500 });
  if (first.error || first.text) return first;
  const second = await callBotModelOnce({ ...args, maxTokens: (args.maxTokens ?? 1500) * 3 });
  const merged = { ...second, ms: first.ms + second.ms, inTok: first.inTok + second.inTok, outTok: first.outTok + second.outTok };
  return merged.text || merged.error ? merged : { ...merged, error: '모델이 빈 답을 돌려줬어요.' };
}

async function callBotModelOnce(args: { model: string; system: string; messages: { role: 'user' | 'assistant'; content: string }[]; maxTokens?: number }): Promise<BotAnswer> {
  const started = Date.now();
  const maxTokens = args.maxTokens ?? 1500;
  try {
    if (providerOf(args.model) === 'anthropic') {
      const key = anthropicKey();
      if (!key) return { text: '', ms: 0, inTok: 0, outTok: 0, error: 'Claude 키가 없어요.' };
      const r = await postJson(
        'https://api.anthropic.com/v1/messages',
        { 'x-api-key': key, 'anthropic-version': '2023-06-01' },
        // 지침·자료는 매번 같으니 잠깐 기억해 두게 한다(같은 내용을 다시 읽는 값이 싸진다)
        { model: args.model, max_tokens: maxTokens, system: [{ type: 'text', text: args.system, cache_control: { type: 'ephemeral' } }], messages: args.messages },
      );
      const ms = Date.now() - started;
      if (!r.ok) return { text: '', ms, inTok: 0, outTok: 0, error: errText(r.status, r.json) };
      const content = Array.isArray(r.json.content) ? (r.json.content as { type?: string; text?: string }[]) : [];
      const usage = (r.json.usage ?? {}) as { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number };
      return { text: content.filter((c) => c.type === 'text').map((c) => c.text ?? '').join('').trim(), ms, inTok: (usage.input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0), outTok: usage.output_tokens ?? 0 };
    }
    const key = openAiKey();
    if (!key) return { text: '', ms: 0, inTok: 0, outTok: 0, error: 'GPT 키가 없어요.' };
    const base = { model: args.model, messages: [{ role: 'system', content: args.system }, ...args.messages] };
    // 새 모델은 max_completion_tokens 만 받고(생각에 쓰는 몫 포함), 옛 모델은 max_tokens 만 받는다
    let r = await postJson('https://api.openai.com/v1/chat/completions', { authorization: `Bearer ${key}` }, { ...base, max_completion_tokens: maxTokens });
    if (!r.ok && r.status === 400 && /max_completion_tokens/.test(JSON.stringify(r.json))) {
      r = await postJson('https://api.openai.com/v1/chat/completions', { authorization: `Bearer ${key}` }, { ...base, max_tokens: Math.min(maxTokens, 1000) });
    }
    const ms = Date.now() - started;
    if (!r.ok) return { text: '', ms, inTok: 0, outTok: 0, error: errText(r.status, r.json) };
    const choice = (Array.isArray(r.json.choices) ? r.json.choices[0] : null) as { message?: { content?: string } } | null;
    const usage = (r.json.usage ?? {}) as { prompt_tokens?: number; completion_tokens?: number };
    return { text: (choice?.message?.content ?? '').trim(), ms, inTok: usage.prompt_tokens ?? 0, outTok: usage.completion_tokens ?? 0 };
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
export function parseBotReply(raw: string, brand: AiChatbotBrandSettings): { text: string; handoffReason: string | null; forms: { name: string; messages: string[] }[] } {
  const h = splitHandoff(raw);
  const forms: { name: string; messages: string[] }[] = [];
  const kept: string[] = [];
  for (const line of h.text.split('\n')) {
    const m = line.match(/^\s*\[서식\s*[:：]\s*([^\]]{1,60})\]\s*$/);
    if (!m) {
      kept.push(line);
      continue;
    }
    const name = m[1].replace(/[「」]/g, '').trim();
    const f = brand.forms.find((x) => x.on && x.name === name);
    if (f && !forms.some((x) => x.name === f.name)) forms.push({ name: f.name, messages: splitAiChatbotFormBody(f.body) });
  }
  const text = formatForChat(kept.join('\n').replace(/\n{3,}/g, '\n\n'));
  return { text, handoffReason: h.handoffReason, forms };
}

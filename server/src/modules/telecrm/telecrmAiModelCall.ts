/**
 * 텔레CRM AI 견적(가르치기·2층 판단)이 Claude·GPT 모델을 부를 때 쓰는 공통 호출.
 * 상담봇(ai-chatbot) 엔진과 같은 규칙이지만, 그 모듈 없이도 견적 기능이 홀로 돌 수 있게 따로 둔다.
 */
export type TelecrmModelAnswer = { text: string; ms: number; inTok: number; outTok: number; error?: string; /** 몫이 모자라 답이 중간에 끊겼다 */ cut?: boolean };

import { prisma } from '../../lib/prisma.js';

const TIMEOUT_MS = 60_000;

/** AI 견적이 쓴 양을 AI 상담봇 사용량 표에 함께 더해 둔다(대시보드 「오늘 AI 사용량」에서 「AI 견적」으로 보임) */
function recordUsage(tag: { tenantId: string; kind: string } | undefined, model: string, u: { input: number; cacheWrite: number; cacheRead: number; output: number }): void {
  if (!tag?.tenantId) return;
  const day = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
  const key = { tenantId: tag.tenantId, day, kind: tag.kind.slice(0, 20), model: model.slice(0, 60) };
  void prisma.aiChatbotUsageDay
    .upsert({
      where: { tenantId_day_kind_model: key },
      create: { ...key, calls: 1, inputTokens: u.input, cacheWrite: u.cacheWrite, cacheRead: u.cacheRead, outputTokens: u.output },
      update: { calls: { increment: 1 }, inputTokens: { increment: u.input }, cacheWrite: { increment: u.cacheWrite }, cacheRead: { increment: u.cacheRead }, outputTokens: { increment: u.output } },
    })
    .catch(() => null);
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

type CallArgs = { model: string; system: string; messages: { role: 'user' | 'assistant'; content: string }[]; maxTokens?: number; /** 쓴 양을 남길 때 — 어느 업체의 어떤 일인지 */ tag?: { tenantId: string; kind: string } };

/** 모델을 부른다. 답이 비어 오면(생각하는 데 몫을 다 쓴 경우) 몫을 늘려 한 번 더 부른다 */
export async function callBotModel(args: CallArgs): Promise<TelecrmModelAnswer> {
  const budget = args.maxTokens ?? 2500;
  const first = await callOnce({ ...args, maxTokens: budget });
  if (first.error || (first.text && !first.cut)) return first;
  const second = await callOnce({ ...args, maxTokens: budget * 3 });
  const merged = { ...second, ms: first.ms + second.ms, inTok: first.inTok + second.inTok, outTok: first.outTok + second.outTok };
  if (!merged.text && !merged.error && first.text) return { ...first, ms: merged.ms };
  return merged.text || merged.error ? merged : { ...merged, error: '모델이 빈 답을 돌려줬어요.' };
}

async function callOnce(args: CallArgs): Promise<TelecrmModelAnswer> {
  const started = Date.now();
  const maxTokens = args.maxTokens ?? 1500;
  try {
    if (providerOf(args.model) === 'anthropic') {
      const key = anthropicKey();
      if (!key) return { text: '', ms: 0, inTok: 0, outTok: 0, error: 'Claude 키가 없어요.' };
      const r = await postJson(
        'https://api.anthropic.com/v1/messages',
        { 'x-api-key': key, 'anthropic-version': '2023-06-01' },
        { model: args.model, max_tokens: maxTokens, system: [{ type: 'text', text: args.system, cache_control: { type: 'ephemeral' } }], messages: args.messages },
      );
      const ms = Date.now() - started;
      if (!r.ok) return { text: '', ms, inTok: 0, outTok: 0, error: errText(r.status, r.json) };
      const content = Array.isArray(r.json.content) ? (r.json.content as { type?: string; text?: string }[]) : [];
      const usage = (r.json.usage ?? {}) as { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number };
      recordUsage(args.tag, args.model, { input: usage.input_tokens ?? 0, cacheWrite: usage.cache_creation_input_tokens ?? 0, cacheRead: usage.cache_read_input_tokens ?? 0, output: usage.output_tokens ?? 0 });
      return {
        text: content.filter((c) => c.type === 'text').map((c) => c.text ?? '').join('').trim(),
        ms,
        inTok: (usage.input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0),
        outTok: usage.output_tokens ?? 0,
        cut: r.json.stop_reason === 'max_tokens',
      };
    }
    const key = openAiKey();
    if (!key) return { text: '', ms: 0, inTok: 0, outTok: 0, error: 'GPT 키가 없어요.' };
    const base = { model: args.model, messages: [{ role: 'system', content: args.system }, ...args.messages] };
    let r = await postJson('https://api.openai.com/v1/chat/completions', { authorization: `Bearer ${key}` }, { ...base, max_completion_tokens: maxTokens });
    if (!r.ok && r.status === 400 && /max_completion_tokens/.test(JSON.stringify(r.json))) {
      r = await postJson('https://api.openai.com/v1/chat/completions', { authorization: `Bearer ${key}` }, { ...base, max_tokens: Math.min(maxTokens, 1000) });
    }
    const ms = Date.now() - started;
    if (!r.ok) return { text: '', ms, inTok: 0, outTok: 0, error: errText(r.status, r.json) };
    const choice = (Array.isArray(r.json.choices) ? r.json.choices[0] : null) as { message?: { content?: string }; finish_reason?: string } | null;
    const usage = (r.json.usage ?? {}) as { prompt_tokens?: number; completion_tokens?: number };
    recordUsage(args.tag, args.model, { input: usage.prompt_tokens ?? 0, cacheWrite: 0, cacheRead: 0, output: usage.completion_tokens ?? 0 });
    return { text: (choice?.message?.content ?? '').trim(), ms, inTok: usage.prompt_tokens ?? 0, outTok: usage.completion_tokens ?? 0, cut: choice?.finish_reason === 'length' };
  } catch (e) {
    const aborted = e instanceof Error && e.name === 'AbortError';
    return { text: '', ms: Date.now() - started, inTok: 0, outTok: 0, error: aborted ? '시간이 너무 오래 걸려 멈췄어요.' : '모델에 연결하지 못했어요.' };
  }
}

/**
 * 텔레CRM AI 견적 2층 — 저장된 지침이 있을 때만 Claude가 1층 금액을 읽고 금액 하나와 근거 한 줄을 낸다.
 * 키 없음·오류·8초 초과·범위 밖·지침이 이 건과 무관하면 1층 금액을 그대로 둔다.
 */
import type { TelecrmAiQuote, TelecrmAiQuoteJudge } from '../../lib/telecrmQuoteCrewLearning.js';
import { anthropicKey } from '../ai-chatbot/aiChatbotEngine.js';

const JUDGE_TIMEOUT_MS = 8_000;
const DEFAULT_MAX_RATIO = 0.4;

export type TelecrmAiQuoteJudgeGuideline = { id: string; summary: string; text: string };
export type TelecrmAiQuoteJudgeSimilar = { label: string; amountWon: number };

export type TelecrmAiQuoteJudgeInput = {
  tenantId: string;
  brand: string | null;
  propertyLabel: string | null;
  isOneRoom: boolean;
  roomCount: number | null;
  bathroomCount: number | null;
  balconyCount: number | null;
  pyeong: number;
  memoText: string | null;
  base: TelecrmAiQuote;
  guidelines: TelecrmAiQuoteJudgeGuideline[];
  similar: TelecrmAiQuoteJudgeSimilar[];
};

type JudgeCaller = (input: { model: string; system: string; user: string }) => Promise<{ text: string; error?: string }>;

function maxRatio(): number {
  const n = Number(process.env.TELECRM_AI_JUDGE_MAX_RATIO);
  return Number.isFinite(n) && n > 0 && n < 5 ? n : DEFAULT_MAX_RATIO;
}

/** 1만원 단위. 0 이하는 0 */
export function roundTelecrmAiQuoteJudgeWon(amount: number): number {
  if (!Number.isFinite(amount)) return 0;
  return Math.max(0, Math.round(amount / 10000) * 10000);
}

function firstJsonObject(text: string): Record<string, unknown> | null {
  const start = text.indexOf('{');
  if (start < 0) return null;
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') inStr = true;
    else if (c === '{') depth += 1;
    else if (c === '}') {
      depth -= 1;
      if (depth === 0) {
        try {
          const parsed = JSON.parse(text.slice(start, i + 1)) as unknown;
          return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

/** 모델 JSON을 1층 금액 규칙에 맞춘다. failed 면 1층 유지 + error */
export function settleTelecrmAiQuoteJudge(input: {
  baseAmountWon: number;
  guidelines: { id: string }[];
  raw: { amountWon: number; reason: string; applied: number[] } | null;
  maxRatio: number;
  failed: boolean;
}): TelecrmAiQuoteJudge & { deltaWon: number } {
  const base = input.baseAmountWon;
  const keep = (status: TelecrmAiQuoteJudge['status'], reason: string | null, ids: string[]): TelecrmAiQuoteJudge & { deltaWon: number } => ({
    status,
    baseAmountWon: base,
    amountWon: base,
    reason,
    appliedGuidelineIds: ids,
    deltaWon: 0,
  });
  if (input.failed || !input.raw || !Number.isFinite(input.raw.amountWon)) return keep('error', null, []);
  const ids = input.raw.applied
    .map((n) => input.guidelines[n - 1]?.id)
    .filter((id): id is string => Boolean(id));
  const reason = input.raw.reason.trim().slice(0, 200) || null;
  if (ids.length === 0) return keep('unchanged', reason, []);
  const rounded = roundTelecrmAiQuoteJudgeWon(input.raw.amountWon);
  const ratio = base > 0 ? Math.abs(rounded - base) / base : rounded === 0 ? 0 : Infinity;
  if (ratio > input.maxRatio) return keep('held', reason, ids);
  return {
    status: 'applied',
    baseAmountWon: base,
    amountWon: rounded,
    reason,
    appliedGuidelineIds: ids,
    deltaWon: rounded - base,
  };
}

function judgePrompt(input: TelecrmAiQuoteJudgeInput): { system: string; user: string } {
  const guidelines = input.guidelines
    .map((g, i) => `${i + 1}. ${g.summary} — ${g.text.slice(0, 400)}`)
    .join('\n');
  const parts = input.base.parts.map((p) => `${p.label} ${p.amountWon}원`).join(' | ') || '(없음)';
  const similar = input.similar.map((s) => `${s.label} ${s.amountWon}원`).join(' | ') || '(없음)';
  const system = [
    'You adjust one Korean cleaning quote using the owner\'s free-text guidelines. Reply with exactly one JSON object and nothing else.',
    '{"amountWon":<integer KRW>,"reason":"<one Korean line: which guideline number you applied and how>","applied":[<guideline numbers>],"confidence":"high"|"mid"|"low"}',
    'Use only the numbered guidelines. If none apply to this house, applied must be []. Do not invent a discount the guidelines do not allow.',
    'amountWon is the final price for this house, not a delta.',
  ].join(' ');
  const user = [
    `건물 유형: ${input.propertyLabel ?? '모름'}`,
    `원룸: ${input.isOneRoom ? '예' : '아니오'}`,
    `방/화장실/베란다: ${input.roomCount ?? '-'} / ${input.bathroomCount ?? '-'} / ${input.balconyCount ?? '-'}`,
    `평수: ${input.pyeong}평`,
    `메모·요청서: ${input.memoText?.trim().slice(0, 2000) || '(없음)'}`,
    `1층 금액: ${input.base.amountWon}원`,
    `1층 내역: ${parts}`,
    `지침:\n${guidelines}`,
    `비슷한 사례: ${similar}`,
  ].join('\n');
  return { system, user };
}

async function defaultJudgeCaller(input: { model: string; system: string; user: string }): Promise<{ text: string; error?: string }> {
  const key = anthropicKey();
  if (!key) return { text: '', error: 'Claude 키가 없어요.' };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), JUDGE_TIMEOUT_MS);
  try {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({
        model: input.model,
        max_tokens: 400,
        temperature: 0,
        system: input.system,
        messages: [{ role: 'user', content: input.user }],
      }),
      signal: ctrl.signal,
    });
    const json = (await res.json().catch(() => ({}))) as { content?: { type?: string; text?: string }[]; error?: { message?: string } };
    if (!res.ok) return { text: '', error: json.error?.message?.slice(0, 160) || `오류 ${res.status}` };
    const text = (json.content ?? []).filter((c) => c.type === 'text').map((c) => c.text ?? '').join('').trim();
    return { text };
  } catch (e) {
    const aborted = e instanceof Error && e.name === 'AbortError';
    return { text: '', error: aborted ? 'timeout' : 'error' };
  } finally {
    clearTimeout(timer);
  }
}

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

/**
 * 지침을 읽고 최종 금액을 정한다. 시험에서는 callModel·timeoutMs·maxRatio 를 넣는다.
 * 실패해도 throw 하지 않는다.
 */
export async function judgeTelecrmAiQuote(
  input: TelecrmAiQuoteJudgeInput,
  opts?: { callModel?: JudgeCaller; timeoutMs?: number; maxRatio?: number },
): Promise<TelecrmAiQuoteJudge & { deltaWon: number }> {
  const ratio = opts?.maxRatio ?? maxRatio();
  const model = process.env.TELECRM_AI_JUDGE_MODEL?.trim() || 'claude-sonnet-5-5';
  const prompt = judgePrompt(input);
  const call = opts?.callModel ?? defaultJudgeCaller;
  try {
    const answer = await withTimeout(call({ model, system: prompt.system, user: prompt.user }), opts?.timeoutMs ?? JUDGE_TIMEOUT_MS);
    if (answer.error || !answer.text) {
      console.warn('[telecrm-ai-quote] judge failed', answer.error || 'empty');
      return settleTelecrmAiQuoteJudge({ baseAmountWon: input.base.amountWon, guidelines: input.guidelines, raw: null, maxRatio: ratio, failed: true });
    }
    const json = firstJsonObject(answer.text);
    const amountWon = Number(json?.amountWon);
    const applied = Array.isArray(json?.applied) ? (json.applied as unknown[]).map((n) => Math.round(Number(n))).filter((n) => Number.isFinite(n)) : [];
    if (!json || !Number.isFinite(amountWon)) {
      console.warn('[telecrm-ai-quote] judge failed', 'json');
      return settleTelecrmAiQuoteJudge({ baseAmountWon: input.base.amountWon, guidelines: input.guidelines, raw: null, maxRatio: ratio, failed: true });
    }
    return settleTelecrmAiQuoteJudge({
      baseAmountWon: input.base.amountWon,
      guidelines: input.guidelines,
      raw: { amountWon, reason: String(json.reason ?? ''), applied },
      maxRatio: ratio,
      failed: false,
    });
  } catch (e) {
    const reason = e instanceof Error && e.message === 'timeout' ? 'timeout' : 'error';
    console.warn('[telecrm-ai-quote] judge failed', reason);
    return settleTelecrmAiQuoteJudge({ baseAmountWon: input.base.amountWon, guidelines: input.guidelines, raw: null, maxRatio: ratio, failed: true });
  }
}

/** 1층 견적에 2층 결과를 얹는다. applied 이고 차액이 있을 때만 내역 한 줄을 붙인다 */
export function applyTelecrmAiQuoteJudge(base: TelecrmAiQuote, judged: TelecrmAiQuoteJudge & { deltaWon: number }): TelecrmAiQuote {
  const { deltaWon, ...judge } = judged;
  const parts = [...base.parts];
  if (judge.status === 'applied' && deltaWon !== 0) {
    const summary = (judge.reason ?? '').replace(/\s+/g, ' ').trim().slice(0, 40) || '조정';
    parts.push({ label: `지침: ${summary}`, amountWon: deltaWon, guideline: true });
  }
  return { ...base, amountWon: judge.amountWon, parts, judge };
}

/**
 * AI 견적 규칙 — 사람이 말로 적은 가격 기준을 AI(GPT)가 조건·적용으로 바꾸고,
 * 넣기 전·후 금액을 계산해 「제대로 배웠는지」 보여 준다. (GPT는 바꿀 때 한 번만 — 견적 계산은 숫자 계산)
 */
import { prisma } from '../../lib/prisma.js';
import { cleanTelecrmAiQuoteCheckLabel, telecrmAiQuoteCheckTag } from '../../lib/telecrmQuoteCrewLearning.js';
import { telecrmAiQuoteRulePart } from '../../lib/telecrmQuoteCrewLearning.js';
import type { TelecrmAiQuoteEdit, TelecrmAiQuoteLearnLine } from '../../lib/telecrmQuoteCrewLearning.js';
import { listTelecrmAiQuoteBaseRowDtos, updateTelecrmAiQuoteBaseRow } from './telecrmAiQuoteBase.service.js';
import { addTelecrmAiQuoteCheckField, listTelecrmAiQuoteCheckFields, removeTelecrmAiQuoteCheckField } from './telecrmAiQuoteCheckFields.store.js';
import { DEFAULT_LOFT_SURCHARGE_WON } from './telecrmAiQuoteLoft.js';
import { getTelecrmAiQuoteLoftAmount, saveTelecrmAiQuoteLoftAmount } from './telecrmAiQuoteLoft.store.js';
import { deleteTelecrmAiQuoteRule, listTelecrmAiQuoteRules, updateTelecrmAiQuoteRule } from './telecrmAiQuoteRules.store.js';
import type {
  TelecrmAiQuoteChatMessage,
  TelecrmAiQuoteChatReply,
  TelecrmAiQuoteModelStatus,
  TelecrmAiQuoteRuleActionKind,
  TelecrmAiQuoteRuleCondition,
  TelecrmAiQuoteRuleExample,
  TelecrmAiQuoteRuleParseResult,
  TelecrmAiQuoteRuleSpec,
} from '../../lib/telecrmQuoteCrewLearning.js';
import { callOpenAiJson, type OpenAiJsonResult } from '../ai/aiProvider.service.js';
import { anthropicKey, callBotModel } from './telecrmAiModelCall.js';
import {
  createTelecrmAiQuoteGuideline,
  deleteTelecrmAiQuoteGuideline,
  listTelecrmAiQuoteGuidelines,
  updateTelecrmAiQuoteGuideline,
} from './telecrmAiQuoteGuidelines.store.js';
import { getTelecrmAiQuoteModelStatus, predictTelecrmAiQuote } from './telecrmAiQuoteModel.service.js';
import { loadActiveTelecrmAiQuoteRuleSpecs } from './telecrmAiQuoteRules.store.js';
import { loadTelecrmPropertyChoiceResolver } from './telecrmPropertyChoices.service.js';
import { decorateAreaDraft, draftAreaTeaching, normalizeAreaRuleSpec } from './telecrmAreaResolve.js';

const KINDS: TelecrmAiQuoteRuleActionKind[] = ['min', 'max', 'add', 'set', 'perPyeong', 'percent'];

/** Claude가 실패했을 때 쓰는 기존 GPT 모델 */
const GPT_RULE_FALLBACK_MODEL = 'gpt-6.1-terra';
const CLAUDE_RULE_TIMEOUT_MS = 20_000;

function man(won: number): string {
  const abs = Math.abs(won);
  const text = abs % 10000 === 0 ? `${(abs / 10000).toLocaleString('ko-KR')}만원` : `${abs.toLocaleString('ko-KR')}원`;
  return won < 0 ? `−${text}` : text;
}

function intOrNull(raw: unknown, min: number, max: number): number | null {
  if (raw == null || raw === '') return null;
  const n = Math.round(Number(raw));
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
}

export function describeTelecrmAiQuoteCondition(c: TelecrmAiQuoteRuleCondition): string {
  const parts: string[] = [];
  if (c.pyeongMin != null && c.pyeongMax != null) parts.push(`${c.pyeongMin}~${c.pyeongMax}평`);
  else if (c.pyeongMin != null) parts.push(`${c.pyeongMin}평 이상`);
  else if (c.pyeongMax != null) parts.push(`${c.pyeongMax}평 이하`);
  if (c.isOneRoom === true) parts.push('원룸');
  if (c.isOneRoom === false) parts.push('원룸 아님');
  const rb = [c.roomCount != null ? `방${c.roomCount}` : null, c.bathroomCount != null ? `화${c.bathroomCount}` : null]
    .filter(Boolean)
    .join('·');
  if (rb) parts.push(rb);
  if (c.balconyCount != null) parts.push(`베란다 ${c.balconyCount}개`);
  if (c.propertyType) parts.push(c.propertyType);
  if (c.keywords?.length) parts.push(`메모에 「${c.keywords.join('·')}」`);
  if (c.checks?.length) parts.push(c.checks.map((l) => `✔${l}`).join(' '));
  if (c.regionKeywords?.length) parts.push(`지역 「${c.regionKeywords.join('·')}」`);
  const base = parts.length ? parts.join(' · ') : '모든 집';
  const except = describeUnless(c.unless);
  return except ? `${base} (${except} 제외)` : base;
}

function describeUnlessItem(u: NonNullable<TelecrmAiQuoteRuleCondition['unless']>[number]): string {
  const bits: string[] = [];
  if (u.propertyTypeNot) bits.push(`${u.propertyTypeNot} 아닌`);
  if (u.propertyType) bits.push(u.propertyType);
  if (u.pyeongMin != null && u.pyeongMax != null) bits.push(`${u.pyeongMin}~${u.pyeongMax}평`);
  else if (u.pyeongMin != null) bits.push(`${u.pyeongMin}평 이상`);
  else if (u.pyeongMax != null) bits.push(`${u.pyeongMax}평 이하`);
  if (u.isOneRoom === true) bits.push('원룸');
  if (u.isOneRoom === false) bits.push('원룸 아님');
  const rb = [
    u.roomCount != null ? `방${u.roomCount}` : null,
    u.bathroomCount != null ? `화${u.bathroomCount}` : null,
    u.balconyCount != null ? `베${u.balconyCount}` : null,
  ].filter(Boolean).join('·');
  if (rb) bits.push(rb);
  return bits.join(' ');
}

function describeUnless(list: TelecrmAiQuoteRuleCondition['unless']): string {
  if (!Array.isArray(list) || list.length === 0) return '';
  return list.map(describeUnlessItem).filter(Boolean).join(', ');
}

export function describeTelecrmAiQuoteAction(a: TelecrmAiQuoteRuleSpec['action']): string {
  switch (a.kind) {
    case 'min':
      return `AI 견적이 ${man(a.amountWon)}보다 낮으면 ${man(a.amountWon)}으로`;
    case 'max':
      return `AI 견적이 ${man(a.amountWon)}보다 높으면 ${man(a.amountWon)}으로`;
    case 'add':
      return a.amountWon >= 0 ? `${man(a.amountWon)} 더하기` : `${man(-a.amountWon)} 빼기`;
    case 'set':
      return `${man(a.amountWon)}으로 정하기`;
    case 'perPyeong':
      return `평수 × ${man(a.amountWon)}으로 계산`;
    case 'percent': {
      const pct = Number(a.amountPct) || 0;
      const way = pct >= 0 ? `${pct}% 더하기` : `${Math.abs(pct)}% 빼기`;
      const round = a.roundTo === 10000 ? '만원 단위 반올림' : '천원 단위 반올림';
      return `${way} · ${round}`;
    }
    default:
      return '';
  }
}

function summaryOf(spec: TelecrmAiQuoteRuleSpec): string {
  const cond = describeTelecrmAiQuoteCondition(spec.condition);
  const a = spec.action;
  const act =
    a.kind === 'min'
      ? `최소 ${man(a.amountWon)}`
      : a.kind === 'max'
        ? `최대 ${man(a.amountWon)}`
        : a.kind === 'add'
          ? a.amountWon >= 0
            ? `+${man(a.amountWon)}`
            : man(a.amountWon)
          : a.kind === 'set'
            ? `${man(a.amountWon)}`
            : a.kind === 'percent'
              ? `${Number(a.amountPct) > 0 ? '+' : ''}${Number(a.amountPct) || 0}%`
              : `평당 ${man(a.amountWon)}`;
  return `${cond} ${act}`.slice(0, 200);
}

/** GPT 결과를 믿지 않고 범위·형식을 다시 확인 */
function normalizeSpec(raw: Record<string, unknown>, propertyLabels: string[]): TelecrmAiQuoteRuleSpec | string {
  const c = (raw.condition ?? {}) as Record<string, unknown>;
  const a = (raw.action ?? {}) as Record<string, unknown>;
  const kind = String(a.kind ?? '') as TelecrmAiQuoteRuleActionKind;
  if (!KINDS.includes(kind)) return '금액을 어떻게 바꿀지(최소·최대·더하기·빼기·정한 금액·평당·비율)를 알아듣지 못했어요.';
  let amount = 0;
  let amountPct: number | undefined;
  let roundTo: 1000 | 10000 | undefined;
  if (kind === 'percent') {
    const pct = Number(a.amountPct);
    if (!Number.isFinite(pct) || pct === 0 || Math.abs(pct) > 200) return '비율을 알아듣지 못했어요. 「10%」처럼 적어 주세요.';
    amountPct = Math.round(pct * 10) / 10;
    roundTo = Number(a.roundTo) === 10000 ? 10000 : 1000;
  } else {
    amount = Math.round(Number(a.amountWon));
    if (!Number.isFinite(amount)) return '금액을 알아듣지 못했어요. 「25만원」처럼 적어 주세요.';
    if (kind === 'add' ? Math.abs(amount) > 2_000_000 : amount <= 0 || amount > 10_000_000) {
      return '금액이 너무 크거나 작아요. 다시 적어 주세요.';
    }
  }
  let propertyType: string | null = null;
  if (typeof c.propertyType === 'string' && c.propertyType.trim()) {
    const want = c.propertyType.replace(/\s+/g, '');
    propertyType = propertyLabels.find((l) => l.replace(/\s+/g, '') === want) ?? propertyLabels.find((l) => l.replace(/\s+/g, '').includes(want)) ?? null;
    if (!propertyType) return `건물 유형 「${c.propertyType}」을(를) 찾지 못했어요. (${propertyLabels.join(', ')} 중에서)`;
  }
  const condition: TelecrmAiQuoteRuleCondition = {
    pyeongMin: intOrNull(c.pyeongMin, 1, 300),
    pyeongMax: intOrNull(c.pyeongMax, 1, 300),
    roomCount: intOrNull(c.roomCount, 0, 10),
    bathroomCount: intOrNull(c.bathroomCount, 0, 10),
    balconyCount: intOrNull(c.balconyCount, 0, 10),
    isOneRoom: typeof c.isOneRoom === 'boolean' ? c.isOneRoom : null,
    propertyType,
  };
  const keywords = Array.isArray(c.keywords)
    ? [...new Set((c.keywords as unknown[]).map((k) => String(k ?? '').trim().slice(0, 20)).filter((k) => k.replace(/\s/g, '').length >= 2))].slice(0, 6)
    : [];
  const checks = Array.isArray(c.checks)
    ? [...new Set((c.checks as unknown[]).map((k) => cleanTelecrmAiQuoteCheckLabel(k)).filter((k) => k.length >= 2))].slice(0, 4)
    : [];
  if (keywords.length) condition.keywords = keywords;
  if (checks.length) condition.checks = checks;
  const regionKeywords = Array.isArray(c.regionKeywords)
    ? [...new Set((c.regionKeywords as unknown[]).map((k) => String(k ?? '').trim().slice(0, 20)).filter((k) => k.replace(/\s/g, '').length >= 2))].slice(0, 8)
    : [];
  if (regionKeywords.length) condition.regionKeywords = regionKeywords;
  if (Array.isArray(c.unless)) {
    const pickType = (raw: unknown): string | null => {
      if (typeof raw !== 'string' || !raw.trim()) return null;
      const want = raw.replace(/\s+/g, '');
      return propertyLabels.find((l) => l.replace(/\s+/g, '') === want) ?? propertyLabels.find((l) => l.replace(/\s+/g, '').includes(want)) ?? null;
    };
    const unless = (c.unless as unknown[])
      .filter((u): u is Record<string, unknown> => Boolean(u) && typeof u === 'object')
      .map((u) => {
        const item: NonNullable<TelecrmAiQuoteRuleCondition['unless']>[number] = {};
        const pMin = intOrNull(u.pyeongMin, 1, 300);
        const pMax = intOrNull(u.pyeongMax, 1, 300);
        const room = intOrNull(u.roomCount, 0, 10);
        const bath = intOrNull(u.bathroomCount, 0, 10);
        const balc = intOrNull(u.balconyCount, 0, 10);
        if (pMin != null) item.pyeongMin = pMin;
        if (pMax != null) item.pyeongMax = pMax;
        if (room != null) item.roomCount = room;
        if (bath != null) item.bathroomCount = bath;
        if (balc != null) item.balconyCount = balc;
        if (typeof u.isOneRoom === 'boolean') item.isOneRoom = u.isOneRoom;
        const type = pickType(u.propertyType);
        const typeNot = pickType(u.propertyTypeNot);
        if (type) item.propertyType = type;
        if (typeNot) item.propertyTypeNot = typeNot;
        return item;
      })
      .filter((item) => Object.keys(item).length > 0)
      .slice(0, 6);
    if (unless.length) condition.unless = unless;
  }
  if (condition.pyeongMin != null && condition.pyeongMax != null && condition.pyeongMin > condition.pyeongMax) {
    return '평수 범위가 거꾸로예요. 다시 적어 주세요.';
  }
  const spec: TelecrmAiQuoteRuleSpec = {
    condition,
    action: kind === 'percent' ? { kind, amountWon: 0, amountPct, roundTo } : { kind, amountWon: amount },
    summary: '',
  };
  spec.summary = summaryOf(spec);
  return spec;
}

/** 넣기 전·후 비교에 쓸 예시 손님 (규칙 조건에 맞는 집 2~3개) */
function exampleInputs(c: TelecrmAiQuoteRuleCondition) {
  let pyeongs: number[];
  if (c.pyeongMin != null && c.pyeongMax != null) {
    pyeongs = [c.pyeongMin, Math.round((c.pyeongMin + c.pyeongMax) / 2), c.pyeongMax];
  } else if (c.pyeongMin != null) pyeongs = [c.pyeongMin, c.pyeongMin + 10];
  else if (c.pyeongMax != null) pyeongs = [Math.max(5, c.pyeongMax - 10), c.pyeongMax];
  else if (c.roomCount != null || c.bathroomCount != null || c.isOneRoom) pyeongs = [12, 18, 24];
  else pyeongs = [14, 24, 34];
  return [...new Set(pyeongs)].slice(0, 3).map((p) => ({
    areaPyeong: p,
    roomCount: c.roomCount ?? null,
    bathroomCount: c.bathroomCount ?? null,
    balconyCount: c.balconyCount ?? null,
    isOneRoom: c.isOneRoom === true,
    propertyType: c.propertyType ?? null,
    address: c.regionKeywords?.[0] ?? null,
    // 단어·체크 조건이 있으면 그 조건에 맞는 손님으로 계산해 본다
    memoText: [...(c.keywords?.length ? [c.keywords[0]] : []), ...(c.checks ?? []).map((l) => telecrmAiQuoteCheckTag(l))].join('\n') || null,
  }));
}

function exampleLabel(x: ReturnType<typeof exampleInputs>[number]): string {
  return [
    `${x.areaPyeong}평`,
    x.isOneRoom ? '원룸' : null,
    [x.roomCount != null ? `방${x.roomCount}` : null, x.bathroomCount != null ? `화${x.bathroomCount}` : null].filter(Boolean).join('·') || null,
    x.balconyCount != null ? `베란다${x.balconyCount}` : null,
    x.propertyType,
    x.memoText ? x.memoText.replace(/\n/g, ' ') : null,
  ]
    .filter(Boolean)
    .join(' ');
}

export async function buildTelecrmAiQuoteRuleExamples(
  tenantId: string,
  spec: TelecrmAiQuoteRuleSpec,
  operatingCompanyId: string | null,
  mode: 'add' | 'remove' = 'add',
): Promise<TelecrmAiQuoteRuleExample[]> {
  const active = await loadActiveTelecrmAiQuoteRuleSpecs(tenantId);
  const without = active.filter((r) => r.summary !== spec.summary);
  const withRule = [...without, spec];
  const out: TelecrmAiQuoteRuleExample[] = [];
  for (const x of exampleInputs(spec.condition)) {
    const input = { ...x, operatingCompanyId };
    const [before, after] = await Promise.all([
      predictTelecrmAiQuote(tenantId, input, { rulesOverride: mode === 'add' ? without : withRule }),
      predictTelecrmAiQuote(tenantId, input, { rulesOverride: mode === 'add' ? withRule : without }),
    ]);
    out.push({ label: exampleLabel(x), beforeWon: before?.amountWon ?? null, afterWon: after?.amountWon ?? null });
  }
  return out;
}

export async function parseTelecrmAiQuoteRule(
  tenantId: string,
  userId: string,
  text: string,
  operatingCompanyId: string | null,
): Promise<TelecrmAiQuoteRuleParseResult> {
  const trimmed = text.trim();
  if (trimmed.length < 4) return { ok: false, reason: '조금 더 자세히 적어 주세요. 예) 방 3개 화장실 2개면 최소 25만원' };
  const resolver = await loadTelecrmPropertyChoiceResolver(tenantId);
  const propertyLabels = resolver.options.propertyTypes.map((o) => o.label).filter(Boolean);

  const system = [
    'You convert a Korean cleaning company owner\'s pricing instruction into ONE structured rule for a quote calculator.',
    'Return JSON only: {"ok":true,"condition":{...},"action":{"kind":...,"amountWon":...}} or {"ok":false,"reason":"<Korean, short, friendly>"}.',
    'condition keys (omit or null = any): pyeongMin, pyeongMax (integers, 평), roomCount, bathroomCount, balconyCount (integers),',
    `isOneRoom (boolean), propertyType (one of: ${propertyLabels.join(', ') || '아파트, 오피스텔, 빌라(연립), 상가, 기타'}), regionKeywords (시·도·구 이름 배열).`,
    'action.kind: "min" (at least this price), "max" (at most), "add" (add; negative for discounts like 빼줘/할인), "set" (exactly this price), "perPyeong" (평수 × amount), "percent" (amountPct, roundTo 1000|10000).',
    'action.amountWon: integer KRW (25만원 → 250000, 1만원 → 10000, 2만5천원 → 25000). For percent use amountPct instead (10 means +10%).',
    'The calculator CAN see the intake address via condition.regionKeywords (대전, 충남, 충청남도, 구 이름).',
    'Examples: "방3 화2는 작아도 최소 25만원" → condition {roomCount:3,bathroomCount:2}, action {kind:"min",amountWon:250000}.',
    '"오피스텔은 1만원 빼줘" → condition {propertyType:"오피스텔"}, action {kind:"add",amountWon:-10000}.',
    '"40평 넘으면 평당 1만원" → condition {pyeongMin:41}, action {kind:"perPyeong",amountWon:10000}. "40평 이상" → pyeongMin 40.',
    '"대전은 10% 더, 천원 단위" → condition {regionKeywords:["대전"]}, action {kind:"percent",amountPct:10,roundTo:1000}.',
    'If the instruction uses conditions this calculator cannot see (date, season, customer type) or contains several different rules,',
    'return ok:false with a Korean reason: what is not supported yet, and suggest writing one rule using 평수·방·화장실·베란다·원룸·건물 유형.',
    'Never invent conditions that are not in the text.',
  ].join(' ');

  const { json, failed, failKind } = await callOpenAiJson({
    product: 'telecrm_summary',
    system,
    user: trimmed.slice(0, 1000),
    temperature: 0,
    timeoutMs: 30_000,
    logContext: { tenantId, userId, chatId: null, inquiryId: null, source: 'quote_rule' },
  });
  if (failed || !json) {
    return {
      ok: false,
      reason:
        failKind === 'auth' || failKind === 'no_key'
          ? 'AI 키 문제로 지금은 규칙을 알아들을 수 없어요. 관리자에게 알려 주세요.'
          : 'AI가 잠깐 응답하지 않았어요. 다시 눌러 주세요.',
    };
  }
  if (json.ok === false) {
    return { ok: false, reason: String(json.reason ?? '이 문장은 규칙으로 바꾸기 어려워요. 한 가지 규칙만 짧게 적어 주세요.') };
  }
  const spec = normalizeSpec(json as Record<string, unknown>, propertyLabels);
  if (typeof spec === 'string') return { ok: false, reason: spec };
  const examples = await buildTelecrmAiQuoteRuleExamples(tenantId, spec, operatingCompanyId, 'add');
  return {
    ok: true,
    spec,
    understood: [`조건: ${describeTelecrmAiQuoteCondition(spec.condition)}`, `적용: ${describeTelecrmAiQuoteAction(spec.action)}`],
    examples,
  };
}

/** 설명·코드펜스가 섞여 있어도 첫 JSON 객체만 꺼낸다 */
export function firstJsonObject(text: string): Record<string, unknown> | null {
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

function resolveGuidelineBrand(
  raw: unknown,
  brands: { id: string; name: string }[],
  activeOperatingCompanyId: string | null,
): string | null {
  if (raw == null) return null;
  const text = String(raw).trim();
  if (!text || text === 'null' || text === '공통') return null;
  const byId = brands.find((b) => b.id === text);
  if (byId) return byId.id;
  const norm = (s: string) => s.replace(/\s+/g, '').toLowerCase();
  const want = norm(text);
  const byName = brands.find((b) => {
    const name = norm(b.name);
    return name === want || (want.length >= 2 && (name.includes(want) || want.includes(name)));
  });
  if (byName) return byName.id;
  if (activeOperatingCompanyId && (text === activeOperatingCompanyId || want === '현재' || want === '이브랜드')) return activeOperatingCompanyId;
  return null;
}

type ClaudeRuleCaller = (input: { model: string; system: string; messages: { role: 'user' | 'assistant'; content: string }[]; tenantId?: string }) => Promise<{ text: string; error?: string }>;

async function defaultClaudeRuleCaller(input: { model: string; system: string; messages: { role: 'user' | 'assistant'; content: string }[]; tenantId?: string }): Promise<{ text: string; error?: string }> {
  if (/^claude/i.test(input.model) && !anthropicKey()) return { text: '', error: 'Claude 키가 없어요.' };
  const answer = await callBotModel({ model: input.model, system: input.system, messages: input.messages, maxTokens: 1200, tag: input.tenantId ? { tenantId: input.tenantId, kind: 'quote-rules' } : undefined });
  return { text: answer.text, error: answer.error };
}

/**
 * 가르치기 대화 — Claude를 먼저 부르고, 키 없음·오류·20초 초과·JSON이 아니면 기존 GPT 경로로 한 번 더.
 * 시험에서는 callClaude·callGpt·claudeTimeoutMs 를 넣어 네트워크 없이 확인한다.
 */
export async function requestTelecrmAiQuoteRuleChatJson(args: {
  system: string;
  transcript: string;
  messages: { role: 'user' | 'assistant'; content: string }[];
  tenantId: string;
  userId: string;
  callClaude?: ClaudeRuleCaller;
  callGpt?: (model?: string) => Promise<OpenAiJsonResult>;
  claudeTimeoutMs?: number;
}): Promise<{ json: Record<string, unknown> | null; failed: boolean; failKind?: string; via: 'claude' | 'gpt' | 'none' }> {
  const claudeModel = process.env.TELECRM_AI_RULE_MODEL?.trim() || 'claude-sonnet-5-5';
  const callClaude = args.callClaude ?? defaultClaudeRuleCaller;
  try {
    const answer = await withTimeout(
      callClaude({ model: claudeModel, system: args.system, messages: args.messages, tenantId: args.tenantId }),
      args.claudeTimeoutMs ?? CLAUDE_RULE_TIMEOUT_MS,
    );
    if (!answer.error && answer.text) {
      const json = firstJsonObject(answer.text);
      if (json) return { json, failed: false, via: 'claude' };
    }
    console.warn('[telecrm-ai-quote] claude rule chat failed — fallback to GPT', answer.error || 'json');
  } catch (e) {
    const reason = e instanceof Error && e.message === 'timeout' ? 'timeout' : 'error';
    console.warn('[telecrm-ai-quote] claude rule chat failed — fallback to GPT', reason);
  }
  const callGpt =
    args.callGpt ??
    ((model?: string) =>
      callOpenAiJson({
        product: 'telecrm_summary',
        system: args.system,
        user: args.transcript,
        temperature: 0,
        timeoutMs: 60_000,
        model,
        logContext: { tenantId: args.tenantId, userId: args.userId, chatId: null, inquiryId: null, source: 'quote_rule_chat' },
      }));
  let gpt = await callGpt(GPT_RULE_FALLBACK_MODEL);
  if (gpt.failed && (gpt.failKind === 'bad_request' || gpt.failKind === 'timeout' || gpt.failKind === 'server')) {
    console.warn(`[telecrm-ai-quote] rule model ${GPT_RULE_FALLBACK_MODEL} failed (${gpt.failKind}) — fallback to default model`);
    gpt = await callGpt(undefined);
  }
  return { json: gpt.json, failed: gpt.failed || !gpt.json, failKind: gpt.failKind, via: gpt.failed || !gpt.json ? 'none' : 'gpt' };
}

/**
 * 대화로 가르치기 — 애매한 말(1.5룸·LH 아파트 등)은 되묻고, 정리되면 규칙(여러 개 가능)으로 바꿔 넣기 전·후 금액까지 보여 준다.
 */
export async function chatTelecrmAiQuoteRule(
  tenantId: string,
  userId: string,
  messages: TelecrmAiQuoteChatMessage[],
  operatingCompanyId: string | null,
): Promise<TelecrmAiQuoteChatReply> {
  const history = messages
    .filter((m) => (m.role === 'user' || m.role === 'ai') && typeof m.text === 'string' && m.text.trim())
    .slice(-12)
    .map((m) => ({ role: m.role, text: m.text.trim().slice(0, 1000) }));
  if (!history.some((m) => m.role === 'user')) {
    return { type: 'ask', reply: '어떤 가격 기준을 알려 주실래요? 예) 방 3개 화장실 2개면 최소 25만원', choices: [] };
  }
  const lastUser = [...history].reverse().find((m) => m.role === 'user');
  const areaDraft = lastUser ? draftAreaTeaching(lastUser.text) : null;
  if (areaDraft) return { type: 'areaRules', reply: areaDraft.reply, rules: areaDraft.rules };
  const resolver = await loadTelecrmPropertyChoiceResolver(tenantId);
  const propertyLabels = resolver.options.propertyTypes.map((o) => o.label).filter(Boolean);
  const userTurns = history.filter((m) => m.role === 'user').length;
  // 지금 상태 — 대화로 고치기·끄기·지우기를 하려면 AI가 무엇이 있는지 알아야 한다
  const [ruleRows, baseRows, checkFields, loftWon, guidelineRows, brands] = await Promise.all([
    listTelecrmAiQuoteRules(tenantId).catch(() => []),
    listTelecrmAiQuoteBaseRowDtos(tenantId).catch(() => []),
    listTelecrmAiQuoteCheckFields(tenantId),
    operatingCompanyId ? getTelecrmAiQuoteLoftAmount(tenantId, operatingCompanyId).catch(() => DEFAULT_LOFT_SURCHARGE_WON) : Promise.resolve(DEFAULT_LOFT_SURCHARGE_WON),
    listTelecrmAiQuoteGuidelines(tenantId).catch(() => []),
    prisma.operatingCompany.findMany({ where: { tenantId, isActive: true }, select: { id: true, name: true }, orderBy: { sortOrder: 'asc' } }),
  ]);
  const ruleRefs = ruleRows.slice(0, 40).map((r, i) => ({ ref: `R${i + 1}`, row: r }));
  const baseRefs = baseRows.filter((r) => r.id).slice(0, 40).map((r, i) => ({ ref: `B${i + 1}`, row: r }));
  const guidelineRefs = guidelineRows.slice(0, 40).map((g, i) => ({ ref: `G${i + 1}`, row: g }));
  const fieldLabels = checkFields.filter((f) => f.isActive).map((f) => f.label);
  const stateText = [
    'CURRENT STATE (what already exists — use the ref only inside the JSON "ref" field; NEVER write refs like R1, B2 or G3 in the Korean reply, name the item in words instead):',
    `learned rules: ${ruleRefs.length ? ruleRefs.map(({ ref, row }) => `${ref} [${row.isActive ? 'on' : 'off'}] ${row.summary} = ${JSON.stringify({ condition: row.spec.condition, action: row.spec.action })}`).join(' | ') : '(none)'}.`,
    `guidelines (free text, refs G1..): ${guidelineRefs.length ? guidelineRefs.map(({ ref, row }) => `${ref} [${row.isActive ? 'on' : 'off'}] ${row.operatingCompanyId ? `brand ${brands.find((b) => b.id === row.operatingCompanyId)?.name ?? row.operatingCompanyId}` : 'common'} ${row.summary} :: ${row.text.slice(0, 180)}`).join(' | ') : '(none)'}.`,
    `base price table: ${baseRefs.length ? baseRefs.map(({ ref, row }) => `${ref} ${row.label} (${row.condition}) ${row.amountWon}원${row.isActive ? '' : ' [off]'}`).join(' | ') : '(none)'}.`,
    `복층 추가금: ${loftWon}원.`,
    `check fields on the intake form (보조 체크 칸): ${fieldLabels.length ? fieldLabels.join(', ') : '(none)'}.`,
    `brands: ${brands.length ? brands.map((b) => `${b.name}=${b.id}${b.id === operatingCompanyId ? ' (active)' : ''}`).join(' | ') : '(none)'}.`,
  ].join(' ');

  const system = [
    'You are the pricing assistant of a Korean cleaning company CRM. The owner teaches you pricing rules by chatting in Korean.',
    'Your job: turn what the owner wants into one or more structured rules, asking short clarifying questions when needed. Reply in friendly, short Korean (해요체).',
    'The quote calculator can ONLY see these facts about a house: 평수 (pyeong, integer), 방 수 (roomCount), 화장실 수 (bathroomCount), 베란다 수 (balconyCount),',
    `원룸 여부 (isOneRoom, a checkbox the agent ticks), 건물 유형 (propertyType, one of: ${propertyLabels.join(', ') || '아파트, 오피스텔, 빌라(연립), 상가, 기타'}),`,
    '주소(address) — condition.regionKeywords 로 시·도·구 이름 매칭 (대전 matches 대전광역시, 충남 matches 충청남도, and the same for every 시·도).',
    'It can ALSO see two free-form things: (1) words written in the request text / call memo — condition.keywords: ["곰팡이","시트지"] matches when ANY of the words is written as present (「곰팡이 없음」 or an answer 「아니요」 does not match);',
    '(2) check fields on the intake form (보조 체크 칸) that the agent ticks — condition.checks: ["확장형 베란다"] matches when ALL listed fields are ticked. A check field that does not exist yet is CREATED automatically when the rule is learned and then shows up as a checkbox on the intake form.',
    'Use checks when the owner says 체크·체크 칸·필드·칸을 만들어 or wants the agent to decide by ticking; use keywords when the owner says 메모·요청 내용·요청서에 ~라고 적혀 있으면. If it is unclear which one the owner wants, ask once with choices ["체크 칸으로 만들기", "메모에 그 말이 있으면 자동으로", "둘 다"]. For "둘 다" make two rules is WRONG (it would add twice) — instead make ONE rule with checks only and tell the owner the agent should tick it.',
    'It can NOT see: LH/SH·임대·브랜드 아파트 여부, 날짜, 고객 유형 — for those, offer a new check field as the workaround.',
    'Region and a percent change ARE rules. Never answer that you cannot see the region or cannot calculate a percent. Never offer choices like "기능 추가 후 처리", "체크 칸으로 지역 구분", or "아직 비율은 못 해요" for 지역 or %. Return type "rules".',
    'Words that cannot become an exact condition→amount rule (오래된 집, 고객 태도, 할인 한도, 감으로 조정, and anything you would otherwise call unsupported) MUST be type "guideline", never "unsupported".',
    'If the words CAN be an exact rule, prefer type "rules" as before. If the owner says 그냥 기억해 or 말로 기억해, return type "guideline" even when a rough rule is possible.',
    'A guideline keeps the owner\'s words. Do not invent a formula. summary is 20 Korean characters or fewer.',
    'If the owner names a brand, set operatingCompanyId to that brand id (name match, or the active brand when they mean the current one). Otherwise operatingCompanyId is null (every brand).',
    stateText,
    'You can also CHANGE what exists: edit a learned rule (rule_update with the FULL new condition and action), turn it off/on (rule_toggle), delete it (rule_delete), change one base price table row amount (base_set), change 복층 추가금 (loft_set, 0 = 끔), add or remove a check field (field_add / field_remove).',
    'When the owner asks to change something that already exists, NEVER add a duplicate rule — use an edit on its ref. When the owner asks what you know / what rules exist, answer with type "ask" and a short Korean summary of the CURRENT STATE (no choices needed).',
    'Act like a helpful consultant, not a strict parser: never answer only "복잡해요" or "지원하지 않아요".',
    'If something cannot be done directly, explain briefly WHY in plain words and offer 2-3 concrete workarounds as choices, for example:',
    '(a) 보이는 정보로 바꿔서 정하기 (예: LH·SH 대신 「아파트 + 원룸 + 15평 이상」), (b) 비슷한 규칙 여러 개로 나누기, (c) 접수란에 새 체크 칸을 만들어 상담사가 체크하면 적용하기 (checks).',
    'If the owner said several things at once, first restate them as a short numbered list of what you understood, then ask about only the unclear part.',
    'When the owner uses a concept the calculator cannot see or that is ambiguous (e.g. 1.5룸, 투룸, 복층, LH/SH 아파트, 큰 평수), do NOT refuse.',
    'Instead ask ONE question at a time that maps it to the visible facts, with 2-4 short answer choices. Examples:',
    '- "1.5룸은 접수할 때 어떻게 들어와요?" choices ["원룸 체크 + 방1·화1", "방2·화1", "원룸 체크만"]',
    '- "LH·SH 아파트인지는 접수 정보에 없어서 구분이 안 돼요. 아파트 + 원룸 + 15평 이상이면 모두 같은 가격으로 할까요?" choices ["네, 그렇게 해요", "아니요, 다르게 할게요"]',
    'When you have enough, return the rules. One owner sentence may need several rules (e.g. 원룸 and 1.5룸 both → two rules).',
    `After ${userTurns >= 3 ? 'this many turns, stop asking and' : 'at most 3 questions,'} return your best rules with a reply that states your assumptions.`,
    'Reply with exactly one JSON object and nothing else. No markdown code fence and no sentence before or after the JSON. One of:',
    'If the owner is teaching HOW TO READ AREA (공급/전용/평/㎡/평형/단지), that is NOT a price rule.',
    'Return {"type":"areaRules","reply":"<Korean preview asking 맞아요?>","rules":[{"kind":"assume"|"confirmBand"|"complex"|"ratio"|"basis", ...}]}.',
    'area rule kinds: assume {buildingType,pyeongMin,pyeongMax,assume:전용|공급}, confirmBand {buildingType,pyeongMin,pyeongMax,requireConfirm},',
    'complex {address,customerValue,supplyPyeong}, ratio {buildingType,exclusiveRatio 0~1}, basis {apartmentBasis,otherBasis}.',
    'Do not end area talk with unsupported. Offer the closest area rule.',
    '{"type":"ask","reply":"<question>","choices":["..",".."]}',
    '{"type":"rules","reply":"<one short confirmation sentence>","rules":[{"condition":{...},"action":{"kind":..,"amountWon":..}}]}',
    'Percent example: "대전은 10% 더, 충남·충북은 20% 더, 천원 단위 반올림" → rules two items {condition:{regionKeywords:["대전"]},action:{kind:"percent",amountPct:10,roundTo:1000}}, {condition:{regionKeywords:["충남","충북"]},action:{kind:"percent",amountPct:20,roundTo:1000}}.',
    '{"type":"areaRules","reply":"<preview>","rules":[{...}]}',
    '{"type":"guideline","reply":"<one short Korean confirmation>","guidelines":[{"text":"<the owner\'s words, cleaned but not a formula>","summary":"<20 characters or fewer>","operatingCompanyId":null}]} — use this instead of unsupported when the calculator cannot encode the words.',
    '{"type":"unsupported","reply":"<why, plus workarounds>"} — almost never; prefer "ask" or "guideline".',
    '{"type":"changes","reply":"<one short confirmation sentence>","rules":[<new rules, may be empty>],"edits":[{"op":"rule_update","ref":"R2","condition":{...},"action":{...}},{"op":"rule_toggle","ref":"R2","on":false},{"op":"rule_delete","ref":"R2"},{"op":"guideline_update","ref":"G1","text":"..."},{"op":"guideline_toggle","ref":"G1","on":false},{"op":"guideline_delete","ref":"G1"},{"op":"base_set","ref":"B3","amountWon":160000},{"op":"loft_set","amountWon":50000},{"op":"field_add","label":"확장형 베란다"},{"op":"field_remove","label":"확장형 베란다"}]} — use this whenever anything existing changes or a check field is added/removed without a rule.',
    'condition keys (omit = any): pyeongMin, pyeongMax, roomCount, bathroomCount, balconyCount, isOneRoom (boolean), propertyType (exact label from the list), keywords (array of short Korean words), checks (array of check field names, short nouns like "확장형 베란다"), regionKeywords (array of 시·도·구 names, e.g. ["대전"] or ["충남","충북"]), unless (array of exception objects, see EXCEPTIONS).',
    'Example: "확장형 베란다 체크하면 2만원 더" → {"type":"rules","reply":"..","rules":[{"condition":{"checks":["확장형 베란다"]},"action":{"kind":"add","amountWon":20000}}]}. Example: "요청서에 곰팡이나 시트지 있으면 3만원 추가" → condition {"keywords":["곰팡이","시트지"]}, action add 30000.',
    'EXCEPTIONS: a rule can carry condition.unless — an array of exception objects; the rule is SKIPPED for a house that matches ANY of them (inside one object every listed key must match). unless keys: pyeongMin, pyeongMax, roomCount, bathroomCount, balconyCount, isOneRoom (boolean), propertyType (is this type), propertyTypeNot (is NOT this type; a house with no type chosen counts as NOT). So "~는 빼고 / ~는 제외 / ~는 올리지 마 / ~는 원래 견적 그대로" IS possible exactly — never answer that an exception is hard, never propose a check field for it.',
    'Exception example: "대전 10%·충남·충북 20% 규칙에서 아파트가 아닌 원룸(방1·화1·베1)은 올리지 마" → type "changes" with one rule_update per existing region rule, keeping its regionKeywords and action and adding condition.unless [{"propertyTypeNot":"아파트","isOneRoom":true},{"propertyTypeNot":"아파트","roomCount":1,"bathroomCount":1,"balconyCount":1}] (the first covers 원룸 체크, the second covers 방1·화1·베1 without the 체크). If the region rules do not exist yet, create them with the same unless.',
    'action.kind: "min" (at least), "max" (at most), "add" (negative for 할인/빼기), "set" (exactly this price — 고정/딱/무조건), "perPyeong" (평수 × amount), "percent" (then-current price × (1+amountPct/100); amountPct 10 = +10%, negative = discount; roundTo 1000 or 10000, default 1000).',
    'amountWon: integer KRW (20만원 → 200000, 1만2천원 → 12000). "15평 이상" → pyeongMin 15, "15평 넘으면" → pyeongMin 16, "15평 미만" → pyeongMax 14.',
    'Never invent conditions the owner did not imply.',
  ].join(' ');

  const transcript = history.map((m) => `${m.role === 'user' ? '사장님' : 'AI'}: ${m.text}`).join('\n');
  const claudeMessages = history.map((m) => ({ role: m.role === 'user' ? ('user' as const) : ('assistant' as const), content: m.text }));
  const { json, failed, failKind } = await requestTelecrmAiQuoteRuleChatJson({ system, transcript, messages: claudeMessages, tenantId, userId });
  if (failed || !json) {
    return {
      type: 'unsupported',
      reply:
        failKind === 'auth' || failKind === 'no_key'
          ? 'AI 키 문제로 지금은 대화할 수 없어요. 관리자에게 알려 주세요.'
          : 'AI가 잠깐 응답하지 않았어요. 한 번 더 보내 주세요.',
    };
  }
  const type = String(json.type ?? '');
  const reply = String(json.reply ?? '').trim().slice(0, 600);
  if (type === 'ask') {
    const choices = Array.isArray(json.choices)
      ? (json.choices as unknown[]).map((c) => String(c).trim()).filter(Boolean).slice(0, 4)
      : [];
    return { type: 'ask', reply: reply || '조금만 더 알려 주실래요?', choices };
  }
  if (type === 'rules' && Array.isArray(json.rules) && json.rules.length > 0) {
    const drafts: TelecrmAiQuoteChatReply & { type: 'rules' } = { type: 'rules', reply: reply || '이렇게 이해했어요.', rules: [] };
    const problems: string[] = [];
    for (const raw of (json.rules as unknown[]).slice(0, 6)) {
      const spec = normalizeSpec((raw ?? {}) as Record<string, unknown>, propertyLabels);
      if (typeof spec === 'string') {
        problems.push(spec);
        continue;
      }
      drafts.rules.push({
        spec,
        understood: [`조건: ${describeTelecrmAiQuoteCondition(spec.condition)}`, `적용: ${describeTelecrmAiQuoteAction(spec.action)}`],
        examples: await buildTelecrmAiQuoteRuleExamples(tenantId, spec, operatingCompanyId, 'add'),
      });
    }
    if (drafts.rules.length === 0) {
      return { type: 'unsupported', reply: problems[0] ?? '규칙으로 바꾸지 못했어요. 조금 다르게 말해 주세요.' };
    }
    if (problems.length) drafts.reply = `${drafts.reply} (일부는 못 바꿨어요: ${problems[0]})`;
    drafts.newFields = newCheckFields(drafts.rules.map((d) => d.spec), fieldLabels);
    return drafts;
  }
  if (type === 'changes') {
    const problems: string[] = [];
    const drafts: TelecrmAiQuoteChatReply & { type: 'edits' } = { type: 'edits', reply: reply || '이렇게 바꿀게요.', edits: [], rules: [] };
    for (const raw of (Array.isArray(json.rules) ? (json.rules as unknown[]) : []).slice(0, 6)) {
      const spec = normalizeSpec((raw ?? {}) as Record<string, unknown>, propertyLabels);
      if (typeof spec === 'string') {
        problems.push(spec);
        continue;
      }
      drafts.rules.push({
        spec,
        understood: [`조건: ${describeTelecrmAiQuoteCondition(spec.condition)}`, `적용: ${describeTelecrmAiQuoteAction(spec.action)}`],
        examples: await buildTelecrmAiQuoteRuleExamples(tenantId, spec, operatingCompanyId, 'add'),
      });
    }
    for (const raw of (Array.isArray(json.edits) ? (json.edits as unknown[]) : []).slice(0, 12)) {
      const e = (raw ?? {}) as Record<string, unknown>;
      const op = String(e.op ?? '');
      const ref = String(e.ref ?? '').toUpperCase();
      const rule = ruleRefs.find((r) => r.ref === ref)?.row;
      const base = baseRefs.find((r) => r.ref === ref)?.row;
      if (op === 'rule_update' && rule) {
        const spec = normalizeSpec(e, propertyLabels);
        if (typeof spec === 'string') problems.push(spec);
        else drafts.edits.push({ op, ruleId: rule.id, spec, describe: `규칙 고치기: 「${rule.summary}」 → 「${spec.summary}」` });
      } else if (op === 'rule_toggle' && rule) {
        const on = e.on === true;
        drafts.edits.push({ op, ruleId: rule.id, on, describe: `규칙 ${on ? '켜기' : '끄기'}: 「${rule.summary}」` });
      } else if (op === 'rule_delete' && rule) {
        drafts.edits.push({ op, ruleId: rule.id, describe: `규칙 지우기: 「${rule.summary}」` });
      } else if (op === 'base_set' && base) {
        const amountWon = Math.round(Number(e.amountWon));
        if (!Number.isFinite(amountWon) || amountWon <= 0 || amountWon > 10_000_000) problems.push('기준표 금액을 알아듣지 못했어요.');
        else drafts.edits.push({ op, rowId: base.id, amountWon, describe: `기준표 바꾸기: ${base.label} (${base.condition}) ${man(base.amountWon)} → ${man(amountWon)}` });
      } else if (op === 'loft_set') {
        const amountWon = Math.round(Number(e.amountWon));
        if (!Number.isFinite(amountWon) || amountWon < 0 || amountWon > 2_000_000) problems.push('복층 추가금을 알아듣지 못했어요.');
        else drafts.edits.push({ op, amountWon, describe: `복층 추가금: ${man(loftWon)} → ${amountWon === 0 ? '더하지 않음' : man(amountWon)}` });
      } else if (op === 'field_add' || op === 'field_remove') {
        const label = cleanTelecrmAiQuoteCheckLabel(e.label);
        if (label.length < 2) problems.push('체크 칸 이름을 알아듣지 못했어요.');
        else drafts.edits.push({ op, label, describe: op === 'field_add' ? `접수란에 체크 칸 만들기: 「${label}」` : `접수란 체크 칸 없애기: 「${label}」` });
      } else if (op === 'guideline_update' || op === 'guideline_toggle' || op === 'guideline_delete') {
        const guideline = guidelineRefs.find((r) => r.ref === ref)?.row;
        if (!guideline) problems.push('고칠 지침을 찾지 못했어요.');
        else if (op === 'guideline_update') {
          const text = String(e.text ?? '').trim().slice(0, 4000);
          if (!text) problems.push('지침 문장이 비어 있어요.');
          else drafts.edits.push({ op, guidelineId: guideline.id, text, describe: `지침 고치기: 「${guideline.summary}」` });
        } else if (op === 'guideline_toggle') {
          const on = e.on === true;
          drafts.edits.push({ op, guidelineId: guideline.id, on, describe: `지침 ${on ? '켜기' : '끄기'}: 「${guideline.summary}」` });
        } else {
          drafts.edits.push({ op, guidelineId: guideline.id, describe: `지침 지우기: 「${guideline.summary}」` });
        }
      } else {
        problems.push('바꿀 대상을 찾지 못한 것이 있어요.');
      }
    }
    drafts.newFields = newCheckFields(drafts.rules.map((d) => d.spec).concat(drafts.edits.flatMap((x) => (x.op === 'rule_update' ? [x.spec] : []))), fieldLabels);
    if (drafts.edits.length === 0 && drafts.rules.length === 0) {
      return { type: 'unsupported', reply: problems[0] ?? '무엇을 바꿀지 알아듣지 못했어요. 조금 다르게 말해 주세요.' };
    }
    if (problems.length) drafts.reply = `${drafts.reply} (일부는 못 바꿨어요: ${problems[0]})`;
    if (drafts.edits.length === 0) return { type: 'rules', reply: drafts.reply, rules: drafts.rules, newFields: drafts.newFields };
    return drafts;
  }
  if (type === 'guideline' && Array.isArray(json.guidelines)) {
    const guidelines: { text: string; summary: string; operatingCompanyId: string | null }[] = [];
    for (const raw of (json.guidelines as unknown[]).slice(0, 6)) {
      const row = (raw ?? {}) as Record<string, unknown>;
      const text = String(row.text ?? '').trim().slice(0, 4000);
      if (!text) continue;
      const summary = String(row.summary ?? '').replace(/\s+/g, ' ').trim().slice(0, 20) || text.replace(/\s+/g, ' ').trim().slice(0, 20) || '지침';
      guidelines.push({ text, summary, operatingCompanyId: resolveGuidelineBrand(row.operatingCompanyId, brands, operatingCompanyId) });
    }
    if (guidelines.length) return { type: 'guideline', reply: reply || '이 말은 지침으로 기억할게요. 확인을 누르면 저장해요.', guidelines };
  }
  if (type === 'areaRules' && Array.isArray(json.rules)) {
    const rules = (json.rules as unknown[])
      .slice(0, 4)
      .map((row) => normalizeAreaRuleSpec(row))
      .filter((row): row is NonNullable<typeof row> => row != null)
      .map((spec) => decorateAreaDraft(spec));
    if (rules.length) return { type: 'areaRules', reply: reply || rules[0]!.preview, rules };
  }
  if (lastUser && /평|전용|공급|면적|㎡|m2|제곱/.test(lastUser.text)) {
    return {
      type: 'ask',
      reply: reply || '면적 이야기로 들어요. 아래 중 어디에 가깝게 기억할까요?',
      choices: ['그 평수는 전용으로 봐 주세요', '그 구간은 꼭 확인하게 해 주세요', '그 단지의 그 평수는 84형이에요', '그 건물은 공급의 80%가 전용이에요'],
    };
  }
  return { type: 'unsupported', reply: reply || '규칙으로 바꾸기 어려워요. 평수·방·화장실·베란다·원룸·건물 유형, 메모에 적힌 말, 체크 칸으로 말해 주세요.' };
}

function sameLabel(a: string, b: string): boolean {
  return a.replace(/\s+/g, '') === b.replace(/\s+/g, '');
}

/** 이 규칙들을 배우면 접수란에 새로 생길 체크 칸 */
function newCheckFields(specs: TelecrmAiQuoteRuleSpec[], existing: string[]): string[] {
  const out: string[] = [];
  for (const spec of specs) {
    for (const label of spec.condition.checks ?? []) {
      if (!existing.some((x) => sameLabel(x, label)) && !out.some((x) => sameLabel(x, label))) out.push(label);
    }
  }
  return out;
}

/** 규칙이 보는 체크 칸이 접수란에 없으면 만든다 */
export async function ensureTelecrmAiQuoteCheckFields(tenantId: string, spec: TelecrmAiQuoteRuleSpec): Promise<void> {
  for (const label of spec.condition.checks ?? []) {
    const res = await addTelecrmAiQuoteCheckField(tenantId, label);
    if (typeof res === 'string') console.warn('[telecrm-ai-quote] check field not created:', res);
  }
}

/** 대화에서 정한 바꿀 것들을 실제로 적용 — 하나씩 다시 확인하고, 된 것·안 된 것을 돌려준다 */
export async function applyTelecrmAiQuoteEdits(
  tenantId: string,
  operatingCompanyId: string | null,
  rawEdits: unknown,
  extra?: { guidelines?: unknown; createdById?: string | null; createdByName?: string | null },
): Promise<{ applied: string[]; failed: string[]; lines: TelecrmAiQuoteLearnLine[] }> {
  const applied: string[] = [];
  const failed: string[] = [];
  const lines: TelecrmAiQuoteLearnLine[] = [];
  const before = await listTelecrmAiQuoteRules(tenantId).catch(() => []);
  const partOfRule = (id: string): 'price' | 'extra' => {
    const r = before.find((x) => x.id === id);
    return r ? telecrmAiQuoteRulePart(r.spec) : 'extra';
  };
  /** 적용된 것을 학습 기록 줄로 */
  const ok = (describe: string, part: TelecrmAiQuoteLearnLine['part'], key: string) => {
    applied.push(describe);
    lines.push({ part, key, text: describe });
  };
  const resolver = await loadTelecrmPropertyChoiceResolver(tenantId);
  const labels = resolver.options.propertyTypes.map((o) => o.label).filter(Boolean);
  for (const raw of (Array.isArray(rawEdits) ? rawEdits : []).slice(0, 12)) {
    const e = (raw ?? {}) as Partial<TelecrmAiQuoteEdit> & Record<string, unknown>;
    const describe = String(e.describe ?? e.op ?? '').slice(0, 200);
    try {
      if (e.op === 'rule_update') {
        const spec = normalizeSpec((e.spec ?? {}) as Record<string, unknown>, labels);
        if (typeof spec === 'string') {
          failed.push(`${describe} — ${spec}`);
          continue;
        }
        const row = await updateTelecrmAiQuoteRule(tenantId, String(e.ruleId ?? ''), { spec });
        if (!row) failed.push(`${describe} — 규칙을 찾지 못했어요`);
        else {
          await ensureTelecrmAiQuoteCheckFields(tenantId, spec);
          ok(describe, telecrmAiQuoteRulePart(spec), `rule:${String(e.ruleId)}`);
        }
      } else if (e.op === 'rule_toggle') {
        const row = await updateTelecrmAiQuoteRule(tenantId, String(e.ruleId ?? ''), { isActive: e.on === true });
        if (row) ok(describe, partOfRule(row.id), `rule:${row.id}`);
        else failed.push(`${describe} — 규칙을 찾지 못했어요`);
      } else if (e.op === 'rule_delete') {
        if (await deleteTelecrmAiQuoteRule(tenantId, String(e.ruleId ?? ''))) ok(describe, partOfRule(String(e.ruleId)), `rule:${String(e.ruleId)}`);
        else failed.push(`${describe} — 규칙을 찾지 못했어요`);
      } else if (e.op === 'base_set') {
        const amountWon = Math.round(Number(e.amountWon));
        if (!Number.isFinite(amountWon) || amountWon <= 0 || amountWon > 10_000_000) failed.push(`${describe} — 금액을 확인해 주세요`);
        else if (await updateTelecrmAiQuoteBaseRow(tenantId, String(e.rowId ?? ''), { amountWon })) ok(describe, 'price', `base:${String(e.rowId)}`);
        else failed.push(`${describe} — 기준표 줄을 찾지 못했어요`);
      } else if (e.op === 'loft_set') {
        const amountWon = Math.round(Number(e.amountWon));
        if (!operatingCompanyId) failed.push(`${describe} — 작업 브랜드를 먼저 골라 주세요`);
        else if (!Number.isFinite(amountWon) || amountWon < 0 || amountWon > 2_000_000) failed.push(`${describe} — 금액을 확인해 주세요`);
        else {
          await saveTelecrmAiQuoteLoftAmount(tenantId, operatingCompanyId, amountWon);
          ok(describe, 'extra', 'loft');
        }
      } else if (e.op === 'field_add') {
        const res = await addTelecrmAiQuoteCheckField(tenantId, String(e.label ?? ''));
        if (typeof res === 'string') failed.push(`${describe} — ${res}`);
        else ok(describe, 'extra', `field:${res.label.replace(/\s+/g, '')}`);
      } else if (e.op === 'field_remove') {
        if (await removeTelecrmAiQuoteCheckField(tenantId, String(e.label ?? ''))) ok(describe, 'extra', `field:${cleanTelecrmAiQuoteCheckLabel(e.label).replace(/\s+/g, '')}`);
        else failed.push(`${describe} — 그 체크 칸을 찾지 못했어요`);
      } else if (e.op === 'guideline_update') {
        const text = String(e.text ?? '').trim().slice(0, 4000);
        if (!text) failed.push(`${describe} — 지침 문장이 비어 있어요`);
        else {
          const row = await updateTelecrmAiQuoteGuideline(tenantId, String(e.guidelineId ?? ''), { text });
          if (!row) failed.push(`${describe} — 지침을 찾지 못했어요`);
          else ok(`지침 고치기: 「${row.summary}」`, 'guideline', row.id);
        }
      } else if (e.op === 'guideline_toggle') {
        const row = await updateTelecrmAiQuoteGuideline(tenantId, String(e.guidelineId ?? ''), { isActive: e.on === true });
        if (!row) failed.push(`${describe} — 지침을 찾지 못했어요`);
        else ok(`지침 ${row.isActive ? '켜기' : '끄기'}: 「${row.summary}」`, 'guideline', row.id);
      } else if (e.op === 'guideline_delete') {
        const id = String(e.guidelineId ?? '');
        const gone = (await listTelecrmAiQuoteGuidelines(tenantId).catch(() => [])).find((row) => row.id === id);
        if (await deleteTelecrmAiQuoteGuideline(tenantId, id)) ok(describe || `지침 지우기: 「${gone?.summary ?? ''}」`, 'guideline', id);
        else failed.push(`${describe} — 지침을 찾지 못했어요`);
      } else {
        failed.push(`${describe} — 알 수 없는 바꾸기`);
      }
    } catch (err) {
      console.error('[telecrm-ai-quote] edit apply failed', err instanceof Error ? err.message : err);
      failed.push(`${describe} — 저장하지 못했어요`);
    }
  }
  const drafts = Array.isArray(extra?.guidelines) ? extra.guidelines : [];
  if (drafts.length) {
    const brandIds = new Set((await prisma.operatingCompany.findMany({ where: { tenantId }, select: { id: true } })).map((b) => b.id));
    for (const raw of drafts.slice(0, 6)) {
      const row = (raw ?? {}) as Record<string, unknown>;
      const text = String(row.text ?? '').trim().slice(0, 4000);
      const summary = String(row.summary ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);
      const brand = typeof row.operatingCompanyId === 'string' && brandIds.has(row.operatingCompanyId) ? row.operatingCompanyId : null;
      if (!text) {
        failed.push('지침 문장이 비어 있어요.');
        continue;
      }
      try {
        const saved = await createTelecrmAiQuoteGuideline(tenantId, {
          text,
          summary,
          operatingCompanyId: brand,
          createdById: extra?.createdById ?? null,
          createdByName: extra?.createdByName ?? null,
        });
        applied.push(`지침 기억: 「${saved.summary}」`);
        lines.push({ part: 'guideline', key: saved.id, text: saved.summary });
      } catch (err) {
        console.error('[telecrm-ai-quote] guideline apply failed', err instanceof Error ? err.message : err);
        failed.push('지침을 저장하지 못했어요');
      }
    }
  }
  return { applied, failed, lines };
}

export async function getTelecrmAiQuoteStatus(
  tenantId: string,
  operatingCompanyId: string | null,
): Promise<TelecrmAiQuoteModelStatus> {
  const [model, ruleCount, activeRuleCount] = await Promise.all([
    getTelecrmAiQuoteModelStatus(tenantId, operatingCompanyId),
    prisma.telecrmAiQuoteRule.count({ where: { tenantId } }).catch(() => 0),
    prisma.telecrmAiQuoteRule.count({ where: { tenantId, isActive: true } }).catch(() => 0),
  ]);
  return { ...model, ruleCount, activeRuleCount };
}

/** 저장 직전 다시 확인 — 화면에서 온 규칙도 같은 범위·형식으로 */
export async function validateTelecrmAiQuoteRuleSpec(
  tenantId: string,
  raw: unknown,
): Promise<TelecrmAiQuoteRuleSpec | string> {
  if (!raw || typeof raw !== 'object') return '규칙 내용이 비어 있어요.';
  const resolver = await loadTelecrmPropertyChoiceResolver(tenantId);
  const labels = resolver.options.propertyTypes.map((o) => o.label).filter(Boolean);
  return normalizeSpec(raw as Record<string, unknown>, labels);
}

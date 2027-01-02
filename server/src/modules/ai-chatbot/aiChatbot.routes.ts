import { Router, type Request, type Response } from 'express';
import type { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import type { AuthPayload } from '../auth/auth.middleware.js';
import { userHasStaffAdminAccess } from '../auth/staffAdminAccess.service.js';
import { requireTelecrmActorPassword, requireTelecrmTenant } from '../telecrm/telecrm.helpers.js';
import { requireFeature } from '../tenants/requireTenantFeature.js';
import { crmMatchIsBooked, matchRoomsToCrm } from './aiChatbotCrmMatch.js';
import { loadLastBys, loadRoomDigests, type LastBy } from './aiChatbotRoomDigest.js';
import { createTrailingCoalescer } from '../../lib/coalesceTrailing.js';
import { encryptTenantSecret } from '../../lib/tenantSecretCrypto.js';
import { logRoomEvent } from './aiChatbotEvents.js';
import { markRoomFollowupsConsultDone } from '../telecrm/telecrmChatConsultDone.service.js';
import { broadcastJsonToStaff } from '../realtime/realtimeHub.js';
import { notifyStaffAppFcmRefresh } from '../push/staffAppPushNotify.js';
import { createHash, randomUUID } from 'node:crypto';
import { loadTelecrmCustomerLinks } from '../telecrm/telecrmCustomerLinks.service.js';
import { crmQuoteForRoom, roomFactsResolved } from './aiChatbotCrmQuote.js';
import { scheduleCheckForRoom } from './aiChatbotSchedule.js';
import { readLostToOther } from './aiChatbotLostRead.js';
import { draftAreaTeaching, normalizeAreaRuleSpec } from '../telecrm/telecrmAreaResolve.js';
import { createTelecrmAreaRule } from '../telecrm/telecrmAreaResolve.service.js';
import { telecrmPublicLinkOrigin } from '../telecrm/telecrmCustomerLinks.logic.js';
import { PAYBACK_NO_LINK_REASON, telegramBotStopped, telegramHandoff, telegramHasToken, telegramLinkCode, telegramRemindHandoffs, telegramSetOn, telegramSetup, telegramStatus, telegramTest, telegramUnlink } from './aiChatbotTelegram.js';
import { anthropicKey, autoExamplesBlock,
  AFTERCARE_BLOCK, callRequestBlock, inCallHours, pickKnowledgeBlock, buildSystemPrompt, extrasBlockForMessage, setBotUsageSink, type BotExample, callBotModel, listBotModels, parseChatLog, pickTestScene, parseBotReply, sceneFromLiveChat, splitHandoff, toChatMessages, type BotAnswer, type BotTurn } from './aiChatbotEngine.js';
import { AI_CHATBOT_DEFAULT_MODEL, DEFAULT_AI_CHATBOT_BRAND, aiChatbotActiveStage, aiChatbotBrandFor, aiChatbotSharedBrandId, aiChatbotExtraAmountText, applyAiChatbotChanges, maskPhonesInText as maskPhones, sanitizeAiChatbotChanges, type AiChatbotChange, type AiChatbotExtra } from '../../lib/aiChatbot.js';
import {
  AI_CHATBOT_DOC_KINDS,
  maskPhonesInText,
  sanitizeAiChatbotSettings,
  type AiChatbotDocKind,
  type AiChatbotBrandSettings,
  type AiChatbotSettings,
} from '../../lib/aiChatbot.js';

/**
 * AI 상담봇 모듈 — 설정(브랜드별 단계·안내 문구)과 학습 자료.
 * 보기는 텔레CRM 을 쓰는 직원 모두, 바꾸기는 관리자만. (/api/telecrm/ai-chatbot)
 */
const router = Router();

// AI 에 쓴 양을 하루·일 종류·모델별로 더해 둔다(실패해도 답에는 영향 없음)
setBotUsageSink((u) => {
  const day = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
  const where = { tenantId_day_kind_model: { tenantId: u.tag.tenantId, day, kind: u.tag.kind.slice(0, 20), model: u.model.slice(0, 60) } };
  void prisma.aiChatbotUsageDay
    .upsert({
      where,
      create: { ...where.tenantId_day_kind_model, calls: 1, inputTokens: u.input, cacheWrite: u.cacheWrite, cacheRead: u.cacheRead, outputTokens: u.output },
      update: { calls: { increment: 1 }, inputTokens: { increment: u.input }, cacheWrite: { increment: u.cacheWrite }, cacheRead: { increment: u.cacheRead }, outputTokens: { increment: u.output } },
    })
    .catch(() => null);
});

/** AI 에 쓴 양 — 최근 며칠(하루·일 종류별) */
router.get('/usage', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const days = Math.min(31, Math.max(1, Number(req.query.days) || 7));
  const since = new Date(Date.now() + 9 * 3600_000 - (days - 1) * 24 * 3600_000).toISOString().slice(0, 10);
  const rows = await prisma.aiChatbotUsageDay.findMany({
    where: { tenantId, day: { gte: since } },
    orderBy: [{ day: 'desc' }, { kind: 'asc' }],
    select: { day: true, kind: true, model: true, calls: true, inputTokens: true, cacheWrite: true, cacheRead: true, outputTokens: true },
  });
  res.json({ items: rows });
});

// 플랫폼에서 AI 상담봇을 켜 준 업체만 쓴다(텔레CRM 은 이 경로 앞에서 이미 확인).
// 「누가 보냈는지 적어 두기」는 CRM 을 쓰는 직원 누구나 부르므로 예외.
const requireAiChatbot = requireFeature('mod_ai_chatbot');
router.use((req, res, next) => {
  if (req.path === '/sent-log') return next();
  return requireAiChatbot(req, res, next);
});
const KEY = 'aiChatbot';

/**
 * 관제 화면·봇을 돌리는 PC 에 「바뀌었다」고 바로 알린다 (rooms 대화·초안 · outbox 보낼 글)
 * rooms: 바뀐 방들. 화면은 그 방만 다시 읽는다. 어느 방인지 모르면 비워 둔다 → 화면이 목록 전체를 다시 읽는다.
 */
function notifyBot(tenantId: string, what: 'rooms' | 'outbox', rooms?: { channel: string; chatId: string }[]): void {
  broadcastJsonToStaff({ type: 'aibot:changed', what, ...(rooms ? { chats: rooms.map((r) => `${r.channel}:${r.chatId}`) } : {}) }, tenantId);
}
const MAX_BODY = 600_000;

async function isAdmin(user: AuthPayload): Promise<boolean> {
  return user.role === 'ADMIN' || (await userHasStaffAdminAccess(user).catch(() => false));
}
/** 채팅방 안의 일(초안 보내기·버리기·직접 답·맡기·끝내기·사진·문구) — 관리자와 마케터 모두 */
async function canWorkRoom(user: AuthPayload): Promise<boolean> {
  return user.role === 'MARKETER' || (await isAdmin(user));
}
function userOf(req: unknown): AuthPayload {
  return (req as { user: AuthPayload }).user;
}
function parseKind(raw: unknown): AiChatbotDocKind | null {
  return (AI_CHATBOT_DOC_KINDS as readonly string[]).includes(String(raw)) ? (raw as AiChatbotDocKind) : null;
}
/** 통화·채팅 기록은 저장할 때 전화번호를 가린다 */
function cleanBody(kind: AiChatbotDocKind, body: string): string {
  const text = body.replace(/\r\n/g, '\n').replace(/\u0000/g, '').trim().slice(0, MAX_BODY);
  return kind === 'CALL_LOG' || kind === 'CHAT_LOG' ? maskPhonesInText(text) : text;
}

router.get('/settings', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const t = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { config: true } });
  const cfg = (t?.config ?? {}) as Record<string, unknown>;
  res.json({ settings: sanitizeAiChatbotSettings(cfg[KEY]), canEdit: await isAdmin(userOf(req)), canWork: await canWorkRoom(userOf(req)), me: userOf(req).userId ?? null });
});

/** 배운 것(가격·추가·설명)이 바뀌었으면 학습 기록에 남긴다 — 기록을 못 남겨도 저장은 된 것으로 본다 */
async function writeLearnLog(req: Request, tenantId: string, before: AiChatbotSettings | null, settings: AiChatbotSettings, learn: { source?: unknown; instruction?: unknown }): Promise<void> {
  try {
    const source = typeof learn.source === 'string' && learn.source.trim() ? learn.source.trim().slice(0, 30) : '설정 화면';
    const instruction = typeof learn.instruction === 'string' && learn.instruction.trim() ? maskPhones(learn.instruction.trim()).slice(0, 2000) : null;
    const user = userOf(req);
    const me = user.userId ? await prisma.user.findUnique({ where: { id: user.userId }, select: { name: true } }).catch(() => null) : null;
    const old = before as AiChatbotSettings | null;
    for (const [bid, next] of Object.entries(settings.brands)) {
      const lines = learnDiffLines(old?.brands[bid] ?? DEFAULT_AI_CHATBOT_BRAND, next);
      if (!lines.length) continue;
      await prisma.aiChatbotLearnLog.create({
        data: { tenantId, operatingCompanyId: bid, userId: user.userId ?? null, userName: me?.name?.trim().slice(0, 120) || null, source, instruction, lines: lines as unknown as Prisma.InputJsonValue },
      });
    }
  } catch (e) {
    console.error('[ai-chatbot] learn log failed', e instanceof Error ? e.message : e);
  }
}

router.put('/settings', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  if (!(await isAdmin(userOf(req)))) {
    res.status(403).json({ error: 'AI 상담봇 설정은 관리자만 바꿀 수 있어요.' });
    return;
  }
  const settings = sanitizeAiChatbotSettings(req.body?.settings);
  let before: AiChatbotSettings | null = null;
  // 아직 상담 엔진이 없다 — 켜 두어도 고객에게 아무것도 나가지 않는다(단계 값만 저장)
  await prisma.$transaction(async (tx) => {
    const t = await tx.tenant.findUnique({ where: { id: tenantId }, select: { config: true } });
    before = sanitizeAiChatbotSettings(((t?.config ?? {}) as Record<string, unknown>)[KEY]);
    const cfg = { ...((t?.config ?? {}) as Record<string, unknown>), [KEY]: settings };
    await tx.tenant.update({ where: { id: tenantId }, data: { config: cfg as Prisma.InputJsonValue } });
  });
  await writeLearnLog(req, tenantId, before, settings, (req.body?.learn ?? {}) as { source?: unknown; instruction?: unknown });
  // 다른 컴퓨터·다른 창이 옛 설정을 들고 있다가 덮어쓰지 않게 바로 알린다
  broadcastJsonToStaff({ type: 'aibot:settings' }, tenantId);
  res.json({ settings, canEdit: true });
});

/**
 * 말로 가르친 것 적용 — 화면이 들고 있던 설정이 아니라 서버의 「지금 설정」에 바뀔 것만 얹는다.
 * (두 컴퓨터가 같이 열려 있을 때 한쪽의 옛 설정이 다른 쪽에서 가르친 것을 덮어쓰지 않게)
 */
router.post('/teach/apply', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  if (!(await isAdmin(userOf(req)))) {
    res.status(403).json({ error: 'AI 상담봇 설정은 관리자만 바꿀 수 있어요.' });
    return;
  }
  const brandId = typeof req.body?.operatingCompanyId === 'string' ? req.body.operatingCompanyId.trim() : '';
  // 「모든 브랜드에 함께 적용」 — 같은 변경을 넣을 다른 브랜드들(두 브랜드 설정은 멘트만 다르고 규칙은 같다)
  const moreIds = (Array.isArray(req.body?.operatingCompanyIds) ? (req.body.operatingCompanyIds as unknown[]) : [])
    .filter((x): x is string => typeof x === 'string' && /^[0-9a-f-]{8,40}$/i.test(x.trim()))
    .map((x) => x.trim())
    .slice(0, 20);
  const allChanges = sanitizeAiChatbotChanges(req.body?.changes);
  // 면적 해석 규칙은 봇 설정이 아니라 CRM 면적 규칙에 저장한다 — 「모든 브랜드에」면 브랜드 없이(공통)
  const areaRules = allChanges.filter((c): c is Extract<AiChatbotChange, { op: 'area_rule' }> => c.op === 'area_rule');
  const changes = allChanges.filter((c) => c.op !== 'area_rule');
  if (!brandId || !allChanges.length) {
    res.status(400).json({ error: '바꿀 것이 없어요.' });
    return;
  }
  for (const rule of areaRules) {
    const spec = normalizeAreaRuleSpec(rule.spec);
    if (!spec) continue;
    await createTelecrmAreaRule(tenantId, moreIds.length ? null : brandId, spec);
  }
  if (!changes.length) {
    const t = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { config: true } });
    res.json({ settings: sanitizeAiChatbotSettings(((t?.config ?? {}) as Record<string, unknown>)[KEY]), canEdit: true });
    return;
  }
  let before: AiChatbotSettings | null = null;
  let settings: AiChatbotSettings | null = null;
  await prisma.$transaction(async (tx) => {
    const t = await tx.tenant.findUnique({ where: { id: tenantId }, select: { config: true } });
    before = sanitizeAiChatbotSettings(((t?.config ?? {}) as Record<string, unknown>)[KEY]);
    // 다른 브랜드 설정을 따라가는 브랜드면 공통 설정(따라가는 브랜드)에 넣는다. 같은 곳을 두 번 고치지 않는다
    const targets = [...new Set([brandId, ...moreIds].map((id) => aiChatbotSharedBrandId(before as AiChatbotSettings, id)))];
    const primary = before.brands[targets[0]] ?? DEFAULT_AI_CHATBOT_BRAND;
    const brands = { ...before.brands };
    for (const target of targets) {
      const cur = brands[target] ?? DEFAULT_AI_CHATBOT_BRAND;
      // 다른 브랜드에는 그 규칙이 없을 수 있다 — 고치라는 규칙이 없으면 내용(제목·본문)을 같은 id 로 새로 넣는다
      const fitted = changes.map((c) => {
        if (c.op !== 'rule_update' || cur.rules.some((r) => r.id === c.id)) return c;
        const src = primary.rules.find((r) => r.id === c.id);
        const body = c.body ?? src?.body;
        const title = c.title ?? src?.title;
        if (!body || !title) return c;
        return { op: 'rule_add' as const, kind: src?.kind ?? ('quote' as const), title, body, id: c.id, on: c.on ?? src?.on ?? true };
      });
      brands[target] = applyAiChatbotChanges(cur, fitted);
    }
    settings = sanitizeAiChatbotSettings({ ...before, brands });
    await tx.tenant.update({ where: { id: tenantId }, data: { config: { ...((t?.config ?? {}) as Record<string, unknown>), [KEY]: settings } as Prisma.InputJsonValue } });
  });
  if (!settings) {
    res.status(500).json({ error: '저장하지 못했어요.' });
    return;
  }
  await writeLearnLog(req, tenantId, before, settings, (req.body?.learn ?? {}) as { source?: unknown; instruction?: unknown });
  broadcastJsonToStaff({ type: 'aibot:settings' }, tenantId);
  res.json({ settings, canEdit: true });
});

/** 학습 기록 — 가르칠 때마다 무엇이 어떻게 바뀌었는지 (새것부터) */
router.get('/learn-log', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const brandId = typeof req.query.operatingCompanyId === 'string' ? req.query.operatingCompanyId : '';
  const items = await prisma.aiChatbotLearnLog.findMany({
    where: { tenantId, ...(brandId ? { operatingCompanyId: brandId } : {}) },
    orderBy: { createdAt: 'desc' },
    take: 150,
    select: { id: true, userName: true, source: true, instruction: true, lines: true, createdAt: true },
  });
  res.json({ items });
});

type LearnLine = { part: 'price' | 'extra' | 'explain'; key: string; text: string };
const wonText = (n: number) => `${n.toLocaleString('ko-KR')}원`;
/** 배운 것(가격·추가·설명)이 어떻게 바뀌었는지 — 「이전 → 지금」 줄들 */
function learnDiffLines(a: AiChatbotBrandSettings, b: AiChatbotBrandSettings): LearnLine[] {
  const out: LearnLine[] = [];
  const cut = (t: string, n = 160) => (t.length > n ? `${t.slice(0, n)}…` : t);
  // 가격: 페이백, 금액표
  const pb = (p: AiChatbotBrandSettings['pricing']) => (p.payback > 0 ? `${wonText(p.payback)}${p.paybackWhen ? ` (${p.paybackWhen})` : ''}` : '안내하지 않음');
  if (pb(a.pricing) !== pb(b.pricing)) out.push({ part: 'price', key: 'payback', text: `리뷰 페이백: ${pb(a.pricing)} → ${pb(b.pricing)}` });
  const rowKey = (label: string) => `row:${label.replace(/\s+/g, '')}`;
  const oldRows = new Map(a.pricing.rows.map((r) => [rowKey(r.label), r]));
  const newRows = new Map(b.pricing.rows.map((r) => [rowKey(r.label), r]));
  for (const [k, r] of newRows) {
    const o = oldRows.get(k);
    if (!o) out.push({ part: 'price', key: k, text: `견적 금액 새로 넣음: ${r.label} = ${wonText(r.price)}` });
    else if (o.price !== r.price) out.push({ part: 'price', key: k, text: `견적 금액: ${r.label} ${wonText(o.price)} → ${wonText(r.price)}` });
  }
  for (const [k, o] of oldRows) if (!newRows.has(k)) out.push({ part: 'price', key: k, text: `견적 금액에서 뺌: ${o.label} (${wonText(o.price)})` });
  // 추가: 추가 금액
  const ex = (x: AiChatbotExtra) => `${x.when} ${aiChatbotExtraAmountText(x)}${x.ask ? ' · 먼저 여쭙기' : ''}${x.note ? ` · ${x.note}` : ''}${x.on ? '' : ' (꺼짐)'}`;
  const oldEx = new Map(a.pricing.extras.map((x) => [x.id, x]));
  const newEx = new Map(b.pricing.extras.map((x) => [x.id, x]));
  for (const [id, x] of newEx) {
    const o = oldEx.get(id);
    if (!o) out.push({ part: 'extra', key: `extra:${id}`, text: `추가 금액 새로 넣음: ${ex(x)}` });
    else if (ex(o) !== ex(x)) out.push({ part: 'extra', key: `extra:${id}`, text: `추가 금액: ${ex(o)} → ${ex(x)}` });
  }
  for (const [id, o] of oldEx) if (!newEx.has(id)) out.push({ part: 'extra', key: `extra:${id}`, text: `추가 금액에서 뺌: ${ex(o)}` });
  // 설명: 규칙, 가르친 것, 계산 메모
  const oldRules = new Map(a.rules.map((r) => [r.id, r]));
  const newRules = new Map(b.rules.map((r) => [r.id, r]));
  for (const [id, r] of newRules) {
    const o = oldRules.get(id);
    if (!o) out.push({ part: 'explain', key: `rule:${id}`, text: `규칙 새로 넣음: ${r.title} — ${cut(r.body)}` });
    else {
      if (o.title !== r.title || o.body !== r.body) out.push({ part: 'explain', key: `rule:${id}`, text: `규칙 고침: 「${o.title} — ${cut(o.body)}」 → 「${r.title} — ${cut(r.body)}」` });
      if (o.on !== r.on) out.push({ part: 'explain', key: `rule:${id}`, text: `규칙 ${r.on ? '켬' : '끔'}: ${r.title}` });
    }
  }
  for (const [id, o] of oldRules) if (!newRules.has(id)) out.push({ part: 'explain', key: `rule:${id}`, text: `규칙 뺌: ${o.title}` });
  const oldNotes = new Map(a.notes.map((n) => [n.id, n]));
  const newNotes = new Map(b.notes.map((n) => [n.id, n]));
  for (const [id, n] of newNotes) {
    const o = oldNotes.get(id);
    if (!o) out.push({ part: 'explain', key: `note:${id}`, text: `가르친 것 새로 넣음: ${cut(n.text)}` });
    else if (o.text !== n.text) out.push({ part: 'explain', key: `note:${id}`, text: `가르친 것 고침: 「${cut(o.text)}」 → 「${cut(n.text)}」` });
  }
  for (const [id, o] of oldNotes) if (!newNotes.has(id)) out.push({ part: 'explain', key: `note:${id}`, text: `가르친 것 뺌: ${cut(o.text)}` });
  if ((a.pricing.memo ?? '') !== (b.pricing.memo ?? '')) out.push({ part: 'explain', key: 'memo', text: `계산 메모: 「${cut(a.pricing.memo || '(없음)')}」 → 「${cut(b.pricing.memo || '(없음)')}」` });
  return out.slice(0, 60);
}

router.get('/knowledge', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const items = await prisma.aiChatbotKnowledgeDoc.findMany({
    where: { tenantId },
    orderBy: [{ kind: 'asc' }, { title: 'asc' }],
    select: { id: true, kind: true, title: true, sourceName: true, charCount: true, isActive: true, operatingCompanyId: true, updatedAt: true },
  });
  const totalChars = items.reduce((a, d) => a + (d.isActive ? d.charCount : 0), 0);
  res.json({ items, totalChars, canEdit: await isAdmin(userOf(req)) });
});

router.get('/knowledge/:id', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const item = await prisma.aiChatbotKnowledgeDoc.findFirst({ where: { id: req.params.id, tenantId } });
  if (!item) {
    res.status(404).json({ error: '자료를 찾을 수 없어요.' });
    return;
  }
  res.json({ item });
});

/** 자료 여러 개를 한 번에 올린다. 같은 파일 이름(sourceName)은 덮어쓴다. */
router.post('/knowledge', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const user = userOf(req);
  if (!(await isAdmin(user))) {
    res.status(403).json({ error: '학습 자료는 관리자만 올릴 수 있어요.' });
    return;
  }
  const docs = Array.isArray(req.body?.docs) ? (req.body.docs as unknown[]).slice(0, 60) : [];
  let created = 0;
  let updated = 0;
  let skipped = 0;
  for (const raw of docs) {
    const d = (raw ?? {}) as Record<string, unknown>;
    const kind = parseKind(d.kind);
    const title = typeof d.title === 'string' ? d.title.trim().slice(0, 200) : '';
    const bodyRaw = typeof d.body === 'string' ? d.body : '';
    if (!kind || !title || !bodyRaw.trim()) {
      skipped += 1;
      continue;
    }
    const body = cleanBody(kind, bodyRaw);
    const sourceName = typeof d.sourceName === 'string' && d.sourceName.trim() ? d.sourceName.trim().slice(0, 260) : null;
    const operatingCompanyId = typeof d.operatingCompanyId === 'string' && d.operatingCompanyId ? d.operatingCompanyId : null;
    if (operatingCompanyId) {
      const oc = await prisma.operatingCompany.findFirst({ where: { id: operatingCompanyId, tenantId }, select: { id: true } });
      if (!oc) {
        skipped += 1;
        continue;
      }
    }
    const existing = sourceName
      ? await prisma.aiChatbotKnowledgeDoc.findFirst({ where: { tenantId, sourceName }, select: { id: true } })
      : null;
    if (existing) {
      await prisma.aiChatbotKnowledgeDoc.update({
        where: { id: existing.id },
        data: { kind, title, body, charCount: body.length, operatingCompanyId },
      });
      updated += 1;
    } else {
      await prisma.aiChatbotKnowledgeDoc.create({
        data: { tenantId, operatingCompanyId, kind, title, body, sourceName, charCount: body.length, createdById: user.userId },
      });
      created += 1;
    }
  }
  res.json({ created, updated, skipped });
});

router.patch('/knowledge/:id', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  if (!(await isAdmin(userOf(req)))) {
    res.status(403).json({ error: '학습 자료는 관리자만 고칠 수 있어요.' });
    return;
  }
  const cur = await prisma.aiChatbotKnowledgeDoc.findFirst({ where: { id: req.params.id, tenantId } });
  if (!cur) {
    res.status(404).json({ error: '자료를 찾을 수 없어요.' });
    return;
  }
  const b = (req.body ?? {}) as Record<string, unknown>;
  const kind = parseKind(b.kind) ?? (cur.kind as AiChatbotDocKind);
  const data: Prisma.AiChatbotKnowledgeDocUpdateInput = { kind };
  if (typeof b.title === 'string' && b.title.trim()) data.title = b.title.trim().slice(0, 200);
  if (typeof b.body === 'string' && b.body.trim()) {
    const body = cleanBody(kind, b.body);
    data.body = body;
    data.charCount = body.length;
  }
  if (typeof b.isActive === 'boolean') data.isActive = b.isActive;
  // 브랜드: null(공통) 또는 이 업체의 브랜드 id — 공통 자료는 모든 브랜드 봇이, 브랜드 자료는 그 브랜드(와 따라가는 브랜드) 봇만 쓴다
  if ('operatingCompanyId' in b) {
    const ocId = typeof b.operatingCompanyId === 'string' && b.operatingCompanyId ? b.operatingCompanyId : null;
    if (ocId) {
      const oc = await prisma.operatingCompany.findFirst({ where: { id: ocId, tenantId }, select: { id: true } });
      if (!oc) {
        res.status(400).json({ error: '브랜드를 찾을 수 없어요.' });
        return;
      }
      data.operatingCompany = { connect: { id: ocId } };
    } else {
      data.operatingCompany = { disconnect: true };
    }
  }
  const item = await prisma.aiChatbotKnowledgeDoc.update({ where: { id: cur.id }, data });
  res.json({ item });
});

router.delete('/knowledge/:id', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  if (!(await isAdmin(userOf(req)))) {
    res.status(403).json({ error: '학습 자료는 관리자만 지울 수 있어요.' });
    return;
  }
  const r = await prisma.aiChatbotKnowledgeDoc.deleteMany({ where: { id: req.params.id, tenantId } });
  res.json({ ok: r.count > 0 });
});

// ───────────── 모델 비교 시험 ─────────────
const MODEL_ID = /^[A-Za-z0-9._:-]{2,80}$/;

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** 시험 화면에 보낼 모양 — 투표가 끝나기 전에는 어느 모델인지 알려 주지 않는다 */
function compareItemView(it: {
  id: string;
  context: unknown;
  customerMessage: string;
  humanReply: string;
  answerA: unknown;
  answerB: unknown;
  firstShown: string;
  vote: string | null;
}) {
  const a = (it.answerA ?? null) as BotAnswer | null;
  const b = (it.answerB ?? null) as BotAnswer | null;
  const first = it.firstShown === 'b' ? b : a;
  const second = it.firstShown === 'b' ? a : b;
  const show = (x: BotAnswer | null) => {
    if (!x) return null;
    const sp = splitHandoff(x.text ?? '');
    const body = sp.text.replace(/^\s*\[서식\s*[:：]\s*([^\]]{1,60})\]\s*$/gm, '(서식 「$1」 보냄)');
    return { text: sp.handoffReason ? `(사람에게 넘김: ${sp.handoffReason})\n${body}` : body, error: x.error ?? null };
  };
  // 화면의 「가」「나」로 바꾼 투표 값
  const vote = it.vote === 'a' || it.vote === 'b' ? ((it.vote === 'a') === (it.firstShown !== 'b') ? 'first' : 'second') : it.vote;
  return {
    id: it.id,
    context: it.context,
    customerMessage: it.customerMessage,
    humanReply: it.vote ? it.humanReply : null,
    first: show(first),
    second: show(second),
    ready: Boolean(a && b),
    vote,
  };
}

router.get('/compare/models', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  res.json(await listBotModels());
});

/** 가장 최근 시험 묶음 */
router.get('/compare', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const last = await prisma.aiChatbotCompareItem.findFirst({ where: { tenantId }, orderBy: { createdAt: 'desc' }, select: { runId: true } });
  if (!last) {
    res.json({ run: null, canEdit: await isAdmin(userOf(req)) });
    return;
  }
  const items = await prisma.aiChatbotCompareItem.findMany({ where: { tenantId, runId: last.runId }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });
  const voted = items.filter((i) => i.vote);
  const done = items.length > 0 && voted.length === items.length;
  const sum = (key: 'answerA' | 'answerB') => {
    const xs = items.map((i) => i[key] as BotAnswer | null).filter((x): x is BotAnswer => Boolean(x && !x.error));
    const n = xs.length || 1;
    return { answered: xs.length, avgMs: Math.round(xs.reduce((s, x) => s + x.ms, 0) / n), inTok: xs.reduce((s, x) => s + x.inTok, 0), outTok: xs.reduce((s, x) => s + x.outTok, 0) };
  };
  res.json({
    canEdit: await isAdmin(userOf(req)),
    run: {
      runId: last.runId,
      total: items.length,
      ready: items.filter((i) => i.answerA && i.answerB).length,
      voted: voted.length,
      items: items.map(compareItemView),
      // 이름은 투표가 모두 끝난 뒤에만 알려 준다
      result: done
        ? {
            modelA: items[0].modelA,
            modelB: items[0].modelB,
            winsA: items.filter((i) => i.vote === 'a').length,
            winsB: items.filter((i) => i.vote === 'b').length,
            tie: items.filter((i) => i.vote === 'tie').length,
            none: items.filter((i) => i.vote === 'none').length,
            a: sum('answerA'),
            b: sum('answerB'),
          }
        : null,
    },
  });
});

/** 새 시험 만들기 — 숨고 채팅 기록에서 장면을 고른다(답은 아직 안 씀) */
router.post('/compare', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  if (!(await isAdmin(userOf(req)))) {
    res.status(403).json({ error: '모델 비교는 관리자만 시작할 수 있어요.' });
    return;
  }
  const modelA = String(req.body?.modelA ?? '').trim();
  const modelB = String(req.body?.modelB ?? '').trim();
  if (!MODEL_ID.test(modelA) || !MODEL_ID.test(modelB) || modelA === modelB) {
    res.status(400).json({ error: '비교할 모델 두 개를 골라 주세요.' });
    return;
  }
  const count = Math.min(60, Math.max(5, Number(req.body?.count) || 40));
  const brandId = typeof req.body?.operatingCompanyId === 'string' && req.body.operatingCompanyId ? req.body.operatingCompanyId : null;
  const docs = await prisma.aiChatbotKnowledgeDoc.findMany({
    where: { tenantId, kind: 'CHAT_LOG', isActive: true, ...(brandId ? { OR: [{ operatingCompanyId: brandId }, { operatingCompanyId: null }] } : {}) },
    select: { id: true, body: true },
    take: 3000,
  });
  const scenes: { docId: string; context: BotTurn[]; customerMessage: string; humanReply: string }[] = [];
  for (const d of shuffle(docs)) {
    const scene = pickTestScene(parseChatLog(d.body));
    if (!scene || !scene.humanReply) continue;
    scenes.push({ docId: d.id, ...scene });
    if (scenes.length >= count) break;
  }
  if (scenes.length < 5) {
    res.status(400).json({ error: `시험에 쓸 대화가 부족해요(${scenes.length}개). 숨고 대화를 더 가져와 주세요.` });
    return;
  }
  const runId = `r${Date.now().toString(36)}`;
  await prisma.aiChatbotCompareItem.createMany({
    data: scenes.map((sc) => ({
      tenantId,
      runId,
      operatingCompanyId: brandId,
      docId: sc.docId,
      context: sc.context as unknown as Prisma.InputJsonValue,
      customerMessage: sc.customerMessage,
      humanReply: sc.humanReply,
      modelA,
      modelB,
      firstShown: Math.random() < 0.5 ? 'a' : 'b',
    })),
  });
  res.json({ runId, total: scenes.length });
});

/** 한 장면의 답을 두 모델에게 쓰게 한다 (화면이 하나씩 부른다) */
router.post('/compare/:id/generate', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  if (!(await isAdmin(userOf(req)))) {
    res.status(403).json({ error: '관리자만 할 수 있어요.' });
    return;
  }
  const it = await prisma.aiChatbotCompareItem.findFirst({ where: { id: req.params.id, tenantId } });
  if (!it) {
    res.status(404).json({ error: '시험 항목을 찾지 못했어요.' });
    return;
  }
  const good = (x: unknown) => Boolean(x && !(x as BotAnswer).error && (x as BotAnswer).text);
  const okA = good(it.answerA);
  const okB = good(it.answerB);
  if (okA && okB) {
    res.json({ ok: true, skipped: true });
    return;
  }
  const { system, extra } = await loadBotSetup(tenantId, it.operatingCompanyId, it.customerMessage);
  const messages = toChatMessages(it.context as unknown as BotTurn[], it.customerMessage);
  const tag = { tenantId, kind: 'compare' };
  const [a, b] = await Promise.all([
    okA ? Promise.resolve(it.answerA as unknown as BotAnswer) : callBotModel({ model: it.modelA, system, systemExtra: extra, messages, tag }),
    okB ? Promise.resolve(it.answerB as unknown as BotAnswer) : callBotModel({ model: it.modelB, system, systemExtra: extra, messages, tag }),
  ]);
  await prisma.aiChatbotCompareItem.update({ where: { id: it.id }, data: { answerA: a as unknown as Prisma.InputJsonValue, answerB: b as unknown as Prisma.InputJsonValue } });
  res.json({ ok: !a.error && !b.error, errorA: a.error ?? null, errorB: b.error ?? null });
});

/** 시험 묶음 지우기 (잘못 만든 시험) */
router.delete('/compare/run/:runId', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  if (!(await isAdmin(userOf(req)))) {
    res.status(403).json({ error: '관리자만 할 수 있어요.' });
    return;
  }
  const r = await prisma.aiChatbotCompareItem.deleteMany({ where: { tenantId, runId: String(req.params.runId) } });
  res.json({ deleted: r.count });
});

router.post('/compare/:id/vote', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const user = userOf(req);
  if (!(await isAdmin(user))) {
    res.status(403).json({ error: '관리자만 할 수 있어요.' });
    return;
  }
  const pick = String(req.body?.pick ?? '');
  if (!['first', 'second', 'tie', 'none'].includes(pick)) {
    res.status(400).json({ error: '고른 답이 올바르지 않아요.' });
    return;
  }
  const it = await prisma.aiChatbotCompareItem.findFirst({ where: { id: req.params.id, tenantId } });
  if (!it || !it.answerA || !it.answerB) {
    res.status(404).json({ error: '아직 답이 준비되지 않았어요.' });
    return;
  }
  const firstIs = it.firstShown === 'b' ? 'b' : 'a';
  const vote = pick === 'first' ? firstIs : pick === 'second' ? (firstIs === 'a' ? 'b' : 'a') : pick;
  const saved = await prisma.aiChatbotCompareItem.update({ where: { id: it.id }, data: { vote, votedById: user.userId ?? null, votedAt: new Date() } });
  res.json({ item: compareItemView(saved) });
});


// ───────────── 봇 엔진: 지침 만들기 (시험·연습·초안이 함께 쓴다) ─────────────
/**
 * 상담사가 실제로 보낸 답 모음 — 봇 초안 대신 직접 답한 것(PASSED)과 초안을 고쳐서 보낸 것(SENT). 「배우지 않기」(skip)·검토한 것은 뺀다.
 * 답은 초안 기록에 그대로 남아 쌓인다(지우지 않는다). 초안을 쓸 때마다 다시 읽지 않게 1분 동안 기억해 둔다.
 */
type HumanAnswer = { customer: string; answer: string; grams: string[] };
const HUMAN_POOL_MAX = 3000;
const humanPools = new Map<string, { at: number; list: HumanAnswer[] }>();
const gramsOf = (text: string): string[] => {
  const t = text.replace(/[^0-9A-Za-z가-힣]/g, '');
  const out = new Set<string>();
  for (let i = 0; i + 1 < t.length && out.size < 400; i++) out.add(t.slice(i, i + 2));
  return [...out];
};
async function humanAnswerPool(tenantId: string, brandId: string | null, alsoBrandId?: string | null): Promise<HumanAnswer[]> {
  const key = `${tenantId}|${brandId ?? ''}|${alsoBrandId ?? ''}`;
  const hit = humanPools.get(key);
  if (hit && Date.now() - hit.at < 60_000) return hit.list;
  const rows = await prisma.aiChatbotDraft.findMany({
    where: { tenantId, review: null, status: { in: ['PASSED', 'SENT'] }, ...(brandId ? { OR: [{ operatingCompanyId: { in: [brandId, ...(alsoBrandId ? [alsoBrandId] : [])] } }, { operatingCompanyId: null }] } : {}) },
    orderBy: { createdAt: 'desc' },
    take: HUMAN_POOL_MAX,
    select: { status: true, customerMessage: true, draftText: true, finalText: true, humanReply: true },
  });
  const list: HumanAnswer[] = [];
  const seen = new Set<string>();
  for (const d of rows) {
    const answer = (d.status === 'PASSED' ? d.humanReply : d.finalText && d.finalText.trim() !== d.draftText.trim() ? d.finalText : '') ?? '';
    // 사진·서식만 보낸 것, 너무 짧은 맞장구는 본보기로 쓰지 않는다
    const plain = answer.replace(/\[(사진|견적서)[^\]]*\]/g, '').trim();
    if (plain.length < 15 || !d.customerMessage.trim() || d.customerMessage.startsWith('(고객 답 없음')) continue;
    const k = squash(plain).slice(0, 80);
    if (seen.has(k)) continue;
    seen.add(k);
    list.push({ customer: d.customerMessage, answer: plain.slice(0, 1200), grams: gramsOf(d.customerMessage) });
  }
  humanPools.set(key, { at: Date.now(), list });
  return list;
}
/** 지금 고객 말과 비슷한 답 24개 + 가장 최근 답 6개(겹치면 채워 넣는다). 물을 말이 없으면 최근 30개 */
function pickHumanExamples(pool: HumanAnswer[], query: string, similar = 24, total = 30): HumanAnswer[] {
  if (pool.length <= total) return pool;
  const q = gramsOf(query);
  if (!q.length) return pool.slice(0, total);
  // 드문 글자 조각일수록 무겁게 — 「안녕하세요」 같은 흔한 말로 뽑히지 않게
  const df = new Map<string, number>();
  for (const e of pool) for (const g of e.grams) df.set(g, (df.get(g) ?? 0) + 1);
  const w = (g: string) => Math.log(1 + pool.length / (1 + (df.get(g) ?? 0)));
  const qs = new Set(q);
  const scored = pool.map((e, i) => {
    let hit = 0;
    let all = 0;
    for (const g of e.grams) {
      const x = w(g);
      all += x;
      if (qs.has(g)) hit += x;
    }
    return { i, score: all > 0 ? hit / Math.sqrt(all) : 0 };
  });
  const top = scored
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, similar)
    .map((x) => x.i);
  const picked = new Set(top);
  for (let i = 0; i < pool.length && picked.size < total; i++) picked.add(i);
  return [...picked].sort((a, b) => a - b).map((i) => pool[i]);
}

/**
 * 본보기 옮기기(스테이징 → 운영) — 관리자가 「좋아요·고쳐 줌」으로 남긴 답과 상담사가 직접 보낸 답.
 * 봇이 본보기로 배우는 재료라 서버를 옮길 때 같이 옮긴다. 옮겨 온 것은 chatId=import 로 둬서 보내기·대화 기록에 섞이지 않는다.
 */
const IMPORT_CHAT_ID = 'import';
router.get('/examples/export', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  if (!(await isAdmin(userOf(req)))) {
    res.status(403).json({ error: '관리자만 할 수 있어요.' });
    return;
  }
  const rows = await prisma.aiChatbotDraft.findMany({
    where: { tenantId, OR: [{ review: { in: ['good', 'fixed'] } }, { review: null, status: { in: ['PASSED', 'SENT'] } }] },
    orderBy: { createdAt: 'desc' },
    take: 4000,
    select: { operatingCompanyId: true, channel: true, customerLabel: true, customerMessage: true, draftText: true, finalText: true, humanReply: true, status: true, review: true, reviewText: true, reviewNote: true, model: true, createdAt: true, reviewedAt: true },
  });
  res.json({ items: rows });
});
router.post('/examples/import', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  if (!(await isAdmin(userOf(req)))) {
    res.status(403).json({ error: '관리자만 할 수 있어요.' });
    return;
  }
  const rows = Array.isArray(req.body?.items) ? (req.body.items as Record<string, unknown>[]).slice(0, 500) : [];
  const ocs = new Set((await prisma.operatingCompany.findMany({ where: { tenantId }, select: { id: true } })).map((o) => o.id));
  const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : null);
  let created = 0;
  let skipped = 0;
  for (const r of rows) {
    const customerMessage = str(r.customerMessage, 20000) ?? '';
    const draftText = str(r.draftText, 20000) ?? '';
    const status = ['PASSED', 'SENT'].includes(String(r.status)) ? String(r.status) : 'SENT';
    const review = ['good', 'fixed'].includes(String(r.review)) ? String(r.review) : null;
    if (!customerMessage.trim()) {
      skipped += 1;
      continue;
    }
    const oc = typeof r.operatingCompanyId === 'string' && ocs.has(r.operatingCompanyId) ? r.operatingCompanyId : null;
    const channel = r.channel === 'miso' ? 'miso' : 'soomgo';
    const messageKey = createHash('sha256').update([oc, channel, customerMessage, draftText, r.finalText, r.humanReply, r.reviewText, String(r.createdAt)].join('|')).digest('hex').slice(0, 64);
    const at = typeof r.createdAt === 'string' && !Number.isNaN(Date.parse(r.createdAt)) ? new Date(r.createdAt) : new Date();
    try {
      await prisma.aiChatbotDraft.create({
        data: {
          tenantId,
          operatingCompanyId: oc,
          channel,
          chatId: IMPORT_CHAT_ID,
          customerLabel: str(r.customerLabel, 40) ?? '고객',
          customerMessage,
          messageKey,
          context: [],
          draftText,
          model: str(r.model, 80) ?? 'import',
          status,
          finalText: str(r.finalText, 20000),
          humanReply: str(r.humanReply, 20000),
          review,
          reviewText: str(r.reviewText, 20000),
          reviewNote: str(r.reviewNote, 300),
          reviewedAt: review && typeof r.reviewedAt === 'string' && !Number.isNaN(Date.parse(r.reviewedAt)) ? new Date(r.reviewedAt) : review ? at : null,
          createdAt: at,
        },
      });
      created += 1;
    } catch {
      skipped += 1; // 이미 옮긴 것(같은 열쇠)
    }
  }
  humanPools.clear();
  res.json({ created, skipped });
});

/** 상담사 답이 몇 건 쌓였는지 — 학습 내용 화면에 보여 준다 */
router.get('/examples/stats', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const brandId = typeof req.query.operatingCompanyId === 'string' && req.query.operatingCompanyId ? req.query.operatingCompanyId : null;
  const pool = await humanAnswerPool(tenantId, brandId);
  res.json({ human: pool.length, max: HUMAN_POOL_MAX, perDraft: 30 });
});

async function loadBotSetup(tenantId: string, brandId: string | null, query?: string) {
  const t = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { config: true } });
  const settings = sanitizeAiChatbotSettings(((t?.config ?? {}) as Record<string, unknown>)[KEY]);
  // 다른 브랜드 설정을 따라가면 그 브랜드 설정·학습 자료·본보기도 같이 쓴다
  const brand = brandId ? aiChatbotBrandFor(settings, brandId) : DEFAULT_AI_CHATBOT_BRAND;
  const followId = brandId && brand.follow && brand.follow !== brandId ? brand.follow : null;
  const brandIn = brandId ? { OR: [{ operatingCompanyId: { in: [brandId, ...(followId ? [followId] : [])] } }, { operatingCompanyId: null }] } : {};
  const oc = brandId ? await prisma.operatingCompany.findFirst({ where: { id: brandId, tenantId }, select: { name: true } }) : null;
  const knowledge = await prisma.aiChatbotKnowledgeDoc.findMany({
    // 학습 자료는 따라가기와 상관없이 「공통 + 이 브랜드 전용」만 — 다른 브랜드 전용 자료(그쪽 장점·계좌 등)가 섞이지 않게
    where: { tenantId, isActive: true, kind: { in: ['PRICE', 'PRINCIPLE', 'CARD', 'MANUAL'] }, ...(brandId ? { OR: [{ operatingCompanyId: brandId }, { operatingCompanyId: null }] } : {}) },
    select: { kind: true, title: true, body: true },
    orderBy: { updatedAt: 'desc' },
    take: 40,
  });
  // 관리자가 초안을 보고 「좋아요」 또는 고쳐 준 답 — 새것부터 본보기로 넣는다
  const reviewed = await prisma.aiChatbotDraft.findMany({
    where: { tenantId, review: { in: ['good', 'fixed'] }, ...brandIn },
    orderBy: { reviewedAt: 'desc' },
    take: 40,
    select: { customerMessage: true, draftText: true, finalText: true, review: true, reviewText: true, reviewNote: true },
  });
  const examples: BotExample[] = reviewed
    .map((d) =>
      d.review === 'fixed'
        ? { customer: d.customerMessage, answer: d.reviewText ?? '', avoid: d.draftText, note: d.reviewNote }
        : { customer: d.customerMessage, answer: d.draftText },
    )
    .filter((e) => e.customer.trim() && e.answer.trim() && !e.customer.startsWith('(고객 답 없음'));
  // 상담사가 실제로 보낸 답 — 자동으로 배운다. 쌓인 답 전체에서 지금 고객 말과 가장 비슷한 것을 골라 본보기로 넣는다
  for (const e of pickHumanExamples(await humanAnswerPool(tenantId, brandId, followId), query ?? '')) examples.push({ customer: e.customer, answer: e.answer, auto: true });
  // system 은 매번 같은 큰 지침(1시간 기억), extra 는 고객 말마다 고른 상담사 답 본보기(기억하지 않음)
  return {
    settings,
    brand,
    system: buildSystemPrompt({ brandName: oc?.name ?? '우리 업체', brand, knowledge, examples }),
    extra: [autoExamplesBlock(examples.filter((e) => e.auto)), pickKnowledgeBlock(knowledge, query ?? '')].filter(Boolean).join('\n\n'),
    knowledge,
  };
}
function cleanTurns(raw: unknown, max = 80): BotTurn[] {
  if (!Array.isArray(raw)) return [];
  const out: BotTurn[] = [];
  for (const x of raw.slice(-max)) {
    const o = (x ?? {}) as { from?: unknown; text?: unknown };
    const from = o.from === 'c' || o.from === 'p' || o.from === 's' ? o.from : null;
    const text = typeof o.text === 'string' ? maskPhones(o.text).slice(0, 3000) : '';
    if (from && text.trim()) out.push({ from, text });
  }
  return out;
}

/** 관제 화면에 보일 대화 — 우리 직원이 보는 것이라 이름·연락처를 가리지 않는다(AI 에게 보낼 때만 가린다) */
function displayTurns(raw: unknown, max = 60): BotTurn[] {
  if (!Array.isArray(raw)) return [];
  const out: BotTurn[] = [];
  for (const x of raw.slice(-max)) {
    const o = (x ?? {}) as { from?: unknown; text?: unknown; images?: unknown; ts?: unknown };
    const from = o.from === 'c' || o.from === 'p' ? o.from : null;
    const text = typeof o.text === 'string' ? o.text.slice(0, 3000) : '';
    if (!from || !text.trim()) continue;
    const images = turnImages(o.images);
    // 보낸 시각 — 숨고 창·미소에서 읽은 것(2000년 이후, 앞으로 하루 안쪽만 믿는다)
    const ts = typeof o.ts === 'number' && Number.isFinite(o.ts) && o.ts > 946_684_800_000 && o.ts < Date.now() + 86_400_000 ? Math.round(o.ts) : undefined;
    out.push({ from, text, ...(images.length ? { images } : {}), ...(ts != null ? { ts } : {}) });
  }
  return out;
}

/** 대화에 실린 사진 주소 — 화면에 보여 주기만 한다(AI 에게는 보내지 않는다) */
function turnImages(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const u of raw) {
    if (typeof u === 'string' && u.length <= 600 && /^https:\/\/[a-z0-9.-]+\//i.test(u) && !/[\s"'<>]/.test(u)) out.push(u);
    if (out.length >= 10) break;
  }
  return out;
}

/** 입금 알림 내역에서 입금자명으로 찾는다 (최근 7일) — 봇에게 돌려줄 한 줄과 화면에 보일 메모 */
async function lookupDeposit(tenantId: string, brandId: string | null, nameRaw: string): Promise<{ found: boolean; forBot: string; note: string }> {
  const name = nameRaw.replace(/\s+/g, '').slice(0, 20);
  if (name.length < 2) return { found: false, forBot: '[시스템] 입금 확인 결과: 확인 안 됨 (입금자명이 너무 짧음)', note: `입금 확인: 「${nameRaw}」 — 이름이 너무 짧아 찾지 않았어요` };
  const rows = await prisma.bankDeposit.findMany({
    where: {
      tenantId,
      status: { not: 'CANCELLED' },
      depositedAt: { gte: new Date(Date.now() - 7 * 24 * 3600 * 1000) },
      depositorName: { contains: name },
      ...(brandId ? { OR: [{ operatingCompanyId: brandId }, { operatingCompanyId: null }] } : {}),
    },
    orderBy: { depositedAt: 'desc' },
    take: 3,
    select: { amountWon: true, depositedAt: true, depositorName: true, linkedInquiryId: true },
  });
  if (!rows.length) return { found: false, forBot: `[시스템] 입금 확인 결과: 확인 안 됨 (입금자명 「${name}」으로 최근 7일 입금 내역이 없음)`, note: `입금 확인: 「${name}」 — 최근 7일 내역에 없어요` };
  const r = rows[0];
  const when = new Date(r.depositedAt.getTime() + 9 * 3600 * 1000).toISOString().slice(5, 16).replace('T', ' ');
  const won = r.amountWon.toLocaleString('ko-KR');
  const used = r.linkedInquiryId ? ' — 이미 다른 접수에 연결된 입금이니 사람이 확인해야 함' : '';
  return {
    found: true,
    forBot: `[시스템] 입금 확인 결과: 확인됨 (입금자명 「${r.depositorName}」, ${won}원, ${when} 입금${used})`,
    note: `입금 확인: 「${r.depositorName}」 ${won}원 · ${when}${r.linkedInquiryId ? ' · 이미 다른 접수에 연결된 입금' : ''}${rows.length > 1 ? ` · 같은 이름 입금 ${rows.length}건` : ''}`,
  };
}

/** 답을 쓴다 — 봇이 입금 확인을 청하면 내역을 찾아 알려 주고 한 번 더 쓰게 한다 */
async function writeBotReply(args: { tenantId: string; brandId: string | null; model: string; system: string; systemExtra?: string; kind?: string; brand: Parameters<typeof parseBotReply>[1]; context: BotTurn[]; customerMessage: string; systemNote?: string }) {
  const messages = toChatMessages(args.context, args.customerMessage);
  // 시스템 알림은 고객 말 뒤에 같은 차례로 붙인다(고객이 한 말이 아니라는 표시와 함께)
  if (args.systemNote) messages[messages.length - 1].content += `\n\n${args.systemNote}\n(위 [시스템] 줄은 시스템이 알려 준 것이고 고객의 말이 아니다.)`;
  const tag = { tenantId: args.tenantId, kind: args.kind ?? 'draft' };
  let ans = await callBotModel({ model: args.model, system: args.system, systemExtra: args.systemExtra, messages, tag });
  if (ans.error || !ans.text) return { error: ans.error ?? '빈 답', ms: ans.ms };
  let parsed = parseBotReply(ans.text, args.brand);
  let note: string | null = null;
  if (parsed.depositQuery) {
    const dep = await lookupDeposit(args.tenantId, args.brandId, parsed.depositQuery);
    note = dep.note;
    const ms1 = ans.ms;
    ans = await callBotModel({
      model: args.model,
      system: args.system,
      systemExtra: args.systemExtra,
      tag,
      messages: [...messages, { role: 'assistant', content: `[입금확인: ${parsed.depositQuery}]` }, { role: 'user', content: `${dep.forBot}\n(위 줄은 시스템이 알려 준 것이고 고객의 말이 아니다. 이 결과에 맞춰 고객의 마지막 말에 답장을 쓴다.)` }],
    });
    if (ans.error || !ans.text) return { error: ans.error ?? '빈 답', ms: ms1 + ans.ms };
    parsed = { ...parseBotReply(ans.text, args.brand), depositQuery: null };
    // 확인이 안 됐는데 발주서를 내려고 하면 막는다
    if (!dep.found) parsed.order = null;
    ans.ms += ms1;
  }
  return { ...parsed, note, ms: ans.ms };
}

/** 대화에서 고객이 적은 휴대폰 번호(가리기 전)를 찾는다 — AI 에게는 보내지 않고 발주서에만 쓴다 */
function customerPhoneFromRaw(raw: unknown): string | null {
  if (!Array.isArray(raw)) return null;
  let found: string | null = null;
  for (const x of raw) {
    const o = (x ?? {}) as { from?: unknown; text?: unknown };
    if (o.from !== 'c' || typeof o.text !== 'string') continue;
    const m = o.text.match(/01[016789][\s.-]?\d{3,4}[\s.-]?\d{4}/g);
    if (m) found = m[m.length - 1].replace(/\D/g, '');
  }
  return found;
}

/** 연습 대화 — 고객인 척 물어보고 봇의 답을 본다 (저장하지 않고, 고객에게 나가지 않는다) */
router.post('/practice', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  if (!(await isAdmin(userOf(req)))) {
    res.status(403).json({ error: '관리자만 할 수 있어요.' });
    return;
  }
  const brandId = typeof req.body?.operatingCompanyId === 'string' && req.body.operatingCompanyId ? req.body.operatingCompanyId : null;
  const scene = sceneFromLiveChat(cleanTurns(req.body?.messages));
  if (!scene) {
    res.status(400).json({ error: '고객 말을 먼저 적어 주세요.' });
    return;
  }
  const { settings, brand, system, extra } = await loadBotSetup(tenantId, brandId, scene.customerMessage);
  const out = await writeBotReply({ tenantId, brandId, model: settings.model, system, systemExtra: extra, kind: 'practice', brand, context: scene.context, customerMessage: scene.customerMessage });
  if ('error' in out) {
    res.status(502).json({ error: `답을 쓰지 못했어요 — ${out.error}` });
    return;
  }
  res.json({ ...out, hasPhone: Boolean(customerPhoneFromRaw(req.body?.messages)), model: settings.model });
});

// ───────────── 보낸 사람 기록 ─────────────
/** CRM 숨고 창으로 보낸 글을 적어 둔다 — 텔레CRM 을 쓰는 직원 누구나 (자기 이름으로) */
router.post('/sent-log', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const chatId = String(req.body?.chatId ?? '').trim();
  const channel = req.body?.channel === 'miso' ? 'miso' : 'soomgo';
  const texts = (Array.isArray(req.body?.texts) ? (req.body.texts as unknown[]) : []).filter((t): t is string => typeof t === 'string' && Boolean(t.trim())).slice(0, 12);
  if (!/^\d{1,30}$/.test(chatId) || !texts.length) {
    res.status(400).json({ error: '적어 둘 내용이 없어요.' });
    return;
  }
  await logSent(tenantId, channel, chatId, userOf(req).userId, texts.map((t) => ({ kind: /^\(사진 \d+장\)$/.test(t) ? ('photo' as const) : ('crm' as const), text: t })));
  res.json({ ok: true });
});

// ───────────── 말로 가르치기 ─────────────
/** 관리자가 말로 시키면 「이렇게 바꿀게요」 목록을 돌려준다. 저장은 화면에서 「적용」을 눌러야 된다. */
router.post('/teach', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  if (!(await isAdmin(userOf(req)))) {
    res.status(403).json({ error: '관리자만 할 수 있어요.' });
    return;
  }
  const brandId = typeof req.body?.operatingCompanyId === 'string' && req.body.operatingCompanyId ? req.body.operatingCompanyId : null;
  const msgs: { role: 'user' | 'assistant'; content: string }[] = [];
  for (const m of (Array.isArray(req.body?.messages) ? req.body.messages : []).slice(-20)) {
    const role = m?.role === 'assistant' ? 'assistant' : m?.role === 'user' ? 'user' : null;
    const content = typeof m?.text === 'string' ? maskPhones(m.text).trim().slice(0, 4000) : '';
    if (!role || !content) continue;
    const last = msgs[msgs.length - 1];
    if (last && last.role === role) last.content += `\n${content}`;
    else msgs.push({ role, content });
  }
  while (msgs.length && msgs[0].role !== 'user') msgs.shift();
  if (!msgs.length || msgs[msgs.length - 1].role !== 'user') {
    res.status(400).json({ error: '시킬 말을 적어 주세요.' });
    return;
  }
  // 대화방에서 「앞으로도 이렇게」로 넘어온 것 — 고객 말·고치기 전/후 초안을 같이 줘서 규칙이 너무 넓게 잡히지 않게
  const rc = req.body?.roomContext && typeof req.body.roomContext === 'object' ? (req.body.roomContext as Record<string, unknown>) : null;
  const rcText = (k: string) => (rc && typeof rc[k] === 'string' ? maskPhones(String(rc[k])).trim().slice(0, 1500) : '');
  if (rc && rcText('instruction')) {
    const ctx = [
      '[대화방에서 가르침] 관리자가 한 고객 방에서 초안을 보고 고친 뒤 「앞으로도 이렇게」를 눌렀다. 아래 상황에서 나온 가르침이니, 규칙은 이 상황(같은 종류의 답)에 맞게 좁혀서 잡고 모든 답에 적용되는 넓은 규칙으로 만들지 않는다.',
      rcText('customerMessage') ? `- 고객 마지막 말: 「${rcText('customerMessage')}」` : '',
      `- 관리자 지시: 「${rcText('instruction')}」`,
      rcText('before') ? `- 고치기 전 초안:\n${rcText('before')}` : '',
      rcText('after') ? `- 고친 뒤 초안(관리자가 원하는 모양):\n${rcText('after')}` : '',
    ].filter(Boolean).join('\n');
    msgs[msgs.length - 1].content = `${ctx}\n\n${msgs[msgs.length - 1].content}`;
  }
  const { settings, brand, knowledge } = await loadBotSetup(tenantId, brandId);
  const kst = new Date(Date.now() + 9 * 3600 * 1000);
  // 학습 자료 — 제목은 늘 보여 주고, 관리자가 제목을 말한 자료는 내용까지 넣는다(「교본에 ○○ 확인해 봐」)
  const squashName = (t: string) => t.replace(/[\s_\-·.]/g, '').toLowerCase();
  const lastAsk = squashName(msgs.filter((m) => m.role === 'user').map((m) => m.content).join(' '));
  const namedDocs = knowledge.filter((d) => {
    const full = squashName(d.title);
    const core = squashName(d.title.replace(/_?v\d+.*$/i, ''));
    return (full.length >= 4 && lastAsk.includes(full)) || (core.length >= 4 && lastAsk.includes(core));
  });
  const KIND_KO: Record<string, string> = { PRICE: '견적 기준', PRINCIPLE: '상담 원칙', CARD: '대응 카드', MANUAL: '교본' };
  const today = kst.toISOString().slice(0, 10);
  const dow = ['일', '월', '화', '수', '목', '금', '토'][kst.getUTCDay()];
  const won = (n: number) => `${n.toLocaleString('ko-KR')}원`;
  const now = [
    '### 규칙 (id · 종류 · 켜짐 · 제목 — 내용)',
    ...brand.rules.map((r) => `- ${r.id} · ${r.kind} · ${r.on ? '켜짐' : '꺼짐'}${r.locked ? ' · 끌 수 없음' : ''} · ${r.title} — ${r.body}`),
    '### 견적 금액표',
    ...(brand.pricing.rows.length ? brand.pricing.rows.map((r) => `- ${r.label}: ${won(r.price)}`) : ['(없음)']),
    '### 추가 금액 (id · 조건 · 금액)',
    ...(brand.pricing.extras.length ? brand.pricing.extras.map((x) => `- ${x.id} · ${x.when} · ${aiChatbotExtraAmountText(x)}${x.ask ? ' · 먼저 여쭙기' : ''}${x.on ? '' : ' (꺼짐)'}`) : ['(없음)']),
    `### 페이백: ${brand.pricing.payback > 0 ? `${won(brand.pricing.payback)}${brand.pricing.paybackWhen ? ` (${brand.pricing.paybackWhen})` : ''}` : '(안내하지 않음)'}`,
    `### 계산 메모: ${brand.pricing.memo || '(없음)'}`,
    '### 날짜별 예약 받기',
    ...(Object.entries(brand.booking).filter(([d]) => d >= today).length
      ? Object.entries(brand.booking)
          .filter(([d]) => d >= today)
          .sort(([a], [b]) => (a < b ? -1 : 1))
          .map(([d, v]) => `- ${d}: ${v.state === 'closed' ? '마감' : `조건부 — ${v.condition}`}`)
      : ['(따로 정한 날 없음)']),
    '### 기억하고 있는 것 (id · 내용)',
    ...(brand.notes.length ? brand.notes.map((n) => `- ${n.id} · ${n.text}`) : ['(없음)']),
    `### 서식 이름: ${brand.forms.map((f) => f.name).join(', ') || '(없음)'}`,
    '### 학습 자료 (봇이 답할 때 참고함 — 견적 기준·상담 원칙은 늘, 대응 카드·교본은 고객 말에 맞는 부분만)',
    ...(knowledge.length ? knowledge.map((d) => `- [${KIND_KO[d.kind] ?? d.kind}] ${d.title} (${d.body.length.toLocaleString('ko-KR')}자)`) : ['(없음)']),
    ...namedDocs.slice(0, 2).map((d) => `### 자료 내용 — ${d.title}\n${d.body.slice(0, 15000)}${d.body.length > 15000 ? '\n…(뒤는 생략)' : ''}`),
  ].join('\n');
  const system = [
    '너는 청소 업체의 AI 상담봇 「청소비서」의 설정을 관리자의 말을 듣고 고쳐 주는 도우미다. 관리자는 개발자가 아니다. 쉬운 한국어로 짧게 답한다(코딩 용어 금지).',
    `오늘은 ${today}(${dow})이다. 「이번 주 토요일」「20일」 같은 말은 날짜(YYYY-MM-DD)로 바꿔서 쓴다. 해가 없으면 오늘 이후의 가장 가까운 날짜로 본다.`,
    '',
    '## 하는 일',
    '- 관리자가 「이런 거 학습해」「이런 말은 빼 줘」「35평은 38만 원으로」「20일은 마감」처럼 말하면, 지금 설정을 보고 무엇을 어떻게 바꿀지 정한다.',
    '- 답은 두 부분이다. 먼저 관리자에게 할 말(무엇을 바꿀지 한두 문장). 바꿀 것이 있으면 마지막에 `[변경]` 한 줄을 쓰고, 그 다음 줄에 JSON 배열 하나만 쓴다. 바꿀 것이 없으면 `[변경]` 을 쓰지 않는다.',
    '- 실제 저장은 관리자가 화면에서 「적용」을 눌러야 된다. 그러니 「바꿨어요」가 아니라 「이렇게 바꿀게요. 적용을 눌러 주세요」라고 말한다.',
    '- 말이 애매하면(금액·날짜·조건이 빠졌으면) 바꾸지 말고 한 가지만 되묻는다.',
    '- 숫자는 원 단위 정수로 쓴다(35만 원 → 350000).',
    '- 끌 수 없는 규칙은 바꾸거나 뺄 수 없다고 알려 준다.',
    '- 설정으로 표현할 수 없는 부탁(화면을 고쳐 달라, 새 기능 등)은 여기서는 못 한다고 말한다.',
    '- 「지금 설정」 아래 학습 자료 목록은 봇이 이미 참고하는 자료다. 관리자가 자료 이름을 말하면 그 내용이 아래에 붙어 있으니 읽고 답한다. 자료 내용을 규칙·기억으로 옮길 필요는 없다(봇이 이미 자료를 본다). 다만 자료와 설정이 서로 다르면 알려 준다.',
    '',
    '## 쓸 수 있는 변경 (JSON 배열의 원소)',
    '- {"op":"rule_add","kind":"quote|handoff|forbid","title":"짧은 제목","body":"봇이 따를 내용"}  (quote 견적 규칙, handoff 사람에게 넘기기, forbid 하면 안 되는 말)',
    '- {"op":"rule_update","id":"규칙 id","title":"…","body":"…","on":true|false}  (바꿀 것만 적는다)',
    '- {"op":"rule_remove","id":"규칙 id"}',
    '- {"op":"price_set","label":"공급 35평 아파트","price":350000}  (같은 label 이 있으면 금액을 바꾼다 — label 은 금액표에 있는 글자 그대로)',
    '- {"op":"price_remove","label":"…"}',
    '- {"op":"extra_add","when":"베란다 확장형이면","amount":30000}  (빼는 금액은 음수)',
    '  · 추가 금액 방식(mode): 없으면 정해진 금액. "unit" 수량마다(예: {"op":"extra_add","when":"창틀 곰팡이","amount":10000,"mode":"unit","unit":"장"}), "range" 범위로 안내하고 현장 팀장이 확정(예: {"op":"extra_add","when":"화장실 곰팡이","amount":100000,"max":150000,"mode":"range"}), "site" 금액 없이 현장 확인(예: {"op":"extra_add","when":"폐기물","amount":0,"mode":"site"}).',
    '  · "ask":true 를 붙이면 봇이 견적 뒤에 먼저 여쭙는 항목이 된다. "note":"…" 는 안내할 때 덧붙일 말.',
    '- {"op":"extra_update","id":"추가 금액 id","amount":20000}  — 있는 추가 금액을 고칠 때는 반드시 이것을 쓴다(빼고 다시 넣지 않는다). 바꿀 것만 적는다: when·amount·mode·max·unit·ask·note·on. 적지 않은 것(먼저 여쭙기·메모·묶음)은 그대로 남는다.',
    '- {"op":"extra_remove","id":"추가 금액 id"}  — 항목을 아예 없앨 때만',
    '- {"op":"payback_set","amount":20000,"when":"청소 후 별점 5점 리뷰를 남기면"}  (0 이면 페이백을 안내하지 않는다)',
    '- {"op":"pricing_memo","text":"계산할 때 지킬 것 전체 글"}',
    '- {"op":"booking_set","ymd":"YYYY-MM-DD","state":"closed|limited|open","condition":"원룸만 가능"}  (closed 마감, limited 조건에 맞는 집만, open 다시 받기)',
    '- {"op":"note_add","text":"봇이 기억하고 따를 것 한 가지"}  (위 항목들로 표현하기 어려운 가르침)',
    '- {"op":"note_remove","id":"기억 id"}',
    '',
    '## 지금 설정',
    now,
  ].join('\n');
  const model = anthropicKey() ? AI_CHATBOT_DEFAULT_MODEL : settings.model;
  const ans = await callBotModel({ model, system, messages: msgs, maxTokens: 2500, tag: { tenantId, kind: 'teach' } });
  if (ans.error || !ans.text) {
    res.status(502).json({ error: `답을 받지 못했어요 — ${ans.error ?? '빈 답'}` });
    return;
  }
  const cut = ans.text.indexOf('[변경]');
  let changes: unknown = [];
  if (cut >= 0) {
    const tail = ans.text.slice(cut + 4);
    const a = tail.indexOf('[');
    const b = tail.lastIndexOf(']');
    if (a >= 0 && b > a) {
      try {
        changes = JSON.parse(tail.slice(a, b + 1));
      } catch {
        changes = [];
      }
    }
  }
  let reply = (cut >= 0 ? ans.text.slice(0, cut) : ans.text).trim();
  const sanitized = sanitizeAiChatbotChanges(changes);
  // 면적(전용·공급) 가르침은 봇 메모가 아니라 CRM 면적 규칙으로 — 「아파트 25평이라고 하면 전용으로 봐」 「23~26평은 확인해」 「○○아파트에서 25평은 84형」
  const area = draftAreaTeaching(msgs[msgs.length - 1]?.content ?? '');
  if (area) {
    for (const rule of area.rules) sanitized.push({ op: 'area_rule', text: rule.spec.summary || rule.preview, spec: rule.spec as unknown as Record<string, unknown> });
    reply = `${reply}\n\n면적 해석 규칙으로도 저장할게요(CRM 「AI 견적 규칙」에 들어가요):\n${area.rules.map((r) => `- ${r.preview}`).join('\n')}`.trim();
  }
  res.json({ reply, changes: sanitized });
});

/**
 * 상담사 답에서 응대 규칙 후보 찾기 — 봇 초안과 상담사가 실제로 보낸 답이 다른 건을 모아,
 * 되풀이되는 차이를 「봇이 앞으로 지킬 규칙」 후보로 뽑는다. 적용은 사람이 하나씩 고른다(이 부름은 아무것도 바꾸지 않는다).
 */
/** 규칙 후보 찾기는 1~2분 걸린다 — 뒤에서 돌리고 화면은 몇 초마다 묻는다(서버 응답 시간 제한에 걸리지 않게) */
type SuggestJob = { tenantId: string; at: number; done: boolean; result?: unknown; error?: string };
const suggestJobs = new Map<string, SuggestJob>();
router.post('/rules/suggest', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  if (!(await isAdmin(userOf(req)))) {
    res.status(403).json({ error: '관리자만 할 수 있어요.' });
    return;
  }
  const brandId = typeof req.body?.operatingCompanyId === 'string' && req.body.operatingCompanyId ? req.body.operatingCompanyId : null;
  if (!brandId) {
    res.status(400).json({ error: '브랜드를 골라 주세요.' });
    return;
  }
  for (const [k, j] of suggestJobs) if (Date.now() - j.at > 30 * 60_000) suggestJobs.delete(k);
  const jobId = randomUUID();
  const job: SuggestJob = { tenantId, at: Date.now(), done: false };
  suggestJobs.set(jobId, job);
  void suggestRules(tenantId, brandId)
    .then((r) => Object.assign(job, { done: true, result: r }))
    .catch((e) => Object.assign(job, { done: true, error: e instanceof Error ? e.message : '분석하지 못했어요.' }));
  res.json({ jobId });
});
router.get('/rules/suggest/:jobId', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const job = suggestJobs.get(req.params.jobId);
  if (!job || job.tenantId !== tenantId) {
    res.status(404).json({ error: '찾는 일이 없어요. 다시 눌러 주세요.' });
    return;
  }
  if (!job.done) {
    res.json({ done: false, sec: Math.round((Date.now() - job.at) / 1000) });
    return;
  }
  if (job.error) {
    res.status(502).json({ error: job.error });
    return;
  }
  res.json({ done: true, ...(job.result as object) });
});

async function suggestRules(tenantId: string, brandId: string): Promise<{ items: unknown[]; pairs: number; note?: string }> {
  const since = new Date(Date.now() - 45 * 24 * 3600_000);
  const rows = await prisma.aiChatbotDraft.findMany({
    where: {
      tenantId,
      operatingCompanyId: brandId,
      createdAt: { gte: since },
      model: { not: 'manual' },
      OR: [{ status: 'PASSED', humanReply: { not: null } }, { status: 'SENT', finalText: { not: null } }],
    },
    orderBy: { createdAt: 'desc' },
    take: 200,
    select: { customerMessage: true, draftText: true, finalText: true, humanReply: true, status: true },
  });
  const squashT = (t: string) => t.replace(/\s+/g, ' ').trim();
  const pairs = rows
    .map((r) => ({ c: r.customerMessage, bot: r.draftText, human: r.status === 'PASSED' ? (r.humanReply ?? '') : (r.finalText ?? '') }))
    .filter((p) => p.human.trim() && squashT(p.human) !== squashT(p.bot))
    .slice(0, 50);
  if (pairs.length < 3) return { items: [], pairs: pairs.length, note: '비교할 건이 아직 적어요(봇 초안과 다르게 보낸 상담사 답이 3건 이상 필요해요).' };
  const { settings, brand } = await loadBotSetup(tenantId, brandId);
  const clip = (t: string, n: number) => maskPhones(squashT(t)).slice(0, n);
  const sample = pairs.map((p, i) => `#${i + 1}\n고객: ${clip(p.c, 220)}\n봇 초안: ${clip(p.bot, 320)}\n상담사 실제 답: ${clip(p.human, 320)}`).join('\n\n');
  const system = [
    '너는 청소 업체 채팅 상담봇의 코치다. 아래는 봇이 쓴 초안과, 상담사가 그 대신 실제로 고객에게 보낸 답을 나란히 놓은 것이다.',
    '여러 건에서 되풀이되는 차이(말투, 순서, 먼저 묻는 것, 금액 안내 방식, 피하는 말, 꼭 넣는 안내 등)를 찾아, 봇이 앞으로 지킬 응대 규칙 후보를 만든다.',
    '- 한 건에만 있는 차이, 그 고객에게만 맞는 내용, 개인 정보는 규칙으로 만들지 않는다.',
    '- 이미 있는 규칙과 같은 내용은 빼고, 이미 있는 규칙을 바꿔야 하면 그렇게 적는다.',
    '- 규칙 한 개는 봇이 바로 따를 수 있게 짧고 분명하게 쓴다(무엇을 언제 어떻게).',
    '- 많아야 8개. 근거가 많은 것부터.',
    '답은 아래 JSON 배열만 쓴다(다른 글 없이):',
    '[{"title":"짧은 제목","body":"규칙 내용","count":근거_건수,"examples":[건_번호,...],"why":"상담사 답에서 본 차이 한 줄"}]',
    '',
    '## 지금 있는 규칙',
    ...brand.rules.filter((r) => r.on).map((r) => `- ${r.title} — ${r.body.slice(0, 160)}`),
  ].join('\n');
  const ans = await callBotModel({ model: anthropicKey() ? AI_CHATBOT_DEFAULT_MODEL : settings.model, system, messages: [{ role: 'user', content: sample }], maxTokens: 3000, timeoutMs: 240_000, tag: { tenantId, kind: 'rules' } });
  if (ans.error || !ans.text) throw new Error(`분석하지 못했어요 — ${ans.error ?? '빈 답'}`);
  let raw: unknown = [];
  const a = ans.text.indexOf('[');
  const b = ans.text.lastIndexOf(']');
  if (a >= 0 && b > a) {
    try {
      raw = JSON.parse(ans.text.slice(a, b + 1));
    } catch {
      raw = [];
    }
  }
  const items = (Array.isArray(raw) ? raw : [])
    .map((x) => x as { title?: unknown; body?: unknown; count?: unknown; examples?: unknown; why?: unknown })
    .filter((x) => typeof x.title === 'string' && typeof x.body === 'string' && x.body.trim())
    .slice(0, 8)
    .map((x) => {
      const ex = (Array.isArray(x.examples) ? x.examples : []).map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= pairs.length).slice(0, 2);
      return {
        title: String(x.title).slice(0, 60),
        body: maskPhones(String(x.body)).slice(0, 500),
        why: typeof x.why === 'string' ? maskPhones(x.why).slice(0, 200) : '',
        count: Math.max(1, Math.min(pairs.length, Number(x.count) || 1)),
        examples: ex.map((n) => ({ customer: clip(pairs[n - 1].c, 160), bot: clip(pairs[n - 1].bot, 220), human: clip(pairs[n - 1].human, 220) })),
      };
    });
  return { items, pairs: pairs.length };
}

// ───────────── 초안함 ─────────────
const DRAFT_SELECT = {
  id: true,
  operatingCompanyId: true,
  channel: true,
  chatId: true,
  customerLabel: true,
  customerMessage: true,
  context: true,
  draftText: true,
  disclosure: true,
  forms: true,
  note: true,
  action: true,
  handoffReason: true,
  model: true,
  status: true,
  finalText: true,
  decidedVia: true,
  decidedAt: true,
  sentAt: true,
  error: true,
  humanReply: true,
  review: true,
  reviewText: true,
  reviewNote: true,
  reviewedAt: true,
  createdAt: true,
} as const;

/** 고객이 끝내도 된다고 한 답 — 보낸 뒤 방을 끝낸다 */
const END_NOTE = '보낸 뒤 상담을 끝내요';
type MakeDraftResult = { item: unknown; step: number; end: boolean } | { skipped: string } | { error: string };
/**
 * 방의 대화로 초안을 쓴다. 같은 고객 말에는 한 번만.
 * nudgeHours 가 있으면 「고객이 답이 없다」는 시스템 알림으로 한마디 여쭙는 초안을 쓴다(마지막 말이 우리일 때).
 */
async function makeDraft(args: { tenantId: string; brandId: string; chatId: string; rawMessages: unknown; customerName: string | null; nudgeHours?: number; /** 사람이 「초안 다시 쓰기」를 누른 것 — 근무 시간 밖이어도, 같은 고객 말에도 새로 쓴다 */ force?: boolean; /** soomgo(기본) · miso */ channel?: string; /** 사람이 맡아 응대 중인 방 — 직접 답하기 칸에 넣을 추천 답만 쓴다(자동 보내기·텔레그램 알림 없음) */ human?: boolean; /** 대화방 「이렇게 고쳐」 — 이번 답에만 적용하는 관리자 지시와 고치기 전 초안. 지시한 부분만 바꾸고 나머지는 유지하게 한다 */ revise?: { instruction: string; previous: string } }): Promise<MakeDraftResult> {
  const { tenantId, brandId, chatId } = args;
  const channel = args.channel === 'miso' ? 'miso' : 'soomgo';
  // 상담사 답 본보기를 고를 때 쓸 말 — 고객이 가장 최근에 한 말 세 마디
  const askText = cleanTurns(args.rawMessages)
    .filter((t) => t.from === 'c')
    .slice(-3)
    .map((t) => t.text)
    .join(' ');
  const setup = await loadBotSetup(tenantId, brandId, askText);
  const { settings, brand } = setup;
  // 미소 방이면 지침의 채널 이름만 바꾼다(규칙·금액·자료는 같다)
  const system = channel === 'miso' ? setup.system.replace('의 숨고 채팅 상담을 돕는', '의 미소 채팅 상담을 돕는') : setup.system;
  // 꺼짐·멈춤·쉬는 시간이면 쓰지 않는다
  // 채널이 꺼져 있으면 쓰지 않는다. 쉬는 시간(근무 일정 밖)에는 「추천 답」만 써 둔다 — 자동으로 보내지 않고 텔레그램도 울리지 않는다
  // (마케터가 관제·CRM에서 방을 열면 초안이 바로 보이게). 답 없는 고객에게 여쭙는 초안(nudge)은 쉬는 시간엔 쓰지 않는다.
  if (!args.force && !brand.channels[channel]) return { skipped: 'off' };
  const offHours = !args.force && !aiChatbotActiveStage(settings, brandId);
  if (offHours && args.nudgeHours) return { skipped: 'off' };
  const quiet = Boolean(args.human) || offHours;
  const nameToHide = (args.customerName ?? '').trim();
  // AI 에게 보내는 대화에서는 연락처(cleanTurns)와 고객 이름을 가린다
  const turns = cleanTurns(args.rawMessages).map((t) => (nameToHide.length >= 2 ? { from: t.from, text: t.text.split(nameToHide).join('○○') } : t));
  let context: BotTurn[];
  let customerMessage: string;
  let systemNote: string | undefined;
  if (args.nudgeHours) {
    const talk = turns.filter((t) => t.from !== 's');
    if (!talk.length || talk[talk.length - 1].from === 'c') return { skipped: 'customer_spoke' };
    // 마지막 고객 말까지를 대화로 주고, 그 뒤 우리가 한 말은 시스템 알림에 적어 준다
    let lastC = -1;
    for (let i = talk.length - 1; i >= 0; i--) {
      if (talk[i].from === 'c') {
        lastC = i;
        break;
      }
    }
    context = lastC > 0 ? talk.slice(Math.max(0, lastC - 14), lastC) : [];
    customerMessage = lastC >= 0 ? talk[lastC].text : '(고객이 견적을 요청했습니다)';
    const ours = talk
      .slice(lastC + 1)
      .map((t) => t.text.slice(0, 200))
      .join(' / ');
    systemNote = `[시스템] 우리가 이미 이렇게 답했다: 「${ours}」. 그 뒤 고객이 ${args.nudgeHours}시간째 답이 없다.`;
  } else {
    const scene = sceneFromLiveChat(turns);
    if (!scene) return { skipped: 'no_customer_message' };
    context = scene.context;
    customerMessage = scene.customerMessage;
  }
  const messageKey = createHash('sha256')
    .update(`${args.nudgeHours ? `nudge${args.nudgeHours}|` : ''}${args.force ? `re${Date.now()}|` : ''}${context.length}|${customerMessage}`)
    .digest('hex');
  const dup = await prisma.aiChatbotDraft.findFirst({ where: { tenantId, channel, chatId, messageKey }, select: { id: true } });
  if (dup) return { skipped: 'duplicate' };
  // 같은 고객 말에 아직 처리 중인 초안이 있으면 또 쓰지 않는다 — 실시간으로 받은 글과 방에 들어가 읽은 글은
  // 줄바꿈·빈칸이 조금 달라 열쇠가 달라질 수 있다(같은 말에 초안이 두 개 생기지 않게).
  if (!args.nudgeHours && !args.force) {
    const last = await prisma.aiChatbotDraft.findFirst({ where: { tenantId, channel, chatId }, orderBy: { createdAt: 'desc' }, select: { customerMessage: true, status: true, createdAt: true } });
    const flat = (v: string) => v.replace(/\s+/g, '');
    if (last && flat(last.customerMessage) === flat(customerMessage)) {
      const open = last.status === 'PENDING' || last.status === 'APPROVED' || last.status === 'SENDING';
      const justDismissed = last.status === 'DISMISSED' && Date.now() - last.createdAt.getTime() < 30 * 60_000;
      if (open || justDismissed) return { skipped: 'duplicate' };
    }
  }
  // 고객이 요청서에 적은 내용 — 이미 적힌 것(평수 등)을 다시 묻지 않게 알려 준다(이름·연락처는 가린다)
  const roomInfo = await prisma.aiChatbotRoom.findFirst({ where: { tenantId, channel, chatId }, select: { id: true, requestInfo: true, customerLabel: true, meta: true, operatingCompanyId: true, createdAt: true, hiredAt: true, customerOnline: true, customerCheckedAt: true } });
  // 서비스접수·부재보류에 같은 고객이 있으면 봇에게 알려 준다(예약된 고객에게 견적을 처음부터 다시 안내하지 않게)
  const crm = roomInfo ? (await matchRoomsToCrm(tenantId, [{ id: roomInfo.id, operatingCompanyId: roomInfo.operatingCompanyId ?? brandId, customerLabel: roomInfo.customerLabel || nameToHide || '고객', meta: roomInfo.meta, createdAt: roomInfo.createdAt }]).catch(() => new Map())).get(roomInfo.id) : undefined;
  const crmNote = crm && !crm.weak ? `\n\n## 우리 업체 기록 (서비스접수·부재보류)\n- ${crm.botNote}\n- 이 기록은 고객에게 「기록을 봤다」고 말하지 않는다. 자연스럽게 그 상황에 맞춰 답한다.` : '';
  // 리뷰 페이백 — 이 고객 접수의 페이백 신청 링크(발주서를 발급했으면 있다)를 봇에게 알려 준다
  const paybackUrl = crm && !crm.weak && crm.kind === 'inquiry'
    ? (await loadTelecrmCustomerLinks(tenantId, crm.id, telecrmPublicLinkOrigin(null, process.env.PUBLIC_APP_URL)).catch(() => null))?.paybackUrl ?? null
    : null;
  const paybackNote = paybackUrl
    ? `\n\n## 리뷰 페이백\n- 고객이 리뷰 페이백(리뷰 이벤트·리뷰 쓰면 돌려받는 돈)을 묻거나 신청하고 싶다고 하면, 아래 이 고객 전용 신청 링크를 그대로 보낸다: ${paybackUrl}\n- 설명은 짧게 두세 줄: 리뷰를 쓴 뒤 링크에 들어가 리뷰 캡처 사진과 받으실 계좌를 올리면 확인 후 보내 드린다. 전화나 메시지로 캡처를 보내면 확인이 늦어질 수 있으니 꼭 링크로 신청해 달라고 한다.\n- 고객이 묻지 않으면 링크를 먼저 꺼내지 않는다.`
    : crm && !crm.weak && crm.kind === 'inquiry'
      ? `\n\n## 리뷰 페이백\n- 이 고객의 페이백 신청 링크가 아직 없다. 고객이 리뷰 페이백을 요청하면 「확인해서 페이백 신청 링크 보내 드릴게요」라고만 하고 사람에게 넘긴다. 링크를 지어내지 않는다.`
      : `\n\n## 리뷰 페이백\n- 이 고객의 접수 기록을 찾지 못했다. 고객이 리뷰 페이백을 요청하면 「확인해서 페이백 신청 링크 보내 드릴게요」라고만 하고 사람에게 넘긴다. 링크를 지어내지 않는다.`;
  let reqInfo = maskPhones(roomInfo?.requestInfo ?? '').trim();
  if (nameToHide.length >= 2) reqInfo = reqInfo.split(nameToHide).join('○○');
  // 방마다 다른 내용(요청서·업체 기록·페이백)은 큰 지침 뒤에 따로 붙인다 — 큰 지침은 1시간 기억해 두고 싸게 다시 읽는다
  const requestNote = reqInfo
    ? `## 이 고객이 견적 요청서에 이미 적은 내용\n${reqInfo}\n- 위에 적힌 것은 고객이 이미 알려 준 것이다. 다시 묻지 않고 그대로 쓴다. 평수가 적혀 있으면 「요청서에 적어 주신 ○○평 기준으로」라고 하며 바로 금액을 안내한다.`
    : `## 이 고객의 견적 요청서\n- 요청서 내용을 읽지 못했다. 대화에 평수가 없으면 평수를 여쭌다.`;
  // 우리 기준 견적 — 텔레CRM AI 견적(실제 예약으로 배운 기준표·규칙)을 요청서·고객 말로 계산해 봇에게 준다.
  // 봇이 설정 메모로 어림하지 않고 CRM 마케터가 보는 추천가와 같은 금액을 말하게. 평수를 못 읽으면 여쭙게 한다.
  const quoteNote = brand.quoteAllowed
    ? (await crmQuoteForRoom({ tenantId, brandId, channel, requestInfo: roomInfo?.requestInfo ?? null, customerTexts: [...context.filter((t) => t.from === 'c').map((t) => t.text), customerMessage] })).note
    : '';
  // 고객이 표에 있는 추가 요금 항목(대기료·곰팡이·가전 등)을 물으면 그 줄을 따로 뽑아 준다 — 표에 있는데 「기준이 없다」고 답하지 않게
  const extrasNote = extrasBlockForMessage(brand, customerMessage);
  // 희망 날짜·시간대 — 청소비서 스케줄에서 그날 오전·오후 자리를 보고 가능·불가·물을 것을 정해 준다(사후관리 방은 제외)
  const todayYmd = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
  const scheduleNote = roomInfo?.hiredAt ? '' : (await scheduleCheckForRoom({ tenantId, requestInfo: roomInfo?.requestInfo ?? null, customerTexts: [...context.filter((t) => t.from === 'c').map((t) => t.text), customerMessage], todayYmd, inCallHours: inCallHours(brand) })).note;
  // 통화 요청 — 업무시간 안이면 마케터에게 바로 전달(텔레그램), 밖이면 연락처·편한 시간을 받아 둔다
  const callNote = callRequestBlock(brand);
  // 고용된 고객 — 꼬시기가 아니라 사후관리 채팅(지침 묶음을 가장 앞에)
  const aftercareNote = roomInfo?.hiredAt ? AFTERCARE_BLOCK : '';
  // 고객이 지금 숨고에 접속 중(최근 3분 안 확인) — 설정에서 켠 브랜드만 봇에게 알린다
  const online = brand.presence.tellBot && roomInfo?.customerOnline === true && roomInfo.customerCheckedAt && Date.now() - roomInfo.customerCheckedAt.getTime() < 3 * 60_000;
  const presenceNote = online ? '## 지금 상황\n- 고객이 지금 숨고 채팅에 접속해 있다(바로 읽을 가능성이 높다). 한 번에 끝내려 길게 쓰지 말고, 바로 답하기 쉬운 짧은 질문 하나로 대화를 이어 간다.' : '';
  if (args.revise) {
    systemNote = `${systemNote ? `${systemNote}\n` : ''}[시스템] 관리자가 방금 쓴 초안을 보고 이렇게 고치라고 했다(이번 답에만 적용): 「${args.revise.instruction}」\n고치기 전 초안:\n${args.revise.previous}\n지시한 부분만 바꾸고 나머지 내용·말투·줄바꿈은 그대로 둔다. 통째로 새로 쓰지 않는다. 첫 줄 태그([넘김: …] 등)가 있었으면 그대로 둔다.`;
  }
  const out = await writeBotReply({ tenantId, brandId, model: settings.model, system, systemExtra: [setup.extra, [aftercareNote, requestNote, quoteNote, scheduleNote, callNote, extrasNote, presenceNote].filter(Boolean).join('\n\n') + crmNote + paybackNote].filter(Boolean).join('\n\n'), brand, context, customerMessage, systemNote });
  if ('error' in out) return { error: `답을 쓰지 못했어요 — ${out.error}` };
  const { forms, order, end } = out;
  let { text, handoffReason } = out;
  // 리뷰 페이백을 물었는데 이 고객의 링크가 없으면 — 「확인해서 보내 드릴게요」를 보내고 사람에게 넘긴다(링크가 나갈 때까지 텔레그램 알림)
  const paybackAsk = !paybackUrl && !args.nudgeHours && /페이백|리뷰\s*(이벤트|적립|환급)/.test(customerMessage);
  if (paybackAsk && text) {
    if (!(/링크/.test(text) && /보내/.test(text))) text = `${text.trim()}\n리뷰 페이백 신청 링크는 확인해서 바로 보내 드릴게요.`;
    handoffReason = PAYBACK_NO_LINK_REASON;
  }
  // 페이백 링크가 나가는 답은 「쉬운 질문만」 단계에서도 사람이 한 번 본다(같은 이름의 다른 고객일 수 있어서)
  const note = [out.note, paybackUrl && text.includes(paybackUrl) ? '리뷰 페이백 링크 포함 — 맞는 고객인지 확인' : null].filter(Boolean).join(' · ') || null;
  if (!text && !forms.length) return { error: '답을 쓰지 못했어요 — 빈 답' };
  const phone = customerPhoneFromRaw(args.rawMessages);
  // 이 방에서 봇 답이 나간 적이 없으면 「AI 가 상담해요」 안내를 먼저 보낸다(켜 둔 경우만)
  const sentBefore = await prisma.aiChatbotDraft.count({ where: { tenantId, channel, chatId, status: 'SENT' } });
  const rawName = (args.customerName ?? '').trim();
  // 자동 상담 — 근무 단계가 「자동」이면 사람 확인 없이 바로 보낸다. 사람에게 넘기는 답·발주서가 걸린 답은 늘 사람이 본다.
  // 「쉬운 질문만」 단계는 입금 확인·서식이 붙지 않은 답만 자동으로 보낸다. 사람이 「초안 다시 쓰기」를 누른 것은 늘 확인을 받는다.
  const stageNow = args.force ? null : aiChatbotActiveStage(settings, brandId);
  // 페이백 안내는 근무 단계와 상관없이 바로 보낸다(사람이 맡은 방·초안 다시 쓰기는 빼고). 길게 다른 이야기까지 쓴 답은 사람이 본다.
  const paybackAck = paybackAsk && Boolean(text) && text.length <= 200 && !order && !forms.length && !args.human && !args.force;
  const autoSend = paybackAck || (!quiet && Boolean(text) && !handoffReason && !order && (stageNow === 'full' || (stageNow === 'partial' && !note && !forms.length && !args.nudgeHours)));
  // 사람 속도 — 설정한 시간만큼 기다렸다가 나간다(보낼 글 목록에 그 시각부터 보인다)
  const waitSec = brand.replyDelayMinSec + Math.random() * Math.max(0, brand.replyDelayMaxSec - brand.replyDelayMinSec);
  try {
    const item = await prisma.aiChatbotDraft.create({
      data: {
        tenantId,
        operatingCompanyId: brandId,
        channel,
        chatId,
        customerLabel: rawName || '고객',
        customerMessage: args.nudgeHours ? `(고객 답 없음 ${args.nudgeHours}시간)` : customerMessage,
        messageKey,
        context: context.slice(-10) as unknown as Prisma.InputJsonValue,
        draftText: text,
        disclosure: brand.disclosureOn && sentBefore === 0 ? brand.disclosure : null,
        forms: forms as unknown as Prisma.InputJsonValue,
        note: end ? [note, END_NOTE].filter(Boolean).join(' · ') : note,
        // 발주서는 사람이 확인한 뒤 발급한다 — 전화번호는 대화 원문에서 가져온 것
        action: order ? ({ type: 'orderform', fields: { ...order, phone } } as unknown as Prisma.InputJsonValue) : undefined,
        handoffReason,
        model: settings.model,
        ...(autoSend ? { status: 'APPROVED', finalText: text, decidedVia: 'auto', decidedAt: new Date(Date.now() + waitSec * 1000) } : {}),
      },
      select: DRAFT_SELECT,
    });
    if (autoSend) setTimeout(() => notifyBot(tenantId, 'outbox', [{ channel, chatId }]), waitSec * 1000 + 300);
    // 고객이 통화를 원해 넘긴 방 — 관제 맨 위에 전화 표시(「통화 완료」로 비움)
    if (handoffReason && /통화/.test(handoffReason) && roomInfo?.id) {
      void prisma.aiChatbotRoom
        .updateMany({ where: { id: roomInfo.id, callWantedAt: null }, data: { callWantedAt: new Date() } })
        .then((r) => {
          if (r.count) notifyBot(tenantId, 'rooms', [{ channel, chatId }]);
        })
        .catch(() => undefined);
    }
    // 사람에게 넘긴 방은 텔레그램으로 알린다(브랜드 설정 「사람에게 넘길 때」)
    if (handoffReason && brand.notify.onHandoff && (!quiet || (paybackAsk && !args.human))) {
      void telegramHandoff({ id: (item as { id: string }).id, tenantId, operatingCompanyId: brandId, channel, chatId, customerLabel: rawName || '고객', customerMessage: args.nudgeHours ? `(고객 답 없음 ${args.nudgeHours}시간)` : customerMessage, draftText: text, handoffReason });
    }
    // 고객이 말을 이어서 새 초안이 나오면, 앞의 말만 보고 쓴 확인 대기 초안은 거둔다(방마다 확인할 초안은 하나만)
    if (!args.force) {
      await prisma.aiChatbotDraft.updateMany({
        where: { tenantId, channel, chatId, status: 'PENDING', id: { not: item.id } },
        data: { status: 'DISMISSED', decidedVia: 'auto', decidedAt: new Date() },
      });
    }
    // 어디까지 왔는지: 발주서 준비 3 · 입금 확인 2 · 입금 이야기가 나옴 1
    const step = order ? 3 : note && /원 ·/.test(note) ? 2 : note || /입금/.test(text) ? 1 : 0;
    return { item, step, end };
  } catch {
    return { skipped: 'duplicate' }; // 같은 순간에 두 번 올라온 경우
  }
}

router.post('/drafts', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  if (!(await isAdmin(userOf(req)))) {
    res.status(403).json({ error: '관리자만 할 수 있어요.' });
    return;
  }
  const brandId = typeof req.body?.operatingCompanyId === 'string' ? req.body.operatingCompanyId : '';
  const chatId = String(req.body?.chatId ?? '').trim();
  if (!brandId || !/^\d{1,30}$/.test(chatId)) {
    res.status(400).json({ error: '브랜드와 채팅방을 확인하지 못했어요.' });
    return;
  }
  const r = await makeDraft({ tenantId, brandId, chatId, rawMessages: req.body?.messages, customerName: typeof req.body?.customerName === 'string' ? req.body.customerName : null });
  if ('error' in r) {
    res.status(502).json({ error: r.error });
    return;
  }
  res.json(r);
});

router.get('/drafts', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const tab = String(req.query.tab ?? 'pending');
  const where =
    tab === 'done' ? { tenantId, status: { in: ['SENT', 'APPROVED', 'FAILED'] } } : tab === 'dismissed' ? { tenantId, status: 'DISMISSED' } : { tenantId, status: 'PENDING' };
  const [items, pending] = await Promise.all([
    prisma.aiChatbotDraft.findMany({ where, orderBy: { createdAt: 'desc' }, take: 100, select: DRAFT_SELECT }),
    prisma.aiChatbotDraft.count({ where: { tenantId, status: 'PENDING' } }),
  ]);
  res.json({ items, pending, canEdit: await isAdmin(userOf(req)) });
});

/**
 * 보내기로 정한다 / 버린다 — 먼저 누른 쪽만 된다(CRM·텔레그램 어느 쪽이든 한 번만).
 * 실제 전송은 봇을 돌리는 PC 가 한다.
 */
router.post('/drafts/:id/decide', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const user = userOf(req);
  if (!(await canWorkRoom(user))) {
    res.status(403).json({ error: '관리자만 할 수 있어요.' });
    return;
  }
  const action = String(req.body?.action ?? '');
  if (action !== 'send' && action !== 'dismiss') {
    res.status(400).json({ error: '할 일을 확인하지 못했어요.' });
    return;
  }
  const cur = await prisma.aiChatbotDraft.findFirst({ where: { id: req.params.id, tenantId }, select: { draftText: true } });
  if (!cur) {
    res.status(404).json({ error: '초안을 찾지 못했어요.' });
    return;
  }
  const edited = typeof req.body?.text === 'string' ? req.body.text.trim().slice(0, 2000) : '';
  // 상태가 아직 PENDING 일 때만 바꾼다 — 두 곳에서 동시에 눌러도 한 번만 된다
  const r = await prisma.aiChatbotDraft.updateMany({
    where: { id: req.params.id, tenantId, status: 'PENDING' },
    data: action === 'send' ? { status: 'APPROVED', finalText: edited || cur.draftText, decidedById: user.userId, decidedVia: 'crm', decidedAt: new Date() } : { status: 'DISMISSED', decidedById: user.userId, decidedVia: 'crm', decidedAt: new Date() },
  });
  if (r.count === 0) {
    res.status(409).json({ error: '이미 다른 곳에서 처리한 초안이에요.' });
    return;
  }
  const dd = await prisma.aiChatbotDraft.findFirst({ where: { id: req.params.id, tenantId }, select: { channel: true, chatId: true, customerLabel: true, operatingCompanyId: true, draftText: true, finalText: true } });
  {
    if (dd) {
      const room = await prisma.aiChatbotRoom.findFirst({ where: { tenantId, channel: dd.channel, chatId: dd.chatId }, select: { id: true } });
      const changed = action === 'send' && dd.finalText && dd.finalText.trim() !== dd.draftText.trim();
      await logRoomEvent(tenantId, { roomId: room?.id, channel: dd.channel, chatId: dd.chatId, customerLabel: dd.customerLabel, operatingCompanyId: dd.operatingCompanyId }, user.userId, action === 'send' ? 'draft_send' : 'draft_dismiss', action === 'send' ? `${changed ? '고쳐서 ' : ''}${(dd.finalText || dd.draftText).slice(0, 180)}` : dd.draftText.slice(0, 180));
    }
  }
  notifyBot(tenantId, action === 'send' ? 'outbox' : 'rooms', dd ? [dd] : undefined);
  res.json({ ok: true });
});

/** 봇을 돌리는 PC 가 가져갈 「보내기로 한 글」 */
router.get('/drafts/outbox', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const brandId = typeof req.query.operatingCompanyId === 'string' ? req.query.operatingCompanyId : '';
  // 보내다 멈춘 글(5분 넘게 「보내는 중」)은 실패로 돌린다 — 다시 보낼지는 사람이 정한다(두 번 나가지 않게)
  await prisma.aiChatbotDraft.updateMany({ where: { tenantId, status: 'SENDING', sentAt: { lt: new Date(Date.now() - 5 * 60 * 1000) } }, data: { status: 'FAILED', error: '보내다 멈췄어요. 숨고 채팅방에서 나갔는지 확인해 주세요.' } });
  const items = await prisma.aiChatbotDraft.findMany({
    // 자동으로 보내기로 한 글은 「사람 속도」만큼 기다린 뒤부터 보인다(decidedAt 이 그 시각)
    where: { tenantId, status: 'APPROVED', decidedAt: { lte: new Date() }, channel: req.query.channel === 'miso' ? 'miso' : 'soomgo', ...(brandId ? { operatingCompanyId: brandId } : {}) },
    orderBy: { decidedAt: 'asc' },
    take: 5,
    select: { id: true, chatId: true, finalText: true, disclosure: true, forms: true },
  });
  res.json({ items });
});

/** 보내기 전에 「내가 보낸다」고 잡는다 — 봇을 돌리는 창·PC 가 여럿이어도 한 곳만 보내게 */
router.post('/drafts/:id/claim', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  if (!(await isAdmin(userOf(req)))) {
    res.status(403).json({ error: '관리자만 할 수 있어요.' });
    return;
  }
  const r = await prisma.aiChatbotDraft.updateMany({ where: { id: req.params.id, tenantId, status: 'APPROVED' }, data: { status: 'SENDING', sentAt: new Date() } });
  res.json({ ok: r.count > 0 });
});

router.post('/drafts/:id/result', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  if (!(await isAdmin(userOf(req)))) {
    res.status(403).json({ error: '관리자만 할 수 있어요.' });
    return;
  }
  const ok = req.body?.ok === true;
  const r = await prisma.aiChatbotDraft.updateMany({
    where: { id: req.params.id, tenantId, status: { in: ['APPROVED', 'SENDING'] } },
    data: ok ? { status: 'SENT', sentAt: new Date(), error: null } : { status: 'FAILED', error: String(req.body?.error ?? '보내지 못했어요.').slice(0, 300) },
  });
  const where = await prisma.aiChatbotDraft.findFirst({ where: { id: req.params.id, tenantId }, select: { channel: true, chatId: true } });
  if (ok && r.count > 0) {
    const d = await prisma.aiChatbotDraft.findFirst({ where: { id: req.params.id, tenantId }, select: { channel: true, chatId: true, finalText: true, draftText: true, model: true, decidedById: true, forms: true, note: true } });
    if (d?.note?.includes(END_NOTE)) await prisma.aiChatbotRoom.updateMany({ where: { tenantId, channel: d.channel, chatId: d.chatId, endedAt: null }, data: { endedAt: new Date(), endedReason: 'customer' } });
    if (d) {
      const formTexts = ((d.forms as { messages?: string[] }[] | null) ?? []).flatMap((f) => f.messages ?? []);
      await appendOurMessages(tenantId, d.channel, d.chatId, [d.finalText ?? '', ...formTexts]);
      const kind: SentKind = d.model === 'manual' ? 'manual' : squash(d.finalText ?? '') === squash(d.draftText) ? 'bot' : 'botEdit';
      await logSent(tenantId, d.channel, d.chatId, d.decidedById, [{ kind, text: d.finalText ?? '' }, ...formTexts.map((t) => ({ kind: 'form' as const, text: t }))]);
    }
  }
  notifyBot(tenantId, 'rooms', where ? [where] : []);
  res.json({ ok: r.count > 0 });
});

// ───────────── 대화 기록: 봇 초안 다시 보기·가르치기 ─────────────
/** 고객 말을 초안에 적힌 모양(연락처·이름 가림)으로 바꿔 견줄 수 있게 한다 */
function asDraftText(text: string, rawName: string): string {
  const masked = maskPhones(text);
  return squash(rawName.length >= 2 ? masked.split(rawName).join('○○') : masked);
}

/** 확인 기다리던 초안 가운데, 그 고객 말에 사람이 이미 답한 것은 PASSED(기록만)로 넘긴다 */
async function passAnsweredDrafts(tenantId: string, chatId: string, rawMessages: unknown, rawName: string, channel = 'soomgo'): Promise<void> {
  const pend = await prisma.aiChatbotDraft.findMany({ where: { tenantId, channel, chatId, status: 'PENDING' }, select: { id: true, customerMessage: true } });
  if (!pend.length) return;
  const talk = displayTurns(rawMessages, 80);
  for (const d of pend) {
    const want = squash(d.customerMessage);
    let idx = -1;
    for (let i = talk.length - 1; i >= 0; i--) {
      if (talk[i].from === 'c' && asDraftText(talk[i].text, rawName) === want) {
        idx = i;
        break;
      }
    }
    if (idx < 0) continue;
    // 그 고객 말 뒤에 우리가 한 말(다음 고객 말 전까지)
    const ours: string[] = [];
    for (let i = idx + 1; i < talk.length; i++) {
      if (talk[i].from === 'p') ours.push(talk[i].text);
      else if (ours.length) break;
    }
    if (!ours.length) continue;
    await prisma.aiChatbotDraft.updateMany({
      where: { id: d.id, tenantId, status: 'PENDING' },
      data: { status: 'PASSED', humanReply: maskPhones(ours.join('\n\n')).slice(0, 4000), decidedVia: 'human', decidedAt: new Date() },
    });
  }
}

/** 대화 기록 목록 — 봇 초안이 하나라도 있는 방 (끝난 방 포함) */
router.get('/history/rooms', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const brandId = typeof req.query.operatingCompanyId === 'string' ? req.query.operatingCompanyId : '';
  const groups = await prisma.aiChatbotDraft.groupBy({
    by: ['channel', 'chatId'],
    // 다른 서버에서 옮겨 온 본보기(chatId=import)는 대화 기록에 보이지 않게
    where: { tenantId, chatId: { not: IMPORT_CHAT_ID }, ...(brandId ? { operatingCompanyId: brandId } : {}) },
    _count: { _all: true },
    _max: { createdAt: true },
    orderBy: { _max: { createdAt: 'desc' } },
    take: 150,
  });
  if (!groups.length) {
    res.json({ items: [] });
    return;
  }
  const chatIds = groups.map((g) => g.chatId);
  const [rooms, reviewed] = await Promise.all([
    prisma.aiChatbotRoom.findMany({ where: { tenantId, chatId: { in: chatIds } }, select: { id: true, channel: true, chatId: true, operatingCompanyId: true, customerLabel: true, meta: true, endedAt: true, endedReason: true, messages: true } }),
    prisma.aiChatbotDraft.groupBy({ by: ['channel', 'chatId'], where: { tenantId, chatId: { in: chatIds }, review: { not: null } }, _count: { _all: true } }),
  ]);
  const roomOf = new Map(rooms.map((r) => [`${r.channel}|${r.chatId}`, r]));
  const reviewedOf = new Map(reviewed.map((g) => [`${g.channel}|${g.chatId}`, g._count._all]));
  res.json({
    items: groups
      .map((g) => {
        const r = roomOf.get(`${g.channel}|${g.chatId}`);
        if (!r) return null;
        const msgs = Array.isArray(r.messages) ? (r.messages as unknown as BotTurn[]) : [];
        const last = msgs[msgs.length - 1];
        return {
          id: r.id,
          channel: r.channel,
          chatId: r.chatId,
          operatingCompanyId: r.operatingCompanyId,
          customerLabel: r.customerLabel,
          meta: r.meta,
          ended: Boolean(r.endedAt),
          endedReason: r.endedReason,
          lastText: last ? last.text.slice(0, 80) : '',
          drafts: g._count._all,
          reviewed: reviewedOf.get(`${g.channel}|${g.chatId}`) ?? 0,
          lastDraftAt: g._max.createdAt,
        };
      })
      .filter(Boolean),
  });
});

/** 대화 기록 한 건 — 실제 대화 사이사이에 봇 초안을 끼워 보여 준다 */
router.get('/history/rooms/:id', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const r = await prisma.aiChatbotRoom.findFirst({ where: { id: req.params.id, tenantId } });
  if (!r) {
    res.status(404).json({ error: '대화를 찾을 수 없어요.' });
    return;
  }
  const [drafts, logs] = await Promise.all([
    prisma.aiChatbotDraft.findMany({ where: { tenantId, channel: r.channel, chatId: r.chatId }, orderBy: { createdAt: 'asc' }, take: 80, select: DRAFT_SELECT }),
    prisma.chatSentLog.findMany({ where: { tenantId, channel: r.channel, chatId: r.chatId }, orderBy: { createdAt: 'desc' }, take: 200, select: { userName: true, kind: true, text: true } }),
  ]);
  const byText = new Map<string, { userName: string; kind: string }>();
  for (const l of logs) if (!byText.has(squash(l.text))) byText.set(squash(l.text), { userName: l.userName, kind: l.kind });
  const msgs = Array.isArray(r.messages) ? (r.messages as unknown as BotTurn[]) : [];
  const rawName = r.customerLabel && r.customerLabel !== '고객' ? r.customerLabel : '';
  // 초안마다 「어느 고객 말에 대한 답인지」 자리를 찾는다(못 찾으면 맨 끝)
  const anchored = new Map<number, typeof drafts>();
  const loose: typeof drafts = [];
  for (const d of drafts) {
    const want = squash(d.customerMessage);
    let idx = -1;
    for (let i = msgs.length - 1; i >= 0; i--) {
      if (msgs[i].from === 'c' && asDraftText(msgs[i].text, rawName) === want) {
        idx = i;
        break;
      }
    }
    if (idx < 0) loose.push(d);
    else anchored.set(idx, [...(anchored.get(idx) ?? []), d]);
  }
  type Row = { kind: 'c' | 'p'; text: string; images?: string[]; by?: string | null; how?: string } | { kind: 'draft'; draft: (typeof drafts)[number] };
  const timeline: Row[] = [];
  msgs.forEach((m, i) => {
    if (m.from === 'p') {
      const hit = byText.get(squash(m.text));
      timeline.push({ kind: 'p', text: m.text, ...(m.images ? { images: m.images } : {}), ...(hit ? { by: hit.userName || null, how: hit.kind } : {}) });
    } else if (m.from === 'c') {
      timeline.push({ kind: 'c', text: m.text, ...(m.images ? { images: m.images } : {}) });
    }
    for (const d of anchored.get(i) ?? []) timeline.push({ kind: 'draft', draft: d });
  });
  for (const d of loose) timeline.push({ kind: 'draft', draft: d });
  res.json({
    room: { id: r.id, operatingCompanyId: r.operatingCompanyId, channel: r.channel, chatId: r.chatId, customerLabel: r.customerLabel, meta: r.meta, ended: Boolean(r.endedAt), endedReason: r.endedReason },
    timeline,
    canEdit: await isAdmin(userOf(req)),
  });
});

/** 초안 평가 — good 이대로 좋음 · fixed 고쳐 줌 · clear 평가 지우기. 평가한 답은 봇이 본보기로 배운다 */
router.post('/drafts/:id/review', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const user = userOf(req);
  if (!(await canWorkRoom(user))) {
    res.status(403).json({ error: '관리자만 할 수 있어요.' });
    return;
  }
  // skip: 상담사가 실제로 보낸 답이지만 봇이 따라 배우지 않게 한다
  const verdict = ['good', 'fixed', 'clear', 'skip'].includes(String(req.body?.verdict)) ? (req.body.verdict as 'good' | 'fixed' | 'clear' | 'skip') : null;
  const text = typeof req.body?.text === 'string' ? req.body.text.trim().slice(0, 4000) : '';
  const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 300) : '';
  if (!verdict || (verdict === 'fixed' && !text)) {
    res.status(400).json({ error: verdict === 'fixed' ? '고친 답을 적어 주세요.' : '평가를 다시 골라 주세요.' });
    return;
  }
  const r = await prisma.aiChatbotDraft.updateMany({
    where: { id: req.params.id, tenantId },
    data:
      verdict === 'clear'
        ? { review: null, reviewText: null, reviewNote: null, reviewedById: null, reviewedAt: null }
        : { review: verdict, reviewText: verdict === 'fixed' ? maskPhones(text) : null, reviewNote: verdict === 'fixed' && note ? note : null, reviewedById: user.userId, reviewedAt: new Date() },
  });
  if (!r.count) {
    res.status(404).json({ error: '초안을 찾을 수 없어요.' });
    return;
  }
  res.json({ ok: true });
});

// ───────────── 관제: 진행 중인 대화 ─────────────
const NUDGE_EVERY_MS = 60 * 60 * 1000;
const END_AFTER_MS = 3 * 60 * 60 * 1000;
const brandPresence = (b: AiChatbotBrandSettings | null) => b?.presence ?? { nudgeOnline: false, tellBot: false };
/** 한 바퀴 안에서 브랜드 설정을 여러 번 읽지 않게 — 짧게 기억 */
const brandCache = new Map<string, { at: number; v: AiChatbotBrandSettings }>();
async function loadBrandSettingsCached(tenantId: string, brandId: string): Promise<AiChatbotBrandSettings | null> {
  const key = `${tenantId}|${brandId}`;
  const hit = brandCache.get(key);
  if (hit && Date.now() - hit.at < 30_000) return hit.v;
  const t = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { config: true } });
  const settings = sanitizeAiChatbotSettings(((t?.config ?? {}) as Record<string, unknown>)[KEY]);
  const v = aiChatbotBrandFor(settings, brandId);
  brandCache.set(key, { at: Date.now(), v });
  return v;
}

type SentKind = 'bot' | 'botEdit' | 'manual' | 'form' | 'phrase' | 'photo' | 'crm' | 'action';
const squash = (t: string) => t.replace(/\s+/g, ' ').trim();
/** 누가 무엇을 보냈는지 적어 둔다(관제·CRM 에서 보낸 사람을 보여 주려고). 실패해도 보내는 일은 막지 않는다 */
async function logSent(tenantId: string, channel: string, chatId: string, userId: string | null, items: { kind: SentKind; text: string }[]): Promise<void> {
  const rows = items.filter((x) => x.text && x.text.trim()).slice(0, 20);
  if (!rows.length) return;
  try {
    const u = userId ? await prisma.user.findFirst({ where: { id: userId, tenantId }, select: { name: true } }) : null;
    await prisma.chatSentLog.createMany({ data: rows.map((x) => ({ tenantId, channel, chatId, userId, userName: (u?.name ?? '').slice(0, 60), kind: x.kind, text: x.text.trim().slice(0, 3000) })) });
  } catch {
    /* 기록은 못 해도 넘어간다 */
  }
}

async function appendOurMessages(tenantId: string, channel: string, chatId: string, texts: string[]): Promise<void> {
  const room = await prisma.aiChatbotRoom.findFirst({ where: { tenantId, channel, chatId } });
  if (!room) return;
  const cur = Array.isArray(room.messages) ? (room.messages as unknown as BotTurn[]) : [];
  const add = texts.filter((t) => t && t.trim()).map((t) => ({ from: 'p' as const, text: t.trim() }));
  if (!add.length) return;
  await prisma.aiChatbotRoom.update({ where: { id: room.id }, data: { messages: [...cur, ...add].slice(-60) as unknown as Prisma.InputJsonValue, lastOurAt: new Date() } });
}

type RoomState = 'wait' | 'human' | 'turn' | 'bot' | 'marketer' | 'idle';
/** LastBy: 우리 쪽 마지막 답을 누가 보냈는지 — 봇(초안·서식) / 사람(직접 씀·내 문구·사진·CRM·숨고에서 직접) */
const BOT_KINDS = new Set(['bot', 'botEdit', 'form']);
/**
 * 관제 카드 상태
 * - human 마케터가 맡음(봇이 손 뗌) · wait 봇 초안·넘김 확인 기다림
 * - turn 고객이 마지막으로 말했고 아직 아무도 답 안 함
 * - bot / marketer 우리가 답한 지 10분 안 — 마지막 답을 봇이 보냈는지 사람이 보냈는지
 * - idle 우리가 답하고 10분이 지나 고객 답을 기다림
 */
/** 우리가 마지막으로 답한 때 — 대화 마지막 말이 우리 것인데 시간이 고객 말보다 앞이면(예전 기록) 고객 말 뒤로 본다 */
function ourAt(room: { lastOurAt: Date | null; lastCustomerAt: Date | null; messages: unknown }): number {
  const our = room.lastOurAt?.getTime() ?? 0;
  const cus = room.lastCustomerAt?.getTime() ?? 0;
  const msgs = Array.isArray(room.messages) ? (room.messages as { from?: string }[]) : [];
  const last = msgs.length ? msgs[msgs.length - 1].from : null;
  if (last === 'p' && our <= cus) return cus + 1000;
  if (last === 'c' && our > cus) return Math.min(our, cus - 1);
  return our;
}
function roomState(room: { humanTakeover: boolean; lastOurAt: Date | null; lastCustomerAt: Date | null; messages: unknown }, hasPending: boolean, lastBy: LastBy | null): RoomState {
  if (room.humanTakeover) return 'human';
  if (hasPending) return 'wait';
  const our = ourAt(room);
  const cus = room.lastCustomerAt?.getTime() ?? 0;
  if (cus > our) return 'turn';
  if (Date.now() - our > 10 * 60 * 1000) return 'idle';
  return lastBy?.who === 'bot' ? 'bot' : 'marketer';
}

/** 봇을 돌리는 PC 가 방의 대화를 올린다 → 방을 갱신하고, 답할 차례면 초안을 쓴다 */
/**
 * 수집 점검 — 숨고 채팅 목록에 보이는 「마지막 말」과 관제에 저장된 마지막 말을 견줘, 다른 방을 알려 준다.
 * (상담사가 먼저 읽어 「안 읽음」이 사라진 방, 우리가 답한 뒤 올라오지 않은 방을 찾아 다시 읽게 하려는 것)
 */
router.post('/rooms/check', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const raw = Array.isArray(req.body?.rows) ? (req.body.rows as unknown[]).slice(0, 60) : [];
  const rows = raw
    .map((x) => {
      const o = (x ?? {}) as { chatId?: unknown; preview?: unknown };
      return { chatId: String(o.chatId ?? '').trim(), preview: typeof o.preview === 'string' ? o.preview : '' };
    })
    .filter((r) => /^\d{1,30}$/.test(r.chatId));
  // 숨고 목록 줄의 고객번호·접속 중·즐겨찾기·고용 상태(확장이 화면 자료·실시간 신호에서 읽은 것) — 방에 적어 둔다
  const metaRaw = Array.isArray(req.body?.meta) ? (req.body.meta as unknown[]).slice(0, 80) : [];
  const meta = metaRaw
    .map((x) => {
      const o = (x ?? {}) as { chatId?: unknown; userId?: unknown; online?: unknown; onlineAt?: unknown; favorite?: unknown; hireStatus?: unknown; otherHire?: unknown };
      return {
        chatId: String(o.chatId ?? '').trim(),
        userId: typeof o.userId === 'string' && /^\d{1,30}$/.test(o.userId) ? o.userId : null,
        online: typeof o.online === 'boolean' ? o.online : null,
        onlineAt: Number.isFinite(Number(o.onlineAt)) && Number(o.onlineAt) > 0 ? new Date(Number(o.onlineAt)) : null,
        favorite: typeof o.favorite === 'boolean' ? o.favorite : null,
        hiredMe: typeof o.hireStatus === 'string' && /hired|complete|done|accepted/i.test(o.hireStatus),
      };
    })
    .filter((m) => /^\d{1,30}$/.test(m.chatId));
  if (!rows.length && !meta.length) {
    res.json({ checked: 0, known: 0, stale: [] });
    return;
  }
  const channel = req.body?.channel === 'miso' ? 'miso' : 'soomgo';
  if (meta.length) {
    const metaRooms = await prisma.aiChatbotRoom.findMany({
      where: { tenantId, channel, chatId: { in: meta.map((m) => m.chatId) }, endedAt: null },
      select: { id: true, chatId: true, customerUserId: true, customerOnline: true, customerOnlineAt: true, favorite: true, hiredAt: true },
    });
    const metaOf = new Map(meta.map((m) => [m.chatId, m]));
    const now = new Date();
    const changed: { channel: string; chatId: string }[] = [];
    for (const r of metaRooms) {
      const m = metaOf.get(r.chatId);
      if (!m) continue;
      const data: Prisma.AiChatbotRoomUpdateInput = {};
      if (m.userId && m.userId !== r.customerUserId) data.customerUserId = m.userId;
      if (m.online !== null) {
        // 접속 중 신호는 받은 때(onlineAt)가 있을 때만 새 값으로 본다 — 같은 값이면 확인 시각만 갱신
        if (m.online !== r.customerOnline) {
          data.customerOnline = m.online;
        }
        data.customerCheckedAt = m.onlineAt ?? now;
        if (m.online) data.customerOnlineAt = m.onlineAt ?? now;
      }
      if (m.favorite !== null && m.favorite !== r.favorite) data.favorite = m.favorite;
      if (m.hiredMe && !r.hiredAt) {
        data.hiredAt = now;
        data.endedAt = now;
        data.endedReason = 'hired_me';
      }
      if (Object.keys(data).length) await prisma.aiChatbotRoom.update({ where: { id: r.id }, data });
      // 화면에 보이는 것이 바뀐 방만 알린다(확인 시각만 바뀐 것은 빼고)
      if (data.customerOnline !== undefined || data.favorite !== undefined || data.hiredAt !== undefined) changed.push({ channel, chatId: r.chatId });
    }
    if (changed.length) notifyBot(tenantId, 'rooms', changed);
  }
  if (!rows.length) {
    res.json({ checked: 0, known: 0, stale: [] });
    return;
  }
  const rooms = await prisma.aiChatbotRoom.findMany({
    where: { tenantId, channel, chatId: { in: rows.map((r) => r.chatId) }, endedAt: null },
    select: { chatId: true, messages: true },
  });
  const byId = new Map(rooms.map((r) => [r.chatId, r]));
  const flat = (t: string) => t.replace(/\s+/g, '').replace(/…$/, '');
  const stale: string[] = [];
  let known = 0;
  for (const row of rows) {
    const room = byId.get(row.chatId);
    if (!room) continue;
    known++;
    const p = flat(row.preview);
    // 사진·견적·고용 안내처럼 글이 아닌 줄, 너무 짧은 줄은 견줄 수 없다
    if (p.length < 4 || /^(사진|이미지|동영상|파일)|견적을|고용|채팅방을나갔/.test(p)) continue;
    const head = p.slice(0, 16);
    const last = displayTurns(room.messages, 80).slice(-4).map((m) => flat(m.text));
    if (!last.some((t) => t.includes(head) || (t.length >= 4 && p.includes(t.slice(0, 16))))) stale.push(row.chatId);
  }
  res.json({ checked: rows.length, known, stale });
});

/** 같은 방을 두 곳(봇 돌리는 창·상담 창)에서 동시에 올려도 초안이 두 번 써지지 않게 — 방마다 차례로 처리한다 */
const roomSyncQueue = new Map<string, Promise<unknown>>();
function inRoomOrder<T>(key: string, job: () => Promise<T>): Promise<T> {
  const prev = roomSyncQueue.get(key) ?? Promise.resolve();
  const next = prev.catch(() => undefined).then(job);
  roomSyncQueue.set(key, next);
  void next.catch(() => undefined).finally(() => {
    if (roomSyncQueue.get(key) === next) roomSyncQueue.delete(key);
  });
  return next;
}

router.post('/rooms/sync', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  if (!(await isAdmin(userOf(req)))) {
    res.status(403).json({ error: '관리자만 할 수 있어요.' });
    return;
  }
  await inRoomOrder(`${tenantId}:${req.body?.channel === 'miso' ? 'miso' : 'soomgo'}:${String(req.body?.chatId ?? '')}`, () => syncRoom(req, res, tenantId));
});

/**
 * 상담 창에서 지금 열려 있는 숨고 방의 대화를 그대로 올린다 — 상담사가 보고 있는 방은 「안 읽음」 표시가 없어
 * 봇 돌리기가 놓치기 때문에, CRM 을 쓰는 직원 누구의 화면에서든 올릴 수 있게 한다(화면을 옮기지 않고 읽기만 한다).
 */
router.post('/rooms/observe', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  await inRoomOrder(`${tenantId}:${req.body?.channel === 'miso' ? 'miso' : 'soomgo'}:${String(req.body?.chatId ?? '')}`, () => syncRoom(req, res, tenantId));
});

async function syncRoom(req: Request, res: Response, tenantId: string): Promise<void> {
  const brandId = typeof req.body?.operatingCompanyId === 'string' ? req.body.operatingCompanyId : '';
  const chatId = String(req.body?.chatId ?? '').trim();
  if (!brandId || !/^\d{1,30}$/.test(chatId)) {
    res.status(400).json({ error: '브랜드와 채팅방을 확인하지 못했어요.' });
    return;
  }
  const channel = req.body?.channel === 'miso' ? 'miso' : 'soomgo';
  const rawName = typeof req.body?.customerName === 'string' ? req.body.customerName.trim().slice(0, 40) : '';
  const masked = displayTurns(req.body?.messages, 60);
  const lastFrom = masked.length ? masked[masked.length - 1].from : null;
  const now = new Date();
  const existing = await prisma.aiChatbotRoom.findFirst({ where: { tenantId, channel, chatId } });
  // 다시 읽기만(사진 채우기 등) — 대화 내용만 바꾸고, 시간·초안·끝내기는 건드리지 않는다
  if (req.body?.refreshOnly === true) {
    if (!existing || !masked.length) {
      res.json({ roomId: existing?.id ?? null, ended: null, draft: null });
      return;
    }
    await prisma.aiChatbotRoom.update({
      where: { id: existing.id },
      data: {
        messages: masked as unknown as Prisma.InputJsonValue,
        ...(typeof req.body?.requestInfo === 'string' && req.body.requestInfo.trim() ? { requestInfo: req.body.requestInfo.trim().slice(0, 1900) } : {}),
      },
    });
    notifyBot(tenantId, 'rooms', [{ channel, chatId }]);
    res.json({ roomId: existing.id, ended: null, draft: null });
    return;
  }
  const prevCount = existing && Array.isArray(existing.messages) ? (existing.messages as unknown[]).length : 0;
  const newCustomer = lastFrom === 'c' && (!existing || masked.length !== prevCount);
  // 「내 고용」: 처음 보이면 방을 닫고(hiredAt 기록), 그 뒤 고객이 다시 말을 걸면 되살려 사후관리 지침으로 답한다
  const hiredMe = req.body?.hiredMe === true;
  const firstHire = hiredMe && !existing?.hiredAt;
  // 고객이 「다른 업체로 정했다」고 말하면(숨고 고용 표시가 없어도) 타업체 고용으로 닫는다 — 관제 「타업체 고용」 필터에서만 보인다
  const lostByText = newCustomer && !hiredMe && readLostToOther(masked[masked.length - 1]?.text);
  const ended = firstHire ? 'hired_me' : !hiredMe && (req.body?.hiredOther === true || lostByText) ? 'hired_other' : null;
  // 고객이 말한 적 없는 방(우리 견적·자동 안내만 있는 방)은 관제에 올리지 않는다
  if (!existing && lastFrom !== 'c') {
    res.json({ roomId: null, ended, draft: 'not_customer' });
    return;
  }
  const data = {
    operatingCompanyId: brandId,
    customerLabel: rawName || existing?.customerLabel || '고객',
    meta: typeof req.body?.meta === 'string' && req.body.meta.trim() ? req.body.meta.trim().slice(0, 120) : (existing?.meta ?? null),
    messages: masked as unknown as Prisma.InputJsonValue,
    ...(typeof req.body?.requestInfo === 'string' && req.body.requestInfo.trim() ? { requestInfo: req.body.requestInfo.trim().slice(0, 1900) } : {}),
    ...(newCustomer ? { lastCustomerAt: now, nudges: 0 } : {}),
    // 우리 말(봇·마케터가 숨고에서 바로 보낸 것 포함)이 새로 붙으면 그때를 「우리가 마지막으로 답한 때」로 적는다
    ...(lastFrom === 'p' && (!existing?.lastOurAt || masked.length !== prevCount) ? { lastOurAt: now } : {}),
    // 고용으로 끝난 방은 끝난 채로, 고객이 다시 말을 걸면 끝난 방을 되살린다(내 고용 방은 사후관리로)
    ...(ended ? { endedAt: existing?.endedAt ?? now, endedReason: ended } : newCustomer ? { endedAt: null, endedReason: null } : {}),
    ...(firstHire ? { hiredAt: now } : {}),
  };
  const room = existing ? await prisma.aiChatbotRoom.update({ where: { id: existing.id }, data }) : await prisma.aiChatbotRoom.create({ data: { tenantId, channel, chatId, ...data } });
  // 사람이 이미 직접 답한 고객 말의 초안은 「기록만」으로 넘긴다(확인 기다림에 쌓이지 않게) — 실제로 보낸 답도 같이 적어 둔다
  await passAnsweredDrafts(tenantId, chatId, req.body?.messages, rawName, channel);
  notifyBot(tenantId, 'rooms', [{ channel, chatId }]);
  // 사람이 맡은 방도 추천 답은 쓴다(CRM·관제 「직접 답하기」 칸에 들어간다) — 보내기는 늘 사람이
  const wantDraft = !ended && lastFrom === 'c';
  // 대화를 올린 쪽(숨고·미소 창)은 초안을 기다리지 않고 바로 다음 방으로 간다 — 초안은 뒤에서 쓰고, 다 쓰면 관제에 알린다.
  // (같은 방의 다음 올리기는 이 초안이 끝난 뒤에 처리된다 — 방마다 차례는 그대로)
  res.json({ roomId: room.id, ended, draft: wantDraft ? 'writing' : null });
  if (wantDraft) await draftInBackground({ tenantId, brandId, chatId, channel, roomId: room.id, roomStep: room.step, rawMessages: req.body?.messages, customerName: rawName || null, human: room.humanTakeover });
}

/** 초안 쓰기(응답을 보낸 뒤에 돈다) — 실패해도 조용히 넘어가고, 끝나면 관제를 새로 그리게 알린다 */
async function draftInBackground(a: { tenantId: string; brandId: string; chatId: string; channel: string; roomId: string; roomStep: number; rawMessages: unknown; customerName: string | null; human?: boolean }): Promise<void> {
  try {
    const draft = await makeDraft({ tenantId: a.tenantId, brandId: a.brandId, chatId: a.chatId, rawMessages: a.rawMessages, customerName: a.customerName, channel: a.channel, human: a.human });
    if ('item' in draft && draft.step > a.roomStep) await prisma.aiChatbotRoom.update({ where: { id: a.roomId }, data: { step: draft.step } });
    if ('error' in draft) console.warn('[ai-chatbot] 초안 쓰기 실패', a.channel, a.chatId, draft.error);
  } catch (e) {
    console.warn('[ai-chatbot] 초안 쓰기 오류', a.channel, a.chatId, e instanceof Error ? e.message : e);
  }
  notifyBot(a.tenantId, 'rooms', [{ channel: a.channel, chatId: a.chatId }]);
}

/**
 * 실시간으로 받은 글 붙이기 — 숨고가 알려 준 새 글(내용 포함)을 방에 들어가지 않고 관제 대화에 바로 붙인다.
 * 여러 방의 글을 한 번에 받아 방마다 따로(동시에) 처리한다. 숨고 창은 보낼 때만 쓰면 된다.
 * 관제에 아직 없는 방·끝난 방은 붙이지 않고 needRead 로 돌려준다(요청서까지 한 번 제대로 읽어야 한다).
 */
router.post('/rooms/live', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  if (!(await isAdmin(userOf(req)))) {
    res.status(403).json({ error: '관리자만 할 수 있어요.' });
    return;
  }
  const brandId = typeof req.body?.operatingCompanyId === 'string' ? req.body.operatingCompanyId : '';
  const channel = req.body?.channel === 'miso' ? 'miso' : 'soomgo';
  const raw: unknown[] = Array.isArray(req.body?.events) ? req.body.events.slice(0, 200) : [];
  if (!brandId) {
    res.status(400).json({ error: '브랜드를 확인하지 못했어요.' });
    return;
  }
  type Ev = { chatId: string; from: 'c' | 'p'; text: string; at: number; name: string; images: string[] };
  const byRoom = new Map<string, Ev[]>();
  for (const x of raw) {
    const o = (x ?? {}) as { chatId?: unknown; from?: unknown; text?: unknown; at?: unknown; name?: unknown; images?: unknown };
    const chatId = String(o.chatId ?? '').trim();
    const text = typeof o.text === 'string' ? o.text.trim().slice(0, 3000) : '';
    if (!/^\d{1,30}$/.test(chatId) || (o.from !== 'c' && o.from !== 'p') || !text) continue;
    const list = byRoom.get(chatId) ?? [];
    list.push({ chatId, from: o.from, text, at: Number(o.at) || 0, name: typeof o.name === 'string' ? o.name.trim().slice(0, 40) : '', images: turnImages(o.images) });
    byRoom.set(chatId, list);
  }
  const flat = (v: string) => v.replace(/\s+/g, '');
  const results = await Promise.all(
    [...byRoom.entries()].map(([chatId, events]) =>
      inRoomOrder(`${tenantId}:${channel}:${chatId}`, async (): Promise<{ chatId: string; appended: number; needRead: boolean; draft: boolean; job: (() => Promise<void>) | null }> => {
        const room = await prisma.aiChatbotRoom.findFirst({ where: { tenantId, channel, chatId } });
        if (!room || room.endedAt) return { chatId, appended: 0, needRead: true, draft: false, job: null };
        const have = displayTurns(room.messages, 200);
        const tail = have.slice(-12);
        const fresh: BotTurn[] = [];
        for (const e of [...events].sort((a, b) => a.at - b.at)) {
          const key = flat(e.text);
          if (e.images.length) {
            // 사진은 글이 모두 「[사진]」이라 사진 주소(꼬리표 뺀 것)로 같은 사진인지 본다
            const pic = (u: string) => u.split('?')[0];
            const mine = e.images.map(pic);
            if ([...tail, ...fresh].some((t) => t.from === e.from && (t.images ?? []).some((u) => mine.includes(pic(u))))) continue;
            fresh.push({ from: e.from, text: e.text, images: e.images });
            continue;
          }
          // 이미 올라와 있는 말(방에 들어가 읽은 것·열어 둔 방 올리기와 겹침)은 다시 붙이지 않는다
          if ([...tail, ...fresh].some((t) => t.from === e.from && (flat(t.text) === key || (key.length >= 20 && flat(t.text).includes(key))))) continue;
          fresh.push({ from: e.from, text: e.text });
        }
        if (!fresh.length) return { chatId, appended: 0, needRead: false, draft: false, job: null };
        const merged = [...have, ...fresh].slice(-200);
        const lastFrom = merged[merged.length - 1].from;
        const now = new Date();
        const gotCustomer = fresh.some((t) => t.from === 'c');
        const name = [...events].reverse().find((e) => e.name)?.name ?? '';
        await prisma.aiChatbotRoom.update({
          where: { id: room.id },
          data: {
            messages: merged as unknown as Prisma.InputJsonValue,
            ...(gotCustomer ? { lastCustomerAt: now, nudges: 0 } : {}),
            ...(fresh.some((t) => t.from === 'p') ? { lastOurAt: now } : {}),
          },
        });
        const label = room.customerLabel && room.customerLabel !== '고객' ? room.customerLabel : name;
        await passAnsweredDrafts(tenantId, chatId, merged, label, channel);
        const want = lastFrom === 'c' && Boolean(room.operatingCompanyId ?? brandId);
        return {
          chatId,
          appended: fresh.length,
          needRead: false,
          draft: want,
          job: want ? () => draftInBackground({ tenantId, brandId: room.operatingCompanyId ?? brandId, chatId, channel, roomId: room.id, roomStep: room.step, rawMessages: merged, customerName: label || null, human: room.humanTakeover }) : null,
        };
      }),
    ),
  );
  const touched = results.filter((r) => r.appended > 0 || r.draft);
  if (touched.length) notifyBot(tenantId, 'rooms', touched.map((r) => ({ channel, chatId: r.chatId })));
  res.json({
    appended: results.reduce((n, r) => n + r.appended, 0),
    rooms: results.filter((r) => r.appended > 0).length,
    drafting: results.filter((r) => r.draft).length,
    needRead: results.filter((r) => r.needRead).map((r) => r.chatId),
  });
  // 초안은 방마다 따로, 동시에 쓴다(같은 방의 다음 글은 그 방 차례를 기다린다)
  for (const r of results) if (r.job) void inRoomOrder(`${tenantId}:${channel}:${r.chatId}`, r.job);
});

/**
 * 숨고에서 「이미 나간 채팅방」으로 뜨는 방 — 다시 들어갈 수 없으니 관제에서 뺀다(끝난 대화로).
 * 확인 기다리던 초안·보내기로 한 글도 거둔다(보낼 수 없다).
 */
router.post('/rooms/left', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  if (!(await isAdmin(userOf(req)))) {
    res.status(403).json({ error: '관리자만 할 수 있어요.' });
    return;
  }
  const chatId = String(req.body?.chatId ?? '').trim();
  const channel = req.body?.channel === 'miso' ? 'miso' : 'soomgo';
  if (!/^\d{1,30}$/.test(chatId)) {
    res.status(400).json({ error: '채팅방을 확인하지 못했어요.' });
    return;
  }
  const now = new Date();
  const r = await prisma.aiChatbotRoom.updateMany({ where: { tenantId, channel, chatId, endedAt: null }, data: { endedAt: now, endedReason: 'left' } });
  await prisma.aiChatbotDraft.updateMany({
    where: { tenantId, channel, chatId, status: { in: ['PENDING', 'APPROVED'] } },
    data: { status: 'DISMISSED', decidedVia: 'auto', decidedAt: now, error: '이미 나간 채팅방' },
  });
  if (r.count) notifyBot(tenantId, 'rooms', [{ channel, chatId }]);
  res.json({ ended: r.count });
});

/** 같은 호출을 되풀이하지 않게 — 업체·채널·이유마다 30분에 한 번 */
const alertSentAt = new Map<string, number>();
const ALERT_EVERY_MS = 30 * 60_000;

/** 사람 호출 — 관제를 보고 있는 화면에는 바로 띄우고, 휴대폰(청소비서 앱)으로도 알린다 */
async function callHuman(tenantId: string, userIds: string[], title: string, body: string): Promise<number> {
  broadcastJsonToStaff({ type: 'aibot:alert', title, body }, tenantId);
  void telegramBotStopped(tenantId, title, body);
  const ids = [...new Set(userIds.filter(Boolean))];
  if (!ids.length) return 0;
  const push = Object.fromEntries(ids.map((id) => [id, { kind: 'message' as const, title, body, path: '/admin/ai-chatbot?view=control', tag: 'aibot-alert' }]));
  await notifyStaffAppFcmRefresh(ids, new Map(ids.map((id) => [id, tenantId])), push, { skipKindPolicy: true }).catch((e) => console.warn('[ai-chatbot] 호출 알림 실패', e instanceof Error ? e.message : e));
  return ids.length;
}

/**
 * 수집하는 컴퓨터 — 업체마다 한 대를 정해 두고 그 컴퓨터만 봇(숨고·미소 창 움직이기)을 돌린다.
 * 정한 값은 업체 설정에 저장한다(서버를 다시 켜도 그대로). 아직 정한 적이 없으면 처음 봇을 돌린 컴퓨터로 잡는다.
 * 다른 컴퓨터는 관제를 열어도 보기만 한다 — 「이 컴퓨터에서 수집하기」를 눌러야 바뀐다.
 */
const RUNNER_KEY = 'aiChatbotRunner';
type RunnerSlot = { deviceId: string; name: string; setAt: string };
/**
 * deviceId 가 기본 수집 컴퓨터(미소 + 따로 정하지 않은 브랜드의 숨고).
 * brands: 숨고는 창 하나에 계정 하나라, 브랜드마다 다른 컴퓨터(또는 같은 맥의 다른 크롬 프로필)를 정할 수 있다.
 */
type RunnerPick = RunnerSlot & { /** 봇 켜짐 — 꺼 두면 수집하는 컴퓨터도 쉰다 */ on: boolean; brands: Record<string, RunnerSlot> };
const runnerPicks = new Map<string, { at: number; pick: RunnerPick | null }>();
/** 컴퓨터마다 마지막으로 소식이 온 때(서버 메모리) */
const runnerSeen = new Map<string, number>();
const runnerDownAlert = new Map<string, number>();
const cleanDevice = (v: unknown) => (typeof v === 'string' ? v.trim().replace(/[^A-Za-z0-9_-]/g, '').slice(0, 60) : '');
const cleanDeviceName = (v: unknown) => (typeof v === 'string' ? v.replace(/[\r\n\t]/g, ' ').trim().slice(0, 30) : '') || '이름 없는 컴퓨터';
const cleanBrandKey = (v: unknown) => (typeof v === 'string' ? v.trim().replace(/[^A-Za-z0-9_-]/g, '').slice(0, 60) : '');
async function loadRunnerPick(tenantId: string, fresh = false): Promise<RunnerPick | null> {
  const c = runnerPicks.get(tenantId);
  if (!fresh && c && Date.now() - c.at < 15_000) return c.pick;
  const t = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { config: true } });
  const raw = ((t?.config ?? {}) as Record<string, unknown>)[RUNNER_KEY] as (Partial<RunnerPick> & { brands?: Record<string, Partial<RunnerSlot>> }) | undefined;
  const brands: Record<string, RunnerSlot> = {};
  for (const [k, v] of Object.entries(raw?.brands ?? {})) {
    const id = cleanDevice(v?.deviceId);
    if (cleanBrandKey(k) && id) brands[cleanBrandKey(k)] = { deviceId: id, name: cleanDeviceName(v?.name), setAt: String(v?.setAt ?? '') };
  }
  const pick = raw && cleanDevice(raw.deviceId) ? { deviceId: cleanDevice(raw.deviceId), name: cleanDeviceName(raw.name), setAt: String(raw.setAt ?? ''), on: raw.on !== false, brands } : null;
  runnerPicks.set(tenantId, { at: Date.now(), pick });
  return pick;
}
async function writeRunnerPick(tenantId: string, pick: RunnerPick): Promise<RunnerPick> {
  await prisma.$transaction(async (tx) => {
    const t = await tx.tenant.findUnique({ where: { id: tenantId }, select: { config: true } });
    await tx.tenant.update({ where: { id: tenantId }, data: { config: { ...((t?.config ?? {}) as Record<string, unknown>), [RUNNER_KEY]: pick } as Prisma.InputJsonValue } });
  });
  runnerPicks.set(tenantId, { at: Date.now(), pick });
  return pick;
}
async function saveRunnerPick(tenantId: string, deviceId: string, name: string, on = true, keepSetAt?: string): Promise<RunnerPick> {
  const old = await loadRunnerPick(tenantId, true);
  return writeRunnerPick(tenantId, { deviceId, name, setAt: keepSetAt || new Date().toISOString(), on, brands: old?.brands ?? {} });
}
/** 이 채널·브랜드를 맡은 컴퓨터 — 숨고는 브랜드마다 따로 정했으면 그 컴퓨터, 아니면 기본 */
function slotFor(pick: RunnerPick, channel: string, brandId: string | null): RunnerSlot {
  return channel !== 'miso' && brandId && pick.brands[brandId] ? pick.brands[brandId] : pick;
}
const quietOf = (tenantId: string, deviceId: string) => {
  const seen = runnerSeen.get(`${tenantId}|${deviceId}`);
  return seen ? Math.round((Date.now() - seen) / 1000) : null;
};
const runnerView = (tenantId: string, pick: RunnerPick | null, device: string, channel = 'soomgo', brandId: string | null = null) => {
  if (!pick) return { mine: false, runner: null, brands: [] as { brandId: string; name: string; mine: boolean; quietSec: number | null }[] };
  const slot = slotFor(pick, channel, brandId);
  return {
    mine: Boolean(device && slot.deviceId === device),
    runner: { name: slot.name, setAt: slot.setAt, on: pick.on, quietSec: quietOf(tenantId, slot.deviceId) },
    // 기본 수집 컴퓨터 — 브랜드별로 정하지 않은 숨고와 미소
    base: { name: pick.name, mine: Boolean(device && pick.deviceId === device), quietSec: quietOf(tenantId, pick.deviceId) },
    // 숨고를 따로 맡긴 브랜드
    brands: Object.entries(pick.brands).map(([bid, b]) => ({ brandId: bid, name: b.name, mine: Boolean(device && b.deviceId === device), quietSec: quietOf(tenantId, b.deviceId) })),
  };
};

/** 봇을 돌리려는 컴퓨터가 20초마다 묻는다 — 「수집하는 컴퓨터」로 정해진 컴퓨터만 mine:true */
router.post('/runner/seat', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const b = (req.body ?? {}) as { device?: unknown; name?: unknown; release?: unknown; channel?: unknown; brandId?: unknown };
  const device = cleanDevice(b.device);
  const channel = b.channel === 'miso' ? 'miso' : 'soomgo';
  const brandId = cleanBrandKey(b.brandId) || null;
  if (!device) {
    res.status(400).json({ error: '컴퓨터 표시가 없어요.' });
    return;
  }
  let pick = await loadRunnerPick(tenantId);
  if (b.release === true) {
    res.json(runnerView(tenantId, pick, '', channel, brandId));
    return;
  }
  // 아직 정한 적이 없으면 처음 봇을 돌린 컴퓨터로 잡는다(관리자만)
  if (!pick && (await isAdmin(userOf(req)))) pick = await saveRunnerPick(tenantId, device, cleanDeviceName(b.name));
  if (pick) {
    const slot = slotFor(pick, channel, brandId);
    // 맡은 컴퓨터든 아니든, 정해 둔 컴퓨터 가운데 하나면 소식을 적어 둔다
    if (pick.deviceId === device || Object.values(pick.brands).some((x) => x.deviceId === device)) runnerSeen.set(`${tenantId}|${device}`, Date.now());
    if (slot.deviceId !== device) {
      // 다른 컴퓨터가 물어 왔는데 맡은 컴퓨터가 5분 넘게 소식이 없으면 사람을 부른다(30분에 한 번)
      const seen = runnerSeen.get(`${tenantId}|${slot.deviceId}`) ?? 0;
      const quiet = Date.now() - (seen || BOOT_AT);
      const key = `${tenantId}|${slot.deviceId}`;
      if (pick.on && quiet > 5 * 60_000 && Date.now() - (runnerDownAlert.get(key) ?? 0) > 30 * 60_000) {
        runnerDownAlert.set(key, Date.now());
        void telegramBotStopped(tenantId, '수집하는 컴퓨터가 멈춘 것 같아요', `「${slot.name}」에서 ${Math.round(quiet / 60_000)}분째 소식이 없어요. 그 컴퓨터의 관제 화면과 봇 스위치를 확인해 주세요.`);
      }
    }
  }
  res.json(runnerView(tenantId, pick, device, channel, brandId));
});
const BOOT_AT = Date.now();

/** 지금 어느 컴퓨터가 수집하는지 */
router.get('/runner', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  res.json(runnerView(tenantId, await loadRunnerPick(tenantId), cleanDevice(req.query.device), req.query.channel === 'miso' ? 'miso' : 'soomgo', cleanBrandKey(req.query.brand) || null));
});

/** 봇 켜기·끄기 — 어느 컴퓨터에서 눌러도 수집하는 컴퓨터가 따른다(관리자) */
router.post('/runner/power', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  if (!(await isAdmin(userOf(req)))) {
    res.status(403).json({ error: '관리자만 할 수 있어요.' });
    return;
  }
  const old = await loadRunnerPick(tenantId, true);
  if (!old) {
    res.status(400).json({ error: '먼저 수집하는 컴퓨터를 정해 주세요.' });
    return;
  }
  const pick = await saveRunnerPick(tenantId, old.deviceId, old.name, req.body?.on === true, old.setAt);
  broadcastJsonToStaff({ type: 'aibot:runner' }, tenantId);
  res.json(runnerView(tenantId, pick, cleanDevice(req.body?.device)));
});

/** 「이 컴퓨터에서 수집하기」 — 수집하는 컴퓨터를 바꾼다(관리자) */
router.post('/runner/choose', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  if (!(await isAdmin(userOf(req)))) {
    res.status(403).json({ error: '관리자만 할 수 있어요.' });
    return;
  }
  const device = cleanDevice(req.body?.device);
  if (!device) {
    res.status(400).json({ error: '컴퓨터 표시가 없어요.' });
    return;
  }
  const old = await loadRunnerPick(tenantId, true);
  const brandId = cleanBrandKey(req.body?.brandId) || null;
  let pick: RunnerPick;
  if (brandId) {
    // 이 브랜드의 숨고만 이 컴퓨터(크롬 프로필)에서 — 기본 수집 컴퓨터가 없으면 기본으로도 잡는다
    const base = old ?? { deviceId: device, name: cleanDeviceName(req.body?.name), setAt: new Date().toISOString(), on: true, brands: {} };
    const brands = { ...base.brands };
    if (req.body?.clear === true) delete brands[brandId];
    else brands[brandId] = { deviceId: device, name: cleanDeviceName(req.body?.name), setAt: new Date().toISOString() };
    pick = await writeRunnerPick(tenantId, { ...base, brands });
  } else {
    pick = await saveRunnerPick(tenantId, device, cleanDeviceName(req.body?.name), old ? old.on : true);
  }
  runnerSeen.set(`${tenantId}|${device}`, Date.now());
  broadcastJsonToStaff({ type: 'aibot:runner' }, tenantId);
  res.json(runnerView(tenantId, pick, device, 'soomgo', brandId));
});

/**
 * 봇이 스스로 못 푸는 일이 생겼을 때 사람을 부른다 — 로그인이 풀렸는데 자동 로그인이 안 됨, 창을 다시 못 띄움.
 * 업체 관리자 모두에게 간다. test:true 면 누른 사람에게만 간다(시험).
 */
router.post('/alert', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const me = userOf(req);
  if (!(await isAdmin(me))) {
    res.status(403).json({ error: '관리자만 할 수 있어요.' });
    return;
  }
  const channel = req.body?.channel === 'miso' ? '미소' : '숨고';
  const reason = req.body?.reason === 'window' ? 'window' : 'login';
  const brand = typeof req.body?.brandName === 'string' ? req.body.brandName.trim().slice(0, 30) : '';
  const where = brand ? `${channel}(${brand})` : channel;
  const title = 'AI 상담봇이 멈췄어요';
  const body = reason === 'window' ? `${where} 창을 다시 띄우지 못했어요. 봇 컴퓨터를 확인해 주세요.` : `${where} 로그인이 풀렸어요. 봇 컴퓨터에서 로그인해 주세요.`;
  if (req.body?.test === true) {
    const sent = await callHuman(tenantId, [me.userId], '[시험] ' + title, body);
    res.json({ sent, skipped: false });
    return;
  }
  const key = `${tenantId}:${channel}:${reason}:${brand}`;
  if (Date.now() - (alertSentAt.get(key) ?? 0) < ALERT_EVERY_MS) {
    res.json({ sent: 0, skipped: true });
    return;
  }
  alertSentAt.set(key, Date.now());
  const admins = await prisma.user.findMany({ where: { tenantId, role: 'ADMIN', isActive: true }, select: { id: true }, take: 30 });
  const sent = await callHuman(tenantId, [me.userId, ...admins.map((u) => u.id)], title, body);
  res.json({ sent, skipped: false });
});

/**
 * 초안 따라잡기 — 고객이 마지막으로 말한 방(24시간 안)인데 그 말 뒤에 쓴 초안이 하나도 없으면 미리 쓴다.
 * (실시간 글 붙이기가 놓쳤거나, 키가 없던 동안 들어온 글 등) 한 바퀴에 3방까지, 같은 방은 10분에 한 번만 시도.
 * 사람이 맡은 방도 추천 답만 쓴다(자동 보내기·텔레그램 알림 없음).
 */
const catchUpTried = new Map<string, number>();
let catchUpRunning = false;
async function catchUpDrafts(tenantId: string): Promise<number> {
  if (catchUpRunning) return 0;
  catchUpRunning = true;
  try {
    const since = new Date(Date.now() - 24 * 3600_000);
    // 대화 전체는 실제로 초안을 쓸 방만 읽는다(목록을 부를 때마다 도는 일이라)
    const rooms = await prisma.aiChatbotRoom.findMany({
      where: { tenantId, endedAt: null, lastCustomerAt: { gte: since }, operatingCompanyId: { not: null } },
      orderBy: { lastCustomerAt: 'desc' },
      take: 60,
      omit: { messages: true },
    });
    const digestOf = await loadRoomDigests(rooms);
    const waiting = rooms.filter(
      (r) => digestOf.get(r.id)?.lastTalkFrom === 'c' && r.lastCustomerAt && Date.now() - (catchUpTried.get(`${tenantId}|${r.id}`) ?? 0) >= 10 * 60_000,
    );
    if (!waiting.length) return 0;
    const written = await prisma.aiChatbotDraft.groupBy({
      by: ['channel', 'chatId'],
      where: { tenantId, chatId: { in: waiting.map((r) => r.chatId) } },
      _max: { createdAt: true },
    });
    const lastDraftAt = new Map(written.map((w) => [`${w.channel}|${w.chatId}`, w._max.createdAt?.getTime() ?? 0]));
    let done = 0;
    for (const room of waiting) {
      if (done >= 3) break;
      if (!room.lastCustomerAt) continue;
      if ((lastDraftAt.get(`${room.channel}|${room.chatId}`) ?? 0) >= room.lastCustomerAt.getTime() - 1000) continue;
      // 앞 방 초안을 쓰는 사이 생겼을 수 있어 쓰기 직전에 한 번 더 본다
      const after = await prisma.aiChatbotDraft.count({ where: { tenantId, channel: room.channel, chatId: room.chatId, createdAt: { gte: new Date(room.lastCustomerAt.getTime() - 1000) } } });
      if (after) continue;
      const full = await prisma.aiChatbotRoom.findUnique({ where: { id: room.id }, select: { messages: true } });
      if (!full) continue;
      catchUpTried.set(`${tenantId}|${room.id}`, Date.now());
      await draftInBackground({ tenantId, brandId: room.operatingCompanyId as string, chatId: room.chatId, channel: room.channel, roomId: room.id, roomStep: room.step, rawMessages: full.messages, customerName: room.customerLabel && room.customerLabel !== '고객' ? room.customerLabel : null, human: true }); // 늦게 쓰는 초안은 자동으로 보내지 않는다
      done += 1;
    }
    if (catchUpTried.size > 2000) catchUpTried.clear();
    return done;
  } finally {
    catchUpRunning = false;
  }
}

/** 한 바퀴마다: 답 없는 방에 한 번씩 여쭙는 초안을 쓰고(1·2시간), 3시간이면 끝낸다 */
router.post('/rooms/tick', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  if (!(await isAdmin(userOf(req)))) {
    res.status(403).json({ error: '관리자만 할 수 있어요.' });
    return;
  }
  const rooms = await prisma.aiChatbotRoom.findMany({ where: { tenantId, endedAt: null, humanTakeover: false, lastOurAt: { not: null } }, take: 200 });
  const now = Date.now();
  let ended = 0;
  let nudged = 0;
  const touched: { channel: string; chatId: string }[] = [];
  for (const room of rooms) {
    const our = ourAt(room);
    const cus = room.lastCustomerAt?.getTime() ?? 0;
    if (cus > our) continue; // 고객이 마지막으로 말한 방은 우리가 답할 차례
    // 고객이 마지막으로 말한 뒤(없으면 우리가 처음 답한 뒤) 얼마나 조용했는지
    const quietSince = cus || our;
    const quiet = now - quietSince;
    // 고용된 고객(사후관리) 방은 「답 없으세요?」를 묻지 않고, 조용해지면 다시 닫는다(고객이 또 말하면 되살아난다)
    if (room.hiredAt) {
      if (quiet >= END_AFTER_MS) {
        await prisma.aiChatbotRoom.update({ where: { id: room.id }, data: { endedAt: new Date(), endedReason: 'hired_me' } });
        ended += 1;
        touched.push(room);
      }
      continue;
    }
    if (quiet >= END_AFTER_MS) {
      await prisma.aiChatbotRoom.update({ where: { id: room.id }, data: { endedAt: new Date(), endedReason: 'no_reply' } });
      await prisma.aiChatbotDraft.updateMany({ where: { tenantId, channel: room.channel, chatId: room.chatId, status: 'PENDING' }, data: { status: 'DISMISSED', decidedVia: 'auto', decidedAt: new Date() } });
      ended += 1;
      touched.push(room);
      continue;
    }
    const due = Math.min(2, Math.floor(quiet / NUDGE_EVERY_MS));
    if (due > room.nudges && nudged < 2 && room.operatingCompanyId) {
      // 설정 「접속 중일 때만 재문의」 — 접속 아님이 확인된 방은 접속 중으로 바뀔 때까지 미룬다(모르면 그냥 보낸다)
      if (brandPresence(await loadBrandSettingsCached(tenantId, room.operatingCompanyId)).nudgeOnline && room.customerOnline === false) continue;
      // 이미 예약된(또는 취소한) 고객에게는 「답이 없으세요?」를 묻지 않는다
      const crm = (await matchRoomsToCrm(tenantId, [room]).catch(() => new Map())).get(room.id);
      if (crmMatchIsBooked(crm)) continue;
      const pending = await prisma.aiChatbotDraft.count({ where: { tenantId, channel: room.channel, chatId: room.chatId, status: { in: ['PENDING', 'APPROVED'] } } });
      if (pending) continue;
      const r = await makeDraft({ tenantId, brandId: room.operatingCompanyId, chatId: room.chatId, rawMessages: room.messages, customerName: room.customerLabel && room.customerLabel !== '고객' ? room.customerLabel : null, nudgeHours: due, channel: room.channel });
      // 근무 시간 밖이면(skipped: off) 횟수를 올리지 않는다 — 근무 시간에 다시 본다
      if ('item' in r || ('skipped' in r && r.skipped === 'duplicate')) {
        await prisma.aiChatbotRoom.update({ where: { id: room.id }, data: { nudges: due } });
        nudged += 1;
        touched.push(room);
      }
    }
  }
  if (touched.length) notifyBot(tenantId, 'rooms', touched);
  // 사람에게 넘겼는데 아직 답이 안 나간 방을 텔레그램으로 다시 알린다
  void telegramRemindHandoffs(tenantId).catch(() => 0);
  // 고객이 마지막으로 말했는데 그 말에 대한 초안이 없는 방은 미리 써 둔다 — 관제·CRM에서 방을 열면 바로 초안이 보이게
  void catchUpDrafts(tenantId).catch(() => 0);
  res.json({ ended, nudged });
});

/** 방 목록 — 실시간 알림 뒤 여러 화면이 한꺼번에 부르므로 업체마다 계산을 합치고, 글자로 만든 것까지 함께 쓴다 */
const coalesceRoomList = createTrailingCoalescer<string>();
type RoomKey = { channel: string; chatId: string };
/** 한 번에 골라 읽을 수 있는 방 수 — 넘으면 전체를 읽는다 */
const MAX_PICK = 40;
/** 「soomgo:123,miso:45」 → 방들. 잘못됐거나 너무 많으면 null(전체 읽기) */
function parseRoomKeys(raw: unknown): RoomKey[] | null {
  if (typeof raw !== 'string' || !raw) return null;
  const parts = [...new Set(raw.split(','))];
  if (parts.length > MAX_PICK) return null;
  const keys: RoomKey[] = [];
  for (const p of parts) {
    const m = /^([a-z]{1,20}):(\d{1,40})$/.exec(p);
    if (!m) return null;
    keys.push({ channel: m[1], chatId: m[2] });
  }
  return keys;
}
/** only 를 주면 그 방들만(끝난 방은 빠진다) — 한 줄 한 줄은 전체를 읽을 때와 똑같이 만든다 */
async function buildRoomListJson(tenantId: string, only: RoomKey[] | null = null, ended: 'hired_other' | null = null): Promise<string> {
  // ended=hired_other: 타업체 고용으로 닫힌 방(최근 60일)만 — 관제 「타업체 고용」 필터
  const where = ended ? { tenantId, endedReason: ended, endedAt: { gte: new Date(Date.now() - 60 * 24 * 3600_000) } } : { tenantId, endedAt: null, ...(only ? { OR: only } : {}) };
  const rooms = await prisma.aiChatbotRoom.findMany({ where, orderBy: { updatedAt: 'desc' }, take: 200, omit: { messages: true } });
  const [drafts, digestOf] = await Promise.all([
    prisma.aiChatbotDraft.findMany({
      where: { tenantId, status: { in: ['PENDING', 'APPROVED'] }, chatId: { in: rooms.map((r) => r.chatId) } },
      orderBy: { createdAt: 'desc' },
      select: DRAFT_SELECT,
    }),
    loadRoomDigests(rooms),
  ]);
  // 우리 쪽 마지막 답을 누가 보냈는지
  const lastByOf = await loadLastBys(tenantId, rooms, digestOf);
  // 서비스접수·부재보류에 같은 고객이 있으면 상태 이름표·진행 단계를 맞춘다
  const crmBy = await matchRoomsToCrm(tenantId, rooms).catch(() => new Map<string, Awaited<ReturnType<typeof matchRoomsToCrm>> extends Map<string, infer V> ? V : never>());
  const items = rooms.map((r) => {
    const crm = crmBy.get(r.id) ?? null;
    const digest = digestOf.get(r.id);
    const draft = drafts.find((d) => d.chatId === r.chatId && d.channel === r.channel && d.status === 'PENDING') ?? null;
    const sending = drafts.some((d) => d.chatId === r.chatId && d.channel === r.channel && d.status === 'APPROVED');
    const lastBy = lastByOf.get(r.id) ?? null;
    return {
      id: r.id,
      operatingCompanyId: r.operatingCompanyId,
      channel: r.channel,
      chatId: r.chatId,
      customerLabel: r.customerLabel,
      meta: r.meta,
      // 「[사진 N장]」 글만 있고 사진 주소가 없는 말이 있음 — 수집 쪽이 한가할 때 방을 다시 읽어 사진을 채운다
      photoGap: digest?.photoGap ?? false,
      // 요청서(평수·지역 등)를 아직 못 읽은 숨고 방 — 수집 쪽이 한가할 때 요청서를 다시 열어 읽는다
      requestGap: r.channel === 'soomgo' && !(r.requestInfo && r.requestInfo.trim()),
      step: crm?.step != null ? Math.max(r.step, crm.step) : r.step,
      crm,
      state: roomState({ ...r, messages: digest?.lastFrom ? [{ from: digest.lastFrom }] : [] }, Boolean(draft), lastBy),
      lastBy,
      takeoverBy: r.humanTakeover ? (r.takeoverByName ?? null) : null,
      takeoverById: r.humanTakeover ? (r.takeoverById ?? null) : null,
      takeoverAt: r.humanTakeover ? r.takeoverAt : null,
      humanTakeover: r.humanTakeover,
      // 고객이 우리를 고용한 방(사후관리) · 숨고 즐겨찾기 · 접속 중(null 모름) · 통화 원함
      hiredAt: r.hiredAt,
      callWantedAt: r.callWantedAt,
      favorite: r.favorite,
      online: r.customerOnline,
      onlineAt: r.customerOnlineAt,
      onlineCheckedAt: r.customerCheckedAt,
      sending,
      lastCustomer: digest?.lastCustomer ?? null,
      lastOur: digest?.lastOurText?.slice(0, 160) ?? null,
      lastCustomerAt: r.lastCustomerAt,
      lastOurAt: r.lastOurAt,
      // 목록에서 여는 초안 창은 앞 대화를 끝 6줄만 보여 준다 — 전체를 보내면 자료의 절반이 된다
      draft: draft && Array.isArray(draft.context) ? { ...draft, context: draft.context.slice(-6) } : draft,
    };
  });
  return JSON.stringify(items);
}

router.get('/rooms', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  // ?chats=soomgo:123,miso:45 — 바뀌었다고 알려 준 방만 읽는다
  const only = parseRoomKeys(req.query.chats);
  const ended = req.query.ended === 'hired_other' ? 'hired_other' : null;
  // 관제·CRM이 목록을 볼 때도 초안 없는 방을 미리 채운다(봇 근무 시간 밖이라 한 바퀴가 안 돌 때도)
  if (!ended) void catchUpDrafts(tenantId).catch(() => 0);
  const [items, canEdit, canWork] = await Promise.all([
    coalesceRoomList(`${tenantId}|${ended ?? ''}|${only ? only.map((k) => `${k.channel}:${k.chatId}`).sort().join(',') : ''}`, () => buildRoomListJson(tenantId, ended ? null : only, ended)),
    isAdmin(userOf(req)),
    canWorkRoom(userOf(req)),
  ]);
  // 내가 「닫기」한 방 — 목록 자체는 모두가 같이 쓰는 것이라 여기서 빼지 않고, 화면이 내 것만 가린다(닫은 뒤 고객이 새로 말하면 다시 보임)
  const me = userOf(req).userId;
  const hides = me
    ? await prisma.aiChatbotRoomHide
        .findMany({ where: { tenantId, userId: me, hiddenAt: { gte: new Date(Date.now() - 60 * 24 * 3600_000) } }, select: { roomId: true, hiddenAt: true }, take: 2000 })
        .catch(() => [])
    : [];
  const hidden = Object.fromEntries(hides.map((h) => [h.roomId, h.hiddenAt.toISOString()]));
  res.type('application/json').send(`{"items":${items},"canEdit":${JSON.stringify(canEdit)},"canWork":${JSON.stringify(canWork)},"hidden":${JSON.stringify(hidden)}}`);
});

/** 목록에서 「닫기」 — 나에게만 안 보인다(다른 직원 목록에는 그대로). 고객이 새로 말하면 내 목록에도 다시 나타난다 */
router.post('/rooms/:id/hide', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const me = userOf(req);
  if (!me.userId || !(await canWorkRoom(me))) {
    res.status(403).json({ error: '이 방을 다룰 권한이 없어요.' });
    return;
  }
  const room = await prisma.aiChatbotRoom.findFirst({ where: { id: req.params.id, tenantId }, select: { id: true, channel: true, chatId: true, customerLabel: true, operatingCompanyId: true } });
  if (!room) {
    res.status(404).json({ error: '대화를 찾지 못했어요.' });
    return;
  }
  const hiddenAt = new Date();
  await prisma.aiChatbotRoomHide.upsert({
    where: { roomId_userId: { roomId: room.id, userId: me.userId } },
    create: { tenantId, roomId: room.id, userId: me.userId, hiddenAt },
    update: { hiddenAt },
  });
  // auto: 답을 보낸 뒤 자동으로 닫힌 것 — 보낸 일이 이미 기록에 남으므로 따로 적지 않는다
  if (req.body?.auto !== true) {
    await logRoomEvent(tenantId, { roomId: room.id, channel: room.channel, chatId: room.chatId, customerLabel: room.customerLabel, operatingCompanyId: room.operatingCompanyId }, me.userId, 'hide', '내 목록에서만 닫음');
  }
  res.json({ ok: true, hiddenAt: hiddenAt.toISOString() });
});

router.get('/rooms/:id', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const r = await prisma.aiChatbotRoom.findFirst({ where: { id: req.params.id, tenantId } });
  if (!r) {
    res.status(404).json({ error: '대화를 찾지 못했어요.' });
    return;
  }
  const drafts = await prisma.aiChatbotDraft.findMany({ where: { tenantId, channel: r.channel, chatId: r.chatId }, orderBy: { createdAt: 'desc' }, take: 20, select: DRAFT_SELECT });
  // 우리가 보낸 글마다 「누가 보냈는지」를 붙인다(적어 둔 기록과 글이 같은 것)
  const logs = await prisma.chatSentLog.findMany({ where: { tenantId, channel: r.channel, chatId: r.chatId }, orderBy: { createdAt: 'desc' }, take: 200, select: { userName: true, kind: true, text: true, createdAt: true } });
  const byText = new Map<string, { userName: string; kind: string; at: Date }>();
  for (const l of logs) if (!byText.has(squash(l.text))) byText.set(squash(l.text), { userName: l.userName, kind: l.kind, at: l.createdAt });
  const messages = (Array.isArray(r.messages) ? (r.messages as unknown as BotTurn[]) : []).map((m) => {
    if (m.from !== 'p') return m;
    const hit = byText.get(squash(m.text));
    return hit ? { ...m, by: hit.userName || null, how: hit.kind, at: hit.at } : m;
  });
  const crm = (await matchRoomsToCrm(tenantId, [r]).catch(() => new Map())).get(r.id);
  // 봇이 견적에 쓰는 집 정보(요청서·고객 말 + CRM 면적 규칙으로 정한 평수·근거) — 관제 AI 견적 칸이 봇과 같은 조건으로 계산하게
  const customerTexts = messages.filter((m) => m.from === 'c').map((m) => m.text);
  const quoteFacts = await roomFactsResolved({ tenantId, brandId: r.operatingCompanyId, channel: r.channel, requestInfo: r.requestInfo, customerTexts }).catch(() => null);
  // 희망 날짜·시간대와 그날 자리 — 관제 대화창 한 줄(봇이 본 것과 같은 계산)
  const sc = r.hiredAt ? null : await scheduleCheckForRoom({ tenantId, requestInfo: r.requestInfo, customerTexts, todayYmd: new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10) }).catch(() => null);
  const schedule = sc ? { kind: sc.wanted.kind, ymd: sc.wanted.ymd, text: sc.wanted.text, slot: sc.wanted.slot, am: sc.to?.am ?? null, pm: sc.to?.pm ?? null, state: sc.state } : null;
  res.json({
    room: { id: r.id, operatingCompanyId: r.operatingCompanyId, channel: r.channel, chatId: r.chatId, customerLabel: r.customerLabel, meta: r.meta, requestInfo: r.requestInfo ?? null, crm: crm ?? null,
      quoteFacts, schedule, callWantedAt: r.callWantedAt, step: crm?.step != null ? Math.max(r.step, crm.step) : r.step, humanTakeover: r.humanTakeover, takeoverBy: r.humanTakeover ? (r.takeoverByName ?? null) : null, messages, lastCustomerAt: r.lastCustomerAt, lastOurAt: r.lastOurAt, nudges: r.nudges, endedAt: r.endedAt, endedReason: r.endedReason, hiredAt: r.hiredAt, favorite: r.favorite, online: r.customerOnline, onlineAt: r.customerOnlineAt, onlineCheckedAt: r.customerCheckedAt },
    drafts,
  });
});

/** 사람이 숨고 창으로 직접 보낸 것(내 문구·사진)을 대화에 적어 둔다 */
router.post('/rooms/:id/sent', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  if (!(await canWorkRoom(userOf(req)))) {
    res.status(403).json({ error: '관리자만 할 수 있어요.' });
    return;
  }
  const room = await prisma.aiChatbotRoom.findFirst({ where: { id: req.params.id, tenantId } });
  const texts = (Array.isArray(req.body?.texts) ? (req.body.texts as unknown[]) : [])
    .filter((t): t is string => typeof t === 'string' && Boolean(t.trim()))
    .slice(0, 12)
    .map((t) => t.trim().slice(0, 3000));
  if (!room || !texts.length) {
    res.status(400).json({ error: '적어 둘 내용이 없어요.' });
    return;
  }
  await appendOurMessages(tenantId, room.channel, room.chatId, texts);
  const sentKind: SentKind = req.body?.kind === 'photo' ? 'photo' : req.body?.kind === 'action' ? 'action' : 'phrase';
  const eventKind = req.body?.kind === 'quote' ? 'quote' : sentKind === 'photo' ? 'photo' : sentKind === 'action' ? 'action' : 'phrase';
  await logRoomEvent(tenantId, { roomId: room.id, channel: room.channel, chatId: room.chatId, customerLabel: room.customerLabel, operatingCompanyId: room.operatingCompanyId }, userOf(req).userId, eventKind, typeof req.body?.label === 'string' && req.body.label.trim() ? req.body.label.trim().slice(0, 200) : texts.join(' / ').slice(0, 200));
  await logSent(tenantId, room.channel, room.chatId, userOf(req).userId, texts.map((t) => ({ kind: /^\(사진 \d+장\)$/.test(t) ? ('photo' as const) : sentKind, text: t })));
  if (sentKind !== 'action') await autoTakeover(tenantId, room.id, userOf(req).userId);
  notifyBot(tenantId, 'rooms', [room]);
  res.json({ ok: true });
});

/**
 * 사람이 직접 답하면(직접 쓴 글·내 문구·사진) 그 방은 그 사람이 맡은 것으로 적는다 — 봇이 끼어들지 않고, 다른 마케터에게 「○○ 접촉 중」으로 보인다.
 * 이미 누가 맡았으면 그대로 둔다.
 */
async function autoTakeover(tenantId: string, roomId: string, userId: string | null | undefined): Promise<void> {
  if (!userId) return;
  const u = await prisma.user.findFirst({ where: { id: userId, tenantId }, select: { name: true } });
  const r = await prisma.aiChatbotRoom.updateMany({
    where: { id: roomId, tenantId, OR: [{ humanTakeover: false }, { takeoverById: null }] },
    data: { humanTakeover: true, takeoverById: userId, takeoverByName: (u?.name ?? '').slice(0, 60) || null, takeoverAt: new Date() },
  });
  if (r.count) {
    const room = await prisma.aiChatbotRoom.findFirst({ where: { id: roomId, tenantId }, select: { channel: true, chatId: true, customerLabel: true, operatingCompanyId: true } });
    if (room) await logRoomEvent(tenantId, { roomId, ...room }, userId, 'takeover', '직접 답해서 자동으로 맡음');
  }
}

/** 내가 맡기 / 봇에게 돌려주기 / 상담 끝내기 */
router.patch('/rooms/:id', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  if (!(await canWorkRoom(userOf(req)))) {
    res.status(403).json({ error: '관리자만 할 수 있어요.' });
    return;
  }
  const room = await prisma.aiChatbotRoom.findFirst({ where: { id: req.params.id, tenantId } });
  if (!room) {
    res.status(404).json({ error: '대화를 찾지 못했어요.' });
    return;
  }
  const takeover = typeof req.body?.humanTakeover === 'boolean' ? (req.body.humanTakeover as boolean) : undefined;
  const end = req.body?.end === true;
  // done: 「상담 완료」 — 목록에서 빼되 이유를 따로 남긴다(고객이 다시 말을 걸면 되살아난다)
  const done = end && req.body?.done === true;
  let crmDone = 0;
  // step: 마케터가 진행 단계(견적 0 · 예약 1 · 입금 2 · 발주서 3)를 직접 바꾼다
  const step = typeof req.body?.step === 'number' && Number.isInteger(req.body.step) && req.body.step >= 0 && req.body.step <= 3 ? (req.body.step as number) : undefined;
  const me = userOf(req);
  // 다른 사람이 맡은 방을 가져오려면 force 로 한 번 더 확인받는다
  if (takeover === true && room.humanTakeover && room.takeoverById && room.takeoverById !== me.userId && req.body?.force !== true) {
    res.status(409).json({ error: `${room.takeoverByName || '다른 직원'} 님이 맡고 있는 방이에요.`, takenBy: room.takeoverByName ?? null });
    return;
  }
  const meName = takeover === true ? ((await prisma.user.findFirst({ where: { id: me.userId, tenantId }, select: { name: true } }))?.name ?? '').slice(0, 60) : '';
  await prisma.aiChatbotRoom.update({
    where: { id: room.id },
    data: {
      ...(takeover === true ? { humanTakeover: true, takeoverById: me.userId ?? null, takeoverByName: meName || null, takeoverAt: new Date() } : {}),
      ...(takeover === false ? { humanTakeover: false, takeoverById: null, takeoverByName: null, takeoverAt: null } : {}),
      ...(end ? { endedAt: new Date(), endedReason: done ? 'done' : 'staff' } : {}),
      ...(step != null ? { step } : {}),
    },
  });
  // 내가 맡거나 끝내면 기다리던 초안은 버린다
  {
    const where = { roomId: room.id, channel: room.channel, chatId: room.chatId, customerLabel: room.customerLabel, operatingCompanyId: room.operatingCompanyId };
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 120) : '';
    if (done) {
      // 그 고객의 CRM 부재·보류가 있으면 함께 상담완료로(없으면 만들지 않는다) — 숨고는 방 번호와 이름이 같은 기록, 없으면 대화창에 보이던 그 기록
      if (room.operatingCompanyId && me.userId && (room.channel === 'soomgo' || room.channel === 'miso')) {
        // 대화창에 「부재보류 · ○○」로 보이던 기록(동명이인·지역 불일치가 아닐 때만)
        const shown = (await matchRoomsToCrm(tenantId, [room]).catch(() => null))?.get(room.id);
        crmDone = await markRoomFollowupsConsultDone({
          fallbackFollowupId: shown && shown.kind === 'followup' && !shown.weak ? shown.id : null,
          tenantId,
          operatingCompanyId: room.operatingCompanyId,
          actorUserId: me.userId,
          platform: room.channel,
          chatId: room.chatId,
          customerLabel: room.customerLabel,
        }).catch(() => 0);
      }
      await logRoomEvent(tenantId, where, me.userId, 'done', reason || (crmDone ? `상담 완료 · CRM 부재·보류 ${crmDone}건도 상담완료` : '상담 완료'));
    }
    else if (end) await logRoomEvent(tenantId, where, me.userId, 'remove', reason || '목록에서 뺌');
    else if (step != null && step !== room.step) await logRoomEvent(tenantId, where, me.userId, 'step', `${['견적', '예약', '입금', '발주서'][step]} 단계로 (전에는 ${['견적', '예약', '입금', '발주서'][room.step] ?? room.step})`);
    else if (takeover === true) await logRoomEvent(tenantId, where, me.userId, 'takeover', req.body?.force === true ? `${room.takeoverByName || '다른 직원'} 님 대신 맡음` : req.body?.keepDraft === true ? '숨고·미소 방을 열며 맡음' : '');
    else if (takeover === false) await logRoomEvent(tenantId, where, me.userId, 'release', '봇에게 돌려줌');
  }
  // keepDraft: 숨고 창을 열며 자동으로 맡을 때는 봇 초안을 남겨 둔다(그대로 보낼 수도 있게)
  if ((takeover === true && req.body?.keepDraft !== true) || end) {
    await prisma.aiChatbotDraft.updateMany({ where: { tenantId, channel: room.channel, chatId: room.chatId, status: 'PENDING' }, data: { status: 'DISMISSED', decidedVia: 'crm', decidedAt: new Date() } });
  }
  notifyBot(tenantId, 'rooms', [room]);
  res.json({ ok: true, crmDone });
});

/** 직접 답하기 — 봇을 돌리는 PC 가 대신 보낸다 */
/**
 * 초안 다시 쓰기 — 방금 가르친 것·바꾼 규칙이 반영됐는지 보려고, 같은 고객 말에 지금 설정으로 초안을 새로 쓴다.
 * 기다리던 초안은 버린 것으로 두고(기록에는 남는다) 새 초안을 만든다. 고객에게는 아무것도 나가지 않는다.
 */
/** 관제에서 숨고 즐겨찾기(하트) 켜고 끄기 — 수집 컴퓨터의 숨고 창에 부탁한다(실시간 신호). 결과는 /rooms/:id/favorite/result 로 돌아온다 */
/** 통화 완료 — 관제 전화 표시를 내린다(마케터가 전화한 뒤) */
router.post('/rooms/:id/call-done', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  if (!(await canWorkRoom(userOf(req)))) {
    res.status(403).json({ error: '이 방을 다룰 권한이 없어요.' });
    return;
  }
  const room = await prisma.aiChatbotRoom.findFirst({ where: { id: req.params.id, tenantId }, select: { id: true, channel: true, chatId: true, customerLabel: true, operatingCompanyId: true, callWantedAt: true } });
  if (!room) {
    res.status(404).json({ error: '방을 찾지 못했어요.' });
    return;
  }
  if (room.callWantedAt) {
    await prisma.aiChatbotRoom.update({ where: { id: room.id }, data: { callWantedAt: null } });
    await logRoomEvent(tenantId, { roomId: room.id, channel: room.channel, chatId: room.chatId, customerLabel: room.customerLabel, operatingCompanyId: room.operatingCompanyId }, userOf(req).userId, 'call_done', '통화 완료 — 전화 표시 내림');
    notifyBot(tenantId, 'rooms', [room]);
  }
  res.json({ ok: true });
});
router.post('/rooms/:id/favorite', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  if (!(await canWorkRoom(userOf(req)))) {
    res.status(403).json({ error: '이 방을 다룰 권한이 없어요.' });
    return;
  }
  const on = req.body?.on === true;
  const room = await prisma.aiChatbotRoom.findFirst({ where: { id: req.params.id, tenantId }, select: { id: true, channel: true, chatId: true, favorite: true } });
  if (!room) {
    res.status(404).json({ error: '방을 찾지 못했어요.' });
    return;
  }
  if (room.channel !== 'soomgo') {
    res.status(400).json({ error: '즐겨찾기는 숨고 방에만 있어요.' });
    return;
  }
  broadcastJsonToStaff({ type: 'aibot:cmd', cmd: 'setFavorite', roomId: room.id, chatId: room.chatId, channel: room.channel, on }, tenantId);
  res.json({ queued: true, favorite: room.favorite });
});
router.post('/rooms/:id/favorite/result', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const room = await prisma.aiChatbotRoom.findFirst({ where: { id: req.params.id, tenantId }, select: { id: true, channel: true, chatId: true, customerLabel: true, operatingCompanyId: true } });
  if (!room) {
    res.status(404).json({ error: '방을 찾지 못했어요.' });
    return;
  }
  const favorite = typeof req.body?.favorite === 'boolean' ? req.body.favorite : null;
  const error = typeof req.body?.error === 'string' ? req.body.error.slice(0, 200) : null;
  if (favorite !== null) {
    await prisma.aiChatbotRoom.update({ where: { id: room.id }, data: { favorite } });
    await logRoomEvent(tenantId, { roomId: room.id, channel: room.channel, chatId: room.chatId, customerLabel: room.customerLabel, operatingCompanyId: room.operatingCompanyId }, userOf(req).userId, 'favorite', favorite ? '즐겨찾기 켬' : '즐겨찾기 끔');
  }
  notifyBot(tenantId, 'rooms', [room]);
  if (error) broadcastJsonToStaff({ type: 'aibot:alert', title: '즐겨찾기를 바꾸지 못했어요', body: error }, tenantId);
  res.json({ ok: favorite !== null, favorite, error });
});

router.post('/rooms/:id/redraft', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const user = userOf(req);
  if (!(await canWorkRoom(user))) {
    res.status(403).json({ error: '관리자만 할 수 있어요.' });
    return;
  }
  const room = await prisma.aiChatbotRoom.findFirst({ where: { id: req.params.id, tenantId } });
  if (!room || !room.operatingCompanyId) {
    res.status(404).json({ error: '대화를 찾을 수 없어요.' });
    return;
  }
  const talk = displayTurns(room.messages, 80);
  if (!talk.length || talk[talk.length - 1].from !== 'c') {
    res.status(400).json({ error: '고객 말이 마지막일 때만 초안을 다시 쓸 수 있어요. (우리가 이미 답한 방이에요)' });
    return;
  }
  await inRoomOrder(`${tenantId}:${room.channel === 'miso' ? 'miso' : 'soomgo'}:${room.chatId}`, async () => {
    const old = await prisma.aiChatbotDraft.findMany({ where: { tenantId, channel: room.channel, chatId: room.chatId, status: 'PENDING' }, orderBy: { createdAt: 'desc' }, select: { id: true, draftText: true } });
    const r = await makeDraft({ tenantId, brandId: room.operatingCompanyId as string, chatId: room.chatId, rawMessages: room.messages, customerName: room.customerLabel && room.customerLabel !== '고객' ? room.customerLabel : null, force: true, channel: room.channel, human: true });
    if (!('item' in r)) {
      res.status(502).json({ error: 'error' in r ? r.error : '초안을 다시 쓰지 못했어요.' });
      return;
    }
    // 새 초안이 써진 뒤에만 예전 초안을 치운다(다시 쓰기에 실패하면 예전 초안이 그대로 남게)
    if (old.length) {
      await prisma.aiChatbotDraft.updateMany({ where: { id: { in: old.map((d) => d.id) }, tenantId, status: 'PENDING' }, data: { status: 'DISMISSED', decidedVia: 'redraft', decidedById: user.userId ?? null, decidedAt: new Date() } });
    }
    if (r.step > room.step) await prisma.aiChatbotRoom.update({ where: { id: room.id }, data: { step: r.step } });
    await logRoomEvent(tenantId, { roomId: room.id, channel: room.channel, chatId: room.chatId, customerLabel: room.customerLabel, operatingCompanyId: room.operatingCompanyId }, user.userId, 'redraft', '');
    notifyBot(tenantId, 'rooms', [room]);
    res.json({ item: r.item, previous: old[0]?.draftText ?? null });
  });
});

/** 대화방 「이렇게 고쳐」 — 지금 초안에 관리자 지시 한 줄을 얹어 다시 쓴다(이번 답에만, 설정은 건드리지 않음) */
router.post('/rooms/:id/revise', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const user = userOf(req);
  if (!(await canWorkRoom(user))) {
    res.status(403).json({ error: '이 방을 다룰 권한이 없어요.' });
    return;
  }
  const instruction = typeof req.body?.instruction === 'string' ? req.body.instruction.trim().slice(0, 400) : '';
  const previous = typeof req.body?.previous === 'string' ? req.body.previous.trim().slice(0, 4000) : '';
  if (!instruction) {
    res.status(400).json({ error: '어떻게 고칠지 적어 주세요.' });
    return;
  }
  const room = await prisma.aiChatbotRoom.findFirst({ where: { id: req.params.id, tenantId } });
  if (!room || !room.operatingCompanyId) {
    res.status(404).json({ error: '대화를 찾을 수 없어요.' });
    return;
  }
  const talk = displayTurns(room.messages, 80);
  if (!talk.length || talk[talk.length - 1].from !== 'c') {
    res.status(400).json({ error: '고객 말이 마지막일 때만 초안을 고쳐 쓸 수 있어요.' });
    return;
  }
  await inRoomOrder(`${tenantId}:${room.channel === 'miso' ? 'miso' : 'soomgo'}:${room.chatId}`, async () => {
    const old = await prisma.aiChatbotDraft.findMany({ where: { tenantId, channel: room.channel, chatId: room.chatId, status: 'PENDING' }, orderBy: { createdAt: 'desc' }, select: { id: true, draftText: true } });
    const base = previous || old[0]?.draftText || '';
    const r = await makeDraft({ tenantId, brandId: room.operatingCompanyId as string, chatId: room.chatId, rawMessages: room.messages, customerName: room.customerLabel && room.customerLabel !== '고객' ? room.customerLabel : null, force: true, channel: room.channel, human: true, revise: { instruction, previous: base } });
    if (!('item' in r)) {
      res.status(502).json({ error: 'error' in r ? r.error : '초안을 고쳐 쓰지 못했어요.' });
      return;
    }
    if (old.length) {
      await prisma.aiChatbotDraft.updateMany({ where: { id: { in: old.map((d) => d.id) }, tenantId, status: 'PENDING' }, data: { status: 'DISMISSED', decidedVia: 'revise', decidedById: user.userId ?? null, decidedAt: new Date() } });
    }
    await logRoomEvent(tenantId, { roomId: room.id, channel: room.channel, chatId: room.chatId, customerLabel: room.customerLabel, operatingCompanyId: room.operatingCompanyId }, user.userId, 'revise', instruction.slice(0, 200));
    notifyBot(tenantId, 'rooms');
    res.json({ item: r.item, previous: base || null });
  });
});

router.post('/rooms/:id/say', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const user = userOf(req);
  if (!(await canWorkRoom(user))) {
    res.status(403).json({ error: '관리자만 할 수 있어요.' });
    return;
  }
  const text = typeof req.body?.text === 'string' ? req.body.text.trim().slice(0, 2000) : '';
  const room = await prisma.aiChatbotRoom.findFirst({ where: { id: req.params.id, tenantId } });
  if (!room || !text) {
    res.status(400).json({ error: '보낼 글을 적어 주세요.' });
    return;
  }
  await prisma.aiChatbotDraft.updateMany({ where: { tenantId, channel: room.channel, chatId: room.chatId, status: 'PENDING' }, data: { status: 'DISMISSED', decidedVia: 'crm', decidedAt: new Date() } });
  await prisma.aiChatbotDraft.create({
    data: {
      tenantId,
      operatingCompanyId: room.operatingCompanyId,
      channel: room.channel,
      chatId: room.chatId,
      customerLabel: room.customerLabel,
      customerMessage: '(직접 답함)',
      messageKey: createHash('sha256').update(`manual|${Date.now()}|${text}`).digest('hex'),
      context: [] as unknown as Prisma.InputJsonValue,
      draftText: text,
      finalText: text,
      model: 'manual',
      status: 'APPROVED',
      decidedById: user.userId,
      decidedVia: 'crm',
      decidedAt: new Date(),
    },
  });
  await logRoomEvent(tenantId, { roomId: room.id, channel: room.channel, chatId: room.chatId, customerLabel: room.customerLabel, operatingCompanyId: room.operatingCompanyId }, user.userId, 'send', text.slice(0, 200));
  await autoTakeover(tenantId, room.id, user.userId);
  notifyBot(tenantId, 'outbox', [room]);
  notifyBot(tenantId, 'rooms', [room]);
  res.json({ ok: true });
});

/** 마케터에게 보일 AI 상담봇 화면 · CRM 알림 — 관리자가 정한다(처음에는 모두 보임) */
const STAFF_VIEW_KEY = 'aiChatbotStaffView';
const STAFF_VIEWS = ['dashboard', 'control', 'collect', 'schedule', 'knowledge', 'rules', 'learned', 'compare', 'practice', 'logs', 'worklog', 'results'];
function cleanStaffView(raw: unknown): { hide: string[]; crm: boolean } {
  const o = (raw ?? {}) as { hide?: unknown; crm?: unknown };
  const hide = Array.isArray(o.hide) ? [...new Set(o.hide.filter((v): v is string => typeof v === 'string' && STAFF_VIEWS.includes(v)))] : [];
  return { hide, crm: o.crm !== false };
}
router.get('/staff-view', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const t = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { config: true } });
  res.json({ ...cleanStaffView(((t?.config ?? {}) as Record<string, unknown>)[STAFF_VIEW_KEY]), canEdit: await isAdmin(userOf(req)), canWork: await canWorkRoom(userOf(req)), me: userOf(req).userId ?? null });
});
router.put('/staff-view', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  if (!(await isAdmin(userOf(req)))) {
    res.status(403).json({ error: '관리자만 할 수 있어요.' });
    return;
  }
  const next = cleanStaffView(req.body);
  await prisma.$transaction(async (tx) => {
    const t = await tx.tenant.findUnique({ where: { id: tenantId }, select: { config: true } });
    await tx.tenant.update({ where: { id: tenantId }, data: { config: { ...((t?.config ?? {}) as Record<string, unknown>), [STAFF_VIEW_KEY]: next } as Prisma.InputJsonValue } });
  });
  broadcastJsonToStaff({ type: 'aibot:settings' }, tenantId);
  res.json(next);
});

/** 작업 기록 — 한 방(chatId) 또는 전체 최근 기록. 관리자·마케터 모두 본다 */
router.get('/events', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  if (!(await canWorkRoom(userOf(req)))) {
    res.status(403).json({ error: '볼 수 없어요.' });
    return;
  }
  const chatId = typeof req.query.chatId === 'string' && /^\d{1,30}$/.test(req.query.chatId) ? req.query.chatId : null;
  const channel = req.query.channel === 'miso' ? 'miso' : req.query.channel === 'soomgo' ? 'soomgo' : null;
  const action = typeof req.query.action === 'string' && /^[a-z_]{2,20}$/.test(req.query.action) ? req.query.action : null;
  const user = typeof req.query.user === 'string' && req.query.user.trim() ? req.query.user.trim().slice(0, 60) : null;
  const items = await prisma.aiChatbotRoomEvent.findMany({
    where: { tenantId, ...(chatId ? { chatId } : {}), ...(channel ? { channel } : {}), ...(action ? { action } : {}), ...(user ? { userName: user } : {}) },
    orderBy: { createdAt: 'desc' },
    take: chatId ? 100 : 500,
  });
  res.json({ items });
});

/**
 * 브랜드별 미소 계정 — 상담봇 수집 설정에서 저장한다. 비밀번호는 암호화해 두고 화면에는 「저장됨」만 보인다.
 * (숨고 계정은 원래 있던 브랜드별 숨고 설정을 그대로 쓴다)
 */
const MISO_ACCOUNTS_KEY = 'aiChatbotMisoAccounts';
type MisoAccount = { loginId: string; passwordEnc: string; setAt: string; setBy: string };
async function loadMisoAccounts(tenantId: string): Promise<Record<string, MisoAccount>> {
  const t = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { config: true } });
  const raw = ((t?.config ?? {}) as Record<string, unknown>)[MISO_ACCOUNTS_KEY];
  return raw && typeof raw === 'object' ? (raw as Record<string, MisoAccount>) : {};
}
router.get('/accounts/miso', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  if (!(await isAdmin(userOf(req)))) {
    res.status(403).json({ error: '관리자만 볼 수 있어요.' });
    return;
  }
  const all = await loadMisoAccounts(tenantId);
  res.json({ items: Object.entries(all).map(([brandId, a]) => ({ brandId, loginId: a.loginId, hasPassword: Boolean(a.passwordEnc), setAt: a.setAt, setBy: a.setBy })) });
});
router.put('/accounts/miso/:brandId', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const user = userOf(req);
  if (!(await isAdmin(user))) {
    res.status(403).json({ error: '관리자만 바꿀 수 있어요.' });
    return;
  }
  const brandId = String(req.params.brandId ?? '').trim();
  const oc = await prisma.operatingCompany.findFirst({ where: { id: brandId, tenantId }, select: { id: true } });
  if (!oc) {
    res.status(404).json({ error: '브랜드를 찾지 못했어요.' });
    return;
  }
  const loginId = typeof req.body?.loginId === 'string' ? req.body.loginId.trim().slice(0, 120) : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const clear = req.body?.clear === true;
  // 비밀번호를 넣거나 지울 때는 내 청소비서 비밀번호로 한 번 더 확인한다
  if (password || clear) {
    const ok = await requireTelecrmActorPassword(res, user.userId, tenantId, req.body?.actorPassword);
    if (!ok) return;
  }
  const me = await prisma.user.findFirst({ where: { id: user.userId, tenantId }, select: { name: true } });
  await prisma.$transaction(async (tx) => {
    const t = await tx.tenant.findUnique({ where: { id: tenantId }, select: { config: true } });
    const cfg = (t?.config ?? {}) as Record<string, unknown>;
    const all = { ...((cfg[MISO_ACCOUNTS_KEY] as Record<string, MisoAccount> | undefined) ?? {}) };
    if (clear) delete all[brandId];
    else {
      const old = all[brandId];
      all[brandId] = { loginId: loginId || old?.loginId || '', passwordEnc: password ? encryptTenantSecret(password) : (old?.passwordEnc ?? ''), setAt: new Date().toISOString(), setBy: (me?.name ?? '').slice(0, 60) };
    }
    await tx.tenant.update({ where: { id: tenantId }, data: { config: { ...cfg, [MISO_ACCOUNTS_KEY]: all } as Prisma.InputJsonValue } });
  });
  res.json({ ok: true });
});

/**
 * 미소 로그인 상태 — 미소는 본인 인증(통신사·주민번호 앞자리·이름 → 문자)으로 로그인해서 사람이 직접 한다.
 * 봇 컴퓨터가 풀림/됨을 알리면 관제 위에 「미소 로그인이 풀렸어요」 띠만 띄운다(서버 메모리, 저장 안 함).
 */
type MisoLogin = { stage: 'ok' | 'out'; brandId: string; at: number };
const misoLogins = new Map<string, MisoLogin>();
router.get('/miso-login', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  if (!(await canWorkRoom(userOf(req)))) {
    res.status(403).json({ error: '볼 수 없어요.' });
    return;
  }
  const s = misoLogins.get(tenantId) ?? { stage: 'ok', brandId: '', at: 0 };
  res.json({ stage: s.stage, brandId: s.brandId, at: s.at ? new Date(s.at).toISOString() : null });
});
router.post('/miso-login/runner', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  if (!(await isAdmin(userOf(req)))) {
    res.status(403).json({ error: '관리자만 할 수 있어요.' });
    return;
  }
  const brandId = typeof req.body?.brandId === 'string' ? req.body.brandId.trim().slice(0, 60) : '';
  const out = req.body?.report === 'out';
  const cur = misoLogins.get(tenantId);
  misoLogins.set(tenantId, { stage: out ? 'out' : 'ok', brandId, at: out && cur?.stage === 'out' ? cur.at : Date.now() });
  res.json({ ok: true });
});

/** 텔레그램 알림 — 관리자만. 상태 보기·연결 코드 받기·시험 알림·연결 끊기 */
async function telegramAdmin(req: Request, res: Response): Promise<string | null> {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return null;
  if (!(await isAdmin(userOf(req)))) {
    res.status(403).json({ error: '관리자만 할 수 있어요.' });
    return null;
  }
  return tenantId;
}
const publicBase = (req: Request) => (process.env.AIBOT_PUBLIC_URL ?? process.env.PUBLIC_APP_URL ?? '').trim() || `https://${req.get('x-forwarded-host') ?? req.get('host') ?? ''}`;
async function brandNameOf(tenantId: string, brandId: string): Promise<string | null> {
  const oc = await prisma.operatingCompany.findFirst({ where: { id: brandId, tenantId }, select: { name: true } });
  return oc?.name ?? null;
}
router.get('/telegram', async (req, res) => {
  const tenantId = await telegramAdmin(req, res);
  if (!tenantId) return;
  res.json(await telegramStatus(tenantId));
});
router.post('/telegram/link-code', async (req, res) => {
  const tenantId = await telegramAdmin(req, res);
  if (!tenantId) return;
  if (!telegramHasToken()) {
    res.status(400).json({ error: '텔레그램 봇 열쇠가 서버에 없어요.' });
    return;
  }
  const brandId = typeof req.body?.operatingCompanyId === 'string' ? req.body.operatingCompanyId.trim() : '';
  const name = brandId ? await brandNameOf(tenantId, brandId) : null;
  if (!name) {
    res.status(400).json({ error: '브랜드를 찾지 못했어요.' });
    return;
  }
  // 텔레그램이 이 서버로 소식을 보내도록 한 번 더 맞춰 둔다(주소가 바뀌었을 수 있다)
  await telegramSetup(publicBase(req));
  const who = await prisma.user.findUnique({ where: { id: userOf(req).userId }, select: { name: true } }).catch(() => null);
  res.json({ code: telegramLinkCode(tenantId, brandId, name, String(who?.name ?? '')), expiresInSec: 600 });
});
router.post('/telegram/test', async (req, res) => {
  const tenantId = await telegramAdmin(req, res);
  if (!tenantId) return;
  const brandId = typeof req.body?.operatingCompanyId === 'string' ? req.body.operatingCompanyId.trim() : '';
  const name = brandId ? await brandNameOf(tenantId, brandId) : null;
  if (!name) {
    res.status(400).json({ error: '브랜드를 찾지 못했어요.' });
    return;
  }
  res.json({ sent: await telegramTest(tenantId, brandId, name) });
});
router.post('/telegram/power', async (req, res) => {
  const tenantId = await telegramAdmin(req, res);
  if (!tenantId) return;
  await telegramSetOn(tenantId, req.body?.on === true);
  broadcastJsonToStaff({ type: 'aibot:telegram' }, tenantId);
  res.json(await telegramStatus(tenantId));
});
router.post('/telegram/unlink', async (req, res) => {
  const tenantId = await telegramAdmin(req, res);
  if (!tenantId) return;
  const brandId = typeof req.body?.operatingCompanyId === 'string' ? req.body.operatingCompanyId.trim() : '';
  if (!brandId) {
    res.status(400).json({ error: '브랜드를 찾지 못했어요.' });
    return;
  }
  await telegramUnlink(tenantId, brandId);
  res.json({ ok: true });
});

export const aiChatbotRouter = router;

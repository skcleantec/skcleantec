import { Router } from 'express';
import type { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import type { AuthPayload } from '../auth/auth.middleware.js';
import { userHasStaffAdminAccess } from '../auth/staffAdminAccess.service.js';
import { requireTelecrmTenant } from '../telecrm/telecrm.helpers.js';
import { buildSystemPrompt, callBotModel, listBotModels, parseChatLog, pickTestScene, toChatMessages, type BotAnswer, type BotTurn } from './aiChatbotEngine.js';
import { DEFAULT_AI_CHATBOT_BRAND } from '../../lib/aiChatbot.js';
import {
  AI_CHATBOT_DOC_KINDS,
  maskPhonesInText,
  sanitizeAiChatbotSettings,
  type AiChatbotDocKind,
} from '../../lib/aiChatbot.js';

/**
 * AI 상담봇 모듈 — 설정(브랜드별 단계·안내 문구)과 학습 자료.
 * 보기는 텔레CRM 을 쓰는 직원 모두, 바꾸기는 관리자만. (/api/telecrm/ai-chatbot)
 */
const router = Router();
const KEY = 'aiChatbot';
const MAX_BODY = 600_000;

async function isAdmin(user: AuthPayload): Promise<boolean> {
  return user.role === 'ADMIN' || (await userHasStaffAdminAccess(user).catch(() => false));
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
  res.json({ settings: sanitizeAiChatbotSettings(cfg[KEY]), canEdit: await isAdmin(userOf(req)) });
});

router.put('/settings', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  if (!(await isAdmin(userOf(req)))) {
    res.status(403).json({ error: 'AI 상담봇 설정은 관리자만 바꿀 수 있어요.' });
    return;
  }
  const settings = sanitizeAiChatbotSettings(req.body?.settings);
  // 아직 상담 엔진이 없다 — 켜 두어도 고객에게 아무것도 나가지 않는다(단계 값만 저장)
  await prisma.$transaction(async (tx) => {
    const t = await tx.tenant.findUnique({ where: { id: tenantId }, select: { config: true } });
    const cfg = { ...((t?.config ?? {}) as Record<string, unknown>), [KEY]: settings };
    await tx.tenant.update({ where: { id: tenantId }, data: { config: cfg as Prisma.InputJsonValue } });
  });
  res.json({ settings, canEdit: true });
});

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
  const show = (x: BotAnswer | null) => (x ? { text: x.text, error: x.error ?? null } : null);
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
  const t = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { config: true } });
  const settings = sanitizeAiChatbotSettings(((t?.config ?? {}) as Record<string, unknown>)[KEY]);
  const brand = (it.operatingCompanyId && settings.brands[it.operatingCompanyId]) || DEFAULT_AI_CHATBOT_BRAND;
  const oc = it.operatingCompanyId ? await prisma.operatingCompany.findFirst({ where: { id: it.operatingCompanyId, tenantId }, select: { name: true } }) : null;
  const knowledge = await prisma.aiChatbotKnowledgeDoc.findMany({
    where: { tenantId, isActive: true, kind: { in: ['PRICE', 'PRINCIPLE', 'CARD', 'MANUAL'] }, ...(it.operatingCompanyId ? { OR: [{ operatingCompanyId: it.operatingCompanyId }, { operatingCompanyId: null }] } : {}) },
    select: { kind: true, title: true, body: true },
    orderBy: { updatedAt: 'desc' },
    take: 40,
  });
  const system = buildSystemPrompt({ brandName: oc?.name ?? '우리 업체', brand, knowledge });
  const messages = toChatMessages(it.context as unknown as BotTurn[], it.customerMessage);
  const [a, b] = await Promise.all([
    okA ? Promise.resolve(it.answerA as unknown as BotAnswer) : callBotModel({ model: it.modelA, system, messages }),
    okB ? Promise.resolve(it.answerB as unknown as BotAnswer) : callBotModel({ model: it.modelB, system, messages }),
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


export const aiChatbotRouter = router;

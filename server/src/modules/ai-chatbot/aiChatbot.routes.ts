import { Router } from 'express';
import type { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import type { AuthPayload } from '../auth/auth.middleware.js';
import { userHasStaffAdminAccess } from '../auth/staffAdminAccess.service.js';
import { requireTelecrmTenant } from '../telecrm/telecrm.helpers.js';
import { createHash } from 'node:crypto';
import { buildSystemPrompt, callBotModel, listBotModels, parseChatLog, pickTestScene, parseBotReply, sceneFromLiveChat, splitHandoff, toChatMessages, type BotAnswer, type BotTurn } from './aiChatbotEngine.js';
import { DEFAULT_AI_CHATBOT_BRAND, aiChatbotActiveStage, maskPhonesInText as maskPhones } from '../../lib/aiChatbot.js';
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
  const { system } = await loadBotSetup(tenantId, it.operatingCompanyId);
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


// ───────────── 봇 엔진: 지침 만들기 (시험·연습·초안이 함께 쓴다) ─────────────
async function loadBotSetup(tenantId: string, brandId: string | null) {
  const t = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { config: true } });
  const settings = sanitizeAiChatbotSettings(((t?.config ?? {}) as Record<string, unknown>)[KEY]);
  const brand = (brandId && settings.brands[brandId]) || DEFAULT_AI_CHATBOT_BRAND;
  const oc = brandId ? await prisma.operatingCompany.findFirst({ where: { id: brandId, tenantId }, select: { name: true } }) : null;
  const knowledge = await prisma.aiChatbotKnowledgeDoc.findMany({
    where: { tenantId, isActive: true, kind: { in: ['PRICE', 'PRINCIPLE', 'CARD', 'MANUAL'] }, ...(brandId ? { OR: [{ operatingCompanyId: brandId }, { operatingCompanyId: null }] } : {}) },
    select: { kind: true, title: true, body: true },
    orderBy: { updatedAt: 'desc' },
    take: 40,
  });
  return { settings, brand, system: buildSystemPrompt({ brandName: oc?.name ?? '우리 업체', brand, knowledge }) };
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
async function writeBotReply(args: { tenantId: string; brandId: string | null; model: string; system: string; brand: Parameters<typeof parseBotReply>[1]; context: BotTurn[]; customerMessage: string }) {
  const messages = toChatMessages(args.context, args.customerMessage);
  let ans = await callBotModel({ model: args.model, system: args.system, messages });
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
  const { settings, brand, system } = await loadBotSetup(tenantId, brandId);
  const out = await writeBotReply({ tenantId, brandId, model: settings.model, system, brand, context: scene.context, customerMessage: scene.customerMessage });
  if ('error' in out) {
    res.status(502).json({ error: `답을 쓰지 못했어요 — ${out.error}` });
    return;
  }
  res.json({ ...out, hasPhone: Boolean(customerPhoneFromRaw(req.body?.messages)), model: settings.model });
});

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
  createdAt: true,
} as const;

/** 봇을 돌리는 PC 가 방의 대화를 올리면 초안을 쓴다. 같은 고객 말에는 한 번만 */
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
  const { settings, brand, system } = await loadBotSetup(tenantId, brandId);
  // 꺼짐·멈춤·쉬는 시간이면 쓰지 않는다
  if (!aiChatbotActiveStage(settings, brandId) || !brand.channels.soomgo) {
    res.json({ skipped: 'off' });
    return;
  }
  const scene = sceneFromLiveChat(cleanTurns(req.body?.messages));
  if (!scene) {
    res.json({ skipped: 'no_customer_message' });
    return;
  }
  const messageKey = createHash('sha256').update(`${scene.context.length}|${scene.customerMessage}`).digest('hex');
  const dup = await prisma.aiChatbotDraft.findFirst({ where: { tenantId, channel: 'soomgo', chatId, messageKey }, select: { id: true } });
  if (dup) {
    res.json({ skipped: 'duplicate', id: dup.id });
    return;
  }
  const out = await writeBotReply({ tenantId, brandId, model: settings.model, system, brand, context: scene.context, customerMessage: scene.customerMessage });
  if ('error' in out) {
    res.status(502).json({ error: `답을 쓰지 못했어요 — ${out.error}` });
    return;
  }
  const { text, handoffReason, forms, order, note } = out;
  const phone = customerPhoneFromRaw(req.body?.messages);
  if (!text && !forms.length) {
    res.status(502).json({ error: '답을 쓰지 못했어요 — 빈 답' });
    return;
  }
  // 이 방에서 봇 답이 나간 적이 없으면 「AI 가 상담해요」 안내를 먼저 보낸다
  const sentBefore = await prisma.aiChatbotDraft.count({ where: { tenantId, channel: 'soomgo', chatId, status: 'SENT' } });
  const rawName = typeof req.body?.customerName === 'string' ? req.body.customerName.trim() : '';
  try {
    const item = await prisma.aiChatbotDraft.create({
      data: {
        tenantId,
        operatingCompanyId: brandId,
        channel: 'soomgo',
        chatId,
        customerLabel: rawName ? `${rawName.slice(0, 1)}*` : '고객',
        customerMessage: scene.customerMessage,
        messageKey,
        context: scene.context.slice(-10) as unknown as Prisma.InputJsonValue,
        draftText: text,
        disclosure: brand.disclosureOn && sentBefore === 0 ? brand.disclosure : null,
        forms: forms as unknown as Prisma.InputJsonValue,
        note,
        // 발주서는 사람이 확인한 뒤 발급한다 — 전화번호는 대화 원문에서 가져온 것
        action: order ? ({ type: 'orderform', fields: { ...order, phone } } as unknown as Prisma.InputJsonValue) : undefined,
        handoffReason,
        model: settings.model,
      },
      select: DRAFT_SELECT,
    });
    res.json({ item });
  } catch {
    // 같은 순간에 두 번 올라온 경우
    res.json({ skipped: 'duplicate' });
  }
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
  if (!(await isAdmin(user))) {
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
  res.json({ ok: true });
});

/** 봇을 돌리는 PC 가 가져갈 「보내기로 한 글」 */
router.get('/drafts/outbox', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const brandId = typeof req.query.operatingCompanyId === 'string' ? req.query.operatingCompanyId : '';
  const items = await prisma.aiChatbotDraft.findMany({
    where: { tenantId, status: 'APPROVED', channel: 'soomgo', ...(brandId ? { operatingCompanyId: brandId } : {}) },
    orderBy: { decidedAt: 'asc' },
    take: 5,
    select: { id: true, chatId: true, finalText: true, disclosure: true, forms: true },
  });
  res.json({ items });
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
    where: { id: req.params.id, tenantId, status: 'APPROVED' },
    data: ok ? { status: 'SENT', sentAt: new Date(), error: null } : { status: 'FAILED', error: String(req.body?.error ?? '보내지 못했어요.').slice(0, 300) },
  });
  res.json({ ok: r.count > 0 });
});

export const aiChatbotRouter = router;

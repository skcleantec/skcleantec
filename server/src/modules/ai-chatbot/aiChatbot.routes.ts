import { Router } from 'express';
import type { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import type { AuthPayload } from '../auth/auth.middleware.js';
import { userHasStaffAdminAccess } from '../auth/staffAdminAccess.service.js';
import { requireTelecrmTenant } from '../telecrm/telecrm.helpers.js';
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

export const aiChatbotRouter = router;

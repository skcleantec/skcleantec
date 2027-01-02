import { Router } from 'express';
import multer from 'multer';
import { prisma } from '../../lib/prisma.js';
import { isCloudinaryConfigured } from '../../lib/cloudinary.js';
import { uploadObjectBuffer } from '../../lib/objectStorage.js';
import { authMiddleware, type AuthPayload } from '../auth/auth.middleware.js';
import { requireStaffPermission, staffMarketerRoleOnly } from '../auth/marketerPermission.middleware.js';
import { parseSoomgoMessageSteps, SOOMGO_MESSAGE_PRESET_MAX } from '../../lib/soomgoMessagePresets.js';
import { isSoomgoAutoTriggerKind } from '../../lib/soomgoMessagePresets.js';
import {
  listTelecrmSoomgoAutoMessages,
  manualSoomgoPresetWhereExtra,
  resolveTelecrmSoomgoIntakeAutoMessageForSend,
  upsertTelecrmSoomgoAutoMessage,
} from './telecrmSoomgoAutoMessages.service.js';
import {
  getTelecrmSoomgoQuoteAutoMessage,
  resolveTelecrmSoomgoQuoteAutoMessageForSend,
  upsertTelecrmSoomgoQuoteAutoMessage,
} from './telecrmSoomgoQuoteAutoMessage.service.js';
import { getTelecrmSoomgoQuoteSet, resolveTelecrmSoomgoQuoteSetForSend, upsertTelecrmSoomgoQuoteSet } from './telecrmSoomgoQuoteSet.service.js';
import {
  getTelecrmSoomgoCallAutoMessage,
  resolveTelecrmSoomgoCallAutoMessageForSend,
  upsertTelecrmSoomgoCallAutoMessage,
} from './telecrmSoomgoCallAutoMessage.service.js';
import {
  parseSortOrder,
  requireTelecrmActorPassword,
  requireTelecrmTenant,
} from './telecrm.helpers.js';
import {
  denyUnlessCanCreateTelecrmCatalog,
  denyUnlessCanMutateTelecrmCategory,
  parseTelecrmCatalogOwnerScope,
  parseTelecrmCatalogScope,
  sortTelecrmSoomgoMessagePresetsForWork,
  telecrmCategoryOwnerScope,
  telecrmSoomgoMessagePresetWhere,
} from './telecrmCatalogScope.helpers.js';

const router = Router();
router.use(authMiddleware, staffMarketerRoleOnly);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

async function nextPresetSortOrder(tenantId: string, ownerUserId: string | null): Promise<number> {
  const agg = await prisma.telecrmSoomgoMessagePreset.aggregate({
    where: { tenantId, ownerUserId, ...manualSoomgoPresetWhereExtra() },
    _max: { sortOrder: true },
  });
  return (agg._max.sortOrder ?? -1) + 1;
}

function serializePreset(row: {
  id: string;
  slotNumber: number;
  label: string;
  stepsJson: string;
  sortOrder: number;
  isActive: boolean;
  ownerUserId?: string | null;
  triggerKind?: string | null;
}) {
  let steps: ReturnType<typeof parseSoomgoMessageSteps> = [];
  try {
    steps = parseSoomgoMessageSteps(JSON.parse(row.stepsJson)) ?? [];
  } catch {
    steps = [];
  }
  return {
    id: row.id,
    slotNumber: row.slotNumber,
    label: row.label,
    steps,
    sortOrder: row.sortOrder,
    isActive: row.isActive,
    ownerUserId: row.ownerUserId ?? null,
    ownerScope: telecrmCategoryOwnerScope(row.ownerUserId ?? null),
    triggerKind: isSoomgoAutoTriggerKind(row.triggerKind) ? row.triggerKind : null,
  };
}

router.get('/auto-messages', requireStaffPermission('crm.view', 'crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  try {
    res.json(await listTelecrmSoomgoAutoMessages(tenantId, req.query.operatingCompanyId));
  } catch (e) {
    if (e instanceof Error && e.message === 'BRAND_REQUIRED') {
      res.status(400).json({ error: '브랜드를 선택한 뒤 다시 해 주세요.' });
      return;
    }
    if (e instanceof Error && e.message === 'INVALID_BRAND') {
      res.status(400).json({ error: '브랜드를 찾을 수 없습니다.' });
      return;
    }
    throw e;
  }
});

router.get('/auto-messages/resolve', requireStaffPermission('crm.view', 'crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const triggerKind = String(req.query.triggerKind ?? '');
  const operatingCompanyId =
    req.query.operatingCompanyId == null || req.query.operatingCompanyId === ''
      ? null
      : String(req.query.operatingCompanyId);
  try {
    const item = await resolveTelecrmSoomgoIntakeAutoMessageForSend(
      tenantId,
      operatingCompanyId,
      triggerKind,
    );
    res.json({ item });
  } catch (e) {
    if (e instanceof Error && e.message === 'INVALID_TRIGGER') {
      res.status(400).json({ error: '자동 메시지 종류가 올바르지 않습니다.' });
      return;
    }
    if (e instanceof Error && e.message === 'BRAND_REQUIRED') {
      res.status(400).json({ error: '브랜드를 선택한 뒤 다시 해 주세요.' });
      return;
    }
    if (e instanceof Error && e.message === 'INVALID_BRAND') {
      res.status(400).json({ error: '브랜드를 찾을 수 없습니다.' });
      return;
    }
    throw e;
  }
});

function brandErrorToRes(e: unknown, res: { status: (n: number) => { json: (b: unknown) => void } }): boolean {
  if (e instanceof Error && e.message === 'BRAND_REQUIRED') {
    res.status(400).json({ error: '브랜드를 선택한 뒤 다시 해 주세요.' });
    return true;
  }
  if (e instanceof Error && e.message === 'INVALID_BRAND') {
    res.status(400).json({ error: '브랜드를 찾을 수 없습니다.' });
    return true;
  }
  if (e instanceof Error && e.message === 'STEPS_REQUIRED') {
    res.status(400).json({ error: '켜려면 문구를 1개 이상 넣어 주세요.' });
    return true;
  }
  return false;
}

// 「견적 세트」 뒤 문구 — 브랜드별 (견적보내기 서식 뒤에 이어 보낼 것)
router.get('/auto-messages/auto_quote_set/resolve', requireStaffPermission('crm.view', 'crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  try {
    const operatingCompanyId = req.query.operatingCompanyId == null || req.query.operatingCompanyId === '' ? null : String(req.query.operatingCompanyId);
    res.json({ item: await resolveTelecrmSoomgoQuoteSetForSend(tenantId, operatingCompanyId) });
  } catch (e) {
    if (brandErrorToRes(e, res)) return;
    throw e;
  }
});
router.get('/auto-messages/auto_quote_set', requireStaffPermission('crm.view', 'crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  try {
    res.json(await getTelecrmSoomgoQuoteSet(tenantId, req.query.operatingCompanyId));
  } catch (e) {
    if (brandErrorToRes(e, res)) return;
    throw e;
  }
});
router.put('/auto-messages/auto_quote_set', requireStaffPermission('crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const { steps, isActive, operatingCompanyId } = req.body as { steps?: unknown; isActive?: boolean; operatingCompanyId?: string | null };
  try {
    res.json(await upsertTelecrmSoomgoQuoteSet(tenantId, operatingCompanyId ?? null, { steps, isActive: isActive === true }));
  } catch (e) {
    if (brandErrorToRes(e, res)) return;
    throw e;
  }
});

router.get('/auto-messages/auto_quote/resolve', requireStaffPermission('crm.view', 'crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  try {
    const operatingCompanyId =
      req.query.operatingCompanyId == null || req.query.operatingCompanyId === ''
        ? null
        : String(req.query.operatingCompanyId);
    const item = await resolveTelecrmSoomgoQuoteAutoMessageForSend(tenantId, operatingCompanyId);
    res.json({ item });
  } catch (e) {
    if (e instanceof Error && e.message === 'BRAND_REQUIRED') {
      res.status(400).json({ error: '브랜드를 선택한 뒤 다시 해 주세요.' });
      return;
    }
    if (e instanceof Error && e.message === 'INVALID_BRAND') {
      res.status(400).json({ error: '브랜드를 찾을 수 없습니다.' });
      return;
    }
    throw e;
  }
});

router.get('/auto-messages/call/resolve', requireStaffPermission('crm.view'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const user = (req as unknown as { user: AuthPayload }).user;
  try {
    const operatingCompanyId =
      req.query.operatingCompanyId == null || req.query.operatingCompanyId === ''
        ? null
        : String(req.query.operatingCompanyId);
    const item = await resolveTelecrmSoomgoCallAutoMessageForSend(
      tenantId,
      user.userId,
      operatingCompanyId,
    );
    res.json({ item });
  } catch (e) {
    if (e instanceof Error && e.message === 'BRAND_REQUIRED') {
      res.status(400).json({ error: '브랜드를 선택한 뒤 다시 해 주세요.' });
      return;
    }
    if (e instanceof Error && e.message === 'INVALID_BRAND') {
      res.status(400).json({ error: '브랜드를 찾을 수 없습니다.' });
      return;
    }
    throw e;
  }
});

router.get('/auto-messages/call', requireStaffPermission('crm.view', 'crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const user = (req as unknown as { user: AuthPayload }).user;
  try {
    res.json(await getTelecrmSoomgoCallAutoMessage(tenantId, user.userId, req.query.operatingCompanyId));
  } catch (e) {
    if (e instanceof Error && e.message === 'BRAND_REQUIRED') {
      res.status(400).json({ error: '브랜드를 선택한 뒤 다시 해 주세요.' });
      return;
    }
    if (e instanceof Error && e.message === 'INVALID_BRAND') {
      res.status(400).json({ error: '브랜드를 찾을 수 없습니다.' });
      return;
    }
    throw e;
  }
});

router.put('/auto-messages/call', requireStaffPermission('crm.view', 'crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const user = (req as unknown as { user: AuthPayload }).user;
  const { steps, isActive, operatingCompanyId } = req.body as {
    steps?: unknown;
    isActive?: boolean;
    operatingCompanyId?: string | null;
  };
  try {
    const item = await upsertTelecrmSoomgoCallAutoMessage(tenantId, user.userId, operatingCompanyId ?? null, {
      steps,
      isActive: isActive === true,
    });
    res.json(item);
  } catch (e) {
    if (e instanceof Error && e.message === 'STEPS_REQUIRED') {
      res.status(400).json({ error: '자동 전송을 켜려면 스텝을 1개 이상 추가해 주세요.' });
      return;
    }
    if (e instanceof Error && e.message === 'BRAND_REQUIRED') {
      res.status(400).json({ error: '브랜드를 선택한 뒤 다시 해 주세요.' });
      return;
    }
    if (e instanceof Error && e.message === 'INVALID_BRAND') {
      res.status(400).json({ error: '브랜드를 찾을 수 없습니다.' });
      return;
    }
    throw e;
  }
});

router.get('/auto-messages/auto_quote', requireStaffPermission('crm.view', 'crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  try {
    res.json(await getTelecrmSoomgoQuoteAutoMessage(tenantId, req.query.operatingCompanyId));
  } catch (e) {
    if (e instanceof Error && e.message === 'BRAND_REQUIRED') {
      res.status(400).json({ error: '브랜드를 선택한 뒤 다시 해 주세요.' });
      return;
    }
    if (e instanceof Error && e.message === 'INVALID_BRAND') {
      res.status(400).json({ error: '브랜드를 찾을 수 없습니다.' });
      return;
    }
    throw e;
  }
});

router.put('/auto-messages/auto_quote', requireStaffPermission('crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const { steps, isActive, paybackWon, operatingCompanyId } = req.body as {
    steps?: unknown;
    isActive?: boolean;
    paybackWon?: unknown;
    operatingCompanyId?: string | null;
  };
  try {
    const item = await upsertTelecrmSoomgoQuoteAutoMessage(tenantId, operatingCompanyId ?? null, {
      steps,
      isActive: isActive === true,
      paybackWon,
    });
    res.json(item);
  } catch (e) {
    if (e instanceof Error && e.message === 'STEPS_REQUIRED') {
      res.status(400).json({ error: '자동 전송을 켜려면 스텝을 1개 이상 추가해 주세요.' });
      return;
    }
    if (e instanceof Error && e.message === 'INVALID_PAYBACK') {
      res.status(400).json({ error: '페이백 금액이 올바르지 않습니다.' });
      return;
    }
    if (e instanceof Error && e.message === 'BRAND_REQUIRED') {
      res.status(400).json({ error: '브랜드를 선택한 뒤 다시 해 주세요.' });
      return;
    }
    if (e instanceof Error && e.message === 'INVALID_BRAND') {
      res.status(400).json({ error: '브랜드를 찾을 수 없습니다.' });
      return;
    }
    throw e;
  }
});

router.put('/auto-messages/:triggerKind', requireStaffPermission('crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const triggerKind = req.params.triggerKind;
  const { steps, isActive, operatingCompanyId } = req.body as {
    steps?: unknown;
    isActive?: boolean;
    operatingCompanyId?: string | null;
  };
  try {
    const item = await upsertTelecrmSoomgoAutoMessage(tenantId, triggerKind, {
      steps,
      isActive: isActive === true,
      operatingCompanyId,
    });
    res.json(item);
  } catch (e) {
    if (e instanceof Error && e.message === 'INVALID_TRIGGER') {
      res.status(400).json({ error: '자동 메시지 종류가 올바르지 않습니다.' });
      return;
    }
    if (e instanceof Error && e.message === 'BRAND_REQUIRED') {
      res.status(400).json({ error: '브랜드를 선택한 뒤 다시 해 주세요.' });
      return;
    }
    if (e instanceof Error && e.message === 'INVALID_BRAND') {
      res.status(400).json({ error: '브랜드를 찾을 수 없습니다.' });
      return;
    }
    if (e instanceof Error && e.message === 'STEPS_REQUIRED') {
      res.status(400).json({ error: '자동 전송을 켜려면 스텝을 1개 이상 추가해 주세요.' });
      return;
    }
    throw e;
  }
});

async function findVisibleManualPreset(tenantId: string, userId: string, presetId: string) {
  return prisma.telecrmSoomgoMessagePreset.findFirst({
    where: {
      AND: [
        { id: presetId, tenantId },
        { OR: [{ ownerUserId: null }, { ownerUserId: userId }] },
        manualSoomgoPresetWhereExtra(),
      ],
    },
  });
}

router.get('/use-states', requireStaffPermission('crm.view', 'crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const user = (req as unknown as { user: AuthPayload }).user;
  const rows = await prisma.telecrmSoomgoPresetUse.findMany({
    where: { tenantId, userId: user.userId },
    select: { presetId: true, favorite: true, useCount: true, lastUsedAt: true },
  });
  res.json({
    states: rows.map((row) => ({
      presetId: row.presetId,
      favorite: row.favorite,
      useCount: row.useCount,
      lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
    })),
  });
});

router.post('/:id/used', requireStaffPermission('crm.view', 'crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const user = (req as unknown as { user: AuthPayload }).user;
  const preset = await findVisibleManualPreset(tenantId, user.userId, String(req.params.id));
  if (!preset) {
    res.status(404).json({ error: '문구를 찾을 수 없어요.' });
    return;
  }
  const row = await prisma.telecrmSoomgoPresetUse.upsert({
    where: {
      tenantId_userId_presetId: { tenantId, userId: user.userId, presetId: preset.id },
    },
    create: {
      tenantId,
      userId: user.userId,
      presetId: preset.id,
      useCount: 1,
      lastUsedAt: new Date(),
    },
    update: { useCount: { increment: 1 }, lastUsedAt: new Date() },
  });
  res.json({
    presetId: row.presetId,
    favorite: row.favorite,
    useCount: row.useCount,
    lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
  });
});

router.put('/:id/favorite', requireStaffPermission('crm.view', 'crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const user = (req as unknown as { user: AuthPayload }).user;
  const preset = await findVisibleManualPreset(tenantId, user.userId, String(req.params.id));
  if (!preset) {
    res.status(404).json({ error: '문구를 찾을 수 없어요.' });
    return;
  }
  const favorite = (req.body as { favorite?: unknown }).favorite === true;
  const row = await prisma.telecrmSoomgoPresetUse.upsert({
    where: {
      tenantId_userId_presetId: { tenantId, userId: user.userId, presetId: preset.id },
    },
    create: {
      tenantId,
      userId: user.userId,
      presetId: preset.id,
      favorite,
    },
    update: { favorite },
  });
  res.json({
    presetId: row.presetId,
    favorite: row.favorite,
    useCount: row.useCount,
    lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
  });
});

router.get('/', requireStaffPermission('crm.view', 'crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const user = (req as unknown as { user: AuthPayload }).user;
  const scope = parseTelecrmCatalogScope(req.query.scope);
  const includeInactive = req.query.includeInactive === '1' || req.query.includeInactive === 'true';
  const rows = await prisma.telecrmSoomgoMessagePreset.findMany({
    where: {
      AND: [
        telecrmSoomgoMessagePresetWhere(scope, tenantId, user.userId),
        manualSoomgoPresetWhereExtra(),
        ...(includeInactive ? [] : [{ isActive: true }]),
      ],
    },
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
  });
  const presets =
    scope === 'work'
      ? sortTelecrmSoomgoMessagePresetsForWork(rows).map(serializePreset)
      : rows.map(serializePreset);
  res.json({ presets });
});

router.post('/', requireStaffPermission('crm.view', 'crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const user = (req as unknown as { user: AuthPayload }).user;
  const ownerScope = parseTelecrmCatalogOwnerScope(
    (req.body as { ownerScope?: string }).ownerScope ?? (req.body as { scope?: string }).scope,
  );
  if (!(await denyUnlessCanCreateTelecrmCatalog(res, user, ownerScope))) return;

  const { label, steps, sortOrder } = req.body as {
    label?: string;
    steps?: unknown;
    sortOrder?: number;
  };
  const parsedSteps = parseSoomgoMessageSteps(steps);
  if (!parsedSteps?.length) {
    res.status(400).json({ error: '전송 스텝을 1개 이상 입력해 주세요.' });
    return;
  }
  const trimmedLabel = label?.trim() ?? '';
  if (!trimmedLabel) {
    res.status(400).json({ error: '프리셋 이름을 입력해 주세요.' });
    return;
  }

  const ownerUserId = ownerScope === 'personal' ? user.userId : null;
  const count = await prisma.telecrmSoomgoMessagePreset.count({
    where: { tenantId, ownerUserId, ...manualSoomgoPresetWhereExtra() },
  });
  if (count >= SOOMGO_MESSAGE_PRESET_MAX) {
    res.status(400).json({ error: `프리셋은 최대 ${SOOMGO_MESSAGE_PRESET_MAX}개까지 등록할 수 있습니다.` });
    return;
  }

  const nextOrder = await nextPresetSortOrder(tenantId, ownerUserId);
  const created = await prisma.telecrmSoomgoMessagePreset.create({
    data: {
      tenantId,
      ownerUserId,
      slotNumber: 0,
      label: trimmedLabel.slice(0, 120),
      stepsJson: JSON.stringify(parsedSteps),
      sortOrder: parseSortOrder(sortOrder, nextOrder),
    },
  });
  res.status(201).json(serializePreset(created));
});

router.patch('/:id', requireStaffPermission('crm.view', 'crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const user = (req as unknown as { user: AuthPayload }).user;
  const id = req.params.id;
  const existing = await prisma.telecrmSoomgoMessagePreset.findFirst({ where: { id, tenantId } });
  if (!existing) {
    res.status(404).json({ error: '프리셋을 찾을 수 없습니다.' });
    return;
  }
  if (!(await denyUnlessCanMutateTelecrmCategory(res, user, existing))) return;

  const { label, steps, sortOrder, isActive } = req.body as {
    label?: string;
    steps?: unknown;
    sortOrder?: number;
    isActive?: boolean;
  };
  const data: Record<string, unknown> = {};
  if (label != null) {
    const t = label.trim();
    if (!t) {
      res.status(400).json({ error: '프리셋 이름을 입력해 주세요.' });
      return;
    }
    data.label = t.slice(0, 120);
  }
  if (steps != null) {
    const parsedSteps = parseSoomgoMessageSteps(steps);
    if (!parsedSteps?.length) {
      res.status(400).json({ error: '전송 스텝을 1개 이상 입력해 주세요.' });
      return;
    }
    data.stepsJson = JSON.stringify(parsedSteps);
  }
  if (sortOrder != null) data.sortOrder = parseSortOrder(sortOrder, existing.sortOrder);
  if (typeof isActive === 'boolean') data.isActive = isActive;

  const ownerScopeRaw = (req.body as { ownerScope?: string }).ownerScope;
  if (ownerScopeRaw === 'shared' || ownerScopeRaw === 'personal') {
    if (isSoomgoAutoTriggerKind(existing.triggerKind)) {
      res.status(400).json({ error: '자동 메시지는 공용·개인으로 바꿀 수 없어요.' });
      return;
    }
    const nextOwner = ownerScopeRaw === 'personal' ? user.userId : null;
    if (nextOwner !== existing.ownerUserId) {
      if (!(await denyUnlessCanCreateTelecrmCatalog(res, user, ownerScopeRaw))) return;
      const movedCount = await prisma.telecrmSoomgoMessagePreset.count({
        where: { tenantId, ownerUserId: nextOwner, ...manualSoomgoPresetWhereExtra() },
      });
      if (movedCount >= SOOMGO_MESSAGE_PRESET_MAX) {
        res.status(400).json({ error: '그쪽으로는 더 옮길 수 없어요.' });
        return;
      }
      data.ownerUserId = nextOwner;
    }
  }

  const updated = await prisma.telecrmSoomgoMessagePreset.update({ where: { id }, data });
  res.json(serializePreset(updated));
});

router.delete('/:id', requireStaffPermission('crm.view', 'crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const user = (req as unknown as { user: AuthPayload }).user;
  const id = req.params.id;
  const existing = await prisma.telecrmSoomgoMessagePreset.findFirst({ where: { id, tenantId } });
  if (!existing) {
    res.status(404).json({ error: '프리셋을 찾을 수 없습니다.' });
    return;
  }
  if (!(await denyUnlessCanMutateTelecrmCategory(res, user, existing))) return;
  if (isSoomgoAutoTriggerKind(existing.triggerKind)) {
    res.status(400).json({ error: '자동 메시지는 삭제할 수 없습니다. 「자동메시지」 탭에서 끄거나 수정해 주세요.' });
    return;
  }
  const { password } = req.body as { password?: string };
  if (!(await requireTelecrmActorPassword(res, user.userId, tenantId, password))) return;
  await prisma.telecrmSoomgoMessagePreset.delete({ where: { id } });
  res.json({ ok: true });
});

router.post('/upload-image', requireStaffPermission('crm.view', 'crm.settings'), upload.single('image'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  if (!isCloudinaryConfigured()) {
    res.status(503).json({ error: '파일 저장소가 준비되지 않았습니다.' });
    return;
  }
  const file = req.file;
  if (!file?.buffer?.length) {
    res.status(400).json({ error: '이미지 파일이 필요합니다.' });
    return;
  }
  try {
    const result = await uploadObjectBuffer({
      folder: `cbiseo/telecrm/soomgo-presets/${tenantId}`,
      buffer: file.buffer,
      contentType: file.mimetype,
      resourceType: 'image',
    });
    res.json({ url: result.secureUrl });
  } catch {
    res.status(500).json({ error: '이미지 업로드에 실패했습니다.' });
  }
});

export const telecrmSoomgoMessagePresetsRouter = router;

import type { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import { MISO_MESSAGE_PRESET_MAX, parseMisoMessageSteps } from '../../lib/misoMessagePresets.js';
import { parseSortOrder } from './telecrm.helpers.js';
import {
  parseTelecrmCatalogScope,
  sortTelecrmCategoriesForWork,
  telecrmCategoryOwnerScope,
  type TelecrmCatalogOwnerScope,
  type TelecrmCatalogScope,
} from './telecrmCatalogScope.helpers.js';
import { assertOperatingCompanyForTenant, requireTelecrmOperatingCompanyId } from './telecrmBrand.helpers.js';

export async function requireMisoBrand(tenantId: string, raw: unknown): Promise<string> {
  const operatingCompanyId = requireTelecrmOperatingCompanyId(raw);
  await assertOperatingCompanyForTenant(tenantId, operatingCompanyId);
  return operatingCompanyId;
}

type PresetRow = {
  id: string;
  slotNumber: number;
  label: string;
  stepsJson: string;
  sortOrder: number;
  isActive: boolean;
  ownerUserId: string | null;
};

function serializePreset(row: PresetRow) {
  let steps: ReturnType<typeof parseMisoMessageSteps> = [];
  try {
    steps = parseMisoMessageSteps(JSON.parse(row.stepsJson)) ?? [];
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
    ownerUserId: row.ownerUserId,
    ownerScope: telecrmCategoryOwnerScope(row.ownerUserId),
    triggerKind: null as null,
  };
}

function presetWhere(
  scope: TelecrmCatalogScope,
  tenantId: string,
  userId: string,
  operatingCompanyId: string,
): Prisma.TelecrmMisoMessagePresetWhereInput {
  const brand = { tenantId, operatingCompanyId };
  if (scope === 'shared') return { ...brand, ownerUserId: null };
  if (scope === 'personal') return { ...brand, ownerUserId: userId };
  return { ...brand, OR: [{ ownerUserId: null }, { ownerUserId: userId }] };
}

async function nextSortOrder(
  tenantId: string,
  operatingCompanyId: string,
  ownerUserId: string | null,
): Promise<number> {
  const agg = await prisma.telecrmMisoMessagePreset.aggregate({
    where: { tenantId, operatingCompanyId, ownerUserId },
    _max: { sortOrder: true },
  });
  return (agg._max.sortOrder ?? -1) + 1;
}

export async function findMisoPresetInBrand(tenantId: string, operatingCompanyId: string, id: string) {
  return prisma.telecrmMisoMessagePreset.findFirst({
    where: { id, tenantId, operatingCompanyId },
  });
}

export async function listMisoMessagePresets(input: {
  tenantId: string;
  userId: string;
  operatingCompanyId: string;
  scopeRaw: unknown;
  includeInactive: boolean;
}) {
  const scope = parseTelecrmCatalogScope(input.scopeRaw);
  const rows = await prisma.telecrmMisoMessagePreset.findMany({
    where: {
      AND: [
        presetWhere(scope, input.tenantId, input.userId, input.operatingCompanyId),
        ...(input.includeInactive ? [] : [{ isActive: true }]),
      ],
    },
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
  });
  const ordered = scope === 'work' ? sortTelecrmCategoriesForWork(rows) : rows;
  return { presets: ordered.map(serializePreset) };
}

export async function createMisoMessagePreset(input: {
  tenantId: string;
  userId: string;
  operatingCompanyId: string;
  ownerScope: TelecrmCatalogOwnerScope;
  label: unknown;
  steps: unknown;
  sortOrder: unknown;
}) {
  const parsedSteps = parseMisoMessageSteps(input.steps);
  if (!parsedSteps?.length) throw new Error('STEPS_REQUIRED');
  const label = typeof input.label === 'string' ? input.label.trim() : '';
  if (!label) throw new Error('LABEL_REQUIRED');
  const ownerUserId = input.ownerScope === 'personal' ? input.userId : null;
  const count = await prisma.telecrmMisoMessagePreset.count({
    where: { tenantId: input.tenantId, operatingCompanyId: input.operatingCompanyId, ownerUserId },
  });
  if (count >= MISO_MESSAGE_PRESET_MAX) throw new Error('PRESET_LIMIT');
  const sortOrder = await nextSortOrder(input.tenantId, input.operatingCompanyId, ownerUserId);
  const created = await prisma.telecrmMisoMessagePreset.create({
    data: {
      tenantId: input.tenantId,
      operatingCompanyId: input.operatingCompanyId,
      ownerUserId,
      slotNumber: 0,
      label: label.slice(0, 120),
      stepsJson: JSON.stringify(parsedSteps),
      sortOrder: parseSortOrder(input.sortOrder, sortOrder),
    },
  });
  return serializePreset(created);
}

export async function updateMisoMessagePreset(input: {
  tenantId: string;
  operatingCompanyId: string;
  userId: string;
  id: string;
  label?: unknown;
  steps?: unknown;
  sortOrder?: unknown;
  isActive?: boolean;
  ownerScope?: TelecrmCatalogOwnerScope;
}) {
  const existing = await findMisoPresetInBrand(input.tenantId, input.operatingCompanyId, input.id);
  if (!existing) throw new Error('NOT_FOUND');
  const data: Prisma.TelecrmMisoMessagePresetUncheckedUpdateManyInput = {};
  if (input.label != null) {
    const label = typeof input.label === 'string' ? input.label.trim() : '';
    if (!label) throw new Error('LABEL_REQUIRED');
    data.label = label.slice(0, 120);
  }
  if (input.steps != null) {
    const parsedSteps = parseMisoMessageSteps(input.steps);
    if (!parsedSteps?.length) throw new Error('STEPS_REQUIRED');
    data.stepsJson = JSON.stringify(parsedSteps);
  }
  if (input.sortOrder != null) data.sortOrder = parseSortOrder(input.sortOrder, existing.sortOrder);
  if (typeof input.isActive === 'boolean') data.isActive = input.isActive;
  if (input.ownerScope === 'shared' || input.ownerScope === 'personal') {
    const nextOwner = input.ownerScope === 'personal' ? input.userId : null;
    if (nextOwner !== existing.ownerUserId) {
      const movedCount = await prisma.telecrmMisoMessagePreset.count({
        where: {
          tenantId: input.tenantId,
          operatingCompanyId: input.operatingCompanyId,
          ownerUserId: nextOwner,
        },
      });
      if (movedCount >= MISO_MESSAGE_PRESET_MAX) throw new Error('MOVE_LIMIT');
      data.ownerUserId = nextOwner;
    }
  }
  if (Object.keys(data).length === 0) return serializePreset(existing);
  await prisma.telecrmMisoMessagePreset.updateMany({
    where: { id: existing.id, tenantId: input.tenantId, operatingCompanyId: input.operatingCompanyId },
    data,
  });
  const updated = await findMisoPresetInBrand(input.tenantId, input.operatingCompanyId, existing.id);
  if (!updated) throw new Error('NOT_FOUND');
  return serializePreset(updated);
}

export async function deleteMisoMessagePreset(tenantId: string, operatingCompanyId: string, id: string) {
  const existing = await findMisoPresetInBrand(tenantId, operatingCompanyId, id);
  if (!existing) throw new Error('NOT_FOUND');
  const deleted = await prisma.$transaction(async (tx) => {
    await tx.telecrmMisoNewRoomAutoMessage.updateMany({
      where: { tenantId, operatingCompanyId, presetId: id },
      data: { enabled: false, presetId: null },
    });
    return tx.telecrmMisoMessagePreset.deleteMany({
      where: { id, tenantId, operatingCompanyId },
    });
  });
  if (deleted.count !== 1) throw new Error('NOT_FOUND');
}

function serializeUse(row: {
  presetId: string;
  favorite: boolean;
  useCount: number;
  lastUsedAt: Date | null;
}) {
  return {
    presetId: row.presetId,
    favorite: row.favorite,
    useCount: row.useCount,
    lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
  };
}

async function findVisiblePreset(tenantId: string, userId: string, operatingCompanyId: string, presetId: string) {
  return prisma.telecrmMisoMessagePreset.findFirst({
    where: {
      id: presetId,
      tenantId,
      operatingCompanyId,
      OR: [{ ownerUserId: null }, { ownerUserId: userId }],
    },
  });
}

export async function listMisoPresetUseStates(tenantId: string, userId: string, operatingCompanyId: string) {
  const rows = await prisma.telecrmMisoPresetUse.findMany({
    where: { tenantId, userId, preset: { tenantId, operatingCompanyId } },
    select: { presetId: true, favorite: true, useCount: true, lastUsedAt: true },
  });
  return { states: rows.map(serializeUse) };
}

export async function markMisoPresetUsed(
  tenantId: string,
  userId: string,
  operatingCompanyId: string,
  presetId: string,
) {
  const preset = await findVisiblePreset(tenantId, userId, operatingCompanyId, presetId);
  if (!preset) throw new Error('NOT_FOUND');
  const row = await prisma.telecrmMisoPresetUse.upsert({
    where: { tenantId_userId_presetId: { tenantId, userId, presetId: preset.id } },
    create: { tenantId, userId, presetId: preset.id, useCount: 1, lastUsedAt: new Date() },
    update: { useCount: { increment: 1 }, lastUsedAt: new Date() },
  });
  return serializeUse(row);
}

export async function setMisoPresetFavorite(
  tenantId: string,
  userId: string,
  operatingCompanyId: string,
  presetId: string,
  favorite: boolean,
) {
  const preset = await findVisiblePreset(tenantId, userId, operatingCompanyId, presetId);
  if (!preset) throw new Error('NOT_FOUND');
  const row = await prisma.telecrmMisoPresetUse.upsert({
    where: { tenantId_userId_presetId: { tenantId, userId, presetId: preset.id } },
    create: { tenantId, userId, presetId: preset.id, favorite },
    update: { favorite },
  });
  return serializeUse(row);
}

export async function getMisoNewRoomAutoMessage(tenantId: string, operatingCompanyId: string) {
  const row = await prisma.telecrmMisoNewRoomAutoMessage.findFirst({
    where: { tenantId, operatingCompanyId },
  });
  if (!row) return { enabled: false, presetId: null, updatedAt: null };
  return {
    enabled: row.enabled,
    presetId: row.presetId,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function putMisoNewRoomAutoMessage(input: {
  tenantId: string;
  operatingCompanyId: string;
  enabled: unknown;
  presetId: unknown;
}) {
  if (typeof input.enabled !== 'boolean') throw new Error('ENABLED_REQUIRED');
  let presetId: string | null = null;
  if (typeof input.presetId === 'string' && input.presetId.trim()) {
    const preset = await prisma.telecrmMisoMessagePreset.findFirst({
      where: {
        id: input.presetId.trim(),
        tenantId: input.tenantId,
        operatingCompanyId: input.operatingCompanyId,
      },
      select: { id: true },
    });
    if (!preset) throw new Error('NOT_FOUND');
    presetId = preset.id;
  }
  if (input.enabled && !presetId) throw new Error('PRESET_REQUIRED');
  const row = await prisma.telecrmMisoNewRoomAutoMessage.upsert({
    where: {
      tenantId_operatingCompanyId: {
        tenantId: input.tenantId,
        operatingCompanyId: input.operatingCompanyId,
      },
    },
    create: {
      tenantId: input.tenantId,
      operatingCompanyId: input.operatingCompanyId,
      enabled: input.enabled,
      presetId,
    },
    update: { enabled: input.enabled, presetId },
  });
  return {
    enabled: row.enabled,
    presetId: row.presetId,
    updatedAt: row.updatedAt.toISOString(),
  };
}

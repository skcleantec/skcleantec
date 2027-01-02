import { prisma } from '../../lib/prisma.js';
import { parseSoomgoMessageSteps, SOOMGO_QUOTE_SET_TRIGGER_KIND } from '../../lib/soomgoMessagePresets.js';
import { assertOperatingCompanyForTenant, requireTelecrmOperatingCompanyId } from './telecrmBrand.helpers.js';
import { presetForSend } from './telecrmSoomgoPresetBrand.js';

/**
 * 「견적 세트」 뒤 문구 — 브랜드별. 견적보내기 서식(금액 채움) 뒤에 이 스텝들을 이어 보낸다.
 * 켜 둔 브랜드에만 「견적 세트」 단추가 보인다(예: SK클린텍 2가지 약속 · 7가지 서비스).
 */
const SET_LABEL = '견적 세트 뒤 문구';

function parseStepsJson(stepsJson: string) {
  try {
    return parseSoomgoMessageSteps(JSON.parse(stepsJson)) ?? [];
  } catch {
    return [];
  }
}

function serializeRow(row: { id: string; label: string; stepsJson: string; isActive: boolean; operatingCompanyId: string | null }) {
  return {
    triggerKind: SOOMGO_QUOTE_SET_TRIGGER_KIND,
    id: row.id,
    label: row.label,
    steps: parseStepsJson(row.stepsJson),
    isActive: row.isActive,
    operatingCompanyId: row.operatingCompanyId,
  };
}

function findRow(tenantId: string, operatingCompanyId: string) {
  return prisma.telecrmSoomgoMessagePreset.findFirst({
    where: { tenantId, triggerKind: SOOMGO_QUOTE_SET_TRIGGER_KIND, operatingCompanyId, ownerUserId: null },
  });
}

export async function getTelecrmSoomgoQuoteSet(tenantId: string, operatingCompanyIdRaw: unknown) {
  const operatingCompanyId = requireTelecrmOperatingCompanyId(operatingCompanyIdRaw);
  await assertOperatingCompanyForTenant(tenantId, operatingCompanyId);
  const row = await findRow(tenantId, operatingCompanyId);
  if (row) return { item: serializeRow(row) };
  return { item: { triggerKind: SOOMGO_QUOTE_SET_TRIGGER_KIND, id: '', label: SET_LABEL, steps: [], isActive: false, operatingCompanyId } };
}

/** 보낼 때 — 켜져 있고 스텝이 있을 때만 돌려준다(아니면 null → 단추 숨김) */
export async function resolveTelecrmSoomgoQuoteSetForSend(tenantId: string, operatingCompanyId: string | null) {
  if (!operatingCompanyId) return null;
  await assertOperatingCompanyForTenant(tenantId, operatingCompanyId);
  const row = await findRow(tenantId, operatingCompanyId);
  if (!row?.triggerKind || !row.operatingCompanyId) return null;
  if (
    !presetForSend({
      id: row.id,
      tenantId: row.tenantId,
      ownerUserId: row.ownerUserId,
      operatingCompanyId: row.operatingCompanyId,
      triggerKind: row.triggerKind,
      stepsJson: row.stepsJson,
      isActive: row.isActive,
      paybackWon: row.paybackWon,
      label: row.label,
    })
  ) {
    return null;
  }
  return serializeRow(row);
}

export async function upsertTelecrmSoomgoQuoteSet(tenantId: string, operatingCompanyIdRaw: unknown, input: { steps: unknown; isActive: boolean }) {
  const operatingCompanyId = requireTelecrmOperatingCompanyId(operatingCompanyIdRaw);
  await assertOperatingCompanyForTenant(tenantId, operatingCompanyId);
  const parsedSteps = parseSoomgoMessageSteps(input.steps);
  if (input.isActive && (!parsedSteps || parsedSteps.length === 0)) throw new Error('STEPS_REQUIRED');
  const existing = await findRow(tenantId, operatingCompanyId);
  const data = { label: SET_LABEL, stepsJson: JSON.stringify(parsedSteps ?? []), isActive: input.isActive };
  const row = existing
    ? await prisma.telecrmSoomgoMessagePreset.update({ where: { id: existing.id }, data })
    : await prisma.telecrmSoomgoMessagePreset.create({
        data: { tenantId, ownerUserId: null, operatingCompanyId, slotNumber: 0, sortOrder: 11, triggerKind: SOOMGO_QUOTE_SET_TRIGGER_KIND, ...data },
      });
  return serializeRow(row);
}

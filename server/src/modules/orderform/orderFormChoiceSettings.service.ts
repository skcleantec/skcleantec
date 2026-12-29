/**
 * 발급 화면 톱니바퀴 — 시간대·건축물 유형을 한 곳에서 바꾸면 모든 화면에 들어가게 한다.
 *
 * 시간대: 업체 공통 표시 글자(order_form_config.time_slot_labels_json, 팀장 앱·스케줄·접수가 씀)와
 *   모든 발주서 양식의 「시간대」 칸 선택지(발급·고객 발주서가 씀)를 같은 글자로 한 번에 바꾼다.
 *   저장값은 늘 오전·오후·사이청소·조율 네 가지라 예전 접수·스케줄은 그대로다.
 * 건축물 유형: order_form_config.property_type_options_json 한 곳에 두고,
 *   발주서·고객 발주서·접수 수정·텔레CRM이 이 목록을 먼저 본다.
 */
import { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import {
  ORDER_TIME_SLOT_VALUES,
  parseOrderTimeSlotLabelsJson,
  parseTimeSlotOptionEntries,
  resolveOrderTimeSlotLabels,
  resolvePreferredTimeSlotForDetail,
  type OrderTimeSlot,
} from '../../lib/orderFormTimeSlotLabels.js';
import {
  DEFAULT_PROPERTY_TYPE_OPTIONS,
  parsePropertyTypeOptionsJson,
  validatePropertyTypeOptionsForSave,
  type PropertyTypeOption,
} from '../../lib/orderFormPropertyTypeOptions.js';
import { resolveCustomerPages } from '../../lib/orderFormCustomerPages.js';
import { getOrCreateOrderFormConfig } from '../tenants/tenantConfigSeed.service.js';

export type TimeSlotSetting = {
  value: OrderTimeSlot;
  label: string;
  enabled: boolean;
  /** 구체적 시각 목록. null = 양식에 적어 둔 적 없음(기본 시각을 씀) */
  details: string[] | null;
};

const TIME_DETAIL_MAX = 24;
const TIME_DETAIL_LABEL_MAX = 80;

function sanitizeDetails(raw: unknown): string[] | null {
  if (!Array.isArray(raw)) return null;
  const out: string[] = [];
  const seen = new Set<string>();
  for (const d of raw) {
    const t = String(d ?? '').trim().slice(0, TIME_DETAIL_LABEL_MAX);
    if (!t || seen.has(t)) continue;
    seen.add(t);
    out.push(t);
    if (out.length >= TIME_DETAIL_MAX) break;
  }
  return out;
}

export type OrderFormChoiceSettings = {
  timeSlots: TimeSlotSetting[];
  propertyTypes: PropertyTypeOption[];
  /** 업체 공통 건축물 유형을 저장했는지(아니면 기본 양식 목록을 보여 준 것) */
  propertyTypesSaved: boolean;
};

export const TIME_SLOT_LABEL_MAX = 40;

async function primaryTemplate(tenantId: string) {
  const templates = await prisma.orderFormTemplate.findMany({
    where: { tenantId },
    orderBy: [{ isDefault: 'desc' }, { sortOrder: 'asc' }, { createdAt: 'asc' }],
    select: {
      id: true,
      isDefault: true,
      status: true,
      customerWizardJson: true,
      fields: {
        where: { systemField: { in: ['preferredTime', 'propertyType'] } },
        select: { id: true, systemField: true, options: true },
      },
    },
  });
  return (
    templates.find((t) => t.isDefault && t.status !== 'ARCHIVED') ??
    templates.find((t) => t.status === 'PUBLISHED') ??
    templates[0] ??
    null
  );
}

export async function getOrderFormChoiceSettings(tenantId: string): Promise<OrderFormChoiceSettings> {
  const cfg = await getOrCreateOrderFormConfig(prisma, tenantId);
  const tenantLabels = parseOrderTimeSlotLabelsJson(cfg.timeSlotLabelsJson);
  const resolved = resolveOrderTimeSlotLabels(tenantLabels);
  const primary = await primaryTemplate(tenantId);

  const timeField = primary?.fields.find((f) => f.systemField === 'preferredTime');
  const entries = parseTimeSlotOptionEntries(timeField?.options);
  const byCode = new Map<string, (typeof entries)[number]>();
  for (const e of entries) {
    const code = resolvePreferredTimeSlotForDetail(e.label, tenantLabels);
    if (code && !byCode.has(code)) byCode.set(code, e);
  }
  const timeSlots: TimeSlotSetting[] = ORDER_TIME_SLOT_VALUES.map((value) => {
    const hit = byCode.get(value);
    return {
      value,
      label: hit?.label ?? resolved[value],
      enabled: entries.length === 0 ? true : Boolean(hit),
      details: hit?.detailsConfigured ? hit.details : null,
    };
  });

  const saved = parsePropertyTypeOptionsJson(cfg.propertyTypeOptionsJson);
  let propertyTypes: PropertyTypeOption[] = saved ?? [];
  if (!saved) {
    // 아직 저장 전 — 기본 양식이 보여 주던 목록 그대로(고객 페이지 → 양식 칸 → 기본값)
    const page = primary?.customerWizardJson != null
      ? resolveCustomerPages(primary.customerWizardJson).find((p) => p.id === 'property')
      : null;
    const fromPage = (page?.choices ?? [])
      .map((c) => ({ value: c.value.trim(), label: c.label.trim() }))
      .filter((c) => c.value && c.label);
    const field = primary?.fields.find((f) => f.systemField === 'propertyType');
    const fromField = Array.isArray(field?.options)
      ? (field!.options as unknown[]).map((o) => String(o ?? '').trim()).filter(Boolean).map((v) => ({ value: v, label: v }))
      : [];
    propertyTypes = fromPage.length ? fromPage : fromField.length ? fromField : [...DEFAULT_PROPERTY_TYPE_OPTIONS];
  }
  return { timeSlots, propertyTypes, propertyTypesSaved: Boolean(saved) };
}

export type SaveResult = { ok: true; settings: OrderFormChoiceSettings } | { ok: false; error: string };

export async function saveOrderFormTimeSlots(tenantId: string, raw: unknown): Promise<SaveResult> {
  if (!Array.isArray(raw)) return { ok: false, error: '시간대 목록이 없어요.' };
  const next = new Map<OrderTimeSlot, { label: string; enabled: boolean; details: string[] | null }>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const row = item as { value?: unknown; label?: unknown; enabled?: unknown; details?: unknown };
    const value = String(row.value ?? '') as OrderTimeSlot;
    if (!(ORDER_TIME_SLOT_VALUES as readonly string[]).includes(value)) continue;
    const label = String(row.label ?? '').trim().normalize('NFC');
    // details 를 보내면 모든 양식의 구체적 시각을 이 목록으로 맞춘다. 안 보내면(null) 양식마다 있던 것을 둔다
    next.set(value, { label, enabled: row.enabled !== false, details: sanitizeDetails(row.details) });
  }
  if (next.size !== ORDER_TIME_SLOT_VALUES.length) return { ok: false, error: '오전·오후·사이청소·조율 네 칸이 모두 있어야 해요.' };
  const rows = ORDER_TIME_SLOT_VALUES.map((value) => ({ value, ...next.get(value)! }));
  if (rows.some((r) => !r.label)) return { ok: false, error: '버튼 글자가 빈 시간대가 있어요.' };
  if (rows.some((r) => r.label.length > TIME_SLOT_LABEL_MAX)) {
    return { ok: false, error: `시간대 버튼 글자는 ${TIME_SLOT_LABEL_MAX}자까지 적을 수 있어요.` };
  }
  if (new Set(rows.map((r) => r.label)).size !== rows.length) return { ok: false, error: '같은 글자의 시간대가 두 개 있어요.' };
  if (!rows.some((r) => r.enabled)) return { ok: false, error: '시간대를 한 개 이상 켜 두세요.' };

  const cfg = await getOrCreateOrderFormConfig(prisma, tenantId);
  const oldLabels = parseOrderTimeSlotLabelsJson(cfg.timeSlotLabelsJson);
  const prevJson =
    cfg.timeSlotLabelsJson && typeof cfg.timeSlotLabelsJson === 'object' && !Array.isArray(cfg.timeSlotLabelsJson)
      ? (cfg.timeSlotLabelsJson as Record<string, unknown>)
      : {};
  const nextJson: Record<string, unknown> = { ...prevJson };
  for (const r of rows) nextJson[r.value] = r.label;

  const templates = await prisma.orderFormTemplate.findMany({
    where: { tenantId },
    select: {
      fields: {
        where: { systemField: 'preferredTime' },
        select: { id: true, options: true },
      },
    },
  });

  await prisma.$transaction(async (tx) => {
    await tx.orderFormConfig.update({
      where: { tenantId },
      data: { timeSlotLabelsJson: nextJson as Prisma.InputJsonValue },
    });
    for (const t of templates) {
      for (const f of t.fields) {
        const entries = parseTimeSlotOptionEntries(f.options);
        const objectForm = entries.some((e) => e.detailsConfigured);
        const oldByCode = new Map<string, (typeof entries)[number]>();
        const others: (typeof entries)[number][] = [];
        for (const e of entries) {
          const code = resolvePreferredTimeSlotForDetail(e.label, oldLabels);
          if (code && !oldByCode.has(code)) oldByCode.set(code, e);
          else if (!code) others.push(e);
        }
        const anyNewDetails = rows.some((r) => r.details != null);
        const useObjects = objectForm || anyNewDetails;
        const options: unknown[] = [];
        for (const r of rows) {
          if (!r.enabled) continue;
          const old = oldByCode.get(r.value);
          if (!useObjects) {
            options.push(r.label);
            continue;
          }
          const details = r.details ?? (old?.detailsConfigured ? old.details : null);
          // 구체적 시각을 정한 적 없는 칸은 문자열로 두어 기본 시각을 그대로 쓰게 한다
          options.push(details == null ? r.label : { label: r.label, details });
        }
        // 네 가지에 맞지 않는 예전 하위 항목은 그대로 뒤에 둔다
        for (const e of others) options.push(useObjects && e.detailsConfigured ? { label: e.label, details: e.details } : e.label);
        await tx.orderFormTemplateField.update({
          where: { id: f.id },
          data: { options: options as Prisma.InputJsonValue },
        });
      }
    }
  });
  return { ok: true, settings: await getOrderFormChoiceSettings(tenantId) };
}

export async function saveOrderFormPropertyTypes(tenantId: string, raw: unknown): Promise<SaveResult> {
  const checked = validatePropertyTypeOptionsForSave(raw);
  if (!checked.ok) return checked;
  await getOrCreateOrderFormConfig(prisma, tenantId);
  await prisma.orderFormConfig.update({
    where: { tenantId },
    data: { propertyTypeOptionsJson: checked.options as unknown as Prisma.InputJsonValue },
  });
  return { ok: true, settings: await getOrderFormChoiceSettings(tenantId) };
}

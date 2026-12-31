import type { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import {
  areaComplexKey,
  normalizeAreaRuleSpec,
  resolveTelecrmArea,
  type TelecrmAreaResolveResult,
  type TelecrmAreaRuleSpec,
} from './telecrmAreaResolve.js';
import { lookupQuickQuoteAreas, searchQuickQuoteAddress } from './telecrmQuickQuoteAddress.service.js';

function brandWhere(operatingCompanyId: string | null): { OR?: { operatingCompanyId: string | null }[] } {
  if (!operatingCompanyId) return {};
  return { OR: [{ operatingCompanyId: null }, { operatingCompanyId }] };
}

export async function listTelecrmAreaRules(tenantId: string, operatingCompanyId: string | null) {
  const [items, caseCount] = await Promise.all([
    prisma.telecrmAreaRule.findMany({
      where: { tenantId, ...brandWhere(operatingCompanyId) },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    }),
    prisma.telecrmAreaCase.count({ where: { tenantId, ...brandWhere(operatingCompanyId) } }),
  ]);
  return {
    caseCount,
    items: items.map((row) => ({
      id: row.id,
      spec: row.spec as TelecrmAreaRuleSpec,
      summary: row.summary,
      isActive: row.isActive,
      sortOrder: row.sortOrder,
      createdAt: row.createdAt.toISOString(),
    })),
  };
}

export async function createTelecrmAreaRule(
  tenantId: string,
  operatingCompanyId: string | null,
  spec: TelecrmAreaRuleSpec,
) {
  const last = await prisma.telecrmAreaRule.findFirst({
    where: { tenantId },
    orderBy: { sortOrder: 'desc' },
    select: { sortOrder: true },
  });
  return prisma.telecrmAreaRule.create({
    data: {
      tenantId,
      operatingCompanyId,
      kind: spec.kind,
      spec: spec as unknown as Prisma.InputJsonValue,
      summary: spec.summary.slice(0, 200),
      sortOrder: (last?.sortOrder ?? 0) + 1,
    },
  });
}

export async function updateTelecrmAreaRule(
  tenantId: string,
  id: string,
  patch: { isActive?: boolean },
) {
  const row = await prisma.telecrmAreaRule.findFirst({ where: { id, tenantId }, select: { id: true } });
  if (!row) return null;
  return prisma.telecrmAreaRule.update({
    where: { id: row.id },
    data: { isActive: patch.isActive },
  });
}

export async function deleteTelecrmAreaRule(tenantId: string, id: string) {
  const result = await prisma.telecrmAreaRule.deleteMany({ where: { id, tenantId } });
  return result.count > 0;
}

async function ledgerFor(tenantId: string, address: string, mustMention?: string | null) {
  const page = await searchQuickQuoteAddress(tenantId, address);
  // 단지 이름으로 찾았을 때는 그 이름이 들어간 건물만(동 이름만으로 아무 건물이나 집지 않게)
  const needle = (mustMention ?? '').replace(/\s+/g, '');
  const hit = needle ? page.items.find((item) => `${item.jibun ?? ''}${item.road ?? ''}`.replace(/\s+/g, '').includes(needle)) : page.items[0];
  if (!hit) return null;
  const areas = await lookupQuickQuoteAreas(
    tenantId,
    {
      admCd: hit.admCd,
      rnMgtSn: hit.rnMgtSn,
      udrtYn: hit.udrtYn,
      buldMnnm: hit.buldMnnm,
      buldSlno: hit.buldSlno,
      lnbrMnnm: hit.lnbrMnnm,
      lnbrSlno: hit.lnbrSlno,
      mtYn: hit.mtYn,
    },
    undefined,
    undefined,
    hit.relJibun,
    address,
  );
  if (areas.kind === 'groups') {
    return areas.groups.map((group) => ({ exclusiveSqm: group.exclusiveSqm, supplyPyeong: group.supplyPyeong }));
  }
  if (areas.kind === 'unit') {
    return [{ exclusiveSqm: areas.exclusiveSqm, supplyPyeong: areas.supplyPyeong }];
  }
  return null;
}

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), ms);
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      () => {
        clearTimeout(timer);
        resolve(null);
      },
    );
  });
}

export async function resolveTelecrmAreaForTenant(input: {
  tenantId: string;
  operatingCompanyId: string | null;
  raw: string;
  buildingType?: string | null;
  propertyType?: string | null;
  address?: string | null;
  roomCount?: number | null;
  bathroomCount?: number | null;
  isOneRoom?: boolean | null;
  roomText?: string | null;
  /** 건축물대장을 찾을 주소(번지·길이 있거나 「동 + 단지 이름」) — 없으면 address 로 찾는다. 빈 글이면 대장을 찾지 않는다 */
  ledgerAddress?: string | null;
  /** 건축물대장 검색 결과 중 이 글(단지 이름)이 들어간 건물만 쓴다 */
  ledgerMustMention?: string | null;
}): Promise<TelecrmAreaResolveResult> {
  const address = (input.address ?? '').trim();
  const ledgerAddress = (input.ledgerAddress === undefined ? address : input.ledgerAddress ?? '').trim();
  const [rules, cases, ledger] = await Promise.all([
    prisma.telecrmAreaRule.findMany({
      where: { tenantId: input.tenantId, isActive: true, ...brandWhere(input.operatingCompanyId) },
      orderBy: { sortOrder: 'asc' },
    }),
    address
      ? prisma.telecrmAreaCase.findMany({
          where: { tenantId: input.tenantId, ...brandWhere(input.operatingCompanyId) },
          orderBy: { createdAt: 'desc' },
          take: 40,
        })
      : Promise.resolve([]),
    ledgerAddress.length >= 4 ? withTimeout(ledgerFor(input.tenantId, ledgerAddress, input.ledgerMustMention), 6000) : Promise.resolve(null),
  ]);
  return resolveTelecrmArea({
    raw: input.raw,
    buildingType: input.buildingType,
    propertyType: input.propertyType,
    address,
    roomCount: input.roomCount,
    bathroomCount: input.bathroomCount,
    isOneRoom: input.isOneRoom,
    roomText: input.roomText,
    ledger,
    rules: rules.map((row) => normalizeAreaRuleSpec(row.spec)).filter((row): row is TelecrmAreaRuleSpec => row != null),
    cases: cases.map((row) => ({
      addressKey: row.addressKey,
      customerValue: row.customerValue,
      customerMark: row.customerMark,
      supplyPyeong: row.supplyPyeong,
    })),
  });
}

export async function recordTelecrmAreaCase(input: {
  tenantId: string;
  operatingCompanyId: string | null;
  address: string;
  customerValue: number;
  customerMark: string | null;
  supplyPyeong: number;
}) {
  const addressKey = areaComplexKey(input.address);
  if (!addressKey || !(input.customerValue > 0) || !(input.supplyPyeong > 0)) return { saved: false as const };
  await prisma.telecrmAreaCase.create({
    data: {
      tenantId: input.tenantId,
      operatingCompanyId: input.operatingCompanyId,
      addressKey: addressKey.slice(0, 80),
      customerValue: input.customerValue,
      customerMark: input.customerMark?.slice(0, 16) || null,
      supplyPyeong: input.supplyPyeong,
    },
  });
  return { saved: true as const };
}

/**
 * 상담봇이 고객 답(「전용이에요」)으로 확정한 평수를 사례로 남긴다 — 같은 방에서 초안을 다시 쓸 때마다 겹쳐 쌓이지 않게
 * 같은 동네·같은 값·같은 평수가 최근 6시간 안에 있으면 건너뛴다. (다른 고객이 나중에 같은 답을 하면 2건째가 되어 그때부터 확정에 쓰인다)
 */
export async function recordTelecrmAreaCaseOnce(input: Parameters<typeof recordTelecrmAreaCase>[0]) {
  const addressKey = areaComplexKey(input.address).slice(0, 80);
  if (!addressKey || !(input.customerValue > 0) || !(input.supplyPyeong > 0)) return { saved: false as const };
  const dup = await prisma.telecrmAreaCase.findFirst({
    where: {
      tenantId: input.tenantId,
      addressKey,
      customerValue: { gte: input.customerValue - 0.2, lte: input.customerValue + 0.2 },
      supplyPyeong: { gte: input.supplyPyeong - 0.2, lte: input.supplyPyeong + 0.2 },
      createdAt: { gte: new Date(Date.now() - 6 * 60 * 60_000) },
    },
    select: { id: true },
  });
  if (dup) return { saved: false as const };
  return recordTelecrmAreaCase(input);
}

import type { Prisma, PrismaClient } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import { appendFollowupLog } from '../order-followups/orderFollowups.service.js';
import {
  listMisoCustomerRecords,
  lookupMisoCustomersFromRows,
  MISO_OPEN_FOLLOWUP_STATUSES,
  planMisoPlatformStatus,
  type MisoCustomerRecord,
  type MisoPlatformPlan,
  type MisoPlatformStatus,
  type MisoStoredRow,
} from './misoCustomerStatus.logic.js';

type Db = PrismaClient | Prisma.TransactionClient;

const rowSelect = {
  id: true,
  status: true,
  customerName: true,
  customerPhone: true,
  nickname: true,
  updatedAt: true,
  operatingCompanyId: true,
} as const;

async function loadRows(
  db: Db,
  tenantId: string,
  operatingCompanyId: string,
  nicknames: string[],
): Promise<{ inquiries: MisoStoredRow[]; followups: MisoStoredRow[] }> {
  if (nicknames.length === 0) return { inquiries: [], followups: [] };
  const [inquiries, followups] = await Promise.all([
    db.inquiry.findMany({
      where: { tenantId, operatingCompanyId, deletedAt: null, nickname: { in: nicknames } },
      select: rowSelect,
    }),
    db.orderFollowup.findMany({
      where: { tenantId, operatingCompanyId, nickname: { in: nicknames } },
      select: rowSelect,
    }),
  ]);
  return { inquiries, followups };
}

export async function lookupMisoCustomers(params: {
  tenantId: string;
  operatingCompanyId: string;
  customerIds: string[];
}): Promise<MisoCustomerRecord[]> {
  const loaded = await loadRows(prisma, params.tenantId, params.operatingCompanyId, params.customerIds);
  return lookupMisoCustomersFromRows({
    customerIds: params.customerIds,
    operatingCompanyId: params.operatingCompanyId,
    ...loaded,
  });
}

async function applyPlan(
  db: Db,
  params: { tenantId: string; operatingCompanyId: string; actorUserId: string; plan: MisoPlatformPlan },
): Promise<boolean> {
  let changed = false;
  for (const log of params.plan.logs) {
    const updated = await db.orderFollowup.updateMany({
      where: {
        id: log.followupId,
        tenantId: params.tenantId,
        operatingCompanyId: params.operatingCompanyId,
        status: { in: [...MISO_OPEN_FOLLOWUP_STATUSES] },
      },
      data: { status: 'OTHER_COMPANY_HIRED' },
    });
    if (updated.count !== 1) continue;
    changed = true;
    await appendFollowupLog(db, {
      followupId: log.followupId,
      actorId: params.actorUserId,
      action: 'STATUS',
      detail: log.detail,
    });
  }
  return changed;
}

export async function applyMisoPlatformStatus(params: {
  tenantId: string;
  operatingCompanyId: string;
  actorUserId: string;
  customerId: string;
  status: MisoPlatformStatus;
  noticeText: string | null;
}): Promise<{ changed: boolean; conflict: boolean; records: MisoCustomerRecord[] }> {
  return prisma.$transaction(async (tx) => {
    const loaded = await loadRows(tx, params.tenantId, params.operatingCompanyId, [params.customerId]);
    const plan = planMisoPlatformStatus({
      customerId: params.customerId,
      operatingCompanyId: params.operatingCompanyId,
      status: params.status,
      noticeText: params.noticeText,
      ...loaded,
    });
    const changed = params.status === 'OTHER_COMPANY_HIRED' ? await applyPlan(tx, { ...params, plan }) : false;
    const after = changed
      ? await loadRows(tx, params.tenantId, params.operatingCompanyId, [params.customerId])
      : loaded;
    const records = listMisoCustomerRecords({
      customerId: params.customerId,
      operatingCompanyId: params.operatingCompanyId,
      ...after,
    });
    const conflict =
      params.status === 'OTHER_COMPANY_HIRED' &&
      (after.inquiries.length > 0 ||
        after.followups.some((row) => row.status === 'RESERVED' || row.status === 'FULFILLED'));
    return { changed, conflict, records };
  });
}

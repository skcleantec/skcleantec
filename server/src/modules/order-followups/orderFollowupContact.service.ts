import { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import {
  buildFollowupContactHistory,
  contactPhoneKeys,
  emptyContactSummary,
  summarizeFollowupContact,
  type FollowupContactCall,
  type FollowupContactHistoryItem,
  type FollowupContactLog,
  type FollowupContactSummary,
} from './orderFollowupContact.logic.js';

export type FollowupContactSource = {
  id: string;
  createdAt: Date;
  deferCount: number;
  customerPhone: string;
  customerPhone2: string | null;
};

type CallRow = {
  phone: string;
  status: string;
  durationSec: number | null;
  startedAt: Date | null;
  createdAt: Date;
  memo: string | null;
  actorName: string | null;
};

function callAt(row: CallRow): Date {
  const at = row.startedAt ?? row.createdAt;
  return at instanceof Date ? at : new Date(at);
}

function toCall(row: CallRow): FollowupContactCall {
  return {
    phone: row.phone,
    status: row.status,
    at: callAt(row),
    durationSec: row.durationSec,
    actorName: row.actorName?.trim() ?? '',
    memo: row.memo,
  };
}

async function loadCalls(tenantId: string, phones: string[], earliest: Date): Promise<FollowupContactCall[]> {
  const keys = [...new Set(phones.filter((phone) => phone.length >= 8))];
  if (keys.length === 0) return [];
  const rows = await prisma.$queryRaw<CallRow[]>`
    SELECT
      s.phone,
      s.status,
      s.duration_sec AS "durationSec",
      s.started_at AS "startedAt",
      s.created_at AS "createdAt",
      s.memo,
      u.name AS "actorName"
    FROM telecrm_call_sessions s
    LEFT JOIN users u ON u.id = s.user_id AND u.tenant_id = s.tenant_id
    WHERE s.tenant_id = ${tenantId}
      AND regexp_replace(s.phone, '\\D', '', 'g') IN (${Prisma.join(keys)})
      AND COALESCE(s.started_at, s.created_at) >= ${earliest}
  `;
  return rows.map(toCall);
}

async function loadLogs(followupIds: string[], actions: string[]): Promise<Map<string, FollowupContactLog[]>> {
  if (followupIds.length === 0) return new Map();
  const rows = await prisma.orderFollowupLog.findMany({
    where: { followupId: { in: followupIds }, action: { in: actions } },
    orderBy: { createdAt: 'desc' },
    select: {
      followupId: true,
      action: true,
      detail: true,
      createdAt: true,
      actor: { select: { name: true } },
    },
  });
  const grouped = new Map<string, FollowupContactLog[]>();
  for (const row of rows) {
    const list = grouped.get(row.followupId) ?? [];
    list.push({
      action: row.action,
      at: row.createdAt,
      actorName: row.actor.name?.trim() ?? '',
      detail: row.detail,
    });
    grouped.set(row.followupId, list);
  }
  return grouped;
}

/** 목록 한 페이지의 연락 요약. 통화·부재 로그는 한 번씩만 읽는다. */
export async function contactSummariesForFollowups(
  tenantId: string,
  rows: readonly FollowupContactSource[],
): Promise<Map<string, FollowupContactSummary>> {
  const summaries = new Map<string, FollowupContactSummary>();
  if (rows.length === 0) return summaries;
  const phones = rows.flatMap((row) => [
    ...contactPhoneKeys(row.customerPhone),
    ...contactPhoneKeys(row.customerPhone2),
  ]);
  const earliest = rows.reduce(
    (min, row) => (row.createdAt.getTime() < min.getTime() ? row.createdAt : min),
    rows[0]!.createdAt,
  );
  const [calls, logs] = await Promise.all([
    loadCalls(tenantId, phones, earliest),
    loadLogs(
      rows.map((row) => row.id),
      ['DEFER'],
    ),
  ]);
  for (const row of rows) {
    const deferLogs = logs.get(row.id) ?? [];
    const lastDefer = deferLogs.reduce<Date | null>(
      (latest, log) => (latest == null || log.at.getTime() > latest.getTime() ? log.at : latest),
      null,
    );
    summaries.set(
      row.id,
      summarizeFollowupContact({
        deferCount: row.deferCount,
        createdAt: row.createdAt,
        phones: [row.customerPhone, row.customerPhone2],
        calls,
        lastDeferAt: lastDefer,
      }),
    );
  }
  return summaries;
}

export async function attachContactSummaries<T extends { id: string }>(
  tenantId: string,
  rows: readonly FollowupContactSource[],
  items: T[],
): Promise<Array<T & { contactSummary: FollowupContactSummary }>> {
  const summaries = await contactSummariesForFollowups(tenantId, rows);
  return items.map((item) => {
    const row = rows.find((candidate) => candidate.id === item.id);
    return {
      ...item,
      contactSummary: summaries.get(item.id) ?? emptyContactSummary(row?.deferCount ?? 0),
    };
  });
}

export async function contactHistoryForFollowup(
  tenantId: string,
  followupId: string,
): Promise<{ items: FollowupContactHistoryItem[] } | null> {
  const row = await prisma.orderFollowup.findFirst({
    where: { id: followupId, tenantId },
    select: {
      id: true,
      createdAt: true,
      customerPhone: true,
      customerPhone2: true,
    },
  });
  if (!row) return null;
  const phones = [...contactPhoneKeys(row.customerPhone), ...contactPhoneKeys(row.customerPhone2)];
  const [calls, logs] = await Promise.all([
    loadCalls(tenantId, phones, row.createdAt),
    loadLogs([row.id], ['DEFER', 'STATUS', 'MEMO']),
  ]);
  return {
    items: buildFollowupContactHistory({
      createdAt: row.createdAt,
      phones: [row.customerPhone, row.customerPhone2],
      calls,
      logs: logs.get(row.id) ?? [],
    }),
  };
}

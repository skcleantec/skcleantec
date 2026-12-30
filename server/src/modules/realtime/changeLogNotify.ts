import { prisma } from '../../lib/prisma.js';
import { buildScheduleAlertPushPayload, buildInquiryChangePushPayload } from '../../lib/staffAppPush.helpers.js';
import type { StaffAppPushPayload } from '../../lib/staffAppPush.helpers.js';
import { broadcastJsonToStaff, sendJsonToUser } from './realtimeHub.js';
import type { ChangeLogCategory } from '../inquiry-change-logs/inquiryChangeLogs.helpers.js';
import {
  categorizeLines,
  resolveScheduleAlertKind,
} from '../inquiry-change-logs/inquiryChangeLogs.helpers.js';
import { filterMarketerOnlyChangeLogLines } from '../inquiries/internalCustomerTone.js';
import type { ScheduleAlertKind } from '../inquiry-change-logs/inquiryChangeLogs.helpers.js';
import { notifyInboxRefresh } from './inboxNotify.js';
import { notifyStaffInboxRefresh, notifyScheduleAlertToOfficeStaff } from './navBadgeNotify.js';
import { resolveFieldOwnerIds } from '../../lib/fieldOwner.js';
import { getEffectiveEnabledModules } from '../tenants/tenantFeatures.service.js';
import { isSoloOperation } from '../../lib/soloOperator.js';

/** 휴대폰 푸시 수신에서만 뺀다. 웹소켓 목록은 그대로 둔다. */
export function staffChangePushUserIds(
  leaderIds: string[],
  opts: { actorId?: string | null; suppressChangePushUserIds?: string[] },
): string[] {
  const skip = new Set<string>();
  if (opts.actorId) skip.add(opts.actorId);
  for (const id of opts.suppressChangePushUserIds ?? []) {
    if (id) skip.add(id);
  }
  return leaderIds.filter((id) => id && !skip.has(id));
}

/** 1인 업체만, 담당 목록에서 직접 고친 사람을 뺀다. 본사는 목록을 그대로 둔다. */
async function omitSoloActor(
  tenantId: string,
  userIds: string[],
  actorId?: string | null,
): Promise<string[]> {
  if (!actorId) return userIds;
  const enabled = await getEffectiveEnabledModules(tenantId);
  if (!(await isSoloOperation(tenantId, enabled))) return userIds;
  return userIds.filter((id) => id !== actorId);
}

export type ChangeLogWsPayload = {
  type: 'changelog:new';
  customerName: string;
  inquiryId: string | null;
  summary: string;
  categories: ChangeLogCategory[];
};

export type ScheduleAlertWsPayload = {
  type: 'schedule-alert:new';
  changeLogId: string;
  inquiryId: string | null;
  customerName: string;
  kind: ScheduleAlertKind;
  summary: string;
};

function buildChangeLogWsPayload(
  params: { customerName: string; inquiryId: string | null },
  lines: string[],
): ChangeLogWsPayload {
  const summary = lines.length === 1 ? lines[0] : `${lines[0]} 외 ${lines.length - 1}건`;
  return {
    type: 'changelog:new',
    customerName: params.customerName,
    inquiryId: params.inquiryId,
    summary,
    categories: categorizeLines(lines),
  };
}

function buildScheduleAlertWsPayload(params: {
  changeLogId: string;
  inquiryId: string | null;
  customerName: string;
  kind: ScheduleAlertKind;
  lines: string[];
}): ScheduleAlertWsPayload {
  const summary =
    params.lines.length === 1 ? params.lines[0] : `${params.lines[0]} 외 ${params.lines.length - 1}건`;
  return {
    type: 'schedule-alert:new',
    changeLogId: params.changeLogId,
    inquiryId: params.inquiryId,
    customerName: params.customerName,
    kind: params.kind,
    summary,
  };
}

async function notifyScheduleAlertToStaff(params: {
  tenantId: string;
  customerName: string;
  inquiryId: string | null;
  changeLogId: string;
  kind: ScheduleAlertKind;
  lines: string[];
  actorId?: string | null;
  /** 취소·보류 PATCH 등으로 Assignment 행이 이미 지워진 뒤 알릴 담당 팀장 */
  affectedTeamLeaderIds?: string[];
  /** 이번 저장에서 새로 배정된 팀장 — 배정 푸시만 받고 변경 푸시는 받지 않는다. */
  suppressChangePushUserIds?: string[];
}): Promise<void> {
  const wsPayload = buildScheduleAlertWsPayload(params);
  broadcastJsonToStaff(wsPayload, params.tenantId);

  if (params.inquiryId && (params.kind === 'date' || params.kind === 'cancel')) {
    void notifyScheduleAlertToOfficeStaff({
      tenantId: params.tenantId,
      kind: params.kind,
      actorId: params.actorId,
    }).catch((e) => console.error('[schedule-alert-notify] office staff', e));
  }

  let leaderIds: string[] = [];
  if (params.affectedTeamLeaderIds && params.affectedTeamLeaderIds.length > 0) {
    const seen = new Set<string>();
    for (const id of params.affectedTeamLeaderIds) {
      if (!id || seen.has(id)) continue;
      seen.add(id);
      leaderIds.push(id);
    }
  } else if (params.inquiryId) {
    leaderIds = await omitSoloActor(
      params.tenantId,
      await resolveFieldOwnerIds(params.tenantId, params.inquiryId),
      params.actorId,
    );
  }
  if (leaderIds.length === 0) return;

  const users = await prisma.user.findMany({
    where: { id: { in: leaderIds }, tenantId: params.tenantId },
    select: { id: true, role: true },
  });
  const pushByUserId: Record<string, StaffAppPushPayload> = {};
  const pushIds = new Set(staffChangePushUserIds(leaderIds, params));
  if (params.inquiryId) {
    for (const u of users) {
      if (!pushIds.has(u.id)) continue;
      pushByUserId[u.id] = buildScheduleAlertPushPayload({
        customerName: params.customerName,
        inquiryId: params.inquiryId,
        kind: params.kind,
        summary: wsPayload.summary,
        role: u.role,
      });
    }
  }

  if (params.inquiryId) {
    await notifyInboxRefresh(leaderIds, pushByUserId);
  } else if (Object.keys(pushByUserId).length > 0) {
    await notifyInboxRefresh(leaderIds, pushByUserId);
  } else {
    await notifyStaffInboxRefresh(params.tenantId, leaderIds);
  }

  for (const id of leaderIds) {
    sendJsonToUser(id, wsPayload, params.tenantId);
  }
}

/**
 * 접수 변경 이력이 생성되면 같은 테넌트의 ADMIN·MARKETER 탭 + 담당 팀장에게 알림.
 * 클라이언트는 종 아이콘 미확인 수 재조회 + (중요 변경) 토스트에 사용한다.
 * 팀장·타업체에는 마케터 전용(내부 표시) 줄은 보내지 않는다.
 */
export function notifyChangeLogToStaff(params: {
  tenantId: string;
  customerName: string;
  inquiryId: string | null;
  lines: string[];
  changeLogId?: string;
  actorId?: string | null;
  scheduleAlertKind?: ScheduleAlertKind | null;
  /** PATCH 직전 담당 팀장 — 취소·보류로 Assignment 삭제 후에도 알림 대상 유지 */
  affectedTeamLeaderIds?: string[];
  /** 이번 저장에서 새로 배정된 팀장 — 배정 푸시만 받고 변경 푸시는 받지 않는다. */
  suppressChangePushUserIds?: string[];
}): void {
  const lines = params.lines.filter(Boolean);
  if (lines.length === 0) return;

  broadcastJsonToStaff(
    buildChangeLogWsPayload({ customerName: params.customerName, inquiryId: params.inquiryId }, lines),
    params.tenantId,
  );

  const kind = params.scheduleAlertKind ?? resolveScheduleAlertKind(lines);
  const scheduleAlertHandled =
    Boolean(kind && params.changeLogId && params.inquiryId);

  if (kind && params.changeLogId) {
    void notifyScheduleAlertToStaff({
      tenantId: params.tenantId,
      customerName: params.customerName,
      inquiryId: params.inquiryId,
      changeLogId: params.changeLogId,
      kind,
      lines,
      actorId: params.actorId,
      affectedTeamLeaderIds: params.affectedTeamLeaderIds,
      suppressChangePushUserIds: params.suppressChangePushUserIds,
    }).catch((e) => console.error('[schedule-alert-notify] team leaders', e));
  }

  const teamLines = filterMarketerOnlyChangeLogLines(lines);
  if (teamLines.length === 0 || !params.inquiryId) return;

  const teamPayload = buildChangeLogWsPayload(
    { customerName: params.customerName, inquiryId: params.inquiryId },
    teamLines,
  );

  void (async () => {
    const leaderIds = await omitSoloActor(
      params.tenantId,
      await resolveFieldOwnerIds(params.tenantId, params.inquiryId as string),
      params.actorId,
    );
    if (leaderIds.length === 0) return;

    const summary =
      teamLines.length === 1 ? teamLines[0] : `${teamLines[0]} 외 ${teamLines.length - 1}건`;

    if (!scheduleAlertHandled && params.inquiryId) {
      const users = await prisma.user.findMany({
        where: { id: { in: leaderIds }, tenantId: params.tenantId },
        select: { id: true, role: true },
      });
      const pushByUserId: Record<string, StaffAppPushPayload> = {};
      const pushIds = new Set(staffChangePushUserIds(leaderIds, params));
      for (const u of users) {
        if (!pushIds.has(u.id)) continue;
        pushByUserId[u.id] = buildInquiryChangePushPayload({
          customerName: params.customerName,
          inquiryId: params.inquiryId,
          summary,
          role: u.role,
        });
      }
      await notifyInboxRefresh(leaderIds, pushByUserId);
    }

    for (const id of leaderIds) {
      sendJsonToUser(id, teamPayload, params.tenantId);
    }
  })().catch((e) => console.error('[changelog-notify] team leaders', e));
}

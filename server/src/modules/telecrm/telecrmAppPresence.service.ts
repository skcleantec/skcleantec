import type { MarketerAdminLevel, UserRole } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import { hasMarketerPermission } from '../../lib/marketerPermissions.js';
import { resolveEffectiveMarketerPermissions } from '../marketer-permissions/marketerPermissions.service.js';
import { getTelecrmPolicyMeta } from './telecrmTenantPolicy.service.js';
import { isTelecrmAppConnected } from '../realtime/realtimeHub.js';
import { telecrmAppMemoryLastSeenAt } from '../realtime/telecrmAppPresence.js';
import { isTelecrmAppPresenceConnected, laterTelecrmAppSeen } from '../realtime/telecrmAppPresence.logic.js';

export type TelecrmAppStatusDto = {
  connected: boolean;
  lastSeenAt: string | null;
  noticeOff: boolean;
};

export type TelecrmAppNoticeUserDto = {
  id: string;
  name: string;
  role: string;
  noticeOff: boolean;
  connected: boolean;
  lastSeenAt: string | null;
};

type NoticeCandidate = {
  id: string;
  name: string;
  role: UserRole;
  isActive: boolean;
  platformSupportAccessId: string | null;
  telecrmAppNoticeOff: boolean;
  telecrmAppLastSeenAt: Date | null;
  marketerAdminLevel: MarketerAdminLevel;
  marketerPermissions: unknown;
};

function usesCrmView(row: Pick<NoticeCandidate, 'role' | 'marketerAdminLevel' | 'marketerPermissions'>): boolean {
  if (row.role === 'ADMIN') return true;
  if (row.role !== 'MARKETER') return false;
  const map = resolveEffectiveMarketerPermissions({
    role: row.role,
    marketerAdminLevel: row.marketerAdminLevel,
    marketerPermissions: row.marketerPermissions,
  });
  return Boolean(map && hasMarketerPermission(row.role, map, 'crm.view'));
}

function presenceOf(userId: string, tenantId: string, dbSeen: Date | null, now: Date) {
  const lastSeenAt = laterTelecrmAppSeen(dbSeen, telecrmAppMemoryLastSeenAt(userId, tenantId));
  return {
    connected: isTelecrmAppPresenceConnected(isTelecrmAppConnected(userId, tenantId), lastSeenAt, now),
    lastSeenAt: lastSeenAt ? lastSeenAt.toISOString() : null,
  };
}

export async function readOwnTelecrmAppStatus(
  tenantId: string,
  userId: string,
): Promise<TelecrmAppStatusDto | null> {
  const row = await prisma.user.findFirst({
    where: { id: userId, tenantId },
    select: { telecrmAppNoticeOff: true, telecrmAppLastSeenAt: true },
  });
  if (!row) return null;
  const presence = presenceOf(userId, tenantId, row.telecrmAppLastSeenAt, new Date());
  return {
    connected: presence.connected,
    lastSeenAt: presence.lastSeenAt,
    noticeOff: row.telecrmAppNoticeOff,
  };
}

async function loadNoticeCandidate(tenantId: string, userId: string): Promise<NoticeCandidate | null> {
  const meta = await getTelecrmPolicyMeta(tenantId);
  if (meta.allowAllUsers !== true && !meta.allowedUserIds.includes(userId)) return null;
  const row = await prisma.user.findFirst({
    where: {
      id: userId,
      tenantId,
      isActive: true,
      role: { in: ['ADMIN', 'MARKETER'] },
      platformSupportAccessId: null,
    },
    select: {
      id: true,
      name: true,
      role: true,
      isActive: true,
      platformSupportAccessId: true,
      telecrmAppNoticeOff: true,
      telecrmAppLastSeenAt: true,
      marketerAdminLevel: true,
      marketerPermissions: true,
    },
  });
  if (!row || !usesCrmView(row)) return null;
  return row;
}

export async function listTelecrmAppNoticeUsers(tenantId: string): Promise<TelecrmAppNoticeUserDto[]> {
  const meta = await getTelecrmPolicyMeta(tenantId);
  const allowedIds = meta.allowedUserIds.filter((id) => id.trim().length > 0);
  const allowAll = meta.allowAllUsers === true;
  if (!allowAll && allowedIds.length === 0) return [];
  const rows = await prisma.user.findMany({
    where: {
      tenantId,
      ...(allowAll ? {} : { id: { in: allowedIds } }),
      isActive: true,
      role: { in: ['ADMIN', 'MARKETER'] },
      platformSupportAccessId: null,
    },
    select: {
      id: true,
      name: true,
      role: true,
      isActive: true,
      platformSupportAccessId: true,
      telecrmAppNoticeOff: true,
      telecrmAppLastSeenAt: true,
      marketerAdminLevel: true,
      marketerPermissions: true,
    },
  });
  const now = new Date();
  return rows
    .filter((row) => usesCrmView(row))
    .map((row) => {
      const presence = presenceOf(row.id, tenantId, row.telecrmAppLastSeenAt, now);
      return {
        id: row.id,
        name: row.name,
        role: row.role,
        noticeOff: row.telecrmAppNoticeOff,
        connected: presence.connected,
        lastSeenAt: presence.lastSeenAt,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'ko') || a.id.localeCompare(b.id));
}

export async function setTelecrmAppNoticeOff(
  tenantId: string,
  userId: string,
  noticeOff: boolean,
): Promise<{ noticeOff: boolean } | null> {
  const target = await loadNoticeCandidate(tenantId, userId);
  if (!target) return null;
  const updated = await prisma.user.updateMany({
    where: {
      id: target.id,
      tenantId,
      isActive: true,
      role: { in: ['ADMIN', 'MARKETER'] },
      platformSupportAccessId: null,
    },
    data: { telecrmAppNoticeOff: noticeOff },
  });
  if (updated.count !== 1) return null;
  return { noticeOff };
}

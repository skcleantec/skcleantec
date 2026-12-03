import { randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';
import { prisma } from '../../lib/prisma.js';
import type { CrmRenewAccount } from './crmSessionRenew.js';
import {
  CRM_REFRESH_COOKIE,
  CRM_REFRESH_TTL_MS,
  decideCrmRefresh,
  hashCrmRefreshToken,
  newCrmRefreshToken,
  readCookieValue,
  setCrmRefreshCookie,
  type CrmRefreshRow,
} from './crmRefreshSession.js';

export async function bumpStaffAuthVersion(tenantId: string, userId: string): Promise<void> {
  await prisma.user.updateMany({
    where: { id: userId, tenantId },
    data: { staffAuthVersion: { increment: 1 } },
  });
}

export async function findCrmRefreshByHash(tokenHash: string): Promise<CrmRefreshRow | null> {
  const row = await prisma.crmStaffSession.findFirst({
    where: { tokenHash },
    select: {
      id: true,
      tenantId: true,
      userId: true,
      tokenHash: true,
      authVersion: true,
      expiresAt: true,
      revokedAt: true,
    },
  });
  return row;
}

/** 같은 행을 여러 요청이 연장해도 폐기하지 않는다. */
export async function extendCrmRefresh(id: string, tenantId: string, expiresAt: Date): Promise<boolean> {
  const updated = await prisma.crmStaffSession.updateMany({
    where: { id, tenantId, revokedAt: null },
    data: { expiresAt, lastUsedAt: new Date() },
  });
  return updated.count === 1;
}

export async function revokeCrmRefreshByHash(tokenHash: string): Promise<void> {
  await prisma.crmStaffSession.updateMany({
    where: { tokenHash, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function issueCrmRefreshCookie(
  req: Request,
  res: Response,
  user: { id: string; tenantId: string; staffAuthVersion: number; role: string },
): Promise<void> {
  if (user.role !== 'ADMIN' && user.role !== 'MARKETER') return;
  const raw = newCrmRefreshToken();
  const expiresAt = new Date(Date.now() + CRM_REFRESH_TTL_MS);
  await prisma.crmStaffSession.create({
    data: {
      id: randomUUID(),
      tenantId: user.tenantId,
      userId: user.id,
      tokenHash: hashCrmRefreshToken(raw),
      authVersion: user.staffAuthVersion,
      expiresAt,
    },
  });
  setCrmRefreshCookie(res, req, raw, expiresAt);
}

/** 이미 있는 CRM 쿠키는 값을 바꾸지 않고 만료만 늘린다. 없으면 새로 심는다. */
export async function touchCrmRefreshCookie(req: Request, res: Response, account: CrmRenewAccount): Promise<void> {
  const raw = readCookieValue(req.headers.cookie, CRM_REFRESH_COOKIE)?.trim() ?? '';
  if (raw) {
    const row = await findCrmRefreshByHash(hashCrmRefreshToken(raw));
    const decision = decideCrmRefresh({
      row,
      now: new Date(),
      userVersion: account.staffAuthVersion,
    });
    if (
      decision.action === 'extend' &&
      decision.userId === account.id &&
      decision.tenantId === account.tenantId
    ) {
      const ok = await extendCrmRefresh(decision.sessionId, decision.tenantId, decision.expiresAt);
      if (ok) {
        setCrmRefreshCookie(res, req, raw, decision.expiresAt);
        return;
      }
    }
  }
  await issueCrmRefreshCookie(req, res, {
    id: account.id,
    tenantId: account.tenantId,
    staffAuthVersion: account.staffAuthVersion,
    role: account.role,
  });
}

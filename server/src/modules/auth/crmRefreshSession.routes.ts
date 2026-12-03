import type { Request, Response, Router } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../../config/index.js';
import { isUserEmployedOnYmd, kstTodayYmd } from '../users/userEmployment.js';
import {
  CRM_SESSION_TTL,
  buildStaffLoginAuthPayload,
  takeCrmRenewSlot,
  type CrmRenewAccount,
  type CrmRenewDeps,
} from './crmSessionRenew.js';
import {
  CRM_REFRESH_COOKIE,
  clearCrmRefreshCookie,
  decideCrmRefresh,
  hashCrmRefreshToken,
  readCookieValue,
  setCrmRefreshCookie,
  staffAccessVersionMatches,
  type CrmRefreshRow,
} from './crmRefreshSession.js';

export type CrmRefreshIo = {
  findByHash: (tokenHash: string) => Promise<CrmRefreshRow | null>;
  extend: (id: string, tenantId: string, expiresAt: Date) => Promise<boolean>;
  revokeByHash: (tokenHash: string) => Promise<void>;
  loadAccount: CrmRenewDeps['loadAccount'];
  assertTenantAllowed: CrmRenewDeps['assertTenantAllowed'];
};

const REJECT = 'CRM 로그인 유지 정보가 없거나 끊겼습니다.';

function cookieRaw(req: Request): string {
  return readCookieValue(req.headers.cookie, CRM_REFRESH_COOKIE)?.trim() ?? '';
}

async function accountStillAllowed(
  account: CrmRenewAccount,
  deps: Pick<CrmRefreshIo, 'assertTenantAllowed'>,
): Promise<{ ok: true } | { ok: false; status: number; body: { error: string; code?: string } }> {
  if (!account.isActive || (account.role !== 'ADMIN' && account.role !== 'MARKETER')) {
    return { ok: false, status: 401, body: { error: REJECT, code: 'token_expired' } };
  }
  if (
    account.role === 'MARKETER' &&
    !isUserEmployedOnYmd(account.hireDate, account.resignationDate, kstTodayYmd())
  ) {
    return { ok: false, status: 401, body: { error: REJECT, code: 'token_expired' } };
  }
  if (!account.platformSupportAccessId) {
    if (!account.tenant) {
      return { ok: false, status: 401, body: { error: REJECT, code: 'token_expired' } };
    }
    try {
      await deps.assertTenantAllowed(account.tenant);
    } catch (e) {
      if (e instanceof Error && e.name === 'TenantSuspendedError') {
        return { ok: false, status: 403, body: { error: e.message, code: 'tenant_suspended' } };
      }
      if (e instanceof Error && e.name === 'TenantBillingAccessBlockedError') {
        return {
          ok: false,
          status: 403,
          body: { error: e.message, code: 'billing_access_blocked' },
        };
      }
      throw e;
    }
  }
  return { ok: true };
}

export async function handleCrmRefreshRestore(req: Request, res: Response, io: CrmRefreshIo): Promise<void> {
  const raw = cookieRaw(req);
  if (!raw || !takeCrmRenewSlot(`crm-refresh:${hashCrmRefreshToken(raw)}`)) {
    if (!raw) {
      clearCrmRefreshCookie(res, req);
      res.status(401).json({ error: REJECT, code: 'token_expired' });
      return;
    }
    res.status(429).json({ error: '요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.' });
    return;
  }

  const row = await io.findByHash(hashCrmRefreshToken(raw));
  const account = row ? await io.loadAccount(row.userId, row.tenantId) : null;
  const decision = decideCrmRefresh({
    row,
    now: new Date(),
    userVersion: account?.staffAuthVersion ?? -1,
  });
  if (decision.action === 'reject' || !account) {
    if (raw) await io.revokeByHash(hashCrmRefreshToken(raw)).catch(() => undefined);
    clearCrmRefreshCookie(res, req);
    res.status(401).json({ error: REJECT, code: 'token_expired' });
    return;
  }

  const allowed = await accountStillAllowed(account, io);
  if (!allowed.ok) {
    await io.revokeByHash(hashCrmRefreshToken(raw)).catch(() => undefined);
    clearCrmRefreshCookie(res, req);
    res.status(allowed.status).json(allowed.body);
    return;
  }

  const extended = await io.extend(decision.sessionId, decision.tenantId, decision.expiresAt);
  if (!extended) {
    res.status(401).json({ error: REJECT, code: 'token_expired' });
    return;
  }
  setCrmRefreshCookie(res, req, raw, decision.expiresAt);
  const token = jwt.sign(buildStaffLoginAuthPayload(account, account.tenantId), config.jwtSecret, {
    expiresIn: CRM_SESSION_TTL,
  } as jwt.SignOptions);
  res.json({ token });
}

export async function handleCrmRefreshLogout(req: Request, res: Response, io: Pick<CrmRefreshIo, 'revokeByHash'>): Promise<void> {
  const raw = cookieRaw(req);
  if (raw) await io.revokeByHash(hashCrmRefreshToken(raw)).catch(() => undefined);
  clearCrmRefreshCookie(res, req);
  res.json({ ok: true });
}

export function mountCrmRefreshSession(router: Router, io: CrmRefreshIo): void {
  router.post('/crm-session/restore', (req, res, next) => {
    void handleCrmRefreshRestore(req, res, io).catch(next);
  });
  router.post('/crm-session/logout', (req, res, next) => {
    void handleCrmRefreshLogout(req, res, io).catch(next);
  });
}

/** 접근 토큰이 비밀번호 변경 이후의 것이면 갱신·쿠키 연장을 거절한다. */
export function crmAccessVersionRejected(tokenAv: number | undefined, userVersion: number): boolean {
  return !staffAccessVersionMatches(tokenAv, userVersion);
}

import { createHash } from 'node:crypto';
import type { NextFunction, Request, Response, Router } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../../config/index.js';
import { isUserEmployedOnYmd, kstTodayYmd } from '../users/userEmployment.js';
import type { TenantStaffAccessFields } from '../tenants/tenant.service.js';
import { authMiddleware, type AuthPayload } from './auth.middleware.js';
import { staffAccessVersionMatches } from './crmRefreshSession.js';

/** CRM을 켜 둔 동안만 쓰는 세션 길이. 로그인·다른 API는 config.jwtExpiresIn 그대로. */
export const CRM_SESSION_TTL = '30d' as const;

const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 10;

const DENY_MESSAGE = 'CRM 세션은 관리자·마케터 계정만 연장할 수 있습니다.';
const INACTIVE_MESSAGE = '계정을 찾을 수 없거나 비활성입니다.';
const RATE_MESSAGE = '요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.';

export type CrmRenewAccount = {
  id: string;
  email: string;
  role: string;
  isActive: boolean;
  isTenantOwner: boolean | null;
  platformSupportAccessId: string | null;
  tenantId: string;
  hireDate: Date | null;
  resignationDate: Date | null;
  staffAuthVersion: number;
  tenant: (TenantStaffAccessFields & { id: string }) | null;
};

export type CrmRenewDeps = {
  loadAccount: (userId: string, tenantId: string) => Promise<CrmRenewAccount | null>;
  assertTenantAllowed: (tenant: TenantStaffAccessFields & { id: string }) => Promise<void>;
  /** CRM 화면에서만. 쿠키를 연장하거나 새로 심는다. 실패해도 접근 토큰 응답은 막지 않는다. */
  persistCrmRefresh?: (req: Request, res: Response, account: CrmRenewAccount) => Promise<void>;
};

/** 로그인 `sendStaffLoginSuccess`와 같은 payload. 호출부 JWT를 다시 서명하지 않는다. */
export function buildStaffLoginAuthPayload(
  user: {
    id: string;
    email: string;
    role: string;
    isTenantOwner?: boolean | null;
    platformSupportAccessId?: string | null;
    staffAuthVersion?: number;
  },
  tenantId: string,
): AuthPayload {
  return {
    userId: user.id,
    email: user.email,
    role: user.role,
    tenantId,
    isTenantOwner: user.role === 'ADMIN' ? (user.isTenantOwner ?? undefined) : undefined,
    isPlatformSupportAccess: user.platformSupportAccessId ? true : undefined,
    av: user.staffAuthVersion ?? 0,
  };
}

const hits = new Map<string, number[]>();
let nowMs = () => Date.now();

export function resetCrmRenewRateLimitForTests() {
  hits.clear();
  nowMs = () => Date.now();
}

export function setCrmRenewClockForTests(fn: (() => number) | null) {
  nowMs = fn ?? (() => Date.now());
}

function tokenKey(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** 같은 토큰으로 1분에 10회를 넘기면 false. */
export function takeCrmRenewSlot(token: string, now = nowMs()): boolean {
  const key = tokenKey(token);
  const fresh = (hits.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  if (hits.size > 2000) {
    for (const [k, stamps] of hits) {
      const kept = stamps.filter((t) => now - t < WINDOW_MS);
      if (kept.length === 0) hits.delete(k);
      else hits.set(k, kept);
    }
  }
  if (fresh.length >= MAX_PER_WINDOW) {
    hits.set(key, fresh);
    return false;
  }
  fresh.push(now);
  hits.set(key, fresh);
  return true;
}

function bearerToken(req: Request): string {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return '';
  return header.slice(7).trim();
}

/** PG 파트너 토큰은 앱 JWT와 비밀이 달라 authMiddleware가 401로 거절한다. CRM 연장은 403. */
export function isPgPartnerSessionToken(token: string): boolean {
  try {
    const payload = jwt.verify(token, `${config.jwtSecret}:pg-partner`) as { kind?: string };
    return payload.kind === 'pg-partner';
  } catch {
    return false;
  }
}

export function crmStaffRoleAllowed(payload: {
  kind?: string;
  role?: string;
  userId?: string;
  crewGroupId?: string;
}): boolean {
  if (payload.kind === 'platform' || payload.kind === 'pg-partner') return false;
  if (!payload.userId || payload.userId.startsWith('crew:')) return false;
  if (payload.crewGroupId) return false;
  return payload.role === 'ADMIN' || payload.role === 'MARKETER';
}

function rejectPgPartnerCrmRenew(req: Request, res: Response, next: NextFunction) {
  const token = bearerToken(req);
  if (!token || !isPgPartnerSessionToken(token)) {
    next();
    return;
  }
  if (!takeCrmRenewSlot(token)) {
    res.status(429).json({ error: RATE_MESSAGE });
    return;
  }
  res.status(403).json({ error: DENY_MESSAGE });
}

function tenantBlockResponse(e: unknown): { error: string; code: string } | null {
  if (!(e instanceof Error)) return null;
  if (e.name === 'TenantSuspendedError') {
    return { error: e.message || '서비스가 중지된 업체입니다.', code: 'tenant_suspended' };
  }
  if (e.name === 'TenantBillingAccessBlockedError') {
    return {
      error: e.message || '이용료 미납으로 업무 접속이 제한되었습니다. 관리자에게 문의해 주세요.',
      code: 'billing_access_blocked',
    };
  }
  return null;
}

async function handleCrmSessionRenew(req: Request, res: Response, deps: CrmRenewDeps) {
  const token = bearerToken(req);
  if (!token || !takeCrmRenewSlot(token)) {
    res.status(429).json({ error: RATE_MESSAGE });
    return;
  }

  const auth = (req as Request & { user?: AuthPayload & { kind?: string } }).user;
  if (!auth || !crmStaffRoleAllowed(auth)) {
    res.status(403).json({ error: DENY_MESSAGE });
    return;
  }

  const scope = (req.body as { scope?: unknown } | undefined)?.scope;
  if (scope !== 'crm') {
    res.status(400).json({ error: 'CRM 세션 연장만 할 수 있습니다.' });
    return;
  }

  const tenantId = auth.tenantId?.trim() ?? '';
  if (!tenantId) {
    res.status(403).json({ error: DENY_MESSAGE });
    return;
  }

  const account = await deps.loadAccount(auth.userId, tenantId);
  if (!account || !account.isActive) {
    res.status(401).json({ error: INACTIVE_MESSAGE });
    return;
  }
  if (account.role !== 'ADMIN' && account.role !== 'MARKETER') {
    res.status(403).json({ error: DENY_MESSAGE });
    return;
  }
  if (
    account.role === 'MARKETER' &&
    !isUserEmployedOnYmd(account.hireDate, account.resignationDate, kstTodayYmd())
  ) {
    res.status(401).json({ error: '입사·퇴사 기간에 해당하지 않는 계정입니다.' });
    return;
  }

  const tokenAv = (auth as AuthPayload).av;
  if (!staffAccessVersionMatches(tokenAv, account.staffAuthVersion)) {
    res.status(401).json({ error: '로그인이 만료되었습니다.', code: 'token_expired' });
    return;
  }

  if (!account.platformSupportAccessId) {
    if (!account.tenant) {
      res.status(401).json({ error: INACTIVE_MESSAGE });
      return;
    }
    try {
      await deps.assertTenantAllowed(account.tenant);
    } catch (e) {
      const blocked = tenantBlockResponse(e);
      if (blocked) {
        res.status(403).json(blocked);
        return;
      }
      throw e;
    }
  }

  if (deps.persistCrmRefresh) {
    try {
      await deps.persistCrmRefresh(req, res, account);
    } catch (e) {
      console.error('[auth/crm-refresh]', e instanceof Error ? e.name : 'persist');
    }
  }

  const payload = buildStaffLoginAuthPayload(account, account.tenantId);
  const renewed = jwt.sign(payload, config.jwtSecret, {
    expiresIn: CRM_SESSION_TTL,
  } as jwt.SignOptions);
  res.json({ token: renewed });
}

export function mountCrmSessionRenew(router: Router, deps: CrmRenewDeps) {
  router.post('/renew-session', rejectPgPartnerCrmRenew, authMiddleware, (req, res, next) => {
    void handleCrmSessionRenew(req, res, deps).catch(next);
  });
}

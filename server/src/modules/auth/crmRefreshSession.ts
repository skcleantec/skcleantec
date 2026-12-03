import { createHash, randomBytes } from 'node:crypto';
import type { Request, Response } from 'express';

/** 휴대폰을 며칠 꺼 두어도 /crm 을 다시 열 수 있는 길이. 쓸 때마다 지금부터 다시 센다. */
export const CRM_REFRESH_TTL_MS = 180 * 24 * 60 * 60 * 1000;

export const CRM_REFRESH_COOKIE = 'cbiseo_crm_refresh';

export type CrmRefreshRow = {
  id: string;
  tenantId: string;
  userId: string;
  tokenHash: string;
  authVersion: number;
  expiresAt: Date;
  revokedAt: Date | null;
};

export type CrmRefreshDecision =
  | { action: 'extend'; sessionId: string; tenantId: string; userId: string; expiresAt: Date }
  | { action: 'reject'; reason: 'missing' | 'revoked' | 'expired' | 'version' };

/** 접근 토큰의 av 와 계정 버전이 같아야 한다. 예전 토큰(av 없음)은 버전 0 으로 본다. */
export function staffAccessVersionMatches(tokenAv: number | undefined, userVersion: number): boolean {
  return (tokenAv ?? 0) === userVersion;
}

export function shouldEndStaffSessionOnHttp(status: number): boolean {
  return status === 401;
}

export function hashCrmRefreshToken(raw: string): string {
  return createHash('sha256').update(raw).digest('hex');
}

export function newCrmRefreshToken(): string {
  return randomBytes(32).toString('base64url');
}

export function readCookieValue(cookieHeader: string | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    if (part.slice(0, eq).trim() !== name) continue;
    const raw = part.slice(eq + 1).trim();
    if (!raw) return null;
    try {
      return decodeURIComponent(raw);
    } catch {
      return raw;
    }
  }
  return null;
}

/**
 * 같은 쿠키를 여러 창이 동시에 써도 폐기하지 않는다.
 * 만료만 뒤로 민다. 값이 바뀌면 다른 창의 쿠키가 바로 무효가 된다.
 */
export function decideCrmRefresh(input: {
  row: CrmRefreshRow | null;
  now: Date;
  userVersion: number;
}): CrmRefreshDecision {
  const row = input.row;
  if (!row) return { action: 'reject', reason: 'missing' };
  if (row.revokedAt) return { action: 'reject', reason: 'revoked' };
  if (row.expiresAt.getTime() <= input.now.getTime()) return { action: 'reject', reason: 'expired' };
  if (row.authVersion !== input.userVersion) return { action: 'reject', reason: 'version' };
  return {
    action: 'extend',
    sessionId: row.id,
    tenantId: row.tenantId,
    userId: row.userId,
    expiresAt: new Date(input.now.getTime() + CRM_REFRESH_TTL_MS),
  };
}

export function crmRefreshCookieDomain(hostname: string): string | undefined {
  const host = hostname.trim().toLowerCase().replace(/:\d+$/, '');
  if (host === 'cbiseo.com' || host.endsWith('.cbiseo.com')) return '.cbiseo.com';
  if (host === 'skcleantec.com' || host.endsWith('.skcleantec.com')) return '.skcleantec.com';
  return undefined;
}

export function setCrmRefreshCookie(res: Response, req: Request, raw: string, expiresAt: Date): void {
  const domain = crmRefreshCookieDomain(req.hostname || '');
  const secure = process.env.NODE_ENV === 'production';
  const parts = [
    `${CRM_REFRESH_COOKIE}=${encodeURIComponent(raw)}`,
    'HttpOnly',
    'SameSite=Lax',
    'Path=/api/auth',
    `Max-Age=${Math.max(0, Math.floor((expiresAt.getTime() - Date.now()) / 1000))}`,
  ];
  if (secure) parts.push('Secure');
  if (domain) parts.push(`Domain=${domain}`);
  res.append('Set-Cookie', parts.join('; '));
}

export function clearCrmRefreshCookie(res: Response, req: Request): void {
  const domain = crmRefreshCookieDomain(req.hostname || '');
  const secure = process.env.NODE_ENV === 'production';
  const parts = [
    `${CRM_REFRESH_COOKIE}=`,
    'HttpOnly',
    'SameSite=Lax',
    'Path=/api/auth',
    'Max-Age=0',
  ];
  if (secure) parts.push('Secure');
  if (domain) parts.push(`Domain=${domain}`);
  res.append('Set-Cookie', parts.join('; '));
}

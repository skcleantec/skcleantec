import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import { after, before, beforeEach, describe, it } from 'node:test';
import express, { Router } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../../config/index.js';
import {
  CRM_SESSION_TTL,
  buildStaffLoginAuthPayload,
  mountCrmSessionRenew,
  resetCrmRenewRateLimitForTests,
  type CrmRenewAccount,
  type CrmRenewDeps,
} from './crmSessionRenew.js';

const DAY = 24 * 60 * 60;

function signStaff(role: string, extra: Record<string, unknown> = {}, expiresIn = '1h') {
  return jwt.sign(
    {
      userId: 'user-1',
      email: 'stale@example.com',
      role,
      tenantId: 'tenant-1',
      isTenantOwner: false,
      ...extra,
    },
    config.jwtSecret,
    { expiresIn } as jwt.SignOptions,
  );
}

function activeAccount(overrides: Partial<CrmRenewAccount> = {}): CrmRenewAccount {
  return {
    id: 'user-1',
    email: 'fresh@example.com',
    role: 'ADMIN',
    isActive: true,
    isTenantOwner: true,
    platformSupportAccessId: null,
    tenantId: 'tenant-1',
    hireDate: null,
    resignationDate: null,
    staffAuthVersion: 0,
    tenant: {
      id: 'tenant-1',
      status: 'ACTIVE',
      suspendReason: null,
      billingAccessBlockedAt: null,
    },
    ...overrides,
  };
}

function deps(account: CrmRenewAccount | null, onLoad?: () => void): CrmRenewDeps & { loads: number } {
  const state = { loads: 0 };
  return {
    get loads() {
      return state.loads;
    },
    loadAccount: async () => {
      state.loads += 1;
      onLoad?.();
      return account;
    },
    assertTenantAllowed: async () => {},
  };
}

async function listen(renew: CrmRenewDeps): Promise<{ url: string; close: () => Promise<void> }> {
  const app = express();
  app.use(express.json());
  const router = Router();
  mountCrmSessionRenew(router, renew);
  app.use('/api/auth', router);
  const server: Server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw new Error('테스트 서버 포트를 열지 못했습니다.');
  return {
    url: `http://127.0.0.1:${addr.port}/api/auth/renew-session`,
    close: () =>
      new Promise((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}

async function post(url: string, token: string | null, body: unknown = { scope: 'crm' }) {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;
  const res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) });
  const json = (await res.json().catch(() => ({}))) as { token?: unknown; error?: string; code?: string };
  return { status: res.status, body: json };
}

describe('CRM 세션 연장', () => {
  const servers: Array<() => Promise<void>> = [];

  before(() => {
    resetCrmRenewRateLimitForTests();
  });

  beforeEach(() => {
    resetCrmRenewRateLimitForTests();
  });

  after(async () => {
    await Promise.all(servers.map((close) => close()));
  });

  it('로그인 payload와 같은 필드를 DB 값으로 만든다', () => {
    const payload = buildStaffLoginAuthPayload(
      {
        id: 'user-1',
        email: 'fresh@example.com',
        role: 'MARKETER',
        isTenantOwner: true,
        platformSupportAccessId: 'support-1',
      },
      'tenant-1',
    );
    assert.equal(payload.userId, 'user-1');
    assert.equal(payload.email, 'fresh@example.com');
    assert.equal(payload.role, 'MARKETER');
    assert.equal(payload.tenantId, 'tenant-1');
    assert.equal(payload.isTenantOwner, undefined);
    assert.equal(payload.isPlatformSupportAccess, true);
    assert.equal(CRM_SESSION_TTL, '30d');
  });

  it('관리자 토큰이면 새 토큰 만료가 약 30일이고 DB 값을 담는다', async () => {
    const renew = deps(activeAccount());
    const server = await listen(renew);
    servers.push(server.close);
    const result = await post(server.url, signStaff('ADMIN'));
    assert.equal(result.status, 200);
    assert.equal(typeof result.body.token, 'string');
    const decoded = jwt.decode(result.body.token as string) as {
      exp?: number;
      email?: string;
      role?: string;
      userId?: string;
      tenantId?: string;
      isTenantOwner?: boolean;
    } | null;
    assert.ok(decoded);
    assert.equal(decoded.email, 'fresh@example.com');
    assert.equal(decoded.role, 'ADMIN');
    assert.equal(decoded.userId, 'user-1');
    assert.equal(decoded.tenantId, 'tenant-1');
    assert.equal(decoded.isTenantOwner, true);
    const now = Math.floor(Date.now() / 1000);
    const delta = (decoded.exp ?? 0) - now;
    assert.ok(delta > 29 * DAY && delta < 31 * DAY, `exp delta ${delta}`);
  });

  it('팀장 토큰은 403이고 계정을 조회하지 않는다', async () => {
    const renew = deps(activeAccount());
    const server = await listen(renew);
    servers.push(server.close);
    const result = await post(server.url, signStaff('TEAM_LEADER'));
    assert.equal(result.status, 403);
    assert.equal(renew.loads, 0);
  });

  it('크루·플랫폼·PG 파트너 토큰은 403', async () => {
    const renew = deps(activeAccount());
    const server = await listen(renew);
    servers.push(server.close);
    const crew = signStaff('TEAM_CREW_GROUP', { userId: 'crew:group-1', crewGroupId: 'group-1' });
    const platform = jwt.sign(
      { kind: 'platform', platformUserId: 'p1', email: 'p@example.com', role: 'SUPER_ADMIN' },
      config.jwtSecret,
      { expiresIn: '1h' } as jwt.SignOptions,
    );
    const partner = jwt.sign(
      { kind: 'pg-partner', loginId: 'partner' },
      `${config.jwtSecret}:pg-partner`,
      { expiresIn: '1h' } as jwt.SignOptions,
    );
    assert.equal((await post(server.url, crew)).status, 403);
    assert.equal((await post(server.url, platform)).status, 403);
    assert.equal((await post(server.url, partner)).status, 403);
    assert.equal(renew.loads, 0);
  });

  it('만료된 토큰은 401', async () => {
    const renew = deps(activeAccount());
    const server = await listen(renew);
    servers.push(server.close);
    const expired = jwt.sign(
      {
        userId: 'user-1',
        email: 'stale@example.com',
        role: 'ADMIN',
        tenantId: 'tenant-1',
        exp: Math.floor(Date.now() / 1000) - 30,
      },
      config.jwtSecret,
    );
    const result = await post(server.url, expired);
    assert.equal(result.status, 401);
    assert.equal(result.body.code, 'token_expired');
    assert.equal(renew.loads, 0);
  });

  it('비활성 사용자는 401', async () => {
    const renew = deps(activeAccount({ isActive: false }));
    const server = await listen(renew);
    servers.push(server.close);
    const result = await post(server.url, signStaff('MARKETER'));
    assert.equal(result.status, 401);
    assert.equal(result.body.error, '계정을 찾을 수 없거나 비활성입니다.');
    assert.equal(result.body.token, undefined);
  });

  it('퇴사한 마케터와 중지된 업체는 연장하지 않는다', async () => {
    const resigned = deps(
      activeAccount({
        role: 'MARKETER',
        resignationDate: new Date('2020-01-01T12:00:00+09:00'),
      }),
    );
    const resignedServer = await listen(resigned);
    servers.push(resignedServer.close);
    assert.equal((await post(resignedServer.url, signStaff('MARKETER'))).status, 401);

    const suspended = deps(activeAccount());
    suspended.assertTenantAllowed = async () => {
      const error = new Error('서비스가 중지된 업체입니다.');
      error.name = 'TenantSuspendedError';
      throw error;
    };
    const suspendedServer = await listen(suspended);
    servers.push(suspendedServer.close);
    const blocked = await post(suspendedServer.url, signStaff('ADMIN'));
    assert.equal(blocked.status, 403);
    assert.equal(blocked.body.code, 'tenant_suspended');
  });

  it('같은 토큰으로 1분에 10회를 넘기면 429', async () => {
    const renew = deps(activeAccount());
    const server = await listen(renew);
    servers.push(server.close);
    const token = signStaff('ADMIN');
    for (let i = 0; i < 10; i += 1) {
      const ok = await post(server.url, token);
      assert.equal(ok.status, 200);
    }
    const limited = await post(server.url, token);
    assert.equal(limited.status, 429);
    assert.equal(limited.body.token, undefined);
  });
});

import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import type { Request, Response } from 'express';
import {
  CRM_REFRESH_TTL_MS,
  crmRefreshCookieDomain,
  decideCrmRefresh,
  hashCrmRefreshToken,
  shouldEndStaffSessionOnHttp,
  staffAccessVersionMatches,
  type CrmRefreshRow,
} from './crmRefreshSession.js';
import { handleCrmRefreshRestore } from './crmRefreshSession.routes.js';
import { resetCrmRenewRateLimitForTests, type CrmRenewAccount } from './crmSessionRenew.js';

const RAW = 'crm-refresh-raw-token-example';
const NOW = new Date('2026-12-03T00:00:00.000Z');

function account(version = 0): CrmRenewAccount {
  return {
    id: 'user-1',
    email: 'marketer@example.com',
    role: 'MARKETER',
    isActive: true,
    isTenantOwner: false,
    platformSupportAccessId: null,
    tenantId: 'tenant-1',
    hireDate: null,
    resignationDate: null,
    staffAuthVersion: version,
    tenant: {
      id: 'tenant-1',
      status: 'ACTIVE',
      suspendReason: null,
      billingAccessBlockedAt: null,
    },
  };
}

function row(version = 0): CrmRefreshRow {
  return {
    id: 'session-1',
    tenantId: 'tenant-1',
    userId: 'user-1',
    tokenHash: hashCrmRefreshToken(RAW),
    authVersion: version,
    expiresAt: new Date(Date.now() + 60_000),
    revokedAt: null,
  };
}

function mockCall() {
  const setCookies: string[] = [];
  let status = 200;
  let json: unknown;
  const req = { headers: { cookie: `cbiseo_crm_refresh=${RAW}` }, hostname: 'www.cbiseo.com' } as Request;
  const res = {
    append(_name: string, value: string) {
      setCookies.push(value);
    },
    status(code: number) {
      status = code;
      return this;
    },
    json(body: unknown) {
      json = body;
      return this;
    },
  } as unknown as Response;
  return {
    req,
    res,
    get status() {
      return status;
    },
    get json() {
      return json;
    },
    setCookies,
  };
}

afterEach(() => {
  resetCrmRenewRateLimitForTests();
});

describe('세션을 끊는 응답', () => {
  it('502·503·연결 거절 코드는 로그아웃하지 않고 401만 끊는다', () => {
    assert.equal(shouldEndStaffSessionOnHttp(502), false);
    assert.equal(shouldEndStaffSessionOnHttp(503), false);
    assert.equal(shouldEndStaffSessionOnHttp(504), false);
    assert.equal(shouldEndStaffSessionOnHttp(429), false);
    assert.equal(shouldEndStaffSessionOnHttp(0), false);
    assert.equal(shouldEndStaffSessionOnHttp(401), true);
  });
});

describe('CRM 장기 세션', () => {
  it('두 창이 동시에 갱신해도 쿠키를 폐기하지 않고 만료만 늘린다', async () => {
    resetCrmRenewRateLimitForTests();
    const stored = row(0);
    let extendCount = 0;
    let revokes = 0;
    const io = {
      findByHash: async () => stored,
      extend: async (_id: string, _tenantId: string, expiresAt: Date) => {
        extendCount += 1;
        stored.expiresAt = expiresAt;
        return true;
      },
      revokeByHash: async () => {
        revokes += 1;
      },
      loadAccount: async () => account(0),
      assertTenantAllowed: async () => undefined,
    };
    const a = mockCall();
    const b = mockCall();
    await Promise.all([
      handleCrmRefreshRestore(a.req, a.res, io),
      handleCrmRefreshRestore(b.req, b.res, io),
    ]);
    assert.equal(a.status, 200);
    assert.equal(b.status, 200);
    assert.equal(typeof (a.json as { token?: string }).token, 'string');
    assert.equal(typeof (b.json as { token?: string }).token, 'string');
    assert.equal(revokes, 0);
    assert.equal(extendCount, 2);
    assert.ok(stored.expiresAt.getTime() - Date.now() > CRM_REFRESH_TTL_MS - 60_000);
    assert.match(a.setCookies[0] ?? '', /cbiseo_crm_refresh=/);
    assert.doesNotMatch(a.setCookies.join(''), /Max-Age=0/);
  });

  it('비밀번호를 바꾸면 예전 장기 세션은 거절된다', async () => {
    resetCrmRenewRateLimitForTests();
    let revoked = 0;
    const stored = row(0);
    const io = {
      findByHash: async () => stored,
      extend: async () => {
        throw new Error('연장되면 안 된다');
      },
      revokeByHash: async () => {
        revoked += 1;
        stored.revokedAt = new Date();
      },
      loadAccount: async () => account(1),
      assertTenantAllowed: async () => undefined,
    };
    const call = mockCall();
    await handleCrmRefreshRestore(call.req, call.res, io);
    assert.equal(call.status, 401);
    assert.equal((call.json as { code?: string }).code, 'token_expired');
    assert.equal(revoked, 1);
    assert.equal(staffAccessVersionMatches(0, 1), false);
    assert.equal(staffAccessVersionMatches(undefined, 0), true);
  });

  it('쿠키 도메인은 cbiseo.com 과 skcleantec.com 만 묶는다', () => {
    assert.equal(crmRefreshCookieDomain('www.cbiseo.com'), '.cbiseo.com');
    assert.equal(crmRefreshCookieDomain('cbiseo.com'), '.cbiseo.com');
    assert.equal(crmRefreshCookieDomain('www.skcleantec.com'), '.skcleantec.com');
    assert.equal(crmRefreshCookieDomain('localhost'), undefined);
  });

  it('버전이 같으면 연장하고, 이미 만료됐으면 거절한다', () => {
    const open = decideCrmRefresh({ row: row(2), now: NOW, userVersion: 2 });
    assert.equal(open.action, 'extend');
    const stale = decideCrmRefresh({
      row: { ...row(0), expiresAt: new Date(NOW.getTime() - 1) },
      now: NOW,
      userVersion: 0,
    });
    assert.deepEqual(stale, { action: 'reject', reason: 'expired' });
  });
});

import { Router } from 'express';
import { authMiddleware, type AuthPayload } from '../auth/auth.middleware.js';
import { requireStaffPermission } from '../auth/marketerPermission.middleware.js';
import { requireFeature } from '../tenants/requireTenantFeature.js';
import { prisma } from '../../lib/prisma.js';
import { requireTelecrmTenant } from './telecrm.helpers.js';
import { requireTelecrmUserAccess } from './requireTelecrmAccess.js';
import {
  applyCustomerFetchScan,
  assertCustomerFetchBrand,
  clearCustomerFetch,
  deleteCustomerFetchItems,
  getCustomerFetchState,
  parseCustomerFetchRows,
  saveCustomerFetchConfig,
  setCustomerFetchItemStatus,
} from './telecrmCustomerFetch.service.js';

const router = Router();
router.use(authMiddleware, requireFeature('mod_telecrm'), requireTelecrmUserAccess, requireStaffPermission('crm.view'));

function fail(res: import('express').Response, error: unknown) {
  const status = typeof (error as { status?: number })?.status === 'number' ? (error as { status: number }).status : 500;
  const message = error instanceof Error && status < 500 ? error.message : '고객 목록을 처리하지 못했어요.';
  if (status >= 500) console.error('[customer-fetch]', error instanceof Error ? error.message : error);
  res.status(status).json({ error: message });
}

async function brandOf(req: import('express').Request, res: import('express').Response, raw: unknown): Promise<string | null | undefined> {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return undefined;
  try {
    return await assertCustomerFetchBrand(tenantId, raw);
  } catch (error) {
    fail(res, error);
    return undefined;
  }
}

router.get('/', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const brand = await brandOf(req, res, req.query.operatingCompanyId);
  if (brand === undefined) return;
  try {
    res.json(await getCustomerFetchState(tenantId, brand));
  } catch (error) {
    fail(res, error);
  }
});

router.put('/config', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const body = (req.body ?? {}) as { operatingCompanyId?: unknown; config?: unknown };
  const brand = await brandOf(req, res, body.operatingCompanyId);
  if (brand === undefined) return;
  try {
    res.json(await saveCustomerFetchConfig(tenantId, brand, body.config));
  } catch (error) {
    fail(res, error);
  }
});

router.post('/scan', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const body = (req.body ?? {}) as { operatingCompanyId?: unknown; scanned?: unknown; rows?: unknown };
  const brand = await brandOf(req, res, body.operatingCompanyId);
  if (brand === undefined) return;
  const scanned = Math.round(Number(body.scanned));
  if (!Number.isFinite(scanned) || scanned < 0 || scanned > 5000) {
    res.status(400).json({ error: '훑어 본 수를 확인해 주세요.' });
    return;
  }
  const rows = parseCustomerFetchRows(body.rows);
  if (typeof rows === 'string') {
    res.status(400).json({ error: rows });
    return;
  }
  try {
    res.json(await applyCustomerFetchScan(tenantId, brand, scanned, rows));
  } catch (error) {
    fail(res, error);
  }
});

router.patch('/items/:id', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const status = (req.body as { status?: unknown } | undefined)?.status;
  if (status !== 'todo' && status !== 'done') {
    res.status(400).json({ error: '완료와 할 일 중에서 골라 주세요.' });
    return;
  }
  const user = (req as unknown as { user: AuthPayload }).user;
  const actor = await prisma.user.findFirst({ where: { id: user.userId, tenantId }, select: { id: true, name: true } });
  if (!actor) {
    res.status(403).json({ error: '로그인한 직원을 찾지 못했어요.' });
    return;
  }
  try {
    res.json(await setCustomerFetchItemStatus(tenantId, req.params.id, status, actor));
  } catch (error) {
    fail(res, error);
  }
});

router.post('/items/delete', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const body = (req.body ?? {}) as { operatingCompanyId?: unknown; ids?: unknown };
  const brand = await brandOf(req, res, body.operatingCompanyId);
  if (brand === undefined) return;
  if (!Array.isArray(body.ids)) {
    res.status(400).json({ error: '뺄 고객을 골라 주세요.' });
    return;
  }
  try {
    res.json(await deleteCustomerFetchItems(tenantId, brand, body.ids.filter((id): id is string => typeof id === 'string')));
  } catch (error) {
    fail(res, error);
  }
});

router.post('/clear', async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const body = (req.body ?? {}) as { operatingCompanyId?: unknown; scope?: unknown };
  const brand = await brandOf(req, res, body.operatingCompanyId);
  if (brand === undefined) return;
  if (body.scope !== 'done' && body.scope !== 'all') {
    res.status(400).json({ error: '완료만 지울지, 목록을 비울지 골라 주세요.' });
    return;
  }
  try {
    res.json(await clearCustomerFetch(tenantId, brand, body.scope));
  } catch (error) {
    fail(res, error);
  }
});

export const telecrmCustomerFetchRoutes = router;

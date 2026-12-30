import { Router, type Request, type Response } from 'express';
import { adminRoleOnly, authMiddleware, type AuthPayload } from '../auth/auth.middleware.js';
import { getPlanChangeInfo, openPlanUpgradeWindow } from '../billing/planCardUpgrade.service.js';
import { requireTenantIdFromAuth } from '../tenants/tenantScope.helpers.js';
import {
  defaultLeadSource,
  loadEasyAlerts,
  loadEasyHome,
  loadEasyJob,
  loadEasyMoney,
  loadEasyMonth,
  searchEasyCustomers,
  setBalanceReceived,
  setUiMode,
  syncWaitingForm,
} from './easyMode.service.js';

/** 간편 화면(1인 사업자) — 사장(관리자)만 쓴다. */
const router = Router();
router.use(authMiddleware, adminRoleOnly);

const UUID = /^[0-9a-f-]{36}$/i;

function handle(fn: (tenantId: string, req: Request, res: Response, user: AuthPayload) => Promise<void>) {
  return async (req: Request, res: Response) => {
    const user = (req as unknown as { user: AuthPayload }).user;
    const tenantId = await requireTenantIdFromAuth(res, user);
    if (!tenantId) return;
    try {
      await fn(tenantId, req, res, user);
    } catch (e) {
      console.error('[easy-mode]', req.method, req.path, e instanceof Error ? e.message : e);
      if (!res.headersSent) res.status(500).json({ error: '불러오지 못했어요. 잠시 후 다시 해 주세요.' });
    }
  };
}

router.put('/mode', handle(async (tenantId, req, res, user) => {
  const mode = (req.body as { mode?: unknown }).mode;
  if (mode !== 'simple' && mode !== 'full') {
    res.status(400).json({ error: '화면을 골라 주세요.' });
    return;
  }
  await setUiMode(tenantId, user.userId, mode);
  res.json({ mode });
}));

router.get('/home', handle(async (tenantId, _req, res) => {
  const [home, money] = await Promise.all([loadEasyHome(tenantId), loadEasyMoney(tenantId)]);
  res.json({ ...home, todayReceived: money.todayReceived });
}));

router.get('/alerts', handle(async (tenantId, _req, res) => {
  res.json(await loadEasyAlerts(tenantId));
}));

router.get('/plan', handle(async (tenantId, _req, res) => {
  const info = await getPlanChangeInfo(tenantId);
  if (!info) {
    res.status(404).json({ error: '업체를 찾을 수 없어요.' });
    return;
  }
  res.json(info);
}));

/** 카드 결제창 주소만 준다. 카드번호는 받지 않는다. */
router.post('/plan/card-window', handle(async (tenantId, req, res) => {
  const plan = (req.body as { plan?: unknown }).plan;
  const opened = await openPlanUpgradeWindow(tenantId, typeof plan === 'string' ? plan : '');
  if ('error' in opened) {
    res.status(400).json(opened);
    return;
  }
  res.json(opened);
}));

router.get('/month', handle(async (tenantId, req, res) => {
  const data = await loadEasyMonth(tenantId, String(req.query.ym ?? ''));
  if (!data) {
    res.status(400).json({ error: '달을 다시 골라 주세요.' });
    return;
  }
  res.json(data);
}));

router.get('/customers', handle(async (tenantId, req, res) => {
  res.json({ items: await searchEasyCustomers(tenantId, String(req.query.q ?? '')) });
}));

router.get('/money', handle(async (tenantId, _req, res) => {
  res.json(await loadEasyMoney(tenantId));
}));

router.get('/booking-defaults', handle(async (tenantId, _req, res) => {
  res.json({ leadSource: await defaultLeadSource(tenantId) });
}));

router.get('/jobs/:id', handle(async (tenantId, req, res) => {
  const id = String(req.params.id);
  const job = UUID.test(id) ? await loadEasyJob(tenantId, id) : null;
  if (!job) {
    res.status(404).json({ error: '예약을 찾을 수 없어요.' });
    return;
  }
  res.json(job);
}));

router.post('/jobs/:id/sync-form', handle(async (tenantId, req, res) => {
  const id = String(req.params.id);
  if (!UUID.test(id) || !(await syncWaitingForm(tenantId, id))) {
    res.status(404).json({ error: '예약을 찾을 수 없어요.' });
    return;
  }
  res.json({ ok: true });
}));

router.post('/jobs/:id/balance', handle(async (tenantId, req, res, user) => {
  const id = String(req.params.id);
  const received = (req.body as { received?: unknown }).received;
  if (!UUID.test(id) || typeof received !== 'boolean') {
    res.status(400).json({ error: '다시 눌러 주세요.' });
    return;
  }
  const ok = await setBalanceReceived({ tenantId, inquiryId: id, actorId: user.userId, received });
  if (!ok) {
    res.status(404).json({ error: '예약을 찾을 수 없어요.' });
    return;
  }
  res.json(await loadEasyJob(tenantId, id));
}));

export default router;

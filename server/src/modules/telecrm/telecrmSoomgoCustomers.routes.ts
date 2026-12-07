import { Router } from 'express';
import { authMiddleware } from '../auth/auth.middleware.js';
import { requireStaffPermission, staffMarketerRoleOnly } from '../auth/marketerPermission.middleware.js';
import { requireCrmWorkOperatingCompanyId, requireTelecrmTenant } from './telecrm.helpers.js';
import { parseSoomgoCustomerLookupRows } from './soomgoCustomerLookup.logic.js';
import { lookupSoomgoCustomers } from './soomgoCustomerLookup.service.js';

const router = Router();
router.use(authMiddleware, staffMarketerRoleOnly);

router.post('/lookup', requireStaffPermission('crm.view', 'crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const operatingCompanyId = await requireCrmWorkOperatingCompanyId(req, res);
  if (!operatingCompanyId) return;
  const parsed = parseSoomgoCustomerLookupRows(req.body);
  if ('error' in parsed) {
    res.status(400).json({ error: parsed.error });
    return;
  }
  try {
    const customers = await lookupSoomgoCustomers({
      tenantId,
      operatingCompanyId,
      rows: parsed.rows,
    });
    res.json({ customers });
  } catch (e) {
    const err = e instanceof Error ? `${e.name}: ${e.message.slice(0, 300)}` : 'unknown';
    console.error('[telecrm/soomgo-customers/lookup] failed', err);
    res.status(500).json({ error: '숨고 고객 상태를 불러오지 못했습니다.' });
  }
});

export const telecrmSoomgoCustomersRouter = router;

import { Router } from 'express';
import { authMiddleware, type AuthPayload } from '../auth/auth.middleware.js';
import { requireStaffPermission, staffMarketerRoleOnly } from '../auth/marketerPermission.middleware.js';
import { requireCrmWorkOperatingCompanyId, requireTelecrmTenant } from './telecrm.helpers.js';
import {
  parseMisoCustomerId,
  parseMisoCustomerIds,
  parseMisoNoticeText,
  parseMisoPlatformStatus,
} from './misoCustomerStatus.logic.js';
import { applyMisoPlatformStatus, lookupMisoCustomers } from './misoCustomerStatus.service.js';

const router = Router();
router.use(authMiddleware, staffMarketerRoleOnly);

router.post('/lookup', requireStaffPermission('crm.view', 'crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const operatingCompanyId = await requireCrmWorkOperatingCompanyId(req, res);
  if (!operatingCompanyId) return;
  const parsed = parseMisoCustomerIds((req.body as { customerIds?: unknown })?.customerIds);
  if ('error' in parsed) {
    res.status(400).json({ error: parsed.error });
    return;
  }
  try {
    const customers = await lookupMisoCustomers({ tenantId, operatingCompanyId, customerIds: parsed.ids });
    res.json({ customers });
  } catch (e) {
    console.error('[telecrm/miso-customers/lookup]', e);
    res.status(500).json({ error: '미소 고객 상태를 불러오지 못했습니다.' });
  }
});

router.post('/:customerId/platform-status', requireStaffPermission('crm.view', 'crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const operatingCompanyId = await requireCrmWorkOperatingCompanyId(req, res);
  if (!operatingCompanyId) return;
  const customerId = parseMisoCustomerId(String(req.params.customerId ?? ''));
  if (!customerId) {
    res.status(400).json({ error: '고객번호는 5~10자리 숫자만 받을 수 있습니다.' });
    return;
  }
  const body = (req.body ?? {}) as { status?: unknown; noticeText?: unknown };
  const status = parseMisoPlatformStatus(body.status);
  if (!status) {
    res.status(400).json({ error: 'status는 OTHER_COMPANY_HIRED 또는 CONTRACT_CONFIRMED 여야 합니다.' });
    return;
  }
  const notice = parseMisoNoticeText(body.noticeText);
  if ('error' in notice) {
    res.status(400).json({ error: notice.error });
    return;
  }
  const actor = (req as unknown as { user: AuthPayload }).user;
  try {
    const result = await applyMisoPlatformStatus({
      tenantId,
      operatingCompanyId,
      actorUserId: actor.userId,
      customerId,
      status,
      noticeText: notice.text,
    });
    res.json(result);
  } catch (e) {
    console.error('[telecrm/miso-customers/platform-status]', e);
    res.status(500).json({ error: '미소 안내 상태를 반영하지 못했습니다.' });
  }
});

export const telecrmMisoCustomersRouter = router;

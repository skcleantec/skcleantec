import { Router } from 'express';
import { authMiddleware } from '../auth/auth.middleware.js';
import { requireStaffPermission, staffMarketerRoleOnly } from '../auth/marketerPermission.middleware.js';
import { requireCrmWorkOperatingCompanyId, requireTelecrmTenant } from './telecrm.helpers.js';
import { parseSoomgoCustomerLookupRows } from './soomgoCustomerLookup.logic.js';
import {
  findSoomgoChatLinkMismatches,
  lookupSoomgoCustomers,
  unlinkSoomgoChatFromRecord,
} from './soomgoCustomerLookup.service.js';
import type { AuthPayload } from '../auth/auth.middleware.js';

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

/** 방 번호가 다른 고객 기록에 잘못 붙은 것 찾기 — 읽기만 */
router.get('/link-check', requireStaffPermission('crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const operatingCompanyId = await requireCrmWorkOperatingCompanyId(req, res);
  if (!operatingCompanyId) return;
  try {
    res.json(await findSoomgoChatLinkMismatches({ tenantId, operatingCompanyId }));
  } catch (e) {
    console.error('[telecrm/soomgo-customers/link-check] failed', e instanceof Error ? e.message.slice(0, 300) : 'unknown');
    res.status(500).json({ error: '점검하지 못했습니다.' });
  }
});

/** 잘못 붙은 방 번호 떼기 — 방 닉네임과 기록의 이름이 다를 때만 */
router.post('/link-check/unlink', requireStaffPermission('crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const operatingCompanyId = await requireCrmWorkOperatingCompanyId(req, res);
  if (!operatingCompanyId) return;
  const user = (req as typeof req & { user?: AuthPayload }).user;
  const body = (req.body ?? {}) as { kind?: unknown; id?: unknown; roomNickname?: unknown };
  const kind = body.kind === 'followup' || body.kind === 'inquiry' ? body.kind : null;
  const id = typeof body.id === 'string' ? body.id.trim() : '';
  const roomNickname = typeof body.roomNickname === 'string' ? body.roomNickname.trim() : '';
  if (!user || !kind || !id) {
    res.status(400).json({ error: '어느 기록인지 알려 주세요.' });
    return;
  }
  try {
    const result = await unlinkSoomgoChatFromRecord({ tenantId, operatingCompanyId, actorUserId: user.userId, kind, id, roomNickname });
    if ('error' in result) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  } catch (e) {
    console.error('[telecrm/soomgo-customers/link-check/unlink] failed', e instanceof Error ? e.message.slice(0, 300) : 'unknown');
    res.status(500).json({ error: '방 번호를 떼지 못했습니다.' });
  }
});

export const telecrmSoomgoCustomersRouter = router;

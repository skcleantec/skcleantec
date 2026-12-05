import { Router } from 'express';
import type { AuthPayload } from '../auth/auth.middleware.js';
import { staffHasPermission, staffMarketerRoleOnly } from '../auth/marketerPermission.middleware.js';
import { canChangeSoomgoConnectMode, type SoomgoConnectMode } from '../../lib/telecrmTenantPolicy.js';
import { requireTelecrmTenantAsync } from './telecrm.helpers.js';
import { setTenantSoomgoConnectMode } from './telecrmTenantPolicy.service.js';

const router = Router();
router.use(staffMarketerRoleOnly);

function readMode(body: unknown): SoomgoConnectMode | null {
  if (!body || typeof body !== 'object') return null;
  const mode = (body as { mode?: unknown }).mode;
  return mode === 'bridge' || mode === 'extension' ? mode : null;
}

/** 업체 관리자가 숨고 연동 방식(프로그램·크롬 확장)을 저장한다. */
router.patch('/', async (req, res) => {
  const user = (req as unknown as { user?: AuthPayload }).user;
  const allowed = await staffHasPermission(user, 'crm.settings');
  if (!canChangeSoomgoConnectMode(user?.role, allowed)) {
    res.status(403).json({ error: '숨고 연동 방식은 관리자만 바꿀 수 있어요.' });
    return;
  }

  const tenantId = await requireTelecrmTenantAsync(req, res);
  if (!tenantId) return;

  const mode = readMode(req.body);
  if (!mode) {
    res.status(400).json({ error: 'mode 는 bridge 또는 extension 이어야 해요.' });
    return;
  }

  try {
    const saved = await setTenantSoomgoConnectMode(tenantId, mode);
    res.json(saved);
  } catch (e) {
    const msg = e instanceof Error ? e.message : '숨고 연동 방식을 저장하지 못했어요.';
    const status = msg.includes('찾을 수 없') ? 404 : 400;
    res.status(status).json({ error: msg });
  }
});

export const telecrmSoomgoConnectModeRouter = router;

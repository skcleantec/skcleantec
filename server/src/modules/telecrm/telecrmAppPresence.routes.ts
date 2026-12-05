import { Router } from 'express';
import type { AuthPayload } from '../auth/auth.middleware.js';
import { requireStaffPermission, staffHasPermission, staffMarketerRoleOnly } from '../auth/marketerPermission.middleware.js';
import { requireTelecrmTenantAsync } from './telecrm.helpers.js';
import {
  listTelecrmAppNoticeUsers,
  readOwnTelecrmAppStatus,
  setTelecrmAppNoticeOff,
} from './telecrmAppPresence.service.js';

const router = Router();
router.use(staffMarketerRoleOnly);

const ADMIN_ONLY_ERROR = '관리자만 바꿀 수 있어요.';

async function requireNoticeAdmin(req: import('express').Request, res: import('express').Response): Promise<boolean> {
  const user = (req as unknown as { user?: AuthPayload }).user;
  const ok = await staffHasPermission(user, 'crm.settings');
  if (!ok) {
    res.status(403).json({ error: ADMIN_ONLY_ERROR });
    return false;
  }
  return true;
}

/** 로그인한 본인의 휴대폰 앱 연결 상태 */
router.get('/status', requireStaffPermission('crm.view'), async (req, res) => {
  const tenantId = await requireTelecrmTenantAsync(req, res);
  if (!tenantId) return;
  const user = (req as unknown as { user: AuthPayload }).user;
  const status = await readOwnTelecrmAppStatus(tenantId, user.userId);
  if (!status) {
    res.status(404).json({ error: '사용자를 찾을 수 없어요.' });
    return;
  }
  res.json(status);
});

/** 같은 업체에서 CRM을 쓰는 직원의 안내 끄기 목록 */
router.get('/notice-settings', async (req, res) => {
  if (!(await requireNoticeAdmin(req, res))) return;
  const tenantId = await requireTelecrmTenantAsync(req, res);
  if (!tenantId) return;
  const users = await listTelecrmAppNoticeUsers(tenantId);
  res.json({ users });
});

router.patch('/notice-settings/:userId', async (req, res) => {
  if (!(await requireNoticeAdmin(req, res))) return;
  const tenantId = await requireTelecrmTenantAsync(req, res);
  if (!tenantId) return;
  if (typeof req.body?.noticeOff !== 'boolean') {
    res.status(400).json({ error: 'noticeOff 값이 필요해요.' });
    return;
  }
  const userId = typeof req.params.userId === 'string' ? req.params.userId.trim() : '';
  if (!userId) {
    res.status(404).json({ error: '사용자를 찾을 수 없어요.' });
    return;
  }
  const updated = await setTelecrmAppNoticeOff(tenantId, userId, req.body.noticeOff);
  if (!updated) {
    res.status(404).json({ error: '사용자를 찾을 수 없어요.' });
    return;
  }
  res.json(updated);
});

export const telecrmAppPresenceRouter = router;

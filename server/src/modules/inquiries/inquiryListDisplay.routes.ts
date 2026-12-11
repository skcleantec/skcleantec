import { Router } from 'express';
import type { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import type { AuthPayload } from '../auth/auth.middleware.js';
import { resolveTenantIdFromAuth } from '../tenants/tenant.middleware.js';
import { userHasStaffAdminAccess } from '../auth/staffAdminAccess.service.js';
import { sanitizeInquiryListDisplay } from '../../lib/inquiryListDisplay.js';

/** 서비스접수 목록 보기 설정 — tenant.config.inquiryListDisplay. 보기는 직원 모두, 바꾸기는 관리자 */
const router = Router();
const KEY = 'inquiryListDisplay';

router.get('/', async (req, res) => {
  const user = (req as unknown as { user: AuthPayload }).user;
  const tenantId = await resolveTenantIdFromAuth(user);
  if (!tenantId) {
    res.status(403).json({ error: '업체 정보가 없습니다.' });
    return;
  }
  const t = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { config: true } });
  const cfg = (t?.config ?? {}) as Record<string, unknown>;
  const canEdit = user.role === 'ADMIN' || (await userHasStaffAdminAccess(user).catch(() => false));
  res.json({ settings: sanitizeInquiryListDisplay(cfg[KEY]), canEdit });
});

router.put('/', async (req, res) => {
  const user = (req as unknown as { user: AuthPayload }).user;
  const tenantId = await resolveTenantIdFromAuth(user);
  if (!tenantId) {
    res.status(403).json({ error: '업체 정보가 없습니다.' });
    return;
  }
  const canEdit = user.role === 'ADMIN' || (await userHasStaffAdminAccess(user).catch(() => false));
  if (!canEdit) {
    res.status(403).json({ error: '목록 보기 설정은 관리자만 바꿀 수 있어요.' });
    return;
  }
  const settings = sanitizeInquiryListDisplay(req.body?.settings);
  // 다른 설정 키는 그대로 두고 이 키만 바꾼다
  await prisma.$transaction(async (tx) => {
    const t = await tx.tenant.findUnique({ where: { id: tenantId }, select: { config: true } });
    const cfg = { ...((t?.config ?? {}) as Record<string, unknown>), [KEY]: settings };
    await tx.tenant.update({ where: { id: tenantId }, data: { config: cfg as Prisma.InputJsonValue } });
  });
  res.json({ settings, canEdit: true });
});

export default router;

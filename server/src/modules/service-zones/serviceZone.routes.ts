import { Router, type Request, type Response, type NextFunction } from 'express';
import { prisma } from '../../lib/prisma.js';
import { authMiddleware, type AuthPayload } from '../auth/auth.middleware.js';
import { requireStaffPermission } from '../auth/marketerPermission.middleware.js';
import { requireTenantIdFromAuth } from '../tenants/tenantScope.helpers.js';
import {
  createServiceZone,
  deleteServiceZoneWithPassword,
  listServiceZones,
  ServiceZoneNotFoundError,
  ServiceZoneValidationError,
  updateServiceZone,
} from './serviceZone.service.js';

function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<void>,
) {
  return (req: Request, res: Response, next: NextFunction) => {
    fn(req, res, next).catch((err) => {
      console.error('[service-zones]', req.method, req.originalUrl, err);
      if (res.headersSent) return;
      const message =
        err instanceof Error && err.message ? err.message : '요청을 처리하지 못했습니다.';
      res.status(500).json({ error: message });
    });
  };
}

const router = Router();

router.use(authMiddleware);
router.use(requireStaffPermission('inquiry.view'));

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const tenantId = await requireTenantIdFromAuth(res, (req as unknown as { user: AuthPayload }).user);
    if (!tenantId) return;
    const includeInactive =
      (req as unknown as { user: AuthPayload }).user.role === 'ADMIN' &&
      req.query.includeInactive === '1';
    const items = await listServiceZones(prisma, tenantId, { includeInactive });
    res.json({ items });
  }),
);

router.post(
  '/',
  requireStaffPermission('admin.serviceZones'),
  asyncHandler(async (req, res) => {
    const tenantId = await requireTenantIdFromAuth(res, (req as unknown as { user: AuthPayload }).user);
    if (!tenantId) return;
    try {
      const created = await createServiceZone(prisma, tenantId, req.body ?? {});
      res.status(201).json(created);
    } catch (e) {
      if (e instanceof ServiceZoneValidationError) {
        res.status(400).json({ error: e.message });
        return;
      }
      throw e;
    }
  }),
);

router.patch(
  '/:id',
  requireStaffPermission('admin.serviceZones'),
  asyncHandler(async (req, res) => {
    const tenantId = await requireTenantIdFromAuth(res, (req as unknown as { user: AuthPayload }).user);
    if (!tenantId) return;
    try {
      const updated = await updateServiceZone(prisma, tenantId, req.params.id, req.body ?? {});
      res.json(updated);
    } catch (e) {
      if (e instanceof ServiceZoneNotFoundError) {
        res.status(404).json({ error: e.message });
        return;
      }
      if (e instanceof ServiceZoneValidationError) {
        res.status(400).json({ error: e.message });
        return;
      }
      throw e;
    }
  }),
);

/** 그룹(권역) 팀장 명단 통째로 바꾸기 — 다른 그룹 소속은 그대로 둔다 */
router.put(
  '/:id/members',
  requireStaffPermission('admin.serviceZones'),
  asyncHandler(async (req, res) => {
    const tenantId = await requireTenantIdFromAuth(res, (req as unknown as { user: AuthPayload }).user);
    if (!tenantId) return;
    const zone = await prisma.serviceZone.findFirst({
      where: { id: req.params.id, tenantId },
      select: { id: true },
    });
    if (!zone) {
      res.status(404).json({ error: '그룹을 찾을 수 없습니다.' });
      return;
    }
    const raw = (req.body ?? {}).userIds;
    if (!Array.isArray(raw)) {
      res.status(400).json({ error: '팀장 목록이 올바르지 않습니다.' });
      return;
    }
    const userIds = Array.from(
      new Set(raw.filter((v): v is string => typeof v === 'string').map((v) => v.trim()).filter(Boolean)),
    ).slice(0, 500);
    if (userIds.length > 0) {
      const found = await prisma.user.findMany({
        where: { tenantId, id: { in: userIds }, role: { in: ['TEAM_LEADER', 'ADMIN'] } },
        select: { id: true },
      });
      if (found.length !== userIds.length) {
        res.status(400).json({ error: '이 업체 팀장이 아닌 사람이 있습니다.' });
        return;
      }
    }
    await prisma.$transaction(async (tx) => {
      await tx.userServiceZone.deleteMany({
        where: { tenantId, serviceZoneId: zone.id, userId: { notIn: userIds } },
      });
      const existing = await tx.userServiceZone.findMany({
        where: { tenantId, serviceZoneId: zone.id },
        select: { userId: true },
      });
      const have = new Set(existing.map((e) => e.userId));
      const add = userIds.filter((u) => !have.has(u));
      if (add.length > 0) {
        await tx.userServiceZone.createMany({
          data: add.map((userId) => ({ tenantId, userId, serviceZoneId: zone.id })),
          skipDuplicates: true,
        });
      }
    });
    res.json({ ok: true, count: userIds.length });
  }),
);

router.delete(
  '/:id',
  requireStaffPermission('admin.serviceZones'),
  asyncHandler(async (req, res) => {
    const auth = (req as unknown as { user: AuthPayload }).user;
    const tenantId = await requireTenantIdFromAuth(res, auth);
    if (!tenantId) return;
    const body = (req.body ?? {}) as { password?: unknown };
    const password = typeof body.password === 'string' ? body.password : '';
    if (!password.trim()) {
      res.status(400).json({ error: '비밀번호를 입력해주세요.' });
      return;
    }
    const actor = await prisma.user.findFirst({
      where: { id: auth.userId, tenantId },
      select: { passwordHash: true },
    });
    if (!actor) {
      res.status(403).json({ error: '세션이 유효하지 않습니다.' });
      return;
    }
    try {
      await deleteServiceZoneWithPassword(
        prisma,
        tenantId,
        req.params.id,
        actor.passwordHash,
        password,
      );
      res.json({ ok: true });
    } catch (e) {
      if (e instanceof ServiceZoneNotFoundError) {
        res.status(404).json({ error: e.message });
        return;
      }
      if (e instanceof ServiceZoneValidationError) {
        res.status(400).json({ error: e.message });
        return;
      }
      throw e;
    }
  }),
);

export default router;

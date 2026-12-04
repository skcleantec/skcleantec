import { Router } from 'express';
import { prisma } from '../../lib/prisma.js';
import { authMiddleware } from '../auth/auth.middleware.js';
import { requireStaffPermission, staffMarketerRoleOnly } from '../auth/marketerPermission.middleware.js';
import { requireTelecrmTenant } from './telecrm.helpers.js';
import { forwardMisoMarks, loadMisoMarks, readAutobotMisoExtKey } from './telecrmMisoMarks.cache.js';
import { misoMarksTenantAllowed, parseMisoMarkItems } from './telecrmMisoMarks.logic.js';

async function tenantSlug(tenantId: string): Promise<string | null> {
  const tenant = await prisma.tenant.findFirst({
    where: { id: tenantId },
    select: { slug: true },
  });
  return tenant?.slug ?? null;
}

export async function rejectUnlessSkTenant(
  res: { status: (code: number) => { json: (body: unknown) => unknown } },
  tenantId: string,
  loadTenantSlug: (id: string) => Promise<string | null>,
): Promise<boolean> {
  const slug = await loadTenantSlug(tenantId);
  if (misoMarksTenantAllowed(slug)) return true;
  res.status(403).json({ error: '이 업체에서는 미소 딱지를 쓸 수 없습니다.' });
  return false;
}

export function createTelecrmMisoMarksRouter(
  loadTenantSlug: (tenantId: string) => Promise<string | null> = tenantSlug,
) {
  const router = Router();
  router.use(authMiddleware, staffMarketerRoleOnly);

  router.get('/ext-key', requireStaffPermission('crm.view', 'crm.settings'), async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const tenantId = requireTelecrmTenant(req, res);
    if (!tenantId) return;
    if (!(await rejectUnlessSkTenant(res, tenantId, loadTenantSlug))) return;
    const key = readAutobotMisoExtKey();
    if (!key) {
      res.status(404).json({ error: '연결 키가 없습니다.' });
      return;
    }
    res.json({ key });
  });

  router.get('/marks', requireStaffPermission('crm.view', 'crm.settings'), async (req, res) => {
    const tenantId = requireTelecrmTenant(req, res);
    if (!tenantId) return;
    if (!(await rejectUnlessSkTenant(res, tenantId, loadTenantSlug))) return;
    res.json(await loadMisoMarks());
  });

  router.post('/marks', requireStaffPermission('crm.view', 'crm.settings'), async (req, res) => {
    const tenantId = requireTelecrmTenant(req, res);
    if (!tenantId) return;
    if (!(await rejectUnlessSkTenant(res, tenantId, loadTenantSlug))) return;
    const parsed = parseMisoMarkItems(req.body);
    if ('error' in parsed) {
      res.status(400).json({ error: parsed.error });
      return;
    }
    try {
      const sent = await forwardMisoMarks(parsed.items);
      if (!sent.ok) {
        res.status(502).json({ error: '미소 딱지를 저장하지 못했습니다.' });
        return;
      }
      res.json({ ok: true });
    } catch {
      console.info('[telecrm/miso-marks] autobot post failed', 'network', 'items', parsed.items.length);
      res.status(502).json({ error: '미소 딱지를 저장하지 못했습니다.' });
    }
  });

  return router;
}

export const telecrmMisoMarksRouter = createTelecrmMisoMarksRouter();

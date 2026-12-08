import { Router } from 'express';
import { prisma } from '../../lib/prisma.js';
import { authMiddleware } from '../auth/auth.middleware.js';
import { requireStaffPermission, staffMarketerRoleOnly } from '../auth/marketerPermission.middleware.js';
import { requireTelecrmTenant } from './telecrm.helpers.js';
import { rejectUnlessSkTenant } from './telecrmMisoMarks.routes.js';
import { loadSoomgoReads } from './telecrmSoomgoReads.cache.js';
import { pickBrandReads } from './telecrmSoomgoReads.logic.js';

async function tenantSlug(tenantId: string): Promise<string | null> {
  const t = await prisma.tenant.findFirst({ where: { id: tenantId }, select: { slug: true } });
  return t?.slug ?? null;
}

/** GET /api/telecrm/soomgo-reads?brand=타나클린 → { ok, reads: { 방번호: {...} } } — 마케터 앱 숨고 목록 「👀 견적 읽음」 딱지 */
export const telecrmSoomgoReadsRouter = Router();
telecrmSoomgoReadsRouter.use(authMiddleware, staffMarketerRoleOnly);

telecrmSoomgoReadsRouter.get('/', requireStaffPermission('crm.view', 'crm.settings'), async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  if (!(await rejectUnlessSkTenant(res, tenantId, tenantSlug))) return;
  const brand = typeof req.query.brand === 'string' ? req.query.brand : '';
  const all = await loadSoomgoReads();
  res.json({ ok: true, reads: pickBrandReads(all, brand, Date.now()) });
});

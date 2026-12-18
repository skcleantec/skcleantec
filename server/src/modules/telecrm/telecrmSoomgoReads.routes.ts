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
  // 2026-12-18 딱지 끔 — 숨고 모바일 목록 모양이 바뀌어 앱 딱지가 세로로 늘어나 깨짐. 빈 목록을 주면 앱이 딱지를 그리지 않는다.
  // 다시 켜려면 TELECRM_SOOMGO_READS_BADGE=on (딱지 모양을 고친 앱이 깔린 뒤에).
  if (process.env.TELECRM_SOOMGO_READS_BADGE !== 'on') {
    res.json({ ok: true, reads: {} });
    return;
  }
  const all = await loadSoomgoReads();
  res.json({ ok: true, reads: pickBrandReads(all, brand, Date.now()) });
});

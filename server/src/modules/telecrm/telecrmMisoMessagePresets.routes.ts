import { Router, type Request } from 'express';
import multer from 'multer';
import { isCloudinaryConfigured } from '../../lib/cloudinary.js';
import { uploadObjectBuffer } from '../../lib/objectStorage.js';
import { authMiddleware, type AuthPayload } from '../auth/auth.middleware.js';
import { requireStaffPermission, staffMarketerRoleOnly } from '../auth/marketerPermission.middleware.js';
import { requireTelecrmActorPassword, requireTelecrmTenant } from './telecrm.helpers.js';
import {
  denyUnlessCanCreateTelecrmCatalog,
  denyUnlessCanMutateTelecrmCategory,
  parseTelecrmCatalogOwnerScope,
} from './telecrmCatalogScope.helpers.js';
import { sendMisoRouteError } from './misoRouteError.js';
import {
  createMisoMessagePreset,
  deleteMisoMessagePreset,
  findMisoPresetInBrand,
  getMisoNewRoomAutoMessage,
  listMisoMessagePresets,
  listMisoPresetUseStates,
  markMisoPresetUsed,
  putMisoNewRoomAutoMessage,
  requireMisoBrand,
  setMisoPresetFavorite,
  updateMisoMessagePreset,
} from './telecrmMisoMessagePresets.service.js';

const router = Router();
router.use(authMiddleware, staffMarketerRoleOnly);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

function actor(req: Request): AuthPayload {
  return (req as unknown as { user: AuthPayload }).user;
}

function brandRaw(req: Request): unknown {
  const fromQuery = req.query.operatingCompanyId;
  if (typeof fromQuery === 'string' && fromQuery.trim()) return fromQuery;
  return (req.body as { operatingCompanyId?: unknown } | undefined)?.operatingCompanyId;
}

function routeParam(raw: string | string[] | undefined): string {
  if (Array.isArray(raw)) return raw[0] ?? '';
  return raw ?? '';
}

router.get('/auto-messages/new_room', requireStaffPermission('crm.view', 'crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  try {
    const operatingCompanyId = await requireMisoBrand(tenantId, req.query.operatingCompanyId);
    res.json(await getMisoNewRoomAutoMessage(tenantId, operatingCompanyId));
  } catch (error) {
    if (sendMisoRouteError(res, error)) return;
    throw error;
  }
});

router.put('/auto-messages/new_room', requireStaffPermission('crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const body = req.body as { enabled?: unknown; presetId?: unknown; operatingCompanyId?: unknown };
  try {
    const operatingCompanyId = await requireMisoBrand(tenantId, brandRaw(req));
    res.json(
      await putMisoNewRoomAutoMessage({
        tenantId,
        operatingCompanyId,
        enabled: body.enabled,
        presetId: body.presetId,
      }),
    );
  } catch (error) {
    if (sendMisoRouteError(res, error)) return;
    throw error;
  }
});

router.get('/use-states', requireStaffPermission('crm.view', 'crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  try {
    const operatingCompanyId = await requireMisoBrand(tenantId, req.query.operatingCompanyId);
    res.json(await listMisoPresetUseStates(tenantId, actor(req).userId, operatingCompanyId));
  } catch (error) {
    if (sendMisoRouteError(res, error)) return;
    throw error;
  }
});

router.post('/upload-image', requireStaffPermission('crm.view', 'crm.settings'), upload.single('image'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  if (!isCloudinaryConfigured()) {
    res.status(503).json({ error: '파일 저장소가 준비되지 않았습니다.' });
    return;
  }
  const file = req.file;
  if (!file?.buffer?.length) {
    res.status(400).json({ error: '이미지 파일이 필요합니다.' });
    return;
  }
  try {
    const result = await uploadObjectBuffer({
      folder: `cbiseo/telecrm/miso-presets/${tenantId}`,
      buffer: file.buffer,
      contentType: file.mimetype,
      resourceType: 'image',
    });
    res.json({ url: result.secureUrl });
  } catch {
    res.status(500).json({ error: '이미지 업로드에 실패했습니다.' });
  }
});

router.post('/:id/used', requireStaffPermission('crm.view', 'crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  try {
    const operatingCompanyId = await requireMisoBrand(tenantId, brandRaw(req));
    res.json(
      await markMisoPresetUsed(tenantId, actor(req).userId, operatingCompanyId, routeParam(req.params.id)),
    );
  } catch (error) {
    if (sendMisoRouteError(res, error)) return;
    throw error;
  }
});

router.put('/:id/favorite', requireStaffPermission('crm.view', 'crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  try {
    const operatingCompanyId = await requireMisoBrand(tenantId, brandRaw(req));
    const favorite = (req.body as { favorite?: unknown }).favorite === true;
    res.json(
      await setMisoPresetFavorite(
        tenantId,
        actor(req).userId,
        operatingCompanyId,
        routeParam(req.params.id),
        favorite,
      ),
    );
  } catch (error) {
    if (sendMisoRouteError(res, error)) return;
    throw error;
  }
});

router.get('/', requireStaffPermission('crm.view', 'crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  try {
    const operatingCompanyId = await requireMisoBrand(tenantId, req.query.operatingCompanyId);
    const includeInactive = req.query.includeInactive === '1' || req.query.includeInactive === 'true';
    res.json(
      await listMisoMessagePresets({
        tenantId,
        userId: actor(req).userId,
        operatingCompanyId,
        scopeRaw: req.query.scope,
        includeInactive,
      }),
    );
  } catch (error) {
    if (sendMisoRouteError(res, error)) return;
    throw error;
  }
});

router.post('/', requireStaffPermission('crm.view', 'crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const user = actor(req);
  const body = req.body as {
    ownerScope?: string;
    scope?: string;
    label?: unknown;
    steps?: unknown;
    sortOrder?: unknown;
  };
  const ownerScope = parseTelecrmCatalogOwnerScope(body.ownerScope ?? body.scope);
  if (!(await denyUnlessCanCreateTelecrmCatalog(res, user, ownerScope))) return;
  try {
    const operatingCompanyId = await requireMisoBrand(tenantId, brandRaw(req));
    const created = await createMisoMessagePreset({
      tenantId,
      userId: user.userId,
      operatingCompanyId,
      ownerScope,
      label: body.label,
      steps: body.steps,
      sortOrder: body.sortOrder,
    });
    res.status(201).json(created);
  } catch (error) {
    if (sendMisoRouteError(res, error)) return;
    throw error;
  }
});

router.patch('/:id', requireStaffPermission('crm.view', 'crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const user = actor(req);
  const body = req.body as {
    label?: unknown;
    steps?: unknown;
    sortOrder?: unknown;
    isActive?: boolean;
    ownerScope?: string;
  };
  try {
    const operatingCompanyId = await requireMisoBrand(tenantId, brandRaw(req));
    const id = routeParam(req.params.id);
    const existing = await findMisoPresetInBrand(tenantId, operatingCompanyId, id);
    if (!existing) {
      res.status(404).json({ error: '문구를 찾을 수 없어요.' });
      return;
    }
    if (!(await denyUnlessCanMutateTelecrmCategory(res, user, existing))) return;
    const ownerScope =
      body.ownerScope === 'shared' || body.ownerScope === 'personal' ? body.ownerScope : undefined;
    if (ownerScope) {
      const nextOwner = ownerScope === 'personal' ? user.userId : null;
      if (nextOwner !== existing.ownerUserId) {
        if (!(await denyUnlessCanCreateTelecrmCatalog(res, user, ownerScope))) return;
      }
    }
    res.json(
      await updateMisoMessagePreset({
        tenantId,
        operatingCompanyId,
        userId: user.userId,
        id,
        label: body.label,
        steps: body.steps,
        sortOrder: body.sortOrder,
        isActive: body.isActive,
        ownerScope,
      }),
    );
  } catch (error) {
    if (sendMisoRouteError(res, error)) return;
    throw error;
  }
});

router.delete('/:id', requireStaffPermission('crm.view', 'crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const user = actor(req);
  try {
    const operatingCompanyId = await requireMisoBrand(tenantId, brandRaw(req));
    const id = routeParam(req.params.id);
    const existing = await findMisoPresetInBrand(tenantId, operatingCompanyId, id);
    if (!existing) {
      res.status(404).json({ error: '문구를 찾을 수 없어요.' });
      return;
    }
    if (!(await denyUnlessCanMutateTelecrmCategory(res, user, existing))) return;
    const password = (req.body as { password?: unknown }).password;
    if (!(await requireTelecrmActorPassword(res, user.userId, tenantId, password))) return;
    await deleteMisoMessagePreset(tenantId, operatingCompanyId, id);
    res.json({ ok: true });
  } catch (error) {
    if (sendMisoRouteError(res, error)) return;
    throw error;
  }
});

export const telecrmMisoMessagePresetsRouter = router;

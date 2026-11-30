import { Router, type Request } from 'express';
import { authMiddleware, type AuthPayload } from '../auth/auth.middleware.js';
import { requireStaffPermission, staffMarketerRoleOnly } from '../auth/marketerPermission.middleware.js';
import { requireTelecrmTenant } from './telecrm.helpers.js';
import { sendMisoRouteError } from './misoRouteError.js';
import { requireMisoBrand } from './telecrmMisoMessagePresets.service.js';
import {
  claimMisoAutoMessage,
  listMisoSentChatIds,
  parseMisoChatIdList,
  recordMisoAutoMessage,
} from './telecrmMisoAutoMessageLog.service.js';

const router = Router();
router.use(authMiddleware, staffMarketerRoleOnly);

function actorId(req: unknown): string {
  return (req as { user: AuthPayload }).user.userId;
}

function brandRaw(req: Request): unknown {
  const fromQuery = req.query.operatingCompanyId;
  if (typeof fromQuery === 'string' && fromQuery.trim()) return fromQuery;
  return (req.body as { operatingCompanyId?: unknown } | undefined)?.operatingCompanyId;
}

router.get('/', requireStaffPermission('crm.view', 'crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  try {
    const operatingCompanyId = await requireMisoBrand(tenantId, req.query.operatingCompanyId);
    const chatIds = parseMisoChatIdList(req.query.chatIds);
    res.json(await listMisoSentChatIds(tenantId, operatingCompanyId, chatIds));
  } catch (error) {
    if (sendMisoRouteError(res, error)) return;
    throw error;
  }
});

router.post('/claim', requireStaffPermission('crm.view', 'crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const body = req.body as { operatingCompanyId?: unknown; chatId?: unknown };
  try {
    const operatingCompanyId = await requireMisoBrand(tenantId, brandRaw(req));
    res.json(
      await claimMisoAutoMessage({
        tenantId,
        userId: actorId(req),
        operatingCompanyId,
        chatId: body.chatId,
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
  const body = req.body as {
    operatingCompanyId?: unknown;
    chatId?: unknown;
    title?: unknown;
    serviceSummary?: unknown;
    presetId?: unknown;
    result?: unknown;
    error?: unknown;
  };
  try {
    const operatingCompanyId = await requireMisoBrand(tenantId, brandRaw(req));
    const entry = await recordMisoAutoMessage({
      tenantId,
      userId: actorId(req),
      operatingCompanyId,
      chatId: body.chatId,
      title: body.title,
      serviceSummary: body.serviceSummary,
      presetId: body.presetId,
      result: body.result,
      error: body.error,
    });
    res.status(201).json(entry);
  } catch (error) {
    if (sendMisoRouteError(res, error)) return;
    throw error;
  }
});

export const telecrmMisoAutoMessageLogRouter = router;

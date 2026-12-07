import { Router } from 'express';
import { authMiddleware } from '../auth/auth.middleware.js';
import type { AuthPayload } from '../auth/auth.middleware.js';
import { requireStaffPermission, staffMarketerRoleOnly } from '../auth/marketerPermission.middleware.js';
import { requireTelecrmTenant, requireTelecrmTenantAsync } from './telecrm.helpers.js';
import {
  createTelecrmCallSession,
  getTelecrmCallSessionSummary,
  getTelecrmCallSessionTeamSummary,
  listTelecrmCallSessions,
  parseCreateTelecrmCallSessionBody,
  parseSyncTelecrmCallSessionBody,
  serializeCallSessionRow,
  syncTelecrmCallSession,
} from './telecrmCallSession.service.js';
import { TELECRM_CONNECTED_MIN_SEC } from './telecrmCallSession.constants.js';
import { getTelecrmAppManifest, getTelecrmAppMinVersionName } from './telecrmAppManifest.js';
import {
  countTelecrmMobileDispatchPending,
  drainTelecrmMobileDispatchQueue,
  enqueueTelecrmMobileDispatch,
  parseTelecrmMobileDispatchBody,
} from './telecrmMobileDispatch.service.js';
import { countTelecrmAppsInTenant } from '../realtime/realtimeHub.js';
import { notifyTelecrmMobileIncomingRing } from './telecrmMobileIncoming.service.js';
import { notifyTelecrmMobileOpenFollowup } from './telecrmMobileOpenFollowup.service.js';
import { resolveTelecrmOrderFormLink } from './telecrmOrderLink.service.js';
import { loadTelecrmCustomerLinks } from './telecrmCustomerLinks.service.js';
import { telecrmPublicLinkOrigin } from './telecrmCustomerLinks.logic.js';
import { getTelecrmWorkdeskStats } from './telecrmWorkdeskStats.service.js';
import { listTelecrmContactTimeline } from './telecrmContactTimeline.service.js';
import { userHasStaffAdminAccess } from '../auth/staffAdminAccess.service.js';
import type { TelecrmCallSessionStatus } from './telecrmCallSession.constants.js';

const router = Router();
router.use(authMiddleware, staffMarketerRoleOnly);

/** Android 내부 앱 — 기능 플래그·최소 버전 (Play 심사 전 사무실 sideload용) */
router.get('/mobile-config', requireStaffPermission('crm.view', 'crm.settings'), async (req, res) => {
  const host = req.get('host') ?? '';
  const origin = `${req.protocol}://${host}`;
  const railwayEnv = (process.env.RAILWAY_ENVIRONMENT ?? '').trim().toLowerCase();
  const serverLabel =
    railwayEnv === 'staging' || host.includes('staging') || host.includes('railway.app')
      ? 'staging'
      : 'production';
  const appManifest = getTelecrmAppManifest();
  res.json({
    minAppVersion: getTelecrmAppMinVersionName(),
    minVersionCode: appManifest.minVersionCode,
    latestVersionCode: appManifest.latestVersionCode,
    latestVersionName: appManifest.latestVersionName,
    distribution: 'internal',
    serverOrigin: origin,
    serverLabel,
    features: {
      callSessions: true,
      smsDispatch: true,
      callRecording: false,
      pushNotifications: false,
      connectedMinSec: TELECRM_CONNECTED_MIN_SEC,
    },
  });
});

/** SIM 수신 벨 — 동일 마케터 PC CRM에 고객 lookup 실시간 반영 */
router.post('/mobile-incoming-ring', async (req, res) => {
  const tenantId = await requireTelecrmTenantAsync(req, res);
  if (!tenantId) return;
  const user = (req as unknown as { user: AuthPayload }).user;
  const phone = typeof req.body?.phone === 'string' ? req.body.phone : '';
  if (phone.replace(/\D/g, '').length < 4) {
    res.status(400).json({ error: '전화번호(4자 이상)가 필요합니다.' });
    return;
  }
  try {
    const { wsDelivered, skipped } = await notifyTelecrmMobileIncomingRing(tenantId, user, phone);
    res.status(201).json({ ok: true, wsDelivered, skipped: skipped ?? false });
  } catch (e) {
    console.error('[telecrm/mobile-incoming-ring]', e);
    res.status(500).json({ error: '수신 알림 처리에 실패했습니다.' });
  }
});

/** 앱 업무에서 이 부재·보류 고객에게 전화 — 같은 마케터 PC CRM 이 고객과 채팅방을 연다 */
router.post('/mobile-open-followup', requireStaffPermission('followup.view'), async (req, res) => {
  const tenantId = await requireTelecrmTenantAsync(req, res);
  if (!tenantId) return;
  const user = (req as unknown as { user: AuthPayload }).user;
  const followupId = typeof req.body?.followupId === 'string' ? req.body.followupId.trim() : '';
  if (!followupId) {
    res.status(400).json({ error: 'followupId가 필요합니다.' });
    return;
  }
  try {
    const result = await notifyTelecrmMobileOpenFollowup(tenantId, user.userId, followupId);
    if ('error' in result) {
      res.status(404).json({ error: '항목을 찾을 수 없습니다.' });
      return;
    }
    res.json({ ok: true, wsDelivered: result.wsDelivered });
  } catch (e) {
    console.error('[telecrm/mobile-open-followup]', e);
    res.status(500).json({ error: 'PC CRM 열기 알림에 실패했습니다.' });
  }
});

/** PC CRM → 동일 마케터 휴대폰 앱 (통화·문자 큐) */
router.post('/mobile-dispatch', requireStaffPermission('crm.view', 'crm.settings'), async (req, res) => {
  const tenantId = await requireTelecrmTenantAsync(req, res);
  if (!tenantId) return;
  const user = (req as unknown as { user: AuthPayload }).user;
  const parsed = parseTelecrmMobileDispatchBody(req.body);
  if ('error' in parsed) {
    res.status(400).json({ error: parsed.error });
    return;
  }
  const { item, wsDelivered, queued, broadcastToTenant, telecrmAppsConnected } =
    await enqueueTelecrmMobileDispatch(
    tenantId,
    user.userId,
    user.role ?? 'MARKETER',
    parsed,
  );
  res.status(201).json({
    ok: true,
    id: item.id,
    action: item.action,
    wsDelivered,
    queued,
    broadcastToTenant,
    telecrmAppsConnected,
  });
});

/** 앱 재개·WS 누락·ADMIN PC 통화 시 대기 중 dispatch 소비 */
router.get('/mobile-dispatch/pending', async (req, res) => {
  const tenantId = await requireTelecrmTenantAsync(req, res);
  if (!tenantId) return;
  const user = (req as unknown as { user: AuthPayload }).user;
  const items = await drainTelecrmMobileDispatchQueue(tenantId, user.userId, user.role ?? 'MARKETER');
  res.json({ items });
});

/** 연결 진단 — PC CRM·앱 서버 일치 확인용 */
router.get('/mobile-dispatch/status', async (req, res) => {
  const tenantId = await requireTelecrmTenantAsync(req, res);
  if (!tenantId) return;
  const user = (req as unknown as { user: AuthPayload }).user;
  const pendingCount = await countTelecrmMobileDispatchPending(
    tenantId,
    user.userId,
    user.role ?? 'MARKETER',
  );
  const host = req.get('host') ?? '';
  res.json({
    userId: user.userId,
    email: user.email ?? null,
    tenantId,
    serverOrigin: `${req.protocol}://${host}`,
    telecrmAppsConnected: countTelecrmAppsInTenant(tenantId),
    pendingCount,
  });
});

/** 접수 발주서 공개 링크 (SMS 치환용) */
router.get('/order-form-link', requireStaffPermission('crm.view', 'crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const inquiryId = typeof req.query.inquiryId === 'string' ? req.query.inquiryId.trim() : '';
  if (!inquiryId) {
    res.status(400).json({ error: 'inquiryId가 필요합니다.' });
    return;
  }
  const origin =
    typeof req.query.origin === 'string' && req.query.origin.trim()
      ? req.query.origin.trim()
      : `${req.protocol}://${req.get('host') ?? ''}`;
  const url = await resolveTelecrmOrderFormLink(tenantId, inquiryId, origin);
  if (!url) {
    res.status(404).json({ error: '연결된 발주서 링크가 없습니다.' });
    return;
  }
  res.json({ url });
});

/** 앱 「링크 문자 보내기」 — 발주서·리뷰 페이백·C/S 공개 주소 */
router.get('/customer-links', requireStaffPermission('crm.view', 'crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const inquiryId = typeof req.query.inquiryId === 'string' ? req.query.inquiryId.trim() : '';
  if (!inquiryId) {
    res.status(400).json({ error: 'inquiryId가 필요합니다.' });
    return;
  }
  const explicitOrigin = typeof req.query.origin === 'string' ? req.query.origin : '';
  const origin = telecrmPublicLinkOrigin(explicitOrigin, process.env.PUBLIC_APP_URL);
  const links = await loadTelecrmCustomerLinks(tenantId, inquiryId, origin);
  if (!links) {
    res.status(404).json({ error: '접수를 찾을 수 없습니다.' });
    return;
  }
  res.json(links);
});

router.post('/call-sessions', requireStaffPermission('crm.view', 'crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const user = (req as unknown as { user: AuthPayload }).user;
  const parsed = parseCreateTelecrmCallSessionBody(req.body);
  if ('error' in parsed) {
    res.status(400).json({ error: parsed.error });
    return;
  }
  try {
    const row = await createTelecrmCallSession(tenantId, user.userId, parsed);
    res.status(201).json(serializeCallSessionRow(row));
  } catch (e) {
    if (e instanceof Error && e.message === 'INQUIRY_NOT_FOUND') {
      res.status(404).json({ error: '접수를 찾을 수 없습니다.' });
      return;
    }
    throw e;
  }
});

router.post('/call-sessions/sync', requireStaffPermission('crm.view', 'crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const user = (req as unknown as { user: AuthPayload }).user;
  const parsed = parseSyncTelecrmCallSessionBody(req.body);
  if ('error' in parsed) {
    res.status(400).json({ error: parsed.error });
    return;
  }
  try {
    const row = await syncTelecrmCallSession(tenantId, user.userId, parsed);
    res.json(serializeCallSessionRow(row));
  } catch (e) {
    if (e instanceof Error && e.message === 'INQUIRY_NOT_FOUND') {
      res.status(404).json({ error: '접수를 찾을 수 없습니다.' });
      return;
    }
    throw e;
  }
});

function parseYmdQuery(raw: unknown, fallback: string): string {
  return typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.trim()) ? raw.trim() : fallback;
}

function kstTodayYmd(): string {
  return new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

router.get('/call-sessions/team-summary', requireStaffPermission('crm.view', 'crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const user = (req as unknown as { user: AuthPayload }).user;
  if (!(await userHasStaffAdminAccess(user))) {
    res.status(403).json({ error: '관리자 권한이 필요합니다.' });
    return;
  }
  const today = kstTodayYmd();
  const from = parseYmdQuery(req.query.from, today);
  const to = parseYmdQuery(req.query.to, from);
  const summary = await getTelecrmCallSessionTeamSummary(tenantId, from, to);
  res.json(summary);
});

router.get('/call-sessions', requireStaffPermission('crm.view', 'crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const user = (req as unknown as { user: AuthPayload }).user;
  const today = kstTodayYmd();
  const from = parseYmdQuery(req.query.from, today);
  const to = parseYmdQuery(req.query.to, from);
  const limitRaw = typeof req.query.limit === 'string' ? Number.parseInt(req.query.limit, 10) : 30;
  const offsetRaw = typeof req.query.offset === 'string' ? Number.parseInt(req.query.offset, 10) : 0;
  const limit = Number.isFinite(limitRaw) ? Math.min(100, Math.max(1, limitRaw)) : 30;
  const offset = Number.isFinite(offsetRaw) ? Math.max(0, offsetRaw) : 0;
  const statusRaw = typeof req.query.status === 'string' ? req.query.status.trim().toUpperCase() : '';
  const status =
    statusRaw === 'CONNECTED' || statusRaw === 'NO_ANSWER' || statusRaw === 'DIAL_ATTEMPT'
      ? (statusRaw as TelecrmCallSessionStatus)
      : undefined;
  const phone =
    typeof req.query.phone === 'string' && req.query.phone.trim() ? req.query.phone.trim() : undefined;
  const targetUserId =
    typeof req.query.userId === 'string' && req.query.userId.trim() ? req.query.userId.trim() : user.userId;
  if (targetUserId !== user.userId) {
    if (!(await userHasStaffAdminAccess(user))) {
      res.status(403).json({ error: '관리자 권한이 필요합니다.' });
      return;
    }
  }
  const result = await listTelecrmCallSessions(tenantId, {
    userId: targetUserId,
    fromYmd: from,
    toYmd: to,
    status,
    phone,
    limit,
    offset,
    includeUser: targetUserId !== user.userId,
  });
  res.json(result);
});

router.get('/workdesk-stats', requireStaffPermission('crm.view', 'crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const user = (req as unknown as { user: AuthPayload }).user;
  const day =
    typeof req.query.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.day.trim())
      ? req.query.day.trim()
      : new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const stats = await getTelecrmWorkdeskStats(tenantId, user.userId, day);
  res.json(stats);
});

router.get('/call-sessions/summary', requireStaffPermission('crm.view', 'crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const user = (req as unknown as { user: AuthPayload }).user;
  const day =
    typeof req.query.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.day.trim())
      ? req.query.day.trim()
      : new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const summary = await getTelecrmCallSessionSummary(tenantId, user.userId, day);
  res.json(summary);
});

/** 연락처 기준 상담사 접촉 이력(테넌트 전체 · 닉네임·호칭·지역) */
router.get('/contact-timeline', requireStaffPermission('crm.view', 'crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const customerName = typeof req.query.customerName === 'string' ? req.query.customerName : '';
  const nickname = typeof req.query.nickname === 'string' ? req.query.nickname : '';
  const region = typeof req.query.region === 'string' ? req.query.region : '';
  const address = typeof req.query.address === 'string' ? req.query.address : '';
  const phone = typeof req.query.phone === 'string' ? req.query.phone : '';
  const phone2 = typeof req.query.phone2 === 'string' ? req.query.phone2 : '';
  const operatingCompanyId =
    typeof req.query.operatingCompanyId === 'string' && req.query.operatingCompanyId.trim()
      ? req.query.operatingCompanyId.trim()
      : null;
  const limitRaw = typeof req.query.limit === 'string' ? Number(req.query.limit) : 50;
  const limit = Number.isFinite(limitRaw) ? Math.min(80, Math.max(1, Math.floor(limitRaw))) : 50;
  const result = await listTelecrmContactTimeline(
    tenantId,
    { customerName, nickname, region, address, phone, phone2, operatingCompanyId },
    limit,
  );
  res.json(result);
});

export const telecrmMobileRouter = router;

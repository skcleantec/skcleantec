import { Router } from 'express';
import { authMiddleware, type AuthPayload } from '../auth/auth.middleware.js';
import { requireStaffPermission, staffMarketerRoleOnly } from '../auth/marketerPermission.middleware.js';
import { requireCrmWorkOperatingCompanyId, requireTelecrmTenant } from './telecrm.helpers.js';
import {
  chatConsultKey,
  getChatConsultDone,
  parseChatPlatform,
  setChatConsultDone,
} from './telecrmChatConsultDone.service.js';

/** 숨고·미소 채팅방 위 「상담완료」 단추 (PC 확장·마케터 앱) */
const router = Router();
router.use(authMiddleware, staffMarketerRoleOnly);

router.get('/', requireStaffPermission('crm.view', 'crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const operatingCompanyId = await requireCrmWorkOperatingCompanyId(req, res);
  if (!operatingCompanyId) return;
  const platform = parseChatPlatform(req.query.platform);
  const key = platform
    ? chatConsultKey(platform, String(req.query.chatId ?? ''), String(req.query.nickname ?? ''))
    : null;
  if (!platform || !key) {
    res.json({ done: false });
    return;
  }
  res.json({ done: await getChatConsultDone({ tenantId, operatingCompanyId, platform, key }) });
});

router.post('/', requireStaffPermission('followup.edit', 'crm.view', 'crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const operatingCompanyId = await requireCrmWorkOperatingCompanyId(req, res);
  if (!operatingCompanyId) return;
  const user = (req as unknown as { user: AuthPayload }).user;
  const body = (req.body ?? {}) as Record<string, unknown>;
  const platform = parseChatPlatform(body.platform);
  if (!platform) {
    res.status(400).json({ error: '숨고·미소 중 어디 채팅방인지 알 수 없어요.' });
    return;
  }
  const key = chatConsultKey(
    platform,
    typeof body.chatId === 'string' ? body.chatId : String(body.chatId ?? ''),
    typeof body.nickname === 'string' ? body.nickname : '',
  );
  if (!key) {
    res.status(400).json({
      error: platform === 'soomgo' ? '고객 닉네임을 읽지 못했어요. 채팅방을 연 뒤 다시 눌러 주세요.' : '미소 고객 번호를 읽지 못했어요.',
    });
    return;
  }
  try {
    const result = await setChatConsultDone({
      tenantId,
      operatingCompanyId,
      actorUserId: user.userId,
      platform,
      key,
      customerName: typeof body.customerName === 'string' ? body.customerName : null,
      undo: body.undo === true,
    });
    res.json({ ok: true, ...result });
  } catch (e) {
    console.error('[telecrm/chat-consult-done] failed', e instanceof Error ? e.message : e);
    res.status(500).json({ error: '상담완료로 바꾸지 못했어요.' });
  }
});

export const telecrmChatConsultDoneRouter = router;

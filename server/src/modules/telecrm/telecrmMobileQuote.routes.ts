/** 마케터 앱 숨고·미소 채팅방 「견적보내기」 — /api/crm/mobile-quote */
import { Router } from 'express';
import { authMiddleware, type AuthPayload } from '../auth/auth.middleware.js';
import { requireStaffPermission, staffMarketerRoleOnly } from '../auth/marketerPermission.middleware.js';
import { prisma } from '../../lib/prisma.js';
import { requireCrmWorkOperatingCompanyId, requireTelecrmTenant } from './telecrm.helpers.js';
import { parseTelecrmConsultationQuotePayload } from './telecrmConsultationQuote.service.js';
import { parseMobileQuotePyeong } from './telecrmMobileQuote.logic.js';
import { findLastSentQuoteForChat, prepareMobileQuote, recordMobileQuoteSent } from './telecrmMobileQuote.service.js';

const router = Router();
router.use(authMiddleware, staffMarketerRoleOnly);

const num = (v: unknown) => (v == null || v === '' ? null : Number.isFinite(Number(v)) ? Math.round(Number(v)) : null);
const str = (v: unknown, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : null);

/** 평수(와 구조) → AI 견적 금액 + 「견적보내기」 서식을 채운 글 */
router.post('/prepare', requireStaffPermission('crm.view', 'crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const operatingCompanyId = await requireCrmWorkOperatingCompanyId(req, res);
  if (!operatingCompanyId) return;
  const b = (req.body ?? {}) as Record<string, unknown>;
  const pyeong = parseMobileQuotePyeong(b.pyeong);
  if (pyeong == null) {
    res.status(400).json({ error: '평수를 넣어 주세요.' });
    return;
  }
  const user = (req as unknown as { user: AuthPayload }).user;
  const me = await prisma.user.findUnique({ where: { id: user.userId }, select: { name: true } }).catch(() => null);
  // 이 고객에게 마지막으로 보낸 견적 — 평수가 같으면 그 금액으로 맞춘다(PC 처럼 한 번 준 견적은 고정). useLast=false 면 AI 견적
  const lastPlatform = b.platform === 'miso' ? 'miso' : b.platform === 'soomgo' ? 'soomgo' : null;
  const lastChatId = String(b.chatId ?? '').replace(/\D/g, '');
  const lastSent =
    lastPlatform && lastChatId.length >= 3
      ? await findLastSentQuoteForChat(tenantId, operatingCompanyId, {
          platform: lastPlatform,
          chatId: lastChatId,
          nickname: str(b.nickname, 64),
          phone: str(b.phone, 32),
        }).catch(() => null)
      : null;
  const manualWon = num(b.amountWon);
  const samePyeong = lastSent?.pyeong == null || parseMobileQuotePyeong(lastSent.pyeong) === pyeong;
  const useLast = !manualWon && b.useLast !== false && lastSent?.totalWon && samePyeong ? lastSent.totalWon : null;
  try {
    const result = await prepareMobileQuote(tenantId, operatingCompanyId, {
      amountWon: manualWon && manualWon > 0 ? manualWon : useLast,
      amountSource: manualWon && manualWon > 0 ? 'manual' : useLast ? 'last' : null,
      pyeong,
      propertyType: str(b.propertyType, 64),
      isOneRoom: b.isOneRoom === true,
      roomCount: num(b.roomCount),
      bathroomCount: num(b.bathroomCount),
      balconyCount: num(b.balconyCount),
      oneRoomLoft: b.oneRoomLoft === true ? true : b.oneRoomLoft === false ? false : null,
      memoText: str(b.memoText, 4000),
      address: str(b.address, 300),
      customerName: str(b.customerName, 64),
      nickname: str(b.nickname, 64),
      marketerName: me?.name ?? null,
    });
    res.json({ ...result, pyeong, operatingCompanyId, lastSent });
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : '견적을 계산하지 못했어요.' });
  }
});

/** 고객에게 보낸 뒤 — PC 「견적보내기」처럼 보낸 견적 기록 */
router.post('/sent', requireStaffPermission('crm.view', 'crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const operatingCompanyId = await requireCrmWorkOperatingCompanyId(req, res);
  if (!operatingCompanyId) return;
  const user = (req as unknown as { user: AuthPayload }).user;
  const b = (req.body ?? {}) as Record<string, unknown>;
  const platform = b.platform === 'miso' ? 'miso' : b.platform === 'soomgo' ? 'soomgo' : null;
  const chatId = String(b.chatId ?? '').replace(/\D/g, '');
  if (!platform || chatId.length < 3) {
    res.status(400).json({ error: '채팅방을 확인하지 못했어요.' });
    return;
  }
  const payload = parseTelecrmConsultationQuotePayload(b.payload);
  if (!payload) {
    res.status(400).json({ error: '기록할 견적 내용이 없어요.' });
    return;
  }
  try {
    const quote = await recordMobileQuoteSent(tenantId, operatingCompanyId, user.userId, {
      platform,
      chatId,
      nickname: str(b.nickname, 64),
      phone: str(b.phone, 32),
      payload,
      structure: {
        propertyType: str(b.propertyType, 64),
        isOneRoom: b.isOneRoom === true,
        roomCount: num(b.roomCount),
        bathroomCount: num(b.bathroomCount),
        balconyCount: num(b.balconyCount),
      },
    });
    res.status(201).json({ quote });
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : '보낸 견적을 기록하지 못했어요.' });
  }
});

export const telecrmMobileQuoteRouter = router;

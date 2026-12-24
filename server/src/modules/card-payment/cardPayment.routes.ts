import { Router, type Request } from 'express';
import multer from 'multer';
import type { CardPaymentStatus } from '@prisma/client';
import { CARD_PAYMENT_MODULE_ID, CARD_PAYMENT_STATUSES } from './cardPayment.constants.js';
import { requireTenantAuth, type TenantScopedRequest } from '../tenants/tenant.middleware.js';
import { requireFeature } from '../tenants/requireTenantFeature.js';
import { requireTenantIdFromAuth } from '../tenants/tenantScope.helpers.js';
import type { AuthPayload } from '../auth/auth.middleware.js';
import { createdAtRangeFromQuery } from '../inquiries/inquiryListDateRange.js';
import { getCredentialBundle, getCredentialPublic } from './cardPaymentCredential.service.js';
import {
  getOrPrefillOnboarding,
  markTenantContractMailed,
  saveOnboardingDraft,
  saveTenantBusinessCard,
  saveTenantRegistrationImage,
  submitOnboarding,
} from './cardPaymentOnboarding.service.js';
import { notifyPgApplicationSubmitted, notifyPgContractSubmitted } from './pgApplicationNotify.service.js';
import { getTenantPgContract, submitTenantPgContract, uploadPgContractImage } from './pgMerchantContract.service.js';
import {
  confirmCustomerLink,
  confirmKeyin,
  createCardPaymentIntent,
  loadInquiryForCardPayment,
  quoteCardPayment,
} from './cardPaymentIntent.service.js';
import { startPaysisWindow } from './cardPaymentWindow.service.js';
import { listCardPayments } from './cardPaymentList.service.js';
import { defaultCardPaymentAmountWon } from './cardPaymentFee.js';
import { loadCardPaymentCustomerCopy } from './cardPaymentCustomerCopy.js';
import { prisma } from '../../lib/prisma.js';
import { readSellerCenterLogin } from './cardPaymentSellerCenter.service.js';
import { cancelCustomerLinkPayment } from './cardPaymentCancel.service.js';
import { requestCardPaymentCancel } from './platformTenantPayHistory.service.js';
import { deleteOpenCardPayment } from './cardPaymentDelete.service.js';
import { userHasStaffAdminAccess } from '../auth/staffAdminAccess.service.js';
const router = Router();
const registrationUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 },
});

router.use(requireTenantAuth, requireFeature(CARD_PAYMENT_MODULE_ID));

function scoped(req: Request): TenantScopedRequest {
  return req as TenantScopedRequest;
}

async function canUseInquiry(tenantId: string, user: AuthPayload, inquiryId: string) {
  if (user.role === 'ADMIN' || user.role === 'MARKETER') return true;
  const assigned = await prisma.assignment.findFirst({
    where: { tenantId, inquiryId, teamLeaderId: user.userId },
    select: { id: true },
  });
  return Boolean(assigned);
}

router.get('/quote', async (req, res) => {
  const tenantId = await requireTenantIdFromAuth(res, scoped(req).user);
  if (!tenantId) return;
  const amountWon = Math.round(Number(req.query.amount) || 0);
  const quote = await quoteCardPayment(amountWon, tenantId);
  res.json(quote);
});

router.get('/inquiry/:inquiryId/prefill', async (req, res) => {
  const user = scoped(req).user;
  const tenantId = await requireTenantIdFromAuth(res, user);
  if (!tenantId) return;
  const inquiry = await loadInquiryForCardPayment(tenantId, String(req.params.inquiryId));
  if (!inquiry) {
    res.status(404).json({ error: '접수를 찾을 수 없습니다.' });
    return;
  }
  const ok = await canUseInquiry(tenantId, user, inquiry.id);
  if (!ok) {
    res.status(403).json({ error: '이 접수의 카드결재 권한이 없습니다.' });
    return;
  }
  const amountWon = defaultCardPaymentAmountWon(inquiry);
  const quote = await quoteCardPayment(amountWon, tenantId);
  const pg = await getCredentialBundle(tenantId);
  const copy = await loadCardPaymentCustomerCopy(tenantId, inquiry.id);
  res.json({
    inquiryId: inquiry.id,
    inquiryNumber: inquiry.inquiryNumber,
    customerName: inquiry.customerName,
    customerPhone: inquiry.customerPhone,
    companyName: copy?.companyName ?? '',
    includeCompanyName: copy?.includeCompanyName ?? false,
    serviceWord: copy?.serviceWord ?? '청소',
    cleaningWon: copy?.cleaningWon ?? 0,
    depositWon: copy?.depositWon ?? 0,
    balanceWon: copy?.balanceWon ?? 0,
    extraWorkWon: copy?.extraWorkWon ?? 0,
    amountWon,
    quote,
    pgConnected: pg.keyin.connected || pg.link.connected,
    keyinConnected: pg.keyin.connected,
    linkConnected: pg.link.connected,
  });
});

router.get('/pg', async (req, res) => {
  const user = scoped(req).user;
  const tenantId = await requireTenantIdFromAuth(res, user);
  if (!tenantId) return;
  const [onboarding, credential, credentials] = await Promise.all([
    getOrPrefillOnboarding(tenantId),
    getCredentialPublic(tenantId),
    getCredentialBundle(tenantId),
  ]);
  const reveal = await userHasStaffAdminAccess(user);
  const sellerCenter = reveal ? await readSellerCenterLogin(tenantId) : null;
  res.json({
    onboarding,
    credential,
    credentials: reveal ? credentials : { keyin: { connected: credentials.keyin.connected }, link: { connected: credentials.link.connected } },
    sellerCenter,
  });
});

router.get('/pg/contract', async (req, res) => {
  const tenantId = await requireTenantIdFromAuth(res, scoped(req).user);
  if (!tenantId) return;
  if (!(await userHasStaffAdminAccess(scoped(req).user))) {
    res.status(403).json({ error: '전자계약은 관리자만 작성합니다.' });
    return;
  }
  res.json(await getTenantPgContract(tenantId));
});

router.post('/pg/contract', async (req, res) => {
  const tenantId = await requireTenantIdFromAuth(res, scoped(req).user);
  if (!tenantId) return;
  if (!(await userHasStaffAdminAccess(scoped(req).user))) {
    res.status(403).json({ error: '전자계약은 관리자만 작성합니다.' });
    return;
  }
  const signerFields =
    req.body?.signerFields && typeof req.body.signerFields === 'object' && !Array.isArray(req.body.signerFields)
      ? (req.body.signerFields as Record<string, unknown>)
      : {};
  try {
    const saved = await submitTenantPgContract(tenantId, {
      signerFields,
      signatureUrl: typeof req.body?.signatureUrl === 'string' ? req.body.signatureUrl : '',
      agree: req.body?.agree === true,
    });
    void notifyPgContractSubmitted({
      tenantId,
      contractNo: saved.contractNo ?? null,
      signedAt: saved.signedAt,
    }).catch((err) => console.error('[pg-contract notify]', err));
    res.json(saved);
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : '저장하지 못했습니다.' });
  }
});

router.post('/pg/contract/upload', registrationUpload.single('file'), async (req, res) => {
  const tenantId = await requireTenantIdFromAuth(res, scoped(req).user);
  if (!tenantId) return;
  if (!(await userHasStaffAdminAccess(scoped(req).user))) {
    res.status(403).json({ error: '전자계약은 관리자만 작성합니다.' });
    return;
  }
  const file = req.file;
  if (!file) {
    res.status(400).json({ error: '그림 파일을 올려 주세요.' });
    return;
  }
  try {
    res.json(await uploadPgContractImage(tenantId, file.buffer, file.mimetype));
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : '올리지 못했습니다.' });
  }
});

router.post('/pg/contract/mailed', async (req, res) => {
  const tenantId = await requireTenantIdFromAuth(res, scoped(req).user);
  if (!tenantId) return;
  if (!(await userHasStaffAdminAccess(scoped(req).user))) {
    res.status(403).json({ error: '우편 발송은 관리자만 표시할 수 있습니다.' });
    return;
  }
  try {
    res.json(await markTenantContractMailed(tenantId));
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : '우편 발송을 표시하지 못했습니다.' });
  }
});

router.put('/pg/onboarding', async (req, res) => {
  const tenantId = await requireTenantIdFromAuth(res, scoped(req).user);
  if (!tenantId) return;
  if (!(await userHasStaffAdminAccess(scoped(req).user))) {
    res.status(403).json({ error: 'PG 연동은 관리자만 저장할 수 있습니다.' });
    return;
  }
  const row = await saveOnboardingDraft(tenantId, req.body ?? {});
  res.json(row);
});

router.post('/pg/onboarding/business-registration', registrationUpload.single('file'), async (req, res) => {
  const tenantId = await requireTenantIdFromAuth(res, scoped(req).user);
  if (!tenantId) return;
  if (!(await userHasStaffAdminAccess(scoped(req).user))) {
    res.status(403).json({ error: '사업자등록증은 관리자만 올릴 수 있습니다.' });
    return;
  }
  const file = req.file;
  if (!file?.buffer?.length) {
    res.status(400).json({ error: '사업자등록증 이미지를 선택해 주세요.' });
    return;
  }
  try {
    const saved = await saveTenantRegistrationImage(tenantId, file.buffer, file.mimetype);
    res.json(saved);
  } catch (e) {
    const message =
      e instanceof Error && e.message === 'business_registration_image_invalid_type'
        ? 'jpg, png, webp, gif 이미지만 업로드할 수 있습니다.'
        : e instanceof Error && e.message === 'cloudinary_not_configured'
          ? '이미지 업로드 설정이 되어 있지 않습니다. 잠시 후 다시 시도해 주세요.'
          : '사업자등록증을 올리지 못했습니다.';
    res.status(400).json({ error: message });
  }
});

router.post('/pg/onboarding/business-card', registrationUpload.single('file'), async (req, res) => {
  const tenantId = await requireTenantIdFromAuth(res, scoped(req).user);
  if (!tenantId) return;
  if (!(await userHasStaffAdminAccess(scoped(req).user))) {
    res.status(403).json({ error: '명함은 관리자만 올릴 수 있습니다.' });
    return;
  }
  const file = req.file;
  if (!file?.buffer?.length) {
    res.status(400).json({ error: '명함 이미지를 선택해 주세요.' });
    return;
  }
  try {
    const saved = await saveTenantBusinessCard(tenantId, file.buffer, file.mimetype);
    res.json(saved);
  } catch (e) {
    const message =
      e instanceof Error && e.message === 'business_registration_image_invalid_type'
        ? 'jpg, png, webp, gif 이미지만 업로드할 수 있습니다.'
        : e instanceof Error && e.message === 'cloudinary_not_configured'
          ? '이미지 업로드 설정이 되어 있지 않습니다. 잠시 후 다시 시도해 주세요.'
          : '명함을 올리지 못했습니다.';
    res.status(400).json({ error: message });
  }
});

router.post('/pg/onboarding/submit', async (req, res) => {
  const tenantId = await requireTenantIdFromAuth(res, scoped(req).user);
  if (!tenantId) return;
  if (!(await userHasStaffAdminAccess(scoped(req).user))) {
    res.status(403).json({ error: 'PG 가입 신청은 관리자만 할 수 있습니다.' });
    return;
  }
  try {
    const row = await submitOnboarding(tenantId, req.body ?? {});
    void notifyPgApplicationSubmitted({
      tenantId,
      businessName: row.businessName,
      businessKind: row.businessKind,
      bizNumber: row.bizNumber,
      representativeName: row.representativeName,
      contactName: row.contactName,
      contactPhone: row.contactPhone,
      contactEmail: row.contactEmail,
      submittedAt: row.submittedAt,
    }).catch((err) => console.error('[pg-application notify]', err));
    res.json(row);
  } catch (e) {
    const message = e instanceof Error ? e.message : '';
    if (
      message.startsWith('사업') ||
      message.startsWith('법인') ||
      message.startsWith('상호') ||
      message.startsWith('필수') ||
      message.startsWith('명함')
    ) {
      res.status(400).json({ error: message });
      return;
    }
    throw e;
  }
});

router.get('/', async (req, res) => {
  const user = scoped(req).user;
  const tenantId = await requireTenantIdFromAuth(res, user);
  if (!tenantId) return;
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 30));
  const offset = Math.max(0, Number(req.query.offset) || 0);
  const statusRaw = typeof req.query.status === 'string' ? req.query.status : '';
  const pendingOnly = statusRaw === 'PENDING';
  const status = CARD_PAYMENT_STATUSES.includes(statusRaw as CardPaymentStatus)
    ? (statusRaw as CardPaymentStatus)
    : undefined;
  const range = createdAtRangeFromQuery({
    datePreset: typeof req.query.datePreset === 'string' ? req.query.datePreset : 'today',
    month: typeof req.query.month === 'string' ? req.query.month : undefined,
    day: typeof req.query.day === 'string' ? req.query.day : undefined,
  });
  // 팀장은 언제나 본인이 만든 결제만 본다 (다른 팀장 결제·플랫폼 원가는 보이지 않게).
  const isTeamLeader = user.role === 'TEAM_LEADER';
  const createdById = isTeamLeader ? user.userId : undefined;
  const result = await listCardPayments({
    tenantId,
    createdById,
    status,
    pendingOnly,
    from: range?.gte,
    to: range?.lte,
    limit,
    offset,
  });
  if (isTeamLeader) {
    res.json({
      total: result.total,
      items: result.items.map((it) => ({
        ...it,
        platformCostBps: 0,
        platformCostWon: 0,
        platformSpreadWon: 0,
      })),
      summary: { ...result.summary, platformCostWon: 0, platformSpreadWon: 0 },
    });
    return;
  }
  res.json(result);
});

router.post('/', async (req, res) => {
  const user = scoped(req).user;
  const tenantId = await requireTenantIdFromAuth(res, user);
  if (!tenantId) return;
  const inquiryId = String(req.body?.inquiryId ?? '');
  const methodRaw = String(req.body?.method ?? 'KEYIN');
  const method =
    methodRaw === 'CUSTOMER_LINK' ? 'CUSTOMER_LINK' : methodRaw === 'PAY_WINDOW' ? 'PAY_WINDOW' : 'KEYIN';
  const payScreen = req.body?.payScreen === 'M' ? 'M' : 'P';
  const amountWon = Math.round(Number(req.body?.amountWon) || 0);
  if (!inquiryId) {
    res.status(400).json({ error: '접수를 선택해 주세요.' });
    return;
  }
  const ok = await canUseInquiry(tenantId, user, inquiryId);
  if (!ok) {
    res.status(403).json({ error: '이 접수의 카드결재 권한이 없습니다.' });
    return;
  }
  const result = await createCardPaymentIntent({
    tenantId,
    userId: user.userId,
    inquiryId,
    amountWon,
    method,
    payScreen,
    goodsName: typeof req.body?.goodsName === 'string' ? req.body.goodsName : null,
  });
  if ('error' in result) {
    res.status(400).json({ error: result.error });
    return;
  }
  res.status(201).json(result);
});

router.post('/:id/window', async (req, res) => {
  const user = scoped(req).user;
  const tenantId = await requireTenantIdFromAuth(res, user);
  if (!tenantId) return;
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  if (body.cardNumber || body.cvc || body.cardCvc || body.expiry || body.cardExpiry || body.cardNo) {
    res.status(400).json({ error: '카드번호는 결제창에서만 입력합니다.' });
    return;
  }
  const result = await startPaysisWindow({
    tenantId,
    paymentId: String(req.params.id),
    payScreen: body.payScreen === 'M' ? 'M' : 'P',
  });
  if ('error' in result) {
    res.status(result.status ?? 400).json({ error: result.error });
    return;
  }
  res.json(result);
});

router.post('/:id/keyin', async (req, res) => {
  const user = scoped(req).user;
  const tenantId = await requireTenantIdFromAuth(res, user);
  if (!tenantId) return;
  const result = await confirmKeyin({
    tenantId,
    userId: user.userId,
    paymentId: String(req.params.id),
    body: req.body,
  });
  if ('error' in result) {
    res.status(result.status ?? 400).json({ error: result.error });
    return;
  }
  res.json(result);
});

router.post('/:id/link', async (req, res) => {
  const user = scoped(req).user;
  const tenantId = await requireTenantIdFromAuth(res, user);
  if (!tenantId) return;
  const result = await confirmCustomerLink({
    tenantId,
    userId: user.userId,
    paymentId: String(req.params.id),
  });
  if ('error' in result) {
    res.status(result.status ?? 400).json({ error: result.error });
    return;
  }
  res.json(result);
});

router.get('/alimtalk/pay-link-ready', async (req, res) => {
  const user = scoped(req).user;
  const tenantId = await requireTenantIdFromAuth(res, user);
  if (!tenantId) return;
  const { getPayLinkAlimtalkReady } = await import('../alimtalk/alimtalkPayLink.service.js');
  res.json(await getPayLinkAlimtalkReady(tenantId));
});

router.get('/:id/status', async (req, res) => {
  const user = scoped(req).user;
  const tenantId = await requireTenantIdFromAuth(res, user);
  if (!tenantId) return;
  const row = await prisma.cardPayment.findFirst({
    where: { id: String(req.params.id), tenantId },
    select: {
      id: true,
      status: true,
      amountWon: true,
      approvalNo: true,
      paidAt: true,
      customerName: true,
      cardLast4: true,
      inquiryId: true,
      goodsName: true,
    },
  });
  if (!row) {
    res.status(404).json({ error: '결제 건을 찾을 수 없습니다.' });
    return;
  }
  const ok = row.inquiryId ? await canUseInquiry(tenantId, user, row.inquiryId) : user.role === 'ADMIN';
  if (!ok && row.inquiryId) {
    res.status(403).json({ error: '이 결제 건을 볼 권한이 없습니다.' });
    return;
  }
  res.json({
    id: row.id,
    status: row.status,
    amountWon: row.amountWon,
    approvalNo: row.approvalNo,
    paidAt: row.paidAt?.toISOString() ?? null,
    customerName: row.customerName,
    cardLast4: row.cardLast4,
    goodsName: row.goodsName,
    waiting: row.status !== 'APPROVED' && row.status !== 'CANCELLED' && row.status !== 'FAILED',
  });
});

router.post('/:id/alimtalk/preview', async (req, res) => {
  const user = scoped(req).user;
  const tenantId = await requireTenantIdFromAuth(res, user);
  if (!tenantId) return;
  const body = req.body as { payTokenOrUrl?: string; toPhone?: string | null };
  const { previewPayLinkAlimtalk } = await import('../alimtalk/alimtalkPayLink.service.js');
  const result = await previewPayLinkAlimtalk({
    tenantId,
    paymentId: String(req.params.id),
    payTokenOrUrl: String(body.payTokenOrUrl ?? ''),
    toPhone: body.toPhone,
  });
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }
  res.json(result);
});

router.post('/:id/alimtalk', async (req, res) => {
  const user = scoped(req).user;
  const tenantId = await requireTenantIdFromAuth(res, user);
  if (!tenantId) return;
  const body = req.body as { payTokenOrUrl?: string; toPhone?: string | null };
  const { triggerAlimtalkPayLink } = await import('../alimtalk/alimtalkPayLink.service.js');
  const result = await triggerAlimtalkPayLink({
    tenantId,
    paymentId: String(req.params.id),
    payTokenOrUrl: String(body.payTokenOrUrl ?? ''),
    toPhone: body.toPhone,
    actorUserId: user.userId,
  });
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }
  res.json({
    ok: true,
    logId: result.logId,
    messageId: result.messageId,
    chargeStatus: result.chargeStatus,
    maskedPhone: result.maskedPhone,
    previewText: result.previewText,
    sentAtIso: result.sentAtIso,
  });
});

router.post('/:id/cancel', async (req, res) => {
  const user = scoped(req).user;
  const tenantId = await requireTenantIdFromAuth(res, user);
  if (!tenantId) return;
  if (!(await userHasStaffAdminAccess(user))) {
    res.status(403).json({ error: '인증결재 취소는 관리자만 할 수 있습니다.' });
    return;
  }
  const actor = await prisma.user.findFirst({
    where: { id: user.userId, tenantId },
    select: { name: true },
  });
  const result = await cancelCustomerLinkPayment({
    tenantId,
    paymentId: String(req.params.id),
    actorName: actor?.name || '관리자',
  });
  if ('error' in result) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  res.json({ ok: true });
});

router.post('/:id/cancel-request', async (req, res) => {
  const user = scoped(req).user;
  const tenantId = await requireTenantIdFromAuth(res, user);
  if (!tenantId) return;
  if (!(await userHasStaffAdminAccess(user))) {
    res.status(403).json({ error: '취소 요청은 관리자만 할 수 있습니다.' });
    return;
  }
  const result = await requestCardPaymentCancel({
    tenantId,
    paymentId: String(req.params.id),
    userId: user.userId,
    reason: String(req.body?.reason ?? ''),
  });
  if ('error' in result) {
    res.status(result.status ?? 400).json({ error: result.error });
    return;
  }
  res.json(result);
});

router.post('/:id/delete', async (req, res) => {
  const user = scoped(req).user;
  const tenantId = await requireTenantIdFromAuth(res, user);
  if (!tenantId) return;
  const body = req.body && typeof req.body === 'object' ? (req.body as { password?: unknown }) : {};
  const password = typeof body.password === 'string' ? body.password : '';
  const result = await deleteOpenCardPayment({
    tenantId,
    userId: user.userId,
    paymentId: String(req.params.id),
    password,
  });
  if ('error' in result) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  res.json({ ok: true });
});

export default router;

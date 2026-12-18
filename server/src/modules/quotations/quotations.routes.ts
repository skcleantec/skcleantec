import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { prisma } from '../../lib/prisma.js';
import { authMiddleware, type AuthPayload } from '../auth/auth.middleware.js';
import { requireStaffPermission, staffMarketerRoleOnly } from '../auth/marketerPermission.middleware.js';
import { getTenantIdFromAuth } from '../tenants/tenant.middleware.js';
import { createdAtRangeFromQuery } from '../inquiries/inquiryListDateRange.js';
import { allocateNextDocumentNumber, ensureDocumentNumberForType } from './quotationNumber.js';
import {
  buildQuotationEmailDefaultsForRow,
  executeQuotationEmailSend,
  resolveQuotationEmailRecipient,
} from './quotationEmailSend.service.js';
import {
  generateAndStoreQuotationPdf,
  getQuotationPdfBuffer,
} from './quotationPdfBuild.service.js';
import {
  getOrCreateQuotationConfig,
  getOrCreateQuotationConfigSafe,
  kstYmdPlusDays,
  serializeQuotationConfig,
} from './quotationConfig.service.js';
import {
  computeLineAmount,
  computeQuotationTotals,
  parseOptionalYmd,
  parseQuotationDocumentType,
  parseQuotationLineInputs,
  quotationInclude,
  serializeQuotation,
  serializeQuotationEmailLog,
  serializeServiceItem,
  verifyActorPassword,
  parseQuotationVatMode,
} from './quotations.service.js';
import { resolveQuotationRecipient } from './quotationRecipient.js';
import { resolveQuotationInquiryId } from './quotationInquiry.service.js';
import {
  listQuotationEditorOperatingCompanies,
  resolveQuotationOperatingCompanyId,
} from './quotationDocumentTitle.service.js';
import { getTenantCompanyProfile } from '../tenants/tenantCompanyProfile.service.js';
import { getTenantConfig } from '../tenants/tenantConfig.service.js';

const router = Router();
router.use(authMiddleware);
router.use(staffMarketerRoleOnly);
router.use(requireStaffPermission('quotation.create', 'quotation.config'));

function requireTenant(req: import('express').Request, res: import('express').Response): string | null {
  const tenantId = getTenantIdFromAuth((req as unknown as { user: AuthPayload }).user);
  if (!tenantId) {
    res.status(403).json({ error: '테넌트 업무 세션이 필요합니다.' });
    return null;
  }
  return tenantId;
}

async function requireActorPassword(
  res: import('express').Response,
  userId: string,
  tenantId: string,
  password: unknown,
): Promise<boolean> {
  const raw = typeof password === 'string' ? password : '';
  if (!raw.trim()) {
    res.status(400).json({ error: '비밀번호를 입력해주세요.' });
    return false;
  }
  const actor = await prisma.user.findFirst({
    where: { id: userId, tenantId },
    select: { passwordHash: true },
  });
  if (!actor) {
    res.status(403).json({ error: '세션이 유효하지 않습니다.' });
    return false;
  }
  const ok = await verifyActorPassword(actor.passwordHash, raw, bcrypt.compare);
  if (!ok) {
    res.status(400).json({ error: '비밀번호가 일치하지 않습니다.' });
    return false;
  }
  return true;
}

/** 견적 서식·기본값 */
router.get('/config', async (req, res) => {
  const tenantId = requireTenant(req, res);
  if (!tenantId) return;
  const config = await getOrCreateQuotationConfig(prisma, tenantId);
  res.json(serializeQuotationConfig(config));
});

router.put('/config', requireStaffPermission('quotation.config'), async (req, res) => {
  const tenantId = requireTenant(req, res);
  if (!tenantId) return;
  const body = req.body as {
    footerNotice?: string | null;
    receiptFooterNotice?: string | null;
    documentTitle?: string | null;
    defaultValidDays?: number | null;
    defaultEmailSubject?: string | null;
    defaultEmailBody?: string | null;
  };
  const existing = await getOrCreateQuotationConfig(prisma, tenantId);
  const patch: import('@prisma/client').Prisma.QuotationConfigUpdateInput = {};
  if (body.receiptFooterNotice !== undefined) {
    patch.receiptFooterNotice =
      typeof body.receiptFooterNotice === 'string' && body.receiptFooterNotice.trim()
        ? body.receiptFooterNotice.trim()
        : null;
  }
  if (body.footerNotice !== undefined) {
    patch.footerNotice =
      typeof body.footerNotice === 'string' && body.footerNotice.trim()
        ? body.footerNotice.trim()
        : null;
  }
  if (body.documentTitle !== undefined) {
    patch.documentTitle =
      typeof body.documentTitle === 'string' && body.documentTitle.trim()
        ? body.documentTitle.trim().slice(0, 40)
        : null;
  }
  if (body.defaultValidDays !== undefined) {
    if (body.defaultValidDays === null) {
      patch.defaultValidDays = null;
    } else if (
      typeof body.defaultValidDays === 'number' &&
      Number.isFinite(body.defaultValidDays)
    ) {
      patch.defaultValidDays = Math.max(0, Math.min(365, Math.round(body.defaultValidDays)));
    }
  }
  if (body.defaultEmailSubject !== undefined) {
    patch.defaultEmailSubject =
      typeof body.defaultEmailSubject === 'string' && body.defaultEmailSubject.trim()
        ? body.defaultEmailSubject.trim().slice(0, 200)
        : null;
  }
  if (body.defaultEmailBody !== undefined) {
    patch.defaultEmailBody =
      typeof body.defaultEmailBody === 'string' && body.defaultEmailBody.trim()
        ? body.defaultEmailBody.trim()
        : null;
  }
  const updated = await prisma.quotationConfig.update({
    where: { id: existing.id },
    data: patch,
  });
  res.json(serializeQuotationConfig(updated));
});

/** 새 견적 작성 화면용 — 카탈로그·기본 유효기간 */
router.get('/editor-defaults', async (req, res) => {
  const tenantId = requireTenant(req, res);
  if (!tenantId) return;
  const tenantProfile = await getTenantCompanyProfile(tenantId);
  const tenantConfig = await getTenantConfig(tenantId);
  const [items, config, operatingCompanies] = await Promise.all([
    prisma.quotationServiceItem.findMany({
      where: { tenantId, isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    }),
    getOrCreateQuotationConfigSafe(prisma, tenantId),
    listQuotationEditorOperatingCompanies(
      prisma,
      tenantId,
      tenantProfile.companyRegistration,
      tenantConfig.smtp,
      tenantProfile.globalSmtpFallbackAvailable,
    ),
  ]);
  const validUntilDefault =
    config.defaultValidDays != null && config.defaultValidDays > 0
      ? kstYmdPlusDays(config.defaultValidDays)
      : null;
  res.json({
    catalog: items.map(serializeServiceItem),
    config: serializeQuotationConfig(config),
    validUntilDefault,
    operatingCompanies,
    tenantCompanyRegistration: tenantProfile.companyRegistration,
    smtp: tenantProfile.smtp,
    globalSmtpFallbackAvailable: tenantProfile.globalSmtpFallbackAvailable,
  });
});

/** 견적 설정 — 서비스 항목 목록 (활성만) */
router.get('/service-items', async (req, res) => {
  const tenantId = requireTenant(req, res);
  if (!tenantId) return;
  const items = await prisma.quotationServiceItem.findMany({
    where: { tenantId, isActive: true },
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
  });
  res.json({ items: items.map(serializeServiceItem) });
});

/** 견적 설정 — 전체 목록 (비활성 포함) */
router.get('/service-items/all', async (req, res) => {
  const tenantId = requireTenant(req, res);
  if (!tenantId) return;
  const items = await prisma.quotationServiceItem.findMany({
    where: { tenantId },
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
  });
  res.json({ items: items.map(serializeServiceItem) });
});

router.post('/service-items', requireStaffPermission('quotation.config'), async (req, res) => {
  const tenantId = requireTenant(req, res);
  if (!tenantId) return;
  const body = req.body as {
    name?: string;
    unitPrice?: number;
    description?: string | null;
    sortOrder?: number;
  };
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!name) {
    res.status(400).json({ error: '서비스명을 입력해주세요.' });
    return;
  }
  const unitPrice =
    typeof body.unitPrice === 'number' && Number.isFinite(body.unitPrice)
      ? Math.max(0, Math.round(body.unitPrice))
      : 0;
  const created = await prisma.quotationServiceItem.create({
    data: {
      tenantId,
      name,
      unitPrice,
      description:
        typeof body.description === 'string' && body.description.trim()
          ? body.description.trim()
          : null,
      sortOrder: typeof body.sortOrder === 'number' ? Math.round(body.sortOrder) : 0,
    },
  });
  res.json(serializeServiceItem(created));
});

router.patch('/service-items/:id', requireStaffPermission('quotation.config'), async (req, res) => {
  const tenantId = requireTenant(req, res);
  if (!tenantId) return;
  const { id } = req.params;
  const existing = await prisma.quotationServiceItem.findFirst({ where: { id, tenantId } });
  if (!existing) {
    res.status(404).json({ error: '항목을 찾을 수 없습니다.' });
    return;
  }
  const body = req.body as Record<string, unknown>;
  const updated = await prisma.quotationServiceItem.update({
    where: { id },
    data: {
      ...(typeof body.name === 'string' && { name: body.name.trim() }),
      ...(typeof body.unitPrice === 'number' &&
        Number.isFinite(body.unitPrice) && { unitPrice: Math.max(0, Math.round(body.unitPrice)) }),
      ...(body.description !== undefined && {
        description:
          typeof body.description === 'string' && body.description.trim()
            ? body.description.trim()
            : null,
      }),
      ...(typeof body.sortOrder === 'number' && { sortOrder: Math.round(body.sortOrder) }),
      ...(typeof body.isActive === 'boolean' && { isActive: body.isActive }),
    },
  });
  res.json(serializeServiceItem(updated));
});

router.post('/service-items/:id/move', requireStaffPermission('quotation.config'), async (req, res) => {
  const tenantId = requireTenant(req, res);
  if (!tenantId) return;
  const { id } = req.params;
  const direction = (req.body as { direction?: string }).direction;
  if (direction !== 'up' && direction !== 'down') {
    res.status(400).json({ error: 'direction은 up 또는 down 이어야 합니다.' });
    return;
  }
  const items = await prisma.quotationServiceItem.findMany({
    where: { tenantId },
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
  });
  const idx = items.findIndex((r) => r.id === id);
  if (idx < 0) {
    res.status(404).json({ error: '항목을 찾을 수 없습니다.' });
    return;
  }
  const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
  if (swapIdx < 0 || swapIdx >= items.length) {
    res.status(400).json({ error: '더 이상 이동할 수 없습니다.' });
    return;
  }
  const a = items[idx];
  const b = items[swapIdx];
  await prisma.$transaction([
    prisma.quotationServiceItem.update({ where: { id: a.id }, data: { sortOrder: b.sortOrder } }),
    prisma.quotationServiceItem.update({ where: { id: b.id }, data: { sortOrder: a.sortOrder } }),
  ]);
  const refreshed = await prisma.quotationServiceItem.findMany({
    where: { tenantId },
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
  });
  res.json({ items: refreshed.map(serializeServiceItem) });
});

router.delete('/service-items/:id', requireStaffPermission('quotation.config'), async (req, res) => {
  const tenantId = requireTenant(req, res);
  if (!tenantId) return;
  const auth = (req as unknown as { user: AuthPayload }).user;
  const body = (req.body ?? {}) as { password?: unknown };
  if (!(await requireActorPassword(res, auth.userId, tenantId, body.password))) return;

  const { id } = req.params;
  const existing = await prisma.quotationServiceItem.findFirst({ where: { id, tenantId } });
  if (!existing) {
    res.status(404).json({ error: '항목을 찾을 수 없습니다.' });
    return;
  }
  await prisma.quotationServiceItem.delete({ where: { id } });
  res.json({ ok: true });
});

/** 견적서 목록 */
router.get('/', async (req, res) => {
  const tenantId = requireTenant(req, res);
  if (!tenantId) return;

  const parsedLimit = Number.parseInt(String(req.query.limit ?? '30'), 10);
  const parsedOffset = Number.parseInt(String(req.query.offset ?? '0'), 10);
  const take = Number.isFinite(parsedLimit) ? Math.min(100, Math.max(1, parsedLimit)) : 30;
  const skip = Number.isFinite(parsedOffset) ? Math.max(0, parsedOffset) : 0;

  const customerName =
    typeof req.query.customerName === 'string' ? req.query.customerName.trim() : '';
  const statusRaw = typeof req.query.status === 'string' ? req.query.status.trim() : '';
  const createdRange = createdAtRangeFromQuery({
    datePreset: typeof req.query.datePreset === 'string' ? req.query.datePreset : undefined,
    month: typeof req.query.month === 'string' ? req.query.month : undefined,
    day: typeof req.query.day === 'string' ? req.query.day : undefined,
  });

  const where: import('@prisma/client').Prisma.QuotationWhereInput = { tenantId };
  if (customerName) {
    where.customerName = { contains: customerName, mode: 'insensitive' };
  }
  if (statusRaw === 'DRAFT' || statusRaw === 'FINALIZED' || statusRaw === 'SENT') {
    where.status = statusRaw;
  }
  if (createdRange) {
    where.createdAt = { gte: createdRange.gte, lte: createdRange.lte };
  }
  const inquiryIdRaw =
    typeof req.query.inquiryId === 'string' ? req.query.inquiryId.trim() : '';
  if (inquiryIdRaw) {
    where.inquiryId = inquiryIdRaw;
  }

  const [total, rows] = await Promise.all([
    prisma.quotation.count({ where }),
    prisma.quotation.findMany({
      where,
      include: quotationInclude,
      orderBy: [{ createdAt: 'desc' }],
      take,
      skip,
    }),
  ]);
  res.json({ items: rows.map((r) => serializeQuotation(r)), total });
});

router.get('/:id', async (req, res) => {
  const tenantId = requireTenant(req, res);
  if (!tenantId) return;
  const row = await prisma.quotation.findFirst({
    where: { id: req.params.id, tenantId },
    include: quotationInclude,
  });
  if (!row) {
    res.status(404).json({ error: '견적서를 찾을 수 없습니다.' });
    return;
  }
  res.json(serializeQuotation(row));
});

router.post('/', async (req, res) => {
  const tenantId = requireTenant(req, res);
  if (!tenantId) return;
  const auth = (req as unknown as { user: AuthPayload }).user;
  const body = req.body as Record<string, unknown>;
  const documentTypeParsed = parseQuotationDocumentType(body.documentType);
  if (documentTypeParsed === 'INVALID') {
    res.status(400).json({ error: '문서 유형이 올바르지 않습니다.' });
    return;
  }
  const documentType = documentTypeParsed;

  const recipient = resolveQuotationRecipient(body);
  if ('error' in recipient) {
    res.status(400).json({ error: recipient.error });
    return;
  }

  const customerName = typeof body.customerName === 'string' ? body.customerName.trim() : '';
  if (!customerName) {
    res.status(400).json({
      error: recipient.recipientKind === 'PARTNER' ? '상호를 입력해 주세요.' : '상대 이름을 입력해주세요.',
    });
    return;
  }

  const linesParsed = parseQuotationLineInputs(body.lineItems);
  if (linesParsed === 'INVALID') {
    res.status(400).json({ error: '견적 항목 형식이 올바르지 않습니다.' });
    return;
  }

  const validUntilParsed = parseOptionalYmd(body.validUntil);
  if (validUntilParsed === 'INVALID') {
    res.status(400).json({ error: '유효기간 날짜 형식이 올바르지 않습니다.' });
    return;
  }

  const discountAmount =
    typeof body.discountAmount === 'number' && Number.isFinite(body.discountAmount)
      ? Math.max(0, Math.round(body.discountAmount))
      : 0;
  const { subtotal, total } = computeQuotationTotals(linesParsed, discountAmount);
  const vatMode = parseQuotationVatMode(body.vatMode);

  const inquiryIdResolved = await resolveQuotationInquiryId(prisma, tenantId, body.inquiryId);
  if (inquiryIdResolved === 'INVALID') {
    res.status(400).json({ error: '연결할 접수를 찾을 수 없습니다.' });
    return;
  }

  const operatingCompanyIdResolved = await resolveQuotationOperatingCompanyId(prisma, tenantId, {
    bodyValue: body.operatingCompanyId,
    inquiryId: inquiryIdResolved,
  });
  if (operatingCompanyIdResolved === 'INVALID') {
    res.status(400).json({ error: '영업 브랜드를 찾을 수 없습니다.' });
    return;
  }

  const row = await prisma.$transaction(async (tx) => {
    const quoteNumber = await allocateNextDocumentNumber(tx, tenantId, documentType);
    return tx.quotation.create({
      data: {
        tenantId,
        quoteNumber,
        documentType,
        status: 'DRAFT',
        customerName,
        customerPhone:
          typeof body.customerPhone === 'string' && body.customerPhone.trim()
            ? body.customerPhone.trim()
            : null,
        customerEmail:
          typeof body.customerEmail === 'string' && body.customerEmail.trim()
            ? body.customerEmail.trim()
            : null,
        customerAddress:
          typeof body.customerAddress === 'string' && body.customerAddress.trim()
            ? body.customerAddress.trim()
            : null,
        recipientKind: recipient.recipientKind,
        customerBizNo: recipient.customerBizNo,
        customerRepName: recipient.customerRepName,
        memo: typeof body.memo === 'string' && body.memo.trim() ? body.memo.trim() : null,
        subtotal,
        discountAmount,
        total,
        vatMode,
        validUntil: documentType === 'RECEIPT' ? null : validUntilParsed,
        inquiryId: inquiryIdResolved,
        operatingCompanyId: operatingCompanyIdResolved,
        createdById: auth.userId,
        lineItems: {
          create: linesParsed.map((li, i) => ({
            tenantId,
            catalogItemId: li.catalogItemId,
            label: li.label,
            unitPrice: li.unitPrice,
            quantity: li.quantity,
            lineAmount: computeLineAmount(li.unitPrice, li.quantity),
            sortOrder: li.sortOrder ?? i,
          })),
        },
      },
      include: quotationInclude,
    });
  });

  res.status(201).json(serializeQuotation(row));
});

router.patch('/:id', async (req, res) => {
  const tenantId = requireTenant(req, res);
  if (!tenantId) return;
  const { id } = req.params;
  const existing = await prisma.quotation.findFirst({ where: { id, tenantId } });
  if (!existing) {
    res.status(404).json({ error: '견적서를 찾을 수 없습니다.' });
    return;
  }

  const body = req.body as Record<string, unknown>;
  const recipient = resolveQuotationRecipient(body, {
    recipientKind: existing.recipientKind,
    customerBizNo: existing.customerBizNo,
    customerRepName: existing.customerRepName,
  });
  if ('error' in recipient) {
    res.status(400).json({ error: recipient.error });
    return;
  }
  const customerName =
    typeof body.customerName === 'string' ? body.customerName.trim() : existing.customerName;
  if (!customerName) {
    res.status(400).json({
      error: recipient.recipientKind === 'PARTNER' ? '상호를 입력해 주세요.' : '상대 이름을 입력해주세요.',
    });
    return;
  }

  const documentTypeParsed =
    body.documentType !== undefined
      ? parseQuotationDocumentType(body.documentType)
      : ((existing.documentType ?? 'QUOTATION') as import('./quotationDocument.js').QuotationDocumentType);
  if (documentTypeParsed === 'INVALID') {
    res.status(400).json({ error: '문서 유형이 올바르지 않습니다.' });
    return;
  }
  const nextDocumentType = documentTypeParsed;

  let linesParsed: import('./quotations.service.js').QuotationLineInput[];
  if (body.lineItems !== undefined) {
    const parsed = parseQuotationLineInputs(body.lineItems);
    if (parsed === 'INVALID') {
      res.status(400).json({ error: '견적 항목 형식이 올바르지 않습니다.' });
      return;
    }
    linesParsed = parsed;
  } else {
    const existingLines = await prisma.quotationLineItem.findMany({
      where: { quotationId: id },
      orderBy: [{ sortOrder: 'asc' }],
    });
    linesParsed = existingLines.map((li) => ({
      catalogItemId: li.catalogItemId,
      label: li.label,
      unitPrice: li.unitPrice,
      quantity: li.quantity,
      sortOrder: li.sortOrder,
    }));
  }

  const validUntilParsed =
    nextDocumentType === 'RECEIPT'
      ? null
      : body.validUntil !== undefined
        ? parseOptionalYmd(body.validUntil)
        : existing.validUntil;
  if (validUntilParsed === 'INVALID') {
    res.status(400).json({ error: '유효기간 날짜 형식이 올바르지 않습니다.' });
    return;
  }

  const discountAmount =
    typeof body.discountAmount === 'number' && Number.isFinite(body.discountAmount)
      ? Math.max(0, Math.round(body.discountAmount))
      : existing.discountAmount;
  const { subtotal, total } = computeQuotationTotals(linesParsed, discountAmount);
  const nextVatMode =
    body.vatMode !== undefined ? parseQuotationVatMode(body.vatMode) : (existing.vatMode as import('./quotationVat.js').QuotationVatMode);

  let patchInquiryId: string | null | undefined = undefined;
  if (body.inquiryId !== undefined) {
    const resolved = await resolveQuotationInquiryId(prisma, tenantId, body.inquiryId);
    if (resolved === 'INVALID') {
      res.status(400).json({ error: '연결할 접수를 찾을 수 없습니다.' });
      return;
    }
    patchInquiryId = resolved;
  }

  const nextInquiryId = patchInquiryId !== undefined ? patchInquiryId : existing.inquiryId;
  const operatingCompanyIdResolved =
    body.operatingCompanyId !== undefined
      ? await resolveQuotationOperatingCompanyId(prisma, tenantId, {
          bodyValue: body.operatingCompanyId,
          inquiryId: nextInquiryId,
          existingId: existing.operatingCompanyId,
        })
      : undefined;
  if (operatingCompanyIdResolved === 'INVALID') {
    res.status(400).json({ error: '영업 브랜드를 찾을 수 없습니다.' });
    return;
  }

  const statusRaw = body.status;
  const nextStatus =
    statusRaw === 'DRAFT' || statusRaw === 'FINALIZED' || statusRaw === 'SENT'
      ? statusRaw
      : existing.status;

  const row = await prisma.$transaction(async (tx) => {
    const quoteNumber = await ensureDocumentNumberForType(
      tx,
      tenantId,
      existing.quoteNumber,
      nextDocumentType,
    );
    if (body.lineItems !== undefined) {
      await tx.quotationLineItem.deleteMany({ where: { quotationId: id } });
      if (linesParsed.length > 0) {
        await tx.quotationLineItem.createMany({
          data: linesParsed.map((li, i) => ({
            tenantId,
            quotationId: id,
            catalogItemId: li.catalogItemId,
            label: li.label,
            unitPrice: li.unitPrice,
            quantity: li.quantity,
            lineAmount: computeLineAmount(li.unitPrice, li.quantity),
            sortOrder: li.sortOrder ?? i,
          })),
        });
      }
    }

    return tx.quotation.update({
      where: { id },
      data: {
        quoteNumber,
        documentType: nextDocumentType,
        customerName,
        customerPhone:
          body.customerPhone !== undefined
            ? typeof body.customerPhone === 'string' && body.customerPhone.trim()
              ? body.customerPhone.trim()
              : null
            : undefined,
        customerEmail:
          body.customerEmail !== undefined
            ? typeof body.customerEmail === 'string' && body.customerEmail.trim()
              ? body.customerEmail.trim()
              : null
            : undefined,
        customerAddress:
          body.customerAddress !== undefined
            ? typeof body.customerAddress === 'string' && body.customerAddress.trim()
              ? body.customerAddress.trim()
              : null
            : undefined,
        recipientKind: recipient.recipientKind,
        customerBizNo: recipient.customerBizNo,
        customerRepName: recipient.customerRepName,
        memo:
          body.memo !== undefined
            ? typeof body.memo === 'string' && body.memo.trim()
              ? body.memo.trim()
              : null
            : undefined,
        subtotal,
        discountAmount,
        total,
        vatMode: nextVatMode,
        validUntil: validUntilParsed,
        status: nextStatus,
        inquiryId: patchInquiryId,
        operatingCompanyId:
          operatingCompanyIdResolved !== undefined ? operatingCompanyIdResolved : undefined,
      },
      include: quotationInclude,
    });
  });

  if (nextStatus === 'FINALIZED' || nextStatus === 'SENT') {
    try {
      await generateAndStoreQuotationPdf(prisma, id, tenantId);
      const refreshed = await prisma.quotation.findFirst({
        where: { id, tenantId },
        include: quotationInclude,
      });
      if (refreshed) {
        res.json(serializeQuotation(refreshed));
        return;
      }
    } catch (e) {
      console.error('[quotation] pdf store on finalize failed', e);
    }
  }

  res.json(serializeQuotation(row));
});

router.delete('/:id', async (req, res) => {
  const tenantId = requireTenant(req, res);
  if (!tenantId) return;
  const auth = (req as unknown as { user: AuthPayload }).user;
  const body = (req.body ?? {}) as { password?: unknown };
  if (!(await requireActorPassword(res, auth.userId, tenantId, body.password))) return;

  const { id } = req.params;
  const existing = await prisma.quotation.findFirst({ where: { id, tenantId } });
  if (!existing) {
    res.status(404).json({ error: '견적서를 찾을 수 없습니다.' });
    return;
  }
  await prisma.quotation.delete({ where: { id } });
  res.json({ ok: true });
});

router.get('/:id/email-defaults', async (req, res) => {
  const tenantId = requireTenant(req, res);
  if (!tenantId) return;
  const row = await prisma.quotation.findFirst({
    where: { id: req.params.id, tenantId },
    include: quotationInclude,
  });
  if (!row) {
    res.status(404).json({ error: '견적서를 찾을 수 없습니다.' });
    return;
  }
  const defaults = await buildQuotationEmailDefaultsForRow(tenantId, row);
  res.json(defaults);
});

router.get('/:id/email-logs', async (req, res) => {
  const tenantId = requireTenant(req, res);
  if (!tenantId) return;
  const { id } = req.params;
  const exists = await prisma.quotation.findFirst({
    where: { id, tenantId },
    select: { id: true },
  });
  if (!exists) {
    res.status(404).json({ error: '견적서를 찾을 수 없습니다.' });
    return;
  }
  const logs = await prisma.quotationEmailLog.findMany({
    where: { tenantId, quotationId: id },
    orderBy: { sentAt: 'desc' },
    take: 50,
    include: { sentBy: { select: { id: true, name: true } } },
  });
  res.json({ items: logs.map(serializeQuotationEmailLog) });
});

router.get('/:id/pdf', async (req, res) => {
  const tenantId = requireTenant(req, res);
  if (!tenantId) return;
  const { id } = req.params;
  const inline =
    req.query.inline === '1' ||
    req.query.inline === 'true' ||
    req.query.preview === '1';
  try {
    const buffer = await getQuotationPdfBuffer(prisma, id, tenantId);
    const row = await prisma.quotation.findFirst({
      where: { id, tenantId },
      select: { quoteNumber: true },
    });
    if (!row) {
      res.status(404).json({ error: '견적서를 찾을 수 없습니다.' });
      return;
    }
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `${inline ? 'inline' : 'attachment'}; filename="quotation_${row.quoteNumber}.pdf"`,
    );
    res.send(buffer);
  } catch (e) {
    console.error('[quotation-pdf] preview/download failed', e);
    const msg = e instanceof Error ? e.message : 'PDF 생성에 실패했습니다.';
    res.status(500).json({ error: msg });
  }
});

/** 공유용 주소 — PDF 를 만들어 보관하고, 누구나 열 수 있는 주소를 돌려준다(파일 공유를 못 하는 구버전 앱용) */
router.post('/:id/pdf-share-link', async (req, res) => {
  const tenantId = requireTenant(req, res);
  if (!tenantId) return;
  try {
    const { secureUrl } = await generateAndStoreQuotationPdf(prisma, req.params.id, tenantId);
    if (!secureUrl) {
      res.status(503).json({ error: 'PDF 주소를 만들 수 없습니다. 잠시 후 다시 시도해 주세요.' });
      return;
    }
    res.json({ url: secureUrl });
  } catch (e) {
    console.error('[quotation-pdf] share link failed', e);
    const msg = e instanceof Error ? e.message : 'PDF 주소를 만들지 못했습니다.';
    res.status(msg.includes('찾을 수 없습니다') ? 404 : 500).json({ error: msg });
  }
});

router.post('/:id/send-email', async (req, res) => {
  const tenantId = requireTenant(req, res);
  if (!tenantId) return;
  const auth = (req as unknown as { user: AuthPayload }).user;
  const { id } = req.params;
  const row = await prisma.quotation.findFirst({
    where: { id, tenantId },
    select: { customerEmail: true },
  });
  if (!row) {
    res.status(404).json({ error: '견적서를 찾을 수 없습니다.' });
    return;
  }

  const body = req.body as { to?: string; subject?: string | null; body?: string | null };
  const resolved = resolveQuotationEmailRecipient(body.to, row.customerEmail);
  if (!resolved.ok) {
    res.status(400).json({ error: resolved.error });
    return;
  }

  const result = await executeQuotationEmailSend({
    tenantId,
    userId: auth.userId,
    quotationId: id,
    to: resolved.email,
    subject: body.subject,
    body: body.body,
  });
  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  res.json({ ok: true, quotation: result.quotation });
});

router.post('/:id/resend-email', async (req, res) => {
  const tenantId = requireTenant(req, res);
  if (!tenantId) return;
  const auth = (req as unknown as { user: AuthPayload }).user;
  const { id } = req.params;
  const row = await prisma.quotation.findFirst({
    where: { id, tenantId },
    select: { customerEmail: true, status: true },
  });
  if (!row) {
    res.status(404).json({ error: '견적서를 찾을 수 없습니다.' });
    return;
  }
  if (row.status !== 'SENT') {
    res.status(400).json({ error: '발송된 견적서만 재발송할 수 있습니다.' });
    return;
  }

  const body = req.body as { to?: string; subject?: string | null; body?: string | null };
  const resolved = resolveQuotationEmailRecipient(body.to, row.customerEmail);
  if (!resolved.ok) {
    res.status(400).json({ error: resolved.error });
    return;
  }

  const result = await executeQuotationEmailSend({
    tenantId,
    userId: auth.userId,
    quotationId: id,
    to: resolved.email,
    subject: body.subject,
    body: body.body,
  });
  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  res.json({ ok: true, quotation: result.quotation });
});

export default router;

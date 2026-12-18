import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { prisma } from '../../lib/prisma.js';
import type { AuthPayload } from '../auth/auth.middleware.js';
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
import {
  listQuotationEditorOperatingCompanies,
  resolveQuotationOperatingCompanyId,
} from './quotationDocumentTitle.service.js';
import { getTenantCompanyProfile } from '../tenants/tenantCompanyProfile.service.js';
import { getTenantConfig } from '../tenants/tenantConfig.service.js';
import {
  findQuotationForTeamLeader,
  isInquiryAssignedToTeamLeader,
  teamQuotationListWhere,
} from './quotationTeamAccess.js';

const router = Router();

function requireTeamLeader(req: import('express').Request, res: import('express').Response): AuthPayload | null {
  const auth = (req as unknown as { user: AuthPayload }).user;
  if (auth.role !== 'TEAM_LEADER') {
    res.status(403).json({ error: '자사 팀장만 이용할 수 있습니다.' });
    return null;
  }
  return auth;
}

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

router.get('/editor-defaults', async (req, res) => {
  const auth = requireTeamLeader(req, res);
  if (!auth) return;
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

router.get('/', async (req, res) => {
  const auth = requireTeamLeader(req, res);
  if (!auth) return;
  const tenantId = requireTenant(req, res);
  if (!tenantId) return;

  const parsedLimit = Number.parseInt(String(req.query.limit ?? '30'), 10);
  const parsedOffset = Number.parseInt(String(req.query.offset ?? '0'), 10);
  const take = Number.isFinite(parsedLimit) ? Math.min(100, Math.max(1, parsedLimit)) : 30;
  const skip = Number.isFinite(parsedOffset) ? Math.max(0, parsedOffset) : 0;

  const inquiryIdRaw =
    typeof req.query.inquiryId === 'string' ? req.query.inquiryId.trim() : '';
  if (inquiryIdRaw) {
    if (!(await isInquiryAssignedToTeamLeader(tenantId, inquiryIdRaw, auth.userId))) {
      res.status(404).json({ error: '담당 접수를 찾을 수 없습니다.' });
      return;
    }
  }

  const createdRange = createdAtRangeFromQuery({
    datePreset: typeof req.query.datePreset === 'string' ? req.query.datePreset : undefined,
    month: typeof req.query.month === 'string' ? req.query.month : undefined,
    day: typeof req.query.day === 'string' ? req.query.day : undefined,
  });

  const where: import('@prisma/client').Prisma.QuotationWhereInput = teamQuotationListWhere(
    tenantId,
    auth.userId,
  );
  if (inquiryIdRaw) {
    where.inquiryId = inquiryIdRaw;
  }
  if (createdRange) {
    where.createdAt = { gte: createdRange.gte, lte: createdRange.lte };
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
  const auth = requireTeamLeader(req, res);
  if (!auth) return;
  const tenantId = requireTenant(req, res);
  if (!tenantId) return;

  const row = await prisma.quotation.findFirst({
    where: {
      id: req.params.id,
      ...teamQuotationListWhere(tenantId, auth.userId),
    },
    include: quotationInclude,
  });
  if (!row) {
    res.status(404).json({ error: '견적서를 찾을 수 없습니다.' });
    return;
  }
  res.json(serializeQuotation(row));
});

router.post('/', async (req, res) => {
  const auth = requireTeamLeader(req, res);
  if (!auth) return;
  const tenantId = requireTenant(req, res);
  if (!tenantId) return;

  const body = req.body as Record<string, unknown>;
  const documentTypeParsed = parseQuotationDocumentType(body.documentType);
  if (documentTypeParsed === 'INVALID') {
    res.status(400).json({ error: '문서 유형이 올바르지 않습니다.' });
    return;
  }
  const documentType = documentTypeParsed;

  const inquiryIdRaw = typeof body.inquiryId === 'string' ? body.inquiryId.trim() : '';
  if (!inquiryIdRaw) {
    res.status(400).json({ error: '연결할 접수가 필요합니다.' });
    return;
  }
  if (!(await isInquiryAssignedToTeamLeader(tenantId, inquiryIdRaw, auth.userId))) {
    res.status(404).json({ error: '담당 접수를 찾을 수 없습니다.' });
    return;
  }

  const customerName = typeof body.customerName === 'string' ? body.customerName.trim() : '';
  if (!customerName) {
    res.status(400).json({ error: '상대 이름을 입력해주세요.' });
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

  const operatingCompanyIdResolved = await resolveQuotationOperatingCompanyId(prisma, tenantId, {
    bodyValue: body.operatingCompanyId,
    inquiryId: inquiryIdRaw,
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
        memo: typeof body.memo === 'string' && body.memo.trim() ? body.memo.trim() : null,
        subtotal,
        discountAmount,
        total,
        vatMode,
        validUntil: documentType === 'RECEIPT' ? null : validUntilParsed,
        inquiryId: inquiryIdRaw,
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
  const auth = requireTeamLeader(req, res);
  if (!auth) return;
  const tenantId = requireTenant(req, res);
  if (!tenantId) return;

  const { id } = req.params;
  const existing = await findQuotationForTeamLeader(tenantId, id, auth.userId);
  if (!existing) {
    res.status(404).json({ error: '견적서를 찾을 수 없습니다.' });
    return;
  }

  const body = req.body as Record<string, unknown>;
  if (body.inquiryId !== undefined) {
    const nextRaw = body.inquiryId;
    const nextId =
      nextRaw === null || nextRaw === ''
        ? null
        : typeof nextRaw === 'string'
          ? nextRaw.trim()
          : 'INVALID';
    if (nextId === 'INVALID' || nextId !== existing.inquiryId) {
      res.status(400).json({ error: '연결 접수는 변경할 수 없습니다.' });
      return;
    }
  }

  const customerName =
    typeof body.customerName === 'string' ? body.customerName.trim() : existing.customerName;
  if (!customerName) {
    res.status(400).json({ error: '상대 이름을 입력해주세요.' });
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
    body.vatMode !== undefined
      ? parseQuotationVatMode(body.vatMode)
      : (existing.vatMode as import('./quotationVat.js').QuotationVatMode);

  const operatingCompanyIdResolved =
    body.operatingCompanyId !== undefined
      ? await resolveQuotationOperatingCompanyId(prisma, tenantId, {
          bodyValue: body.operatingCompanyId,
          inquiryId: existing.inquiryId,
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
      console.error('[team-quotation] pdf store on finalize failed', e);
    }
  }

  res.json(serializeQuotation(row));
});

router.delete('/:id', async (req, res) => {
  const auth = requireTeamLeader(req, res);
  if (!auth) return;
  const tenantId = requireTenant(req, res);
  if (!tenantId) return;

  const body = (req.body ?? {}) as { password?: unknown };
  if (!(await requireActorPassword(res, auth.userId, tenantId, body.password))) return;

  const { id } = req.params;
  const existing = await findQuotationForTeamLeader(tenantId, id, auth.userId);
  if (!existing) {
    res.status(404).json({ error: '견적서를 찾을 수 없습니다.' });
    return;
  }
  await prisma.quotation.delete({ where: { id } });
  res.json({ ok: true });
});

router.get('/:id/email-defaults', async (req, res) => {
  const auth = requireTeamLeader(req, res);
  if (!auth) return;
  const tenantId = requireTenant(req, res);
  if (!tenantId) return;

  const row = await prisma.quotation.findFirst({
    where: {
      id: req.params.id,
      ...teamQuotationListWhere(tenantId, auth.userId),
    },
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
  const auth = requireTeamLeader(req, res);
  if (!auth) return;
  const tenantId = requireTenant(req, res);
  if (!tenantId) return;

  const { id } = req.params;
  const exists = await findQuotationForTeamLeader(tenantId, id, auth.userId);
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
  const auth = requireTeamLeader(req, res);
  if (!auth) return;
  const tenantId = requireTenant(req, res);
  if (!tenantId) return;

  const { id } = req.params;
  const exists = await findQuotationForTeamLeader(tenantId, id, auth.userId);
  if (!exists) {
    res.status(404).json({ error: '견적서를 찾을 수 없습니다.' });
    return;
  }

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
    console.error('[team-quotation-pdf] failed', e);
    const msg = e instanceof Error ? e.message : 'PDF 생성에 실패했습니다.';
    res.status(500).json({ error: msg });
  }
});

/** 공유용 주소 — PDF 를 만들어 보관하고, 누구나 열 수 있는 주소를 돌려준다(파일 공유를 못 하는 구버전 앱용) */
router.post('/:id/pdf-share-link', async (req, res) => {
  const auth = requireTeamLeader(req, res);
  if (!auth) return;
  const tenantId = requireTenant(req, res);
  if (!tenantId) return;
  const exists = await findQuotationForTeamLeader(tenantId, req.params.id, auth.userId);
  if (!exists) {
    res.status(404).json({ error: '견적서를 찾을 수 없습니다.' });
    return;
  }
  try {
    const { secureUrl } = await generateAndStoreQuotationPdf(prisma, req.params.id, tenantId);
    if (!secureUrl) {
      res.status(503).json({ error: 'PDF 주소를 만들 수 없습니다. 잠시 후 다시 시도해 주세요.' });
      return;
    }
    res.json({ url: secureUrl });
  } catch (e) {
    console.error('[team-quotation-pdf] share link failed', e);
    res.status(500).json({ error: e instanceof Error ? e.message : 'PDF 주소를 만들지 못했습니다.' });
  }
});

router.post('/:id/send-email', async (req, res) => {
  const auth = requireTeamLeader(req, res);
  if (!auth) return;
  const tenantId = requireTenant(req, res);
  if (!tenantId) return;

  const { id } = req.params;
  const row = await prisma.quotation.findFirst({
    where: {
      id,
      ...teamQuotationListWhere(tenantId, auth.userId),
    },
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
  const auth = requireTeamLeader(req, res);
  if (!auth) return;
  const tenantId = requireTenant(req, res);
  if (!tenantId) return;

  const { id } = req.params;
  const row = await prisma.quotation.findFirst({
    where: {
      id,
      ...teamQuotationListWhere(tenantId, auth.userId),
    },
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

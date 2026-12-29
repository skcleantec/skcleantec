import { Router } from 'express';
import { saveTeamLeaderMemoToInquiry } from '../../lib/inquiryTeamLeaderMemo.js';
import { randomBytes, randomUUID } from 'crypto';
import {
  attachReviewPaybackTokensToOrderForms,
  reviewPaybackTokenCreateField,
} from '../review-payback/reviewPaybackOrderForm.js';
import { Prisma } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { compareUserPasswordHash } from '../../lib/userPassword.js';
import multer from 'multer';
import { prisma } from '../../lib/prisma.js';
import {
  attachPendingInquiryCrm,
  loadPendingInquiryCrmPrefill,
} from './pendingInquiryPrefill.js';
import { rematchInquiryDeposits } from '../bank-deposit/bankDepositTeam.service.js';
import { closeFollowupsForIssuedOrder, scheduleFollowupBookingSync } from '../order-followups/orderFollowupBooking.service.js';
import { normalizeCustomerLinkBlockOrder } from '../../lib/orderFormCustomerLinkBlocks.js';
import { computeEstimateTotalFromPyeong } from '../../lib/estimateTotal.js';
import { authMiddleware, adminOrMarketerOrTeamLeader } from '../auth/auth.middleware.js';
import { requireStaffPermission, staffHasAnyPermission } from '../auth/marketerPermission.middleware.js';
import type { AuthPayload } from '../auth/auth.middleware.js';
import { isCloudinaryConfigured } from '../../lib/cloudinary.js';
import {
  deleteOrderFormPhoto,
  listOrderFormPhotos,
  serializeOrderFormPhoto,
  uploadOrderFormPhotoBuffer,
} from './orderformPhotos.service.js';
import {
  DEFAULT_GUIDE_SECTIONS,
  type GuideSection,
} from './guideDefaults.js';
import {
  buildProfOptionIssuedSummaryParts,
  collectProfessionalOptionDescendantIds,
  ensureProfessionalOptionAncestorChainActive,
  filterActiveProfessionalOptionSelections,
  normalizeHexColor,
  parseProfessionalOptionSelectionsRaw,
  professionalOptionDepthFromRoot,
  serializeProfessionalOptionSelectionsJson,
} from './specialtyOptions.js';
import { allocateNextInquiryNumber } from '../inquiries/inquiryNumber.js';
import { bookOpenHotMarksForCustomerPhones } from '../order-followups/orderFollowupHotMark.service.js';
import { parseInternalCustomerToneInput } from '../inquiries/internalCustomerTone.js';
import {
  mapOperatingCompanyResolveError,
  resolveInquiryOperatingCompanyId,
} from '../operating-companies/operatingCompanyResolve.service.js';
import { userHasStaffAdminAccess } from '../auth/staffAdminAccess.service.js';
import {
  operatingCompanySummarySelect,
  toOperatingCompanyPublicSummary,
} from '../operating-companies/operatingCompanyPublicSummary.js';
import { resolvePublicBrandingForCustomer } from '../operating-companies/publicOperatingCompanyBranding.js';
import { resolvePublicOrderFormCompanyTrust } from './publicOrderFormCompanyTrust.js';
import { assertBundleTenantOpen, loadPublicOrderFormByToken } from './publicOrderFormBundle.js';
import { syncInquiryAddressGeo } from '../inquiries/inquiryAddressGeoSync.js';
import {
  ORDER_FORM_PENDING_PLACEHOLDER_ADDRESS,
  isOrderFormPendingPlaceholderAddress,
  customerFormAddressFromInquiry,
  isMarketerLockedOrderFormAddress,
  parseAddressSelectedViaSearchFlag,
} from '../../lib/orderFormPendingAddress.js';
import {
  recordInquiryStatusEvent,
  recordInquiryStatusTransition,
} from '../inquiries/inquiryStatusEvent.js';
import { notifyInquiryCelebrate } from '../realtime/inquiryCelebrateNotify.js';
import { notifyInboxRefresh } from '../realtime/inboxNotify.js';
import { notifyChangeLogToStaff } from '../realtime/changeLogNotify.js';
import { notifyOrderFormSubmitToStaff } from '../realtime/navBadgeNotify.js';
import {
  buildCustomerOrderFormSubmitChangeLines,
  createInquiryChangeLogInTx,
  type CustomerOrderFormSubmitSnap,
} from '../inquiry-change-logs/inquiryChangeLogWrite.service.js';
import type { ScheduleAlertKind } from '../inquiry-change-logs/inquiryChangeLogs.helpers.js';
import { tenantIdForUserId } from '../tenants/tenant.service.js';
import { getTenantPlan } from '../tenants/tenantFeatures.service.js';
import {
  chargeInquiryCoinInTx,
  chargeInquiryStatusCoinInTx,
  mapTenantCoinError,
} from '../tenants/tenantCoin.service.js';
import { createdAtRangeFromQuery, kstTodayYmd } from '../inquiries/inquiryListDateRange.js';
import { inquiryActiveOnlyWhere } from '../inquiries/inquiryTrash.helpers.js';
import {
  createdAtRangeFromListQuery,
  parseKstHourQuery,
} from '../ops-analytics/kstHourListFilter.js';
import { orderFormIdsMatchingKstHour } from '../ops-analytics/kstHourFilterQueries.js';
import { requireTenantIdFromAuth } from '../tenants/tenantScope.helpers.js';
import {
  getOrderFormChoiceSettings,
  saveOrderFormPropertyTypes,
  saveOrderFormTimeSlots,
} from './orderFormChoiceSettings.service.js';
import { requireFeature } from '../tenants/requireTenantFeature.js';
import { ALIMTALK_MODULE_ID } from '../../lib/alimtalkPolicy.js';
import { triggerAlimtalkOrderDone, triggerAlimtalkOrderLink } from '../alimtalk/alimtalkSend.service.js';
import { orderLinkSmsAvailable, publicOrderLinkSendMessage } from '../alimtalk/alimtalkOrderLinkSms.js';
import {
  loadOrderLinkSend,
  loadOrderLinkSendMap,
  previewOrderLinkSms,
  sendOrderLinkSms,
} from '../alimtalk/alimtalkOrderLinkSms.service.js';
import {
  assertTenantAllowsPublicService,
  PublicTenantAccessError,
  publicTenantAccessHttpStatus,
  validateOptionalPublicTenantSlug,
} from '../tenants/publicTenantAccess.js';
import { resolvePublicTenantIdFromRequest } from '../tenants/publicRequestTenant.js';
import {
  loadCancellationGuideItemsForBrand,
  loadGuidePlaceholderContextForBrand,
} from '../../lib/operatingCompanyCancellationPolicy.js';
import {
  applyCancellationGuideBrandOverride,
  ensureCancellationPolicyPlaceholderInSections,
  expandGuideSections,
  normalizeCancellationGuideItems,
} from '../../lib/orderFormGuidePlaceholders.js';
import {
  parseOperatingCompanyConfig,
  operatingCompanyConfigToJson,
} from '../operating-companies/operatingCompany.schema.js';
import {
  parseOrderFormSpaceCount,
  validateOrderFormSpaceCounts,
} from '../../lib/orderFormSpaceCounts.js';
import {
  canCustomerWrite,
  fillRuleOf,
  marketerMustFillAtIssue,
  mergeOrderFormFillRules,
  sanitizeOrderFormFillRulesForSave,
  toPublicFillRules,
} from '../../lib/orderFormFillRules.js';
import { ORDER_FORM_PHOTOS_SECTION_KEY } from '../../lib/orderFormSectionToggles.js';
import {
  labelForMoveInTiming,
  parseMoveInTiming,
  validateMoveInTimingFields,
} from '../../lib/orderFormMoveInTiming.js';
import {
  ensureDefaultOrderFormTemplate,
  getOrCreateEstimateConfig,
  getOrCreateOrderFormConfig,
  profOptionKey,
} from '../tenants/tenantConfigSeed.service.js';
import { ensureAirconOrderFormTemplate } from '../orderform-templates/ensureAirconOrderFormTemplate.js';
import { resolveStoredOrDefaultGuide } from '../orderform-templates/templateGuide.helpers.js';
import { ORDER_FORM_CONFIG_DEFAULTS } from '../../constants/orderFormConfigDefaults.js';
import {
  sanitizeOrderTimeSlotLabelsJsonForSave,
  resolveOrderTimeSlotLabels,
  parseOrderTimeSlotLabelsJson,
  isAllowedPreferredTimeValue,
  canonicalizeTimeSlotOptionValue,
  resolvePreferredTimeSlotForDetail,
  type OrderTimeSlotLabels,
  type OrderTimeSlotLabelsJson,
} from '../../lib/orderFormTimeSlotLabels.js';
import {
  assertActiveLeadSourceLabel,
  buildIntakeCreateChangeLogLines,
  mapLeadSourceValidationError,
} from '../inquiry-lead-sources/inquiryLeadSource.service.js';
import {
  resolveCollaborationMarketerIdForWrite,
} from '../inquiries/collaborationMarketer.helpers.js';
import { InquiryCreateError } from '../inquiries/inquiryCreate.service.js';
import {
  getOrCreateOrderFormBrandCustomerLinkConfig,
  listOrderFormBrandCustomerLinkConfigs,
  upsertOrderFormBrandCustomerLinkConfig,
} from './orderFormBrandCustomerLink.service.js';
import { notifyOrderFormCustomerLinkConfigRefresh } from './orderFormCustomerLinkNotify.js';
import { resolvePublicFormConfigForOrderForm, normalizeGuidePreferredDateYmd } from './orderFormPublicFormConfig.js';
import {
  configuredDetailsFromPublicTemplate,
  isAllowedPreferredTimeDetail,
} from './preferredTimeDetail.validation.js';
import {
  ensureCrmQuoteBreakdownTemplateField,
  getPublicTemplateForForm,
  listStaffOnlyCustomFieldsForSnapshot,
  listTemplateCustomFieldKeysForPrefill,
  resolveIssueTemplate,
  sanitizeCustomAnswers,
  templateHasSystemField,
} from '../orderform-templates/orderFormTemplate.service.js';
import {
  buildPrefillFromPayload,
  lockedKeysFromPrefill,
  overlayPrefillOntoSubmitBody,
  customerSpecialNotesUpdateFromPrefill,
  inquiryUpdateDataFromPrefillMap,
} from './orderFormPrefill.js';
import { mergeForceMatchText } from './forceMatchInquiryText.js';
import { parseIsOneRoomFlag, resolveOneRoomSpecialNotes, hasOrderFormBuildingTypeChoice, orderFormPropertyTypeDisplay } from './orderFormOneRoom.js';
import {
  homeStructureForSave,
  isHomeStructureAnswered,
  oneRoomStructureForSave,
} from './orderFormOneRoomStructure.js';
import {
  ORDER_FORM_CLEANING_KIND_FIELD_KEY,
  ORDER_FORM_CLEANING_KIND_LABEL,
  parseOrderFormCleaningKind,
  shouldCollectOrderFormCleaningKind,
} from '../../lib/orderFormCleaningKind.js';
import {
  ORDER_FORM_EXTRA_WORK_NAME_MAX,
  ORDER_FORM_EXTRA_WORK_SUGGESTED_NAMES,
  normalizeOrderFormExtraWorks,
  resolveOrderFormIssueMoney,
  type ResolvedOrderFormIssueMoney,
} from '../../lib/orderFormExtraWorks.js';
import {
  humanizeCustomerSubmissionSnapshot,
  labelForCustomerCleaningKind,
  matchCleaningKindChoice,
  resolveCustomerPages,
} from '../../lib/orderFormCustomerPages.js';
import { isSkCleantecOpsUiEnabled, oneRoomLabelWhenSkOpsEnabled } from '../custom/skcleantecOpsUi.js';
import { assertValidCustomerEmail } from '../../lib/customerEmail.js';
import {
  buildOrderFormSubmissionEmailSendInput,
} from './orderFormSubmissionEmail.helpers.js';
import {
  queueOrderFormSubmissionConfirmationEmail,
  sendOrderFormSubmissionConfirmationEmail,
  serializeSubmissionEmailLog,
  serializeSubmissionEmailLogPublic,
} from './orderFormSubmissionEmail.service.js';
import {
  orderFormListSnapshotToPrisma,
  resolveOrderFormListSnapshotForSubmit,
} from './orderFormListSnapshot.service.js';
import { validateOrderFormSubmitConsents } from './orderFormConsents.helpers.js';
import { persistOrderFormGuideSignature } from './orderFormGuideSignature.service.js';

const CUSTOMER_LINK_FORM_CONFIG_KEYS = [
  'customerLinkTotalLine',
  'customerLinkBalanceLine',
  'customerLinkScheduleLine',
  'customerLinkTimeDetailLine',
  'customerLinkOrderIntro',
  'customerLinkCsNotice',
  'customerLinkCsUrlLabel',
  'customerLinkPaybackBlock',
  'customerLinkBlockOrder',
] as const;

function formConfigBodyTouchesCustomerLink(body: Record<string, unknown>): boolean {
  return CUSTOMER_LINK_FORM_CONFIG_KEYS.some((key) => body[key] !== undefined);
}

const router = Router();

function publicTenantSlugFromQuery(req: { query: Record<string, unknown> }): string | undefined {
  const raw = req.query.tenant ?? req.query.tenantSlug;
  return typeof raw === 'string' ? raw : undefined;
}

async function assertPublicOrderFormAccess(
  tenantId: string,
  req: { query: Record<string, unknown> },
): Promise<void> {
  await assertTenantAllowsPublicService(tenantId);
  await validateOptionalPublicTenantSlug(tenantId, publicTenantSlugFromQuery(req));
}

function respondPublicTenantAccessError(res: import('express').Response, e: unknown): boolean {
  if (e instanceof PublicTenantAccessError) {
    res.status(publicTenantAccessHttpStatus(e.code)).json({ error: e.message });
    return true;
  }
  return false;
}

function allowsPreferredTimeForTemplate(
  template: { systemFields?: Array<{ systemField: string; options?: string[] | null }> } | null | undefined,
  value: string,
  labels?: OrderTimeSlotLabelsJson | OrderTimeSlotLabels | null,
) {
  const field = template?.systemFields?.find((x) => x.systemField === 'preferredTime');
  return isAllowedPreferredTimeValue(value, field?.options, labels);
}

/** 목록 연동용 접수 생성 시 주소 미수집 표시. 미제출 발주서 삭제 시 해당 접수는 삭제한다. */
const STANDALONE_ORDER_INQUIRY_ADDRESS_MARKER = ORDER_FORM_PENDING_PLACEHOLDER_ADDRESS;

/** DateTime → 한국 달력 날짜. UTC slice 는 자정 저장 건을 전날로 만든다. */
function dateToKstYmd(d: Date | null | undefined): string | null {
  if (!d || Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString('en-CA', { timeZone: 'Asia/Seoul' });
}

function preferredDateYmdToKstNoon(ymdRaw: string | undefined): Date | null {
  const ymd = ymdRaw?.trim();
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return null;
  const d = new Date(`${ymd}T12:00:00+09:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

type ForceMatchInquirySnapshot = {
  id: string;
  status: string;
  inquiryNumber: string | null;
  customerName: string;
  nickname: string | null;
  customerPhone: string;
  customerPhone2: string | null;
  address: string;
  addressDetail: string | null;
  areaPyeong: number | null;
  areaBasis: string | null;
  exclusiveAreaSqm: number | null;
  propertyType: string | null;
  roomCount: number | null;
  bathroomCount: number | null;
  balconyCount: number | null;
  kitchenCount: number | null;
  preferredDate: Date | null;
  preferredTime: string | null;
  preferredTimeDetail: string | null;
  memo: string | null;
  buildingType: string | null;
  moveInTiming: import('@prisma/client').MoveInTiming | null;
  moveInDate: Date | null;
  moveInDateUndecided: boolean;
  specialNotes: string | null;
  serviceTotalAmount: number | null;
  serviceDepositAmount: number | null;
  serviceBalanceAmount: number | null;
  professionalOptionIds: Prisma.JsonValue | null;
};

/** JSON 본문에서 정수(원) 파싱 — 문자열·콤마 허용 */
function parseBodyInt(value: unknown): number | null {
  if (value == null || value === '') return null;
  if (typeof value === 'number' && Number.isFinite(value)) return Math.trunc(value);
  const n = parseInt(String(value).replace(/,/g, '').trim(), 10);
  return Number.isFinite(n) ? n : null;
}

/** 발주서 발급 금액 상한(원) — PostgreSQL INT4·모바일 만원 오입력 방어 */
const ORDER_FORM_ISSUE_AMOUNT_MAX_WON = 500_000_000;

function validateOrderFormIssueAmountWon(value: number, label: string): string | null {
  if (!Number.isFinite(value) || value < 0) return `${label}이(가) 올바르지 않습니다.`;
  if (value > ORDER_FORM_ISSUE_AMOUNT_MAX_WON) {
    return `${label}은(는) ${(ORDER_FORM_ISSUE_AMOUNT_MAX_WON / 10_000).toLocaleString('ko-KR')}만원 이하여야 합니다.`;
  }
  return null;
}

function cleaningKindFromIssueBody(body: Record<string, unknown>, existingPrefill?: unknown): string | null {
  const direct = parseOrderFormCleaningKind(body.cleaningKind);
  if (direct) return direct;
  const prefill = body.prefillAnswers;
  if (prefill && typeof prefill === 'object' && !Array.isArray(prefill)) {
    const fromBody = parseOrderFormCleaningKind((prefill as Record<string, unknown>).cleaningKind);
    if (fromBody) return fromBody;
  }
  if (existingPrefill && typeof existingPrefill === 'object' && !Array.isArray(existingPrefill)) {
    return parseOrderFormCleaningKind((existingPrefill as Record<string, unknown>).cleaningKind);
  }
  return null;
}

function prefillWithCleaningKind(existing: unknown, kind: string | null): Prisma.InputJsonValue | undefined {
  const hasExisting = existing && typeof existing === 'object' && !Array.isArray(existing);
  if (!kind && !hasExisting) return undefined;
  const base = hasExisting ? { ...(existing as Record<string, unknown>) } : {};
  if (kind) base.cleaningKind = kind;
  return base as Prisma.InputJsonValue;
}

function extraWorkColumns(
  resolved: Extract<ResolvedOrderFormIssueMoney, { hasExtraWorks: true }>,
): {
  extraWorks: Prisma.InputJsonValue;
  baseAmount: number;
  totalAmount: number;
  balanceAmount: number;
} {
  return {
    extraWorks: resolved.lines as unknown as Prisma.InputJsonValue,
    baseAmount: resolved.baseAmount,
    totalAmount: resolved.totalAmount,
    balanceAmount: resolved.balanceAmount,
  };
}

function inquiryExtraWorkFromForm(form: { extraWorks?: unknown; baseAmount?: number | null }): {
  extraWorks?: Prisma.InputJsonValue;
  baseAmount?: number | null;
} {
  const lines = publicExtraWorkLines(form.extraWorks);
  if (!lines) return {};
  return {
    extraWorks: lines as unknown as Prisma.InputJsonValue,
    baseAmount: form.baseAmount ?? null,
  };
}

function publicExtraWorkLines(raw: unknown) {
  const normalized = normalizeOrderFormExtraWorks(raw);
  if (!normalized.ok || normalized.lines.length === 0) return null;
  return normalized.lines;
}

function parseBodyAreaFloat(value: unknown): number | null {
  if (value == null || value === '') return null;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  const n = Number(String(value).replace(/,/g, '').trim());
  return Number.isFinite(n) ? n : null;
}

/** 발급 시 선택 입력 — 둘 다 있을 때만 저장·고객 잠금 */
function parseOptionalIssueArea(body: {
  areaPyeong?: unknown;
  areaBasis?: unknown;
}): { areaPyeong: number | null; areaBasis: string | null } | { error: string } {
  const basisRaw = body.areaBasis != null ? String(body.areaBasis).trim() : '';
  const pyRaw = body.areaPyeong;
  const pyEmpty = pyRaw == null || (typeof pyRaw === 'string' && pyRaw.trim() === '');

  if (!basisRaw && pyEmpty) {
    return { areaPyeong: null, areaBasis: null };
  }
  if (basisRaw !== '공급' && basisRaw !== '전용') {
    return { error: '면적 기준은 공급 또는 전용으로 선택해주세요.' };
  }
  if (pyEmpty) {
    return { error: '면적 기준을 선택했으면 평수도 입력해주세요.' };
  }
  const n = parseBodyAreaFloat(pyRaw);
  if (n == null || n <= 0 || n > 100_000) {
    return { error: '평수는 양수 숫자로 입력해 주세요.' };
  }
  return { areaPyeong: n, areaBasis: basisRaw };
}

function isOrderFormAreaLocked(form: {
  areaBasis: string | null;
  areaPyeong: number | null;
}): boolean {
  const basis = form.areaBasis?.trim();
  if (basis !== '공급' && basis !== '전용') return false;
  return form.areaPyeong != null && Number.isFinite(form.areaPyeong) && form.areaPyeong > 0;
}

function parseGuideSectionsFromDb(raw: string | null | undefined): GuideSection[] {
  if (!raw?.trim()) return DEFAULT_GUIDE_SECTIONS;
  const t = raw.trim();
  if (t.startsWith('{')) {
    try {
      const p = JSON.parse(t) as { sections?: unknown };
      if (Array.isArray(p.sections) && p.sections.length > 0) {
        const out: GuideSection[] = [];
        for (const s of p.sections) {
          if (s && typeof s === 'object') {
            const title = String((s as { title?: unknown }).title ?? '').trim();
            const itemsRaw = (s as { items?: unknown }).items;
            const items = Array.isArray(itemsRaw)
              ? itemsRaw.map((x) => String(x).trim()).filter(Boolean)
              : [];
            if (title || items.length) out.push({ title: title || '안내', items });
          }
        }
        if (out.length) return ensureCancellationPolicyPlaceholderInSections(out);
      }
    } catch {
      /* 레거시 본문 */
    }
  }
  const lines = t.split(/\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length) {
    return ensureCancellationPolicyPlaceholderInSections([{ title: '안내', items: lines }]);
  }
  return DEFAULT_GUIDE_SECTIONS;
}

const profOptionOrderBy: Prisma.ProfessionalSpecialtyOptionOrderByWithRelationInput[] = [
  { parentId: 'asc' },
  { sortOrder: 'asc' },
  { createdAt: 'asc' },
];

const profOptionSelectPublic = {
  id: true,
  parentId: true,
  isGroup: true,
  isActive: true,
  label: true,
  priceHint: true,
  priceAmount: true,
  emoji: true,
  color: true,
  sortOrder: true,
} as const;

const profOptionSelectListRow = {
  id: true,
  parentId: true,
  isGroup: true,
  label: true,
  priceHint: true,
  priceAmount: true,
  emoji: true,
  color: true,
  sortOrder: true,
  isActive: true,
  createdAt: true,
} as const;

/** 공개: 고객 안내사항 페이지(`/info`)용 — 인증 없음 */
router.get('/public-guide', async (req, res) => {
  try {
    const tenantId = await resolvePublicTenantIdFromRequest(req);
    const brandSlug =
      typeof req.query.brand === 'string' ? req.query.brand.trim().toLowerCase() : '';
    const templateId =
      typeof req.query.templateId === 'string' ? req.query.templateId.trim() : '';
    const cfg = await getOrCreateOrderFormConfig(prisma, tenantId);
    let formTitle = cfg.formTitle?.trim() || '발주서';
    let sectionsRaw = parseGuideSectionsFromDb(cfg.infoContent);
    if (templateId) {
      const tpl = await prisma.orderFormTemplate.findFirst({
        where: { id: templateId, tenantId },
        select: { title: true, isDefault: true, industryPackId: true, guideSections: true },
      });
      if (tpl) {
        const resolved = resolveStoredOrDefaultGuide(tpl);
        sectionsRaw = resolved.sections;
        if (tpl.title.trim()) formTitle = tpl.title.trim();
      }
    }
    const [guideCtx, brandGuideItems] = await Promise.all([
      loadGuidePlaceholderContextForBrand(prisma, tenantId, {
        brandSlug: brandSlug || undefined,
      }),
      loadCancellationGuideItemsForBrand(prisma, tenantId, {
        brandSlug: brandSlug || undefined,
      }),
    ]);
    const sectionsMerged = applyCancellationGuideBrandOverride(sectionsRaw, brandGuideItems);
    const sections = expandGuideSections(sectionsMerged, guideCtx);
    const infoLinkText =
      cfg.infoLinkText?.trim() || '[필수] 예약 안내 및 개인정보 제3자 제공 동의';
    res.json({ sections, infoLinkText, formTitle });
  } catch (err) {
    console.error('public-guide error:', err);
    res.json({
      sections: DEFAULT_GUIDE_SECTIONS,
      infoLinkText: '[필수] 예약 안내 및 개인정보 제3자 제공 동의',
      formTitle: '발주서',
    });
  }
});

/** 공개: 고객 발주서 — 전문 시공 옵션 목록 (활성만, 정렬) */
router.get('/professional-options', async (req, res) => {
  try {
    const tenantId = await resolvePublicTenantIdFromRequest(req);
    const items = await prisma.professionalSpecialtyOption.findMany({
      where: {
        tenantId,
        isActive: true,
        OR: [{ parentId: null }, { parent: { isActive: true } }],
      },
      orderBy: profOptionOrderBy,
      select: profOptionSelectPublic,
    });
    res.json({ items });
  } catch (err) {
    console.error('professional-options list error:', err);
    res.status(500).json({ error: '전문 시공 옵션을 불러올 수 없습니다.' });
  }
});

/**
 * 추가 시공 「눌러서 넣기」 이름 목록 — 설정 없이, 전에 적은 이름과 전문 시공 옵션 이름을 모아 준다.
 * 금액은 저장해 두는 값이 아니라 그 이름으로 마지막에 적은 금액(참고용)이다.
 */
router.get(
  '/extra-work-names',
  authMiddleware,
  requireStaffPermission('inquiry.view', 'inquiry.edit.basic', 'inquiry.edit.marketer', 'orderform.issue'),
  async (req, res) => {
    try {
      const user = (req as unknown as { user: AuthPayload }).user;
      const tenantId = await requireTenantIdFromAuth(res, user);
      if (!tenantId) return;
      const [forms, options, priceItems] = await Promise.all([
        prisma.orderForm.findMany({
          where: { tenantId, extraWorks: { not: Prisma.DbNull } },
          orderBy: { createdAt: 'desc' },
          take: 300,
          select: { extraWorks: true },
        }),
        prisma.professionalSpecialtyOption.findMany({
          where: { tenantId, isActive: true, isGroup: false },
          orderBy: profOptionOrderBy,
          select: { label: true, priceAmount: true },
        }),
        prisma.telecrmPriceItem.findMany({
          where: { tenantId, isActive: true, category: { isActive: true, OR: [{ ownerUserId: null }, { ownerUserId: user.userId }] } },
          orderBy: [{ sortOrder: 'asc' }],
          take: 200,
          select: { name: true },
        }),
      ]);
      const out: Array<{ name: string; lastAmountWon: number | null; kind: 'used' | 'option' }> = [];
      const seen = new Set<string>();
      const push = (rawName: string, lastAmountWon: number | null, kind: 'used' | 'option') => {
        const name = rawName.trim().slice(0, ORDER_FORM_EXTRA_WORK_NAME_MAX);
        const key = name.replace(/\s+/g, '').toLowerCase();
        if (!name || seen.has(key) || out.length >= 60) return;
        seen.add(key);
        out.push({ name, lastAmountWon, kind });
      };
      // 많이 쓴 이름이 앞에 오도록 — 횟수 순, 같으면 최근 순
      const counts = new Map<string, { name: string; count: number; lastAmountWon: number; firstSeen: number }>();
      let seq = 0;
      for (const form of forms) {
        for (const line of publicExtraWorkLines(form.extraWorks) ?? []) {
          const key = line.name.replace(/\s+/g, '').toLowerCase();
          const hit = counts.get(key);
          if (hit) hit.count += 1;
          else counts.set(key, { name: line.name, count: 1, lastAmountWon: line.amountWon, firstSeen: seq++ });
        }
      }
      for (const row of [...counts.values()].sort((a, b) => b.count - a.count || a.firstSeen - b.firstSeen)) {
        push(row.name, row.lastAmountWon, 'used');
      }
      for (const name of ORDER_FORM_EXTRA_WORK_SUGGESTED_NAMES) push(name, null, 'used');
      for (const item of priceItems) push(item.name, null, 'used');
      // 「담당 마케터에게 별도 문의」처럼 시공 이름이 아닌 안내 문구는 뺀다
      for (const opt of options) if (!/문의|상담/.test(opt.label)) push(opt.label, null, 'option');
      res.json({ items: out });
    } catch (err) {
      console.error('extra-work-names error:', err);
      res.status(500).json({ error: '추가 시공 이름 목록을 불러올 수 없습니다.' });
    }
  },
);

/** 관리자/마케터: 전문 시공 옵션 전체 (비활성 포함) — 접수 수정·발주에도 필요 */
router.get(
  '/professional-options/all',
  authMiddleware,
  requireStaffPermission(
    'inquiry.view',
    'inquiry.edit.basic',
    'inquiry.edit.marketer',
    'orderform.issue',
    'orderform.formConfig',
  ),
  async (req, res) => {
    try {
      const user = (req as unknown as { user: AuthPayload }).user;
      const tenantId = await requireTenantIdFromAuth(res, user);
      if (!tenantId) return;
      const items = await prisma.professionalSpecialtyOption.findMany({
        where: { tenantId },
        orderBy: profOptionOrderBy,
        select: profOptionSelectListRow,
      });
      res.json({ items });
    } catch (err) {
      console.error('professional-options/all error:', err);
      res.status(500).json({ error: '전문 시공 옵션을 불러올 수 없습니다.' });
    }
  },
);

/** 관리자/마케터: 전문 시공 옵션 추가 */
router.post('/professional-options', authMiddleware, requireStaffPermission('orderform.formConfig'), async (req, res) => {
  const body = req.body as {
    id?: string;
    label?: string;
    parentId?: string | null;
    isGroup?: boolean;
    priceHint?: string;
    priceAmount?: unknown;
    emoji?: string;
    color?: string;
    sortOrder?: number;
    isActive?: boolean;
  };
  const label = String(body.label ?? '').trim();
  if (!label) {
    res.status(400).json({ error: '항목명을 입력해주세요.' });
    return;
  }
  const color = normalizeHexColor(String(body.color ?? '#6b7280'));
  if (!color) {
    res.status(400).json({ error: '색상은 #RRGGBB 형식(예: #2563eb)으로 입력해주세요.' });
    return;
  }
  const parentId =
    body.parentId == null || body.parentId === '' ? null : String(body.parentId).trim() || null;
  const isGroupRoot = Boolean(body.isGroup);
  const priceHint = body.priceHint != null ? String(body.priceHint).trim() : '';
  const priceAmount = parseBodyInt(body.priceAmount);
  const emoji = body.emoji != null ? String(body.emoji).trim().slice(0, 8) : '';
  const sortOrder = body.sortOrder != null && Number.isFinite(Number(body.sortOrder)) ? Number(body.sortOrder) : 0;
  const isActive = body.isActive !== false;
  const user = (req as unknown as { user: AuthPayload }).user;
  const tenantId = await requireTenantIdFromAuth(res, user);
  if (!tenantId) return;
  const providedId = typeof body.id === 'string' ? body.id.trim() : '';
  const optionId = providedId || randomUUID();

  try {
    if (parentId) {
      const p = await prisma.professionalSpecialtyOption.findUnique({
        where: profOptionKey(tenantId, parentId),
      });
      if (!p) {
        res.status(400).json({ error: '상위 항목을 찾을 수 없습니다.' });
        return;
      }
      const parentDepth = await professionalOptionDepthFromRoot(prisma, tenantId, parentId);
      if (parentDepth > 1) {
        res.status(400).json({
          error: '하위는 최대 2단계까지입니다. (대분류 → 중간 항목 → 세부 금액)',
        });
        return;
      }
      if (!p.parentId && !p.isGroup) {
        await prisma.professionalSpecialtyOption.update({
          where: profOptionKey(tenantId, parentId),
          data: { isGroup: true },
        });
      }
    }

    const isGroup = parentId ? false : isGroupRoot;
    const finalPrice =
      parentId != null
        ? priceAmount != null && priceAmount >= 0
          ? priceAmount
          : null
        : isGroup
          ? null
          : priceAmount != null && priceAmount >= 0
            ? priceAmount
            : null;

    const created = await prisma.professionalSpecialtyOption.create({
      data: {
        tenantId,
        id: optionId,
        parentId,
        isGroup,
        label,
        priceHint: priceHint || null,
        priceAmount: finalPrice,
        emoji: emoji || null,
        color,
        sortOrder,
        isActive,
      },
    });
    res.json(created);
  } catch (err) {
    console.error('professional-options create error:', err);
    res.status(500).json({ error: '추가에 실패했습니다.' });
  }
});

/** 관리자/마케터: 전문 시공 옵션 수정 */
router.patch('/professional-options/:id', authMiddleware, requireStaffPermission('orderform.formConfig'), async (req, res) => {
  const { id } = req.params;
  const body = req.body as {
    label?: string;
    parentId?: string | null;
    isGroup?: boolean;
    priceHint?: string;
    priceAmount?: unknown;
    emoji?: string;
    color?: string;
    sortOrder?: number;
    isActive?: boolean;
  };
  const user = (req as unknown as { user: AuthPayload }).user;
  const tenantId = await requireTenantIdFromAuth(res, user);
  if (!tenantId) return;
  const existing = await prisma.professionalSpecialtyOption.findUnique({
    where: profOptionKey(tenantId, id),
  });
  if (!existing) {
    res.status(404).json({ error: '항목을 찾을 수 없습니다.' });
    return;
  }
  const data: Prisma.ProfessionalSpecialtyOptionUpdateInput = {};
  if (body.label !== undefined) {
    const l = String(body.label).trim();
    if (!l) {
      res.status(400).json({ error: '항목명을 입력해주세요.' });
      return;
    }
    data.label = l;
  }
  if (body.parentId !== undefined) {
    const pId =
      body.parentId == null || body.parentId === '' ? null : String(body.parentId).trim() || null;
    if (pId) {
      if (pId === id) {
        res.status(400).json({ error: '자기 자신을 상위로 둘 수 없습니다.' });
        return;
      }
      const p = await prisma.professionalSpecialtyOption.findUnique({
        where: profOptionKey(tenantId, pId),
      });
      if (!p) {
        res.status(400).json({ error: '상위 항목을 찾을 수 없습니다.' });
        return;
      }
      const parentDepth = await professionalOptionDepthFromRoot(prisma, tenantId, pId);
      if (parentDepth > 1) {
        res.status(400).json({
          error: '하위는 최대 2단계까지입니다. (대분류 → 중간 항목 → 세부 금액)',
        });
        return;
      }
      data.parent = { connect: profOptionKey(tenantId, pId) };
      data.isGroup = false;
    } else {
      data.parent = { disconnect: true };
    }
  }
  if (body.isGroup !== undefined && !existing.parentId) {
    data.isGroup = Boolean(body.isGroup);
  }
  if (body.priceHint !== undefined) data.priceHint = String(body.priceHint).trim();
  if (body.emoji !== undefined) {
    const e = String(body.emoji).trim().slice(0, 8);
    data.emoji = e.length ? e : null;
  }
  if (body.color !== undefined) {
    const c = normalizeHexColor(String(body.color));
    if (!c) {
      res.status(400).json({ error: '색상은 #RRGGBB 형식으로 입력해주세요.' });
      return;
    }
    data.color = c;
  }
  if (body.sortOrder !== undefined && Number.isFinite(Number(body.sortOrder))) {
    data.sortOrder = Number(body.sortOrder);
  }
  if (body.isActive !== undefined) data.isActive = Boolean(body.isActive);
  if (body.priceAmount !== undefined) {
    const n = parseBodyInt(body.priceAmount);
    if (n != null && n < 0) {
      res.status(400).json({ error: '가격은 0 이상이어야 합니다.' });
      return;
    }
    if (existing.parentId) {
      data.priceAmount = n != null && n >= 0 ? n : null;
    } else {
      const willBeGroup =
        'isGroup' in data && data.isGroup !== undefined
          ? Boolean(data.isGroup)
          : body.isGroup !== undefined
            ? Boolean(body.isGroup)
            : existing.isGroup;
      data.priceAmount = willBeGroup ? null : n != null && n >= 0 ? n : null;
    }
  }
  if (!existing.parentId) {
    const nextIsGroup =
      'isGroup' in data && data.isGroup !== undefined
        ? Boolean(data.isGroup)
        : body.isGroup !== undefined
          ? Boolean(body.isGroup)
          : existing.isGroup;
    if (nextIsGroup) {
      data.priceAmount = null;
    }
  }
  if (Object.keys(data).length === 0) {
    res.status(400).json({ error: '수정할 항목이 없습니다.' });
    return;
  }
  try {
    if (body.isActive === true) {
      await ensureProfessionalOptionAncestorChainActive(prisma, tenantId, existing.parentId);
    }
    const updated = await prisma.professionalSpecialtyOption.update({
      where: profOptionKey(tenantId, id),
      data,
    });
    if (body.isActive === false) {
      const descendantIds = await collectProfessionalOptionDescendantIds(prisma, tenantId, id);
      if (descendantIds.length) {
        await prisma.professionalSpecialtyOption.updateMany({
          where: { tenantId, id: { in: descendantIds } },
          data: { isActive: false },
        });
      }
    }
    res.json(updated);
  } catch (err) {
    console.error('professional-options patch error:', err);
    res.status(500).json({ error: '수정에 실패했습니다.' });
  }
});

/** 관리자/마케터: 전문 시공 옵션 삭제 */
router.delete('/professional-options/:id', authMiddleware, requireStaffPermission('orderform.formConfig'), async (req, res) => {
  const { id } = req.params;
  const user = (req as unknown as { user: AuthPayload }).user;
  const tenantId = await requireTenantIdFromAuth(res, user);
  if (!tenantId) return;
  try {
    const row = await prisma.professionalSpecialtyOption.findUnique({
      where: profOptionKey(tenantId, id),
      select: { parentId: true },
    });
    const pId = row?.parentId;
    await prisma.professionalSpecialtyOption.delete({ where: profOptionKey(tenantId, id) });
    if (pId) {
      const remain = await prisma.professionalSpecialtyOption.count({
        where: { tenantId, parentId: pId },
      });
      if (remain === 0) {
        const parent = await prisma.professionalSpecialtyOption.findUnique({
          where: profOptionKey(tenantId, pId),
          select: { parentId: true, isGroup: true },
        });
        if (parent && !parent.parentId) {
          await prisma.professionalSpecialtyOption.update({
            where: profOptionKey(tenantId, pId),
            data: { isGroup: false },
          });
        }
      }
    }
    res.json({ ok: true });
  } catch {
    res.status(404).json({ error: '항목을 찾을 수 없습니다.' });
  }
});

const orderFormCreatedBySelect = {
  select: { id: true, name: true, role: true },
} as const;

/** Inquiry 행 → 고객 폼 프리필용 형태 */
const pendingInquiryForFormSelect = {
  customerName: true,
  customerPhone: true,
  customerPhone2: true,
  customerEmail: true,
  address: true,
  addressDetail: true,
  areaPyeong: true,
  areaBasis: true,
  exclusiveAreaSqm: true,
  propertyType: true,
  roomCount: true,
  bathroomCount: true,
  balconyCount: true,
  kitchenCount: true,
  preferredDate: true,
  preferredTime: true,
  preferredTimeDetail: true,
  buildingType: true,
  moveInTiming: true,
  moveInDate: true,
  moveInDateUndecided: true,
  memo: true,
  id: true,
  source: true,
} satisfies Prisma.InquirySelect;

type EditableOrderForm = Prisma.OrderFormGetPayload<{
  include: { inquiries: { select: typeof pendingInquiryForFormSelect } };
}>;

async function mapPendingInquiry(
  tenantId: string,
  row: {
    id: string;
    source: string | null;
    customerName: string;
    customerPhone: string;
    customerPhone2: string | null;
    customerEmail: string | null;
    address: string;
    addressDetail: string | null;
    areaPyeong: number | null;
    areaBasis: string | null;
    exclusiveAreaSqm: number | null;
    propertyType: string | null;
    roomCount: number | null;
    bathroomCount: number | null;
    balconyCount: number | null;
    kitchenCount: number | null;
    preferredDate: Date | null;
    preferredTime: string | null;
    preferredTimeDetail: string | null;
    buildingType: string | null;
    moveInTiming: import('@prisma/client').MoveInTiming | null;
    moveInDate: Date | null;
    moveInDateUndecided: boolean;
    memo: string | null;
  },
) {
  const crm = await loadPendingInquiryCrmPrefill(prisma, tenantId, row.id, row.source);
  // 일반 발급으로 자동 생성된 플레이스홀더 주소는 고객에게 빈 값으로 노출(주소 검색 가능하게)
  const addressForForm = customerFormAddressFromInquiry(row.address);
  return attachPendingInquiryCrm(
    {
      customerName: row.customerName,
      customerPhone: row.customerPhone,
      customerPhone2: row.customerPhone2,
      customerEmail: row.customerEmail,
      address: addressForForm,
      addressDetail: row.addressDetail,
      areaPyeong: row.areaPyeong,
      areaBasis: row.areaBasis,
      exclusiveAreaSqm: row.exclusiveAreaSqm ?? null,
      propertyType: row.propertyType,
      roomCount: row.roomCount,
      bathroomCount: row.bathroomCount,
      balconyCount: row.balconyCount,
      kitchenCount: row.kitchenCount,
      preferredDate: dateToKstYmd(row.preferredDate),
      preferredTime: row.preferredTime,
      preferredTimeDetail: row.preferredTimeDetail,
      buildingType: row.buildingType,
      moveInTiming: row.moveInTiming,
      moveInDate: dateToKstYmd(row.moveInDate),
      moveInDateUndecided: row.moveInDateUndecided,
      memo: row.memo,
    },
    crm,
  );
}

/** 미제출 발주서 편집 가능 페이로드(고객 `/order/:token`·마케터 편집기 공용) */
const orderFormOperatingCompanySelect = operatingCompanySummarySelect;

function mapOrderFormOperatingCompany<T extends { operatingCompany?: Parameters<typeof toOperatingCompanyPublicSummary>[0] | null }>(
  row: T,
): T {
  if (!row.operatingCompany) return row;
  return {
    ...row,
    operatingCompany: toOperatingCompanyPublicSummary(row.operatingCompany),
  };
}

async function buildEditableOrderPayload(
  form: EditableOrderForm,
  brandSlug?: string | null,
  opts?: { overrideTemplateId?: string | null },
) {
  const pendingRow = form.inquiries[0];
  const pendingInquiry = pendingRow ? await mapPendingInquiry(form.tenantId, pendingRow) : null;

  const [options, professionalOptions, formConfig, tenantFormCfg, template, publicBranding] =
    await Promise.all([
      prisma.estimateOption.findMany({
        where: { tenantId: form.tenantId, isActive: true },
        orderBy: { sortOrder: 'asc' },
      }),
      prisma.professionalSpecialtyOption.findMany({
        where: {
          tenantId: form.tenantId,
          isActive: true,
          OR: [{ parentId: null }, { parent: { isActive: true } }],
        },
        orderBy: profOptionOrderBy,
        select: profOptionSelectPublic,
      }),
      resolvePublicFormConfigForOrderForm(prisma, form.tenantId, form.operatingCompanyId, {
        preferredDateYmd: normalizeGuidePreferredDateYmd(form.preferredDate),
      }),
      getOrCreateOrderFormConfig(prisma, form.tenantId),
      getPublicTemplateForForm(
        prisma,
        form.tenantId,
        opts?.overrideTemplateId?.trim() || form.templateId,
      ),
      resolvePublicBrandingForCustomer({
        db: prisma,
        tenantId: form.tenantId,
        operatingCompanyId: form.operatingCompanyId,
        brandSlug,
      }),
    ]);
  const tenantFillRulesRaw = tenantFormCfg.issueFillRules;
  const publicCompanyTrust = await resolvePublicOrderFormCompanyTrust({
    db: prisma,
    tenantId: form.tenantId,
    operatingCompanyId: form.operatingCompanyId,
    displayNameFallback: publicBranding?.displayName ?? null,
  });
  return {
    id: form.id,
    token: form.token,
    publicBranding,
    publicCompanyTrust,
    customerName: form.customerName,
    customerPhone: form.customerPhone,
    totalAmount: form.totalAmount,
    depositAmount: form.depositAmount,
    balanceAmount: form.balanceAmount,
    ...(() => {
      const extraWorks = publicExtraWorkLines(form.extraWorks);
      return extraWorks ? { extraWorks, baseAmount: form.baseAmount ?? null } : {};
    })(),
    optionNote: form.optionNote,
    preferredDate: form.preferredDate,
    extraWorkNotice: form.extraWorkNotice === true,
    preferredTime: form.preferredTime,
    preferredTimeDetail: form.preferredTimeDetail,
    areaPyeong: form.areaPyeong,
    areaBasis: form.areaBasis,
    options: options.map((o) => ({ name: o.name, extraAmount: o.extraAmount })),
    professionalOptions,
    formConfig,
    fillRules: toPublicFillRules(mergeOrderFormFillRules(tenantFillRulesRaw)),
    template,
    customAnswers: omitPreviewCleaningKind(
      form.token,
      (form.customerAnswers as Record<string, unknown> | null) ?? null,
    ),
    prefillAnswers: omitPreviewCleaningKind(
      form.token,
      (form.prefillAnswers as Record<string, unknown> | null) ?? null,
    ),
    draftCustomerSpecialNotes: form.customerSpecialNotes,
    pendingInquiry,
  };
}

/** 편집기 iframe용 미리보기 토큰 접두사 — 테넌트마다 별도 발주서 행 (레거시 단일 토큰은 목록에서만 제외) */
export const DESIGNER_PREVIEW_TOKEN_PREFIX = 'skct_designer_preview';
/** @deprecated 멀티테넌트 이전 단일 토큰 — 신규는 `designerPreviewOrderTokenForTenant` */
export const DESIGNER_PREVIEW_ORDER_TOKEN = 'skct_designer_preview_v1';

export function designerPreviewOrderTokenForTenant(tenantId: string): string {
  return `${DESIGNER_PREVIEW_TOKEN_PREFIX}_${tenantId.replace(/-/g, '')}`;
}

export function isDesignerPreviewOrderToken(token: string): boolean {
  return token.startsWith(DESIGNER_PREVIEW_TOKEN_PREFIX);
}

/** 미리보기 고정 행에 남은 청소 종류는 손님 첫 화면을 미리 고르면 안 된다. */
function omitPreviewCleaningKind(
  token: string,
  answers: Record<string, unknown> | null,
): Record<string, unknown> | null {
  if (!answers || !isDesignerPreviewOrderToken(token)) return answers;
  if (!(ORDER_FORM_CLEANING_KIND_FIELD_KEY in answers)) return answers;
  const next = { ...answers };
  delete next[ORDER_FORM_CLEANING_KIND_FIELD_KEY];
  return next;
}

/** 발주서 목록·상세에서 미리보기 행 제외 */
const excludeDesignerPreviewTokens: Prisma.StringFilter = {
  not: { startsWith: DESIGNER_PREVIEW_TOKEN_PREFIX },
};

/** 견적 설정·추가 옵션 반영해 미리보기 발주서 금액 동기화 (32평 기준) */
async function upsertDesignerPreviewOrderForm(
  createdById: string,
  tenantId: string,
  requestedTemplateId?: string | null,
) {
  const DEMO_PYEONG = 32;
  const ec = await getOrCreateEstimateConfig(prisma, tenantId);
  const pricePer = ec?.pricePerPyeong ?? 8000;
  const deposit = ec?.depositAmount ?? 20000;
  const extras = await prisma.estimateOption.aggregate({
    where: { tenantId, isActive: true },
    _sum: { extraAmount: true },
  });
  const extraSum = extras._sum.extraAmount ?? 0;
  const totalAmount = computeEstimateTotalFromPyeong(DEMO_PYEONG, pricePer, ec?.minimumTotalAmount ?? 0) + extraSum;
  const balanceAmount = Math.max(0, totalAmount - deposit);
  const previewToken = designerPreviewOrderTokenForTenant(tenantId);
  const tenantRow = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: { name: true },
  });
  if (tenantRow) {
    await ensureDefaultOrderFormTemplate(
      prisma,
      tenantId,
      ORDER_FORM_CONFIG_DEFAULTS.formTitle,
    );
    await ensureAirconOrderFormTemplate(prisma, tenantId);
  }
  const existing = await prisma.orderForm.findFirst({
    where: { tenantId, token: previewToken },
  });
  const requestedTid = requestedTemplateId?.trim() || '';
  let resolvedTemplate: { id: string; version: number } | null | 'invalid' = null;
  if (requestedTid) {
    const picked = await prisma.orderFormTemplate.findFirst({
      where: { id: requestedTid, tenantId, status: { not: 'ARCHIVED' } },
      select: { id: true, version: true },
    });
    resolvedTemplate = picked ?? (await resolveIssueTemplate(prisma, tenantId, null));
  } else if (!existing?.templateId) {
    resolvedTemplate = await resolveIssueTemplate(prisma, tenantId, null);
  }
  const templatePatch =
    resolvedTemplate && resolvedTemplate !== 'invalid'
      ? { templateId: resolvedTemplate.id, templateVersion: resolvedTemplate.version }
      : {};
  if (!existing) {
    const operatingCompanyId = await resolveInquiryOperatingCompanyId({
      tx: prisma,
      tenantId,
      userId: createdById,
      userRole: 'ADMIN',
    });
    return prisma.orderForm.create({
      data: {
        tenantId,
        operatingCompanyId,
        token: previewToken,
        customerName: '미리보기(고객용)',
        customerPhone: '010-0000-0000',
        totalAmount,
        depositAmount: deposit,
        balanceAmount,
        createdById,
        ...templatePatch,
        ...reviewPaybackTokenCreateField(),
      },
    });
  }
  const previewAnswers = omitPreviewCleaningKind(
    previewToken,
    (existing.customerAnswers as Record<string, unknown> | null) ?? null,
  );
  const previewPrefill = omitPreviewCleaningKind(
    previewToken,
    (existing.prefillAnswers as Record<string, unknown> | null) ?? null,
  );
  return prisma.orderForm.update({
    where: { id: existing.id },
    data: {
      totalAmount,
      depositAmount: deposit,
      balanceAmount,
      ...templatePatch,
      ...(previewAnswers !== existing.customerAnswers
        ? { customerAnswers: (previewAnswers ?? undefined) as Prisma.InputJsonValue | undefined }
        : {}),
      ...(previewPrefill !== existing.prefillAnswers
        ? { prefillAnswers: (previewPrefill ?? undefined) as Prisma.InputJsonValue | undefined }
        : {}),
    },
  });
}

/** 관리자/마케터: 고객 발주서 편집 화면용 고정 미리보기 토큰 (없으면 생성, 호출 시 금액 동기화) */
router.get('/designer-preview-token', authMiddleware, requireStaffPermission('orderform.formConfig'), async (req, res) => {
  const user = (req as unknown as { user: AuthPayload }).user;
  const tenantId = await requireTenantIdFromAuth(res, user);
  if (!tenantId) return;
  const { userId } = user;
  try {
    const requestedTemplateId =
      typeof req.query.templateId === 'string' ? req.query.templateId.trim() : '';
    const form = await upsertDesignerPreviewOrderForm(userId, tenantId, requestedTemplateId || null);
    res.json({ token: form.token, templateId: form.templateId });
  } catch (e) {
    console.error('[designer-preview-token]', e);
    res.status(500).json({ error: '미리보기 발주서를 준비하지 못했습니다.' });
  }
});

/**
 * 발주서 목록 응답 상한 — 운영 DB 누적 시 전량 로드로 첫 페인트가 멈추는 것을 방지.
 * 더 많은 과거가 필요하면 필터(기간·고객명·발급자)로 좁힌다.
 */
/** 관리자/마케터: 발주서 목록 (발급일·담당·제출 상태 필터) */
router.get('/', authMiddleware, requireStaffPermission('orderform.issue', 'orderform.edit'), async (req, res) => {
  const user = (req as unknown as { user: AuthPayload }).user;
  const tenantId = await requireTenantIdFromAuth(res, user);
  if (!tenantId) return;
  const q = req.query as Record<string, string | undefined>;
  const dateRange = createdAtRangeFromListQuery({
    datePreset: q.datePreset,
    month: q.month,
    day: q.day,
    fromYmd: q.fromYmd,
    toYmd: q.toYmd,
  });
  const kstHour = parseKstHourQuery(q.kstHour);
  const kstTimeField = q.kstTimeField === 'submitted' ? 'submitted_at' : 'created_at';
  const createdById =
    typeof q.createdById === 'string' && /^[0-9a-f-]{36}$/i.test(q.createdById.trim())
      ? q.createdById.trim()
      : undefined;
  const customerName = typeof q.customerName === 'string' ? q.customerName.trim() : '';
  const submitStatusRaw = typeof q.submitStatus === 'string' ? q.submitStatus.trim().toLowerCase() : 'all';
  const submitStatus =
    submitStatusRaw === 'pending' || submitStatusRaw === 'submitted' ? submitStatusRaw : 'all';

  const where: Prisma.OrderFormWhereInput = {
    tenantId,
    token: excludeDesignerPreviewTokens,
  };
  if (dateRange) {
    where.createdAt = { gte: dateRange.gte, lte: dateRange.lte };
  }
  if (createdById) {
    where.createdById = createdById;
  }
  if (customerName) {
    where.customerName = { contains: customerName, mode: 'insensitive' };
  }
  if (submitStatus === 'pending') {
    where.submittedAt = null;
  } else if (submitStatus === 'submitted') {
    where.submittedAt = { not: null };
  }
  if (kstHour !== undefined && dateRange) {
    const matchedIds = await orderFormIdsMatchingKstHour({
      tenantId,
      gte: dateRange.gte,
      lte: dateRange.lte,
      kstHour,
      timeColumn: kstTimeField,
    });
    where.id = {
      in: matchedIds.length > 0 ? matchedIds : ['00000000-0000-0000-0000-000000000000'],
    };
  }

  const parsedLimit = Number.parseInt(String(q.limit ?? '30'), 10);
  const parsedOffset = Number.parseInt(String(q.offset ?? '0'), 10);
  const take = Number.isFinite(parsedLimit) ? Math.min(100, Math.max(1, parsedLimit)) : 30;
  const skip = Number.isFinite(parsedOffset) ? Math.max(0, parsedOffset) : 0;

  const [list, issuers] = await Promise.all([
    prisma.orderForm.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take,
      skip,
      include: {
        inquiries: { take: 1 },
        createdBy: orderFormCreatedBySelect,
        operatingCompany: { select: orderFormOperatingCompanySelect },
        submissionEmailLog: {
          select: { status: true, toEmail: true, lastError: true, sentAt: true },
        },
      },
    }),
    prisma.user.findMany({
      where: { tenantId, isActive: true, role: { in: ['ADMIN', 'MARKETER'] } },
      select: { id: true, name: true, email: true, role: true },
      orderBy: [{ role: 'asc' }, { name: 'asc' }],
    }),
  ]);
  const total =
    list.length < take ? skip + list.length : await prisma.orderForm.count({ where });

  const issuerOptions = issuers.map((u) => ({
    id: u.id,
    role: u.role,
    label:
      u.role === 'ADMIN'
        ? (u.name?.trim() ? `관리자 · ${u.name.trim()}` : `관리자 · ${u.email}`)
        : (u.name?.trim() || u.email || u.id),
  }));

  const items = await attachReviewPaybackTokensToOrderForms(prisma, list);
  const sendMap = await loadOrderLinkSendMap(tenantId, list.map((row) => row.id));
  const itemsWithEmail = items.map(({ submissionEmailLog, ...row }) =>
    mapOrderFormOperatingCompany({
      ...row,
      submissionEmail: serializeSubmissionEmailLog(submissionEmailLog),
      orderLinkSend: sendMap.get(row.id) ?? null,
    }),
  );
  res.json({ items: itemsWithEmail, issuers: issuerOptions, total });
});

/** 관리자/마케터: 고객 제출 원본 스냅샷(제출 시점 저장 JSON). 미제출이거나 레거시면 null */
router.get('/:id/customer-submission', authMiddleware, requireStaffPermission('orderform.issue', 'orderform.edit'), async (req, res) => {
  const user = (req as unknown as { user: AuthPayload }).user;
  const tenantId = await requireTenantIdFromAuth(res, user);
  if (!tenantId) return;
  const rawId = typeof req.params.id === 'string' ? req.params.id.trim() : '';
  if (!/^[0-9a-f-]{36}$/i.test(rawId)) {
    res.status(400).json({ error: '유효한 발주서 id가 필요합니다.' });
    return;
  }
  const row = await prisma.orderForm.findFirst({
    where: { id: rawId, tenantId, token: excludeDesignerPreviewTokens },
    select: {
      customerSubmissionSnapshot: true,
      submittedAt: true,
      template: { select: { customerWizardJson: true } },
    },
  });
  if (!row) {
    res.status(404).json({ error: '발주서를 찾을 수 없습니다.' });
    return;
  }
  res.json({
    submittedAt: row.submittedAt,
    snapshot: humanizeCustomerSubmissionSnapshot(
      row.customerSubmissionSnapshot ?? null,
      resolveCustomerPages(row.template?.customerWizardJson),
    ),
  });
});

/** 관리자/마케터: 고객 제출 확인 메일 재발송(브랜드 SMTP 필수, 공통 폴백 없음) */
router.post('/:id/resend-submission-email', authMiddleware, requireStaffPermission('orderform.edit'), async (req, res) => {
  const user = (req as unknown as { user: AuthPayload }).user;
  const tenantId = await requireTenantIdFromAuth(res, user);
  if (!tenantId) return;
  const rawId = typeof req.params.id === 'string' ? req.params.id.trim() : '';
  if (!/^[0-9a-f-]{36}$/i.test(rawId)) {
    res.status(400).json({ error: '유효한 발주서 id가 필요합니다.' });
    return;
  }
  const form = await prisma.orderForm.findFirst({
    where: { id: rawId, tenantId, token: excludeDesignerPreviewTokens },
    select: {
      id: true,
      submittedAt: true,
      customerEmail: true,
      customerName: true,
      operatingCompanyId: true,
      preferredDate: true,
      preferredTime: true,
      totalAmount: true,
      depositAmount: true,
      balanceAmount: true,
    },
  });
  if (!form) {
    res.status(404).json({ error: '발주서를 찾을 수 없습니다.' });
    return;
  }
  if (!form.submittedAt) {
    res.status(400).json({ error: '제출 완료된 발주서만 확인 메일을 발송할 수 있습니다.' });
    return;
  }
  const email = form.customerEmail?.trim() ?? '';
  if (!email) {
    res.status(400).json({ error: '고객 이메일이 없습니다. 제출 원본을 확인해 주세요.' });
    return;
  }
  const linkedInquiry = await prisma.inquiry.findFirst({
    where: { tenantId, orderFormId: form.id },
    orderBy: { createdAt: 'desc' },
    select: { inquiryNumber: true },
  });
  const result = await sendOrderFormSubmissionConfirmationEmail({
    tenantId,
    orderFormId: form.id,
    operatingCompanyId: form.operatingCompanyId,
    customerEmail: email,
    customerName: form.customerName,
    inquiryNumber: linkedInquiry?.inquiryNumber ?? null,
    preferredDateYmd: form.preferredDate?.trim() || '',
    preferredTime: form.preferredTime?.trim() || '',
    totalAmount: form.totalAmount,
    depositAmount: form.depositAmount,
    balanceAmount: form.balanceAmount,
  });
  const log = await prisma.orderFormSubmissionEmailLog.findFirst({
    where: { tenantId, orderFormId: form.id },
    select: { status: true, toEmail: true, lastError: true, sentAt: true },
  });
  res.json({
    ok: result.status === 'SENT',
    status: result.status,
    submissionEmail: serializeSubmissionEmailLog(log),
    additionalResults: result.additionalResults,
  });
});

/** 관리자/마케터: 발주 링크 알림톡 수동 발송 */
router.post(
  '/:id/alimtalk/order-link',
  authMiddleware,
  requireStaffPermission('orderform.issue', 'orderform.edit'),
  requireFeature(ALIMTALK_MODULE_ID),
  async (req, res) => {
    const user = (req as unknown as { user: AuthPayload }).user;
    const tenantId = await requireTenantIdFromAuth(res, user);
    if (!tenantId) return;
    const rawId = typeof req.params.id === 'string' ? req.params.id.trim() : '';
    if (!/^[0-9a-f-]{36}$/i.test(rawId)) {
      res.status(400).json({ error: '유효한 발주서 id가 필요합니다.' });
      return;
    }
    const body = req.body as { toPhone?: string | null };
    const result = await triggerAlimtalkOrderLink({
      tenantId,
      orderFormId: rawId,
      toPhone: body?.toPhone,
      actorUserId: user.userId,
    });
    if (!result.ok) {
      const smsAvailable = await orderLinkSmsAvailableFor(tenantId, rawId, body?.toPhone);
      res.status(400).json({
        error: publicOrderLinkSendMessage(result.error) ?? '알림톡 발송에 실패했습니다.',
        smsAvailable,
      });
      return;
    }
    res.json({
      ok: true,
      logId: result.logId,
      messageId: result.messageId,
      chargeStatus: result.chargeStatus,
      publicUrl: result.publicUrl,
    });
  },
);

function orderFormIdParam(raw: unknown): string | null {
  const id = typeof raw === 'string' ? raw.trim() : '';
  return /^[0-9a-f-]{36}$/i.test(id) ? id : null;
}

async function orderLinkSmsAvailableFor(
  tenantId: string,
  orderFormId: string,
  toPhone: string | null | undefined,
): Promise<boolean> {
  if (typeof toPhone === 'string' && toPhone.trim()) return orderLinkSmsAvailable(toPhone);
  const form = await prisma.orderForm.findFirst({
    where: { id: orderFormId, tenantId },
    select: { customerPhone: true },
  });
  return orderLinkSmsAvailable(form?.customerPhone);
}

/** 관리자/마케터: 발주 안내 문자 미리보기 */
router.get(
  '/:id/sms/order-link/preview',
  authMiddleware,
  requireStaffPermission('orderform.issue', 'orderform.edit'),
  requireFeature(ALIMTALK_MODULE_ID),
  async (req, res) => {
    const user = (req as unknown as { user: AuthPayload }).user;
    const tenantId = await requireTenantIdFromAuth(res, user);
    if (!tenantId) return;
    const rawId = orderFormIdParam(req.params.id);
    if (!rawId) {
      res.status(400).json({ error: '유효한 발주서 id가 필요합니다.' });
      return;
    }
    const quote = await previewOrderLinkSms(tenantId, rawId);
    if (!quote.ok) {
      res.status(400).json({ error: quote.error });
      return;
    }
    res.json({
      toPhone: quote.toPhone,
      kind: quote.kind,
      priceKrw: quote.priceKrw,
      freeUnits: quote.freeUnits,
      subject: quote.subject,
      body: quote.body,
    });
  },
);

/** 관리자/마케터: 발주 안내를 문자로 1건 보낸다 */
router.post(
  '/:id/sms/order-link',
  authMiddleware,
  requireStaffPermission('orderform.issue', 'orderform.edit'),
  requireFeature(ALIMTALK_MODULE_ID),
  async (req, res) => {
    const user = (req as unknown as { user: AuthPayload }).user;
    const tenantId = await requireTenantIdFromAuth(res, user);
    if (!tenantId) return;
    const rawId = orderFormIdParam(req.params.id);
    if (!rawId) {
      res.status(400).json({ error: '유효한 발주서 id가 필요합니다.' });
      return;
    }
    const body = req.body as { toPhone?: string | null };
    const result = await sendOrderLinkSms(tenantId, rawId, body?.toPhone);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({
      ok: true,
      kind: result.kind,
      chargeStatus: result.chargeStatus,
      chargedKrw: result.chargedKrw,
    });
  },
);

/** 관리자/마케터: 발주 안내 최신 발송 상태 */
router.get(
  '/:id/alimtalk/order-link/status',
  authMiddleware,
  requireStaffPermission('orderform.issue', 'orderform.edit'),
  async (req, res) => {
    const user = (req as unknown as { user: AuthPayload }).user;
    const tenantId = await requireTenantIdFromAuth(res, user);
    if (!tenantId) return;
    const rawId = orderFormIdParam(req.params.id);
    if (!rawId) {
      res.status(400).json({ error: '유효한 발주서 id가 필요합니다.' });
      return;
    }
    const form = await prisma.orderForm.findFirst({
      where: { id: rawId, tenantId },
      select: { id: true },
    });
    if (!form) {
      res.status(404).json({ error: '발주서를 찾을 수 없습니다.' });
      return;
    }
    res.json({ orderLinkSend: await loadOrderLinkSend(tenantId, rawId) });
  },
);

/** 관리자/마케터: 접수 강제 매칭 후보(고객 제출 완료 발주서) */
router.get('/force-match-candidates', authMiddleware, requireStaffPermission('orderform.issue', 'orderform.edit'), async (req, res) => {
  const user = (req as unknown as { user: AuthPayload }).user;
  const tenantId = await requireTenantIdFromAuth(res, user);
  if (!tenantId) return;
  const q = req.query as Record<string, string | undefined>;
  const query = typeof q.query === 'string' ? q.query.trim() : '';
  const limitRaw = Number.parseInt(String(q.limit ?? '20'), 10);
  const limit = Number.isFinite(limitRaw) ? Math.min(60, Math.max(1, limitRaw)) : 20;

  const where: Prisma.OrderFormWhereInput = {
    tenantId,
    submittedAt: { not: null },
  };
  if (query) {
    where.OR = [
      { customerName: { contains: query, mode: 'insensitive' } },
      { customerPhone: { contains: query } },
      { token: { contains: query } },
    ];
  }

  const forms = await prisma.orderForm.findMany({
    where,
    orderBy: [{ submittedAt: 'desc' }, { createdAt: 'desc' }],
    take: limit,
    include: {
      inquiries: {
        orderBy: { updatedAt: 'desc' },
        take: 1,
        select: { id: true, status: true, inquiryNumber: true, customerName: true, customerPhone: true },
      },
      createdBy: orderFormCreatedBySelect,
    },
  });

  const items = forms.map((form) => {
    const linked = form.inquiries[0] ?? null;
    return {
      id: form.id,
      token: form.token,
      customerName: form.customerName,
      customerPhone: form.customerPhone,
      totalAmount: form.totalAmount,
      depositAmount: form.depositAmount,
      balanceAmount: form.balanceAmount,
      ...(publicExtraWorkLines(form.extraWorks)
        ? { extraWorks: publicExtraWorkLines(form.extraWorks), baseAmount: form.baseAmount ?? null }
        : {}),
      submittedAt: form.submittedAt,
      createdAt: form.createdAt,
      createdBy: form.createdBy,
      linkedInquiry: linked
        ? {
            id: linked.id,
            status: linked.status,
            inquiryNumber: linked.inquiryNumber,
            customerName: linked.customerName,
            customerPhone: linked.customerPhone,
          }
        : null,
    };
  });

  res.json({ items });
});

/** 관리자/마케터: 발주서 발급 (고객명, 견적 입력 → 링크 생성). `pendingInquiryId` 있으면 대기 접수에 발주서 연결  
 * `POST /` 는 `POST /:id/delete` 보다 **먼저** 등록해야 루트 경로가 잘못 매칭되지 않습니다. */
/** CRM 팀장 전달 메모를 접수 「마케터 메모」에 덧붙인다 — 실패해도 발급은 그대로 */
async function appendTeamLeaderMemoToInquiry(tenantId: string, inquiryId: string, raw: unknown): Promise<void> {
  const memo = typeof raw === 'string' ? raw.trim() : '';
  if (!memo) return;
  try {
    // 접수 「특이사항(관리자·팀장 공유)」에 [팀장 전달] 묶음으로 — 접수 수정·팀장 화면에 그대로 보인다
    await saveTeamLeaderMemoToInquiry(tenantId, inquiryId, memo);
  } catch (error) {
    console.error('[orderform] team leader memo save failed', error instanceof Error ? error.message : error);
  }
}

router.post('/', authMiddleware, requireStaffPermission('orderform.issue'), async (req, res) => {
  const authUser = (req as unknown as { user: AuthPayload }).user;
  const { userId, role, tenantId: authTenantId } = authUser;
  if (!authTenantId) {
    res.status(403).json({ error: '테넌트 업무 세션이 필요합니다.' });
    return;
  }
  const isStaffAdmin = await userHasStaffAdminAccess(authUser);
  const {
    customerName,
    customerPhone: customerPhoneRaw,
    totalAmount: totalRaw,
    depositAmount: depositRaw,
    balanceAmount: balanceRaw,
    optionNote,
    preferredDate,
    preferredTime,
    preferredTimeDetail,
    pendingInquiryId,
    followupId: followupIdRaw,
    followupIds: followupIdsRaw,
    followupSafePhone: followupSafePhoneRaw,
    followupChatKey: followupChatKeyRaw,
    crmNickname: crmNicknameRaw,
    teamLeaderMemo: teamLeaderMemoRaw,
    internalCustomerTone: internalCustomerToneRaw,
    operatingCompanyId: bodyOperatingCompanyIdRaw,
    areaPyeong: areaPyeongRaw,
    areaBasis: areaBasisRaw,
    templateId: templateIdRaw,
    extraWorkNotice: extraWorkNoticeRaw,
  } = req.body as {
    customerName: string;
    customerPhone?: string | null;
    totalAmount?: unknown;
    depositAmount?: unknown;
    balanceAmount?: unknown;
    optionNote?: string;
    preferredDate?: string;
    preferredTime?: string;
    preferredTimeDetail?: string;
    pendingInquiryId?: string;
    /** CRM 에서 불러온 부재·보류 건 — 발급하면 이 접수에 묶고 목록에서 내린다 */
    followupId?: string;
    /** CRM 이 아는 이 고객의 다른 부재·보류 건(방금 저장한 건, 「기존」에서 찾은 건) */
    followupIds?: unknown;
    /** CRM 접수란의 안심번호 — 같은 안심번호로 저장된 부재·보류 건을 찾아 내린다 */
    followupSafePhone?: unknown;
    /** CRM 접수란이 속한 숨고 채팅방 / 미소 고객 번호(sg:… / miso:…) */
    followupChatKey?: unknown;
    /** CRM 접수란의 닉네임(숨고 이름 등) — 접수에 닉네임이 비어 있으면 채운다 */
    crmNickname?: unknown;
    /** CRM 팀장 전달 메모 — 발급한 접수의 마케터 메모(consultationMemo)에 덧붙인다 */
    teamLeaderMemo?: string;
    /** 대기 접수 연결 시 접수에 저장 — GOOD|NORMAL|BAD|ELDERLY, 기본 NORMAL */
    internalCustomerTone?: string;
    operatingCompanyId?: string;
    areaPyeong?: unknown;
    areaBasis?: unknown;
    templateId?: string;
    extraWorkNotice?: unknown;
  };
  const extraWorkNotice = extraWorkNoticeRaw === true;
  const areaParsed = parseOptionalIssueArea({ areaPyeong: areaPyeongRaw, areaBasis: areaBasisRaw });
  if ('error' in areaParsed) {
    res.status(400).json({ error: areaParsed.error });
    return;
  }
  const { areaPyeong: issueAreaPyeong, areaBasis: issueAreaBasis } = areaParsed;
  const issueFillCfg = await getOrCreateOrderFormConfig(prisma, authTenantId);
  const issueFillRules = mergeOrderFormFillRules(issueFillCfg.issueFillRules);
  const customerPhoneOpt =
    customerPhoneRaw != null && String(customerPhoneRaw).trim()
      ? String(customerPhoneRaw).trim()
      : null;
  if (!customerName?.trim()) {
    res.status(400).json({ error: '고객명을 입력해주세요.' });
    return;
  }
  const depositParsed = parseBodyInt(depositRaw);
  const deposit = depositParsed != null && depositParsed >= 0 ? depositParsed : 20000;
  const depositErr = validateOrderFormIssueAmountWon(deposit, '예약금');
  if (depositErr) {
    res.status(400).json({ error: depositErr });
    return;
  }
  const issueBody = req.body as Record<string, unknown>;
  const issueCleaningKind = cleaningKindFromIssueBody(issueBody);
  const extraResolved = resolveOrderFormIssueMoney({
    extraWorks: issueBody.extraWorks,
    baseAmount: issueBody.baseAmount,
    depositAmount: deposit,
    cleaningKind: issueCleaningKind,
  });
  if (!extraResolved.ok) {
    res.status(400).json({ error: extraResolved.error });
    return;
  }
  let totalAmount: number;
  let balance: number;
  if (extraResolved.hasExtraWorks) {
    totalAmount = extraResolved.totalAmount;
    balance = extraResolved.balanceAmount;
  } else {
    const parsedTotal = parseBodyInt(totalRaw);
    if (parsedTotal == null || parsedTotal < 0) {
      res.status(400).json({ error: '총 금액을 입력해주세요.' });
      return;
    }
    totalAmount = parsedTotal;
    const balanceParsed = parseBodyInt(balanceRaw);
    balance =
      balanceParsed != null && balanceParsed >= 0 ? balanceParsed : Math.max(0, totalAmount - deposit);
  }
  const totalAmountErr = validateOrderFormIssueAmountWon(totalAmount, '총 금액');
  if (totalAmountErr) {
    res.status(400).json({ error: totalAmountErr });
    return;
  }
  const balanceErr = validateOrderFormIssueAmountWon(balance, '잔금');
  if (balanceErr) {
    res.status(400).json({ error: balanceErr });
    return;
  }
  const extraWorkData = extraResolved.hasExtraWorks ? extraWorkColumns(extraResolved) : null;
  const token = randomBytes(12).toString('hex');

  let leadSourceLabel: string;
  try {
    leadSourceLabel = await assertActiveLeadSourceLabel(
      prisma,
      authTenantId,
      (req.body as { leadSource?: unknown }).leadSource,
    );
  } catch (e) {
    const mapped = mapLeadSourceValidationError(e);
    if (mapped) {
      res.status(mapped.status).json({ error: mapped.message });
      return;
    }
    throw e;
  }
  const issueLogLines = buildIntakeCreateChangeLogLines(leadSourceLabel, { channel: 'order_issue' });

  const hasCollaborationField = Object.prototype.hasOwnProperty.call(req.body, 'collaborationMarketerId');
  const collaborationRaw = hasCollaborationField
    ? (req.body as { collaborationMarketerId?: unknown }).collaborationMarketerId
    : undefined;

  const pid = typeof pendingInquiryId === 'string' ? pendingInquiryId.trim() : '';
  const issueFollowupIds = [
    typeof followupIdRaw === 'string' ? followupIdRaw : '',
    ...(Array.isArray(followupIdsRaw) ? followupIdsRaw.filter((v): v is string => typeof v === 'string') : []),
  ]
    .map((v) => v.trim())
    .filter(Boolean);
  const issueFollowupSafePhone = typeof followupSafePhoneRaw === 'string' ? followupSafePhoneRaw.trim() : '';
  const issueFollowupChatKey = typeof followupChatKeyRaw === 'string' ? followupChatKeyRaw.trim() : '';
  const issueCrmNickname = typeof crmNicknameRaw === 'string' ? crmNicknameRaw.trim().slice(0, 80) : '';
  /** CRM 에서 발급한 접수에 채팅방 번호와 닉네임을 남긴다 — 그 방에 다시 들어가면 이 접수를 바로 찾게 */
  const tagIssuedInquiryForCrm = async (inquiryId: string) => {
    try {
      const chatKeyOk = /^(sg|miso):\d{3,20}$/.test(issueFollowupChatKey);
      if (!chatKeyOk && !issueCrmNickname) return;
      const row = await prisma.inquiry.findFirst({
        where: { id: inquiryId, tenantId: authTenantId },
        select: { nickname: true, crmChatKey: true },
      });
      if (!row) return;
      const data: { crmChatKey?: string; nickname?: string } = {};
      if (chatKeyOk && row.crmChatKey !== issueFollowupChatKey) data.crmChatKey = issueFollowupChatKey;
      if (issueCrmNickname && !(row.nickname ?? '').trim()) data.nickname = issueCrmNickname;
      if (Object.keys(data).length === 0) return;
      await prisma.inquiry.updateMany({ where: { id: inquiryId, tenantId: authTenantId }, data });
    } catch (error) {
      console.error('[orderform] tagIssuedInquiryForCrm failed', error instanceof Error ? error.message : error);
    }
  };
  const requestedIssueTemplateId = typeof templateIdRaw === 'string' ? templateIdRaw.trim() : '';
  let issueTemplateHint = requestedIssueTemplateId;
  if (!issueTemplateHint && pid) {
    const intakeHint = await prisma.inquiry.findFirst({
      where: { id: pid, tenantId: authTenantId },
      select: { intakeTemplateId: true },
    });
    if (intakeHint?.intakeTemplateId) issueTemplateHint = intakeHint.intakeTemplateId;
  }
  let resolvedTemplate = await resolveIssueTemplate(prisma, authTenantId, issueTemplateHint || null);
  if (resolvedTemplate === 'invalid' && issueTemplateHint && !requestedIssueTemplateId) {
    resolvedTemplate = await resolveIssueTemplate(prisma, authTenantId, null);
  }
  if (resolvedTemplate === 'invalid') {
    res.status(400).json({ error: '선택한 발주서 양식을 찾을 수 없거나 발행되지 않았습니다.' });
    return;
  }
  const templateData = resolvedTemplate
    ? { templateId: resolvedTemplate.id, templateVersion: resolvedTemplate.version }
    : {};

  // 평수 칸이 없는 양식(에어컨 등)은 발급 때 면적을 요구하지 않는다. 입주·기본 양식은 그대로.
  if (marketerMustFillAtIssue(fillRuleOf(issueFillRules, 'areaPyeong'))) {
    const issueTemplateView = await getPublicTemplateForForm(
      prisma,
      authTenantId,
      resolvedTemplate ? resolvedTemplate.id : null,
    );
    if (templateHasSystemField(issueTemplateView, 'areaPyeong')) {
      const areaReady =
        issueAreaPyeong != null &&
        Number.isFinite(issueAreaPyeong) &&
        issueAreaPyeong > 0 &&
        (issueAreaBasis === '공급' || issueAreaBasis === '전용');
      if (!areaReady) {
        res.status(400).json({ error: '면적(공급·전용·평수)은 상담사가 반드시 입력해야 발급됩니다.' });
        return;
      }
    }
  }

  // 고객 전화번호(대표 연락처)는 마케터가 발급 때 꼭 직접 적는다 — 전화번호 칸이 없는 양식은 제외
  if (marketerMustFillAtIssue(fillRuleOf(issueFillRules, 'customerPhone'))) {
    const phoneDigits = (customerPhoneOpt ?? '').replace(/\D/g, '');
    if (phoneDigits.length < 9) {
      const phoneTemplateView = await getPublicTemplateForForm(
        prisma,
        authTenantId,
        resolvedTemplate ? resolvedTemplate.id : null,
      );
      if (templateHasSystemField(phoneTemplateView, 'customerPhone')) {
        res.status(400).json({ error: '고객 전화번호(대표 연락처)를 꼭 적어 주세요. 마케터가 직접 적어야 발급됩니다.' });
        return;
      }
    }
  }

  const tenantPlan = await getTenantPlan(authTenantId);
  try {
    if (pid) {
      const pending = await prisma.inquiry.findFirst({
        where: { id: pid, tenantId: authTenantId },
        select: {
          id: true,
          status: true,
          orderFormId: true,
          createdById: true,
          operatingCompanyId: true,
          customerName: true,
          intakeCustomAnswers: true,
        },
      });
      if (!pending) {
        res.status(404).json({ error: '연결할 접수를 찾을 수 없습니다.' });
        return;
      }
      if (pending.status !== 'PENDING' && pending.status !== 'DEPOSIT_COMPLETED') {
        res.status(400).json({
          error: '대기·입금완료(발주서 미제출) 접수만 연결할 수 있습니다.',
        });
        return;
      }
      if (pending.orderFormId) {
        res.status(400).json({ error: '이미 발주서가 연결된 접수입니다.' });
        return;
      }
      if (role === 'MARKETER' && pending.createdById !== userId) {
        res.status(403).json({ error: '본인이 등록한 대기 접수만 연결할 수 있습니다.' });
        return;
      }

      let resolvedCollaborationMarketerId: string | null | undefined;
      if (hasCollaborationField) {
        try {
          resolvedCollaborationMarketerId = await resolveCollaborationMarketerIdForWrite(
            prisma,
            authTenantId,
            collaborationRaw,
            pending.createdById ?? userId,
          );
        } catch (e) {
          if (e instanceof InquiryCreateError) {
            res.status(e.statusCode).json({ error: e.message });
            return;
          }
          throw e;
        }
      }

      const orderForm = await prisma.$transaction(async (tx) => {
        // 대기 접수 연결 시 접수의 영업 브랜드로 고정 (발급자가 임의 변경하지 않음)
        const resolvedOcId = await resolveInquiryOperatingCompanyId({
          tx,
          tenantId: authTenantId,
          userId,
          userRole: role as import('@prisma/client').UserRole,
          isStaffAdmin,
          bodyOperatingCompanyId: pending.operatingCompanyId || bodyOperatingCompanyIdRaw,
        });
        const formOperatingCompanyId = resolvedOcId;
        const created = await tx.orderForm.create({
          data: {
            tenantId: authTenantId,
            operatingCompanyId: formOperatingCompanyId,
            token,
            customerName: customerName.trim(),
            customerPhone: customerPhoneOpt,
            totalAmount,
            depositAmount: deposit,
            balanceAmount: balance,
            optionNote: optionNote?.trim() || null,
            preferredDate: preferredDate?.trim() || null,
            preferredTime: preferredTime?.trim() || null,
            preferredTimeDetail: preferredTimeDetail?.trim() || null,
            areaPyeong: issueAreaPyeong,
            areaBasis: issueAreaBasis,
            extraWorkNotice,
            ...(extraWorkData ?? {}),
            createdById: userId,
            ...templateData,
            ...reviewPaybackTokenCreateField(),
            ...(() => {
              const prefillAnswers = prefillWithCleaningKind(
                pending.intakeCustomAnswers &&
                  typeof pending.intakeCustomAnswers === 'object' &&
                  !Array.isArray(pending.intakeCustomAnswers)
                  ? pending.intakeCustomAnswers
                  : undefined,
                extraWorkData ? issueCleaningKind : null,
              );
              return prefillAnswers ? { prefillAnswers } : {};
            })(),
          },
        });
        await chargeInquiryCoinInTx(tx, {
          tenantId: authTenantId,
          plan: tenantPlan,
          inquiryId: pid,
        });
        const linkedTone = parseInternalCustomerToneInput(internalCustomerToneRaw) ?? 'NORMAL';
        await tx.inquiry.update({
          where: { id: pid },
          data: {
            orderFormId: created.id,
            ...(created.templateId ? { intakeTemplateId: created.templateId } : {}),
            status: 'ORDER_FORM_PENDING',
            source: leadSourceLabel,
            intakeChannel: 'order_issue',
            operatingCompanyId: formOperatingCompanyId,
            internalCustomerTone: linkedTone,
            ...(resolvedCollaborationMarketerId !== undefined
              ? { collaborationMarketerId: resolvedCollaborationMarketerId }
              : {}),
            ...(issueAreaPyeong != null && issueAreaBasis
              ? { areaPyeong: issueAreaPyeong, areaBasis: issueAreaBasis, exclusiveAreaSqm: null }
              : {}),
            ...(extraWorkData
              ? {
                  serviceTotalAmount: extraWorkData.totalAmount,
                  serviceDepositAmount: deposit,
                  serviceBalanceAmount: extraWorkData.balanceAmount,
                  extraWorks: extraWorkData.extraWorks,
                  baseAmount: extraWorkData.baseAmount,
                }
              : {}),
          },
        });
        if (issueLogLines.length > 0) {
          await tx.inquiryChangeLog.create({
            data: {
              inquiryId: pid,
              customerName: pending.customerName,
              actorId: userId,
              lines: issueLogLines,
            },
          });
        }
        return mapOrderFormOperatingCompany(
          await tx.orderForm.findUniqueOrThrow({
            where: { id: created.id },
            include: {
              inquiries: { take: 1 },
              createdBy: orderFormCreatedBySelect,
              operatingCompany: { select: orderFormOperatingCompanySelect },
            },
          }),
        );
      });
      await appendTeamLeaderMemoToInquiry(authTenantId, pid, teamLeaderMemoRaw);
      await tagIssuedInquiryForCrm(pid);
      if (issueFollowupIds.length > 0 || issueFollowupSafePhone || issueFollowupChatKey) {
        await closeFollowupsForIssuedOrder(prisma, {
          tenantId: authTenantId,
          followupIds: issueFollowupIds,
          safePhone: issueFollowupSafePhone,
          chatKey: issueFollowupChatKey,
          inquiryId: pid,
          actorUserId: userId,
          orderFormId: orderForm.id,
        });
      }
      scheduleFollowupBookingSync(prisma, {
        tenantId: authTenantId,
        inquiryId: pid,
        actorUserId: userId,
      });
      const assigns = await prisma.assignment.findMany({
        where: { inquiryId: pid },
        select: { teamLeaderId: true },
      });
      const leaderIds = [...new Set(assigns.map((a) => a.teamLeaderId))];
      if (leaderIds.length > 0) {
        notifyInboxRefresh(leaderIds);
      }
      res.json({ ...orderForm, orderLinkSend: null });
      return;
    }

    const prefDateStr = preferredDate?.trim() || null;
    const memoParts: string[] = [];
    if (optionNote?.trim()) memoParts.push(optionNote.trim());
    if (preferredTime?.trim()) memoParts.push(`희망시간: ${preferredTime.trim()}`);
    if (preferredTimeDetail?.trim()) memoParts.push(`시간 상세: ${preferredTimeDetail.trim()}`);
    const inquiryMemo = memoParts.length ? memoParts.join('\n') : null;
    const inquiryPreferredDate = preferredDateYmdToKstNoon(prefDateStr ?? undefined);

    let resolvedCollaborationMarketerId: string | null | undefined;
    if (hasCollaborationField) {
      try {
        resolvedCollaborationMarketerId = await resolveCollaborationMarketerIdForWrite(
          prisma,
          authTenantId,
          collaborationRaw,
          userId,
        );
      } catch (e) {
        if (e instanceof InquiryCreateError) {
          res.status(e.statusCode).json({ error: e.message });
          return;
        }
        throw e;
      }
    }

    const standaloneTone = parseInternalCustomerToneInput(internalCustomerToneRaw) ?? 'NORMAL';
    const orderForm = await prisma.$transaction(async (tx) => {
      const operatingCompanyId = await resolveInquiryOperatingCompanyId({
        tx,
        tenantId: authTenantId,
        userId,
        userRole: role as import('@prisma/client').UserRole,
        isStaffAdmin,
        bodyOperatingCompanyId: bodyOperatingCompanyIdRaw,
      });
      const created = await tx.orderForm.create({
        data: {
          tenantId: authTenantId,
          operatingCompanyId,
          token,
          customerName: customerName.trim(),
          customerPhone: customerPhoneOpt,
          totalAmount,
          depositAmount: deposit,
          balanceAmount: balance,
          optionNote: optionNote?.trim() || null,
          preferredDate: prefDateStr,
          preferredTime: preferredTime?.trim() || null,
          preferredTimeDetail: preferredTimeDetail?.trim() || null,
          areaPyeong: issueAreaPyeong,
          areaBasis: issueAreaBasis,
          extraWorkNotice,
          ...(extraWorkData ?? {}),
          createdById: userId,
          ...templateData,
          ...reviewPaybackTokenCreateField(),
          ...(() => {
            const prefillAnswers = extraWorkData
              ? prefillWithCleaningKind(undefined, issueCleaningKind)
              : undefined;
            return prefillAnswers ? { prefillAnswers } : {};
          })(),
        },
      });
      const linkedInquiry = await tx.inquiry.create({
        data: {
          tenantId: authTenantId,
          operatingCompanyId,
          customerName: customerName.trim(),
          customerPhone: customerPhoneOpt ?? '',
          address: STANDALONE_ORDER_INQUIRY_ADDRESS_MARKER,
          preferredDate: inquiryPreferredDate,
          preferredTime: preferredTime?.trim() || null,
          preferredTimeDetail: preferredTimeDetail?.trim() || null,
          memo: inquiryMemo,
          status: 'ORDER_FORM_PENDING',
          source: leadSourceLabel,
          intakeChannel: 'order_issue',
          orderFormId: created.id,
          ...(created.templateId ? { intakeTemplateId: created.templateId } : {}),
          createdById: userId,
          internalCustomerTone: standaloneTone,
          ...(resolvedCollaborationMarketerId !== undefined
            ? { collaborationMarketerId: resolvedCollaborationMarketerId }
            : {}),
          serviceTotalAmount: totalAmount,
          serviceDepositAmount: deposit,
          serviceBalanceAmount: balance,
          ...(extraWorkData
            ? { extraWorks: extraWorkData.extraWorks, baseAmount: extraWorkData.baseAmount }
            : {}),
          areaPyeong: issueAreaPyeong,
          areaBasis: issueAreaBasis,
        },
        select: { id: true, customerName: true },
      });
      await chargeInquiryCoinInTx(tx, {
        tenantId: authTenantId,
        plan: tenantPlan,
        inquiryId: linkedInquiry.id,
      });
      if (linkedInquiry && issueLogLines.length > 0) {
        await tx.inquiryChangeLog.create({
          data: {
            inquiryId: linkedInquiry.id,
            customerName: linkedInquiry.customerName,
            actorId: userId,
            lines: issueLogLines,
          },
        });
      }
      return mapOrderFormOperatingCompany(
        await tx.orderForm.findUniqueOrThrow({
          where: { id: created.id },
          include: {
            inquiries: { take: 1 },
            createdBy: orderFormCreatedBySelect,
            operatingCompany: { select: orderFormOperatingCompanySelect },
          },
        }),
      );
    });
    const issuedInquiryId = orderForm.inquiries?.[0]?.id;
    if (issuedInquiryId) await appendTeamLeaderMemoToInquiry(authTenantId, issuedInquiryId, teamLeaderMemoRaw);
    if (issuedInquiryId) await tagIssuedInquiryForCrm(issuedInquiryId);
    if (issuedInquiryId && (issueFollowupIds.length > 0 || issueFollowupSafePhone || issueFollowupChatKey)) {
      await closeFollowupsForIssuedOrder(prisma, {
        tenantId: authTenantId,
        followupIds: issueFollowupIds,
        safePhone: issueFollowupSafePhone,
        chatKey: issueFollowupChatKey,
        inquiryId: issuedInquiryId,
        actorUserId: userId,
        orderFormId: orderForm.id,
      });
    }
    if (issuedInquiryId) {
      scheduleFollowupBookingSync(prisma, {
        tenantId: authTenantId,
        inquiryId: issuedInquiryId,
        actorUserId: userId,
      });
    }
    res.json({ ...orderForm, orderLinkSend: null });
  } catch (e) {
    const ocErr = mapOperatingCompanyResolveError(e);
    if (ocErr) {
      res.status(ocErr.status).json({ error: ocErr.message });
      return;
    }
    const coinErr = mapTenantCoinError(e);
    if (coinErr) {
      res.status(coinErr.status).json({ error: coinErr.message });
      return;
    }
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2022') {
      res.status(503).json({
        error:
          'DB에 최신 컬럼이 반영되지 않았습니다. 배포 서버에서 `npx prisma migrate deploy` 실행 후 재시작해 주세요. (order_forms.customer_phone)',
      });
      return;
    }
    const msg = e instanceof Error ? e.message : String(e);
    if (/customer_phone|column .* does not exist/i.test(msg)) {
      res.status(503).json({
        error:
          'DB에 최신 컬럼이 반영되지 않았습니다. 배포 서버에서 `npx prisma migrate deploy` 실행 후 재시작해 주세요. (order_forms.customer_phone)',
      });
      return;
    }
    console.error('[orderforms POST /]', e);
    res.status(500).json({
      error: process.env.NODE_ENV !== 'production' ? msg : '발주서 발급에 실패했습니다. 잠시 후 다시 시도해 주세요.',
    });
  }
});

/** 관리자/마케터: 발급 화면 인라인 폼 데이터 — 선택 양식의 폼/옵션/설정(+선택 대기접수 프리필). 주문 생성 전 */
router.get('/issue-form', authMiddleware, requireStaffPermission('orderform.issue'), async (req, res) => {
  const user = (req as unknown as { user: AuthPayload }).user;
  const tenantId = await requireTenantIdFromAuth(res, user);
  if (!tenantId) return;
  const templateIdRaw = typeof req.query.templateId === 'string' ? req.query.templateId : undefined;
  const pendingInquiryId =
    typeof req.query.pendingInquiryId === 'string' ? req.query.pendingInquiryId.trim() : '';
  const fromTelecrm = req.query.telecrm === '1' || req.query.telecrm === 'true';

  try {
    const tenantRow = await prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { name: true },
    });
    if (tenantRow) {
      await ensureDefaultOrderFormTemplate(
        prisma,
        tenantId,
        ORDER_FORM_CONFIG_DEFAULTS.formTitle,
      );
      await ensureAirconOrderFormTemplate(prisma, tenantId);
    }
  } catch (err) {
    console.error('issue-form ensure tenant defaults:', err);
  }
  const resolved = await resolveIssueTemplate(prisma, tenantId, templateIdRaw);
  if (resolved === 'invalid') {
    res.status(400).json({ error: '선택한 발주서 양식을 찾을 수 없거나 발행되지 않았습니다.' });
    return;
  }
  if (fromTelecrm && resolved) {
    try {
      await ensureCrmQuoteBreakdownTemplateField(prisma, tenantId, resolved.id);
    } catch (err) {
      console.error('issue-form ensure crmQuoteBreakdown field:', err);
    }
  }
  const [professionalOptions, template] = await Promise.all([
    prisma.professionalSpecialtyOption.findMany({
      where: {
        tenantId,
        isActive: true,
        OR: [{ parentId: null }, { parent: { isActive: true } }],
      },
      orderBy: profOptionOrderBy,
      select: profOptionSelectPublic,
    }),
    getPublicTemplateForForm(prisma, tenantId, resolved ? resolved.id : null),
  ]);

  let pendingInquiry: Awaited<ReturnType<typeof mapPendingInquiry>> | null = null;
  let pendingOperatingCompanyId: string | null = null;
  if (pendingInquiryId) {
    const row = await prisma.inquiry.findFirst({
      where: {
        id: pendingInquiryId,
        tenantId,
        status: { in: ['PENDING', 'DEPOSIT_COMPLETED'] },
      },
    });
    if (row) {
      pendingInquiry = await mapPendingInquiry(tenantId, row);
      pendingOperatingCompanyId = row.operatingCompanyId;
    }
  }

  const [formConfig, tenantFormCfg] = await Promise.all([
    resolvePublicFormConfigForOrderForm(
      prisma,
      tenantId,
      pendingOperatingCompanyId,
    ),
    getOrCreateOrderFormConfig(prisma, tenantId),
  ]);

  res.json({
    template,
    professionalOptions,
    formConfig,
    fillRules: toPublicFillRules(mergeOrderFormFillRules(tenantFormCfg.issueFillRules)),
    pendingInquiry,
  });
});

/** 관리자/마케터: 발주서 선입력(마케터 작성) 편집 화면용 데이터 — 제출 전만 */
router.get('/:id/prefill-form', authMiddleware, requireStaffPermission('orderform.issue', 'orderform.edit'), async (req, res) => {
  const user = (req as unknown as { user: AuthPayload }).user;
  const tenantId = await requireTenantIdFromAuth(res, user);
  if (!tenantId) return;
  const { id } = req.params;
  const form = await prisma.orderForm.findFirst({
    where: { id, tenantId },
    include: {
      inquiries: {
        where: { status: { in: ['PENDING', 'DEPOSIT_COMPLETED', 'ORDER_FORM_PENDING'] } },
        take: 1,
        select: pendingInquiryForFormSelect,
      },
    },
  });
  if (!form) {
    res.status(404).json({ error: '발주서를 찾을 수 없습니다.' });
    return;
  }
  if (form.submittedAt) {
    res.status(409).json({ error: '이미 제출된 발주서입니다. 수정은 접수 상세에서 진행해 주세요.' });
    return;
  }
  const payload = await buildEditableOrderPayload(form);
  res.json(payload);
});

/** 관리자/마케터: 발주서에 마케터 선입력 값 저장(고객 화면 잠금). 토큰 유지·제출 전만. */
router.post('/:id/prefill', authMiddleware, requireStaffPermission('orderform.issue'), async (req, res) => {
  const user = (req as unknown as { user: AuthPayload }).user;
  const tenantId = await requireTenantIdFromAuth(res, user);
  if (!tenantId) return;
  const { id } = req.params;
  const form = await prisma.orderForm.findFirst({ where: { id, tenantId } });
  if (!form) {
    res.status(404).json({ error: '발주서를 찾을 수 없습니다.' });
    return;
  }
  if (form.submittedAt) {
    res.status(409).json({ error: '이미 제출된 발주서입니다. 수정은 접수 상세에서 진행해 주세요.' });
    return;
  }

  const body = req.body as Record<string, unknown>;

  // 면적·날짜·시간은 기존 typed 컬럼 잠금 사용
  const areaParsed = parseOptionalIssueArea({
    areaPyeong: body.areaPyeong,
    areaBasis: body.areaBasis,
  });
  if ('error' in areaParsed) {
    res.status(400).json({ error: areaParsed.error });
    return;
  }
  const { areaPyeong: lockAreaPyeong, areaBasis: lockAreaBasis } = areaParsed;

  const prefDate =
    typeof body.preferredDate === 'string' && body.preferredDate.trim()
      ? body.preferredDate.trim()
      : null;
  const prefTime =
    typeof body.preferredTime === 'string' && body.preferredTime.trim()
      ? body.preferredTime.trim()
      : null;
  const prefTimeDetail =
    typeof body.preferredTimeDetail === 'string' && body.preferredTimeDetail.trim()
      ? body.preferredTimeDetail.trim()
      : null;
  const prefillTemplate = await getPublicTemplateForForm(prisma, tenantId, form.templateId);
  if (prefTime && !allowsPreferredTimeForTemplate(prefillTemplate, prefTime)) {
    res.status(400).json({ error: '시간대를 선택해주세요.' });
    return;
  }
  if (
    prefTime &&
    prefTimeDetail &&
    !isAllowedPreferredTimeDetail(
      prefTime,
      prefTimeDetail,
      configuredDetailsFromPublicTemplate(prefillTemplate, prefTime),
    )
  ) {
    res.status(400).json({ error: '구체적 시각을 해당 시간대 범위에서 선택해 주세요.' });
    return;
  }

  const phone =
    typeof body.customerPhone === 'string' && body.customerPhone.trim()
      ? body.customerPhone.trim()
      : null;
  const name =
    typeof body.customerName === 'string' && body.customerName.trim()
      ? body.customerName.trim()
      : form.customerName;

  const customFieldKeys = await listTemplateCustomFieldKeysForPrefill(prisma, tenantId, form.templateId);
  const prefill = buildPrefillFromPayload(body, customFieldKeys);
  const sentExtraWorks = Object.prototype.hasOwnProperty.call(body, 'extraWorks');
  const sentBaseAmount = Object.prototype.hasOwnProperty.call(body, 'baseAmount');
  let extraWorkUpdate: {
    extraWorks: Prisma.InputJsonValue | typeof Prisma.DbNull;
    baseAmount: number | null;
    totalAmount?: number;
    balanceAmount?: number;
  } | null = null;
  if (sentExtraWorks || sentBaseAmount) {
    const kind = cleaningKindFromIssueBody(body, prefill) ?? cleaningKindFromIssueBody(body, form.prefillAnswers);
    const resolved = resolveOrderFormIssueMoney({
      extraWorks: sentExtraWorks ? body.extraWorks : form.extraWorks,
      baseAmount: sentBaseAmount ? body.baseAmount : form.baseAmount,
      depositAmount: form.depositAmount,
      cleaningKind: kind,
    });
    if (!resolved.ok) {
      res.status(400).json({ error: resolved.error });
      return;
    }
    if (resolved.hasExtraWorks) {
      const totalErr = validateOrderFormIssueAmountWon(resolved.totalAmount, '총 금액');
      const balanceErr = validateOrderFormIssueAmountWon(resolved.balanceAmount, '잔금');
      if (totalErr || balanceErr) {
        res.status(400).json({ error: totalErr ?? balanceErr });
        return;
      }
      if (kind) prefill.cleaningKind = kind;
      extraWorkUpdate = extraWorkColumns(resolved);
    } else if (sentExtraWorks) {
      const clearedTotal =
        body.totalAmount != null && body.totalAmount !== ''
          ? parseBodyInt(body.totalAmount)
          : form.baseAmount;
      const nextTotal = clearedTotal != null && clearedTotal >= 0 ? clearedTotal : form.totalAmount;
      const nextBalance = Math.max(0, nextTotal - form.depositAmount);
      extraWorkUpdate = {
        extraWorks: Prisma.DbNull,
        baseAmount: null,
        totalAmount: nextTotal,
        balanceAmount: nextBalance,
      };
    }
  }
  const prefillCustomerNotes = customerSpecialNotesUpdateFromPrefill(prefill);

  try {
    const updated = await prisma.$transaction(async (tx) => {
      const o = await tx.orderForm.update({
        where: { id: form.id },
        data: {
          customerName: name,
          customerPhone: phone,
          preferredDate: prefDate,
          preferredTime: prefTime,
          preferredTimeDetail: prefTimeDetail,
          areaPyeong: lockAreaPyeong,
          areaBasis: lockAreaBasis,
          prefillAnswers: prefill as Prisma.InputJsonValue,
          ...prefillCustomerNotes,
          ...(extraWorkUpdate ?? {}),
        },
      });
      const pending = await tx.inquiry.findFirst({
        where: {
          orderFormId: form.id,
          status: { in: ['PENDING', 'DEPOSIT_COMPLETED', 'ORDER_FORM_PENDING'] },
        },
        select: { id: true },
      });
      if (pending) {
        const prefillInquiryPatch = inquiryUpdateDataFromPrefillMap(prefill);
        await tx.inquiry.update({
          where: { id: pending.id },
          data: {
            customerName: name,
            ...(phone ? { customerPhone: phone } : {}),
            preferredDate: preferredDateYmdToKstNoon(prefDate ?? undefined),
            preferredTime: prefTime,
            preferredTimeDetail: prefTimeDetail,
            ...(lockAreaPyeong != null && lockAreaBasis
              ? { areaPyeong: lockAreaPyeong, areaBasis: lockAreaBasis, exclusiveAreaSqm: null }
              : {}),
            ...prefillInquiryPatch,
            ...(extraWorkUpdate
              ? {
                  extraWorks: extraWorkUpdate.extraWorks,
                  baseAmount: extraWorkUpdate.baseAmount,
                  ...(extraWorkUpdate.totalAmount != null
                    ? {
                        serviceTotalAmount: extraWorkUpdate.totalAmount,
                        serviceDepositAmount: form.depositAmount,
                        serviceBalanceAmount: extraWorkUpdate.balanceAmount,
                      }
                    : {}),
                }
              : {}),
          },
        });
      }
      return o;
    });
    res.json({ ok: true, prefillAnswers: updated.prefillAnswers ?? null });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (/prefill_answers|column .* does not exist/i.test(msg)) {
      res.status(503).json({
        error:
          'DB에 최신 컬럼이 반영되지 않았습니다. 배포 서버에서 `npx prisma migrate deploy` 실행 후 재시작해 주세요. (order_forms.prefill_answers)',
      });
      return;
    }
    console.error('[orderforms POST /:id/prefill]', e);
    res.status(500).json({
      error:
        process.env.NODE_ENV !== 'production'
          ? msg
          : '발주서 선입력 저장에 실패했습니다. 잠시 후 다시 시도해 주세요.',
    });
  }
});

/** 관리자/마케터: 제출 완료 발주서를 기존 접수에 강제 매칭하고 접수 정보를 덮어쓴다. */
router.post('/:id/force-match-inquiry', authMiddleware, requireStaffPermission('orderform.edit'), async (req, res) => {
  const user = (req as unknown as { user: AuthPayload }).user;
  const tenantId = await requireTenantIdFromAuth(res, user);
  if (!tenantId) return;
  const { userId, role } = user;
  const { id: orderFormId } = req.params;
  const body = req.body as { inquiryId?: string };
  const inquiryId = typeof body.inquiryId === 'string' ? body.inquiryId.trim() : '';
  if (!inquiryId) {
    res.status(400).json({ error: '연결할 접수 ID가 필요합니다.' });
    return;
  }

  const [form, targetInquiry] = await Promise.all([
    prisma.orderForm.findFirst({
      where: { id: orderFormId, tenantId },
      select: {
        id: true,
        token: true,
        customerName: true,
        customerPhone: true,
        totalAmount: true,
        depositAmount: true,
        balanceAmount: true,
        extraWorks: true,
        baseAmount: true,
        submittedAt: true,
        createdById: true,
      },
    }),
    prisma.inquiry.findFirst({
      where: { id: inquiryId, tenantId },
      select: {
        id: true,
        customerPhone: true,
        orderFormId: true,
        status: true,
        createdById: true,
        specialNotes: true,
        memo: true,
        assignments: { select: { teamLeaderId: true } },
      },
    }),
  ]);

  if (!form) {
    res.status(404).json({ error: '발주서를 찾을 수 없습니다.' });
    return;
  }
  if (!form.submittedAt) {
    res.status(400).json({ error: '고객이 제출한 발주서만 강제 매칭할 수 있습니다.' });
    return;
  }
  if (!targetInquiry) {
    res.status(404).json({ error: '연결할 접수를 찾을 수 없습니다.' });
    return;
  }
  if (role === 'MARKETER' && targetInquiry.createdById !== userId) {
    res.status(403).json({ error: '본인이 등록한 접수에만 강제 매칭할 수 있습니다.' });
    return;
  }
  if (targetInquiry.orderFormId && targetInquiry.orderFormId !== form.id) {
    res.status(400).json({ error: '이미 다른 발주서가 연결된 접수입니다.' });
    return;
  }

  const sourceInquiry = await prisma.inquiry.findFirst({
    where: { orderFormId: form.id },
    orderBy: [{ updatedAt: 'desc' }],
    select: {
      id: true,
      status: true,
      inquiryNumber: true,
      customerName: true,
      nickname: true,
      customerPhone: true,
      customerPhone2: true,
      address: true,
      addressDetail: true,
      areaPyeong: true,
      areaBasis: true,
      exclusiveAreaSqm: true,
      propertyType: true,
      roomCount: true,
      bathroomCount: true,
      balconyCount: true,
      kitchenCount: true,
      preferredDate: true,
      preferredTime: true,
      preferredTimeDetail: true,
      memo: true,
      buildingType: true,
      moveInTiming: true,
      moveInDate: true,
      moveInDateUndecided: true,
      specialNotes: true,
      serviceTotalAmount: true,
      serviceDepositAmount: true,
      serviceBalanceAmount: true,
      professionalOptionIds: true,
    },
  });

  const source = sourceInquiry as ForceMatchInquirySnapshot | null;
  const tenantPlan = await getTenantPlan(tenantId);
  try {
  const targetPatched = await prisma.$transaction(async (tx) => {
    const data: Prisma.InquiryUpdateInput = {
      orderForm: { connect: { id: form.id } },
      status: 'RECEIVED',
      ...(form.createdById ? { createdBy: { connect: { id: form.createdById } } } : {}),
      serviceTotalAmount: source?.serviceTotalAmount ?? form.totalAmount,
      serviceDepositAmount: source?.serviceDepositAmount ?? form.depositAmount,
      serviceBalanceAmount: source?.serviceBalanceAmount ?? form.balanceAmount,
      ...inquiryExtraWorkFromForm(form),
    };
    if (source) {
      data.customerName = source.customerName || form.customerName;
      data.nickname = source.nickname;
      data.customerPhone = source.customerPhone || form.customerPhone || targetInquiry.customerPhone;
      data.customerPhone2 = source.customerPhone2;
      data.address = source.address;
      data.addressDetail = source.addressDetail;
      data.areaPyeong = source.areaPyeong;
      data.areaBasis = source.areaBasis;
      data.exclusiveAreaSqm = source.exclusiveAreaSqm;
      data.propertyType = source.propertyType;
      data.roomCount = source.roomCount;
      data.bathroomCount = source.bathroomCount;
      data.balconyCount = source.balconyCount;
      data.kitchenCount = source.kitchenCount;
      data.preferredDate = source.preferredDate;
      data.preferredTime = source.preferredTime;
      data.preferredTimeDetail = source.preferredTimeDetail;
      data.buildingType = source.buildingType;
      data.moveInTiming = source.moveInTiming;
      data.moveInDate = source.moveInDate;
      data.moveInDateUndecided = source.moveInDateUndecided;
      data.specialNotes = mergeForceMatchText(targetInquiry.specialNotes, source.specialNotes);
      data.memo = mergeForceMatchText(targetInquiry.memo, source.memo);
      data.professionalOptionIds =
        source.professionalOptionIds == null ? Prisma.JsonNull : source.professionalOptionIds;
      const profSelCount = parseProfessionalOptionSelectionsRaw(source.professionalOptionIds).length;
      data.profOptionsAmountReviewPending = profSelCount > 0;
    } else {
      data.customerName = form.customerName;
      if (form.customerPhone) data.customerPhone = form.customerPhone;
    }

    const updated = await tx.inquiry.update({
      where: { id: inquiryId },
      data,
      select: { id: true, status: true, orderFormId: true },
    });
    if (targetInquiry.status !== 'RECEIVED') {
      await recordInquiryStatusTransition(tx, {
        tenantId,
        inquiryId,
        previousStatus: targetInquiry.status,
        nextStatus: 'RECEIVED',
        actorId: userId,
      });
      await chargeInquiryStatusCoinInTx(tx, {
        tenantId,
        plan: tenantPlan,
        inquiryId,
        status: 'RECEIVED',
      });
    }
    return updated;
  });

  scheduleFollowupBookingSync(prisma, {
    tenantId,
    inquiryId,
    actorUserId: userId,
  });
  const teamLeaderIds = [...new Set(targetInquiry.assignments.map((a) => a.teamLeaderId))];
  if (teamLeaderIds.length > 0) {
    notifyInboxRefresh(teamLeaderIds);
  }

  res.json({
    ok: true,
    inquiry: targetPatched,
    sourceInquiryId: sourceInquiry?.id ?? null,
    sourceInquiryStatus: sourceInquiry?.status ?? null,
  });
  } catch (e) {
    const coinErr = mapTenantCoinError(e);
    if (coinErr) {
      res.status(coinErr.status).json({ error: coinErr.message });
      return;
    }
    throw e;
  }
});

/**
 * 관리자/마케터: 발주서 삭제 (본인 비밀번호 확인 필수).
 * - 미제출: 발주서만 삭제. 일반 발급으로 자동 생성된 플레이스홀더 접수(주소 `(발주서 링크 발급)`)는 함께 삭제.
 *   그 외 연결 접수는 orderFormId 만 해제하고 상태 복귀.
 * - 제출 완료: 발주서로 생성된 접수(Inquiry)도 함께 삭제된다. 복구 불가.
 *   (InquiryCleaningPhoto·Assignment 는 FK Cascade, InquiryChangeLog·CsReport 는 inquiryId SetNull)
 */
router.post('/:id/delete', authMiddleware, requireStaffPermission('orderform.edit'), async (req, res) => {
  const user = (req as unknown as { user: AuthPayload }).user;
  const tenantId = await requireTenantIdFromAuth(res, user);
  if (!tenantId) return;
  const { userId, role } = user;
  const { id } = req.params;
  const body = req.body as { password?: string };
  const password = body.password != null ? String(body.password).trim() : '';
  if (!password) {
    res.status(400).json({ error: '비밀번호를 입력해주세요.' });
    return;
  }

  const dbUser = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, passwordHash: true },
  });
  if (!dbUser) {
    res.status(401).json({ error: '사용자를 찾을 수 없습니다.' });
    return;
  }
  const valid = await compareUserPasswordHash(dbUser.passwordHash, password);
  if (!valid) {
    res.status(401).json({ error: '비밀번호가 일치하지 않습니다.' });
    return;
  }

  const form = await prisma.orderForm.findFirst({
    where: { id, tenantId },
    select: { id: true, createdById: true, submittedAt: true },
  });
  if (!form) {
    res.status(404).json({ error: '발주서를 찾을 수 없습니다.' });
    return;
  }
  if (role === 'MARKETER' && form.createdById !== userId) {
    res.status(403).json({ error: '본인이 발급한 발주서만 삭제할 수 있습니다.' });
    return;
  }
  const isSubmitted = Boolean(form.submittedAt);
  const linkedInquiriesBeforeDelete = await prisma.inquiry.findMany({
    where: { orderFormId: id },
    select: {
      id: true,
      assignments: { select: { teamLeaderId: true } },
    },
  });
  const teamLeaderIdsToRefresh = [
    ...new Set(
      linkedInquiriesBeforeDelete
        .flatMap((i) => i.assignments.map((a) => a.teamLeaderId))
        .filter(Boolean)
    ),
  ];

  await prisma.$transaction(async (tx) => {
    const fullForm = await tx.orderForm.findUnique({
      where: { id },
      select: {
        id: true,
        customerName: true,
        totalAmount: true,
        createdById: true,
        submittedAt: true,
        createdAt: true,
      },
    });
    if (!fullForm) {
      throw new Error('order_form_not_found');
    }
    await tx.orderFormDeleteLog.create({
      data: {
        orderFormId: fullForm.id,
        actorId: userId,
        actorRole: role,
        createdById: fullForm.createdById,
        customerName: fullForm.customerName,
        totalAmount: fullForm.totalAmount,
        submittedAt: fullForm.submittedAt,
        orderFormCreatedAt: fullForm.createdAt,
      },
    });
    if (isSubmitted) {
      await tx.inquiry.deleteMany({ where: { orderFormId: id } });
    } else {
      const linked = await tx.inquiry.findMany({
        where: { orderFormId: id },
        select: { id: true, status: true, inquiryNumber: true, address: true },
      });
      for (const row of linked) {
        if (row.status === 'ORDER_FORM_PENDING') {
          const standaloneShell =
            row.inquiryNumber == null && row.address === STANDALONE_ORDER_INQUIRY_ADDRESS_MARKER;
          if (standaloneShell) {
            await tx.inquiry.delete({ where: { id: row.id } });
          } else {
            await tx.inquiry.update({
              where: { id: row.id },
              data: {
                orderFormId: null,
                status: row.inquiryNumber != null ? 'DEPOSIT_COMPLETED' : 'PENDING',
              },
            });
          }
        } else {
          await tx.inquiry.update({
            where: { id: row.id },
            data: { orderFormId: null },
          });
        }
      }
    }
    await tx.orderForm.delete({ where: { id } });
  });
  if (!isSubmitted) {
    for (const row of linkedInquiriesBeforeDelete) {
      scheduleFollowupBookingSync(prisma, { tenantId, inquiryId: row.id, actorUserId: userId });
    }
  }
  if (teamLeaderIdsToRefresh.length > 0) {
    notifyInboxRefresh(teamLeaderIdsToRefresh);
  }
  res.json({ ok: true });
});

const DEFAULT_FORM_CONFIG = {
  id: '',
  ...ORDER_FORM_CONFIG_DEFAULTS,
  infoContent: null as string | null,
  updatedAt: new Date().toISOString(),
};

/** 발급 화면 톱니바퀴 — 시간대·건축물 유형 현재 설정(접수 수정·CRM도 읽음). canEdit: 발주서 설정 권한 */
router.get('/choice-settings', authMiddleware, async (req, res) => {
  try {
    const user = (req as unknown as { user: AuthPayload }).user;
    const tenantId = await requireTenantIdFromAuth(res, user);
    if (!tenantId) return;
    const [settings, canEdit] = await Promise.all([
      getOrderFormChoiceSettings(tenantId),
      staffHasAnyPermission(user, ['orderform.formConfig']),
    ]);
    res.json({ ...settings, canEdit });
  } catch (err) {
    console.error('choice-settings get error:', err);
    res.status(500).json({ error: '시간대·건축물 유형 설정을 불러올 수 없습니다.' });
  }
});

router.put('/choice-settings/time-slots', authMiddleware, requireStaffPermission('orderform.formConfig'), async (req, res) => {
  try {
    const user = (req as unknown as { user: AuthPayload }).user;
    const tenantId = await requireTenantIdFromAuth(res, user);
    if (!tenantId) return;
    const r = await saveOrderFormTimeSlots(tenantId, (req.body as { slots?: unknown })?.slots);
    if (!r.ok) {
      res.status(400).json({ error: r.error });
      return;
    }
    res.json({ ...r.settings, canEdit: true });
  } catch (err) {
    console.error('choice-settings time-slots error:', err);
    res.status(500).json({ error: '시간대를 저장하지 못했습니다.' });
  }
});

router.put('/choice-settings/property-types', authMiddleware, requireStaffPermission('orderform.formConfig'), async (req, res) => {
  try {
    const user = (req as unknown as { user: AuthPayload }).user;
    const tenantId = await requireTenantIdFromAuth(res, user);
    if (!tenantId) return;
    const r = await saveOrderFormPropertyTypes(tenantId, (req.body as { options?: unknown })?.options);
    if (!r.ok) {
      res.status(400).json({ error: r.error });
      return;
    }
    res.json({ ...r.settings, canEdit: true });
  } catch (err) {
    console.error('choice-settings property-types error:', err);
    res.status(500).json({ error: '건축물 유형을 저장하지 못했습니다.' });
  }
});

/** 테넌트 로그인(관리·팀·마케터) — 시간대 표시 라벨 조회 */
router.get('/time-slot-labels', authMiddleware, async (req, res) => {
  try {
    const user = (req as unknown as { user: AuthPayload }).user;
    const tenantId = await requireTenantIdFromAuth(res, user);
    if (!tenantId) return;
    const cfg = await getOrCreateOrderFormConfig(prisma, tenantId);
    res.json({
      labels: resolveOrderTimeSlotLabels(parseOrderTimeSlotLabelsJson(cfg.timeSlotLabelsJson)),
    });
  } catch (err) {
    console.error('time-slot-labels get error:', err);
    res.status(500).json({ error: '시간대 표시 문구를 불러올 수 없습니다.' });
  }
});

/** 관리자/마케터: 폼 메시지 설정 조회 (by-token보다 먼저 선언) */
router.get(
  '/form-config',
  authMiddleware,
  requireStaffPermission('orderform.formConfig', 'orderform.issue'),
  async (req, res) => {
  try {
    const user = (req as unknown as { user: AuthPayload }).user;
    const tenantId = await requireTenantIdFromAuth(res, user);
    if (!tenantId) return;
    const config = await getOrCreateOrderFormConfig(prisma, tenantId);
    res.json(config);
  } catch (err) {
    console.error('form-config get error:', err);
    res.json(DEFAULT_FORM_CONFIG);
  }
});

/** 관리자: 브랜드별 취소·변경 안내 덮어쓰기 (`OperatingCompany.config`) */
router.put(
  '/form-config/brand-cancellation-guide',
  authMiddleware,
  requireStaffPermission('orderform.formConfig'),
  async (req, res) => {
    try {
      const user = (req as unknown as { user: AuthPayload }).user;
      const tenantId = await requireTenantIdFromAuth(res, user);
      if (!tenantId) return;
      const body = req.body as { operatingCompanyId?: unknown; items?: unknown };
      const operatingCompanyId =
        typeof body.operatingCompanyId === 'string' ? body.operatingCompanyId.trim() : '';
      if (!operatingCompanyId) {
        res.status(400).json({ error: '영업 브랜드를 선택해 주세요.' });
        return;
      }
      const row = await prisma.operatingCompany.findFirst({
        where: { id: operatingCompanyId, tenantId },
        select: { id: true, config: true },
      });
      if (!row) {
        res.status(404).json({ error: '영업 브랜드를 찾을 수 없습니다.' });
        return;
      }
      let items: string[] | undefined;
      try {
        items = body.items === null ? undefined : normalizeCancellationGuideItems(body.items);
      } catch {
        res.status(400).json({ error: '안내 문구 형식이 올바르지 않습니다.' });
        return;
      }
      const existing = parseOperatingCompanyConfig(row.config);
      if (items?.length) existing.cancellationGuideItems = items;
      else delete existing.cancellationGuideItems;
      await prisma.operatingCompany.update({
        where: { id: row.id },
        data: { config: operatingCompanyConfigToJson(existing) as Prisma.InputJsonValue },
      });
      res.json({
        operatingCompanyId: row.id,
        cancellationGuideItems: existing.cancellationGuideItems ?? null,
      });
    } catch (err) {
      console.error('brand-cancellation-guide put error:', err);
      res.status(500).json({ error: '브랜드 안내를 저장하지 못했습니다.' });
    }
  },
);

/** 관리자: 폼 메시지 설정 수정 */
router.put('/form-config', authMiddleware, requireStaffPermission('orderform.formConfig'), async (req, res) => {
  const body = req.body as Record<string, unknown>;
  try {
    const user = (req as unknown as { user: AuthPayload }).user;
    const tenantId = await requireTenantIdFromAuth(res, user);
    if (!tenantId) return;
    await getOrCreateOrderFormConfig(prisma, tenantId);
    const updated = await prisma.orderFormConfig.update({
      where: { tenantId },
      data: {
        ...(body.formTitle != null && { formTitle: String(body.formTitle) }),
        ...(body.priceLabel != null && { priceLabel: body.priceLabel ? String(body.priceLabel) : null }),
        // 리뷰 문구는 "비우면 숨김" 가능 — ''(빈 문자열)은 그대로 저장(숨김), null만 미설정(기본문구). undefined면 변경 안 함
        ...(body.reviewEventText !== undefined && {
          reviewEventText: body.reviewEventText == null ? null : String(body.reviewEventText),
        }),
        ...(body.footerNotice1 != null && { footerNotice1: body.footerNotice1 ? String(body.footerNotice1) : null }),
        ...(body.footerNotice2 != null && { footerNotice2: body.footerNotice2 ? String(body.footerNotice2) : null }),
        ...(body.infoContent != null && { infoContent: body.infoContent ? String(body.infoContent) : null }),
        ...(body.infoLinkText != null && { infoLinkText: body.infoLinkText ? String(body.infoLinkText) : null }),
        ...(body.submitSuccessTitle != null && { submitSuccessTitle: body.submitSuccessTitle ? String(body.submitSuccessTitle) : null }),
        ...(body.submitSuccessBody != null && { submitSuccessBody: body.submitSuccessBody ? String(body.submitSuccessBody) : null }),
        ...(body.timeSlotAckTitle != null && {
          timeSlotAckTitle: body.timeSlotAckTitle ? String(body.timeSlotAckTitle) : null,
        }),
        ...(body.timeSlotAckBody != null && {
          timeSlotAckBody: body.timeSlotAckBody ? String(body.timeSlotAckBody) : null,
        }),
        ...(body.timeSlotAckConsentHint != null && {
          timeSlotAckConsentHint: body.timeSlotAckConsentHint ? String(body.timeSlotAckConsentHint) : null,
        }),
        ...(body.serviceDateAckTitle != null && {
          serviceDateAckTitle: body.serviceDateAckTitle ? String(body.serviceDateAckTitle) : null,
        }),
        ...(body.serviceDateAckBody != null && {
          serviceDateAckBody: body.serviceDateAckBody ? String(body.serviceDateAckBody) : null,
        }),
        ...(body.serviceDateAckConsentHint != null && {
          serviceDateAckConsentHint: body.serviceDateAckConsentHint
            ? String(body.serviceDateAckConsentHint)
            : null,
        }),
        ...(body.timeSlotLabelsJson !== undefined && {
          timeSlotLabelsJson:
            sanitizeOrderTimeSlotLabelsJsonForSave(body.timeSlotLabelsJson) ?? Prisma.DbNull,
        }),
        ...(body.customerLinkTotalLine != null && {
          customerLinkTotalLine: body.customerLinkTotalLine ? String(body.customerLinkTotalLine) : null,
        }),
        ...(body.customerLinkBalanceLine != null && {
          customerLinkBalanceLine: body.customerLinkBalanceLine ? String(body.customerLinkBalanceLine) : null,
        }),
        ...(body.customerLinkScheduleLine != null && {
          customerLinkScheduleLine: body.customerLinkScheduleLine ? String(body.customerLinkScheduleLine) : null,
        }),
        ...(body.customerLinkTimeDetailLine != null && {
          customerLinkTimeDetailLine: body.customerLinkTimeDetailLine
            ? String(body.customerLinkTimeDetailLine)
            : null,
        }),
        ...(body.customerLinkOrderIntro != null && {
          customerLinkOrderIntro: body.customerLinkOrderIntro ? String(body.customerLinkOrderIntro) : null,
        }),
        ...(body.customerLinkCsNotice != null && {
          customerLinkCsNotice: body.customerLinkCsNotice ? String(body.customerLinkCsNotice) : null,
        }),
        ...(body.customerLinkCsUrlLabel != null && {
          customerLinkCsUrlLabel: body.customerLinkCsUrlLabel ? String(body.customerLinkCsUrlLabel) : null,
        }),
        ...(body.customerLinkPaybackBlock != null && {
          customerLinkPaybackBlock: body.customerLinkPaybackBlock ? String(body.customerLinkPaybackBlock) : null,
        }),
        ...(body.customerLinkBlockOrder !== undefined && {
          customerLinkBlockOrder: normalizeCustomerLinkBlockOrder(body.customerLinkBlockOrder),
        }),
        ...(body.issueFillRules !== undefined && {
          issueFillRules: sanitizeOrderFormFillRulesForSave(body.issueFillRules) as Prisma.InputJsonValue,
        }),
      },
    });
    if (formConfigBodyTouchesCustomerLink(body)) {
      notifyOrderFormCustomerLinkConfigRefresh(tenantId);
    }
    res.json(updated);
  } catch (err) {
    console.error('form-config put error:', err);
    const message = err instanceof Error ? err.message : String(err);
    const isValidation = message.includes('시간대');
    res.status(isValidation ? 400 : 500).json({
      error: isValidation ? message : '폼 메시지 저장에 실패했습니다.',
      details: message,
    });
  }
});

/** 관리자/마케터: 고객 링크 메시지 — 브랜드별 목록 */
router.get(
  '/customer-link-configs',
  authMiddleware,
  requireStaffPermission('orderform.formConfig', 'orderform.issue'),
  async (req, res) => {
    try {
      const user = (req as unknown as { user: AuthPayload }).user;
      const tenantId = await requireTenantIdFromAuth(res, user);
      if (!tenantId) return;
      const items = await listOrderFormBrandCustomerLinkConfigs(prisma, tenantId);
      res.json({ items });
    } catch (err) {
      console.error('customer-link-configs list error:', err);
      res.status(500).json({ error: '고객 링크 설정 목록을 불러올 수 없습니다.' });
    }
  },
);

/** 관리자/마케터: 고객 링크 메시지 — 브랜드별 조회 */
router.get(
  '/customer-link-config',
  authMiddleware,
  requireStaffPermission('orderform.formConfig', 'orderform.issue'),
  async (req, res) => {
    const operatingCompanyId =
      typeof req.query.operatingCompanyId === 'string' ? req.query.operatingCompanyId.trim() : '';
    if (!operatingCompanyId) {
      res.status(400).json({ error: 'operatingCompanyId가 필요합니다.' });
      return;
    }
    try {
      const user = (req as unknown as { user: AuthPayload }).user;
      const tenantId = await requireTenantIdFromAuth(res, user);
      if (!tenantId) return;
      const config = await getOrCreateOrderFormBrandCustomerLinkConfig(
        prisma,
        tenantId,
        operatingCompanyId,
      );
      res.json(config);
    } catch (err) {
      if (err instanceof Error && err.message === 'INVALID_BRAND') {
        res.status(404).json({ error: '영업 브랜드를 찾을 수 없습니다.' });
        return;
      }
      console.error('customer-link-config get error:', err);
      res.status(500).json({ error: '고객 링크 설정을 불러올 수 없습니다.' });
    }
  },
);

/** 관리자/마케터: 고객 링크 메시지 — 브랜드별 저장 */
router.put(
  '/customer-link-config',
  authMiddleware,
  requireStaffPermission('orderform.formConfig'),
  async (req, res) => {
    const body = req.body as Record<string, unknown>;
    const operatingCompanyId =
      typeof body.operatingCompanyId === 'string' ? body.operatingCompanyId.trim() : '';
    if (!operatingCompanyId) {
      res.status(400).json({ error: 'operatingCompanyId가 필요합니다.' });
      return;
    }
    try {
      const user = (req as unknown as { user: AuthPayload }).user;
      const tenantId = await requireTenantIdFromAuth(res, user);
      if (!tenantId) return;
      const updated = await upsertOrderFormBrandCustomerLinkConfig(
        prisma,
        tenantId,
        operatingCompanyId,
        body,
      );
      notifyOrderFormCustomerLinkConfigRefresh(tenantId, operatingCompanyId);
      res.json(updated);
    } catch (err) {
      if (err instanceof Error && err.message === 'INVALID_BRAND') {
        res.status(404).json({ error: '영업 브랜드를 찾을 수 없습니다.' });
        return;
      }
      console.error('customer-link-config put error:', err);
      res.status(500).json({
        error: '고객 링크 설정 저장에 실패했습니다.',
        details: err instanceof Error ? err.message : String(err),
      });
    }
  },
);

/** 접수 수정 발주서 모달(staffView=1)에서는 제출·메일 재발송을 받지 않는다. */
function rejectStaffOrderPreviewWrite(req: import('express').Request, res: import('express').Response): boolean {
  const referer = req.get('referer') ?? '';
  let staffView = false;
  try {
    staffView = new URL(referer).searchParams.get('staffView') === '1';
  } catch {
    staffView = referer.includes('staffView=1');
  }
  if (!staffView) return false;
  res.status(400).json({ error: '접수 수정 보기에서는 제출·메일 발송이 되지 않습니다.' });
  return true;
}

/** 공개: 제출 확인서 — 접수 확인 메일 재발송 */
router.post('/by-token/:token/resend-submission-email', async (req, res) => {
  if (rejectStaffOrderPreviewWrite(req, res)) return;
  const { token } = req.params;
  const body = req.body as { additionalEmail?: string | null };
  const form = await prisma.orderForm.findUnique({
    where: { token },
    select: {
      id: true,
      tenantId: true,
      submittedAt: true,
      customerEmail: true,
    },
  });
  if (!form) {
    res.status(404).json({ error: '발주서를 찾을 수 없습니다.' });
    return;
  }
  try {
    await assertPublicOrderFormAccess(form.tenantId, req);
  } catch (e) {
    if (respondPublicTenantAccessError(res, e)) return;
    throw e;
  }
  if (!form.submittedAt) {
    res.status(400).json({ error: '제출 완료 후에만 확인 메일을 받을 수 있습니다.' });
    return;
  }

  const existingLog = await prisma.orderFormSubmissionEmailLog.findFirst({
    where: { tenantId: form.tenantId, orderFormId: form.id },
    select: { updatedAt: true },
  });
  if (existingLog && Date.now() - existingLog.updatedAt.getTime() < 45_000) {
    res.status(429).json({ error: '잠시 후 다시 시도해 주세요. (45초 간격)' });
    return;
  }

  const primaryRaw = form.customerEmail?.trim() ?? '';
  const additionalRaw = typeof body.additionalEmail === 'string' ? body.additionalEmail.trim() : '';
  let additionalEmail: string | null = null;
  if (additionalRaw) {
    try {
      additionalEmail = assertValidCustomerEmail(additionalRaw);
    } catch (e) {
      res.status(400).json({ error: e instanceof Error ? e.message : '추가 이메일 형식을 확인해 주세요.' });
      return;
    }
  }

  let primaryEmail: string;
  try {
    if (primaryRaw) {
      primaryEmail = assertValidCustomerEmail(primaryRaw);
    } else if (additionalEmail) {
      primaryEmail = additionalEmail;
    } else {
      res.status(400).json({ error: '받을 이메일 주소를 입력해 주세요.' });
      return;
    }
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : '이메일 형식을 확인해 주세요.' });
    return;
  }

  const sendInput = await buildOrderFormSubmissionEmailSendInput({
    tenantId: form.tenantId,
    orderFormId: form.id,
    customerEmail: primaryEmail,
  });
  if (!sendInput) {
    res.status(400).json({ error: '접수 확인 메일을 보낼 수 없습니다. 업체에 문의해 주세요.' });
    return;
  }

  const additionalEmails =
    additionalEmail && additionalEmail !== primaryEmail ? [additionalEmail] : [];

  try {
    const result = await sendOrderFormSubmissionConfirmationEmail({
      ...sendInput,
      customerEmail: primaryEmail,
      additionalEmails,
    });
    const log = await prisma.orderFormSubmissionEmailLog.findFirst({
      where: { tenantId: form.tenantId, orderFormId: form.id },
      select: { status: true, toEmail: true, lastError: true, sentAt: true },
    });
    res.json({
      ok: result.status === 'SENT',
      status: result.status,
      submissionEmail: serializeSubmissionEmailLogPublic(log),
      additionalResults: result.additionalResults?.map(({ email, ok }) => ({ email, ok })),
    });
  } catch (e) {
    res.status(400).json({ error: '메일 발송에 실패했습니다. 잠시 후 다시 시도해 주세요.' });
  }
});

/** 공개: 토큰으로 발주서 조회 (인증 불필요) */
router.get('/by-token/:token', async (req, res) => {
  const { token } = req.params;
  const brandSlug = typeof req.query.brand === 'string' ? req.query.brand : null;
  const previewRaw =
    isDesignerPreviewOrderToken(token) && typeof req.query.previewTemplateId === 'string'
      ? req.query.previewTemplateId.trim()
      : '';
  try {
    const loaded = await loadPublicOrderFormByToken(prisma, token, {
      brandSlug,
      overrideTemplateId: previewRaw || null,
    });
    if (!loaded) {
      res.status(404).json({ error: '발주서를 찾을 수 없습니다.' });
      return;
    }
    const slug = publicTenantSlugFromQuery(req)?.trim().toLowerCase();
    if (slug && slug !== loaded.tenant.slug.toLowerCase()) {
      await validateOptionalPublicTenantSlug(loaded.tenant.id, slug);
    }
    assertBundleTenantOpen(loaded.tenant);
    res.json(loaded.payload);
  } catch (e) {
    if (respondPublicTenantAccessError(res, e)) return;
    throw e;
  }
});

/** 공개: 발주서 제출 (고객이 작성 후 제출 → 문의로 등록) */
router.post('/submit/:token', async (req, res) => {
  if (rejectStaffOrderPreviewWrite(req, res)) return;
  const { token } = req.params;
  if (isDesignerPreviewOrderToken(token)) {
    res.status(400).json({ error: '미리보기 발주서는 제출할 수 없습니다.' });
    return;
  }
  const body = req.body as {
    cleaningKind?: string;
    customerName: string;
    address: string;
    addressDetail?: string;
    customerPhone: string;
    customerPhone2: string;
    customerEmail: string;
    customerEmailUnused?: boolean | string;
    /** 공급면적(분양평수)일 때만 필수 */
    areaPyeong?: number | string | null;
    areaBasis: string;
    exclusiveAreaSqm?: number | string | null;
    propertyType: string;
    preferredDate: string;
    preferredTime: string;
    preferredTimeDetail?: string | null;
    roomCount?: number;
    balconyCount?: number;
    bathroomCount?: number;
    kitchenCount?: number;
    buildingType: string;
    moveInTiming?: string;
    moveInDate?: string;
    /** 거주 외일 때 날짜 대신 미정 선택 */
    moveInDateUndecided?: boolean | string;
    specialNotes?: string;
    isOneRoom?: boolean | string;
    oneRoomLoft?: boolean | string | null;
    oneRoomSlidingPartition?: boolean | string | null;
    structureBalconyNonExpanded?: boolean | string | null;
    structurePartitionWall?: boolean | string | null;
    structureOutdoorTerrace?: boolean | string | null;
    professionalOptionIds?: unknown;
    answers?: unknown;
    /** 마케터 주소 잠금이 아닐 때 true — 고객이 「주소 검색」으로 선택했음을 표시 */
    addressSelectedViaSearch?: boolean | string;
    consents?: unknown;
  };

  const form = await prisma.orderForm.findUnique({ where: { token } });
  if (!form) {
    res.status(404).json({ error: '발주서를 찾을 수 없습니다.' });
    return;
  }
  try {
    await assertPublicOrderFormAccess(form.tenantId, req);
  } catch (e) {
    if (respondPublicTenantAccessError(res, e)) return;
    throw e;
  }
  const submitTenantId = form.tenantId;
  const trashedLinkedInquiry = await prisma.inquiry.findFirst({
    where: { tenantId: submitTenantId, orderFormId: form.id, deletedAt: { not: null } },
    select: { id: true },
  });
  if (trashedLinkedInquiry) {
    res.status(409).json({
      error: '연결된 접수가 삭제 처리되어 제출할 수 없습니다. 업체에 문의해 주세요.',
    });
    return;
  }
  // 마케터가 선입력(잠금)한 값은 고객 제출 본문보다 우선 — 변조 방지
  overlayPrefillOntoSubmitBody(body as unknown as Record<string, unknown>, form.prefillAnswers);
  const prefillLockedKeys = lockedKeysFromPrefill(form.prefillAnswers);

  const addressTrim = body.address != null ? String(body.address).trim() : '';
  if (!addressTrim || isOrderFormPendingPlaceholderAddress(addressTrim)) {
    res.status(400).json({ error: '「주소 검색」 버튼으로 주소를 선택해 주세요.' });
    return;
  }
  const marketerAddressLocked = isMarketerLockedOrderFormAddress(form.prefillAnswers);
  if (
    !marketerAddressLocked &&
    !parseAddressSelectedViaSearchFlag(body.addressSelectedViaSearch)
  ) {
    res.status(400).json({ error: '「주소 검색」 버튼으로 주소를 선택해 주세요.' });
    return;
  }
  if (!prefillLockedKeys.has('addressDetail')) {
    const addressDetailTrim =
      body.addressDetail != null ? String(body.addressDetail).trim() : '';
    if (!addressDetailTrim) {
      res.status(400).json({ error: '상세주소를 입력해 주세요.' });
      return;
    }
  }

  const rawSelections = parseProfessionalOptionSelectionsRaw(body.professionalOptionIds);
  const professionalSelections = await filterActiveProfessionalOptionSelections(
    prisma,
    submitTenantId,
    rawSelections,
  );
  const professionalIds = professionalSelections.map((s) => s.id);
  const professionalOptionIdsJson = serializeProfessionalOptionSelectionsJson(professionalSelections);
  const isOneRoom = parseIsOneRoomFlag(body.isOneRoom);
  const oneRoomStructure = oneRoomStructureForSave(isOneRoom, body.oneRoomLoft, body.oneRoomSlidingPartition);
  const homeStructure = homeStructureForSave(
    body.structureBalconyNonExpanded,
    body.structurePartitionWall,
    body.structureOutdoorTerrace,
  );
  const skOpsUi = await isSkCleantecOpsUiEnabled(submitTenantId);
  const customerSpecialNotes = resolveOneRoomSpecialNotes(
    body.specialNotes != null ? String(body.specialNotes) : null,
    isOneRoom,
    { omitAutoPhrase: skOpsUi },
  );
  if (form.submittedAt) {
    res.status(410).json({ error: '이미 제출된 발주서입니다.' });
    return;
  }
  /* 복층·미닫이 null 허용 — 접수에 「구조 확인 전」. 필수 검사는 고객 위저드 단계 이동에서만. */
  if (!isHomeStructureAnswered(homeStructure)) {
    res.status(400).json({ error: '집 구조를 골라 주세요. 없으면 「해당 없음」을 선택해 주세요.' });
    return;
  }

  const submitTemplate = await getPublicTemplateForForm(prisma, submitTenantId, form.templateId);
  const collectCleaningKind = shouldCollectOrderFormCleaningKind(submitTemplate);
  const customerPages = submitTemplate?.customerPages ?? [];
  const cleaningKind = matchCleaningKindChoice(body.cleaningKind, customerPages);
  if (collectCleaningKind && !cleaningKind) {
    res.status(400).json({ error: '청소 종류를 선택해 주세요.' });
    return;
  }
  const tplOn = (key: string) => templateHasSystemField(submitTemplate, key);

  const customerPhone2Norm =
    body.customerPhone2 != null ? String(body.customerPhone2).trim() : '';
  if (!customerPhone2Norm) {
    res.status(400).json({ error: '보조 전화번호를 입력해주세요.' });
    return;
  }

  let customerEmailNorm: string | null = null;
  const customerEmailUnused =
    body.customerEmailUnused === true || body.customerEmailUnused === 'true';
  if (tplOn('customerEmail') && !customerEmailUnused) {
    try {
      customerEmailNorm = assertValidCustomerEmail(body.customerEmail);
    } catch (e) {
      res.status(400).json({ error: (e as Error).message || '이메일을 입력해 주세요.' });
      return;
    }
  }

  const adminAreaLocked = isOrderFormAreaLocked(form);
  let areaBasisNorm: string | null = null;
  let areaPyeongOut: number | null = null;
  let exclusiveAreaSqm: number | null = null;

  if (tplOn('areaPyeong') || adminAreaLocked) {
    if (adminAreaLocked) {
      areaBasisNorm = String(form.areaBasis).trim();
      areaPyeongOut = form.areaPyeong!;
    } else {
      areaBasisNorm = String(body.areaBasis || '').trim();
      if (areaBasisNorm !== '공급' && areaBasisNorm !== '전용') {
        res.status(400).json({ error: '면적 기준으로 공급면적 또는 전용면적을 선택해주세요.' });
        return;
      }
      if (areaBasisNorm === '공급') {
        const rawPy = body.areaPyeong;
        if (rawPy == null || (typeof rawPy === 'string' && rawPy.trim() === '')) {
          res.status(400).json({ error: '공급면적(분양평수)을 평 단위로 입력해 주세요.' });
          return;
        }
        const n =
          typeof rawPy === 'number'
            ? rawPy
            : Number(String(rawPy).replace(/,/g, '').trim());
        if (!Number.isFinite(n) || n <= 0 || n > 100_000) {
          res.status(400).json({ error: '분양평수(평)는 양수 숫자로 입력해 주세요.' });
          return;
        }
        areaPyeongOut = n;
      } else {
        const rawPy = body.areaPyeong;
        if (rawPy == null || (typeof rawPy === 'string' && rawPy.trim() === '')) {
          res.status(400).json({ error: '전용면적(실제 내 집 공간)을 평 단위로 입력해 주세요.' });
          return;
        }
        const n =
          typeof rawPy === 'number'
            ? rawPy
            : Number(String(rawPy).replace(/,/g, '').trim());
        if (!Number.isFinite(n) || n <= 0 || n > 100_000) {
          res.status(400).json({ error: '전용면적(평)은 양수 숫자로 입력해 주세요.' });
          return;
        }
        areaPyeongOut = n;
        exclusiveAreaSqm = null;
      }
    }
  }

  let propertyTypeNorm = '';
  let propertyTypeStored: string | null = null;
  let propertyTypeForDisplay = '';
  if (tplOn('propertyType')) {
    propertyTypeNorm = String(body.propertyType || '').trim();
    if (!hasOrderFormBuildingTypeChoice(propertyTypeNorm, isOneRoom)) {
      res.status(400).json({ error: '아파트·오피스텔 등 건축물 유형 또는 원/투룸을 선택해주세요.' });
      return;
    }
    propertyTypeStored = propertyTypeNorm || null;
    propertyTypeForDisplay =
      orderFormPropertyTypeDisplay(propertyTypeNorm, isOneRoom, oneRoomLabelWhenSkOpsEnabled(skOpsUi)) ?? '';
  }

  // 날짜·시간대는 따로 잠근다. 날짜만 있거나 시간대가 슬롯이 아니면 고객 입력을 받는다.
  const adminDateLocked = Boolean(normalizeGuidePreferredDateYmd(form.preferredDate));
  const storedTime = (form.preferredTime && String(form.preferredTime).trim()) || '';
  const bodyTime = (body.preferredTime && String(body.preferredTime).trim()) || '';
  const useDateStr = adminDateLocked
    ? (normalizeGuidePreferredDateYmd(form.preferredDate) ?? '')
    : (normalizeGuidePreferredDateYmd(body.preferredDate) ?? '');
  const submitFormConfig = await resolvePublicFormConfigForOrderForm(
    prisma,
    submitTenantId,
    form.operatingCompanyId,
    { preferredDateYmd: useDateStr || null },
  );
  const slotLabels = submitFormConfig.timeSlotLabels;
  const adminTimeLocked = Boolean(resolvePreferredTimeSlotForDetail(storedTime, slotLabels));
  const useTimeStr = canonicalizeTimeSlotOptionValue(
    adminTimeLocked ? storedTime : bodyTime || storedTime,
    slotLabels,
  );
  if (!useDateStr || !useTimeStr) {
    if (tplOn('preferredDate') || tplOn('preferredTime')) {
      res.status(400).json({ error: '청소 날짜와 시간을 입력해주세요.' });
      return;
    }
  }
  if (useTimeStr && !allowsPreferredTimeForTemplate(submitTemplate, useTimeStr, slotLabels)) {
    res.status(400).json({ error: '시간대를 선택해주세요.' });
    return;
  }

  const adminDetailLocked = Boolean(
    form.preferredTimeDetail && String(form.preferredTimeDetail).trim()
  );
  const useDetailStr = adminDetailLocked
    ? String(form.preferredTimeDetail).trim()
    : body.preferredTimeDetail != null && String(body.preferredTimeDetail).trim()
      ? String(body.preferredTimeDetail).trim()
      : null;

  const submitDetailChoices = configuredDetailsFromPublicTemplate(submitTemplate, useTimeStr, slotLabels);
  if (
    !adminDetailLocked &&
    useDetailStr &&
    !isAllowedPreferredTimeDetail(
      useTimeStr,
      useDetailStr,
      submitDetailChoices,
    )
  ) {
    res.status(400).json({
      error: '구체적 시각을 해당 시간대에서 허용되는 범위로 선택해 주세요.',
    });
    return;
  }

  if (
    tplOn('preferredTimeDetail') &&
    !adminDetailLocked &&
    useTimeStr === '사이청소' &&
    !useDetailStr &&
    submitDetailChoices?.length !== 0
  ) {
    res.status(400).json({ error: '사이청소 선택 시 구체적 시각을 선택해 주세요.' });
    return;
  }

  const preferredDate = preferredDateYmdToKstNoon(useDateStr);

  const moveInTimingParsed = tplOn('moveInDate') ? parseMoveInTiming(body.moveInTiming) : null;
  const moveInUndecidedRaw = body.moveInDateUndecided;
  let moveInUndecided =
    moveInUndecidedRaw === true ||
    moveInUndecidedRaw === 'true' ||
    String(moveInUndecidedRaw ?? '') === '1';

  let moveInDateStr =
    body.moveInDate != null && String(body.moveInDate).trim()
      ? String(body.moveInDate).trim()
      : null;

  if (moveInTimingParsed === 'NOT_APPLICABLE') {
    moveInDateStr = null;
  } else if (moveInUndecided) {
    moveInDateStr = null;
  } else if (moveInDateStr && !/^\d{4}-\d{2}-\d{2}$/.test(moveInDateStr)) {
    res.status(400).json({ error: '이사 예정일 형식이 올바르지 않습니다.' });
    return;
  }

  if (moveInDateStr) {
    const todayYmd = kstTodayYmd();
    if (moveInDateStr < todayYmd) {
      res.status(400).json({ error: '이사 예정일은 오늘(한국 기준) 이후 날짜만 선택할 수 있습니다.' });
      return;
    }
  }

  if (tplOn('moveInDate')) {
    const moveInErr = validateMoveInTimingFields(
      {
        moveInTiming: moveInTimingParsed,
        moveInDate: moveInDateStr,
        moveInDateUndecided: moveInUndecided,
      },
      { requireTiming: true },
    );
    if (moveInErr) {
      res.status(400).json({ error: moveInErr });
      return;
    }
    if (moveInTimingParsed === 'NOT_APPLICABLE') {
      moveInUndecided = false;
    } else if (moveInTimingParsed === 'SAME_DAY') {
      moveInUndecided = false;
    }
  }

  let roomCountOut: number | null = null;
  let balconyCountOut: number | null = null;
  let bathroomCountOut: number | null = null;
  let kitchenCountOut: number | null = null;
  if (tplOn('roomCount')) {
    const spaceErr = validateOrderFormSpaceCounts(body as unknown as Record<string, unknown>);
    if (spaceErr) {
      res.status(400).json({ error: spaceErr });
      return;
    }
    roomCountOut = parseOrderFormSpaceCount(body.roomCount);
    balconyCountOut = parseOrderFormSpaceCount(body.balconyCount);
    bathroomCountOut = parseOrderFormSpaceCount(body.bathroomCount);
    kitchenCountOut = parseOrderFormSpaceCount(body.kitchenCount);
  }

  const moveInDate = moveInDateStr ? new Date(moveInDateStr + 'T12:00:00') : null;

  const profLabelRows =
    professionalIds.length > 0
      ? await prisma.professionalSpecialtyOption.findMany({
          where: { tenantId: submitTenantId, id: { in: professionalIds } },
          select: { id: true, label: true },
        })
      : [];
  const profLabelById = new Map(profLabelRows.map((r) => [r.id, r.label]));
  const professionalOptionLabels = professionalIds.map((id) => profLabelById.get(id) ?? id);

  const profIssuedSummary = await buildProfOptionIssuedSummaryParts(
    prisma,
    submitTenantId,
    professionalOptionIdsJson,
  );
  const profOptionsExtraSum = profIssuedSummary.extraSum;
  const grandTotalAmount = form.totalAmount + profOptionsExtraSum;
  const snapshotProfOptionLabels =
    profIssuedSummary.parts.length > 0
      ? profIssuedSummary.parts.map((p) => p.displayLine)
      : professionalOptionLabels;

  // 동적 템플릿 추가 항목 — 답변 정규화 + 라벨 부여(스냅샷 보존, 템플릿 변경에 안전)
  const staffOnlyFields = await listStaffOnlyCustomFieldsForSnapshot(
    prisma,
    submitTenantId,
    form.templateId,
  );
  const customAnswers: Record<string, unknown> = submitTemplate
    ? {
        ...sanitizeCustomAnswers(body.answers, submitTemplate.customFields),
        ...sanitizeCustomAnswers(body.answers, staffOnlyFields),
      }
    : staffOnlyFields.length > 0
      ? sanitizeCustomAnswers(body.answers, staffOnlyFields)
      : {};
  if (collectCleaningKind && cleaningKind) {
    customAnswers[ORDER_FORM_CLEANING_KIND_FIELD_KEY] = cleaningKind;
  }
  customAnswers.oneRoomLoft = oneRoomStructure.oneRoomLoft;
  customAnswers.oneRoomSlidingPartition = oneRoomStructure.oneRoomSlidingPartition;
  customAnswers.structureBalconyNonExpanded = homeStructure.structureBalconyNonExpanded;
  customAnswers.structurePartitionWall = homeStructure.structurePartitionWall;
  customAnswers.structureOutdoorTerrace = homeStructure.structureOutdoorTerrace;
  const rawExtraAnswers =
    body.answers && typeof body.answers === 'object' ? (body.answers as Record<string, unknown>) : {};
  for (const page of customerPages) {
    if (!page.id.startsWith('extra_') || !page.enabled) continue;
    const value = rawExtraAnswers[page.id];
    if (typeof value === 'string' && value.trim()) customAnswers[page.id] = value.trim().slice(0, 2000);
    else if (Array.isArray(value)) customAnswers[page.id] = value.map((item) => String(item)).slice(0, 20);
  }
  const customAnswersData =
    Object.keys(customAnswers).length > 0
      ? { customerAnswers: customAnswers as Prisma.InputJsonValue }
      : {};
  const snapshotCustomFields = [
    ...(submitTemplate?.customFields ?? []),
    ...staffOnlyFields.filter(
      (f) => !(submitTemplate?.customFields ?? []).some((p) => p.fieldKey === f.fieldKey),
    ),
  ];
  const templateAnswers: Prisma.InputJsonValue[] = snapshotCustomFields
    .filter((cf) => customAnswers[cf.fieldKey] != null)
    .map((cf) => ({
      fieldKey: cf.fieldKey,
      label: cf.label,
      value: customAnswers[cf.fieldKey] as Prisma.InputJsonValue,
    }));
  for (const page of customerPages) {
    if (!page.id.startsWith('extra_') || customAnswers[page.id] == null) continue;
    templateAnswers.push({
      fieldKey: page.id,
      label: page.title,
      value: customAnswers[page.id] as Prisma.InputJsonValue,
    });
  }
  if (collectCleaningKind && cleaningKind) {
    templateAnswers.unshift({
      fieldKey: ORDER_FORM_CLEANING_KIND_FIELD_KEY,
      label: ORDER_FORM_CLEANING_KIND_LABEL,
      value: cleaningKind,
    });
  }

  const needsServiceDateConsent = !adminDateLocked && tplOn('preferredDate') && Boolean(useDateStr);
  const needsTimeSlotConsent = !adminTimeLocked && tplOn('preferredTime') && Boolean(useTimeStr);
  const consentResult = validateOrderFormSubmitConsents({
    consentsRaw: body.consents,
    requireExtraWork: form.extraWorkNotice === true,
    needsServiceDateConsent,
    needsTimeSlotConsent,
    useDateStr,
    useTimeStr,
    useDetailStr,
    formConfig: submitFormConfig,
  });
  if (!consentResult.ok) {
    res.status(400).json({ error: consentResult.error });
    return;
  }

  let guideTermsStored = consentResult.consents.guideTerms;
  try {
    const uploaded = await persistOrderFormGuideSignature({
      orderFormId: form.id,
      png: consentResult.guideSignaturePng,
    });
    guideTermsStored = {
      agreedAt: consentResult.consents.guideTerms!.agreedAt,
      typedName: consentResult.consents.guideTerms!.typedName,
      signatureUrl: uploaded.signatureUrl,
    };
  } catch (e) {
    console.error('[orderform-guide-sign]', e instanceof Error ? e.message : e);
    res.status(503).json({ error: '서명을 저장하지 못했습니다. 잠시 후 다시 제출해 주세요.' });
    return;
  }

  const customerSubmissionSnapshot = humanizeCustomerSubmissionSnapshot({
    version: 1,
    capturedAt: new Date().toISOString(),
    consents: {
      ...consentResult.consents,
      guideTerms: guideTermsStored,
    },
    template: submitTemplate
      ? {
          id: submitTemplate.id,
          title: submitTemplate.title,
          icon: submitTemplate.icon,
          version: form.templateVersion ?? null,
        }
      : null,
    templateAnswers,
    fields: {
      customerName: String(body.customerName || form.customerName || '').trim() || form.customerName,
      address: String(body.address ?? ''),
      addressDetail:
        body.addressDetail != null && String(body.addressDetail).trim()
          ? String(body.addressDetail).trim()
          : null,
      customerPhone: String(body.customerPhone ?? ''),
      customerPhone2: customerPhone2Norm,
      customerEmail: customerEmailNorm,
      areaPyeong: areaPyeongOut,
      areaBasis: areaBasisNorm,
      exclusiveAreaSqm,
      propertyType: propertyTypeForDisplay,
      isOneRoom,
      oneRoomLoft: oneRoomStructure.oneRoomLoft,
      oneRoomSlidingPartition: oneRoomStructure.oneRoomSlidingPartition,
      structureBalconyNonExpanded: homeStructure.structureBalconyNonExpanded,
      structurePartitionWall: homeStructure.structurePartitionWall,
      structureOutdoorTerrace: homeStructure.structureOutdoorTerrace,
      preferredDate: useDateStr,
      preferredTime: useTimeStr,
      preferredTimeDetail: useDetailStr,
      roomCount: roomCountOut,
      bathroomCount: bathroomCountOut,
      balconyCount: balconyCountOut,
      kitchenCount: kitchenCountOut,
      buildingType:
        body.buildingType != null && String(body.buildingType).trim()
          ? String(body.buildingType).trim()
          : null,
      moveInTiming: moveInTimingParsed,
      moveInDate: moveInDateStr,
      moveInDateUndecided: moveInUndecided,
      specialNotes: customerSpecialNotes,
      professionalOptionIds: [...professionalOptionIdsJson],
      professionalOptionLabels: snapshotProfOptionLabels,
      cleaningKind: collectCleaningKind ? cleaningKind : null,
      cleaningKindLabel: collectCleaningKind ? labelForCustomerCleaningKind(cleaningKind, customerPages) : null,
    },
    issuedSummary: {
      totalAmount: form.totalAmount,
      depositAmount: form.depositAmount,
      balanceAmount: form.balanceAmount,
      optionNote: form.optionNote,
      ...inquiryExtraWorkFromForm(form),
      profOptionsExtraSum,
      grandTotalAmount,
      profOptionGuideLines: profIssuedSummary.guideLines,
    },
  }, customerPages) as Prisma.InputJsonValue;

  const brandSlug = typeof req.query.brand === 'string' ? req.query.brand : null;

  const orderFormListSnapshot = await resolveOrderFormListSnapshotForSubmit(
    prisma,
    submitTenantId,
    form.templateId,
    customAnswers,
  );
  const orderFormListSnapshotData = {
    orderFormListSnapshot: orderFormListSnapshotToPrisma(orderFormListSnapshot),
  };

  const existingPending = await prisma.inquiry.findFirst({
    where: {
      orderFormId: form.id,
      status: { in: ['PENDING', 'DEPOSIT_COMPLETED', 'ORDER_FORM_PENDING'] },
      ...inquiryActiveOnlyWhere(),
    },
    select: { id: true, inquiryNumber: true, operatingCompanyId: true, status: true },
  });

  let changedInquiryId: string | null = null;
  type SubmitChangeLogRef = {
    id: string;
    scheduleAlertKind: ScheduleAlertKind | null;
    lines: string[];
  };
  const submitChangeLogRef: { value: SubmitChangeLogRef | null } = { value: null };
  const submitTenantPlan = await getTenantPlan(submitTenantId);
  const afterSubmitSnap = (): CustomerOrderFormSubmitSnap => ({
    status: 'RECEIVED',
    preferredDate,
    preferredTime: useTimeStr,
    preferredTimeDetail: useDetailStr,
    serviceTotalAmount: form.totalAmount,
    serviceDepositAmount: form.depositAmount,
    serviceBalanceAmount: form.balanceAmount,
  });
  const submitCustomerName = String(body.customerName || form.customerName).trim() || form.customerName;
  try {
  if (existingPending) {
    const submittedAt = new Date();
    await prisma.$transaction(async (tx) => {
      const beforeRow = await tx.inquiry.findUnique({
        where: { id: existingPending.id },
        select: {
          status: true,
          preferredDate: true,
          preferredTime: true,
          preferredTimeDetail: true,
          serviceTotalAmount: true,
          serviceDepositAmount: true,
          serviceBalanceAmount: true,
        },
      });
      if (!beforeRow) {
        throw new Error('SUBMIT_INQUIRY_NOT_FOUND');
      }
      const inquiryNumber =
        existingPending.inquiryNumber ??
        (await allocateNextInquiryNumber(tx, submitTenantId, existingPending.operatingCompanyId));
      await tx.inquiry.update({
        where: { id: existingPending.id },
        data: {
          inquiryNumber,
          customerName: body.customerName || form.customerName,
          customerPhone: body.customerPhone,
          customerPhone2: customerPhone2Norm,
          customerEmail: customerEmailNorm,
          address: body.address,
          addressDetail: body.addressDetail || null,
          areaPyeong: areaPyeongOut,
          areaBasis: areaBasisNorm,
          exclusiveAreaSqm,
          propertyType: propertyTypeStored,
          isOneRoom,
          oneRoomLoft: oneRoomStructure.oneRoomLoft,
          oneRoomSlidingPartition: oneRoomStructure.oneRoomSlidingPartition,
          structureBalconyNonExpanded: homeStructure.structureBalconyNonExpanded,
          structurePartitionWall: homeStructure.structurePartitionWall,
          structureOutdoorTerrace: homeStructure.structureOutdoorTerrace,
          roomCount: roomCountOut,
          bathroomCount: bathroomCountOut,
          balconyCount: balconyCountOut,
          kitchenCount: kitchenCountOut,
          preferredDate,
          preferredTime: useTimeStr,
          preferredTimeDetail: useDetailStr,
          buildingType: body.buildingType || null,
          moveInTiming: moveInTimingParsed,
          moveInDate,
          moveInDateUndecided: moveInUndecided,
          serviceTotalAmount: form.totalAmount,
          serviceDepositAmount: form.depositAmount,
          serviceBalanceAmount: form.balanceAmount,
          ...inquiryExtraWorkFromForm(form),
          intakeChannel: 'order_form_submit',
          status: 'RECEIVED',
          professionalOptionIds: professionalOptionIdsJson,
          profOptionsAmountReviewPending: professionalSelections.length > 0,
          ...orderFormListSnapshotData,
        },
      });
      if (existingPending.status !== 'RECEIVED') {
        await recordInquiryStatusTransition(tx, {
          tenantId: submitTenantId,
          inquiryId: existingPending.id,
          previousStatus: existingPending.status,
          nextStatus: 'RECEIVED',
          actorId: form.createdById,
          occurredAt: submittedAt,
        });
        await chargeInquiryStatusCoinInTx(tx, {
          tenantId: submitTenantId,
          plan: submitTenantPlan,
          inquiryId: existingPending.id,
          status: 'RECEIVED',
        });
      }
      await tx.orderForm.update({
        where: { id: form.id },
        data: {
          submittedAt,
          customerSpecialNotes,
          customerEmail: customerEmailNorm,
          /** 발주서 목록 「예약일」열 — 고객 제출 값을 접수와 동일하게 반영 */
          preferredDate: useDateStr,
          preferredTime: useTimeStr,
          preferredTimeDetail: useDetailStr,
          customerSubmissionSnapshot,
          ...customAnswersData,
        },
      });
      const changeLines = buildCustomerOrderFormSubmitChangeLines(beforeRow, afterSubmitSnap());
      const log = await createInquiryChangeLogInTx(tx, {
        inquiryId: existingPending.id,
        customerName: submitCustomerName,
        actorId: null,
        lines: changeLines,
      });
      submitChangeLogRef.value = { id: log.id, scheduleAlertKind: log.scheduleAlertKind, lines: changeLines };
    });
    changedInquiryId = existingPending.id;
  } else {
    const submittedAt = new Date();
    await prisma.$transaction(async (tx) => {
      const creator = form.createdById
        ? await tx.user.findFirst({
            where: { id: form.createdById, tenantId: submitTenantId },
            select: { role: true },
          })
        : null;
      const operatingCompanyId =
        form.operatingCompanyId ??
        (await resolveInquiryOperatingCompanyId({
          tx,
          tenantId: submitTenantId,
          userId: form.createdById,
          userRole: creator?.role,
          brandSlug,
        }));
      const inquiryNumber = await allocateNextInquiryNumber(tx, submitTenantId, operatingCompanyId);
      const createdInquiry = await tx.inquiry.create({
        data: {
          tenantId: submitTenantId,
          operatingCompanyId,
          inquiryNumber,
          createdById: form.createdById,
          customerName: body.customerName || form.customerName,
          customerPhone: body.customerPhone,
          customerPhone2: customerPhone2Norm,
          customerEmail: customerEmailNorm,
          address: body.address,
          addressDetail: body.addressDetail || null,
          areaPyeong: areaPyeongOut,
          areaBasis: areaBasisNorm,
          exclusiveAreaSqm,
          propertyType: propertyTypeStored,
          isOneRoom,
          oneRoomLoft: oneRoomStructure.oneRoomLoft,
          oneRoomSlidingPartition: oneRoomStructure.oneRoomSlidingPartition,
          structureBalconyNonExpanded: homeStructure.structureBalconyNonExpanded,
          structurePartitionWall: homeStructure.structurePartitionWall,
          structureOutdoorTerrace: homeStructure.structureOutdoorTerrace,
          roomCount: roomCountOut,
          bathroomCount: bathroomCountOut,
          balconyCount: balconyCountOut,
          kitchenCount: kitchenCountOut,
          preferredDate,
          preferredTime: useTimeStr,
          preferredTimeDetail: useDetailStr,
          buildingType: body.buildingType || null,
          moveInTiming: moveInTimingParsed,
          moveInDate,
          moveInDateUndecided: moveInUndecided,
          serviceTotalAmount: form.totalAmount,
          serviceDepositAmount: form.depositAmount,
          serviceBalanceAmount: form.balanceAmount,
          ...inquiryExtraWorkFromForm(form),
          source: '발주서',
          intakeChannel: 'order_form_submit',
          status: 'RECEIVED',
          orderFormId: form.id,
          professionalOptionIds: professionalOptionIdsJson,
          profOptionsAmountReviewPending: professionalSelections.length > 0,
          ...orderFormListSnapshotData,
        },
        select: { id: true },
      });
      await recordInquiryStatusEvent(tx, {
        tenantId: submitTenantId,
        inquiryId: createdInquiry.id,
        status: 'RECEIVED',
        actorId: form.createdById,
        occurredAt: submittedAt,
      });
      await chargeInquiryStatusCoinInTx(tx, {
        tenantId: submitTenantId,
        plan: submitTenantPlan,
        inquiryId: createdInquiry.id,
        status: 'RECEIVED',
      });
      await tx.orderForm.update({
        where: { id: form.id },
        data: {
          submittedAt,
          customerSpecialNotes,
          customerEmail: customerEmailNorm,
          preferredDate: useDateStr,
          preferredTime: useTimeStr,
          preferredTimeDetail: useDetailStr,
          customerSubmissionSnapshot,
          operatingCompanyId: operatingCompanyId,
          ...customAnswersData,
        },
      });
      const changeLines = buildCustomerOrderFormSubmitChangeLines(null, afterSubmitSnap());
      const log = await createInquiryChangeLogInTx(tx, {
        inquiryId: createdInquiry.id,
        customerName: submitCustomerName,
        actorId: null,
        lines: changeLines,
      });
      submitChangeLogRef.value = { id: log.id, scheduleAlertKind: log.scheduleAlertKind, lines: changeLines };
      changedInquiryId = createdInquiry.id;
      await bookOpenHotMarksForCustomerPhones(tx, {
        tenantId: submitTenantId,
        customerPhone: body.customerPhone,
        customerPhone2: customerPhone2Norm,
      });
    });
  }
  } catch (e) {
    const coinErr = mapTenantCoinError(e);
    if (coinErr) {
      res.status(coinErr.status).json({ error: coinErr.message });
      return;
    }
    throw e;
  }

  const geoTarget = await prisma.inquiry.findFirst({
    where: { orderFormId: form.id },
    select: { id: true },
  });
  if (geoTarget) {
    await syncInquiryAddressGeo(prisma, geoTarget.id);
  }

  const celebrateRow = await prisma.inquiry.findFirst({
    where: { orderFormId: form.id },
    select: {
      id: true,
      createdById: true,
      customerName: true,
      inquiryNumber: true,
      source: true,
    },
  });
  if (submitChangeLogRef.value && changedInquiryId) {
    notifyChangeLogToStaff({
      tenantId: submitTenantId,
      customerName: submitCustomerName,
      inquiryId: changedInquiryId,
      lines: submitChangeLogRef.value.lines,
      changeLogId: submitChangeLogRef.value.id,
      scheduleAlertKind: submitChangeLogRef.value.scheduleAlertKind ?? undefined,
    });
  }
  if (celebrateRow) {
    void notifyInquiryCelebrate({
      tenantId: submitTenantId,
      inquiryId: celebrateRow.id,
      createdById: celebrateRow.createdById,
      customerName: celebrateRow.customerName,
      inquiryNumber: celebrateRow.inquiryNumber,
      source: celebrateRow.source,
    });
    const marketerRow = form.createdById
      ? await prisma.user.findFirst({
          where: { id: form.createdById, tenantId: submitTenantId },
          select: { name: true },
        })
      : null;
    void rematchInquiryDeposits(prisma, submitTenantId, celebrateRow.id);
    void notifyOrderFormSubmitToStaff({
      tenantId: submitTenantId,
      inquiryId: celebrateRow.id,
      customerName: submitCustomerName,
      orderFormCreatedById: form.createdById,
      marketerName: marketerRow?.name ?? '담당자',
    }).catch((e) => console.error('[order-form-submit-push]', e));
  }
  if (changedInquiryId) {
    const assigns = await prisma.assignment.findMany({
      where: { inquiryId: changedInquiryId },
      select: { teamLeaderId: true },
    });
    const leaderIds = [...new Set(assigns.map((a) => a.teamLeaderId))];
    if (leaderIds.length > 0) {
      notifyInboxRefresh(leaderIds);
    }
  }

  const emailTarget = await prisma.orderForm.findFirst({
    where: { id: form.id, tenantId: submitTenantId },
    select: {
      id: true,
      customerName: true,
      operatingCompanyId: true,
      preferredDate: true,
      preferredTime: true,
      totalAmount: true,
      depositAmount: true,
      balanceAmount: true,
    },
  });
  const emailInquiry = await prisma.inquiry.findFirst({
    where: { tenantId: submitTenantId, orderFormId: form.id },
    orderBy: { createdAt: 'desc' },
    select: { inquiryNumber: true },
  });
  if (emailTarget && customerEmailNorm) {
    queueOrderFormSubmissionConfirmationEmail({
      tenantId: submitTenantId,
      orderFormId: emailTarget.id,
      operatingCompanyId: emailTarget.operatingCompanyId,
      customerEmail: customerEmailNorm,
      customerName: String(body.customerName || form.customerName).trim() || form.customerName,
      inquiryNumber: emailInquiry?.inquiryNumber ?? null,
      preferredDateYmd: useDateStr,
      preferredTime: useTimeStr,
      totalAmount: emailTarget.totalAmount,
      depositAmount: emailTarget.depositAmount,
      balanceAmount: emailTarget.balanceAmount,
      customerSubmissionSnapshot: customerSubmissionSnapshot,
    });
  }

  if (changedInquiryId) {
    scheduleFollowupBookingSync(prisma, {
      tenantId: submitTenantId,
      inquiryId: changedInquiryId,
      actorUserId: form.createdById,
    });
    void triggerAlimtalkOrderDone({
      tenantId: submitTenantId,
      orderFormId: form.id,
      inquiryId: changedInquiryId,
      toPhone: body.customerPhone,
    }).catch((e) => {
      console.error('[alimtalk] order done auto send failed', {
        tenantId: submitTenantId,
        orderFormId: form.id,
        inquiryId: changedInquiryId,
        error: e instanceof Error ? e.message : String(e),
      });
    });
  }

  res.json({ ok: true });
});

/* ========================= 발주서 현장 사진 (고객 첨부) ========================= */

const photoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 12 * 1024 * 1024 },
});
const photoUploadFields = photoUpload.fields([
  { name: 'images', maxCount: 20 },
  { name: 'image', maxCount: 1 },
]);

/** 공개(토큰): 발주서에 첨부된 사진 목록. 제출 전·후 모두 조회 가능. */
router.get('/by-token/:token/photos', async (req, res) => {
  const { token } = req.params;
  const form = await prisma.orderForm.findUnique({
    where: { token },
    select: { id: true, tenantId: true },
  });
  if (!form) {
    res.status(404).json({ error: '발주서를 찾을 수 없습니다.' });
    return;
  }
  try {
    await assertPublicOrderFormAccess(form.tenantId, req);
  } catch (e) {
    if (respondPublicTenantAccessError(res, e)) return;
    throw e;
  }
  const rows = await listOrderFormPhotos(form.id);
  res.json({ items: rows.map(serializeOrderFormPhoto) });
});

/** 공개(토큰): 고객이 발주서 제출 전에 현장 사진 업로드. 제출 이후에는 수정 불가. */
router.post('/by-token/:token/photos', photoUploadFields, async (req, res) => {
  if (!isCloudinaryConfigured()) {
    res.status(503).json({
      error:
        '사진 업로드가 아직 준비되지 않았습니다. 관리자에게 문의해주세요. (CLOUDINARY 설정 필요)',
    });
    return;
  }
  const { token } = req.params;
  const form = await prisma.orderForm.findUnique({
    where: { token },
    select: { id: true, tenantId: true, submittedAt: true, templateId: true },
  });
  if (!form) {
    res.status(404).json({ error: '발주서를 찾을 수 없습니다.' });
    return;
  }
  try {
    await assertPublicOrderFormAccess(form.tenantId, req);
  } catch (e) {
    if (respondPublicTenantAccessError(res, e)) return;
    throw e;
  }
  if (form.submittedAt) {
    res.status(410).json({ error: '이미 제출된 발주서는 사진을 변경할 수 없습니다.' });
    return;
  }
  const [photoTemplate, photoFormCfg] = await Promise.all([
    getPublicTemplateForForm(prisma, form.tenantId, form.templateId),
    getOrCreateOrderFormConfig(prisma, form.tenantId),
  ]);
  const photoFill = fillRuleOf(mergeOrderFormFillRules(photoFormCfg.issueFillRules), 'photos');
  if (!templateHasSystemField(photoTemplate, ORDER_FORM_PHOTOS_SECTION_KEY) || !canCustomerWrite(photoFill)) {
    res.status(403).json({ error: '이 발주서에서는 사진을 첨부할 수 없습니다.' });
    return;
  }

  const raw = req.files as Record<string, Express.Multer.File[]> | undefined;
  const files = [...(raw?.images ?? []), ...(raw?.image ?? [])];
  if (files.length === 0) {
    res.status(400).json({ error: '이미지 파일을 선택해주세요.' });
    return;
  }

  const MAX_PER_FORM = 20;
  const existingCount = await prisma.orderFormPhoto.count({ where: { orderFormId: form.id } });
  if (existingCount + files.length > MAX_PER_FORM) {
    res.status(400).json({
      error: `사진은 발주서 당 최대 ${MAX_PER_FORM}장까지 첨부할 수 있습니다. (현재 ${existingCount}장)`,
    });
    return;
  }

  const created: Awaited<ReturnType<typeof uploadOrderFormPhotoBuffer>>[] = [];
  try {
    for (const file of files) {
      if (!file.buffer?.length) continue;
      const row = await uploadOrderFormPhotoBuffer({
        orderFormId: form.id,
        buffer: file.buffer,
        mimetype: file.mimetype,
      });
      created.push(row);
    }
    if (created.length === 0) {
      res.status(400).json({ error: '유효한 이미지 파일이 없습니다.' });
      return;
    }
    const items = created.map(serializeOrderFormPhoto);
    res.status(201).json({ items, item: items[0] });
  } catch (e) {
    console.error('[orderform-photo upload]', e);
    res.status(500).json({ error: '사진 업로드에 실패했습니다. 잠시 후 다시 시도해주세요.' });
  }
});

/** 공개(토큰): 고객이 잘못 올린 사진을 제출 전에 삭제. 제출 이후에는 불가. */
router.delete('/by-token/:token/photos/:photoId', async (req, res) => {
  const { token, photoId } = req.params;
  const form = await prisma.orderForm.findUnique({
    where: { token },
    select: { id: true, tenantId: true, submittedAt: true },
  });
  if (!form) {
    res.status(404).json({ error: '발주서를 찾을 수 없습니다.' });
    return;
  }
  try {
    await assertPublicOrderFormAccess(form.tenantId, req);
  } catch (e) {
    if (respondPublicTenantAccessError(res, e)) return;
    throw e;
  }
  if (form.submittedAt) {
    res.status(410).json({ error: '이미 제출된 발주서는 사진을 변경할 수 없습니다.' });
    return;
  }
  const photo = await prisma.orderFormPhoto.findFirst({
    where: { id: photoId, orderFormId: form.id },
    select: { id: true },
  });
  if (!photo) {
    res.status(404).json({ error: '사진을 찾을 수 없습니다.' });
    return;
  }
  await deleteOrderFormPhoto(photoId);
  res.json({ ok: true });
});

/** 관리자·마케터: 발주서에 첨부된 사진 목록 조회 (orderFormId 기준). */
router.get('/:id/photos', authMiddleware, adminOrMarketerOrTeamLeader, async (req, res) => {
  const user = (req as unknown as { user: AuthPayload }).user;
  const tenantId = await requireTenantIdFromAuth(res, user);
  if (!tenantId) return;
  const { id } = req.params;
  const form = await prisma.orderForm.findFirst({ where: { id, tenantId }, select: { id: true } });
  if (!form) {
    res.status(404).json({ error: '발주서를 찾을 수 없습니다.' });
    return;
  }
  const rows = await listOrderFormPhotos(form.id);
  res.json({ items: rows.map(serializeOrderFormPhoto) });
});

export default router;

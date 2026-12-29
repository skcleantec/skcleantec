import { Router } from 'express';
import { saveTeamLeaderMemoToInquiry } from '../../lib/inquiryTeamLeaderMemo.js';
import inquiryListDisplayRoutes from './inquiryListDisplay.routes.js';
import type { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { compareUserPasswordHash } from '../../lib/userPassword.js';
import { Prisma } from '@prisma/client';
import type { InquiryStatus, UserRole } from '@prisma/client';
import { normalizeOrderFormExtraWorks, sumOrderFormExtraWorks, type OrderFormExtraWorkLine } from '../../lib/orderFormExtraWorks.js';
import { prisma } from '../../lib/prisma.js';
import { rematchInquiryDeposits } from '../bank-deposit/bankDepositTeam.service.js';
import { ShortTtlCache } from '../../lib/shortTtlCache.js';
import { authMiddleware, type AuthPayload } from '../auth/auth.middleware.js';
import { requireStaffPermission, staffHasPermission } from '../auth/marketerPermission.middleware.js';
import { getTenantIdFromAuth } from '../tenants/tenant.middleware.js';
import {
  loadCustomerChangeNotice,
  sendCustomerChangeAlimtalk,
} from '../alimtalk/customerChangeNotice.service.js';
import { isTeamPreviewAdminEmail } from '../auth/teamPreview.helpers.js';
import {
  clampKstYmdRange,
  createdAtRangeFromQuery,
  kstDayRangeYmd,
  kstMonthRangeYm,
} from './inquiryListDateRange.js';
import { recordInquiryStatusEvent, recordInquiryStatusTransition } from './inquiryStatusEvent.js';
import { getTenantPlan } from '../tenants/tenantFeatures.service.js';
import {
  chargeInquiryStatusCoinInTx,
  isCoinChargeInquiryStatus,
  mapTenantCoinError,
} from '../tenants/tenantCoin.service.js';
import {
  createdAtRangeFromListQuery,
  kstYmdRange,
  parseKstHourQuery,
  parseYmdQuery,
} from '../ops-analytics/kstHourListFilter.js';
import { inquiryIdsMatchingStatusEventKstHour } from '../ops-analytics/kstHourFilterQueries.js';
import {
  fetchInquiryListPageSorted,
  whereInquiryListPinnedPreReceive,
} from './inquiryListSort.helpers.js';
import { inquiryListSearchOrWhere } from './inquiryListSearchWhere.js';
import { parseInquiryListSortQuery } from '../../lib/inquiryListSort.js';
import { labelForMoveInTiming } from '../../lib/orderFormMoveInTiming.js';
import {
  buildMarketerOverview,
  buildMarketerDailyOverview,
  whereInquiryAttributedToMarketer,
  whereMarketerStatsInquiriesInRange,
  parseMarketerStatsKind,
  whereMarketerStatsInquiriesOnDay,
  whereCollaborationMarketerStatsInquiriesInRange,
  whereCollaborationMarketerStatsInquiriesOnDay,
  type MarketerOverviewPeriod,
} from './inquiryMarketerOverview.js';
import {
  applyProfOptionAmountsToInquiry,
  attachProfOptionsReviewStatusDisplay,
  enrichInquiriesProfOptionsReviewStatus,
  healInquiryProfessionalOptionIdsFromSnapshot,
  previewProfOptionAmountLinesForInquiry,
  shouldClearProfOptionsAmountReviewOnPatch,
} from './inquiryProfOptionsAmount.service.js';
import {
  buildAmountDateChangeLines,
  buildInquiryPatchData,
  projectAfterPatch,
} from './inquiryPatch.helpers.js';
import {
  listPublishedIntakeTemplates,
  loadInquiryIntakeFormProfile,
  parseOrderFormAnswersBody,
  resolvePublishedIntakeTemplateId,
  syncOrderFormCustomAnswersFromInquiryPatch,
} from './inquiryIntakeFormProfile.service.js';
import {
  attachInternalCustomerToneForRole,
  canEditInternalCustomerTone,
  internalCustomerToneDisplay,
  mapInquiriesInternalToneForRole,
  parseInternalCustomerToneInput,
} from './internalCustomerTone.js';
import { isBetweenSlotPreferredTime } from '../schedule/scheduleSlot.helpers.js';
import { isAllDayPreferredTime } from '../../lib/scheduleAllDayTime.js';
import { assertPatchInquiryScheduleSlotConflict } from './inquiryScheduleSlotConflict.helpers.js';
import {
  filterExistingProfessionalOptionSelections,
  parseProfessionalOptionSelectionsRaw,
  serializeProfessionalOptionSelectionsJson,
} from '../orderform/specialtyOptions.js';
import {
  customerOrderNotesAfterOneRoomChange,
  planCustomerOrderNotesSave,
} from './inquiryCustomerOrderNotes.helpers.js';
import { isSkCleantecOpsUiEnabled, oneRoomLabelWhenSkOpsEnabled } from '../custom/skcleantecOpsUi.js';
import { ensureReviewPaybackToken } from '../review-payback/reviewPayback.service.js';
import { allocateNextInquiryNumber } from './inquiryNumber.js';
import {
  mapOperatingCompanyResolveError,
  resolveInquiryOperatingCompanyId,
  validateInquiryOperatingCompanyChange,
} from '../operating-companies/operatingCompanyResolve.service.js';
import {
  assertTeamLeadersMatchInquiryBrand,
  OperatingCompanyAssignmentError,
} from '../operating-companies/operatingCompanyAssignment.js';
import {
  assertInquiryTeamLeaderAssignmentZones,
  ServiceZoneAssignmentError,
} from '../service-zones/serviceZoneAssignment.js';
import { dateToYmdKst, isUserEmployedOnYmd, kstTodayYmd } from '../users/userEmployment.js';
import inquiryCleaningPhotosAdminRoutes from '../inquiry-cleaning-photos/inquiryCleaningPhotos.admin.routes.js';
import inquiryConsultationPhotosAdminRoutes from '../inquiry-consultation-photos/inquiryConsultationPhotos.admin.routes.js';
import inquiryExtraChargesAdminRoutes from '../inquiry-extra-charges/inquiryExtraCharges.admin.routes.js';
import inquiryAdditionalReceiptsAdminRoutes from '../inquiry-additional-receipts/inquiryAdditionalReceipts.admin.routes.js';
import inquiryInspectionAdminRoutes from '../inquiry-inspection/inquiryInspection.admin.routes.js';
import inquiryNaviRoutes from './inquiryNavi.routes.js';
import { buildInquiryPatchCrewRosterAckMessages } from './crewRosterAckMessages.js';
import { isCrewRosterChanged } from './crewMemberNoteCompare.js';
import {
  allTeamLeadersSolo,
  applyAllSoloCrewClearToUpdateData,
  buildSoloLeaderChangeLines,
  hasNoCrewMembersField,
  hasSoloTeamLeaderIdsField,
  parseNoCrewMembersInput,
  parseSoloTeamLeaderIds,
  resolveSoloTeamLeaderIdsForPatch,
  soloFlagsChanged,
} from './inquiryNoCrewMembers.helpers.js';
import {
  clearInquiryCrewMemberMeetingTimes,
  inquiryHasAnyCrewMeetingTime,
} from './inquiryCrewMemberMeetingTime.service.js';
import {
  buildCrewLeaderAssignmentRows,
  clearAssignmentCrewMeetingTimes,
  hasCrewMemberLeaderIdsField,
  InquiryCrewLeaderSyncError,
  parseCrewMemberLeaderIds,
  syncInquiryCrewLeaderAssignments,
} from './inquiryCrewLeaderAssignment.helpers.js';
import { assignmentTeamLeaderSelect } from './assignmentTeamLeaderSelect.js';
import { notifyCsReportNavBadges } from '../realtime/navBadgeNotify.js';
import { notifyInquiryCelebrate } from '../realtime/inquiryCelebrateNotify.js';
import { syncInquiryAddressGeo } from './inquiryAddressGeoSync.js';
import { validateInquiryAddressForStatus } from '../../lib/orderFormPendingAddress.js';
import { scheduleBackgroundGeoHydrate } from './inquiryAddressGeoHydrate.js';
import { attachDistanceFromJuanForInquiry } from './inquiryJuanDistance.js';
import { notifyAfterInquiryPatch } from '../push/inquiryTeamWebPush.js';
import { invalidateExternalSettlementOverviewPayableCache } from '../external-companies/externalSettlementOverviewCache.js';
import {
  notifyAllActiveCrewGroupsRefresh,
  notifyAllActiveCrewRosterAck,
  notifyTeamLeaderUsersRosterAck,
} from '../crew/crewFieldRealtime.js';
import { notifyStaffInboxRefresh } from '../realtime/navBadgeNotify.js';
import { notifyChangeLogToStaff } from '../realtime/changeLogNotify.js';
import { scheduleAlertKindForLines } from '../schedule-alerts/scheduleAlerts.service.js';
import { queueHouseholdLedgerInquirySync } from '../team-leader-household-ledger/teamLeaderHouseholdLedgerAutoSync.service.js';
import { inquiryDetailInclude, operatingCompanySummarySelect, orderFormTemplateListSelect } from './inquiryDetailInclude.js';
import { attachOrderFormPhotoCount, attachOrderFormPhotoCounts } from './inquiryOrderFormPhotoCount.js';
import { inspectionChecklistListInclude } from '../inquiry-inspection/inquiryInspection.listInclude.js';
import {
  attachInspectionSummaries,
  whereInspectionStatusFilter,
} from '../inquiry-inspection/inquiryInspection.summary.js';
import { notifyInspectionChecklistRefresh } from '../inquiry-inspection/inquiryInspectionNotify.js';
import { isFeatureEnabled } from '../tenants/tenantFeatures.service.js';
import { handlePostSwapCrewWithPartner } from './inquiryCrewPartnerSwap.handler.js';
import { handlePostSwapLeaderWithPartner } from './inquiryLeaderPartnerSwap.handler.js';
import {
  attachTenantShareMetaToInquiries,
  attachTenantShareMetaToInquiry,
} from '../tenant-partners/tenantInquiryShareMeta.js';
import {
  attachDbListingMetaToInquiries,
  attachDbListingMetaToInquiry,
} from '../db-marketplace/dbMarketplaceInquiryMeta.js';
import { syncTelecrmQuoteCrewLearningFromInquiry } from '../telecrm/telecrmQuoteCrewLearning.service.js';
import { closeOpenFollowupsForInquiry } from '../order-followups/orderFollowups.service.js';
import { relinkSafeNumberRecords } from '../order-followups/customerPhoneRelink.service.js';
import {
  attachMarketplaceHandoffBuyerMetaToInquiries,
  attachMarketplaceHandoffBuyerMetaToInquiry,
} from '../db-marketplace/dbMarketplaceHandoffBuyerMeta.js';
import { stampTenantShareCancelFeeDirection } from '../tenant-partners/tenantPartnerSettlement.service.js';
import { syncTenantShareAfterInquiryPatch } from '../tenant-partners/tenantInquirySync.service.js';
import {
  CREATE_INQUIRY_STATUSES,
  createInquiryFromBody,
  InquiryCreateError,
} from './inquiryCreate.service.js';
import { resolveCollaborationMarketerIdForWrite } from './collaborationMarketer.helpers.js';
import inquiryTrashRoutes from './inquiryTrash.routes.js';
import { inquiryActiveOnlyWhere } from './inquiryTrash.helpers.js';
import {
  assertNoActivePartnerShareForExternalAssign,
  inquiryHasActiveNativePartnerShareSource,
  MSG_PARTNER_SHARE_BLOCKS_EXTERNAL,
} from './inquiryExternalPartnerShareMutex.js';
import {
  assertInternalTeamAssignAllowed,
  MSG_HANDED_OFF_BLOCKS_INTERNAL_ASSIGN,
} from './inquiryHandedOffFromInternal.js';
import {
  assertNewExternalPartnerUsersSelectable,
  MSG_EXTERNAL_COMPANY_USAGE_DISABLED,
} from '../external-companies/externalCompanyUsage.helpers.js';
import { softDeleteInquiry, softDeleteInquiriesByWhere } from './inquiryTrash.service.js';

function normalizeTeamLeaderIds(raw: unknown): string[] {
  if (raw == null) return [];
  if (typeof raw === 'string') {
    const id = raw.trim();
    return id ? [id] : [];
  }
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const x of raw) {
    const id = typeof x === 'string' ? x.trim() : String(x ?? '').trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

/** 관리자 본인 비밀번호 확인 — 실패 시 res 전송 후 false */
async function verifyAdminPasswordForRequest(
  req: Request,
  res: Response,
  passwordRaw: unknown
): Promise<boolean> {
  const password = passwordRaw != null ? String(passwordRaw) : '';
  if (!password) {
    res.status(400).json({ error: '비밀번호를 입력해주세요.' });
    return false;
  }
  const user = (req as unknown as { user: AuthPayload }).user;
  const dbUser = await prisma.user.findUnique({ where: { id: user.userId } });
  if (!dbUser) {
    res.status(401).json({ error: '사용자를 찾을 수 없습니다.' });
    return false;
  }
  const valid = await compareUserPasswordHash(dbUser.passwordHash, password);
  if (!valid) {
    res.status(401).json({ error: '비밀번호가 일치하지 않습니다.' });
    return false;
  }
  return true;
}

const router = Router();

/** 원격 DB 왕복 완화 — 탭 전환·WS 재조회 시 25초 이내 캐시 재사용 */
const marketerOverviewCache = new ShortTtlCache<Awaited<ReturnType<typeof buildMarketerOverview>>>(25_000);

router.use(authMiddleware);
router.use('/trash', inquiryTrashRoutes);
router.use(requireStaffPermission('inquiry.view'));
router.use('/list-display', inquiryListDisplayRoutes);

/** CRM 「팀장 전달 메모」 저장 — 이 접수의 특이사항(관리자·팀장 공유)에 [팀장 전달] 묶음으로 넣는다 */
router.put('/:id/team-leader-memo', async (req, res) => {
  const user = (req as unknown as { user: AuthPayload }).user;
  const tenantId = getTenantIdFromAuth(user);
  if (!tenantId) {
    res.status(403).json({ error: '테넌트 업무 세션이 필요합니다.' });
    return;
  }
  if (!(await staffHasPermission(user, 'inquiry.edit.basic'))) {
    res.status(403).json({ error: '접수 수정 권한이 없습니다.' });
    return;
  }
  const memo = typeof req.body?.memo === 'string' ? req.body.memo : '';
  const ok = await saveTeamLeaderMemoToInquiry(tenantId, req.params.id, memo);
  if (!ok) {
    res.status(404).json({ error: '접수를 찾을 수 없어요.' });
    return;
  }
  res.json({ ok: true });
});

/** 마케터별 이번 달·당일 예약완료·부재·보류·요청 — 서비스접수·부재현황과 동일(KST) */
router.get('/marketer-overview', async (req, res) => {
  const user = (req as unknown as { user: AuthPayload }).user;
  const tenantId = getTenantIdFromAuth(user);
  if (!tenantId) {
    res.status(403).json({ error: '테넌트 업무 세션이 필요합니다.' });
    return;
  }
  try {
    const month = typeof req.query.month === 'string' ? req.query.month.trim() : '';
    const from = typeof req.query.from === 'string' ? req.query.from.trim() : '';
    const to = typeof req.query.to === 'string' ? req.query.to.trim() : '';
    let period: MarketerOverviewPeriod | undefined;
    let cacheSuffix = 'current';
    const span = clampKstYmdRange(from, to);
    if (span) {
      period = { kind: 'range', fromYmd: span.from, toYmd: span.to };
      cacheSuffix = `r:${span.from}:${span.to}`;
    } else if (/^\d{4}-\d{2}$/.test(month) && kstMonthRangeYm(month)) {
      period = { kind: 'month', monthKey: month };
      cacheSuffix = `m:${month}`;
    }
    const cacheKey = `mo:${tenantId}:${cacheSuffix}`;
    const cached = marketerOverviewCache.get(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }
    const data = await buildMarketerOverview(tenantId, period);
    marketerOverviewCache.set(cacheKey, data);
    res.json(data);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('marketer-overview error:', msg, err);
    const hint =
      process.env.NODE_ENV !== 'production'
        ? `${msg}`
        : '마케터별 집계를 불러올 수 없습니다.';
    res.status(500).json({ error: hint });
  }
});

/** 마케터별 월간 일별 예약완료(RECEIVED) — 서비스접수와 동일(접수일, KST) */
router.get('/marketer-daily-overview', async (req, res) => {
  const user = (req as unknown as { user: AuthPayload }).user;
  const tenantId = getTenantIdFromAuth(user);
  if (!tenantId) {
    res.status(403).json({ error: '테넌트 업무 세션이 필요합니다.' });
    return;
  }
  const marketerId = typeof req.query.marketerId === 'string' ? req.query.marketerId.trim() : '';
  const month = typeof req.query.month === 'string' ? req.query.month.trim() : '';
  if (!marketerId || !/^\d{4}-\d{2}$/.test(month)) {
    res.status(400).json({ error: 'marketerId와 month(YYYY-MM)가 필요합니다.' });
    return;
  }
  try {
    const data = await buildMarketerDailyOverview(tenantId, marketerId, month);
    if (!data) {
      res.status(404).json({ error: '마케터를 찾을 수 없거나 집계할 수 없습니다.' });
      return;
    }
    res.json(data);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('marketer-daily-overview error:', msg, err);
    const hint =
      process.env.NODE_ENV !== 'production'
        ? `${msg}`
        : '일별 접수 집계를 불러올 수 없습니다.';
    res.status(500).json({ error: hint });
  }
});

router.get('/', async (req, res) => {
  const user = (req as unknown as { user: AuthPayload }).user;
  const tenantId = getTenantIdFromAuth(user);
  if (!tenantId) {
    res.status(403).json({ error: '테넌트 업무 세션이 필요합니다.' });
    return;
  }
  try {
  const inspectionModuleEnabled = await isFeatureEnabled(tenantId, 'mod_inspection');
  const {
    status,
    limit = '200',
    offset = '0',
    search,
    datePreset,
    month,
    day,
    createdById,
    marketerStatsDay,
    marketerStatsFrom,
    marketerStatsTo,
    marketerStatsKind,
    collaborationMarketerId: collaborationMarketerIdQuery,
    collaborationStatsDay,
    collaborationStatsFrom,
    collaborationStatsTo,
    teamLeaderId,
    operatingCompanyId,
    scheduleMonth,
    scheduleDay,
    scheduleFrom,
    scheduleTo,
    inspectionStatus,
    fromYmd,
    toYmd,
    kstHour: kstHourRaw,
    statusEvent,
    sortBy,
    sortDir,
    source: sourceQuery,
  } = req.query;
  const CREATED_BY_FILTER_UNASSIGNED = '__unassigned__';
  const statsDayRaw =
    typeof marketerStatsDay === 'string' ? marketerStatsDay.trim() : '';
  const statsMarketerId =
    typeof createdById === 'string' ? createdById.trim() : '';
  const collabStatsDayRaw =
    typeof collaborationStatsDay === 'string' ? collaborationStatsDay.trim() : '';
  const collabStatsMarketerId =
    typeof collaborationMarketerIdQuery === 'string' ? collaborationMarketerIdQuery.trim() : '';
  const useMarketerStatsDay =
    /^\d{4}-\d{2}-\d{2}$/.test(statsDayRaw) &&
    Boolean(statsMarketerId) &&
    statsMarketerId !== CREATED_BY_FILTER_UNASSIGNED &&
    (user.role === 'ADMIN' || user.role === 'MARKETER');
  const useCollaborationStatsDay =
    /^\d{4}-\d{2}-\d{2}$/.test(collabStatsDayRaw) &&
    Boolean(collabStatsMarketerId) &&
    collabStatsMarketerId !== CREATED_BY_FILTER_UNASSIGNED &&
    (user.role === 'ADMIN' || user.role === 'MARKETER');
  const statsFromRaw = parseYmdQuery(marketerStatsFrom);
  const statsToRaw = parseYmdQuery(marketerStatsTo);
  const collabFromRaw = parseYmdQuery(collaborationStatsFrom);
  const collabToRaw = parseYmdQuery(collaborationStatsTo);
  const staffStatsRole = user.role === 'ADMIN' || user.role === 'MARKETER';
  const useMarketerStatsRange =
    !useMarketerStatsDay &&
    Boolean(statsFromRaw && statsToRaw) &&
    Boolean(statsMarketerId) &&
    statsMarketerId !== CREATED_BY_FILTER_UNASSIGNED &&
    staffStatsRole;
  const useCollaborationStatsRange =
    !useMarketerStatsDay &&
    !useCollaborationStatsDay &&
    !useMarketerStatsRange &&
    Boolean(collabFromRaw && collabToRaw) &&
    Boolean(collabStatsMarketerId) &&
    collabStatsMarketerId !== CREATED_BY_FILTER_UNASSIGNED &&
    staffStatsRole;
  const useStatsDayFilter =
    useMarketerStatsDay || useCollaborationStatsDay || useMarketerStatsRange || useCollaborationStatsRange;

  const range = useStatsDayFilter
    ? null
    : createdAtRangeFromListQuery({
        datePreset: typeof datePreset === 'string' ? datePreset : undefined,
        month: typeof month === 'string' ? month : undefined,
        day: typeof day === 'string' ? day : undefined,
        fromYmd: typeof fromYmd === 'string' ? fromYmd : undefined,
        toYmd: typeof toYmd === 'string' ? toYmd : undefined,
      });

  const kstHour = parseKstHourQuery(kstHourRaw);
  const statusEventFilter =
    typeof statusEvent === 'string' && statusEvent.trim() ? statusEvent.trim() : undefined;

  const andClauses: Prisma.InquiryWhereInput[] = [{ tenantId, ...inquiryActiveOnlyWhere() }];
  if (useMarketerStatsDay) {
    const statsWhere = whereMarketerStatsInquiriesOnDay(
      statsMarketerId,
      statsDayRaw,
      parseMarketerStatsKind(marketerStatsKind),
    );
    if (statsWhere) {
      andClauses.push(statsWhere);
    }
  } else if (useCollaborationStatsDay) {
    const statsWhere = whereCollaborationMarketerStatsInquiriesOnDay(
      collabStatsMarketerId,
      collabStatsDayRaw,
    );
    if (statsWhere) {
      andClauses.push(statsWhere);
    }
  } else if (useMarketerStatsRange && statsFromRaw && statsToRaw) {
    const statsWhere = whereMarketerStatsInquiriesInRange(
      statsMarketerId,
      statsFromRaw,
      statsToRaw,
      parseMarketerStatsKind(marketerStatsKind),
    );
    if (statsWhere) andClauses.push(statsWhere);
  } else if (useCollaborationStatsRange && collabFromRaw && collabToRaw) {
    const statsWhere = whereCollaborationMarketerStatsInquiriesInRange(
      collabStatsMarketerId,
      collabFromRaw,
      collabToRaw,
    );
    if (statsWhere) andClauses.push(statsWhere);
  } else if (range) {
    andClauses.push({ createdAt: { gte: range.gte, lte: range.lte } });
  }
  if (!useStatsDayFilter && statusEventFilter && kstHour !== undefined && range) {
    const matchedIds = await inquiryIdsMatchingStatusEventKstHour({
      tenantId,
      gte: range.gte,
      lte: range.lte,
      kstHour,
      status: statusEventFilter,
    });
    andClauses.push({
      id: { in: matchedIds.length > 0 ? matchedIds : ['00000000-0000-0000-0000-000000000000'] },
    });
  }
  if (!useStatsDayFilter && status && typeof status === 'string') {
    const raw = status.trim();
    if (raw.includes(',')) {
      const parts = raw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean) as InquiryStatus[];
      if (parts.length === 1) {
        andClauses.push({ status: parts[0] });
      } else if (parts.length > 1) {
        andClauses.push({ status: { in: parts } });
      }
    } else {
      andClauses.push({ status: raw as InquiryStatus });
    }
  }
  if (search && typeof search === 'string' && search.trim()) {
    const searchWhere = inquiryListSearchOrWhere(search);
    if (searchWhere) andClauses.push(searchWhere);
  }
  /** 마케터: 본인 접수(또는 구 데이터 발주서 작성자)만. 관리자: 선택 시 해당 사용자 기준 또는 미지정 */
  if (!useStatsDayFilter) {
    if (
      (user.role === 'ADMIN' || user.role === 'MARKETER') &&
      typeof createdById === 'string' &&
      createdById.trim()
    ) {
      const cid = createdById.trim();
      if (cid === CREATED_BY_FILTER_UNASSIGNED) {
        /** 접수 등록자 없음·발주서 미연결(화면상 접수자 '-') */
        andClauses.push({
          createdById: null,
          orderFormId: null,
        });
      } else {
        andClauses.push(whereInquiryAttributedToMarketer(cid));
      }
    }
  }

  const TEAM_LEADER_FILTER_UNASSIGNED = '__unassigned__';
  if (typeof teamLeaderId === 'string' && teamLeaderId.trim()) {
    const tid = teamLeaderId.trim();
    if (tid === TEAM_LEADER_FILTER_UNASSIGNED) {
      andClauses.push({ assignments: { none: {} } });
    } else {
      andClauses.push({ assignments: { some: { teamLeaderId: tid } } });
    }
  }

  if (typeof operatingCompanyId === 'string' && operatingCompanyId.trim()) {
    andClauses.push({ operatingCompanyId: operatingCompanyId.trim() });
  }

  if (typeof sourceQuery === 'string' && sourceQuery.trim()) {
    andClauses.push({ source: sourceQuery.trim() });
  }

  if (
    inspectionModuleEnabled &&
    user.role === 'ADMIN' &&
    typeof inspectionStatus === 'string' &&
    inspectionStatus.trim()
  ) {
    const inspectionWhere = whereInspectionStatusFilter(inspectionStatus);
    if (inspectionWhere) andClauses.push(inspectionWhere);
  }

  /** 예약일(희망일 preferredDate) — KST. 기간이 있으면 하루·월보다 우선. 처리 전 4종은 pinPreReceiveWhere 로 상단 고정. */
  const scheduleFromYmd = parseYmdQuery(scheduleFrom);
  const scheduleToYmd = parseYmdQuery(scheduleTo);
  const scheduleSpan = scheduleFromYmd && scheduleToYmd ? kstYmdRange(
    scheduleFromYmd <= scheduleToYmd ? scheduleFromYmd : scheduleToYmd,
    scheduleFromYmd <= scheduleToYmd ? scheduleToYmd : scheduleFromYmd,
  ) : null;
  if (!useStatsDayFilter && scheduleSpan) {
    andClauses.push({
      AND: [{ preferredDate: { not: null } }, { preferredDate: { gte: scheduleSpan.gte, lte: scheduleSpan.lte } }],
    });
  } else if (
    !useStatsDayFilter &&
    typeof scheduleDay === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(scheduleDay.trim())
  ) {
    const r = kstDayRangeYmd(scheduleDay.trim());
    if (r) {
      andClauses.push({
        AND: [{ preferredDate: { not: null } }, { preferredDate: { gte: r.gte, lte: r.lte } }],
      });
    }
  } else if (
    !useStatsDayFilter &&
    typeof scheduleMonth === 'string' &&
    /^\d{4}-\d{2}$/.test(scheduleMonth.trim())
  ) {
    const r = kstMonthRangeYm(scheduleMonth.trim());
    if (r) {
      andClauses.push({
        AND: [{ preferredDate: { not: null } }, { preferredDate: { gte: r.gte, lte: r.lte } }],
      });
    }
  }

  const where: Prisma.InquiryWhereInput = andClauses.length > 0 ? { AND: andClauses } : {};
  const listInclude = {
    operatingCompany: { select: operatingCompanySummarySelect },
    createdBy: { select: { id: true, name: true } },
    collaborationMarketer: { select: { id: true, name: true } },
    assignments: {
      orderBy: { sortOrder: 'asc' as const },
      include: { teamLeader: { select: assignmentTeamLeaderSelect } },
    },
    orderForm: {
      select: {
        id: true,
        token: true,
        reviewPaybackToken: true,
        totalAmount: true,
        depositAmount: true,
        balanceAmount: true,
        extraWorks: true,
        baseAmount: true,
        submittedAt: true,
        customerSpecialNotes: true,
        template: { select: orderFormTemplateListSelect },
        createdBy: { select: { id: true, name: true, role: true } },
        _count: { select: { photos: true } },
      },
    },
    // changeLogs·extraCharges·additionalReceipts 는 편집 모달에서만 쓰므로 목록에서 제외(경량화).
    // 편집 진입 시 GET /:id (inquiryDetailInclude) 로 보강한다.
    inspectionChecklist: inspectionChecklistListInclude,
  } as const;

  const parsedLimit = parseInt(limit as string, 10);
  const parsedOffset = parseInt(offset as string, 10);
  const take = Number.isFinite(parsedLimit)
    ? Math.min(100, Math.max(1, parsedLimit))
    : 200;
  const skip = Number.isFinite(parsedOffset) ? Math.max(0, parsedOffset) : 0;

  /** 마케터 집계 drill-down 제외 — 접수일·예약일·상태 등 어떤 필터여도 처리 전 4종은 목록 최상단 고정 */
  let pinPreReceiveWhere: Prisma.InquiryWhereInput | null = null;
  if (!useStatsDayFilter) {
    const pinClauses: Prisma.InquiryWhereInput[] = [
      { tenantId, ...inquiryActiveOnlyWhere() },
      whereInquiryListPinnedPreReceive(),
    ];
    if (
      (user.role === 'ADMIN' || user.role === 'MARKETER') &&
      typeof createdById === 'string' &&
      createdById.trim()
    ) {
      const cid = createdById.trim();
      if (cid === CREATED_BY_FILTER_UNASSIGNED) {
        pinClauses.push({ createdById: null, orderFormId: null });
      } else {
        pinClauses.push(whereInquiryAttributedToMarketer(cid));
      }
    }
    pinPreReceiveWhere = { AND: pinClauses };
  }

  const listSort = parseInquiryListSortQuery(sortBy, sortDir);

  const { items: itemsRaw, total } = await fetchInquiryListPageSorted(prisma, {
    where,
    pinPreReceiveWhere,
    include: listInclude,
    take,
    skip,
    sort: listSort,
  });
  /** 레거시 발주서 — 접수 목록 메시지 복사 시 페이백 토큰 lazy 발급 */
  const itemsWithPaybackToken = await Promise.all(
    itemsRaw.map(async (row) => {
      if (!row.orderForm?.id) return row;
      const paybackToken =
        row.orderForm.reviewPaybackToken ??
        (await ensureReviewPaybackToken(prisma, row.orderForm.id, tenantId));
      if (paybackToken === row.orderForm.reviewPaybackToken) return row;
      return { ...row, orderForm: { ...row.orderForm, reviewPaybackToken: paybackToken } };
    }),
  );
  // 좌표 캐시가 있는 건 즉시 반환(빠름). 신규(미좌표) 건만 백그라운드에서 카카오로 채워
  // DB에 저장 → 다음 로드부터 저장된 좌표가 즉시 표시된다.
  const itemsWithDistance = itemsWithPaybackToken.map((row) => attachDistanceFromJuanForInquiry(row));
  const itemsWithShare = await attachTenantShareMetaToInquiries(tenantId, itemsWithDistance);
  const itemsWithHandoff = await attachMarketplaceHandoffBuyerMetaToInquiries(tenantId, itemsWithShare);
  const itemsWithDbListing = await attachDbListingMetaToInquiries(tenantId, itemsWithHandoff);
  const itemsWithInspection = attachInspectionSummaries(itemsWithDbListing);
  const itemsWithProfReview = await enrichInquiriesProfOptionsReviewStatus(
    prisma,
    itemsWithInspection,
  );
  res.json({
    items: mapInquiriesInternalToneForRole(
      attachOrderFormPhotoCounts(itemsWithProfReview),
      user.role,
    ),
    total,
  });
  scheduleBackgroundGeoHydrate(prisma, itemsWithPaybackToken, { maxUniqueQueries: 18 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('inquiries list error:', msg, err);
    const hint =
      process.env.NODE_ENV !== 'production' ? msg : '접수 목록을 불러올 수 없습니다.';
    res.status(500).json({ error: hint });
  }
});

/** 접수일(createdAt) KST 하루 단위 휴지통 이동 — inquiry.bulkDelete */
router.post('/admin/bulk-delete-by-day', requireStaffPermission('inquiry.bulkDelete'), async (req, res) => {
  const auth = (req as unknown as { user: AuthPayload }).user;
  const tenantId = getTenantIdFromAuth(auth);
  if (!tenantId) {
    res.status(403).json({ error: '테넌트 업무 세션이 필요합니다.' });
    return;
  }
  const body = req.body as { day?: string; password?: unknown };
  const day = typeof body.day === 'string' ? body.day.trim() : '';
  const range = kstDayRangeYmd(day);
  if (!range) {
    res.status(400).json({ error: '날짜는 YYYY-MM-DD 형식이어야 합니다.' });
    return;
  }
  if (!(await verifyAdminPasswordForRequest(req, res, body.password))) return;
  const deleted = await softDeleteInquiriesByWhere(
    tenantId,
    { createdAt: { gte: range.gte, lte: range.lte } },
    auth.userId ?? null,
  );
  res.json({ deleted });
});

/** 접수일(createdAt) KST 해당 월 휴지통 이동 — inquiry.bulkDelete */
router.post('/admin/bulk-delete-by-month', requireStaffPermission('inquiry.bulkDelete'), async (req, res) => {
  const auth = (req as unknown as { user: AuthPayload }).user;
  const tenantId = getTenantIdFromAuth(auth);
  if (!tenantId) {
    res.status(403).json({ error: '테넌트 업무 세션이 필요합니다.' });
    return;
  }
  const body = req.body as { month?: string; password?: unknown };
  const month = typeof body.month === 'string' ? body.month.trim() : '';
  const range = kstMonthRangeYm(month);
  if (!range) {
    res.status(400).json({ error: '월은 YYYY-MM 형식이어야 합니다.' });
    return;
  }
  if (!(await verifyAdminPasswordForRequest(req, res, body.password))) return;
  const deleted = await softDeleteInquiriesByWhere(
    tenantId,
    { createdAt: { gte: range.gte, lte: range.lte } },
    auth.userId ?? null,
  );
  res.json({ deleted });
});

/** 접수·신규 작성 — 이 접수가 쓰는 발주서 양식(사용함 중 하나) */
router.get('/intake-form-profile', async (req, res) => {
  const user = (req as unknown as { user: AuthPayload }).user;
  const tenantId = getTenantIdFromAuth(user);
  if (!tenantId) {
    res.status(403).json({ error: '테넌트 업무 세션이 필요합니다.' });
    return;
  }
  const inquiryId = typeof req.query.inquiryId === 'string' ? req.query.inquiryId.trim() : '';
  const templateIdQuery = typeof req.query.templateId === 'string' ? req.query.templateId.trim() : '';
  const publishedTemplates = await listPublishedIntakeTemplates(prisma, tenantId);
  if (inquiryId) {
    const row = await prisma.inquiry.findFirst({
      where: { id: inquiryId, tenantId, ...inquiryActiveOnlyWhere() },
      select: {
        intakeTemplateId: true,
        orderForm: { select: { id: true, templateId: true, submittedAt: true } },
      },
    });
    if (!row) {
      res.status(404).json({ error: '문의를 찾을 수 없습니다.' });
      return;
    }
    const profile = await loadInquiryIntakeFormProfile(prisma, tenantId, {
      orderFormId: row.orderForm?.id,
      templateId: row.orderForm?.templateId ?? row.intakeTemplateId,
      submittedAt: row.orderForm?.submittedAt,
    });
    res.json({ ...profile, publishedTemplates });
    return;
  }
  if (templateIdQuery) {
    const allowed = publishedTemplates.some((t) => t.id === templateIdQuery);
    if (!allowed) {
      res.status(400).json({ error: '사용 중인 발주서가 아닙니다.' });
      return;
    }
  }
  const resolved = templateIdQuery
    ? { id: templateIdQuery }
    : await resolvePublishedIntakeTemplateId(prisma, tenantId, null);
  const profile = await loadInquiryIntakeFormProfile(prisma, tenantId, {
    templateId: resolved && resolved !== 'invalid' ? resolved.id : null,
  });
  res.json({ ...profile, publishedTemplates });
});

/** 단일 접수 상세 (목록 항목과 동일 include — 딥링크·C/S 연결 등) */
router.get('/:id', async (req, res) => {
  const user = (req as unknown as { user: AuthPayload }).user;
  const tenantId = getTenantIdFromAuth(user);
  if (!tenantId) {
    res.status(403).json({ error: '테넌트 업무 세션이 필요합니다.' });
    return;
  }
  const { id } = req.params;
  const inquiry = await prisma.inquiry.findFirst({
    where: { id, tenantId, ...inquiryActiveOnlyWhere() },
    include: inquiryDetailInclude,
  });
  if (!inquiry) {
    res.status(404).json({ error: '문의를 찾을 수 없습니다.' });
    return;
  }
  await syncInquiryAddressGeo(prisma, id);
  await healInquiryProfessionalOptionIdsFromSnapshot(prisma, tenantId, id);
  const inquiryFresh = await prisma.inquiry.findFirst({
    where: { id, tenantId },
    include: inquiryDetailInclude,
  });
  if (!inquiryFresh) {
    res.status(404).json({ error: '문의를 찾을 수 없습니다.' });
    return;
  }
  const detail = attachProfOptionsReviewStatusDisplay(
    attachInternalCustomerToneForRole(
      attachDistanceFromJuanForInquiry(inquiryFresh),
      user.role,
    ),
  );
  const intakeFormProfile = await loadInquiryIntakeFormProfile(prisma, tenantId, {
    orderFormId: inquiryFresh.orderForm?.id,
    templateId: inquiryFresh.orderForm?.templateId ?? inquiryFresh.intakeTemplateId,
    submittedAt: inquiryFresh.orderForm?.submittedAt,
  });
  res.json(
    attachOrderFormPhotoCount(
      await attachDbListingMetaToInquiry(
        tenantId,
        await attachMarketplaceHandoffBuyerMetaToInquiry(
          tenantId,
          await attachTenantShareMetaToInquiry(tenantId, { ...detail, intakeFormProfile }),
        ),
      ),
    ),
  );
});

/** 접수별 현장 청소 전·후 사진 (Cloudinary) — 목록·업로드·삭제 */
router.use('/:inquiryId/cleaning-photos', inquiryCleaningPhotosAdminRoutes);
router.use('/:inquiryId/inspection', inquiryInspectionAdminRoutes);
router.use('/:inquiryId/consultation-photos', inquiryConsultationPhotosAdminRoutes);
router.use('/:inquiryId/extra-charges', inquiryExtraChargesAdminRoutes);
router.use('/:inquiryId/additional-receipts', inquiryAdditionalReceiptsAdminRoutes);

router.use(inquiryNaviRoutes);

/** 같은 예약일 다른 접수와 팀원 투입(인원·이름) 맞바꿈 */
router.post(
  '/:id/swap-crew-with-partner',
  requireStaffPermission('inquiry.edit.assignment'),
  handlePostSwapCrewWithPartner,
);

/** 같은 예약일 다른 접수와 자사 팀장 1쌍 맞바꿈 */
router.post(
  '/:id/swap-leader-with-partner',
  requireStaffPermission('inquiry.edit.assignment'),
  handlePostSwapLeaderWithPartner,
);

/** 비밀번호 확인 후 접수 휴지통 이동 — inquiry.delete */
router.delete('/:id', requireStaffPermission('inquiry.delete'), async (req, res) => {
  const auth = (req as unknown as { user: AuthPayload }).user;
  const tenantId = getTenantIdFromAuth(auth);
  if (!tenantId) {
    res.status(403).json({ error: '테넌트 업무 세션이 필요합니다.' });
    return;
  }
  const { id } = req.params;
  const body = req.body as { password?: string };
  if (!(await verifyAdminPasswordForRequest(req, res, body.password))) return;

  try {
    await softDeleteInquiry(tenantId, id, auth?.userId ?? null);
    res.json({ ok: true });
  } catch (e) {
    if (e instanceof Error && e.message === 'NOT_FOUND') {
      res.status(404).json({ error: '문의를 찾을 수 없습니다.' });
      return;
    }
    console.error('[inquiries DELETE soft]', e);
    res.status(500).json({ error: '휴지통 이동에 실패했습니다.' });
  }
});

/** 관리자·마케터: 고객 선택 전문 시공 옵션 — 표준가·청구가 미리보기 */
router.get('/:id/prof-option-amount-lines', async (req, res) => {
  const { id } = req.params;
  const user = (req as unknown as { user: AuthPayload }).user;
  const tenantId = getTenantIdFromAuth(user);
  if (!tenantId) {
    res.status(403).json({ error: '테넌트 업무 세션이 필요합니다.' });
    return;
  }
  if (user.role !== 'ADMIN' && user.role !== 'MARKETER') {
    res.status(403).json({ error: '권한이 없습니다.' });
    return;
  }
  try {
    const result = await previewProfOptionAmountLinesForInquiry({ tenantId, inquiryId: id });
    res.json(result);
  } catch (e) {
    if (e instanceof Error && e.message === 'NOT_FOUND') {
      res.status(404).json({ error: '문의를 찾을 수 없습니다.' });
      return;
    }
    console.error('[inquiries prof-option-amount-lines]', e);
    res.status(500).json({ error: '옵션 금액 미리보기에 실패했습니다.' });
  }
});

/** 관리자·마케터: 고객 선택 전문 시공 옵션 단가 → 추가 청소(extraCharges) 반영 */
router.post('/:id/apply-prof-option-amounts', async (req, res) => {
  const { id } = req.params;
  const body = (req.body ?? {}) as { lines?: unknown };
  const user = (req as unknown as { user: AuthPayload }).user;
  const tenantId = getTenantIdFromAuth(user);
  if (!tenantId) {
    res.status(403).json({ error: '테넌트 업무 세션이 필요합니다.' });
    return;
  }
  if (user.role !== 'ADMIN' && user.role !== 'MARKETER') {
    res.status(403).json({ error: '권한이 없습니다.' });
    return;
  }
  let lineAmounts: Array<{ optionId: string; amount: number }> | undefined;
  if (body.lines !== undefined) {
    if (!Array.isArray(body.lines)) {
      res.status(400).json({ error: 'lines 배열 형식이 올바르지 않습니다.' });
      return;
    }
    lineAmounts = body.lines.map((row) => {
      const r = row as { optionId?: unknown; amount?: unknown };
      return { optionId: String(r.optionId ?? ''), amount: Number(r.amount) };
    });
  }
  try {
    const result = await applyProfOptionAmountsToInquiry({
      tenantId,
      inquiryId: id,
      actorId: user.userId,
      lineAmounts,
    });
    res.json(result);
  } catch (e) {
    if (e instanceof Error && e.message === 'NOT_FOUND') {
      res.status(404).json({ error: '문의를 찾을 수 없습니다.' });
      return;
    }
    if (e instanceof Error && (e.message === 'INVALID_LINE' || e.message === 'INVALID_AMOUNT')) {
      res.status(400).json({ error: '옵션·금액 입력이 올바르지 않습니다.' });
      return;
    }
    console.error('[inquiries apply-prof-option-amounts]', e);
    res.status(500).json({ error: '옵션 금액 반영에 실패했습니다.' });
  }
});

router.patch('/:id', async (req, res) => {
  const { id } = req.params;
  const body = req.body as Record<string, unknown>;
  const user = (req as unknown as { user: AuthPayload }).user;
  const tenantId = getTenantIdFromAuth(user);
  if (!tenantId) {
    res.status(403).json({ error: '테넌트 업무 세션이 필요합니다.' });
    return;
  }
  if (!(await staffHasPermission(user, 'inquiry.edit.basic'))) {
    res.status(403).json({ error: '접수 수정 권한이 없습니다.' });
    return;
  }
  const inquiry = await prisma.inquiry.findFirst({
    where: { id, tenantId, ...inquiryActiveOnlyWhere() },
    include: {
      orderForm: {
        select: {
          id: true,
          createdById: true,
          submittedAt: true,
          customerSpecialNotes: true,
          customerSubmissionSnapshot: true,
          totalAmount: true,
          depositAmount: true,
          balanceAmount: true,
          templateId: true,
        },
      },
      assignments: {
        orderBy: { sortOrder: 'asc' },
        include: { teamLeader: { select: assignmentTeamLeaderSelect } },
      },
    },
  });
  if (!inquiry) {
    res.status(404).json({ error: '문의를 찾을 수 없습니다.' });
    return;
  }
  const tenantPlan = await getTenantPlan(tenantId);

  /** 클라이언트가 teamLeaderIds를 보낸 경우에만 분배(Assignment) 동기화 — 배열이 아닌 형태도 normalize에서 처리 */
  let wantsTeamSync = Object.prototype.hasOwnProperty.call(body, 'teamLeaderIds');
  let teamLeaderIds = normalizeTeamLeaderIds(body.teamLeaderIds);
  if (wantsTeamSync) {
    const currentTeamKey = inquiry.assignments
      .map((a) => a.teamLeaderId)
      .slice()
      .sort()
      .join(',');
    const nextTeamKey = teamLeaderIds.slice().sort().join(',');
    if (currentTeamKey !== nextTeamKey && !(await staffHasPermission(user, 'inquiry.edit.assignment'))) {
      res.status(403).json({ error: '팀장·타업체 배정 권한이 없습니다.' });
      return;
    }
  }

  if (Object.prototype.hasOwnProperty.call(body, 'internalCustomerTone')) {
    if (!canEditInternalCustomerTone(user.role)) {
      res.status(403).json({ error: '내부 고객 표시를 변경할 권한이 없습니다.' });
      return;
    }
    const parsedTone = parseInternalCustomerToneInput(body.internalCustomerTone);
    if (!parsedTone) {
      res.status(400).json({ error: '내부 고객 표시 값이 올바르지 않습니다.' });
      return;
    }
  }

  const data = buildInquiryPatchData(body);
  const nextIsOneRoom = data.isOneRoom !== undefined ? Boolean(data.isOneRoom) : inquiry.isOneRoom;
  if (!nextIsOneRoom) {
    data.oneTwoRoomKind = null;
    data.oneRoomSlidingPartition = null;
  }
  else if (data.oneTwoRoomKind !== undefined && data.oneTwoRoomKind !== 'ONE' && data.oneTwoRoomKind !== 'TWO') {
    data.oneTwoRoomKind = null;
  }
  if (
    data.externalTransferFee != null &&
    !(await isFeatureEnabled(tenantId, 'mod_external_co'))
  ) {
    res.status(403).json({
      error: '이 업체에서는 타업체 기능을 사용할 수 없습니다.',
      code: 'feature_disabled',
      moduleId: 'mod_external_co',
    });
    return;
  }
  if (
    data.externalTransferFee !== undefined &&
    data.externalTransferFee !== null &&
    (await inquiryHasActiveNativePartnerShareSource(prisma, inquiry.id))
  ) {
    res.status(400).json({ error: MSG_PARTNER_SHARE_BLOCKS_EXTERNAL });
    return;
  }
  const tentativeMergedStatus: InquiryStatus =
    data.status !== undefined ? (data.status as InquiryStatus) : inquiry.status;
  const mergedAddress =
    data.address !== undefined
      ? typeof data.address === 'string'
        ? data.address
        : inquiry.address
      : inquiry.address;
  const mergedSource =
    data.source !== undefined
      ? data.source == null || data.source === ''
        ? null
        : String(data.source)
      : inquiry.source;
  const addressStatusError = validateInquiryAddressForStatus(
    tentativeMergedStatus,
    mergedAddress,
    { source: mergedSource },
  );
  if (addressStatusError) {
    res.status(400).json({ error: addressStatusError });
    return;
  }

  /** 취소·보류: 담당 팀장·팀원 없이 유지(배정 행 삭제, 팀원 필드 비움). teamLeaderIds 없이 PATCH만 와도 동기화되도록 wantsTeamSync 강제 */
  if (tentativeMergedStatus === 'CANCELLED' || tentativeMergedStatus === 'ON_HOLD') {
    wantsTeamSync = true;
    teamLeaderIds = [];
    data.crewMemberCount = null;
    data.crewMemberNote = null;
  }

  if (tentativeMergedStatus !== 'CANCELLED' && inquiry.status === 'CANCELLED') {
    data.cancelFeeExternalCompany = { disconnect: true };
  } else if (tentativeMergedStatus === 'CANCELLED' && inquiry.status !== 'CANCELLED') {
    const ext = inquiry.assignments.find((a) => a.teamLeader.role === 'EXTERNAL_PARTNER');
    const snapCid = ext?.teamLeader.externalCompanyId;
    if (typeof snapCid === 'string' && snapCid.length > 0) {
      data.cancelFeeExternalCompany = { connect: { id: snapCid } };
    }
  }
  if (Object.prototype.hasOwnProperty.call(body, 'createdById')) {
    const rawCb = body.createdById;
    const nextCreatedById = rawCb == null || rawCb === '' ? null : String(rawCb);
    const currentCreatedById = inquiry.createdById ?? null;
    const canEditCreatedBy = await staffHasPermission(user, 'inquiry.edit.marketer');
    if (!canEditCreatedBy) {
      if (nextCreatedById !== currentCreatedById) {
        res.status(403).json({ error: '담당 마케터 변경 권한이 없습니다.' });
        return;
      }
      // 클라이언트가 기존 값을 그대로 실어 보낸 경우 — 다른 필드만 수정 허용
      delete data.createdBy;
    } else if (nextCreatedById) {
      const owner = await prisma.user.findFirst({
        where: { id: String(nextCreatedById), tenantId },
        select: { id: true, role: true, isActive: true },
      });
      if (!owner || !owner.isActive || (owner.role !== 'ADMIN' && owner.role !== 'MARKETER')) {
        res.status(400).json({ error: '담당 마케터는 활성 관리자/마케터만 선택할 수 있습니다.' });
        return;
      }
    }
  }

  if (Object.prototype.hasOwnProperty.call(body, 'collaborationMarketerId')) {
    const rawCm = body.collaborationMarketerId;
    const nextCollaborationMarketerId =
      rawCm == null || rawCm === '' ? null : String(rawCm);
    const currentCollaborationMarketerId = inquiry.collaborationMarketerId ?? null;
    const nextPrimaryMarketerId = Object.prototype.hasOwnProperty.call(body, 'createdById')
      ? body.createdById == null || body.createdById === ''
        ? null
        : String(body.createdById)
      : inquiry.createdById ?? null;
    if (nextCollaborationMarketerId !== currentCollaborationMarketerId) {
      try {
        await resolveCollaborationMarketerIdForWrite(
          prisma,
          tenantId,
          nextCollaborationMarketerId,
          nextPrimaryMarketerId,
        );
      } catch (e) {
        if (e instanceof InquiryCreateError) {
          res.status(e.statusCode).json({ error: e.message });
          return;
        }
        throw e;
      }
    } else {
      delete data.collaborationMarketer;
    }
  }

  let operatingCompanyChanged = false;
  if (Object.prototype.hasOwnProperty.call(body, 'operatingCompanyId')) {
    const nextOcId =
      body.operatingCompanyId == null || body.operatingCompanyId === ''
        ? null
        : String(body.operatingCompanyId);
    if (!nextOcId) {
      res.status(400).json({ error: '영업 업체는 비울 수 없습니다.' });
      return;
    }
    if (nextOcId !== inquiry.operatingCompanyId) {
      try {
        await validateInquiryOperatingCompanyChange({
          tx: prisma,
          tenantId,
          userId: user.userId,
          userRole: user.role as import('@prisma/client').UserRole,
          nextOperatingCompanyId: nextOcId,
        });
      } catch (e) {
        const mapped = mapOperatingCompanyResolveError(e);
        if (mapped) {
          res.status(mapped.status).json({ error: mapped.message });
          return;
        }
        throw e;
      }
      data.operatingCompany = { connect: { id: nextOcId } };
      operatingCompanyChanged = true;
    }
  }

  let assigneesForLog: Array<{
    id: string;
    role: string;
    name: string;
    externalCompanyId: string | null;
    externalCompany: { name: string } | null;
  }> = [];
  if (wantsTeamSync) {
    if (
      teamLeaderIds.length > 0 &&
      (tentativeMergedStatus === 'PENDING' ||
        tentativeMergedStatus === 'DEPOSIT_COMPLETED' ||
        tentativeMergedStatus === 'ORDER_FORM_PENDING')
    ) {
      res.status(400).json({
        error:
          '대기·입금완료·미제출(발주서 고객 작성 대기)인 건은 분배할 수 없습니다. 발주서 제출 후 접수로 바뀌면 분배할 수 있습니다.',
      });
      return;
    }
    if (teamLeaderIds.length > 0 && tentativeMergedStatus === 'DEPOSIT_PENDING') {
      res.status(400).json({
        error: '입금대기인 건에는 분배할 수 없습니다. 입금 완료 후 발주서 생성·대기 전환 뒤 진행하세요.',
      });
      return;
    }
    if (teamLeaderIds.length > 0) {
      const assignees = await prisma.user.findMany({
        where: {
          id: { in: teamLeaderIds },
          tenantId,
          isActive: true,
          role: { in: ['TEAM_LEADER', 'EXTERNAL_PARTNER', 'ADMIN'] },
        },
        select: {
          id: true,
          role: true,
          name: true,
          email: true,
          hireDate: true,
          resignationDate: true,
          externalCompanyId: true,
          externalCompany: { select: { name: true } },
        },
      });
      if (assignees.length !== teamLeaderIds.length) {
        res.status(400).json({ error: '유효한 팀장 또는 타업체 계정을 찾을 수 없습니다.' });
        return;
      }
      // ADMIN이 배정 대상으로 왔다면 team-preview-admin(개발자)인 경우에만 허용한다.
      for (const a of assignees) {
        if (a.role === 'ADMIN' && !isTeamPreviewAdminEmail(a.email)) {
          res.status(400).json({ error: '관리자는 팀장으로 배정할 수 없습니다.' });
          return;
        }
      }
      for (const a of assignees) {
        if (a.role === 'EXTERNAL_PARTNER' && !a.externalCompanyId) {
          res.status(400).json({ error: '타업체 계정에 소속 업체가 없습니다. 관리자에게 문의하세요.' });
          return;
        }
      }
      try {
        await assertInternalTeamAssignAllowed(prisma, tenantId, inquiry.id, teamLeaderIds);
      } catch (e) {
        res.status(400).json({
          error: e instanceof Error ? e.message : MSG_HANDED_OFF_BLOCKS_INTERNAL_ASSIGN,
        });
        return;
      }
      const assigningExternal = assignees.some((a) => a.role === 'EXTERNAL_PARTNER');
      if (assigningExternal && !(await isFeatureEnabled(tenantId, 'mod_external_co'))) {
        res.status(403).json({
          error: '이 업체에서는 타업체 기능을 사용할 수 없습니다.',
          code: 'feature_disabled',
          moduleId: 'mod_external_co',
        });
        return;
      }
      if (assigningExternal) {
        const hasInternalAssignee = assignees.some(
          (a) => a.role === 'TEAM_LEADER' || a.role === 'ADMIN',
        );
        if (hasInternalAssignee) {
          res.status(400).json({
            error: '타업체 배정과 자사 팀장 배정은 동시에 지정할 수 없습니다.',
          });
          return;
        }
        try {
          await assertNoActivePartnerShareForExternalAssign(prisma, inquiry.id);
        } catch (e) {
          res.status(400).json({
            error: e instanceof Error ? e.message : MSG_PARTNER_SHARE_BLOCKS_EXTERNAL,
          });
          return;
        }
      }
      const prevExternalUserIds = new Set(
        inquiry.assignments
          .filter((a) => a.teamLeader.role === 'EXTERNAL_PARTNER')
          .map((a) => a.teamLeaderId),
      );
      try {
        await assertNewExternalPartnerUsersSelectable(
          prisma,
          tenantId,
          prevExternalUserIds,
          assignees,
        );
      } catch (e) {
        res.status(400).json({
          error: e instanceof Error ? e.message : MSG_EXTERNAL_COMPANY_USAGE_DISABLED,
        });
        return;
      }
      const inquiryOcId =
        data.operatingCompany && 'connect' in data.operatingCompany
          ? String((data.operatingCompany as { connect: { id: string } }).connect.id)
          : inquiry.operatingCompanyId;
      try {
        await assertTeamLeadersMatchInquiryBrand({
          db: prisma,
          tenantId,
          inquiryOperatingCompanyId: inquiryOcId,
          assignees,
        });
      } catch (e) {
        if (e instanceof OperatingCompanyAssignmentError) {
          res.status(400).json({ error: e.message });
          return;
        }
        throw e;
      }
      const mergedAddress =
        data.address !== undefined
          ? typeof data.address === 'string'
            ? data.address
            : inquiry.address
          : inquiry.address;
      const assignmentServiceZoneId =
        typeof body.assignmentServiceZoneId === 'string'
          ? body.assignmentServiceZoneId.trim()
          : '';
      try {
        await assertInquiryTeamLeaderAssignmentZones({
          db: prisma,
          tenantId,
          inquiryAddress: mergedAddress,
          inquiryId: inquiry.id,
          teamLeaderIds,
          internalTeamLeaderIds: assignees
            .filter((a) => a.role === 'TEAM_LEADER' || a.role === 'ADMIN')
            .map((a) => a.id),
          assignmentServiceZoneId: assignmentServiceZoneId || null,
        });
      } catch (e) {
        if (e instanceof ServiceZoneAssignmentError) {
          res.status(400).json({ error: e.message });
          return;
        }
        throw e;
      }
      const mergedPd =
        data.preferredDate !== undefined
          ? (data.preferredDate as Date | null)
          : inquiry.preferredDate;
      const assignYmd = mergedPd ? dateToYmdKst(new Date(mergedPd)) : kstTodayYmd();
      for (const l of assignees) {
        if (l.role !== 'TEAM_LEADER') continue;
        if (!isUserEmployedOnYmd(l.hireDate, l.resignationDate, assignYmd)) {
          res.status(400).json({
            error: '선택한 팀장 중 해당 예약일에 배정할 수 없는 계정이 있습니다.',
          });
          return;
        }
      }
      assigneesForLog = assignees;
    }
  }

  if (body.professionalOptionIds !== undefined) {
    const raw = parseProfessionalOptionSelectionsRaw(body.professionalOptionIds);
    const filtered = await filterExistingProfessionalOptionSelections(prisma, tenantId, raw);
    data.professionalOptionIds = serializeProfessionalOptionSelectionsJson(filtered);
  }
  if (data.crewMemberCount !== undefined && data.crewMemberCount !== null) {
    const n = Number(data.crewMemberCount);
    if (!Number.isFinite(n) || n < 0 || n > 100) {
      res.status(400).json({ error: '팀원 인원은 0~100 사이로 입력해주세요.' });
      return;
    }
  }

  const mergedPreferredDate =
    data.preferredDate !== undefined
      ? (data.preferredDate as Date | null)
      : inquiry.preferredDate;
  const mergedCrew =
    data.crewMemberCount !== undefined
      ? (data.crewMemberCount as number | null)
      : inquiry.crewMemberCount;
  const mergedStatus = data.status !== undefined ? (data.status as InquiryStatus) : inquiry.status;
  const mergedCustomerName =
    data.customerName !== undefined ? String(data.customerName ?? '').trim() : inquiry.customerName;
  const mergedCustomerPhone =
    data.customerPhone !== undefined ? String(data.customerPhone ?? '').trim() : inquiry.customerPhone;
  const mergedClaimMemo =
    data.claimMemo !== undefined ? String(data.claimMemo ?? '').trim() : String(inquiry.claimMemo ?? '').trim();

  const mergedCrewMemberNote =
    data.crewMemberNote !== undefined ? (data.crewMemberNote as string | null) : inquiry.crewMemberNote;

  const effectiveTeamLeaderIds = wantsTeamSync
    ? teamLeaderIds
    : inquiry.assignments.map((a) => a.teamLeaderId);

  const soloResolve = resolveSoloTeamLeaderIdsForPatch({
    body,
    teamLeaderIds: effectiveTeamLeaderIds,
    currentAssignments: inquiry.assignments.map((a) => ({
      teamLeaderId: a.teamLeaderId,
      noCrewMembers: a.noCrewMembers,
    })),
    wantsTeamSync,
    mergedCrewCount: mergedCrew,
    mergedCrewNote: mergedCrewMemberNote,
  });
  if (soloResolve.error) {
    res.status(400).json({ error: soloResolve.error });
    return;
  }
  const mergedSoloTeamLeaderIds = soloResolve.soloTeamLeaderIds;
  const wantsSoloSync =
    hasSoloTeamLeaderIdsField(body) ||
    hasNoCrewMembersField(body) ||
    (wantsTeamSync && soloResolve.soloTeamLeaderIds.length > 0);

  if (
    allTeamLeadersSolo(effectiveTeamLeaderIds, mergedSoloTeamLeaderIds) &&
    effectiveTeamLeaderIds.length > 0
  ) {
    applyAllSoloCrewClearToUpdateData(data, effectiveTeamLeaderIds, mergedSoloTeamLeaderIds);
  }

  const finalMergedCrew =
    allTeamLeadersSolo(effectiveTeamLeaderIds, mergedSoloTeamLeaderIds) &&
    effectiveTeamLeaderIds.length > 0
      ? 0
      : mergedCrew;
  const finalMergedCrewNote =
    allTeamLeadersSolo(effectiveTeamLeaderIds, mergedSoloTeamLeaderIds) &&
    effectiveTeamLeaderIds.length > 0
      ? null
      : mergedCrewMemberNote;

  const soloFlagChanged = soloFlagsChanged(
    inquiry.assignments.map((a) => ({ teamLeaderId: a.teamLeaderId, noCrewMembers: a.noCrewMembers })),
    effectiveTeamLeaderIds,
    mergedSoloTeamLeaderIds,
  );
  const parsedCrewMemberLeaderIds = hasCrewMemberLeaderIdsField(body)
    ? parseCrewMemberLeaderIds(body.crewMemberLeaderIds)
    : undefined;
  const wantsCrewLeaderSync =
    effectiveTeamLeaderIds.length > 0 &&
    !allTeamLeadersSolo(effectiveTeamLeaderIds, mergedSoloTeamLeaderIds) &&
    (Boolean(finalMergedCrewNote?.trim()) ||
      data.crewMemberNote !== undefined ||
      hasCrewMemberLeaderIdsField(body) ||
      wantsTeamSync ||
      soloFlagChanged);
  if (wantsCrewLeaderSync) {
    const crewLeaderBuild = buildCrewLeaderAssignmentRows({
      crewMemberNote: finalMergedCrewNote,
      crewMemberLeaderIds: parsedCrewMemberLeaderIds,
      teamLeaderIds: effectiveTeamLeaderIds,
      soloTeamLeaderIds: mergedSoloTeamLeaderIds,
    });
    if (crewLeaderBuild.error) {
      res.status(400).json({ error: crewLeaderBuild.error });
      return;
    }
  }
  const crewRosterChanged =
    isCrewRosterChanged(
      inquiry.crewMemberNote,
      inquiry.crewMemberCount,
      finalMergedCrewNote,
      finalMergedCrew,
    ) || soloFlagChanged;
  /** 팀원(투입) 메모·인원 변경 시 현장 미팅 시각은 팀장이 다시 넣도록 초기화 */
  let crewRosterAckMessages: { messageKo: string; messageTh: string } | null = null;
  if (crewRosterChanged) {
    data.crewMeetingTime = null;
    data.crewMeetingTimeUpdatedAt = null;
    const hadPrevMeeting = await inquiryHasAnyCrewMeetingTime(
      prisma,
      id,
      inquiry.crewMeetingTime,
    );
    crewRosterAckMessages = buildInquiryPatchCrewRosterAckMessages(inquiry.crewMemberNote, mergedCrewMemberNote, {
      customerName: String(inquiry.customerName ?? ''),
      hadPrevMeeting,
    });
  }

  const mergedTime =
    data.preferredTime !== undefined
      ? String(data.preferredTime)
      : String(inquiry.preferredTime ?? '');
  if (isAllDayPreferredTime(mergedTime)) {
    if (user.role !== 'ADMIN' && user.role !== 'MARKETER') {
      res.status(403).json({ error: '종일 시간대는 관리자·마케터만 설정할 수 있습니다.' });
      return;
    }
    data.betweenScheduleSlot = null;
  }
  if (!isBetweenSlotPreferredTime(mergedTime)) {
    data.betweenScheduleSlot = null;
  }
  if (data.betweenScheduleSlot != null && !isBetweenSlotPreferredTime(mergedTime)) {
    res.status(400).json({ error: '사이청소·조율 접수만 오전/오후 일정을 확정할 수 있습니다.' });
    return;
  }

  const mergedBetweenForSlot = isBetweenSlotPreferredTime(mergedTime)
    ? data.betweenScheduleSlot !== undefined
      ? (data.betweenScheduleSlot as string | null)
      : inquiry.betweenScheduleSlot
    : null;
  const slotConflict = await assertPatchInquiryScheduleSlotConflict(
    prisma,
    tenantId,
    id,
    mergedPreferredDate as Date | null,
    mergedTime.trim() ? mergedTime.trim() : null,
    mergedBetweenForSlot,
    effectiveTeamLeaderIds,
  );
  if (slotConflict) {
    res.status(400).json({ error: slotConflict });
    return;
  }

  if (wantsTeamSync && teamLeaderIds.length > 0 && data.status === undefined) {
    data.status = 'ASSIGNED';
  }

  if (Object.keys(data).length === 0 && !wantsTeamSync) {
    const unchanged = await prisma.inquiry.findUnique({
      where: { id },
      include: inquiryDetailInclude,
    });
    res.json(
      unchanged
        ? {
            ...attachInternalCustomerToneForRole(attachDistanceFromJuanForInquiry(unchanged), user.role),
            customerChangeNotice: null,
          }
        : unchanged,
    );
    return;
  }

  const skOpsUiEnabled = await isSkCleantecOpsUiEnabled(tenantId);

  const beforeSnap = {
    preferredDate: inquiry.preferredDate,
    serviceTotalAmount: inquiry.serviceTotalAmount,
    serviceDepositAmount: inquiry.serviceDepositAmount,
    serviceBalanceAmount: inquiry.serviceBalanceAmount,
  };
  const afterSnap = projectAfterPatch(inquiry, data);
  const lines = buildAmountDateChangeLines(beforeSnap, afterSnap);

  // 접수 수정 「추가 시공 고치기」 — 줄을 바꾸면 총금액은 기본 청소 금액 + 추가 시공 합계와 같아야 한다
  let extraWorksPlan: { lines: OrderFormExtraWorkLine[]; baseAmount: number | null } | null = null;
  if (body.extraWorks !== undefined) {
    const normalized = normalizeOrderFormExtraWorks(body.extraWorks);
    if (!normalized.ok) {
      res.status(400).json({ error: normalized.error });
      return;
    }
    if (normalized.lines.length > 0) {
      const baseRaw = Number(String(body.baseAmount ?? '').replace(/,/g, ''));
      const total = afterSnap.serviceTotalAmount;
      if (!Number.isInteger(baseRaw) || baseRaw < 0) {
        res.status(400).json({ error: '추가 시공이 있으면 기본 청소 금액을 적어 주세요.' });
        return;
      }
      if (total == null || total !== baseRaw + sumOrderFormExtraWorks(normalized.lines)) {
        res.status(400).json({ error: '총금액이 기본 청소 금액과 추가 시공 합계를 더한 값과 다릅니다. 금액을 다시 확인해 주세요.' });
        return;
      }
      extraWorksPlan = { lines: normalized.lines, baseAmount: baseRaw };
    } else {
      extraWorksPlan = { lines: [], baseAmount: null };
    }
    const describe = (rows: OrderFormExtraWorkLine[]) =>
      rows.length > 0 ? rows.map((row) => `${row.name} ${row.amountWon.toLocaleString('ko-KR')}원`).join(', ') : '없음';
    const beforeExtra = normalizeOrderFormExtraWorks(inquiry.extraWorks);
    const beforeText = describe(beforeExtra.ok ? beforeExtra.lines : []);
    const afterText = describe(extraWorksPlan.lines);
    if (beforeText !== afterText) lines.push(`추가 시공: ${beforeText} → ${afterText}`);
  }
  const fmtBetween = (v: string | null | undefined) =>
    v == null || v === '' ? '미확정' : String(v);
  let mergedBetween =
    data.betweenScheduleSlot !== undefined
      ? (data.betweenScheduleSlot as string | null)
      : inquiry.betweenScheduleSlot;
  if (!isBetweenSlotPreferredTime(mergedTime)) {
    mergedBetween = null;
  }
  if (fmtBetween(inquiry.betweenScheduleSlot) !== fmtBetween(mergedBetween)) {
    lines.push(`일정 확정(오전/오후): ${fmtBetween(inquiry.betweenScheduleSlot)} → ${fmtBetween(mergedBetween)}`);
  }
  const fmtText = (v: unknown) => (v == null || v === '' ? '(없음)' : String(v));
  const fmtNum = (v: unknown) => (v == null || v === '' ? '(없음)' : String(v));
  const fmtStatus = (v: unknown) => {
    const m: Record<string, string> = {
      PENDING: '대기',
      RECEIVED: '접수',
      DEPOSIT_PENDING: '입금대기',
      DEPOSIT_COMPLETED: '입금완료',
      ORDER_FORM_PENDING: '미제출',
      ASSIGNED: '분배완료',
      IN_PROGRESS: '진행중',
      COMPLETED: '완료',
      ON_HOLD: '보류',
      CANCELLED: '취소',
      CS_PROCESSING: 'C/S 처리중',
    };
    if (v == null || v === '') return '(없음)';
    const s = String(v);
    return m[s] ?? s;
  };
  const fmtDate = (v: unknown) => {
    if (!v) return '(없음)';
    const d = v instanceof Date ? v : new Date(String(v));
    if (Number.isNaN(d.getTime())) return '(없음)';
    return d.toISOString().slice(0, 10);
  };
  const pushIfChanged = (label: string, before: unknown, after: unknown, fmt = fmtText) => {
    if (before === after) return;
    if (String(before ?? '') === String(after ?? '')) return;
    lines.push(`${label}: ${fmt(before)} → ${fmt(after)}`);
  };

  if (data.customerName !== undefined) pushIfChanged('고객명', inquiry.customerName, data.customerName);
  if (data.nickname !== undefined) pushIfChanged('닉네임', inquiry.nickname, data.nickname);
  if (data.customerPhone !== undefined) pushIfChanged('연락처', inquiry.customerPhone, data.customerPhone);
  if (data.customerPhone2 !== undefined) pushIfChanged('보조 연락처', inquiry.customerPhone2, data.customerPhone2);
  if (data.address !== undefined) pushIfChanged('주소', inquiry.address, data.address);
  if (data.addressDetail !== undefined) pushIfChanged('상세주소', inquiry.addressDetail, data.addressDetail);
  if (data.areaPyeong !== undefined) pushIfChanged('평수', inquiry.areaPyeong, data.areaPyeong, fmtNum);
  if (data.areaBasis !== undefined) pushIfChanged('평수 기준', inquiry.areaBasis, data.areaBasis);
  if (data.exclusiveAreaSqm !== undefined)
    pushIfChanged('참고 전용면적(㎡)', inquiry.exclusiveAreaSqm, data.exclusiveAreaSqm, fmtNum);
  if (data.propertyType !== undefined) pushIfChanged('건물 유형', inquiry.propertyType, data.propertyType);
  if (data.isOneRoom !== undefined) {
    const oneRoomLabel = oneRoomLabelWhenSkOpsEnabled(skOpsUiEnabled);
    const fmtOneRoom = (v: unknown) => (v ? oneRoomLabel : '(아님)');
    pushIfChanged(oneRoomLabel, inquiry.isOneRoom, data.isOneRoom, fmtOneRoom);
  }
  if (data.oneTwoRoomKind !== undefined) {
    const fmtKind = (v: unknown) => (v === 'ONE' ? '원룸' : v === 'TWO' ? '투룸' : '(미구분)');
    pushIfChanged('원/투룸 구분', inquiry.oneTwoRoomKind, data.oneTwoRoomKind, fmtKind);
  }
  if (data.roomCount !== undefined) pushIfChanged('방', inquiry.roomCount, data.roomCount, fmtNum);
  if (data.bathroomCount !== undefined) pushIfChanged('화장실', inquiry.bathroomCount, data.bathroomCount, fmtNum);
  if (data.balconyCount !== undefined) pushIfChanged('베란다', inquiry.balconyCount, data.balconyCount, fmtNum);
  if (data.kitchenCount !== undefined) pushIfChanged('주방', inquiry.kitchenCount, data.kitchenCount, fmtNum);
  if (data.preferredTime !== undefined) pushIfChanged('희망 시간대', inquiry.preferredTime, data.preferredTime);
  if (data.preferredTimeDetail !== undefined)
    pushIfChanged('희망 시간 상세', inquiry.preferredTimeDetail, data.preferredTimeDetail);
  if (data.buildingType !== undefined) pushIfChanged('건물 구분', inquiry.buildingType, data.buildingType);
  if (data.moveInTiming !== undefined) {
    pushIfChanged(
      '이사 구분',
      inquiry.moveInTiming,
      data.moveInTiming,
      (v) => labelForMoveInTiming(v as string | null),
    );
  }
  if (data.moveInDate !== undefined) pushIfChanged('이사일', inquiry.moveInDate, data.moveInDate, fmtDate);
  if (data.moveInDateUndecided !== undefined) {
    const fmtU = (v: unknown) => (v ? '미정' : '일자 지정');
    pushIfChanged('이사일(미정)', inquiry.moveInDateUndecided, data.moveInDateUndecided, fmtU);
  }
  if (data.specialNotes !== undefined) pushIfChanged('특이사항', inquiry.specialNotes, data.specialNotes);
  if (data.memo !== undefined) pushIfChanged('메모', inquiry.memo, data.memo);
  if (data.scheduleMemo !== undefined) pushIfChanged('일정 메모', inquiry.scheduleMemo, data.scheduleMemo);
  if (data.consultationMemo !== undefined)
    pushIfChanged('상담·마케터 메모', inquiry.consultationMemo, data.consultationMemo);
  if (data.internalCustomerTone !== undefined) {
    pushIfChanged(
      '내부 표시',
      inquiry.internalCustomerTone,
      data.internalCustomerTone,
      (v) => internalCustomerToneDisplay((v as import('@prisma/client').InternalCustomerTone) ?? 'NORMAL'),
    );
  }
  if (data.claimMemo !== undefined) pushIfChanged('클레임 메모', inquiry.claimMemo, data.claimMemo);
  if (Object.prototype.hasOwnProperty.call(body, 'source')) {
    pushIfChanged('유입경로', inquiry.source, mergedSource);
  }
  if (data.status !== undefined) pushIfChanged('상태', inquiry.status, data.status, fmtStatus);
  /**
   * 취소확인(가상 상태) 처리 로그:
   * - 클라이언트는 status=CANCELLED + happyCallCompletedAt=now 로 보냄
   * - 이를 명시 문구로 남겨 변경이력을 쉽게 식별
   */
  if (
    data.status === 'CANCELLED' &&
    inquiry.status === 'CANCELLED' &&
    inquiry.happyCallCompletedAt == null &&
    data.happyCallCompletedAt != null
  ) {
    lines.push('관리자 취소확인 처리');
  }
  if (data.crewMemberCount !== undefined)
    pushIfChanged('팀원 인원', inquiry.crewMemberCount, data.crewMemberCount, fmtNum);
  if (data.crewMemberNote !== undefined) pushIfChanged('팀원 메모', inquiry.crewMemberNote, data.crewMemberNote);
  if (crewRosterChanged) {
    const hadMeeting = await inquiryHasAnyCrewMeetingTime(prisma, id, inquiry.crewMeetingTime);
    if (hadMeeting) {
      lines.push('현장 미팅(크루): 팀원 구성 변경으로 미팅 시각 초기화');
    }
  }
  if (operatingCompanyChanged && data.operatingCompany && 'connect' in data.operatingCompany) {
    const nextOcId = String((data.operatingCompany as { connect: { id: string } }).connect.id);
    const ocIds = [inquiry.operatingCompanyId, nextOcId].filter(Boolean) as string[];
    const ocRows =
      ocIds.length > 0
        ? await prisma.operatingCompany.findMany({
            where: { tenantId, id: { in: ocIds } },
            select: { id: true, name: true },
          })
        : [];
    const ocNameById = new Map(ocRows.map((r) => [r.id, r.name] as const));
    const beforeLabel = ocNameById.get(inquiry.operatingCompanyId) ?? inquiry.operatingCompanyId;
    const afterLabel = ocNameById.get(nextOcId) ?? nextOcId;
    if (beforeLabel !== afterLabel) {
      lines.push(`영업 브랜드: ${beforeLabel} → ${afterLabel}`);
    }
  }
  if (Object.prototype.hasOwnProperty.call(body, 'createdById')) {
    const rawCb = body.createdById;
    const nextCreatedByIdForLog = rawCb == null || rawCb === '' ? null : String(rawCb);
    const ids = [inquiry.createdById, nextCreatedByIdForLog]
      .map((x) => (x == null ? '' : String(x).trim()))
      .filter(Boolean);
    const byId = new Map<string, string>();
    if (ids.length > 0) {
      const users = await prisma.user.findMany({
        where: { id: { in: ids } },
        select: { id: true, name: true, role: true },
      });
      for (const u of users) {
        byId.set(u.id, u.role === 'ADMIN' ? `관리자(${u.name})` : u.name);
      }
    }
    const beforeLabel =
      inquiry.createdById == null ? '(없음)' : byId.get(inquiry.createdById) ?? inquiry.createdById;
    const nextId = nextCreatedByIdForLog;
    const afterLabel = nextId == null ? '(없음)' : byId.get(nextId) ?? nextId;
    if (beforeLabel !== afterLabel) lines.push(`담당 마케터: ${beforeLabel} → ${afterLabel}`);
  }
  if (Object.prototype.hasOwnProperty.call(body, 'collaborationMarketerId')) {
    const rawCm = body.collaborationMarketerId;
    const nextCollaborationMarketerIdForLog =
      rawCm == null || rawCm === '' ? null : String(rawCm);
    const ids = [inquiry.collaborationMarketerId, nextCollaborationMarketerIdForLog]
      .map((x) => (x == null ? '' : String(x).trim()))
      .filter(Boolean);
    const byId = new Map<string, string>();
    if (ids.length > 0) {
      const users = await prisma.user.findMany({
        where: { id: { in: ids }, tenantId },
        select: { id: true, name: true, role: true },
      });
      for (const u of users) {
        byId.set(u.id, u.role === 'ADMIN' ? `관리자(${u.name})` : u.name);
      }
    }
    const beforeLabel =
      inquiry.collaborationMarketerId == null
        ? '(없음)'
        : byId.get(inquiry.collaborationMarketerId) ?? inquiry.collaborationMarketerId;
    const nextId = nextCollaborationMarketerIdForLog;
    const afterLabel = nextId == null ? '(없음)' : byId.get(nextId) ?? nextId;
    if (beforeLabel !== afterLabel) lines.push(`협업 마케터: ${beforeLabel} → ${afterLabel}`);
  }
  if (data.externalTransferFee !== undefined)
    pushIfChanged('타업체 수수료', inquiry.externalTransferFee, data.externalTransferFee, fmtNum);
  if (data.professionalOptionIds !== undefined) {
    // 저장값은 [{ id, quantity, unitAmount }] 객체라 그대로 join하면 「[object Object]」가 된다 → 옵션 이름(수량)으로 적는다.
    const before = parseProfessionalOptionSelectionsRaw(inquiry.professionalOptionIds);
    const after = parseProfessionalOptionSelectionsRaw(data.professionalOptionIds);
    const optionIds = [...new Set([...before, ...after].map((o) => o.id))];
    const optionRows = optionIds.length
      ? await prisma.professionalSpecialtyOption.findMany({
          where: { tenantId: inquiry.tenantId, id: { in: optionIds } },
          select: { id: true, label: true },
        })
      : [];
    const optionLabel = new Map(optionRows.map((r) => [r.id, r.label]));
    const fmtOptions = (list: typeof before) =>
      list.length > 0
        ? list.map((o) => `${optionLabel.get(o.id) ?? o.id}${o.quantity > 1 ? ` ×${o.quantity}` : ''}`).join(', ')
        : '(없음)';
    const beforeTxt = fmtOptions(before);
    const afterTxt = fmtOptions(after);
    if (beforeTxt !== afterTxt) lines.push(`전문 작업 옵션: ${beforeTxt} → ${afterTxt}`);
  }
  if (wantsTeamSync) {
    const toLeaderLabel = (u: { name: string; role: string; externalCompany: { name: string } | null }) =>
      u.role === 'EXTERNAL_PARTNER'
        ? `[타업체] ${u.externalCompany?.name ?? u.name}`
        : u.name;
    const beforeTeam = inquiry.assignments.map((a) => toLeaderLabel(a.teamLeader));
    const assigneeMap = new Map(assigneesForLog.map((u) => [u.id, u] as const));
    const afterTeam = teamLeaderIds
      .map((id) => assigneeMap.get(id))
      .filter((u): u is NonNullable<typeof u> => Boolean(u))
      .map((u) => toLeaderLabel(u));
    const beforeTxt = beforeTeam.length > 0 ? beforeTeam.join(' · ') : '미배정';
    const afterTxt = afterTeam.length > 0 ? afterTeam.join(' · ') : '미배정';
    // 첫 배정(미배정 → 배정)은 변경 이력으로 보지 않는다. 이미 배정된 뒤 바뀐 경우(교체·해제)만 기록.
    if (beforeTeam.length > 0 && beforeTxt !== afterTxt) {
      lines.push(`팀장 배정: ${beforeTxt} → ${afterTxt}`);
    }
  }
  if (soloFlagChanged || hasSoloTeamLeaderIdsField(body) || hasNoCrewMembersField(body)) {
    const toLeaderLabel = (u: { name: string; role: string; externalCompany: { name: string } | null }) =>
      u.role === 'EXTERNAL_PARTNER'
        ? `[타업체] ${u.externalCompany?.name ?? u.name}`
        : u.name;
    const assigneeNameById = new Map<string, string>();
    for (const a of inquiry.assignments) {
      assigneeNameById.set(a.teamLeaderId, toLeaderLabel(a.teamLeader));
    }
    for (const u of assigneesForLog) {
      assigneeNameById.set(u.id, toLeaderLabel(u));
    }
    lines.push(
      ...buildSoloLeaderChangeLines({
        beforeAssignments: inquiry.assignments.map((a) => ({
          teamLeaderId: a.teamLeaderId,
          noCrewMembers: a.noCrewMembers,
          teamLeader: a.teamLeader,
        })),
        teamLeaderIds: effectiveTeamLeaderIds,
        soloTeamLeaderIds: mergedSoloTeamLeaderIds,
        assigneeNameById,
      }),
    );
  }

  if (shouldClearProfOptionsAmountReviewOnPatch(inquiry, data)) {
    data.profOptionsAmountReviewPending = false;
  }
  if (
    data.professionalOptionIds !== undefined &&
    parseProfessionalOptionSelectionsRaw(data.professionalOptionIds).length === 0
  ) {
    data.profOptionsAmountReviewPending = false;
  }

  const customerNotesPlan = planCustomerOrderNotesSave({
    body,
    orderForm: inquiry.orderForm,
    isOneRoom: data.isOneRoom !== undefined ? Boolean(data.isOneRoom) : inquiry.isOneRoom,
    omitAutoPhrase: skOpsUiEnabled,
  });
  if (customerNotesPlan && 'error' in customerNotesPlan) {
    res.status(400).json({ error: customerNotesPlan.error });
    return;
  }
  if (customerNotesPlan?.changeLine) {
    lines.push(customerNotesPlan.changeLine);
  }

  let createdChangeLogId: string | null = null;
  try {
    let createdCsReport = false;
    let createdChangeLogAlertKind: ReturnType<typeof scheduleAlertKindForLines> = null;
    await prisma.$transaction(async (tx) => {
      const updateData: Prisma.InquiryUpdateInput = { ...data };
      if (extraWorksPlan) {
        const extraJson =
          extraWorksPlan.lines.length > 0 ? (extraWorksPlan.lines as unknown as Prisma.InputJsonValue) : Prisma.DbNull;
        updateData.extraWorks = extraJson;
        updateData.baseAmount = extraWorksPlan.baseAmount;
        // 발주서에도 같은 구분을 남겨 고객 확인서·팀장 화면·정보 보기가 한 값을 본다
        if (inquiry.orderForm?.id) {
          const total = afterSnap.serviceTotalAmount ?? inquiry.orderForm.totalAmount;
          const deposit = afterSnap.serviceDepositAmount ?? inquiry.orderForm.depositAmount;
          await tx.orderForm.updateMany({
            where: { id: inquiry.orderForm.id, tenantId },
            data: {
              extraWorks: extraJson,
              baseAmount: extraWorksPlan.baseAmount,
              totalAmount: total,
              balanceAmount: afterSnap.serviceBalanceAmount ?? Math.max(0, total - deposit),
            },
          });
        }
      }
      const statusAfterPatch =
        updateData.status !== undefined ? (updateData.status as InquiryStatus) : inquiry.status;
      if (statusAfterPatch === 'DEPOSIT_PENDING' && inquiry.inquiryNumber == null) {
        updateData.inquiryNumber = await allocateNextInquiryNumber(
          tx,
          tenantId,
          inquiry.operatingCompanyId,
        );
      }
      if (!customerNotesPlan && updateData.isOneRoom !== undefined && inquiry.orderForm?.id) {
        const syncedNotes = customerOrderNotesAfterOneRoomChange(
          inquiry.orderForm.customerSpecialNotes,
          Boolean(updateData.isOneRoom),
          skOpsUiEnabled,
        );
        const notesWrite = await tx.orderForm.updateMany({
          where: { id: inquiry.orderForm.id, tenantId },
          data: { customerSpecialNotes: syncedNotes },
        });
        if (notesWrite.count !== 1) {
          throw new Error('고객 발주서 특이사항을 저장하지 못했습니다.');
        }
      }
      if (customerNotesPlan && inquiry.orderForm?.id) {
        const notesWrite = await tx.orderForm.updateMany({
          where: { id: inquiry.orderForm.id, tenantId },
          data: {
            customerSpecialNotes: customerNotesPlan.next,
            ...(customerNotesPlan.snapshot !== undefined
              ? { customerSubmissionSnapshot: customerNotesPlan.snapshot }
              : {}),
          },
        });
        if (notesWrite.count !== 1) {
          throw new Error('고객 발주서 특이사항을 저장하지 못했습니다.');
        }
      }
      if (Object.keys(updateData).length > 0) {
        await tx.inquiry.update({ where: { id }, data: updateData });
      }
      const orderFormAnswers = parseOrderFormAnswersBody(body.orderFormAnswers);
      if (orderFormAnswers) {
        if (inquiry.orderForm?.id) {
          await syncOrderFormCustomAnswersFromInquiryPatch(tx, {
            tenantId,
            orderFormId: inquiry.orderForm.id,
            answers: orderFormAnswers,
          });
        } else {
          await tx.inquiry.update({
            where: { id },
            data: { intakeCustomAnswers: orderFormAnswers as Prisma.InputJsonValue },
          });
        }
      }
      if (crewRosterChanged) {
        await clearInquiryCrewMemberMeetingTimes(tx, id);
        await clearAssignmentCrewMeetingTimes(tx, tenantId, id);
      }
      if (wantsCrewLeaderSync) {
        const syncResult = await syncInquiryCrewLeaderAssignments(tx, tenantId, id, {
          crewMemberNote: finalMergedCrewNote,
          crewMemberLeaderIds: parsedCrewMemberLeaderIds,
          teamLeaderIds: effectiveTeamLeaderIds,
          soloTeamLeaderIds: mergedSoloTeamLeaderIds,
        });
        if (syncResult.error) {
          throw new InquiryCrewLeaderSyncError(syncResult.error);
        }
      } else if (
        allTeamLeadersSolo(effectiveTeamLeaderIds, mergedSoloTeamLeaderIds) &&
        effectiveTeamLeaderIds.length > 0
      ) {
        await tx.inquiryCrewLeaderAssignment.deleteMany({ where: { tenantId, inquiryId: id } });
      }
        if (mergedStatus !== inquiry.status) {
          await recordInquiryStatusTransition(tx, {
            tenantId,
            inquiryId: id,
            previousStatus: inquiry.status,
            nextStatus: mergedStatus,
            actorId: user?.userId ?? null,
          });
          if (isCoinChargeInquiryStatus(mergedStatus)) {
            await chargeInquiryStatusCoinInTx(tx, {
              tenantId,
              plan: tenantPlan,
              inquiryId: id,
              status: mergedStatus,
            });
          }
        }
      if (wantsTeamSync) {
        await tx.assignment.deleteMany({ where: { inquiryId: id } });
        if (teamLeaderIds.length > 0) {
          const soloSet = new Set(mergedSoloTeamLeaderIds);
          await tx.assignment.createMany({
            data: teamLeaderIds.map((teamLeaderId, sortOrder) => ({
              tenantId,
              inquiryId: id,
              teamLeaderId,
              assignedById: user.userId,
              sortOrder,
              noCrewMembers: soloSet.has(teamLeaderId),
            })),
          });
        }
      } else if (wantsSoloSync) {
        const soloSet = new Set(mergedSoloTeamLeaderIds);
        for (const tlId of effectiveTeamLeaderIds) {
          await tx.assignment.updateMany({
            where: { tenantId, inquiryId: id, teamLeaderId: tlId },
            data: { noCrewMembers: soloSet.has(tlId) },
          });
        }
      }
      if (lines.length > 0) {
        const alertKind = scheduleAlertKindForLines(lines);
        const log = await tx.inquiryChangeLog.create({
          data: {
            inquiryId: id,
            customerName: inquiry.customerName,
            actorId: user?.userId ?? null,
            lines,
            scheduleAlertKind: alertKind,
          },
        });
        createdChangeLogId = log.id;
        createdChangeLogAlertKind = alertKind;
      }

      /**
       * 접수 상태가 C/S 처리중이면 C/S 관리에 반드시 노출되도록 보장한다.
       * (직접 클레임 등록 시 상태만 바뀌고 C/S 목록 누락되는 케이스 방지)
       */
      if (mergedStatus === 'CANCELLED' && inquiry.status !== 'CANCELLED') {
        await stampTenantShareCancelFeeDirection(tx, id);
      }
      if (mergedStatus === 'CS_PROCESSING') {
        const openCsCount = await tx.csReport.count({
          where: {
            inquiryId: id,
            status: { not: 'DONE' },
          },
        });
        if (openCsCount === 0) {
          await tx.csReport.create({
            data: {
              tenantId,
              inquiryId: id,
              customerName: mergedCustomerName || inquiry.customerName,
              customerPhone: mergedCustomerPhone || inquiry.customerPhone,
              content: mergedClaimMemo || '접수 목록에서 C/S 처리중으로 전환된 건입니다.',
              imageUrls: [],
              status: 'RECEIVED',
            },
          });
          createdCsReport = true;
        }
      }
    });
    if (createdCsReport) {
      void notifyCsReportNavBadges(id, undefined, tenantId);
    }
    if (operatingCompanyChanged) {
      const leaderIds = inquiry.assignments.map((a) => a.teamLeaderId);
      void notifyStaffInboxRefresh(tenantId, leaderIds);
    }
    if (lines.length > 0) {
      const previousLeaderIds = inquiry.assignments.map((a) => a.teamLeaderId);
      const newlyAssignedLeaderIds = wantsTeamSync
        ? teamLeaderIds.filter((leaderId) => !previousLeaderIds.includes(leaderId))
        : [];
      notifyChangeLogToStaff({
        tenantId,
        customerName: inquiry.customerName,
        inquiryId: id,
        lines,
        changeLogId: createdChangeLogId ?? undefined,
        actorId: user?.userId ?? null,
        scheduleAlertKind: createdChangeLogAlertKind,
        affectedTeamLeaderIds: previousLeaderIds,
        suppressChangePushUserIds: newlyAssignedLeaderIds,
      });
    }
    queueHouseholdLedgerInquirySync(prisma, { tenantId, inquiryId: id });
  } catch (e) {
    const coinErr = mapTenantCoinError(e);
    if (coinErr) {
      res.status(coinErr.status).json({ error: coinErr.message });
      return;
    }
    if (e instanceof InquiryCrewLeaderSyncError) {
      res.status(400).json({ error: e.message });
      return;
    }
    console.error('PATCH inquiry transaction:', e);
    res.status(500).json({ error: '저장 중 오류가 발생했습니다.' });
    return;
  }

  const patchChangedKeys = Object.keys(data);

  if (data.address !== undefined || data.addressDetail !== undefined) {
    await syncInquiryAddressGeo(prisma, id);
  }

  const updated = await prisma.inquiry.findUnique({
    where: { id },
    include: inquiryDetailInclude,
  });
  if (!updated) {
    res.status(404).json({ error: '문의를 찾을 수 없습니다.' });
    return;
  }
  if (patchChangedKeys.length > 0) {
    try {
      await syncTenantShareAfterInquiryPatch({
        inquiryId: id,
        viewerTenantId: tenantId,
        actorId: user.userId,
        changedKeys: patchChangedKeys,
        inquiryAfter: updated,
      });
    } catch (e) {
      console.error('[tenant-share-sync]', e);
    }
  }
  if (data.consultationMemo !== undefined) {
    const leaderIds = updated.assignments.map((a) => a.teamLeaderId);
    void notifyStaffInboxRefresh(tenantId, leaderIds);
  }
  if (
    data.roomCount !== undefined ||
    data.kitchenCount !== undefined ||
    data.bathroomCount !== undefined ||
    data.isOneRoom !== undefined
  ) {
    void notifyInspectionChecklistRefresh({ inquiryId: id, tenantId }).catch((e) =>
      console.error('[inspection-notify]', e),
    );
  }
  if (
    data.customerName !== undefined ||
    data.nickname !== undefined ||
    data.serviceDepositAmount !== undefined ||
    data.serviceBalanceAmount !== undefined ||
    data.serviceTotalAmount !== undefined
  ) {
    void rematchInquiryDeposits(prisma, tenantId, id);
  }
  void notifyAfterInquiryPatch({
    tenantId,
    inquiryBefore: {
      assignments: inquiry.assignments.map((a) => ({ teamLeaderId: a.teamLeaderId })),
    },
    inquiryAfter: {
      id: updated.id,
      inquiryNumber: updated.inquiryNumber,
      customerName: updated.customerName,
      assignments: updated.assignments.map((a) => ({ teamLeaderId: a.teamLeaderId })),
    },
    lines,
  }).catch((e) => console.error('[inquiry-notify] notifyAfterInquiryPatch', e));

  const crewFieldNotify =
    data.preferredDate !== undefined ||
    data.crewMemberNote !== undefined ||
    data.crewMemberCount !== undefined ||
    hasSoloTeamLeaderIdsField(body) ||
    hasNoCrewMembersField(body) ||
    hasCrewMemberLeaderIdsField(body) ||
    data.status !== undefined ||
    wantsTeamSync;
  if (crewFieldNotify) {
    void notifyAllActiveCrewGroupsRefresh(tenantId).catch((e) => console.error('[crew-field-notify]', e));
  }
  if (crewRosterAckMessages) {
    void notifyAllActiveCrewRosterAck(tenantId, crewRosterAckMessages).catch((e) =>
      console.error('[crew-roster-ack]', e),
    );
    const rosterLeaderIds = updated.assignments.map((a) => a.teamLeaderId);
    notifyTeamLeaderUsersRosterAck(rosterLeaderIds, crewRosterAckMessages);
  }

  if (
    updated.operatingCompanyId &&
    (data.externalTransferFee !== undefined ||
      wantsTeamSync ||
      data.status !== undefined ||
      data.preferredDate !== undefined)
  ) {
    invalidateExternalSettlementOverviewPayableCache(tenantId, updated.operatingCompanyId);
  }

  const patched = attachInternalCustomerToneForRole(
    attachDistanceFromJuanForInquiry(updated),
    user.role,
  );
  void syncTelecrmQuoteCrewLearningFromInquiry(prisma, tenantId, id).catch((e) =>
    console.error('[telecrm-quote-learning] sync after inquiry patch', e),
  );
  /** 상태 변경 시 같은 연락처 부재현황 자동 정리, 연락처 변경 시 050→010 연결 — best-effort */
  try {
    if (mergedStatus !== inquiry.status) {
      await closeOpenFollowupsForInquiry(prisma, {
        tenantId,
        operatingCompanyId: updated.operatingCompanyId,
        customerPhone: updated.customerPhone,
        customerPhone2: updated.customerPhone2,
        inquiryId: id,
        inquiryStatus: mergedStatus,
        actorUserId: user?.userId ?? null,
      });
    }
    if (data.customerPhone !== undefined || data.customerPhone2 !== undefined) {
      await relinkSafeNumberRecords(prisma, {
        tenantId,
        operatingCompanyId: updated.operatingCompanyId,
        customerPhone: updated.customerPhone,
        customerPhone2: updated.customerPhone2,
        actorUserId: user?.userId ?? null,
        excludeInquiryId: id,
      });
    }
  } catch (e) {
    console.error('[inquiry-patch] followup close / phone relink failed', e instanceof Error ? e.message : e);
  }
  const inquiryJson = await attachDbListingMetaToInquiry(
    tenantId,
    await attachMarketplaceHandoffBuyerMetaToInquiry(
      tenantId,
      await attachTenantShareMetaToInquiry(tenantId, patched),
    ),
  );
  let customerChangeNotice = null;
  if (createdChangeLogId) {
    try {
      customerChangeNotice = await loadCustomerChangeNotice({
        user,
        viewerTenantId: tenantId,
        inquiryId: id,
        changeLogId: createdChangeLogId,
        lines,
        schedule: { date: updated.preferredDate, timeSlot: updated.preferredTime },
      });
    } catch (e) {
      console.error('[customer-change-notice]', e instanceof Error ? e.message : e);
    }
  }
  res.json({ ...inquiryJson, customerChangeNotice });
});

router.post('/:id/customer-change-alimtalk', async (req, res) => {
  const user = (req as unknown as { user: AuthPayload }).user;
  const tenantId = getTenantIdFromAuth(user);
  if (!tenantId) {
    res.status(403).json({ error: '테넌트 업무 세션이 필요합니다.' });
    return;
  }
  const { id } = req.params as { id: string };
  const changeLogId = String((req.body as { changeLogId?: unknown })?.changeLogId ?? '').trim();
  if (!changeLogId) {
    res.status(400).json({ error: '변경 이력을 지정해 주세요.' });
    return;
  }
  try {
    const result = await sendCustomerChangeAlimtalk({
      user,
      viewerTenantId: tenantId,
      inquiryId: id,
      changeLogId,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ ok: true, message: result.message });
  } catch (e) {
    console.error('[customer-change-alimtalk]', e instanceof Error ? e.message : e);
    res.status(500).json({ error: '변경 알림톡을 보내지 못했습니다.' });
  }
});

const CREATE_STATUSES = CREATE_INQUIRY_STATUSES;

router.post('/', requireStaffPermission('inquiry.create'), async (req, res) => {
  const body = req.body as Record<string, unknown>;
  const user = (req as unknown as { user: AuthPayload }).user;
  const tenantId = getTenantIdFromAuth(user);
  if (!tenantId) {
    res.status(403).json({ error: '테넌트 업무 세션이 필요합니다.' });
    return;
  }
  try {
    const created = await createInquiryFromBody({
      tenantId,
      userId: user?.userId,
      userRole: user?.role as UserRole | undefined,
      body,
    });
    res.status(201).json(created);
  } catch (e) {
    const coinErr = mapTenantCoinError(e);
    if (coinErr) {
      res.status(coinErr.status).json({ error: coinErr.message });
      return;
    }
    if (e instanceof InquiryCreateError) {
      res.status(e.statusCode).json({ error: e.message });
      return;
    }
    throw e;
  }
});

export default router;

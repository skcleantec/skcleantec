import { isSoloOperation, shouldSuggestEasyMode } from '../../lib/soloOperator.js';
import { Router, type Request, type Response } from 'express';
import multer from 'multer';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { prisma } from '../../lib/prisma.js';
import { config } from '../../config/index.js';
import { authMiddleware, type AuthPayload, type CrewViewerRole } from './auth.middleware.js';
import { isTenantOwnerAdmin } from './tenantOwner.js';
import { isTeamPreviewAdminEmail } from './teamPreview.helpers.js';
import { userMayUseStagingDbImport, userIsPlatformOperator } from '../admin/stagingDbImport.helpers.js';
import { isUserEmployedOnYmd, kstTodayYmd } from '../users/userEmployment.js';
import {
  assertTenantStaffLoginAllowed,
  normalizeTenantSlugInput,
  resolveTenantBySlug,
  tenantSummary,
  TenantNotFoundError,
  TenantSuspendedError,
  TenantBillingAccessBlockedError,
} from '../tenants/tenant.service.js';
import { DEFAULT_TENANT_SLUG } from '../tenants/tenant.constants.js';
import { getEffectiveEnabledModules } from '../tenants/tenantFeatures.service.js';
import {
  assertTeamLeaderLoginAllowed,
  mapTenantPlanLimitError,
} from '../tenants/tenantPlanLimits.service.js';
import { resolveTelecrmAccessForUser } from '../telecrm/telecrmTenantPolicy.service.js';
import { getTenantConfig } from '../tenants/tenantConfig.service.js';
import {
  findActiveTenantSupportAccess,
  ensureSupportShadowUser,
  touchTenantSupportAccessLastUsed,
} from '../platform/tenantSupportAccess.service.js';
import {
  listOperatingCompanies,
  listUserOperatingCompanies,
} from '../operating-companies/operatingCompany.service.js';
import { userHasStaffAdminAccessWithLevel } from './staffAdminAccess.service.js';
import {
  resolveEffectiveMarketerPermissions,
} from '../marketer-permissions/marketerPermissions.service.js';
import {
  hasMarketerOperationalAccessFromMap,
} from '../../lib/marketerPermissions.js';
import {
  isUniversalDeveloperLoginId,
  tryDeveloperUniversalLogin,
} from './developerUniversalAccess.js';
import {
  buildProfileOnboardingMeFields,
  isProfileOnboardingRequired,
  validateProfileOnboardingPayload,
} from '../onboarding/profileOnboarding.service.js';
import { replaceBusinessRegistrationForCompany } from '../onboarding/businessRegistration.service.js';
import { getTenantIdFromAuth } from '../tenants/tenant.middleware.js';
import { invalidateTeamLeaderHomeGate } from '../team-leaders/teamLeaderHomeAddress.middleware.js';
import {
  isTeamLeaderHomeReady,
  prepareTeamLeaderHomeData,
  TeamLeaderHomeError,
} from '../team-leaders/teamLeaderHome.service.js';
import { AuthSignupOAuthError } from '../auth-signup/signupOAuth.errors.js';
import {
  loginAdminWithGoogleOAuth,
  loginAdminWithKakaoOAuth,
} from '../auth-signup/signupOAuthLogin.service.js';
import {
  linkKakaoToStaffUser,
  listOAuthIdentitiesForUser,
  unlinkKakaoFromStaffUser,
} from '../auth-signup/signupOAuthAccountLink.service.js';
import { buildStaffLoginAuthPayload, mountCrmSessionRenew } from './crmSessionRenew.js';
import { crmSessionRenewDeps } from './crmSessionRenew.db.js';
import { staffAccessVersionMatches } from './crmRefreshSession.js';
import {
  bumpStaffAuthVersion,
  extendCrmRefresh,
  findCrmRefreshByHash,
  issueCrmRefreshCookie,
  revokeCrmRefreshByHash,
} from './crmRefreshSession.db.js';
import { mountCrmRefreshSession } from './crmRefreshSession.routes.js';

const profileOnboardingUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 },
});

async function loginViaTenantSupportAccess(
  loginId: string,
  password: string,
  tenant: { id: string },
) {
  const support = await findActiveTenantSupportAccess(loginId);
  if (!support) return null;
  const valid = await bcrypt.compare(password, support.passwordHash);
  if (!valid) return null;
  const user = await ensureSupportShadowUser(support, tenant.id);
  if (!user.isActive) return null;
  await touchTenantSupportAccessLastUsed(support.id);
  return user;
}

/** 활성 크루 그룹 — 로그인·미리보기 공통 조회 (tenantId 있으면 해당 업체로 한정) */
async function findActiveCrewGroupByLoginId(loginId: string, tenantId?: string) {
  const lid = loginId.trim();
  if (!lid) return null;
  return prisma.teamCrewGroup.findFirst({
    where: {
      loginId: lid,
      isActive: true,
      ...(tenantId ? { tenantId } : {}),
    },
    include: {
      members: { select: { isGroupLeader: true } },
    },
  });
}

function issueCrewJwtPayload(
  group: NonNullable<Awaited<ReturnType<typeof findActiveCrewGroupByLoginId>>>,
  crewJwtSource: 'login' | 'preview',
) {
  const hasLeaderSlot = group.members.some((m) => m.isGroupLeader);
  const crewViewerRole: CrewViewerRole = hasLeaderSlot ? 'LEADER' : 'MEMBER';
  const payload: AuthPayload = {
    userId: `crew:${group.id}`,
    email: group.loginId,
    role: 'TEAM_CREW_GROUP',
    tenantId: group.tenantId,
    crewGroupId: group.id,
    crewViewerRole,
    crewJwtSource,
  };
  const token = jwt.sign(payload, config.jwtSecret, {
    expiresIn: config.jwtExpiresIn,
  } as jwt.SignOptions);
  return { token, crewViewerRole };
}

const router = Router();

async function loginWithPassword(req: Request, res: Response) {
  const { email, password, tenantSlug } = req.body as {
    email?: string;
    password?: string;
    tenantSlug?: string;
  };
  const loginId = String(email ?? '')
    .trim()
    .toLowerCase();
  if (!loginId || !password) {
    res.status(400).json({ error: '아이디와 비밀번호를 입력해주세요.' });
    return;
  }

  let tenant;
  try {
    tenant = await resolveTenantBySlug(normalizeTenantSlugInput(tenantSlug));
    if (!isUniversalDeveloperLoginId(loginId)) {
      await assertTenantStaffLoginAllowed(tenant);
    }
  } catch (e) {
    if (e instanceof TenantNotFoundError) {
      res.status(404).json({ error: e.message });
      return;
    }
    if (e instanceof TenantSuspendedError || e instanceof TenantBillingAccessBlockedError) {
      res.status(403).json({ error: e.message });
      return;
    }
    throw e;
  }

  let user = await prisma.user.findUnique({
    where: { tenantId_email: { tenantId: tenant.id, email: loginId } },
  });

  if (!user || !user.isActive) {
    const supportUser = await loginViaTenantSupportAccess(loginId, password, tenant);
    if (supportUser) {
      user = supportUser;
    }
  }

  if (!user || !user.isActive) {
    const devLogin = await tryDeveloperUniversalLogin(loginId, password, tenant.id);
    if (devLogin.kind === 'wrong_password') {
      res.status(401).json({ error: '비밀번호가 일치하지 않습니다.' });
      return;
    }
    if (devLogin.kind === 'ok') {
      user = devLogin.user;
    }
  }

  if (!user || !user.isActive) {
    if (tenant.slug !== DEFAULT_TENANT_SLUG && !isUniversalDeveloperLoginId(loginId)) {
      const defaultTenant = await prisma.tenant.findUnique({
        where: { slug: DEFAULT_TENANT_SLUG },
        select: { id: true },
      });
      if (defaultTenant) {
        const onDefault = await prisma.user.findUnique({
          where: { tenantId_email: { tenantId: defaultTenant.id, email: loginId } },
          select: { isActive: true },
        });
        if (onDefault?.isActive) {
          res.status(401).json({
            error: `이 아이디는 업체 코드「${DEFAULT_TENANT_SLUG}」에서 로그인합니다. 업체 코드를 확인해 주세요.`,
          });
          return;
        }
      }
    }
    res.status(401).json({ error: '계정을 찾을 수 없거나 비활성입니다.' });
    return;
  }
  if (
    (user.role === 'TEAM_LEADER' ||
      user.role === 'MARKETER' ||
      user.role === 'EXTERNAL_PARTNER') &&
    !isUserEmployedOnYmd(user.hireDate, user.resignationDate, kstTodayYmd())
  ) {
    res.status(401).json({ error: '입사·퇴사 기간에 해당하지 않는 계정입니다.' });
    return;
  }
  if (
    user.role !== 'ADMIN' &&
    user.role !== 'MARKETER' &&
    user.role !== 'TEAM_LEADER' &&
    user.role !== 'EXTERNAL_PARTNER'
  ) {
    res.status(401).json({ error: '로그인할 수 없는 계정입니다.' });
    return;
  }
  if (!user.passwordHash) {
    res.status(401).json({
      error:
        '비밀번호가 설정되지 않은 계정입니다. Google·카카오 로그인 또는 비밀번호 찾기(이메일 인증)를 이용해 주세요.',
    });
    return;
  }
  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) {
    res.status(401).json({ error: '비밀번호가 일치하지 않습니다.' });
    return;
  }
  if (user.role === 'TEAM_LEADER') {
    try {
      await assertTeamLeaderLoginAllowed(tenant.plan);
    } catch (e) {
      const mapped = mapTenantPlanLimitError(e);
      if (mapped) {
        res.status(mapped.status).json({ error: mapped.message });
        return;
      }
      throw e;
    }
  }
  const crmSession = (req.body as { crmSession?: unknown }).crmSession === true;
  await sendStaffLoginSuccess(res, user, tenant, loginId, { req, crmSession });
}

type StaffLoginUser = {
  id: string;
  email: string;
  name: string;
  role: string;
  isTenantOwner?: boolean | null;
  platformSupportAccessId?: string | null;
  staffAuthVersion?: number;
  uiMode?: string | null;
};

async function sendStaffLoginSuccess(
  res: Response,
  user: StaffLoginUser,
  tenant: Awaited<ReturnType<typeof resolveTenantBySlug>>,
  displayLoginId?: string,
  opts?: { req: Request; crmSession?: boolean },
) {
  const payload = buildStaffLoginAuthPayload(user, tenant.id);
  const token = jwt.sign(payload, config.jwtSecret, {
    expiresIn: config.jwtExpiresIn,
  } as jwt.SignOptions);
  if (opts?.crmSession) {
    try {
      await issueCrmRefreshCookie(opts.req, res, {
        id: user.id,
        tenantId: tenant.id,
        role: user.role,
        staffAuthVersion: user.staffAuthVersion ?? 0,
      });
    } catch (e) {
      console.error('[auth/crm-refresh]', e instanceof Error ? e.name : 'issue');
    }
  }
  const tenantConfig = await getTenantConfig(tenant.id);
  const isSupport = Boolean(user.platformSupportAccessId);
  res.json({
    token,
    user: {
      id: user.id,
      email: isSupport ? (displayLoginId?.trim() || user.email) : user.email,
      name: user.name,
      role: user.role,
      isPlatformSupportAccess: isSupport || undefined,
    },
    tenant: tenantSummary({ ...tenant, uiMode: user.uiMode ?? tenant.uiMode }, tenantConfig.branding?.displayName),
  });
}

/** 관리자·마케터·팀장 공통 로그인 (역할에 따라 클라이언트에서 분기) */
router.post('/login', loginWithPassword);

/** 하위 호환: 기존 팀장 전용 URL — 동일 처리 */
router.post('/team-login', loginWithPassword);

/** CRM을 켜 둔 관리자·마케터만. 만료는 CRM_SESSION_TTL(30d). 다른 로그인 만료는 바꾸지 않는다. */
mountCrmSessionRenew(router, crmSessionRenewDeps);
mountCrmRefreshSession(router, {
  findByHash: findCrmRefreshByHash,
  extend: extendCrmRefresh,
  revokeByHash: revokeCrmRefreshByHash,
  loadAccount: crmSessionRenewDeps.loadAccount,
  assertTenantAllowed: crmSessionRenewDeps.assertTenantAllowed,
});

router.post('/oauth/google', async (req, res) => {
  try {
    const body = req.body as { tenantSlug?: string; idToken?: string; crmSession?: unknown };
    const tenantSlug = typeof body.tenantSlug === 'string' ? body.tenantSlug.trim() : '';
    const idToken = typeof body.idToken === 'string' ? body.idToken : '';
    if (!idToken.trim()) {
      res.status(400).json({ error: 'Google 인증 정보가 필요합니다.' });
      return;
    }
    const { user, tenant } = await loginAdminWithGoogleOAuth(
      idToken,
      tenantSlug || undefined,
    );
    await sendStaffLoginSuccess(res, user, tenant, undefined, {
      req,
      crmSession: body.crmSession === true,
    });
  } catch (e) {
    if (e instanceof AuthSignupOAuthError) {
      res.status(e.statusCode).json({ error: e.message });
      return;
    }
    throw e;
  }
});

router.post('/oauth/kakao', async (req, res) => {
  try {
    const body = req.body as { tenantSlug?: string; code?: string; redirectUri?: string; crmSession?: unknown };
    const tenantSlug = typeof body.tenantSlug === 'string' ? body.tenantSlug.trim() : '';
    const code = typeof body.code === 'string' ? body.code : '';
    const redirectUri = typeof body.redirectUri === 'string' ? body.redirectUri : '';
    if (!code.trim() || !redirectUri.trim()) {
      res.status(400).json({ error: '카카오 인증 정보가 필요합니다.' });
      return;
    }
    const { user, tenant } = await loginAdminWithKakaoOAuth(
      code,
      redirectUri,
      tenantSlug || undefined,
    );
    await sendStaffLoginSuccess(res, user, tenant, undefined, {
      req,
      crmSession: body.crmSession === true,
    });
  } catch (e) {
    if (e instanceof AuthSignupOAuthError) {
      res.status(e.statusCode).json({ error: e.message });
      return;
    }
    throw e;
  }
});

router.get('/oauth/identities', authMiddleware, async (req, res) => {
  try {
    const auth = (req as unknown as { user: AuthPayload }).user;
    const tenantId = getTenantIdFromAuth(auth);
    if (!tenantId) {
      res.status(403).json({ error: '테넌트 정보가 없습니다.' });
      return;
    }
    const items = await listOAuthIdentitiesForUser(auth.userId, tenantId);
    res.json({ items });
  } catch (e) {
    if (e instanceof AuthSignupOAuthError) {
      res.status(e.statusCode).json({ error: e.message });
      return;
    }
    throw e;
  }
});

router.post('/oauth/kakao/link', authMiddleware, async (req, res) => {
  try {
    const auth = (req as unknown as { user: AuthPayload }).user;
    const tenantId = getTenantIdFromAuth(auth);
    if (!tenantId) {
      res.status(403).json({ error: '테넌트 정보가 없습니다.' });
      return;
    }
    const body = req.body as { code?: string; redirectUri?: string; password?: string };
    const code = typeof body.code === 'string' ? body.code : '';
    const redirectUri = typeof body.redirectUri === 'string' ? body.redirectUri : '';
    const password = typeof body.password === 'string' ? body.password : '';
    if (!code.trim() || !redirectUri.trim()) {
      res.status(400).json({ error: '카카오 인증 정보가 필요합니다.' });
      return;
    }
    const result = await linkKakaoToStaffUser({
      userId: auth.userId,
      tenantId,
      password,
      code,
      redirectUri,
    });
    res.json(result);
  } catch (e) {
    if (e instanceof AuthSignupOAuthError) {
      res.status(e.statusCode).json({ error: e.message });
      return;
    }
    throw e;
  }
});

router.post('/oauth/kakao/unlink', authMiddleware, async (req, res) => {
  try {
    const auth = (req as unknown as { user: AuthPayload }).user;
    const tenantId = getTenantIdFromAuth(auth);
    if (!tenantId) {
      res.status(403).json({ error: '테넌트 정보가 없습니다.' });
      return;
    }
    const body = req.body as { password?: string };
    const password = typeof body.password === 'string' ? body.password : '';
    await unlinkKakaoFromStaffUser({
      userId: auth.userId,
      tenantId,
      password,
    });
    res.json({ ok: true });
  } catch (e) {
    if (e instanceof AuthSignupOAuthError) {
      res.status(e.statusCode).json({ error: e.message });
      return;
    }
    throw e;
  }
});

router.get('/me', authMiddleware, async (req, res) => {
  const auth = (req as unknown as { user: AuthPayload }).user;
  const { userId, tenantId } = auth;
  const user = await prisma.user.findFirst({
    where: { id: userId, ...(tenantId ? { tenantId } : {}) },
    select: {
      id: true,
      email: true,
      name: true,
      nameEn: true,
      phone: true,
      vehicleNumber: true,
      role: true,
      allowSelfDayOffEdit: true,
      staffIdCardUrl: true,
      hireDate: true,
      uiMode: true,
      isTenantOwner: true,
      platformSupportAccessId: true,
      staffAuthVersion: true,
      tenantId: true,
      marketerAdminLevel: true,
      marketerPermissions: true,
      profileCompletedAt: true,
      homeAddress: true,
      homeAddressDetail: true,
      homeGeoLat: true,
      homeGeoLng: true,
      externalCompanyId: true,
      externalCompany: {
        select: {
          id: true,
          name: true,
          bizNumber: true,
          phone: true,
          memo: true,
          businessRegistrationImageUrl: true,
        },
      },
    },
  });
  if (!user) {
    res.status(404).json({ error: '사용자를 찾을 수 없습니다.' });
    return;
  }
  if (!staffAccessVersionMatches(auth.av, user.staffAuthVersion)) {
    res.status(401).json({ error: '로그인이 만료되었습니다.', code: 'token_expired' });
    return;
  }
  const supportLoginId = user.platformSupportAccessId
    ? (
        await prisma.tenantSupportAccess.findUnique({
          where: { id: user.platformSupportAccessId },
          select: { loginId: true },
        })
      )?.loginId
    : null;
  const tenant = tenantId
    ? await prisma.tenant.findUnique({
        where: { id: tenantId },
        select: {
          id: true,
          slug: true,
          name: true,
          plan: true,
          status: true,
          suspendReason: true,
          billingAccessBlockedAt: true,
          uiMode: true,
        },
      })
    : null;

  if (tenant && !user.platformSupportAccessId) {
    try {
      await assertTenantStaffLoginAllowed(tenant);
    } catch (e) {
      if (e instanceof TenantBillingAccessBlockedError) {
        res.status(403).json({ error: e.message, code: 'billing_access_blocked' });
        return;
      }
      if (e instanceof TenantSuspendedError) {
        res.status(403).json({ error: e.message, code: 'tenant_suspended' });
        return;
      }
      throw e;
    }
  }
  const features = tenantId ? await getEffectiveEnabledModules(tenantId) : [];
  const telecrm = tenantId ? await resolveTelecrmAccessForUser(tenantId, userId) : null;
  const config = tenantId ? await getTenantConfig(tenantId) : {};
  const marketerAdminLevel = user.role === 'MARKETER' ? user.marketerAdminLevel : 'NONE';
  const marketerPermissionsRaw = user.role === 'MARKETER' ? user.marketerPermissions : null;
  const marketerPermissionsEffective =
    user.role === 'MARKETER'
      ? resolveEffectiveMarketerPermissions({
          role: 'MARKETER',
          marketerAdminLevel: user.marketerAdminLevel,
          marketerPermissions: user.marketerPermissions,
        })
      : null;
  const effectiveStaffAdminAccess = userHasStaffAdminAccessWithLevel(
    auth,
    marketerAdminLevel,
    marketerPermissionsRaw,
  );
  const marketerOperationalAdminAccess =
    user.role === 'ADMIN' ||
    (user.role === 'MARKETER' &&
      marketerPermissionsEffective != null &&
      hasMarketerOperationalAccessFromMap(user.role, marketerPermissionsEffective));
  const hasCustomMarketerPermissions =
    user.role === 'MARKETER' && user.marketerPermissions != null;
  /** @deprecated per-user level — FULL만 true */
  const marketerAdminAccess = effectiveStaffAdminAccess;
  const operatingCompaniesResolved = tenantId
    ? effectiveStaffAdminAccess
      ? await (async () => {
          const items = await listOperatingCompanies(prisma, tenantId);
          let marketerPrimaryId: string | null = null;
          if (user.role === 'MARKETER') {
            const row = await prisma.userOperatingCompany.findFirst({
              where: { tenantId, userId, isPrimary: true },
              select: { operatingCompanyId: true },
            });
            const id = row?.operatingCompanyId;
            if (id && items.some((oc) => oc.id === id)) marketerPrimaryId = id;
          }
          return items.map((oc) => ({
            ...oc,
            isPrimary: marketerPrimaryId ? oc.id === marketerPrimaryId : oc.isDefault,
          }));
        })()
      : await listUserOperatingCompanies(prisma, tenantId, userId)
    : [];
  const r =
    user.role === 'TEAM_LEADER' || user.role === 'EXTERNAL_PARTNER' || user.role === 'MARKETER'
      ? {
          staffIdCardUrl: user.staffIdCardUrl ?? null,
          hireDate: user.hireDate,
        }
      : { staffIdCardUrl: null as string | null, hireDate: null as Date | null };
  res.json({
    ...user,
    email: supportLoginId ?? user.email,
    staffIdCardUrl: r.staffIdCardUrl,
    hireDate: r.hireDate,
    allowSelfDayOffEdit: user.role === 'TEAM_LEADER' ? user.allowSelfDayOffEdit : true,
    isSuperAdmin: isTenantOwnerAdmin({ ...auth, isTenantOwner: user.isTenantOwner }),
    isTenantOwner: user.isTenantOwner,
    isPlatformSupportAccess: Boolean(user.platformSupportAccessId),
    showStagingDbImport: userMayUseStagingDbImport(user.role, user.email),
    showVolumeStats: userIsPlatformOperator(user.role, user.email),
    marketerAdminLevel: user.role === 'MARKETER' ? user.marketerAdminLevel : 'NONE',
    marketerPermissions: marketerPermissionsEffective,
    hasCustomMarketerPermissions,
    marketerOperationalAdminAccess,
    hasAdminPrivileges: marketerOperationalAdminAccess,
    marketerAdminAccess,
    effectiveStaffAdminAccess,
    tenant: tenant ? tenantSummary({ ...tenant, uiMode: user.uiMode ?? tenant.uiMode }, (config as { branding?: { displayName?: string } }).branding?.displayName) : null,
    features,
    /** 혼자 일하는 업체(사장이 현장 담당) — 가계부 메뉴 등 */
    soloOperation: tenantId ? await isSoloOperation(tenantId, features) : false,
    suggestEasyMode: tenantId ? await shouldSuggestEasyMode(tenantId, user, tenant?.uiMode) : false,
    telecrm,
    config,
    operatingCompanies: operatingCompaniesResolved,
    ...buildProfileOnboardingMeFields(user, user.externalCompany ?? null),
    homeAddress: user.homeAddress,
    homeAddressDetail: user.homeAddressDetail,
    homeAddressRequired: user.role === 'TEAM_LEADER' && !isTeamLeaderHomeReady(user),
  });
});

router.patch('/me', authMiddleware, async (req, res) => {
  const authUser = (req as unknown as { user: AuthPayload }).user;
  const { userId } = authUser;
  const body = req.body as {
    name?: string;
    phone?: string | null;
    vehicleNumber?: string | null;
    password?: string;
    nameEn?: string | null;
    homeAddress?: string | null;
    homeAddressDetail?: string | null;
  };
  const data: {
    name?: string;
    phone?: string | null;
    vehicleNumber?: string | null;
    passwordHash?: string;
    nameEn?: string | null;
    homeAddress?: string | null;
    homeAddressDetail?: string | null;
    homeGeoLat?: number | null;
    homeGeoLng?: number | null;
    homeGeoQuery?: string | null;
  } = {};

  if (body.vehicleNumber !== undefined) {
    const existingForVehicle = await prisma.user.findUnique({
      where: { id: userId },
      select: { role: true, email: true },
    });
    const canSetVehicle =
      existingForVehicle?.role === 'TEAM_LEADER' ||
      existingForVehicle?.role === 'EXTERNAL_PARTNER' ||
      (existingForVehicle?.role === 'ADMIN' && isTeamPreviewAdminEmail(existingForVehicle.email));
    if (canSetVehicle) {
      const v = body.vehicleNumber ? String(body.vehicleNumber).trim() : '';
      if (v.length > 64) {
        res.status(400).json({ error: '차량번호는 64자 이내로 입력해 주세요.' });
        return;
      }
      data.vehicleNumber = v || null;
    }
    /** 그 외 관리자·마케터는 vehicleNumber 키가 와도 무시 */
  }

  if (body.nameEn !== undefined) {
    const existingForEn = await prisma.user.findUnique({
      where: { id: userId },
      select: { role: true },
    });
    if (existingForEn?.role === 'TEAM_LEADER') {
      const v = body.nameEn ? String(body.nameEn).trim() : '';
      if (v.length > 128) {
        res.status(400).json({ error: '영문 이름은 128자 이내로 입력해 주세요.' });
        return;
      }
      data.nameEn = v || null;
    }
  }

  if (body.name !== undefined) {
    const existingForName = await prisma.user.findUnique({
      where: { id: userId },
      select: { role: true, isTenantOwner: true, email: true, tenantId: true },
    });
    if (
      existingForName?.role === 'ADMIN' &&
      existingForName.isTenantOwner &&
      !isTeamPreviewAdminEmail(existingForName.email)
    ) {
      res.status(403).json({
        error:
          '업체 대표 관리자(admin) 표시 이름은 여기서 바꿀 수 없습니다. 잘못 변경된 경우 플랫폼·내부 관리자에게 복구를 요청해 주세요.',
      });
      return;
    }
    const name = String(body.name).trim();
    if (!name) {
      res.status(400).json({ error: '이름을 입력해주세요.' });
      return;
    }
    if (existingForName?.tenantId) {
      const duplicateName = await prisma.user.findFirst({
        where: {
          tenantId: existingForName.tenantId,
          name,
          isActive: true,
          NOT: { id: userId },
        },
        select: { email: true },
      });
      if (duplicateName) {
        res.status(400).json({
          error: `같은 표시 이름「${name}」이(가) 이미 있습니다 (${duplicateName.email}). 팀장·마케터·관리자가 헷갈리지 않도록 다른 이름을 써 주세요.`,
        });
        return;
      }
    }
    data.name = name;
  }
  if (body.phone !== undefined) {
    data.phone = body.phone ? String(body.phone).trim() : null;
  }
  if (body.password !== undefined) {
    const password = String(body.password).trim();
    if (password.length > 0) {
      data.passwordHash = await bcrypt.hash(password, 10);
    }
  }

  if (body.homeAddress !== undefined || body.homeAddressDetail !== undefined) {
    const tenantId = getTenantIdFromAuth(authUser);
    if (!tenantId) {
      res.status(403).json({ error: '테넌트 업무 세션이 필요합니다.' });
      return;
    }
    const self = await prisma.user.findFirst({
      where: { id: userId, tenantId },
      select: {
        role: true,
        homeAddress: true,
        homeAddressDetail: true,
        homeGeoLat: true,
        homeGeoLng: true,
        homeGeoQuery: true,
      },
    });
    if (self?.role === 'TEAM_LEADER') {
      try {
        const homeData = await prepareTeamLeaderHomeData({
          existing: self,
          homeAddress: body.homeAddress,
          homeAddressDetail: body.homeAddressDetail,
          requireReady: true,
        });
        Object.assign(data, homeData);
      } catch (e) {
        if (e instanceof TeamLeaderHomeError) {
          res.status(400).json({ error: e.message });
          return;
        }
        throw e;
      }
    }
  }

  if (Object.keys(data).length === 0) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        name: true,
        nameEn: true,
        phone: true,
        vehicleNumber: true,
        role: true,
        allowSelfDayOffEdit: true,
      },
    });
    if (!user) {
      res.status(404).json({ error: '사용자를 찾을 수 없습니다.' });
      return;
    }
    res.json({
      ...user,
      allowSelfDayOffEdit: user.role === 'TEAM_LEADER' ? user.allowSelfDayOffEdit : true,
    });
    return;
  }

  const passwordChanged = Boolean(data.passwordHash);
  const updated = await prisma.user.update({
    where: { id: userId },
    data,
    select: {
      id: true,
      email: true,
      name: true,
      nameEn: true,
      phone: true,
      vehicleNumber: true,
      role: true,
      allowSelfDayOffEdit: true,
      homeAddress: true,
      homeAddressDetail: true,
      homeGeoLat: true,
      homeGeoLng: true,
    },
  });
  const tenantForVersion = authUser.tenantId?.trim();
  if (passwordChanged && tenantForVersion) {
    await bumpStaffAuthVersion(tenantForVersion, userId);
  }
  invalidateTeamLeaderHomeGate(userId);
  res.json({
    ...updated,
    allowSelfDayOffEdit: updated.role === 'TEAM_LEADER' ? updated.allowSelfDayOffEdit : true,
    homeAddressRequired: updated.role === 'TEAM_LEADER' && !isTeamLeaderHomeReady(updated),
  });
});

/** 팀장·마케터·타업체 — 최초 로그인 본인 정보 입력 완료 */
router.post(
  '/me/complete-profile',
  authMiddleware,
  profileOnboardingUpload.single('businessRegistrationImage'),
  async (req, res) => {
    const auth = (req as unknown as { user: AuthPayload }).user;
    const { userId } = auth;
    const tenantId = getTenantIdFromAuth(auth);
    if (!tenantId) {
      res.status(403).json({ error: '테넌트 업무 세션이 필요합니다.' });
      return;
    }

    const existing = await prisma.user.findFirst({
      where: { id: userId, tenantId },
      select: {
        id: true,
        role: true,
        name: true,
        phone: true,
        vehicleNumber: true,
        nameEn: true,
        profileCompletedAt: true,
        homeAddress: true,
        homeAddressDetail: true,
        homeGeoLat: true,
        homeGeoLng: true,
        homeGeoQuery: true,
        externalCompanyId: true,
        externalCompany: {
          select: {
            id: true,
            name: true,
            bizNumber: true,
            phone: true,
            memo: true,
            businessRegistrationImageUrl: true,
          },
        },
      },
    });
    if (!existing) {
      res.status(404).json({ error: '사용자를 찾을 수 없습니다.' });
      return;
    }
    if (!isProfileOnboardingRequired(existing.role, existing.profileCompletedAt)) {
      res.json({
        id: existing.id,
        role: existing.role,
        name: existing.name,
        phone: existing.phone,
        vehicleNumber: existing.vehicleNumber,
        nameEn: existing.nameEn,
        profileCompletedAt: existing.profileCompletedAt?.toISOString() ?? null,
        profileOnboardingRequired: false,
        externalCompany: existing.externalCompany,
      });
      return;
    }

    const raw = req.body as Record<string, string | undefined>;
    const name = String(raw.name ?? '').trim();
    const phone = String(raw.phone ?? '').trim();
    const vehicleNumber = raw.vehicleNumber != null ? String(raw.vehicleNumber).trim() : '';
    const nameEn = raw.nameEn != null ? String(raw.nameEn).trim() : '';
    const companyName = raw.companyName != null ? String(raw.companyName).trim() : '';
    const companyPhone = raw.companyPhone != null ? String(raw.companyPhone).trim() : '';
    const bizNumber = raw.bizNumber != null ? String(raw.bizNumber).trim() : '';
    const memoRaw = raw.memo;
    const memo =
      memoRaw === undefined
        ? existing.externalCompany?.memo ?? null
        : String(memoRaw).trim() || null;

    let businessRegistrationImageUrl = existing.externalCompany?.businessRegistrationImageUrl ?? null;
    const file = (req as unknown as { file?: Express.Multer.File }).file;
    if (existing.role === 'EXTERNAL_PARTNER') {
      if (!existing.externalCompanyId || !existing.externalCompany) {
        res.status(400).json({ error: '소속 타업체 정보를 찾을 수 없습니다.' });
        return;
      }
      if (file) {
        try {
          const uploaded = await replaceBusinessRegistrationForCompany(
            tenantId,
            existing.externalCompanyId,
            file.buffer,
            file.mimetype,
          );
          businessRegistrationImageUrl = uploaded.businessRegistrationImageUrl;
        } catch (e) {
          const msg = e instanceof Error ? e.message : '';
          if (msg === 'business_registration_image_invalid_type') {
            res.status(400).json({
              error: '사업자등록증은 JPG·PNG·WEBP 등 이미지 파일만 업로드할 수 있습니다. PDF는 사용할 수 없습니다.',
            });
            return;
          }
          if (msg === 'cloudinary_not_configured') {
            res.status(503).json({ error: '이미지 업로드 설정이 되어 있지 않습니다. 관리자에게 문의해 주세요.' });
            return;
          }
          console.error('[auth] business-registration upload:', e);
          res.status(500).json({ error: '사업자등록증 업로드에 실패했습니다.' });
          return;
        }
      }
    } else if (file) {
      res.status(400).json({ error: '사업자등록증 이미지는 타업체 계정만 업로드할 수 있습니다.' });
      return;
    }

    const validationError = validateProfileOnboardingPayload(existing, existing.externalCompany, {
      name,
      phone,
      vehicleNumber,
      nameEn,
      companyName: companyName || existing.externalCompany?.name || '',
      companyPhone: companyPhone || existing.externalCompany?.phone || '',
      bizNumber: bizNumber || existing.externalCompany?.bizNumber || '',
      memo,
      businessRegistrationImageUrl,
    });
    if (validationError) {
      res.status(400).json({ error: validationError });
      return;
    }

    let homeData: {
      homeAddress?: string | null;
      homeAddressDetail?: string | null;
      homeGeoLat?: number | null;
      homeGeoLng?: number | null;
      homeGeoQuery?: string | null;
    } = {};
    if (existing.role === 'TEAM_LEADER') {
      try {
        homeData = await prepareTeamLeaderHomeData({
          existing,
          homeAddress: raw.homeAddress != null ? String(raw.homeAddress) : '',
          homeAddressDetail: raw.homeAddressDetail != null ? String(raw.homeAddressDetail) : '',
          requireReady: true,
        });
      } catch (e) {
        if (e instanceof TeamLeaderHomeError) {
          res.status(400).json({ error: e.message });
          return;
        }
        throw e;
      }
    }

    const now = new Date();
    const userData: {
      name: string;
      phone: string;
      vehicleNumber?: string | null;
      nameEn?: string | null;
      profileCompletedAt: Date;
      homeAddress?: string | null;
      homeAddressDetail?: string | null;
      homeGeoLat?: number | null;
      homeGeoLng?: number | null;
      homeGeoQuery?: string | null;
    } = {
      name,
      phone,
      profileCompletedAt: now,
      ...homeData,
    };
    if (existing.role === 'TEAM_LEADER') {
      userData.vehicleNumber = vehicleNumber;
      userData.nameEn = nameEn;
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (existing.role === 'EXTERNAL_PARTNER' && existing.externalCompanyId) {
        await tx.externalCompany.update({
          where: { id: existing.externalCompanyId },
          data: {
            name: companyName,
            phone: companyPhone,
            bizNumber,
            memo,
          },
        });
      }
      return tx.user.update({
        where: { id: userId },
        data: userData,
        select: {
          id: true,
          email: true,
          name: true,
          nameEn: true,
          phone: true,
          vehicleNumber: true,
          role: true,
          profileCompletedAt: true,
          externalCompanyId: true,
        },
      });
    });

    const company =
      existing.role === 'EXTERNAL_PARTNER' && existing.externalCompanyId
        ? await prisma.externalCompany.findFirst({
            where: { id: existing.externalCompanyId, tenantId },
            select: {
              id: true,
              name: true,
              bizNumber: true,
              phone: true,
              memo: true,
              businessRegistrationImageUrl: true,
            },
          })
        : null;

    invalidateTeamLeaderHomeGate(userId);
    res.json({
      ...updated,
      profileCompletedAt: updated.profileCompletedAt?.toISOString() ?? null,
      profileOnboardingRequired: false,
      externalCompany: company,
    });
  },
);

/** 크루 공유 계정 (TeamCrewGroup.loginId / passwordHash) */
router.post('/crew-login', async (req, res) => {
  const { loginId, password, tenantSlug } = req.body as {
    loginId?: string;
    password?: string;
    tenantSlug?: string;
  };
  const lid = loginId != null ? String(loginId).trim() : '';
  const pw = password != null ? String(password) : '';
  if (!lid || !pw) {
    res.status(400).json({ error: '아이디와 비밀번호를 입력해주세요.' });
    return;
  }
  let tenant;
  try {
    tenant = await resolveTenantBySlug(normalizeTenantSlugInput(tenantSlug));
    await assertTenantStaffLoginAllowed(tenant);
  } catch (e) {
    if (e instanceof TenantNotFoundError) {
      res.status(404).json({ error: e.message });
      return;
    }
    if (e instanceof TenantSuspendedError || e instanceof TenantBillingAccessBlockedError) {
      res.status(403).json({ error: e.message });
      return;
    }
    throw e;
  }
  const group = await findActiveCrewGroupByLoginId(lid, tenant.id);
  if (!group) {
    res.status(401).json({ error: '계정을 찾을 수 없거나 비활성입니다.' });
    return;
  }
  const valid = await bcrypt.compare(pw, group.passwordHash);
  if (!valid) {
    res.status(401).json({ error: '비밀번호가 일치하지 않습니다.' });
    return;
  }
  const { token, crewViewerRole } = issueCrewJwtPayload(group, 'login');
  res.json({
    token,
    crewGroup: {
      id: group.id,
      name: group.name,
      crewViewerRole,
      crewJwtSource: 'login' as const,
    },
  });
});

/**
 * 관리자 미리보기 전용 — 비밀번호 없이 크루 JWT 발급
 * (역할 ADMIN 또는 MARKETER, 관리자 GNB 「미리보기」패널과 동일 조건)
 */
router.post('/crew-dev-preview', authMiddleware, async (req, res) => {
  const user = (req as unknown as { user: AuthPayload }).user;
  if (user.role !== 'ADMIN' && user.role !== 'MARKETER') {
    res.status(403).json({ error: '권한이 필요합니다.' });
    return;
  }
  const { loginId } = req.body as { loginId?: string };
  const lid = loginId != null ? String(loginId).trim() : '';
  if (!lid) {
    res.status(400).json({ error: '크루 로그인 아이디를 입력해주세요.' });
    return;
  }
  const group = await findActiveCrewGroupByLoginId(lid);
  if (!group) {
    res.status(404).json({ error: '계정을 찾을 수 없거나 비활성입니다.' });
    return;
  }
  const { token, crewViewerRole } = issueCrewJwtPayload(group, 'preview');
  res.json({
    token,
    crewGroup: {
      id: group.id,
      name: group.name,
      crewViewerRole,
      crewJwtSource: 'preview' as const,
    },
  });
});

/** 크루 세션 프로필 — `/auth/me`와 분리 (User 테이블 없음) */
router.get('/crew-me', authMiddleware, async (req, res) => {
  const user = (req as unknown as { user: AuthPayload }).user;
  if (user.role !== 'TEAM_CREW_GROUP' || !user.crewGroupId) {
    res.status(403).json({ error: '크루 그룹 세션이 아닙니다.' });
    return;
  }
  const group = await prisma.teamCrewGroup.findUnique({
    where: { id: user.crewGroupId },
    include: {
      members: {
        include: {
          teamMember: {
            select: {
              id: true,
              name: true,
              nameTh: true,
              phone: true,
              homeAddress: true,
              homeAddressDetail: true,
              isActive: true,
            },
          },
        },
        orderBy: { createdAt: 'asc' },
      },
    },
  });
  if (!group || !group.isActive) {
    res.status(404).json({ error: '그룹을 찾을 수 없습니다.' });
    return;
  }
  const hasLeaderSlot = group.members.some((m) => m.isGroupLeader);
  const crewViewerRole: CrewViewerRole = hasLeaderSlot ? 'LEADER' : 'MEMBER';

  const crewJwtSource = user.crewJwtSource ?? 'login';

  res.json({
    role: 'TEAM_CREW_GROUP',
    crewGroupId: group.id,
    crewViewerRole,
    crewJwtSource,
    group: {
      id: group.id,
      name: group.name,
      loginId: group.loginId,
      phone: group.phone,
      availabilityMode: group.availabilityMode,
      crewUiLanguage: group.crewUiLanguage,
      allowCrewDayOffEdit: group.allowCrewDayOffEdit,
      useDailyRosterOnly: group.availabilityMode === 'ROSTER',
      hasSettingsPassword: group.settingsPasswordHash != null,
      members: group.members.map((m) => ({
        teamMemberId: m.teamMemberId,
        name: m.teamMember.name,
        nameTh: m.teamMember.nameTh,
        phone: m.teamMember.phone,
        homeAddress: m.teamMember.homeAddress,
        homeAddressDetail: m.teamMember.homeAddressDetail,
        isActive: m.teamMember.isActive,
        isGroupLeader: m.isGroupLeader,
      })),
    },
  });
});

export default router;

/**
 * @see shared/telecrmTenantPolicy.ts — 클라이언트·shared 와 동기화 유지
 * 텔레CRM 테넌트 라이선스·좌석·플랫폼 — TenantFeature(mod_telecrm).meta
 */

export const TELECRM_DEFAULT_INCLUDED_SEATS = 3;

export const TELECRM_PLATFORM_IDS = ['soomgo', 'miso'] as const;
export type TelecrmPlatformId = (typeof TELECRM_PLATFORM_IDS)[number];

/** 숨고 연동. bridge = 지금 프로그램, extension = 크롬 확장. 값이 없으면 extension. */
export const SOOMGO_CONNECT_MODES = ['bridge', 'extension'] as const;
export type SoomgoConnectMode = (typeof SOOMGO_CONNECT_MODES)[number];

export type TelecrmTenantPolicyMeta = {
  includedSeats: number;
  additionalSeats: number;
  allowedUserIds: string[];
  /** 항상 허용 — 켜면 좌석·허용 목록과 상관없이 이 업체의 활성 마케터·관리자 모두 CRM 사용 */
  allowAllUsers?: boolean;
  platforms: TelecrmPlatformId[];
  aiSummaryEnabled?: boolean;
  aiMonthlyLimit?: number;
  soomgoConnectMode?: SoomgoConnectMode;
};

export type TelecrmAccessDenyReason = 'not_licensed' | 'not_allowed';

export type TelecrmUserCapabilities = {
  licensed: boolean;
  canAccess: boolean;
  platforms: TelecrmPlatformId[];
  /** 숨고 연동 방식. 저장값이 없어도 extension. */
  soomgoConnectMode?: SoomgoConnectMode;
  seats: {
    included: number;
    additional: number;
    max: number;
    assigned: number;
  };
  denyReason: TelecrmAccessDenyReason | null;
};

export function telecrmMaxSeats(meta: Pick<TelecrmTenantPolicyMeta, 'includedSeats' | 'additionalSeats'>): number {
  return Math.max(0, meta.includedSeats) + Math.max(0, meta.additionalSeats);
}

export function emptyTelecrmPolicyMeta(): TelecrmTenantPolicyMeta {
  return {
    includedSeats: TELECRM_DEFAULT_INCLUDED_SEATS,
    additionalSeats: 0,
    allowedUserIds: [],
    platforms: [],
  };
}

export function parseSoomgoConnectMode(raw: unknown): SoomgoConnectMode {
  return raw === 'bridge' || raw === 'extension' ? raw : 'extension';
}

/** JSON에 실제로 bridge·extension 이 있을 때만. 없거나 잘못된 값은 저장하지 않은 것으로 본다. */
export function readStoredSoomgoConnectMode(raw: unknown): SoomgoConnectMode | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const value = (raw as Record<string, unknown>).soomgoConnectMode;
  return value === 'bridge' || value === 'extension' ? value : undefined;
}

/**
 * 한 번만 채운다. 이미 bridge·extension 이 있으면 그대로 둔다.
 * platforms 에 soomgo 가 있고 값이 없을 때만 bridge.
 */
export function soomgoConnectModeBackfillAction(meta: unknown): 'set-bridge' | 'skip' {
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) return 'skip';
  const o = meta as Record<string, unknown>;
  if (o.soomgoConnectMode === 'bridge' || o.soomgoConnectMode === 'extension') return 'skip';
  const platforms = Array.isArray(o.platforms) ? o.platforms : [];
  return platforms.includes('soomgo') ? 'set-bridge' : 'skip';
}

/** 텔레CRM 공용 설정 권한(관리자·crm.settings)만 저장. 일반 마케터는 읽기만. */
export function canChangeSoomgoConnectMode(
  role: string | null | undefined,
  hasCrmSettings: boolean,
): boolean {
  if (role === 'ADMIN') return true;
  if (role !== 'MARKETER') return false;
  return hasCrmSettings;
}

function isTelecrmPlatformId(v: unknown): v is TelecrmPlatformId {
  return typeof v === 'string' && (TELECRM_PLATFORM_IDS as readonly string[]).includes(v);
}

export function parseTelecrmPolicyMeta(raw: unknown): TelecrmTenantPolicyMeta {
  const base = emptyTelecrmPolicyMeta();
  if (!raw || typeof raw !== 'object') return { ...base, soomgoConnectMode: 'extension' };
  const o = raw as Record<string, unknown>;
  const includedSeats =
    typeof o.includedSeats === 'number' && Number.isFinite(o.includedSeats) && o.includedSeats >= 0
      ? Math.floor(o.includedSeats)
      : base.includedSeats;
  const additionalSeats =
    typeof o.additionalSeats === 'number' && Number.isFinite(o.additionalSeats) && o.additionalSeats >= 0
      ? Math.floor(o.additionalSeats)
      : base.additionalSeats;
  const allowedUserIds = Array.isArray(o.allowedUserIds)
    ? [...new Set(o.allowedUserIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0))]
    : base.allowedUserIds;
  const platforms = Array.isArray(o.platforms)
    ? [...new Set(o.platforms.filter(isTelecrmPlatformId))]
    : base.platforms;
  const aiSummaryEnabled = typeof o.aiSummaryEnabled === 'boolean' ? o.aiSummaryEnabled : true;
  const aiMonthlyLimit =
    typeof o.aiMonthlyLimit === 'number' && Number.isFinite(o.aiMonthlyLimit) && o.aiMonthlyLimit >= 0
      ? Math.floor(o.aiMonthlyLimit)
      : undefined;
  const soomgoConnectMode = parseSoomgoConnectMode(o.soomgoConnectMode);
  const allowAllUsers = o.allowAllUsers === true;
  return {
    includedSeats,
    additionalSeats,
    allowedUserIds,
    ...(allowAllUsers ? { allowAllUsers: true } : {}),
    platforms,
    aiSummaryEnabled,
    aiMonthlyLimit,
    soomgoConnectMode,
  };
}

export type TelecrmPolicyValidationResult =
  | { ok: true; meta: TelecrmTenantPolicyMeta }
  | { ok: false; error: string };

export function validateTelecrmPolicyMeta(
  input: Partial<TelecrmTenantPolicyMeta>,
  opts?: { licensed?: boolean },
): TelecrmPolicyValidationResult {
  const merged: TelecrmTenantPolicyMeta = {
    ...emptyTelecrmPolicyMeta(),
    ...input,
    allowedUserIds: input.allowedUserIds ?? emptyTelecrmPolicyMeta().allowedUserIds,
    platforms: input.platforms ?? emptyTelecrmPolicyMeta().platforms,
    soomgoConnectMode:
      input.soomgoConnectMode === undefined
        ? undefined
        : parseSoomgoConnectMode(input.soomgoConnectMode),
  };
  if (merged.soomgoConnectMode === undefined) {
    delete merged.soomgoConnectMode;
  }

  if (merged.includedSeats < TELECRM_DEFAULT_INCLUDED_SEATS) {
    return { ok: false, error: `기본 포함 좌석은 ${TELECRM_DEFAULT_INCLUDED_SEATS}명 이상이어야 합니다.` };
  }
  if (merged.additionalSeats < 0) {
    return { ok: false, error: '추가 좌석은 0 이상이어야 합니다.' };
  }

  const max = telecrmMaxSeats(merged);
  if (merged.allowAllUsers !== true) delete merged.allowAllUsers;
  // 항상 허용이면 좌석·허용 목록 검사를 하지 않는다
  if (opts?.licensed !== false && !merged.allowAllUsers) {
    if (merged.allowedUserIds.length < 1) {
      return { ok: false, error: 'CRM 사용 허용 계정을 1명 이상 선택해 주세요.' };
    }
  }
  if (!merged.allowAllUsers && merged.allowedUserIds.length > max) {
    return { ok: false, error: `허용 계정은 최대 ${max}명까지 선택할 수 있습니다.` };
  }

  for (const p of merged.platforms) {
    if (!isTelecrmPlatformId(p)) {
      return { ok: false, error: '연동 플랫폼 값이 올바르지 않습니다.' };
    }
  }

  if (merged.aiMonthlyLimit != null && merged.aiMonthlyLimit < 0) {
    return { ok: false, error: 'AI 월 한도는 0 이상이어야 합니다. (0 = 무제한)' };
  }

  return { ok: true, meta: merged };
}

export function resolveTelecrmUserAccess(
  licensed: boolean,
  meta: TelecrmTenantPolicyMeta,
  userId: string | null | undefined,
  /** 항상 허용일 때 — 이 업체의 활성 마케터·관리자인지 (호출하는 쪽이 확인) */
  isEligibleStaff = false,
): TelecrmUserCapabilities {
  const seats = {
    included: meta.includedSeats,
    additional: meta.additionalSeats,
    max: telecrmMaxSeats(meta),
    assigned: meta.allowedUserIds.length,
  };

  if (!licensed) {
    return {
      licensed: false,
      canAccess: false,
      platforms: [],
      soomgoConnectMode: parseSoomgoConnectMode(meta.soomgoConnectMode),
      seats,
      denyReason: 'not_licensed',
    };
  }

  const allowed =
    typeof userId === 'string' &&
    userId.length > 0 &&
    (meta.allowedUserIds.includes(userId) || (meta.allowAllUsers === true && isEligibleStaff));

  return {
    licensed: true,
    canAccess: allowed,
    platforms: [...meta.platforms],
    soomgoConnectMode: parseSoomgoConnectMode(meta.soomgoConnectMode),
    seats,
    denyReason: allowed ? null : 'not_allowed',
  };
}

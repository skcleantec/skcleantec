/** 텔레CRM 테넌트 라이선스·좌석·플랫폼 — TenantFeature(mod_telecrm).meta */

export const TELECRM_DEFAULT_INCLUDED_SEATS = 3;

export const TELECRM_PLATFORM_IDS = ['soomgo', 'miso'] as const;
export type TelecrmPlatformId = (typeof TELECRM_PLATFORM_IDS)[number];

/** 숨고 연동. bridge = 지금 프로그램, extension = 크롬 확장. 값이 없으면 extension. */
export const SOOMGO_CONNECT_MODES = ['bridge', 'extension'] as const;
export type SoomgoConnectMode = (typeof SOOMGO_CONNECT_MODES)[number];

export type TelecrmTenantPolicyMeta = {
  /** 기본 포함 좌석 (플랫폼 기본 3) */
  includedSeats: number;
  /** 추가 구매 좌석 */
  additionalSeats: number;
  /** CRM 사용 허용 마케터·관리자 user.id — 1명 이상, maxSeats 이하 */
  allowedUserIds: string[];
  /** 항상 허용 — 켜면 좌석·허용 목록과 상관없이 이 업체의 활성 마케터·관리자 모두 CRM 사용 */
  allowAllUsers?: boolean;
  /** 연동 플랫폼 (숨고·미소) */
  platforms: TelecrmPlatformId[];
  /** AI 대화 정리 사용 (기본 true) */
  aiSummaryEnabled?: boolean;
  /** 월 AI 정리 한도 — 미설정 시 서버 env 기본, 0 = 무제한 */
  aiMonthlyLimit?: number;
  /** 숨고 연동 방식. 저장값이 없으면 읽는 쪽에서 extension. */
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

function isTelecrmPlatformId(v: unknown): v is TelecrmPlatformId {
  return typeof v === 'string' && (TELECRM_PLATFORM_IDS as readonly string[]).includes(v);
}

/** DB meta Json → 정규화 */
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
  return { includedSeats, additionalSeats, allowedUserIds, platforms, aiSummaryEnabled, aiMonthlyLimit, soomgoConnectMode };
}

export type TelecrmPolicyValidationResult =
  | { ok: true; meta: TelecrmTenantPolicyMeta }
  | { ok: false; error: string };

/** 플랫폼 저장·PATCH 검증 */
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
  if (opts?.licensed !== false) {
    if (merged.allowedUserIds.length < 1) {
      return { ok: false, error: 'CRM 사용 허용 계정을 1명 이상 선택해 주세요.' };
    }
  }
  if (merged.allowedUserIds.length > max) {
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
    typeof userId === 'string' && userId.length > 0 && meta.allowedUserIds.includes(userId);

  return {
    licensed: true,
    canAccess: allowed,
    platforms: [...meta.platforms],
    soomgoConnectMode: parseSoomgoConnectMode(meta.soomgoConnectMode),
    seats,
    denyReason: allowed ? null : 'not_allowed',
  };
}

export function telecrmPlatformEnabled(
  caps: Pick<TelecrmUserCapabilities, 'platforms'>,
  platform: TelecrmPlatformId,
): boolean {
  return caps.platforms.includes(platform);
}

import { API, apiErrorMessage } from './apiPrefix';
import { isLikelyNetworkFailure } from './fetchNetwork';
import { persistAuthMeSnapshot, type AuthMeSnapshot } from './authMeSnapshot';

const meCache = new Map<
  string,
  { at: number; data?: AuthMeSnapshot; inFlight?: Promise<AuthMeSnapshot> }
>();
const ME_CACHE_TTL_MS = 60_000;

export function invalidateAuthMeCache(token?: string): void {
  if (token) {
    meCache.delete(token);
    return;
  }
  meCache.clear();
}

async function fetchMeUncached(token: string): Promise<AuthMeSnapshot> {
  let res: Response;
  try {
    res = await fetch(`${API}/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch (e) {
    if (isLikelyNetworkFailure(e)) {
      throw apiUnreachableMessage();
    }
    throw e instanceof Error ? e : new Error(String(e));
  }
  if (res.status === 401) {
    throw new AuthSessionExpiredError();
  }
  if (res.status === 403) {
    const data = (await res.json().catch(() => ({}))) as { error?: string; code?: string };
    if (data.code === 'billing_access_blocked') {
      throw new AuthBillingAccessBlockedError(
        typeof data.error === 'string' ? data.error : undefined,
      );
    }
  }
  if (!res.ok) {
    if (res.status === 502 || res.status === 503) {
      throw apiUnreachableMessage();
    }
    throw new Error(await apiErrorMessage(res, '인증 정보를 불러올 수 없습니다.'));
  }
  return res.json() as Promise<AuthMeSnapshot>;
}

/** `/api/auth/me` 401 — 만료·JWT_SECRET 불일치·손상된 토큰 */
export class AuthSessionExpiredError extends Error {
  constructor(message = '세션이 만료되었거나 토큰이 유효하지 않습니다. 다시 로그인해 주세요.') {
    super(message);
    this.name = 'AuthSessionExpiredError';
  }
}

/** `/api/auth/me` 403 — 이용료 미납으로 업무 접속 제한 */
export class AuthBillingAccessBlockedError extends Error {
  constructor(message = '이용료 미납으로 업무 접속이 제한되었습니다.') {
    super(message);
    this.name = 'AuthBillingAccessBlockedError';
  }
}

export function isAuthSessionExpiredError(e: unknown): e is AuthSessionExpiredError {
  return e instanceof AuthSessionExpiredError;
}

export function isAuthBillingAccessBlockedError(e: unknown): e is AuthBillingAccessBlockedError {
  return e instanceof AuthBillingAccessBlockedError;
}

function apiUnreachableMessage(): Error {
  return new Error(
    'API 서버에 연결할 수 없습니다. 저장소 루트 또는 client 에서 npm run dev 로 API(기본 3000)와 Vite를 함께 켜 주세요. 개발 모드는 Cursor 포함 대부분 주소에서 API에 직접 붙습니다 — server/.env 의 PORT 와 API 기동 여부를 확인하세요.'
  );
}

export async function login(
  tenantSlug: string,
  email: string,
  password: string,
  options?: { crmSession?: boolean },
) {
  return postStaffLogin(`${API}/auth/login`, {
    tenantSlug,
    email,
    password,
    ...(options?.crmSession ? { crmSession: true } : {}),
  });
}

export type StaffLoginResponse = {
  token: string;
  user: { id: string; email: string; name: string; role: string; isPlatformSupportAccess?: boolean };
  tenant: Record<string, unknown>;
};

async function postStaffLogin(url: string, body: Record<string, string | boolean>) {
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch (e) {
    if (isLikelyNetworkFailure(e)) {
      throw apiUnreachableMessage();
    }
    throw e instanceof Error ? e : new Error(String(e));
  }
  if (!res.ok) {
    if (res.status === 502 || res.status === 503) {
      throw apiUnreachableMessage();
    }
    const data = (await res.json().catch(() => ({}))) as { error?: unknown };
    const msg = typeof data.error === 'string' && data.error.trim() ? data.error.trim() : null;
    throw new Error(msg ?? `로그인에 실패했습니다. (HTTP ${res.status})`);
  }
  return res.json() as Promise<StaffLoginResponse>;
}

export async function loginWithGoogleOAuth(idToken: string, tenantSlug?: string, crmSession?: boolean) {
  const body: Record<string, string | boolean> = { idToken };
  const slug = tenantSlug?.trim();
  if (slug) body.tenantSlug = slug;
  if (crmSession) body.crmSession = true;
  return postStaffLogin(`${API}/auth/oauth/google`, body);
}

export async function loginWithKakaoOAuth(
  code: string,
  redirectUri: string,
  tenantSlug?: string,
  crmSession?: boolean,
) {
  const body: Record<string, string | boolean> = { code, redirectUri };
  const slug = tenantSlug?.trim();
  if (slug) body.tenantSlug = slug;
  if (crmSession) body.crmSession = true;
  return postStaffLogin(`${API}/auth/oauth/kakao`, body);
}

export async function getMe(token: string): Promise<AuthMeSnapshot> {
  const now = Date.now();
  const cached = meCache.get(token);
  if (cached?.data && now - cached.at < ME_CACHE_TTL_MS) {
    return cached.data;
  }
  if (cached?.inFlight) {
    return cached.inFlight;
  }

  const inFlight = fetchMeUncached(token)
    .then((data) => {
      meCache.set(token, { at: Date.now(), data });
      persistAuthMeSnapshot(token, data);
      return data;
    })
    .catch((e) => {
      meCache.delete(token);
      throw e;
    });

  meCache.set(token, { at: cached?.at ?? 0, data: cached?.data, inFlight });
  return inFlight;
}

export async function updateMyProfile(
  token: string,
  body: {
    name?: string;
    phone?: string | null;
    vehicleNumber?: string | null;
    password?: string;
    nameEn?: string | null;
    homeAddress?: string | null;
    homeAddressDetail?: string | null;
  },
) {
  let res: Response;
  try {
    res = await fetch(`${API}/auth/me`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body),
    });
  } catch (e) {
    if (isLikelyNetworkFailure(e)) {
      throw apiUnreachableMessage();
    }
    throw e instanceof Error ? e : new Error(String(e));
  }
  if (res.status === 401) {
    throw new AuthSessionExpiredError();
  }
  if (!res.ok) {
    if (res.status === 502 || res.status === 503) {
      throw apiUnreachableMessage();
    }
    throw new Error(await apiErrorMessage(res, '개인정보를 수정하지 못했습니다.'));
  }
  invalidateAuthMeCache(token);
  return res.json();
}

export type ExternalCompanyOnboarding = {
  id: string;
  name: string;
  bizNumber: string | null;
  phone: string | null;
  memo: string | null;
  businessRegistrationImageUrl: string | null;
};

export type CompleteProfilePayload = {
  name: string;
  phone: string;
  vehicleNumber?: string;
  nameEn?: string;
  homeAddress?: string;
  homeAddressDetail?: string;
  companyName?: string;
  companyPhone?: string;
  bizNumber?: string;
  memo?: string;
  businessRegistrationImage?: File | null;
};

export async function completeMyProfile(token: string, body: CompleteProfilePayload) {
  const fd = new FormData();
  fd.append('name', body.name.trim());
  fd.append('phone', body.phone.trim());
  if (body.vehicleNumber !== undefined) fd.append('vehicleNumber', body.vehicleNumber.trim());
  if (body.nameEn !== undefined) fd.append('nameEn', body.nameEn.trim());
  if (body.homeAddress !== undefined) fd.append('homeAddress', body.homeAddress.trim());
  if (body.homeAddressDetail !== undefined) fd.append('homeAddressDetail', body.homeAddressDetail.trim());
  if (body.companyName !== undefined) fd.append('companyName', body.companyName.trim());
  if (body.companyPhone !== undefined) fd.append('companyPhone', body.companyPhone.trim());
  if (body.bizNumber !== undefined) fd.append('bizNumber', body.bizNumber.trim());
  if (body.memo !== undefined) fd.append('memo', body.memo.trim());
  if (body.businessRegistrationImage) {
    fd.append('businessRegistrationImage', body.businessRegistrationImage);
  }

  let res: Response;
  try {
    res = await fetch(`${API}/auth/me/complete-profile`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: fd,
    });
  } catch (e) {
    if (isLikelyNetworkFailure(e)) {
      throw apiUnreachableMessage();
    }
    throw e instanceof Error ? e : new Error(String(e));
  }
  if (res.status === 401) {
    throw new AuthSessionExpiredError();
  }
  if (!res.ok) {
    if (res.status === 502 || res.status === 503) {
      throw apiUnreachableMessage();
    }
    throw new Error(await apiErrorMessage(res, '프로필 저장에 실패했습니다.'));
  }
  invalidateAuthMeCache(token);
  return res.json();
}

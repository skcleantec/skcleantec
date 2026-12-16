import { API } from './apiPrefix';
import { appendPublicQuery } from '../utils/publicTenantQuery';

function authHeaders(token: string) {
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

export type ReviewPaybackStatus = 'PENDING' | 'VERIFIED' | 'PAID' | 'REJECTED';

export type ReviewPaybackImageItem = {
  url: string;
  publicId?: string | null;
};

export type ReviewPaybackListItem = {
  id: string;
  orderFormId: string;
  inquiryId: string | null;
  customerName: string;
  customerPhone: string | null;
  bankName: string;
  accountNumber: string;
  accountNumberMasked: string;
  reviewImageUrl: string;
  reviewImages?: ReviewPaybackImageItem[];
  status: ReviewPaybackStatus;
  adminMemo: string | null;
  seenAt: string | null;
  submittedAt: string;
  updatedAt: string;
  handledBy: { id: string; name: string; email: string; role: string } | null;
  orderForm: {
    id: string;
    token: string;
    reviewPaybackToken: string | null;
    customerName: string;
    customerPhone: string | null;
    createdAt: string;
    /** 영업 브랜드 slug — 고객 링크 `?brand=` */
    brandSlug?: string | null;
  } | null;
  inquiry: {
    id: string;
    inquiryNumber: string | null;
    customerName: string;
  } | null;
};

const SUBMIT_TIMEOUT_MS = 90_000;

async function parseReviewPaybackError(res: Response): Promise<never> {
  const j = (await res.json().catch(() => ({}))) as { error?: string; code?: string };
  const err = new Error(j.error || '요청에 실패했습니다.') as Error & { code?: string };
  if (j.code) err.code = j.code;
  throw err;
}

export async function fetchReviewPaybackPublicMeta(token: string): Promise<{
  customerName: string;
  alreadySubmitted: boolean;
  submittedAt: string | null;
}> {
  const res = await fetch(appendPublicQuery(`${API}/public/review-payback/${encodeURIComponent(token)}`));
  if (!res.ok) await parseReviewPaybackError(res);
  return res.json();
}

export async function uploadReviewPaybackImage(token: string, file: File): Promise<{ url: string; publicId?: string }> {
  const fd = new FormData();
  fd.append('image', file);
  const res = await fetch(
    appendPublicQuery(`${API}/public/review-payback/${encodeURIComponent(token)}/upload`),
    { method: 'POST', body: fd },
  );
  if (!res.ok) await parseReviewPaybackError(res);
  return res.json();
}

export async function submitReviewPayback(
  token: string,
  body: {
    bankName: string;
    accountNumber: string;
    reviewImages: ReviewPaybackImageItem[];
  },
): Promise<{ ok: boolean; submittedAt: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SUBMIT_TIMEOUT_MS);
  try {
    const res = await fetch(
      appendPublicQuery(`${API}/public/review-payback/${encodeURIComponent(token)}/submit`),
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal,
      },
    );
    if (res.status === 409) {
      const j = (await res.json().catch(() => ({}))) as { error?: string; code?: string };
      if (j.code === 'ALREADY_SUBMITTED') {
        return { ok: true, submittedAt: new Date().toISOString() };
      }
      throw new Error(j.error || '이미 신청이 완료되었습니다.');
    }
    if (!res.ok) await parseReviewPaybackError(res);
    return res.json();
  } catch (e) {
    if (e instanceof Error && e.name === 'AbortError') {
      throw new Error('제출 시간이 초과되었습니다. 네트워크 확인 후 다시 시도해 주세요.');
    }
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

export async function getReviewPaybackUnseenCount(token: string): Promise<number> {
  const res = await fetch(`${API}/review-paybacks/unseen-count`, { headers: authHeaders(token) });
  if (!res.ok) throw new Error('미확인 건수를 불러올 수 없습니다.');
  const j = (await res.json()) as { count?: number };
  return Number(j.count) || 0;
}

export async function getReviewPayback(token: string, id: string): Promise<ReviewPaybackListItem> {
  const res = await fetch(`${API}/review-paybacks/${encodeURIComponent(id)}`, { headers: authHeaders(token) });
  if (!res.ok) await parseReviewPaybackError(res);
  return res.json();
}

export async function listReviewPaybacks(
  token: string,
  query: Record<string, string | number | undefined>,
): Promise<{
  items: ReviewPaybackListItem[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}> {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v !== undefined && v !== '') qs.set(k, String(v));
  }
  const res = await fetch(`${API}/review-paybacks?${qs.toString()}`, { headers: authHeaders(token) });
  if (!res.ok) await parseReviewPaybackError(res);
  return res.json();
}

export async function patchReviewPayback(
  token: string,
  id: string,
  body: { status?: ReviewPaybackStatus; adminMemo?: string | null },
): Promise<ReviewPaybackListItem> {
  const res = await fetch(`${API}/review-paybacks/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: authHeaders(token),
    body: JSON.stringify(body),
  });
  if (!res.ok) await parseReviewPaybackError(res);
  return res.json();
}

export async function markReviewPaybacksSeen(token: string, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const res = await fetch(`${API}/review-paybacks/mark-seen-batch`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({ ids }),
  });
  if (!res.ok) throw new Error('확인 처리에 실패했습니다.');
}

/** 비밀번호 확인 후 건별 영구 삭제 */
export async function deleteReviewPayback(token: string, id: string, password: string): Promise<void> {
  const res = await fetch(`${API}/review-paybacks/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: authHeaders(token),
    body: JSON.stringify({ password }),
  });
  if (!res.ok) await parseReviewPaybackError(res);
}

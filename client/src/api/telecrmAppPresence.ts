/**
 * 마케터 휴대폰 앱(청소비서 마케터) 연결 상태 — PC CRM 맨 위 안내용.
 * 서버: GET /api/crm/mobile-app/status, GET·PATCH /api/crm/mobile-app/notice-settings
 */
import { API } from './apiPrefix';

const base = `${API}/crm/mobile-app`;

export type TelecrmAppStatus = {
  /** 지금 이 계정의 휴대폰 앱이 서버와 이어져 있음(잠깐 끊긴 것은 서버가 몇 분 봐줌) */
  connected: boolean;
  /** 마지막으로 앱이 이어져 있던 때 — 한 번도 없으면 null */
  lastSeenAt: string | null;
  /** 관리자가 이 직원은 안내를 끄도록 함(안드로이드 폰이 아닌 직원 등) */
  noticeOff: boolean;
};

export type TelecrmAppNoticeUser = {
  id: string;
  name: string;
  role: string;
  noticeOff: boolean;
  connected: boolean;
  lastSeenAt: string | null;
};

/** 서버에 아직 없는 기능이면 null (화면에 아무것도 안 보임) */
export async function fetchTelecrmAppStatus(token: string): Promise<TelecrmAppStatus | null> {
  const res = await fetch(`${base}/status`, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error('앱 연결 상태를 불러오지 못했어요.');
  const j = (await res.json()) as Partial<TelecrmAppStatus>;
  return {
    connected: Boolean(j.connected),
    lastSeenAt: typeof j.lastSeenAt === 'string' ? j.lastSeenAt : null,
    noticeOff: Boolean(j.noticeOff),
  };
}

export async function fetchTelecrmAppNoticeSettings(token: string): Promise<TelecrmAppNoticeUser[] | null> {
  const res = await fetch(`${base}/notice-settings`, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
  if (res.status === 404) return null;
  if (!res.ok) {
    const j = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(j.error || '직원 목록을 불러오지 못했어요.');
  }
  const j = (await res.json()) as { users?: TelecrmAppNoticeUser[] };
  return Array.isArray(j.users) ? j.users : [];
}

export async function patchTelecrmAppNotice(token: string, userId: string, noticeOff: boolean): Promise<void> {
  const res = await fetch(`${base}/notice-settings/${encodeURIComponent(userId)}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ noticeOff }),
  });
  if (!res.ok) {
    const j = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(j.error || '저장하지 못했어요.');
  }
}

/** 「3분 전」·「12.4 14:20」 */
export function appSeenLabel(iso: string | null, now = Date.now()): string {
  if (!iso) return '한 번도 연결 안 됨';
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '';
  const min = Math.floor((now - t) / 60000);
  if (min < 1) return '방금';
  if (min < 60) return `${min}분 전`;
  const d = new Date(t + 9 * 3600 * 1000);
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${d.getUTCMonth() + 1}.${d.getUTCDate()} ${hh}:${mm}`;
}

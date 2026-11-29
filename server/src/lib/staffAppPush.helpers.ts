/** @see shared/staffAppPush.ts — FCM·WebView 딥링크 공통 규약 (동기화) */

import type { ScheduleAlertKind } from '../modules/inquiry-change-logs/inquiryChangeLogs.helpers.js';

export type StaffAppPushKind =
  | 'assignment'
  | 'schedule_alert'
  | 'order_form_submit'
  | 'message'
  | 'cs'
  | 'db_marketplace'
  | 'happy_call'
  | 'bank_deposit'
  | 'generic';

export type StaffAppPushPayload = {
  kind: StaffAppPushKind;
  title: string;
  body: string;
  path: string;
  /** 있으면 같은 tag 의 알림은 알림창에서 한 줄로 덮어쓴다. */
  tag?: string;
};

export const STAFF_APP_PUSH_DATA_TYPE = 'staff-app:navigate';

/** tag 가 있을 때만 FCM android.notification.tag 로 넘긴다. */
export function staffAppAndroidNotificationExtras(data: Record<string, string>): { tag?: string } {
  return data.tag ? { tag: data.tag } : {};
}

export function staffAppPushDataRecord(payload: StaffAppPushPayload): Record<string, string> {
  return {
    type: STAFF_APP_PUSH_DATA_TYPE,
    kind: payload.kind,
    title: payload.title,
    body: payload.body,
    path: payload.path,
    ...(payload.tag ? { tag: payload.tag } : {}),
  };
}

export function isTeamSideStaffRole(role: string | null | undefined): boolean {
  return role === 'TEAM_LEADER' || role === 'EXTERNAL_PARTNER';
}

/** 해피콜 FCM — 팀장·타업체 담당·1인 사장(ADMIN). 마케터·사무직 제외. */
export function canReceiveHappyCallPush(role: string | null | undefined): boolean {
  if (role === 'MARKETER' || role === 'OFFICE_STAFF') return false;
  return role === 'TEAM_LEADER' || role === 'EXTERNAL_PARTNER' || role === 'ADMIN';
}

export function staffAppMessagesPathForRole(
  role: string | null | undefined,
  opts?: { partnerUserId?: string | null; messageId?: string | null },
): string {
  const base = isTeamSideStaffRole(role) ? '/team/messages' : '/admin/messages';
  const params = new URLSearchParams();
  if (!isTeamSideStaffRole(role) && opts?.partnerUserId?.trim()) {
    params.set('openUser', opts.partnerUserId.trim());
  }
  if (opts?.messageId?.trim()) {
    params.set('openMessage', opts.messageId.trim());
  }
  const q = params.toString();
  return q ? `${base}?${q}` : base;
}

export function staffAppAssignmentPathForRole(
  role: string | null | undefined,
  inquiryId: string,
): string {
  const q = `openInquiry=${encodeURIComponent(inquiryId)}`;
  if (isTeamSideStaffRole(role)) return `/team/assignments?${q}`;
  return `/admin/inquiries?${q}`;
}

export function staffAppCsPathForRole(role: string | null | undefined): string {
  return isTeamSideStaffRole(role) ? '/team/cs' : '/admin/inquiries/cs';
}

export function staffAppDbMarketplacePathForRole(
  role: string | null | undefined,
  listingId?: string | null,
): string {
  const base = isTeamSideStaffRole(role) ? '/team/db-marketplace' : '/admin/db-marketplace';
  const id = listingId?.trim();
  if (!id) return base;
  return `${base}?openListing=${encodeURIComponent(id)}`;
}

/** 알림 미리보기용 — 줄바꿈·공백을 한 칸으로 줄이고 길이를 자른다 */
export const STAFF_APP_PUSH_PREVIEW_MAX = 80;

export function previewStaffAppPushText(
  text: string | null | undefined,
  maxLen = STAFF_APP_PUSH_PREVIEW_MAX,
): string {
  const t = (text ?? '').replace(/\s+/g, ' ').trim();
  if (!t) return '';
  if (t.length <= maxLen) return t;
  return `${t.slice(0, Math.max(1, maxLen - 1))}…`;
}

export function buildGenericStaffAppPushPayload(): StaffAppPushPayload {
  return {
    kind: 'generic',
    title: '청소비서',
    body: '새 알림이 있습니다. 탭하여 확인하세요.',
    path: '',
  };
}

export type AssignmentPushVariant = 'new' | 'removed';

const SCHEDULE_ALERT_KIND_LABELS: Record<ScheduleAlertKind, string> = {
  date: '일정변경',
  cancel: '취소',
  cost: '금액변경',
};

function buildScheduleAlertPushBody(params: {
  customerName: string;
  kind: ScheduleAlertKind;
  summary: string;
}): string {
  const name = params.customerName.trim() || '고객';
  if (params.kind === 'date') return `${name}의 예약날짜가 변경되었습니다.`;
  if (params.kind === 'cancel') return `${name}의 예약건이 취소되었습니다.`;
  const title = SCHEDULE_ALERT_KIND_LABELS[params.kind];
  const summary = params.summary.trim();
  return summary ? `${name} · ${summary}` : `${name}님 ${title}`;
}

export function buildScheduleAlertPushPayload(params: {
  customerName: string;
  inquiryId: string;
  kind: ScheduleAlertKind;
  summary: string;
  role: string | null | undefined;
}): StaffAppPushPayload {
  const title =
    params.kind === 'date'
      ? '일정 변경'
      : params.kind === 'cancel'
        ? '예약 취소'
        : SCHEDULE_ALERT_KIND_LABELS[params.kind];
  return {
    kind: 'schedule_alert',
    title,
    body: buildScheduleAlertPushBody(params),
    path: staffAppAssignmentPathForRole(params.role, params.inquiryId),
  };
}

export function buildOrderFormSubmitPushPayload(params: {
  customerName: string;
  marketerName: string;
  inquiryId: string;
  role: string | null | undefined;
}): StaffAppPushPayload {
  const customer = params.customerName.trim() || '고객';
  const marketer = params.marketerName.trim() || '담당자';
  return {
    kind: 'order_form_submit',
    title: '발주서 접수',
    body: `${customer}님의 발주서가 접수됐습니다.-${marketer}`,
    path: staffAppAssignmentPathForRole(params.role, params.inquiryId),
  };
}

export function buildAssignmentPushPayload(params: {
  customerName: string;
  inquiryId: string;
  role: string | null | undefined;
  variant: AssignmentPushVariant;
}): StaffAppPushPayload {
  const name = params.customerName.trim() || '고객';
  const body =
    params.variant === 'new'
      ? `${name}님 접수가 배정되었습니다.`
      : `${name}님 접수 배정이 변경되었습니다.`;
  return {
    kind: 'assignment',
    title: '새 배정',
    body,
    path: staffAppAssignmentPathForRole(params.role, params.inquiryId),
  };
}

export function buildMessagePushPayload(params: {
  senderName: string;
  senderRole?: string | null;
  receiverRole: string | null | undefined;
  senderUserId: string;
  messageId: string;
  /** 본문 미리보기 — 있으면 `이름: 내용` 으로 표시 */
  preview?: string | null;
  /** 있으면 이름 붙이지 않고 이 문장을 본문으로 쓴다 */
  body?: string | null;
  title?: string;
}): StaffAppPushPayload {
  const sender = params.senderName.trim() || '관리자';
  const exactBody = params.body?.replace(/\s+/g, ' ').trim() ?? '';
  const preview = previewStaffAppPushText(params.preview);
  const body = exactBody
    ? previewStaffAppPushText(exactBody)
    : preview
      ? `${sender}: ${preview}`
      : isTeamSideStaffRole(params.senderRole)
        ? `${sender}의 메세지가 도착했습니다.`
        : `${sender}님의 메시지가 도착했습니다.`;
  return {
    kind: 'message',
    title: params.title?.trim() || '새 메시지',
    body,
    path: staffAppMessagesPathForRole(params.receiverRole, {
      partnerUserId: params.senderUserId,
      messageId: params.messageId,
    }),
  };
}

export function buildInquiryChangePushPayload(params: {
  customerName: string;
  inquiryId: string;
  summary: string;
  role: string | null | undefined;
}): StaffAppPushPayload {
  const name = params.customerName.trim() || '고객';
  const summary = params.summary.trim();
  return {
    kind: 'schedule_alert',
    title: '접수 변경',
    body: summary ? `${name} · ${summary}` : `${name}님 접수가 변경되었습니다.`,
    path: staffAppAssignmentPathForRole(params.role, params.inquiryId),
  };
}

export function buildHappyCallPushPayload(params: {
  customerName: string;
  inquiryId: string;
  variant: 'reminder' | 'overdue';
  path?: string;
}): StaffAppPushPayload {
  const name = params.customerName.trim() || '고객';
  const q = `openInquiry=${encodeURIComponent(params.inquiryId)}`;
  const path = params.path ?? `/team/assignments?${q}`;
  const tag = `happy_call:${params.inquiryId}`;
  if (params.variant === 'overdue') {
    return {
      kind: 'happy_call',
      title: '해피콜 미완',
      body: `${name}님 해피콜을 지금 진행해 주세요.`,
      path,
      tag,
    };
  }
  return {
    kind: 'happy_call',
    title: '해피콜 안내',
    body: `${name}님 해피콜을 진행해 주세요.`,
    path,
    tag,
  };
}

export type CsPushVariant = 'new' | 'forwarded' | 'updated';

export function buildCsPushPayload(params: {
  variant: CsPushVariant;
  customerName: string;
  role: string | null | undefined;
}): StaffAppPushPayload {
  const name = params.customerName.trim() || '고객';
  let title = 'C/S 알림';
  let body = `${name}님 C/S가 갱신되었습니다.`;
  if (params.variant === 'new') {
    title = 'C/S 접수';
    body = `${name}의 C/S가 접수됐습니다.`;
  } else if (params.variant === 'forwarded') {
    title = 'C/S 전달';
    body = `${name}님 C/S가 전달되었습니다.`;
  }
  return {
    kind: 'cs',
    title,
    body,
    path: staffAppCsPathForRole(params.role),
  };
}

export type DbMarketplacePushVariant =
  | 'listing_published'
  | 'purchase_requested'
  | 'confirmed'
  | 'declined'
  | 'message'
  | 'hold'
  | 'recalled';

export function buildDbMarketplacePushPayload(params: {
  variant: DbMarketplacePushVariant;
  role: string | null | undefined;
  customerName?: string | null;
  listingId?: string | null;
}): StaffAppPushPayload {
  const name = params.customerName?.trim() || '고객';
  const path = staffAppDbMarketplacePathForRole(params.role, params.listingId);
  switch (params.variant) {
    case 'listing_published':
      return { kind: 'db_marketplace', title: '정보공유', body: '새 DB가 등록·변경되었습니다.', path };
    case 'purchase_requested':
      return {
        kind: 'db_marketplace',
        title: 'DB 구매 신청',
        body: `${name} DB 구매 신청이 있습니다.`,
        path,
      };
    case 'confirmed':
      return {
        kind: 'db_marketplace',
        title: 'DB 인계',
        body: `${name} DB 인계가 확정되었습니다.`,
        path,
      };
    case 'declined':
      return { kind: 'db_marketplace', title: 'DB 구매', body: 'DB 구매 신청이 거절되었습니다.', path };
    case 'message':
      return { kind: 'db_marketplace', title: 'DB 문의', body: 'DB Q&A에 새 글이 등록되었습니다.', path };
    case 'hold':
      return { kind: 'db_marketplace', title: 'DB 예약', body: 'DB 예약(hold) 상태가 변경되었습니다.', path };
    case 'recalled':
      return { kind: 'db_marketplace', title: 'DB 회수', body: 'DB가 회수·철회되었습니다.', path };
    default:
      return { kind: 'db_marketplace', title: '정보공유', body: 'DB 정보가 갱신되었습니다.', path };
  }
}

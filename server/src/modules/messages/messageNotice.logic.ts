import { NOTICE_REMIND_MS, noticeIsRead, remindBlockMinutes } from './messageAttachment.logic.js';

export const NOTICE_RESEND_GAP_MS = 30 * 1000;
export const NOTICE_PROMPT_CONTENT_MAX = 120;
export const NOTICE_ACTION_NAME_MAX = 50;
export const NOTICE_HISTORY_MAX = 20;
export const REMIND_PUSH_TITLE = '공지사항이 있습니다';
export const REMIND_PUSH_BODY = '공지사항을 읽고 답변 부탁드립니다.';
export const RESEND_PUSH_TITLE = '현장 공지';
export const NOTICE_RECIPIENT_ROLES = ['TEAM_LEADER', 'EXTERNAL_PARTNER', 'MARKETER'] as const;

export type NoticeCopy = {
  personId: string;
  createdAt: Date;
  readAt: Date | null;
  attachmentsViewedAt: Date | null;
};

export type NoticePromptCandidate = {
  promptedAt: Date;
  read: boolean;
};

export type NoticePushCall = {
  senderId: string;
  senderName: string;
  senderRole: string;
  receiverId: string;
  messageId: string;
  title: string;
  preview?: string;
  body?: string;
};

/** 같은 사람의 공지가 여러 개면 가장 최근 것만 남긴다. */
export function latestByPerson<T extends { personId: string; createdAt: Date }>(rows: T[]): T[] {
  const map = new Map<string, T>();
  for (const row of rows) {
    const prev = map.get(row.personId);
    if (!prev || row.createdAt.getTime() > prev.createdAt.getTime()) map.set(row.personId, row);
  }
  return [...map.values()];
}

export function countNoticeReads(
  rows: NoticeCopy[],
  hasAttachments: boolean,
): { readCount: number; totalCount: number } {
  const latest = latestByPerson(rows);
  return {
    totalCount: latest.length,
    readCount: latest.filter((row) =>
      noticeIsRead({ hasAttachments, readAt: row.readAt, attachmentsViewedAt: row.attachmentsViewedAt }),
    ).length,
  };
}

/** 안 읽은 안내 중 promptedAt 이 가장 최근인 것. 읽은 것은 빠진다. */
export function pickOpenNoticePrompt<T extends NoticePromptCandidate>(items: T[]): T | null {
  let best: T | null = null;
  for (const item of items) {
    if (item.read) continue;
    if (!best || item.promptedAt.getTime() >= best.promptedAt.getTime()) best = item;
  }
  return best;
}

export function clipNoticeContent(content: string): string {
  return content.slice(0, NOTICE_PROMPT_CONTENT_MAX);
}

export function canManageNotices(role: string): boolean {
  return role === 'ADMIN' || role === 'MARKETER';
}

export function canReceiveNotice(role: string): boolean {
  return (NOTICE_RECIPIENT_ROLES as readonly string[]).includes(role);
}

export function canOpenNoticePrompt(role: string): boolean {
  return role === 'TEAM_LEADER' || role === 'EXTERNAL_PARTNER' || role === 'MARKETER';
}

export function nextRemindAtIso(remindedAt: Date | null, now: Date): string | null {
  if (!remindedAt || remindBlockMinutes(remindedAt, now) == null) return null;
  return new Date(remindedAt.getTime() + NOTICE_REMIND_MS).toISOString();
}

export function remindCooldownError(
  remindedAt: Date | null,
  now: Date,
): { status: 429; retryAfterMinutes: number; message: string } | null {
  const blocked = remindBlockMinutes(remindedAt, now);
  if (blocked == null) return null;
  return {
    status: 429,
    retryAfterMinutes: blocked,
    message: `같은 공지는 ${blocked}분 뒤에 다시 알릴 수 있어요.`,
  };
}

export function resendTooSoon(lastResendAt: Date | null, now: Date): boolean {
  if (!lastResendAt) return false;
  return now.getTime() - lastResendAt.getTime() < NOTICE_RESEND_GAP_MS;
}

export function resendRequestError(input: {
  userIds: string[];
  crewGroupIds: string[];
  allowedUserIds: ReadonlySet<string>;
  allowedCrewIds: ReadonlySet<string>;
  lastResendAt: ReadonlyMap<string, Date | null>;
  now: Date;
}): 'empty' | 'forbidden' | 'soon' | null {
  const users = [...new Set(input.userIds)];
  const crews = [...new Set(input.crewGroupIds)];
  if (users.length === 0 && crews.length === 0) return 'empty';
  if (users.some((id) => !input.allowedUserIds.has(id)) || crews.some((id) => !input.allowedCrewIds.has(id))) {
    return 'forbidden';
  }
  const soon = [...users.map((id) => `user:${id}`), ...crews.map((id) => `crew:${id}`)].some((key) =>
    resendTooSoon(input.lastResendAt.get(key) ?? null, input.now),
  );
  return soon ? 'soon' : null;
}

/** 폰 알림이 있는 사람만. 팀원 그룹은 빠진다. 사람마다 자기 메시지 id. */
export function remindPushCalls(
  rows: Array<{
    receiverId: string;
    messageId: string;
    senderId: string;
    senderName: string;
    senderRole: string;
  }>,
): NoticePushCall[] {
  return rows
    .filter((row) => row.receiverId && row.messageId)
    .map((row) => ({
      senderId: row.senderId,
      senderName: row.senderName,
      senderRole: row.senderRole,
      receiverId: row.receiverId,
      messageId: row.messageId,
      title: REMIND_PUSH_TITLE,
      body: REMIND_PUSH_BODY,
      preview: '',
    }));
}

export function resendPushCalls(
  rows: Array<{ receiverId: string; messageId: string }>,
  sender: { senderId: string; senderName: string; senderRole: string },
  preview: string,
): NoticePushCall[] {
  return rows
    .filter((row) => row.receiverId && row.messageId)
    .map((row) => ({
      senderId: sender.senderId,
      senderName: sender.senderName,
      senderRole: sender.senderRole,
      receiverId: row.receiverId,
      messageId: row.messageId,
      title: RESEND_PUSH_TITLE,
      preview,
    }));
}

export async function deliverNoticePushes(
  calls: NoticePushCall[],
  send: (input: {
    senderId: string;
    senderName: string;
    senderRole: string;
    receiverIds: string[];
    messageId: string;
    preview: string;
    title?: string;
    body?: string;
  }) => Promise<void>,
): Promise<void> {
  for (const call of calls) {
    await send({
      senderId: call.senderId,
      senderName: call.senderName,
      senderRole: call.senderRole,
      receiverIds: [call.receiverId],
      messageId: call.messageId,
      preview: call.preview ?? '',
      title: call.title,
      body: call.body,
    });
  }
}

export function storedNoticeNames(names: string[]): string[] {
  return names.map((name) => name.trim()).filter(Boolean).slice(0, NOTICE_ACTION_NAME_MAX);
}

export function asNoticeNames(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string').slice(0, NOTICE_ACTION_NAME_MAX);
}

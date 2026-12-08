import { API } from './apiPrefix';
import { withTeamPreviewQuery } from '../utils/teamPreviewQuery';

function headers(token: string) {
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

export async function getConversations(token: string) {
  const ctrl = new AbortController();
  const timeout = setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await fetch(`${API}/messages/conversations`, {
      headers: headers(token),
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error('대화 목록을 불러올 수 없습니다.');
    return res.json();
  } finally {
    clearTimeout(timeout);
  }
}

export async function getUnreadCount(token: string) {
  const ctrl = new AbortController();
  const timeout = setTimeout(() => ctrl.abort(), 5000);
  try {
    const res = await fetch(`${API}/messages/unread-count`, {
      headers: headers(token),
      signal: ctrl.signal,
    });
    if (!res.ok) return { count: 0 };
    return res.json();
  } catch {
    return { count: 0 };
  } finally {
    clearTimeout(timeout);
  }
}

export async function getMessages(token: string, userId: string) {
  const res = await fetch(`${API}/messages/${userId}`, { headers: headers(token) });
  if (!res.ok) throw new Error('메시지를 불러올 수 없습니다.');
  return res.json();
}

/** 팀장: 운영 측과 통합 대화 (한 화면) */
export async function getTeamOfficeMessages(token: string) {
  const res = await fetch(withTeamPreviewQuery(`${API}/messages/team-office`), { headers: headers(token) });
  if (!res.ok) throw new Error('메시지를 불러올 수 없습니다.');
  return res.json();
}

/** 팀장: 재직 관리자·마케터 전원에게 동일 내용 전송 */
export async function sendTeamToManagement(token: string, content: string) {
  const res = await fetch(withTeamPreviewQuery(`${API}/messages/team-send`), {
    method: 'POST',
    headers: { ...headers(token), 'Content-Type': 'application/json' },
    body: JSON.stringify({ content }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(typeof err?.error === 'string' ? err.error : '전송에 실패했습니다.');
  }
  return res.json() as Promise<{ batchId: string; recipientCount: number }>;
}

export type BroadcastToFieldTargets = {
  toTeamLeaders: boolean;
  toExternalPartners: boolean;
  toCrew: boolean;
  toMarketers?: boolean;
  /** 「확인 요청」 — 팀장·외부업체가 「확인했습니다」를 누를 때까지 10분마다 다시 알림 */
  ackRequired?: boolean;
};

/** 관리자·마케터: 현장(팀장·외부업체·크루) 대상 공지 — 대상은 플래그로 선택 */
export async function broadcastToField(
  token: string,
  content: string,
  targets: BroadcastToFieldTargets,
  attachmentIds?: string[],
) {
  const res = await fetch(`${API}/messages/broadcast-to-leaders`, {
    method: 'POST',
    headers: { ...headers(token), 'Content-Type': 'application/json' },
    body: JSON.stringify({
      content,
      toTeamLeaders: targets.toTeamLeaders,
      toExternalPartners: targets.toExternalPartners,
      toCrew: targets.toCrew,
      toMarketers: targets.toMarketers === true,
      ackRequired: targets.ackRequired === true,
      ...(attachmentIds && attachmentIds.length > 0 ? { attachmentIds } : {}),
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(typeof err?.error === 'string' ? err.error : '전송에 실패했습니다.');
  }
  return res.json() as Promise<{ batchId: string; recipientCount: number; crewNoticeCount: number; ackRequiredCount?: number }>;
}

export async function sendMessage(
  token: string,
  receiverId: string,
  content: string,
  attachmentIds?: string[],
) {
  const res = await fetch(`${API}/messages`, {
    method: 'POST',
    headers: headers(token),
    body: JSON.stringify({
      receiverId,
      content,
      ...(attachmentIds && attachmentIds.length > 0 ? { attachmentIds } : {}),
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || '전송에 실패했습니다.');
  }
  return res.json();
}

/* ───────── 사진·파일 붙이기, 공지 읽음, 공지 모아보기 ───────── */

export type MessageAttachment = {
  id: string;
  kind: 'image' | 'pdf';
  fileName: string;
  sizeBytes: number;
  width?: number | null;
  height?: number | null;
  pageCount?: number | null;
  thumbUrl?: string | null;
  previewUrl?: string | null;
  originalUrl: string;
};

export type MessageNoticeRead = {
  batchId: string;
  readCount: number;
  totalCount: number;
  /** 확인 요청 공지 — 확인한 사람 수 / 확인 요청 받은 사람 수 */
  ackRequired?: boolean;
  ackCount?: number;
  ackTotal?: number;
};

export const MESSAGE_ATTACH_MAX_IMAGES = 30;
export const MESSAGE_ATTACH_MAX_PDFS = 5;
export const MESSAGE_ATTACH_MAX_IMAGE_BYTES = 25 * 1024 * 1024;
export const MESSAGE_ATTACH_MAX_PDF_BYTES = 20 * 1024 * 1024;

async function errorText(res: Response, fallback: string): Promise<string> {
  const err = await res.json().catch(() => ({}));
  return typeof err?.error === 'string' ? err.error : fallback;
}

/** 사진·PDF 한 개 올리기 — 원본 그대로 보관된다. */
export async function uploadMessageAttachment(token: string, file: File): Promise<MessageAttachment> {
  const form = new FormData();
  form.append('files', file, file.name);
  const res = await fetch(`${API}/messages/attachments`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  if (!res.ok) throw new Error(await errorText(res, '파일을 올리지 못했습니다.'));
  const data = (await res.json()) as { attachments?: MessageAttachment[] };
  const first = data.attachments?.[0];
  if (!first) throw new Error('파일을 올리지 못했습니다.');
  return first;
}

/** 받는 사람이 사진·파일을 열어 봤음을 알린다(읽음 처리). 실패해도 화면은 그대로 둔다. */
export async function markMessageAttachmentsViewed(token: string, messageId: string): Promise<void> {
  try {
    await fetch(withTeamPreviewQuery(`${API}/messages/attachments/viewed`), {
      method: 'POST',
      headers: headers(token),
      body: JSON.stringify({ messageId }),
    });
  } catch {
    /* 다음에 열 때 다시 보낸다 */
  }
}

export type NoticeArchiveItem = {
  batchId: string;
  content: string;
  createdAt: string;
  senderName: string;
  targets?: { teamLeaders?: number; externalPartners?: number; marketers?: number; crewGroups?: number };
  attachments: MessageAttachment[];
  read?: { readCount: number; totalCount: number };
  crew?: { readCount: number; totalCount: number };
  /** 이 시각 전에는 같은 공지로 다시 알릴 수 없다(1시간 간격). 없으면 지금 보낼 수 있다. */
  nextRemindAt?: string | null;
  /** 알림·다시 보내기 기록(오래된 것부터) */
  history?: NoticeHistoryEntry[];
};

export type NoticeHistoryEntry = {
  kind: 'remind' | 'resend';
  at: string;
  actorName: string;
  count: number;
  /** 다시 보낸 사람 이름(다시 보내기일 때) */
  names?: string[];
};

/** 서버 오류 문구 + 기다릴 시간(분) */
export class NoticeActionError extends Error {
  retryAfterMinutes: number | null;
  constructor(message: string, retryAfterMinutes: number | null) {
    super(message);
    this.name = 'NoticeActionError';
    this.retryAfterMinutes = retryAfterMinutes;
  }
}

async function noticeActionError(res: Response, fallback: string): Promise<NoticeActionError> {
  const err = await res.json().catch(() => ({}));
  const msg = typeof err?.error === 'string' ? err.error : fallback;
  const wait = typeof err?.retryAfterMinutes === 'number' ? err.retryAfterMinutes : null;
  return new NoticeActionError(msg, wait);
}

export async function listNotices(
  token: string,
  opts: { filter?: 'all' | 'image' | 'file'; q?: string; cursor?: string | null } = {},
): Promise<{ items: NoticeArchiveItem[]; nextCursor: string | null }> {
  const qs = new URLSearchParams();
  qs.set('filter', opts.filter ?? 'all');
  if (opts.q?.trim()) qs.set('q', opts.q.trim());
  if (opts.cursor) qs.set('cursor', opts.cursor);
  const res = await fetch(`${API}/messages/notices?${qs.toString()}`, { headers: headers(token) });
  if (!res.ok) throw new Error(await errorText(res, '공지 목록을 불러오지 못했습니다.'));
  const data = await res.json();
  return { items: Array.isArray(data?.items) ? data.items : [], nextCursor: data?.nextCursor ?? null };
}

export type NoticeAckState = {
  ackRequired?: boolean;
  /** 「확인했습니다」 누른 시각 */
  ackAt?: string | null;
  /** 자동으로 다시 알린 횟수 */
  ackRemindCount?: number;
  /** 관리자가 다시 알림을 멈췄는지 */
  ackStopped?: boolean;
};

export type NoticeReaders = {
  read: ({ userId: string; name: string; role: string; readAt: string } & NoticeAckState)[];
  unread: ({ userId: string; name: string; role: string } & NoticeAckState)[];
  crew: { crewGroupId: string; name: string; readAt: string | null }[];
};

export async function getNoticeReaders(token: string, batchId: string): Promise<NoticeReaders> {
  const res = await fetch(`${API}/messages/notices/${encodeURIComponent(batchId)}/readers`, {
    headers: headers(token),
  });
  if (!res.ok) throw new Error(await errorText(res, '읽음 현황을 불러오지 못했습니다.'));
  const data = await res.json();
  return {
    read: Array.isArray(data?.read) ? data.read : [],
    unread: Array.isArray(data?.unread) ? data.unread : [],
    crew: Array.isArray(data?.crew) ? data.crew : [],
  };
}

export type NoticeRemindResult = {
  remindedCount: number;
  remindedNames?: string[];
  remindedAt?: string;
  nextRemindAt?: string | null;
};

/** 안 읽은 사람에게 폰 알림 + 앱 안내 창을 보낸다(같은 공지는 1시간에 한 번). */
export async function remindNotice(token: string, batchId: string): Promise<NoticeRemindResult> {
  const res = await fetch(`${API}/messages/notices/${encodeURIComponent(batchId)}/remind`, {
    method: 'POST',
    headers: headers(token),
  });
  if (!res.ok) throw await noticeActionError(res, '알림을 보내지 못했습니다.');
  const data = await res.json().catch(() => ({}));
  return { ...data, remindedCount: typeof data?.remindedCount === 'number' ? data.remindedCount : 0 };
}

/** 관리자·마케터: 확인 요청 공지의 10분 다시 알림을 멈춘다 */
export async function stopNoticeAck(token: string, batchId: string): Promise<{ stoppedCount: number }> {
  const res = await fetch(`${API}/messages/notices/${encodeURIComponent(batchId)}/ack-stop`, {
    method: 'POST',
    headers: headers(token),
  });
  if (!res.ok) throw new Error(await errorText(res, '다시 알림을 멈추지 못했습니다.'));
  const data = await res.json().catch(() => ({}));
  return { stoppedCount: typeof data?.stoppedCount === 'number' ? data.stoppedCount : 0 };
}

/** 팀장·외부업체: 확인 요청 공지에 「확인했습니다」 */
export async function ackNoticeMessage(token: string, messageId: string): Promise<{ ackAt: string }> {
  const res = await fetch(withTeamPreviewQuery(`${API}/messages/items/${encodeURIComponent(messageId)}/ack`), {
    method: 'POST',
    headers: headers(token),
  });
  if (!res.ok) throw new Error(await errorText(res, '확인을 저장하지 못했습니다.'));
  const data = await res.json().catch(() => ({}));
  return { ackAt: typeof data?.ackAt === 'string' ? data.ackAt : new Date().toISOString() };
}

export type NoticeResendPerson = {
  userId: string;
  name: string;
  role: string;
  /** 이 공지를 이미 받았는지 */
  received: boolean;
  readAt: string | null;
};

export type NoticeResendCrewGroup = {
  crewGroupId: string;
  name: string;
  received: boolean;
  readAt: string | null;
};

export type NoticeResendCandidates = { people: NoticeResendPerson[]; crewGroups: NoticeResendCrewGroup[] };

/** 다시 보내기 — 고를 수 있는 사람(이미 받은 사람 + 아직 안 받은 사람) */
export async function getNoticeResendCandidates(token: string, batchId: string): Promise<NoticeResendCandidates> {
  const res = await fetch(`${API}/messages/notices/${encodeURIComponent(batchId)}/resend-candidates`, {
    headers: headers(token),
  });
  if (res.status === 404) throw new Error('다시 보내기를 아직 쓸 수 없습니다. 잠시 뒤 다시 시도해 주세요.');
  if (!res.ok) throw new Error(await errorText(res, '받을 사람 목록을 불러오지 못했습니다.'));
  const data = await res.json().catch(() => ({}));
  return {
    people: Array.isArray(data?.people) ? data.people : [],
    crewGroups: Array.isArray(data?.crewGroups) ? data.crewGroups : [],
  };
}

/** 고른 사람에게 같은 공지(글·사진·파일)를 새 메시지로 한 번 더 보낸다. */
export async function resendNotice(
  token: string,
  batchId: string,
  body: { userIds: string[]; crewGroupIds: string[] },
): Promise<{ sentCount: number; names: string[] }> {
  const res = await fetch(`${API}/messages/notices/${encodeURIComponent(batchId)}/resend`, {
    method: 'POST',
    headers: headers(token),
    body: JSON.stringify(body),
  });
  if (!res.ok) throw await noticeActionError(res, '공지를 다시 보내지 못했습니다.');
  const data = await res.json().catch(() => ({}));
  return {
    sentCount: typeof data?.sentCount === 'number' ? data.sentCount : 0,
    names: Array.isArray(data?.names) ? data.names : [],
  };
}

/** 받는 쪽: 알림을 받았는데 아직 안 읽은 공지 — 앱에 들어오면 안내 창으로 띄운다 */
export type NoticePrompt = {
  batchId: string;
  /** 팀장·외부업체·마케터: 그 사람에게 간 메시지 id */
  messageId?: string | null;
  /** 팀원 그룹: 그룹 공지 id */
  crewNoticeId?: string | null;
  senderId?: string | null;
  senderName: string;
  createdAt: string;
  /** 마지막으로 알림·다시 보내기가 간 때 — 이 값이 바뀌면 「나중에」를 눌렀어도 다시 띄운다 */
  promptedAt: string;
  content: string;
  imageCount?: number;
  fileCount?: number;
  /** 「확인했습니다」를 눌러야 닫히는 공지 */
  ackRequired?: boolean;
};

function parsePrompt(data: unknown): NoticePrompt | null {
  const p = (data as { prompt?: unknown } | null)?.prompt as Partial<NoticePrompt> | null | undefined;
  if (!p || typeof p !== 'object' || typeof p.batchId !== 'string') return null;
  return {
    batchId: p.batchId,
    messageId: typeof p.messageId === 'string' ? p.messageId : null,
    crewNoticeId: typeof p.crewNoticeId === 'string' ? p.crewNoticeId : null,
    senderId: typeof p.senderId === 'string' ? p.senderId : null,
    senderName: typeof p.senderName === 'string' ? p.senderName : '',
    createdAt: typeof p.createdAt === 'string' ? p.createdAt : '',
    promptedAt: typeof p.promptedAt === 'string' ? p.promptedAt : '',
    content: typeof p.content === 'string' ? p.content : '',
    imageCount: typeof p.imageCount === 'number' ? p.imageCount : 0,
    fileCount: typeof p.fileCount === 'number' ? p.fileCount : 0,
    ackRequired: p.ackRequired === true,
  };
}

/** 팀장·외부업체·마케터·팀원 그룹: 띄울 공지 안내가 있으면 돌려준다. 실패하면 null(화면은 그대로). */
export async function getNoticePrompt(token: string, scope: 'staff' | 'crew'): Promise<NoticePrompt | null> {
  try {
    const url = scope === 'crew' ? `${API}/crew/staff-notices/prompt` : `${API}/messages/notice-prompt`;
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) return null;
    return parsePrompt(await res.json().catch(() => null));
  } catch {
    return null;
  }
}

export type TeamNoticeItem = {
  batchId: string;
  messageId?: string;
  content: string;
  createdAt: string;
  senderName: string;
  attachments: MessageAttachment[];
};

/** 팀장·외부업체: 내가 받은 공지 모아보기 */
export async function listTeamNotices(
  token: string,
  cursor?: string | null,
): Promise<{ items: TeamNoticeItem[]; nextCursor: string | null }> {
  const base = `${API}/messages/team-notices${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`;
  const res = await fetch(withTeamPreviewQuery(base), { headers: headers(token) });
  if (!res.ok) throw new Error(await errorText(res, '공지를 불러오지 못했습니다.'));
  const data = await res.json();
  return { items: Array.isArray(data?.items) ? data.items : [], nextCursor: data?.nextCursor ?? null };
}

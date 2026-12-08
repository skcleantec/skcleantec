import { prisma } from '../../lib/prisma.js';
import { notifyInboxRefresh } from '../realtime/inboxNotify.js';
import { notifyMessageInboxRefresh } from '../notifications/staffAppPushDispatch.helpers.js';
import {
  NOTICE_ACK_PUSH_BODY,
  NOTICE_ACK_PUSH_TITLE,
  ackOldestCreatedAt,
  ackRemindCutoff,
} from './messageNoticeAck.logic.js';

function httpError(message: string, status: number): Error {
  return Object.assign(new Error(message), { status });
}

/** 받는 사람이 「확인했습니다」를 누른다. 읽음도 함께 남긴다. */
export async function ackNoticeMessage(tenantId: string, userId: string, messageId: string) {
  const row = await prisma.message.findFirst({
    where: { id: messageId, tenantId, receiverId: userId },
    select: { id: true, ackRequired: true, ackAt: true, readAt: true, senderId: true, batchId: true },
  });
  if (!row) throw httpError('공지를 찾을 수 없습니다.', 404);
  if (!row.ackRequired) throw httpError('확인 요청이 없는 공지입니다.', 400);
  if (row.ackAt) return { ackAt: row.ackAt.toISOString() };
  const now = new Date();
  await prisma.message.updateMany({
    where: { id: row.id, tenantId, receiverId: userId, ackAt: null },
    data: { ackAt: now, ...(row.readAt ? {} : { readAt: now }) },
  });
  // 공지 안내 창도 닫는다
  if (row.batchId) {
    await prisma.messageNoticePrompt.deleteMany({
      where: { tenantId, batchId: row.batchId, targetKind: 'user', targetId: userId },
    });
  }
  notifyInboxRefresh([userId, row.senderId]);
  return { ackAt: now.toISOString() };
}

/** 관리자가 이 공지의 다시 알림을 멈춘다(아직 확인 안 한 사람만) */
export async function stopNoticeAck(tenantId: string, batchId: string) {
  const now = new Date();
  const result = await prisma.message.updateMany({
    where: { tenantId, batchId, ackRequired: true, ackAt: null, ackStoppedAt: null },
    data: { ackStoppedAt: now },
  });
  await prisma.messageNoticePrompt.deleteMany({ where: { tenantId, batchId, targetKind: 'user' } });
  return { stoppedCount: result.count, stoppedAt: now.toISOString() };
}

let ackSender: typeof notifyMessageInboxRefresh = notifyMessageInboxRefresh;

/** 테스트에서 실제 휴대폰 알림 대신 기록만 하게 바꾼다. */
export function setNoticeAckSender(next: typeof notifyMessageInboxRefresh | null): void {
  ackSender = next ?? notifyMessageInboxRefresh;
}

/** 10분 지난 확인 요청 공지를 다시 알린다. 같은 줄을 두 번 알리지 않게 줄마다 먼저 차지한다. */
export async function remindPendingNoticeAcks(now = new Date()): Promise<number> {
  const cutoff = ackRemindCutoff(now);
  const rows = await prisma.message.findMany({
    where: {
      ackRequired: true,
      ackAt: null,
      ackStoppedAt: null,
      createdAt: { gte: ackOldestCreatedAt(now), lte: cutoff },
      OR: [{ ackRemindedAt: null }, { ackRemindedAt: { lte: cutoff } }],
      receiver: { isActive: true },
    },
    orderBy: { createdAt: 'asc' },
    take: 200,
    select: {
      id: true,
      tenantId: true,
      batchId: true,
      receiverId: true,
      ackRemindedAt: true,
      sender: { select: { id: true, name: true, role: true } },
    },
  });
  let sent = 0;
  for (const row of rows) {
    const claimed = await prisma.message.updateMany({
      where: {
        id: row.id,
        ackAt: null,
        ackStoppedAt: null,
        ackRemindedAt: row.ackRemindedAt,
      },
      data: { ackRemindedAt: now, ackRemindCount: { increment: 1 } },
    });
    if (claimed.count === 0) continue;
    if (row.batchId) {
      await prisma.messageNoticePrompt.upsert({
        where: {
          tenantId_batchId_targetKind_targetId: {
            tenantId: row.tenantId,
            batchId: row.batchId,
            targetKind: 'user',
            targetId: row.receiverId,
          },
        },
        create: {
          tenantId: row.tenantId,
          batchId: row.batchId,
          targetKind: 'user',
          targetId: row.receiverId,
          messageId: row.id,
          senderId: row.sender.id,
          promptedAt: now,
        },
        update: { messageId: row.id, senderId: row.sender.id, promptedAt: now },
      });
    }
    await ackSender({
      senderId: row.sender.id,
      senderName: row.sender.name,
      senderRole: row.sender.role,
      receiverIds: [row.receiverId],
      messageId: row.id,
      preview: '',
      title: NOTICE_ACK_PUSH_TITLE,
      body: NOTICE_ACK_PUSH_BODY,
    });
    sent += 1;
  }
  return sent;
}

let ackTimer: ReturnType<typeof setInterval> | null = null;

/** 1분마다 확인 — 공지마다 10분에 한 번만 알린다. MESSAGE_NOTICE_ACK_REMIND=off 이면 멈춘다. */
export function startNoticeAckReminder(): void {
  if (ackTimer) return;
  if ((process.env.MESSAGE_NOTICE_ACK_REMIND ?? '').trim().toLowerCase() === 'off') return;
  const tick = () => {
    void remindPendingNoticeAcks().catch((error) => {
      console.error('[message-notice-ack] remind failed', error instanceof Error ? error.message : error);
    });
  };
  ackTimer = setInterval(tick, 60 * 1000);
  ackTimer.unref();
}

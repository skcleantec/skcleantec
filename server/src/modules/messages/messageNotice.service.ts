import { prisma } from '../../lib/prisma.js';
import { ackPending } from './messageNoticeAck.logic.js';
import { notifyMessageInboxRefresh } from '../notifications/staffAppPushDispatch.helpers.js';
import { notifyCrewGroupsInboxRefresh } from '../crew/crewFieldRealtime.js';
import { isUserEmployedOnYmd, kstTodayYmd } from '../users/userEmployment.js';
import { countAttachmentKinds, messageListPreview, noticeIsRead, noticeReadAt } from './messageAttachment.logic.js';
import {
  NOTICE_HISTORY_MAX,
  asNoticeNames,
  canReceiveNotice,
  clipNoticeContent,
  deliverNoticePushes,
  latestByPerson,
  nextRemindAtIso,
  pickOpenNoticePrompt,
  remindCooldownError,
  remindPushCalls,
  resendPushCalls,
  resendRequestError,
  storedNoticeNames,
} from './messageNotice.logic.js';

type NoticeHistoryItem = {
  kind: 'remind' | 'resend';
  at: string;
  actorName: string;
  count: number;
  names?: string[];
};

const RECIPIENT_ROLES = ['TEAM_LEADER', 'EXTERNAL_PARTNER', 'MARKETER'] as const;

function httpError(message: string, status: number, extra?: Record<string, unknown>): Error {
  return Object.assign(new Error(message), { status, ...extra });
}

function historyKind(kind: string): 'remind' | 'resend' | null {
  if (kind === 'remind' || kind === 'resend') return kind;
  return null;
}

async function actorNameOf(tenantId: string, actorId: string): Promise<string> {
  const actor = await prisma.user.findFirst({
    where: { id: actorId, tenantId },
    select: { name: true },
  });
  const name = actor?.name?.trim() || '관리자';
  return name.slice(0, 80);
}

async function batchHasAttachments(tenantId: string, batchId: string): Promise<boolean> {
  const link = await prisma.messageAttachmentLink.findFirst({
    where: { tenantId, batchId, attachment: { tenantId } },
    select: { id: true },
  });
  return link != null;
}

async function attachmentCounts(tenantId: string, batchId: string): Promise<{ imageCount: number; fileCount: number }> {
  const links = await prisma.messageAttachmentLink.findMany({
    where: { tenantId, batchId, attachment: { tenantId } },
    select: { attachment: { select: { kind: true } } },
  });
  return countAttachmentKinds(links.map((link) => link.attachment.kind));
}

export async function loadNoticeListMeta(tenantId: string, batchIds: string[], now: Date): Promise<{
  nextRemindAt: Map<string, string | null>;
  history: Map<string, NoticeHistoryItem[]>;
}> {
  const nextRemindAt = new Map<string, string | null>();
  const history = new Map<string, NoticeHistoryItem[]>();
  for (const batchId of batchIds) {
    nextRemindAt.set(batchId, null);
    history.set(batchId, []);
  }
  if (batchIds.length === 0) return { nextRemindAt, history };
  const [reminds, actions] = await Promise.all([
    prisma.messageNoticeRemind.findMany({
      where: { tenantId, batchId: { in: batchIds } },
      select: { batchId: true, remindedAt: true },
    }),
    prisma.messageNoticeAction.findMany({
      where: { tenantId, batchId: { in: batchIds } },
      orderBy: { createdAt: 'asc' },
      select: { batchId: true, kind: true, actorName: true, count: true, names: true, createdAt: true },
    }),
  ]);
  for (const row of reminds) {
    nextRemindAt.set(row.batchId, nextRemindAtIso(row.remindedAt, now));
  }
  const grouped = new Map<string, NoticeHistoryItem[]>();
  for (const row of actions) {
    const kind = historyKind(row.kind);
    if (!kind) continue;
    const names = asNoticeNames(row.names);
    const list = grouped.get(row.batchId) ?? [];
    list.push({
      kind,
      at: row.createdAt.toISOString(),
      actorName: row.actorName,
      count: row.count,
      ...(names.length > 0 ? { names } : {}),
    });
    grouped.set(row.batchId, list);
  }
  for (const [batchId, list] of grouped) {
    history.set(batchId, list.slice(-NOTICE_HISTORY_MAX));
  }
  return { nextRemindAt, history };
}

async function employedRecipients(tenantId: string) {
  const today = kstTodayYmd();
  const users = await prisma.user.findMany({
    where: { tenantId, isActive: true, role: { in: [...RECIPIENT_ROLES] } },
    select: { id: true, name: true, role: true, hireDate: true, resignationDate: true },
  });
  return users.filter((user) => isUserEmployedOnYmd(user.hireDate, user.resignationDate, today));
}

async function activeCrewGroups(tenantId: string) {
  return prisma.teamCrewGroup.findMany({
    where: { tenantId, isActive: true },
    select: { id: true, name: true },
    orderBy: { name: 'asc' },
  });
}

export async function resendCandidates(tenantId: string, batchId: string) {
  const [sample, crewSample, people, groups, messages, crew] = await Promise.all([
    prisma.message.findFirst({
      where: { tenantId, batchId },
      select: { id: true },
    }),
    prisma.crewStaffNotice.findFirst({
      where: { batchId, group: { tenantId } },
      select: { id: true },
    }),
    employedRecipients(tenantId),
    activeCrewGroups(tenantId),
    prisma.message.findMany({
      where: { tenantId, batchId },
      select: {
        receiverId: true,
        createdAt: true,
        readAt: true,
        attachmentsViewedAt: true,
      },
    }),
    prisma.crewStaffNotice.findMany({
      where: { batchId, group: { tenantId } },
      select: { crewGroupId: true, createdAt: true, readAt: true, attachmentsViewedAt: true },
    }),
  ]);
  if (!sample && !crewSample) return null;
  const hasAttachments = await batchHasAttachments(tenantId, batchId);
  const latestPeople = latestByPerson(messages.map((row) => ({ ...row, personId: row.receiverId })));
  const latestCrew = latestByPerson(crew.map((row) => ({ ...row, personId: row.crewGroupId })));
  const personById = new Map(latestPeople.map((row) => [row.personId, row]));
  const crewById = new Map(latestCrew.map((row) => [row.personId, row]));
  return {
    people: people
      .map((user) => {
        const row = personById.get(user.id);
        return {
          userId: user.id,
          name: user.name,
          role: user.role,
          received: Boolean(row),
          readAt: row
            ? noticeReadAt({ hasAttachments, readAt: row.readAt, attachmentsViewedAt: row.attachmentsViewedAt })
            : null,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'ko')),
    crewGroups: groups.map((group) => {
      const row = crewById.get(group.id);
      return {
        crewGroupId: group.id,
        name: group.name,
        received: Boolean(row),
        readAt: row
          ? noticeReadAt({ hasAttachments, readAt: row.readAt, attachmentsViewedAt: row.attachmentsViewedAt })
          : null,
      };
    }),
  };
}

let remindSender: typeof notifyMessageInboxRefresh = notifyMessageInboxRefresh;

/** 테스트에서 실제 휴대폰 알림 대신 기록만 하게 바꾼다. */
export function setMessageNoticeRemindSender(next: typeof notifyMessageInboxRefresh | null): void {
  remindSender = next ?? notifyMessageInboxRefresh;
}

export async function remindNotice(tenantId: string, batchId: string, actorId: string, _actorRole: string) {
  const now = new Date();
  const [messages, crew, remind, hasAttachments, actorName] = await Promise.all([
    prisma.message.findMany({
      where: { tenantId, batchId, sender: { role: { in: ['ADMIN', 'MARKETER'] } } },
      select: {
        id: true,
        content: true,
        createdAt: true,
        readAt: true,
        attachmentsViewedAt: true,
        receiverId: true,
        receiver: { select: { name: true } },
        sender: { select: { id: true, name: true, role: true } },
      },
    }),
    prisma.crewStaffNotice.findMany({
      where: { batchId, group: { tenantId } },
      select: {
        id: true,
        content: true,
        createdAt: true,
        readAt: true,
        attachmentsViewedAt: true,
        crewGroupId: true,
        senderId: true,
        group: { select: { name: true } },
      },
    }),
    prisma.messageNoticeRemind.findFirst({
      where: { tenantId, batchId },
      select: { remindedAt: true },
    }),
    batchHasAttachments(tenantId, batchId),
    actorNameOf(tenantId, actorId),
  ]);
  if (messages.length === 0 && crew.length === 0) throw httpError('공지를 찾을 수 없습니다.', 404);
  const blocked = remindCooldownError(remind?.remindedAt ?? null, now);
  if (blocked) throw httpError(blocked.message, 429, { retryAfterMinutes: blocked.retryAfterMinutes });

  const unreadPeople = latestByPerson(messages.map((row) => ({ ...row, personId: row.receiverId }))).filter(
    (row) => !noticeIsRead({ hasAttachments, readAt: row.readAt, attachmentsViewedAt: row.attachmentsViewedAt }),
  );
  const unreadCrew = latestByPerson(crew.map((row) => ({ ...row, personId: row.crewGroupId }))).filter(
    (row) => !noticeIsRead({ hasAttachments, readAt: row.readAt, attachmentsViewedAt: row.attachmentsViewedAt }),
  );
  const remindedNames = [...unreadPeople.map((row) => row.receiver.name), ...unreadCrew.map((row) => row.group.name)];
  const remindedCount = remindedNames.length;
  if (remindedCount === 0) {
    return {
      remindedCount: 0,
      remindedNames: [],
      remindedAt: now.toISOString(),
      nextRemindAt: nextRemindAtIso(remind?.remindedAt ?? null, now),
    };
  }

  await prisma.$transaction(async (tx) => {
    await tx.messageNoticeRemind.upsert({
      where: { tenantId_batchId: { tenantId, batchId } },
      create: { tenantId, batchId, remindedAt: now },
      update: { remindedAt: now },
    });
    await tx.messageNoticeAction.create({
      data: {
        tenantId,
        batchId,
        kind: 'remind',
        actorId,
        actorName,
        count: remindedCount,
        names: storedNoticeNames(remindedNames),
      },
    });
    for (const row of unreadPeople) {
      await tx.messageNoticePrompt.upsert({
        where: {
          tenantId_batchId_targetKind_targetId: {
            tenantId,
            batchId,
            targetKind: 'user',
            targetId: row.receiverId,
          },
        },
        create: {
          tenantId,
          batchId,
          targetKind: 'user',
          targetId: row.receiverId,
          messageId: row.id,
          senderId: row.sender.id,
          promptedAt: now,
        },
        update: { messageId: row.id, senderId: row.sender.id, promptedAt: now },
      });
    }
    for (const row of unreadCrew) {
      await tx.messageNoticePrompt.upsert({
        where: {
          tenantId_batchId_targetKind_targetId: {
            tenantId,
            batchId,
            targetKind: 'crew',
            targetId: row.crewGroupId,
          },
        },
        create: {
          tenantId,
          batchId,
          targetKind: 'crew',
          targetId: row.crewGroupId,
          crewNoticeId: row.id,
          senderId: row.senderId,
          promptedAt: now,
        },
        update: { crewNoticeId: row.id, senderId: row.senderId, promptedAt: now },
      });
    }
  });

  await deliverNoticePushes(
    remindPushCalls(
      unreadPeople.map((row) => ({
        receiverId: row.receiverId,
        messageId: row.id,
        senderId: row.sender.id,
        senderName: row.sender.name,
        senderRole: row.sender.role,
      })),
    ),
    remindSender,
  );
  if (unreadCrew.length > 0) notifyCrewGroupsInboxRefresh(unreadCrew.map((row) => row.crewGroupId));

  return {
    remindedCount,
    remindedNames,
    remindedAt: now.toISOString(),
    nextRemindAt: new Date(now.getTime() + 60 * 60 * 1000).toISOString(),
  };
}

export async function resendNotice(
  tenantId: string,
  batchId: string,
  actorId: string,
  actorRole: string,
  userIds: string[],
  crewGroupIds: string[],
) {
  const now = new Date();
  const [origin, people, groups] = await Promise.all([
    prisma.message.findFirst({
      where: { tenantId, batchId, sender: { role: { in: ['ADMIN', 'MARKETER'] } } },
      orderBy: { createdAt: 'asc' },
      select: { content: true },
    }),
    employedRecipients(tenantId),
    activeCrewGroups(tenantId),
  ]);
  const crewOrigin = origin
    ? null
    : await prisma.crewStaffNotice.findFirst({
        where: { batchId, group: { tenantId } },
        orderBy: { createdAt: 'asc' },
        select: { content: true },
      });
  if (!origin && !crewOrigin) throw httpError('공지를 찾을 수 없습니다.', 404);
  const content = origin?.content ?? crewOrigin?.content ?? '';
  const allowedUsers = new Map(people.filter((user) => canReceiveNotice(user.role)).map((user) => [user.id, user]));
  const allowedCrew = new Map(groups.map((group) => [group.id, group]));
  const uniqueUsers = [...new Set(userIds)];
  const uniqueCrew = [...new Set(crewGroupIds)];
  const prompts = await prisma.messageNoticePrompt.findMany({
    where: {
      tenantId,
      batchId,
      OR: [
        { targetKind: 'user', targetId: { in: uniqueUsers.length > 0 ? uniqueUsers : ['__none__'] } },
        { targetKind: 'crew', targetId: { in: uniqueCrew.length > 0 ? uniqueCrew : ['__none__'] } },
      ],
    },
    select: { targetKind: true, targetId: true, lastResendAt: true },
  });
  const lastResendAt = new Map(prompts.map((row) => [`${row.targetKind}:${row.targetId}`, row.lastResendAt]));
  const problem = resendRequestError({
    userIds: uniqueUsers,
    crewGroupIds: uniqueCrew,
    allowedUserIds: new Set(allowedUsers.keys()),
    allowedCrewIds: new Set(allowedCrew.keys()),
    lastResendAt,
    now,
  });
  if (problem === 'empty') throw httpError('보낼 사람을 선택해 주세요.', 400);
  if (problem === 'forbidden') throw httpError('보낼 수 없는 사람이 포함되어 있어요.', 400);
  if (problem === 'soon') throw httpError('같은 사람에게 30초 안에 다시 보낼 수 없어요.', 409);

  const actorName = await actorNameOf(tenantId, actorId);
  const chosenUsers = uniqueUsers.map((id) => allowedUsers.get(id)!);
  const chosenCrew = uniqueCrew.map((id) => allowedCrew.get(id)!);
  const names = [...chosenUsers.map((user) => user.name), ...chosenCrew.map((group) => group.name)];

  const created = await prisma.$transaction(async (tx) => {
    const userMessages: Array<{ receiverId: string; messageId: string }> = [];
    for (const user of chosenUsers) {
      const message = await tx.message.create({
        data: { tenantId, senderId: actorId, receiverId: user.id, content, batchId },
        select: { id: true, receiverId: true },
      });
      userMessages.push({ receiverId: message.receiverId, messageId: message.id });
      await tx.messageNoticePrompt.upsert({
        where: {
          tenantId_batchId_targetKind_targetId: {
            tenantId,
            batchId,
            targetKind: 'user',
            targetId: user.id,
          },
        },
        create: {
          tenantId,
          batchId,
          targetKind: 'user',
          targetId: user.id,
          messageId: message.id,
          senderId: actorId,
          promptedAt: now,
          lastResendAt: now,
        },
        update: { messageId: message.id, senderId: actorId, promptedAt: now, lastResendAt: now },
      });
    }
    const crewIds: string[] = [];
    for (const group of chosenCrew) {
      const notice = await tx.crewStaffNotice.create({
        data: { batchId, senderId: actorId, crewGroupId: group.id, content },
        select: { id: true },
      });
      crewIds.push(group.id);
      await tx.messageNoticePrompt.upsert({
        where: {
          tenantId_batchId_targetKind_targetId: {
            tenantId,
            batchId,
            targetKind: 'crew',
            targetId: group.id,
          },
        },
        create: {
          tenantId,
          batchId,
          targetKind: 'crew',
          targetId: group.id,
          crewNoticeId: notice.id,
          senderId: actorId,
          promptedAt: now,
          lastResendAt: now,
        },
        update: { crewNoticeId: notice.id, senderId: actorId, promptedAt: now, lastResendAt: now },
      });
    }
    await tx.messageNoticeAction.create({
      data: {
        tenantId,
        batchId,
        kind: 'resend',
        actorId,
        actorName,
        count: names.length,
        names: storedNoticeNames(names),
      },
    });
    return { userMessages, crewIds };
  });

  const counts = await attachmentCounts(tenantId, batchId);
  const preview = messageListPreview(content, counts.imageCount, counts.fileCount);
  await deliverNoticePushes(
    resendPushCalls(created.userMessages, { senderId: actorId, senderName: actorName, senderRole: actorRole }, preview),
    remindSender,
  );
  if (created.crewIds.length > 0) notifyCrewGroupsInboxRefresh(created.crewIds);
  return { sentCount: names.length, names };
}

async function promptPayload(input: {
  tenantId: string;
  batchId: string;
  messageId: string | null;
  crewNoticeId: string | null;
  senderId: string;
  senderName: string;
  createdAt: Date;
  promptedAt: Date;
  content: string;
  ackRequired?: boolean;
}) {
  const counts = await attachmentCounts(input.tenantId, input.batchId);
  return {
    ackRequired: input.ackRequired === true,
    batchId: input.batchId,
    messageId: input.messageId,
    crewNoticeId: input.crewNoticeId,
    senderId: input.senderId,
    senderName: input.senderName,
    createdAt: input.createdAt.toISOString(),
    promptedAt: input.promptedAt.toISOString(),
    content: clipNoticeContent(input.content),
    imageCount: counts.imageCount,
    fileCount: counts.fileCount,
  };
}

export async function noticePromptForUser(tenantId: string, userId: string) {
  const prompts = await prisma.messageNoticePrompt.findMany({
    where: { tenantId, targetKind: 'user', targetId: userId },
    orderBy: { promptedAt: 'desc' },
    take: 40,
  });
  if (prompts.length === 0) return { prompt: null };
  const messageIds = prompts.map((row) => row.messageId).filter((id): id is string => Boolean(id));
  const messages = await prisma.message.findMany({
    where: { tenantId, receiverId: userId, id: { in: messageIds } },
    select: {
      id: true,
      batchId: true,
      content: true,
      createdAt: true,
      readAt: true,
      attachmentsViewedAt: true,
      ackRequired: true,
      ackAt: true,
      ackStoppedAt: true,
      sender: { select: { id: true, name: true } },
    },
  });
  const byId = new Map(messages.map((row) => [row.id, row]));
  const batchIds = [...new Set(messages.map((row) => row.batchId).filter((id): id is string => Boolean(id)))];
  const links = batchIds.length
    ? await prisma.messageAttachmentLink.findMany({
        where: { tenantId, batchId: { in: batchIds }, attachment: { tenantId } },
        select: { batchId: true },
      })
    : [];
  const withFiles = new Set(links.map((link) => link.batchId).filter((id): id is string => Boolean(id)));
  const picked = pickOpenNoticePrompt(
    prompts.flatMap((prompt) => {
      if (!prompt.messageId) return [];
      const message = byId.get(prompt.messageId);
      if (!message || message.batchId !== prompt.batchId) return [];
      return [
        {
          prompt,
          message,
          promptedAt: prompt.promptedAt,
          // 확인 요청 공지는 읽기만으로 닫히지 않는다 — 「확인했습니다」를 눌러야 닫힌다
          read: message.ackRequired
            ? !ackPending(message)
            : noticeIsRead({
                hasAttachments: withFiles.has(prompt.batchId),
                readAt: message.readAt,
                attachmentsViewedAt: message.attachmentsViewedAt,
              }),
        },
      ];
    }),
  );
  if (!picked) return { prompt: null };
  return {
    prompt: await promptPayload({
      tenantId,
      ackRequired: ackPending(picked.message),
      batchId: picked.prompt.batchId,
      messageId: picked.message.id,
      crewNoticeId: null,
      senderId: picked.message.sender.id,
      senderName: picked.message.sender.name,
      createdAt: picked.message.createdAt,
      promptedAt: picked.promptedAt,
      content: picked.message.content,
    }),
  };
}

export async function noticePromptForCrew(tenantId: string, crewGroupId: string) {
  const prompts = await prisma.messageNoticePrompt.findMany({
    where: { tenantId, targetKind: 'crew', targetId: crewGroupId },
    orderBy: { promptedAt: 'desc' },
    take: 40,
  });
  if (prompts.length === 0) return { prompt: null };
  const noticeIds = prompts.map((row) => row.crewNoticeId).filter((id): id is string => Boolean(id));
  const notices = await prisma.crewStaffNotice.findMany({
    where: { id: { in: noticeIds }, crewGroupId, group: { tenantId } },
    select: {
      id: true,
      batchId: true,
      content: true,
      createdAt: true,
      readAt: true,
      attachmentsViewedAt: true,
      sender: { select: { id: true, name: true } },
    },
  });
  const byId = new Map(notices.map((row) => [row.id, row]));
  const batchIds = [...new Set(notices.map((row) => row.batchId))];
  const links = batchIds.length
    ? await prisma.messageAttachmentLink.findMany({
        where: { tenantId, batchId: { in: batchIds }, attachment: { tenantId } },
        select: { batchId: true },
      })
    : [];
  const withFiles = new Set(links.map((link) => link.batchId).filter((id): id is string => Boolean(id)));
  const picked = pickOpenNoticePrompt(
    prompts.flatMap((prompt) => {
      if (!prompt.crewNoticeId) return [];
      const notice = byId.get(prompt.crewNoticeId);
      if (!notice || notice.batchId !== prompt.batchId) return [];
      return [
        {
          prompt,
          notice,
          promptedAt: prompt.promptedAt,
          read: noticeIsRead({
            hasAttachments: withFiles.has(prompt.batchId),
            readAt: notice.readAt,
            attachmentsViewedAt: notice.attachmentsViewedAt,
          }),
        },
      ];
    }),
  );
  if (!picked) return { prompt: null };
  return {
    prompt: await promptPayload({
      tenantId,
      batchId: picked.prompt.batchId,
      messageId: null,
      crewNoticeId: picked.notice.id,
      senderId: picked.notice.sender.id,
      senderName: picked.notice.sender.name,
      createdAt: picked.notice.createdAt,
      promptedAt: picked.promptedAt,
      content: picked.notice.content,
    }),
  };
}

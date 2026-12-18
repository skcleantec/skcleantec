import { prisma } from '../../lib/prisma.js';
import { maskPhonesInText as maskPhones } from '../../lib/aiChatbot.js';

/**
 * 채팅방 작업 기록 — 누가 언제 어느 방에서 무엇을 했는지 남긴다(책임 확인용). 실패해도 하던 일은 막지 않는다.
 */
export async function logRoomEvent(
  tenantId: string,
  where: { roomId?: string | null; channel: string; chatId: string; customerLabel?: string | null; operatingCompanyId?: string | null },
  userId: string | null | undefined,
  action: string,
  detail = '',
  userNameOverride?: string,
): Promise<void> {
  try {
    const u = !userNameOverride && userId ? await prisma.user.findFirst({ where: { id: userId, tenantId }, select: { name: true } }) : null;
    await prisma.aiChatbotRoomEvent.create({
      data: {
        tenantId,
        roomId: where.roomId ?? null,
        channel: where.channel,
        chatId: where.chatId,
        customerLabel: (where.customerLabel ?? '').slice(0, 40),
        operatingCompanyId: where.operatingCompanyId ?? null,
        userId: userId ?? null,
        userName: (userNameOverride ?? u?.name ?? '').slice(0, 60),
        action: action.slice(0, 20),
        detail: maskPhones(detail.replace(/\s+/g, ' ').trim()).slice(0, 300),
      },
    });
  } catch (e) {
    console.warn('[ai-chatbot] 작업 기록 실패', e instanceof Error ? e.message : e);
  }
}


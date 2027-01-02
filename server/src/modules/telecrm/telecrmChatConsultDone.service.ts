
import { prisma } from '../../lib/prisma.js';
import { appendFollowupLog } from '../order-followups/orderFollowups.service.js';
import { soomgoNicknameKey, soomgoRoomNameMatches } from './soomgoCustomerLookup.logic.js';

/**
 * 숨고·미소 채팅방 「상담완료」 — 그 방 고객의 부재·보류를 상담완료로 바꾼다(없으면 상담완료로 하나 만든다).
 * 숨고는 닉네임(+유입 숨고), 미소는 고객번호(닉네임 칸)로 찾는다. 예약(입금 완료)·처리 완료 건은 건드리지 않는다.
 */
export type ChatPlatform = 'soomgo' | 'miso';

/** 상담완료로 바꿀 수 있는(아직 진행 중인) 상태 */
const CHANGEABLE = ['REQUESTED', 'ABSENT', 'ON_HOLD', 'CHAT', 'DEPOSIT_PENDING'] as const;

type Row = { id: string; status: string; customerPhone: string; customerPhone2: string | null };

async function findRows(tenantId: string, operatingCompanyId: string, platform: ChatPlatform, key: string): Promise<Row[]> {
  if (platform === 'miso') {
    return prisma.orderFollowup.findMany({
      where: { tenantId, operatingCompanyId, nickname: key },
      select: { id: true, status: true, customerPhone: true, customerPhone2: true },
    });
  }
  const nk = soomgoNicknameKey(key);
  if (nk.length < 2) return [];
  return prisma.$queryRaw<Row[]>`
    SELECT id, status::text AS status, customer_phone AS "customerPhone", customer_phone_2 AS "customerPhone2"
    FROM order_followups
    WHERE tenant_id = ${tenantId}
      AND operating_company_id = ${operatingCompanyId}
      AND lead_source LIKE '%숨고%'
      AND regexp_replace(lower(COALESCE(nickname, '')), '\\s+', '', 'g') = ${nk}
  `;
}

export function chatConsultKey(platform: ChatPlatform, chatId: string, nickname: string): string | null {
  if (platform === 'miso') {
    const no = chatId.replace(/\D/g, '');
    return /^\d{3,12}$/.test(no) ? no : null;
  }
  const nick = nickname.trim();
  return nick.length >= 2 ? nick.slice(0, 64) : null;
}

export async function getChatConsultDone(params: {
  tenantId: string;
  operatingCompanyId: string;
  platform: ChatPlatform;
  key: string;
}): Promise<boolean> {
  const rows = await findRows(params.tenantId, params.operatingCompanyId, params.platform, params.key);
  return rows.some((r) => r.status === 'CONSULT_DONE');
}

export async function setChatConsultDone(params: {
  tenantId: string;
  operatingCompanyId: string;
  actorUserId: string;
  platform: ChatPlatform;
  key: string;
  customerName?: string | null;
  undo?: boolean;
}): Promise<{ done: boolean; changed: number; created: boolean }> {
  const rows = await findRows(params.tenantId, params.operatingCompanyId, params.platform, params.key);
  if (params.undo) {
    let changed = 0;
    for (const r of rows.filter((x) => x.status === 'CONSULT_DONE')) {
      const hasPhone = `${r.customerPhone}${r.customerPhone2 ?? ''}`.replace(/\D/g, '').length >= 4;
      const to = hasPhone ? 'ABSENT' : 'CHAT';
      await prisma.orderFollowup.update({ where: { id: r.id }, data: { status: to, handledById: params.actorUserId } });
      await appendFollowupLog(prisma, {
        followupId: r.id,
        actorId: params.actorUserId,
        action: 'STATUS',
        detail: JSON.stringify({ from: 'CONSULT_DONE', to, note: `${params.platform === 'miso' ? '미소' : '숨고'} 채팅방에서 상담완료를 되돌렸습니다.` }),
      });
      changed += 1;
    }
    return { done: false, changed, created: false };
  }
  let changed = 0;
  for (const r of rows.filter((x) => (CHANGEABLE as readonly string[]).includes(x.status))) {
    await prisma.orderFollowup.update({ where: { id: r.id }, data: { status: 'CONSULT_DONE', handledById: params.actorUserId } });
    await appendFollowupLog(prisma, {
      followupId: r.id,
      actorId: params.actorUserId,
      action: 'STATUS',
      detail: JSON.stringify({ from: r.status, to: 'CONSULT_DONE', note: `${params.platform === 'miso' ? '미소' : '숨고'} 채팅방에서 상담완료로 정리했습니다.` }),
    });
    changed += 1;
  }
  let created = false;
  if (rows.length === 0) {
    const name = params.customerName?.trim() || params.key;
    const row = await prisma.orderFollowup.create({
      data: {
        tenantId: params.tenantId,
        operatingCompanyId: params.operatingCompanyId,
        customerName: name.slice(0, 100),
        nickname: params.key,
        customerPhone: '',
        status: 'CONSULT_DONE',
        leadSource: params.platform === 'miso' ? '미소' : '숨고',
        createdById: params.actorUserId,
        handledById: params.actorUserId,
      },
      select: { id: true },
    });
    await appendFollowupLog(prisma, {
      followupId: row.id,
      actorId: params.actorUserId,
      action: 'CREATE',
      detail: JSON.stringify({ status: 'CONSULT_DONE', note: '채팅방에서 상담완료로 저장했습니다.' }),
    });
    created = true;
  }
  const done = created || changed > 0 || rows.some((r) => r.status === 'CONSULT_DONE');
  return { done, changed, created };
}

export function parseChatPlatform(raw: unknown): ChatPlatform | null {
  return raw === 'soomgo' || raw === 'miso' ? raw : null;
}


/**
 * 상담봇 대화창 「상담완료」 — 그 방 고객의 부재·보류가 있으면 함께 상담완료로 바꾼다(없으면 새로 만들지 않는다).
 * 숨고: 방 번호(sg:…)가 같고 이름(닉네임·고객명)도 같은 기록만. 미소: 고객번호가 같은 기록.
 * 예약(입금 완료)·처리 완료 건은 건드리지 않는다. 바꾼 건수를 돌려준다.
 */
export async function markRoomFollowupsConsultDone(params: {
  tenantId: string;
  operatingCompanyId: string;
  actorUserId: string;
  platform: ChatPlatform;
  chatId: string;
  customerLabel: string;
  /** 대화창에 보이던 부재·보류(이름·시기·지역으로 맞춘 것, 동명이인 아님) — 방 번호로 못 찾았을 때만 쓴다 */
  fallbackFollowupId?: string | null;
}): Promise<number> {
  const digits = params.chatId.replace(/\D/g, '');
  if (!/^\d{3,20}$/.test(digits)) return 0;
  const scope = { tenantId: params.tenantId, operatingCompanyId: params.operatingCompanyId, status: { in: [...CHANGEABLE] } };
  const found =
    params.platform === 'miso'
      ? await prisma.orderFollowup.findMany({
          where: { ...scope, OR: [{ chatKey: `miso:${digits}` }, { nickname: digits }] },
          select: { id: true, status: true, nickname: true, customerName: true },
          take: 20,
        })
      : (
          await prisma.orderFollowup.findMany({
            where: { ...scope, chatKey: `sg:${digits}` },
            select: { id: true, status: true, nickname: true, customerName: true },
            take: 20,
          })
        ).filter((r) => soomgoRoomNameMatches(params.customerLabel, [r.nickname, r.customerName]));
  // 방 번호가 붙지 않은 기록(예전 저장분)은 대화창에 「부재보류 · ○○」로 보이던 그 기록을 쓴다 — 아직 진행 중일 때만
  if (found.length === 0 && params.fallbackFollowupId) {
    const row = await prisma.orderFollowup.findFirst({
      where: { ...scope, id: params.fallbackFollowupId },
      select: { id: true, status: true, nickname: true, customerName: true },
    });
    if (row) found.push(row);
  }
  for (const r of found) {
    await prisma.orderFollowup.update({ where: { id: r.id }, data: { status: 'CONSULT_DONE', handledById: params.actorUserId } });
    await appendFollowupLog(prisma, {
      followupId: r.id,
      actorId: params.actorUserId,
      action: 'STATUS',
      detail: JSON.stringify({ from: r.status, to: 'CONSULT_DONE', note: '상담봇 대화창에서 상담완료로 정리했습니다.' }),
    });
  }
  return found.length;
}

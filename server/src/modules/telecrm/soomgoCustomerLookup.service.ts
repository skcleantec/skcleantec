import { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import { appendFollowupLog } from '../order-followups/orderFollowups.service.js';
import {
  lookupSoomgoCustomersFromRows,
  soomgoNicknameKey,
  soomgoRoomNameMatches,
  soomgoRowUsableForChat,
  toMatch,
  type SoomgoCustomerMatch,
  type SoomgoCustomerStoredRow,
  type SoomgoLookupInput,
} from './soomgoCustomerLookup.logic.js';

type RawRow = {
  id: string;
  tenantId: string;
  operatingCompanyId: string;
  status: string;
  nickname: string | null;
  customerPhone: string | null;
  customerPhone2: string | null;
  address: string | null;
  addressDetail: string | null;
  leadSource: string | null;
  updatedAt: Date;
  chatKey: string | null;
};

function toStored(row: RawRow): SoomgoCustomerStoredRow {
  return {
    ...row,
    updatedAt: row.updatedAt instanceof Date ? row.updatedAt : new Date(row.updatedAt),
  };
}

async function loadInquiries(tenantId: string, operatingCompanyId: string, keys: string[]) {
  if (keys.length === 0) return [];
  const rows = await prisma.$queryRaw<RawRow[]>`
    SELECT
      id,
      tenant_id AS "tenantId",
      operating_company_id AS "operatingCompanyId",
      status::text AS status,
      nickname,
      customer_phone AS "customerPhone",
      customer_phone_2 AS "customerPhone2",
      address,
      address_detail AS "addressDetail",
      source AS "leadSource",
      updated_at AS "updatedAt",
      crm_chat_key AS "chatKey"
    FROM inquiries
    WHERE tenant_id = ${tenantId}
      AND operating_company_id = ${operatingCompanyId}
      AND deleted_at IS NULL
      AND source LIKE '%숨고%'
      AND regexp_replace(lower(COALESCE(nickname, '')), '\\s+', '', 'g') IN (${Prisma.join(keys)})
  `;
  return rows.map(toStored);
}

// order_followups 에는 address_detail 칸이 없다(주소 한 칸) — 그 칸을 읽으려다 조회 전체가 실패했었다
async function loadFollowups(tenantId: string, operatingCompanyId: string, keys: string[]) {
  if (keys.length === 0) return [];
  const rows = await prisma.$queryRaw<RawRow[]>`
    SELECT
      id,
      tenant_id AS "tenantId",
      operating_company_id AS "operatingCompanyId",
      status::text AS status,
      nickname,
      customer_phone AS "customerPhone",
      customer_phone_2 AS "customerPhone2",
      address,
      NULL::text AS "addressDetail",
      lead_source AS "leadSource",
      updated_at AS "updatedAt",
      chat_key AS "chatKey"
    FROM order_followups
    WHERE tenant_id = ${tenantId}
      AND operating_company_id = ${operatingCompanyId}
      AND lead_source LIKE '%숨고%'
      AND regexp_replace(lower(COALESCE(nickname, '')), '\\s+', '', 'g') IN (${Prisma.join(keys)})
  `;
  return rows.map(toStored);
}

const LINK_SELECT_INQUIRY = {
  id: true,
  tenantId: true,
  operatingCompanyId: true,
  status: true,
  nickname: true,
  customerName: true,
  customerPhone: true,
  customerPhone2: true,
  address: true,
  addressDetail: true,
  source: true,
  updatedAt: true,
  crmChatKey: true,
} as const;

function inquiryStored(row: {
  id: string;
  tenantId: string;
  operatingCompanyId: string;
  status: string;
  nickname: string | null;
  customerPhone: string | null;
  customerPhone2: string | null;
  address: string | null;
  addressDetail: string | null;
  source: string | null;
  updatedAt: Date;
}): SoomgoCustomerStoredRow {
  return {
    id: row.id,
    tenantId: row.tenantId,
    operatingCompanyId: row.operatingCompanyId,
    status: String(row.status),
    nickname: row.nickname,
    customerPhone: row.customerPhone,
    customerPhone2: row.customerPhone2,
    address: row.address,
    addressDetail: row.addressDetail,
    leadSource: row.source,
    updatedAt: row.updatedAt,
  };
}

/**
 * 채팅방 번호로 묶인 기록을 먼저 본다 — 단, 「방 번호 + 이름」이 같아야 같은 고객이다.
 * 그 방의 숨고 닉네임이 기록의 닉네임·고객명 가운데 하나와 같을 때만 묶인 것으로 본다.
 * (방 번호가 다른 고객 기록에 잘못 붙어, 그 방에 들어가면 남의 정보가 뜬 일이 있었다)
 * 닉네임만으로 찾는 것은 방 번호가 없는 예전 기록(또는 같은 방 기록)에만 쓴다.
 * 1) 그 방에서 발주서를 발급한 접수
 * 2) 그 방에서 저장한 부재·보류 건(접수에 묶였으면 그 접수)
 * 3) 닉네임으로 찾은 부재·보류 건이 접수에 묶여 있으면 그 접수
 */
export async function lookupSoomgoCustomers(params: {
  tenantId: string;
  operatingCompanyId: string;
  rows: SoomgoLookupInput[];
}): Promise<SoomgoCustomerMatch[]> {
  const keys = [
    ...new Set(params.rows.map((row) => soomgoNicknameKey(row.nickname)).filter((key) => key.length >= 2)),
  ];
  const [inquiries, followups] = await Promise.all([
    loadInquiries(params.tenantId, params.operatingCompanyId, keys),
    loadFollowups(params.tenantId, params.operatingCompanyId, keys),
  ]);
  const chatKeyOf = (chatId: string) => {
    const digits = String(chatId ?? '').replace(/\D/g, '');
    return /^\d{3,20}$/.test(digits) ? `sg:${digits}` : '';
  };
  const byNickname = params.rows.flatMap((row) => {
    const key = chatKeyOf(row.chatId);
    return lookupSoomgoCustomersFromRows({
      ...params,
      rows: [row],
      inquiries: inquiries.filter((r) => soomgoRowUsableForChat(r, key)),
      followups: followups.filter((r) => soomgoRowUsableForChat(r, key)),
    });
  });
  try {
    const chatKeys = [...new Set(params.rows.map((row) => chatKeyOf(row.chatId)).filter(Boolean))];
    const nicknameFollowupIds = byNickname.filter((m) => m.kind === 'followup').map((m) => m.id);
    const scope = { tenantId: params.tenantId, operatingCompanyId: params.operatingCompanyId };
    const [chatInquiries, linkFollowups] = await Promise.all([
      chatKeys.length > 0
        ? prisma.inquiry.findMany({
            where: { ...scope, deletedAt: null, status: { not: 'CANCELLED' }, crmChatKey: { in: chatKeys } },
            orderBy: { updatedAt: 'desc' },
            select: LINK_SELECT_INQUIRY,
          })
        : Promise.resolve([]),
      chatKeys.length > 0 || nicknameFollowupIds.length > 0
        ? prisma.orderFollowup.findMany({
            where: {
              ...scope,
              OR: [
                ...(chatKeys.length > 0 ? [{ chatKey: { in: chatKeys } }] : []),
                ...(nicknameFollowupIds.length > 0 ? [{ id: { in: nicknameFollowupIds } }] : []),
              ],
            },
            orderBy: { updatedAt: 'desc' },
            select: {
              id: true,
              tenantId: true,
              operatingCompanyId: true,
              status: true,
              nickname: true,
              customerName: true,
              customerPhone: true,
              customerPhone2: true,
              address: true,
              leadSource: true,
              updatedAt: true,
              chatKey: true,
              inquiryId: true,
            },
          })
        : Promise.resolve([]),
    ]);
    const linkedInquiryIds = [...new Set(linkFollowups.map((f) => f.inquiryId).filter((id): id is string => Boolean(id)))];
    const linkedInquiries =
      linkedInquiryIds.length > 0
        ? await prisma.inquiry.findMany({
            where: { tenantId: params.tenantId, deletedAt: null, status: { not: 'CANCELLED' }, id: { in: linkedInquiryIds } },
            select: LINK_SELECT_INQUIRY,
          })
        : [];
    const inquiryById = new Map(linkedInquiries.map((row) => [row.id, row]));
    const inquiriesByChat = new Map<string, Array<(typeof chatInquiries)[number]>>();
    for (const row of chatInquiries) {
      if (!row.crmChatKey) continue;
      inquiriesByChat.set(row.crmChatKey, [...(inquiriesByChat.get(row.crmChatKey) ?? []), row]);
    }
    const followupsByChat = new Map<string, Array<(typeof linkFollowups)[number]>>();
    const followupById = new Map<string, (typeof linkFollowups)[number]>();
    for (const row of linkFollowups) {
      followupById.set(row.id, row);
      if (row.chatKey) followupsByChat.set(row.chatKey, [...(followupsByChat.get(row.chatKey) ?? []), row]);
    }
    const nicknameByChat = new Map(byNickname.map((m) => [m.chatId, m]));
    const out: SoomgoCustomerMatch[] = [];
    for (const row of params.rows) {
      const chatKey = chatKeyOf(row.chatId);
      // 방 번호가 같아도 이름(닉네임·고객명)이 같은 기록만 — 최근 것부터
      const directInquiry = chatKey
        ? (inquiriesByChat.get(chatKey) ?? []).find((r) => soomgoRoomNameMatches(row.nickname, [r.nickname, r.customerName]))
        : undefined;
      const chatFollowup = chatKey
        ? (followupsByChat.get(chatKey) ?? []).find((r) => soomgoRoomNameMatches(row.nickname, [r.nickname, r.customerName]))
        : undefined;
      if (directInquiry) {
        out.push(toMatch(row.chatId, 'inquiry', inquiryStored(directInquiry)));
        continue;
      }
      const prior = nicknameByChat.get(row.chatId);
      const followup = chatFollowup ?? (prior?.kind === 'followup' ? followupById.get(prior.id) : undefined);
      const linked = followup?.inquiryId ? inquiryById.get(followup.inquiryId) : undefined;
      if (linked) {
        out.push(toMatch(row.chatId, 'inquiry', inquiryStored(linked)));
        continue;
      }
      if (chatFollowup && followup) {
        out.push(
          toMatch(row.chatId, 'followup', {
            id: followup.id,
            tenantId: followup.tenantId,
            operatingCompanyId: followup.operatingCompanyId,
            status: String(followup.status),
            nickname: followup.nickname,
            customerPhone: followup.customerPhone,
            customerPhone2: followup.customerPhone2,
            address: followup.address,
            addressDetail: null,
            leadSource: followup.leadSource,
            updatedAt: followup.updatedAt,
          }),
        );
        continue;
      }
      if (prior) out.push(prior);
    }
    return out;
  } catch (error) {
    console.error('[telecrm/soomgo-customers] chat link lookup failed', error instanceof Error ? error.message : error);
    return byNickname;
  }
}

export type SoomgoChatLinkMismatch = {
  kind: 'followup' | 'inquiry';
  id: string;
  /** 그 방의 숨고 닉네임(고객 갖고오기 목록에 남은 이름) */
  roomNickname: string;
  nickname: string | null;
  customerName: string | null;
  status: string;
  updatedAt: string;
};

/**
 * 방 번호가 다른 고객 기록에 잘못 붙은 것 찾기(읽기만).
 * 근거: 「고객 갖고오기」가 숨고 목록에서 읽어 둔 (방 번호, 닉네임). 그 닉네임이 기록의 닉네임·고객명 어느 쪽과도 다르면 어긋난 것으로 본다.
 * 목록에 남아 있는 방만 볼 수 있다.
 */
export async function findSoomgoChatLinkMismatches(params: {
  tenantId: string;
  operatingCompanyId: string;
}): Promise<{ checkedRooms: number; items: SoomgoChatLinkMismatch[] }> {
  const rooms = await prisma.telecrmCustomerFetchItem.findMany({
    where: { tenantId: params.tenantId, operatingCompanyId: params.operatingCompanyId, customerName: { not: null } },
    select: { chatId: true, customerName: true },
    take: 5000,
  });
  const nickByKey = new Map<string, string>();
  for (const room of rooms) {
    const digits = room.chatId.replace(/\D/g, '');
    const nick = (room.customerName ?? '').trim();
    if (/^\d{3,20}$/.test(digits) && soomgoNicknameKey(nick).length >= 2) nickByKey.set(`sg:${digits}`, nick);
  }
  const keys = [...nickByKey.keys()];
  if (keys.length === 0) return { checkedRooms: 0, items: [] };
  const scope = { tenantId: params.tenantId, operatingCompanyId: params.operatingCompanyId };
  const [followups, inquiries] = await Promise.all([
    prisma.orderFollowup.findMany({
      where: { ...scope, chatKey: { in: keys } },
      select: { id: true, chatKey: true, nickname: true, customerName: true, status: true, updatedAt: true },
    }),
    prisma.inquiry.findMany({
      where: { ...scope, deletedAt: null, crmChatKey: { in: keys } },
      select: { id: true, crmChatKey: true, nickname: true, customerName: true, status: true, updatedAt: true },
    }),
  ]);
  const items: SoomgoChatLinkMismatch[] = [];
  const add = (
    kind: 'followup' | 'inquiry',
    key: string | null,
    row: { id: string; nickname: string | null; customerName: string | null; status: unknown; updatedAt: Date },
  ) => {
    const roomNickname = key ? nickByKey.get(key) : undefined;
    if (!roomNickname || soomgoRoomNameMatches(roomNickname, [row.nickname, row.customerName])) return;
    items.push({
      kind,
      id: row.id,
      roomNickname,
      nickname: row.nickname,
      customerName: row.customerName,
      status: String(row.status),
      updatedAt: row.updatedAt.toISOString(),
    });
  };
  for (const row of followups) add('followup', row.chatKey, row);
  for (const row of inquiries) add('inquiry', row.crmChatKey, row);
  items.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
  return { checkedRooms: keys.length, items };
}

/**
 * 잘못 붙은 방 번호 떼기 — 그 방 닉네임이 기록의 닉네임·고객명과 다를 때만 뗀다(같으면 거절).
 * 기록의 다른 내용은 건드리지 않는다.
 */
export async function unlinkSoomgoChatFromRecord(params: {
  tenantId: string;
  operatingCompanyId: string;
  actorUserId: string;
  kind: 'followup' | 'inquiry';
  id: string;
  roomNickname: string;
}): Promise<{ ok: true } | { error: string }> {
  if (soomgoNicknameKey(params.roomNickname).length < 2) return { error: '그 방의 숨고 닉네임을 넣어 주세요.' };
  const scope = { id: params.id, tenantId: params.tenantId, operatingCompanyId: params.operatingCompanyId };
  if (params.kind === 'followup') {
    const row = await prisma.orderFollowup.findFirst({ where: scope, select: { id: true, chatKey: true, nickname: true, customerName: true } });
    if (!row) return { error: '기록을 찾지 못했습니다.' };
    if (!(row.chatKey ?? '').startsWith('sg:')) return { error: '이 기록에는 숨고 방 번호가 붙어 있지 않습니다.' };
    if (soomgoRoomNameMatches(params.roomNickname, [row.nickname, row.customerName])) {
      return { error: '방 닉네임과 기록의 이름이 같아 떼지 않았습니다.' };
    }
    await prisma.orderFollowup.update({ where: { id: row.id }, data: { chatKey: null } });
    await appendFollowupLog(prisma, {
      followupId: row.id,
      actorId: params.actorUserId,
      action: 'UPSERT',
      detail: JSON.stringify({ source: 'chat_unlink', note: `다른 고객(${params.roomNickname.slice(0, 40)}) 방 번호가 잘못 붙어 있어 뗐습니다.` }),
    });
    return { ok: true };
  }
  const row = await prisma.inquiry.findFirst({
    where: { ...scope, deletedAt: null },
    select: { id: true, crmChatKey: true, nickname: true, customerName: true },
  });
  if (!row) return { error: '접수를 찾지 못했습니다.' };
  if (!(row.crmChatKey ?? '').startsWith('sg:')) return { error: '이 접수에는 숨고 방 번호가 붙어 있지 않습니다.' };
  if (soomgoRoomNameMatches(params.roomNickname, [row.nickname, row.customerName])) {
    return { error: '방 닉네임과 접수의 이름이 같아 떼지 않았습니다.' };
  }
  await prisma.inquiry.update({ where: { id: row.id }, data: { crmChatKey: null } });
  return { ok: true };
}

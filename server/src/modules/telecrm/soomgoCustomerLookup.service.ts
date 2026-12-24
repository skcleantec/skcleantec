import { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import {
  lookupSoomgoCustomersFromRows,
  soomgoNicknameKey,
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
      updated_at AS "updatedAt"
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
      updated_at AS "updatedAt"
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
 * 채팅방 번호로 묶인 기록을 먼저 본다 — 이름(닉네임)이 달라도 같은 방이면 같은 고객이다.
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
  const byNickname = lookupSoomgoCustomersFromRows({ ...params, inquiries, followups });
  try {
    const chatKeyOf = (chatId: string) => {
      const digits = String(chatId ?? '').replace(/\D/g, '');
      return /^\d{3,20}$/.test(digits) ? `sg:${digits}` : '';
    };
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
    const inquiryByChat = new Map<string, (typeof chatInquiries)[number]>();
    for (const row of chatInquiries) if (row.crmChatKey && !inquiryByChat.has(row.crmChatKey)) inquiryByChat.set(row.crmChatKey, row);
    const followupByChat = new Map<string, (typeof linkFollowups)[number]>();
    const followupById = new Map<string, (typeof linkFollowups)[number]>();
    for (const row of linkFollowups) {
      followupById.set(row.id, row);
      if (row.chatKey && !followupByChat.has(row.chatKey)) followupByChat.set(row.chatKey, row);
    }
    const nicknameByChat = new Map(byNickname.map((m) => [m.chatId, m]));
    const out: SoomgoCustomerMatch[] = [];
    for (const row of params.rows) {
      const chatKey = chatKeyOf(row.chatId);
      const directInquiry = chatKey ? inquiryByChat.get(chatKey) : undefined;
      if (directInquiry) {
        out.push(toMatch(row.chatId, 'inquiry', inquiryStored(directInquiry)));
        continue;
      }
      const prior = nicknameByChat.get(row.chatId);
      const followup =
        (chatKey ? followupByChat.get(chatKey) : undefined) ??
        (prior?.kind === 'followup' ? followupById.get(prior.id) : undefined);
      const linked = followup?.inquiryId ? inquiryById.get(followup.inquiryId) : undefined;
      if (linked) {
        out.push(toMatch(row.chatId, 'inquiry', inquiryStored(linked)));
        continue;
      }
      if (chatKey && followupByChat.has(chatKey) && followup) {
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

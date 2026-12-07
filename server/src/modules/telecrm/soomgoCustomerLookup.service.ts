import { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import {
  lookupSoomgoCustomersFromRows,
  soomgoNicknameKey,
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
  return lookupSoomgoCustomersFromRows({ ...params, inquiries, followups });
}

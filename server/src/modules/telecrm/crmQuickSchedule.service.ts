import { Prisma, type InquiryStatus, type OrderFollowupStatus } from '@prisma/client';
import { kstText } from '../../lib/kstText.js';
import { prisma } from '../../lib/prisma.js';
import { normalizeKrPhoneDigits } from '../cs/matchInquiryForCs.js';
import { addDaysToKstYmd, kstTodayYmd } from '../inquiries/inquiryListDateRange.js';
import { classifyPreferredAnswer, type PreferredKind } from './crmQuickScheduleClassify.js';

/** 지금 진행 중인 예약. 완료·CS 는 재문의로 보고 빼지 않는다. */
const BOOKED_INQUIRY_STATUSES: InquiryStatus[] = [
  'RECEIVED',
  'DEPOSIT_PENDING',
  'DEPOSIT_COMPLETED',
  'ORDER_FORM_PENDING',
  'ASSIGNED',
  'IN_PROGRESS',
];

const CLOSED_FOLLOWUP_STATUSES: OrderFollowupStatus[] = ['RESERVED', 'FULFILLED', 'OTHER_COMPANY_HIRED'];

export type QuickScheduleLeadInput = {
  operatingCompanyId: string;
  customerName?: string;
  nickname?: string;
  customerPhone?: string;
  leadSource?: string;
  preferredAnswerRaw?: string;
  serviceType?: string;
  address?: string;
  areaPyeong?: number | null;
};

export async function saveQuickScheduleLead(
  tenantId: string,
  userId: string,
  input: QuickScheduleLeadInput,
): Promise<{ saved: boolean }> {
  const brand = await prisma.operatingCompany.findFirst({
    where: { id: input.operatingCompanyId, tenantId },
    select: { id: true },
  });
  if (!brand) return { saved: false };
  const digits = normalizeKrPhoneDigits(input.customerPhone ?? '');
  if (digits.length < 8) return { saved: false };
  const source = input.leadSource === '미소' ? '미소' : input.leadSource === '숨고' ? '숨고' : '';
  if (!source) return { saved: false };
  const fetchedAt = new Date();
  const raw = String(input.preferredAnswerRaw ?? '').trim().slice(0, 2000);
  const classified = classifyPreferredAnswer(raw, fetchedAt);
  const name = String(input.customerName ?? '').trim().slice(0, 128) || '이름 없음';
  const nickname = String(input.nickname ?? '').trim().slice(0, 128) || null;
  const phone = String(input.customerPhone ?? '').trim().slice(0, 32) || digits;
  const serviceType = String(input.serviceType ?? '').trim().slice(0, 128) || null;
  const address = String(input.address ?? '').trim().slice(0, 500) || null;
  const area =
    input.areaPyeong != null && Number.isFinite(input.areaPyeong) ? Math.round(input.areaPyeong * 10) / 10 : null;
  await prisma.crmQuickScheduleLead.upsert({
    where: {
      tenantId_operatingCompanyId_customerPhoneDigits: {
        tenantId,
        operatingCompanyId: brand.id,
        customerPhoneDigits: digits.slice(0, 20),
      },
    },
    create: {
      tenantId,
      operatingCompanyId: brand.id,
      customerName: name,
      nickname,
      customerPhone: phone,
      customerPhoneDigits: digits.slice(0, 20),
      leadSource: source,
      preferredAnswerRaw: raw,
      preferredKind: classified.kind,
      preferredYmd: classified.ymd,
      serviceType,
      address,
      areaPyeong: area,
      fetchedAt,
      fetchedByUserId: userId,
    },
    update: {
      customerName: name,
      nickname,
      customerPhone: phone,
      leadSource: source,
      preferredAnswerRaw: raw,
      preferredKind: classified.kind,
      preferredYmd: classified.ymd,
      serviceType,
      address,
      areaPyeong: area,
      fetchedAt,
      fetchedByUserId: userId,
    },
  });
  return { saved: true };
}

type LeadRow = {
  id: string;
  customerName: string;
  nickname: string | null;
  customerPhone: string;
  customerPhoneDigits: string;
  leadSource: string;
  preferredAnswerRaw: string;
  preferredKind: string;
  preferredYmd: string | null;
  serviceType: string | null;
  address: string | null;
  areaPyeong: number | null;
  fetchedAt: Date;
};

function kstYmdOf(at: Date): string {
  return kstText(at).slice(0, 10);
}

function inWindow(kind: string, ymd: string | null, fetchedAt: Date, today: string, until: string): boolean {
  if (kind === 'ASAP') return addDaysToKstYmd(kstYmdOf(fetchedAt), 7) >= today;
  if ((kind === 'DATE' || kind === 'WITHIN_WEEK') && ymd && ymd >= today && ymd <= until) return true;
  return false;
}

function digitsOf(raw: string | null | undefined): string {
  return normalizeKrPhoneDigits(raw ?? '');
}

async function idsByPhoneTail(table: Prisma.Sql, tenantId: string, operatingCompanyId: string, tails: string[]): Promise<string[]> {
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    SELECT id FROM ${table}
    WHERE tenant_id = ${tenantId} AND operating_company_id = ${operatingCompanyId}
      AND (right(regexp_replace(customer_phone, '[^0-9]', '', 'g'), 8) = ANY(${tails}::text[])
        OR right(regexp_replace(customer_phone_2, '[^0-9]', '', 'g'), 8) = ANY(${tails}::text[]))`;
  return rows.map((r) => r.id);
}

export async function listQuickScheduleLeads(tenantId: string, operatingCompanyId: string) {
  const brand = await prisma.operatingCompany.findFirst({
    where: { id: operatingCompanyId, tenantId },
    select: { id: true },
  });
  if (!brand) return null;
  const today = kstTodayYmd();
  const until = addDaysToKstYmd(today, 7);
  const rows = await prisma.crmQuickScheduleLead.findMany({
    where: {
      tenantId,
      operatingCompanyId: brand.id,
      preferredKind: { in: ['ASAP', 'DATE', 'WITHIN_WEEK'] },
    },
    orderBy: { fetchedAt: 'desc' },
  });
  const windowed = rows.filter((row) => inWindow(row.preferredKind, row.preferredYmd, row.fetchedAt, today, until));
  const phones = [...new Set(windowed.map((row) => row.customerPhoneDigits).filter((d) => d.length >= 8))];

  const booked = new Set<string>();
  const inquiryByPhone = new Map<string, string>();
  const followupByPhone = new Map<
    string,
    { id: string; status: OrderFollowupStatus; deferCount: number; handlerName: string | null; inquiryId: string | null; customerPhone: string; customerPhone2: string | null }
  >();

  if (phones.length > 0) {
    const inquirySince = new Date(`${addDaysToKstYmd(today, -365)}T00:00:00+09:00`);
    const leadFetchedAt = new Map(windowed.map((row) => [row.customerPhoneDigits, row.fetchedAt]));
    // 1년치 접수·부재보류를 다 가져와 견주지 않고, 전화번호 끝 8자리가 같은 것만 데이터베이스에서 먼저 고른다.
    // (번호 정리는 앞자리만 바꾸므로 끝 8자리는 늘 같다 — 정확히 같은지는 아래에서 전과 똑같이 다시 본다)
    const tails = [...new Set(phones.map((d) => d.slice(-8)))];
    const [inquiryIds, followupIds] = await Promise.all([
      idsByPhoneTail(Prisma.sql`inquiries`, tenantId, brand.id, tails),
      idsByPhoneTail(Prisma.sql`order_followups`, tenantId, brand.id, tails),
    ]);
    const [inquiries, followups] = await Promise.all([
      prisma.inquiry.findMany({
        where: {
          id: { in: inquiryIds },
          tenantId,
          operatingCompanyId: brand.id,
          deletedAt: null,
          status: { not: 'CANCELLED' },
          createdAt: { gte: inquirySince },
        },
        select: { id: true, status: true, customerPhone: true, customerPhone2: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.orderFollowup.findMany({
        where: { id: { in: followupIds }, tenantId, operatingCompanyId: brand.id },
        select: {
          id: true,
          status: true,
          deferCount: true,
          inquiryId: true,
          customerPhone: true,
          customerPhone2: true,
          updatedAt: true,
          handledBy: { select: { name: true } },
        },
        orderBy: { updatedAt: 'desc' },
      }),
    ]);
    const wanted = new Set(phones);
    for (const row of inquiries) {
      for (const raw of [row.customerPhone, row.customerPhone2]) {
        const d = digitsOf(raw);
        if (!wanted.has(d)) continue;
        const fetchedAt = leadFetchedAt.get(d);
        const active = (BOOKED_INQUIRY_STATUSES as string[]).includes(row.status);
        const completedAfterFetch = row.status === 'COMPLETED' && fetchedAt != null && row.createdAt.getTime() > fetchedAt.getTime();
        if (active || completedAfterFetch) booked.add(d);
        if (!inquiryByPhone.has(d)) inquiryByPhone.set(d, row.id);
      }
    }
    for (const row of followups) {
      for (const raw of [row.customerPhone, row.customerPhone2]) {
        const d = digitsOf(raw);
        if (!wanted.has(d)) continue;
        const fetchedAt = leadFetchedAt.get(d);
        const closedAfterFetch =
          (CLOSED_FOLLOWUP_STATUSES as string[]).includes(row.status) &&
          fetchedAt != null &&
          row.updatedAt.getTime() > fetchedAt.getTime();
        if (closedAfterFetch) booked.add(d);
        if (!followupByPhone.has(d) && !(CLOSED_FOLLOWUP_STATUSES as string[]).includes(row.status)) {
          followupByPhone.set(d, {
            id: row.id,
            status: row.status,
            deferCount: row.deferCount,
            handlerName: row.handledBy?.name?.trim() || null,
            inquiryId: row.inquiryId,
            customerPhone: row.customerPhone,
            customerPhone2: row.customerPhone2,
          });
        }
      }
    }
  }

  const open = windowed.filter((row) => !booked.has(row.customerPhoneDigits));
  const asap = open.filter((row) => row.preferredKind === 'ASAP').sort((a, b) => b.fetchedAt.getTime() - a.fetchedAt.getTime());
  const week = open
    .filter((row) => row.preferredKind !== 'ASAP')
    .sort((a, b) => (a.preferredYmd ?? '').localeCompare(b.preferredYmd ?? '') || b.fetchedAt.getTime() - a.fetchedAt.getTime());
  const ordered = [...asap, ...week];

  return {
    todayYmd: today,
    counts: { all: ordered.length, asap: asap.length, week: week.length },
    items: ordered.map((row) => toPublic(row, followupByPhone.get(row.customerPhoneDigits) ?? null, inquiryByPhone.get(row.customerPhoneDigits) ?? null)),
  };
}

function toPublic(
  row: LeadRow,
  followup: {
    id: string;
    status: OrderFollowupStatus;
    deferCount: number;
    handlerName: string | null;
    inquiryId: string | null;
    customerPhone: string;
    customerPhone2: string | null;
  } | null,
  inquiryId: string | null,
) {
  return {
    id: row.id,
    customerName: row.customerName,
    nickname: row.nickname,
    customerPhone: row.customerPhone,
    leadSource: row.leadSource,
    preferredKind: row.preferredKind as PreferredKind,
    preferredYmd: row.preferredYmd,
    preferredAnswerRaw: row.preferredAnswerRaw,
    serviceType: row.serviceType,
    address: row.address,
    areaPyeong: row.areaPyeong,
    fetchedAt: row.fetchedAt.toISOString(),
    inquiryId: followup?.inquiryId ?? inquiryId,
    followup,
  };
}

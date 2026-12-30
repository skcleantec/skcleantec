/**
 * 텔레CRM 고객 갖고오기 — 브랜드 상담사가 같이 보는 접촉 대상 목록.
 * 예약된 고객은 보낸 견적에 남은 숨고 채팅 번호로 접수·부재보류가 이어진 경우만 뺀다.
 */
import { soomgoRoomNameMatches } from './soomgoCustomerLookup.logic.js';
import type { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import { mobileQuoteChatKey } from './telecrmMobileQuote.logic.js';

export type CustomerFetchConfig = {
  include: string[];
  exclude: string[];
  photo: boolean;
  unread: boolean;
  limit: number;
  skipBooked: boolean;
  skipDoneAgain: boolean;
};

export type CustomerFetchItemDto = {
  id: string;
  chatId: string;
  customerName: string | null;
  preview: string | null;
  region: string | null;
  timeText: string | null;
  matched: string[];
  status: 'todo' | 'done';
  /** 화면에 보이는 상태 — 누가 잡은 지 30분이 안 됐으면 working */
  state: 'todo' | 'working' | 'done';
  seq: number;
  isNew: boolean;
  doneAt: string | null;
  doneByName: string | null;
  doneKind: string | null;
  claimedByName: string | null;
  claimedAt: string | null;
  claimedByMe: boolean;
  touchKind: string | null;
  touchAt: string | null;
  touchByName: string | null;
};

/** 잡은 뒤 이만큼 지나도록 저장이 없으면 다시 남은 목록으로 돌아간다 */
export const CUSTOMER_FETCH_CLAIM_MS = 30 * 60 * 1000;
const TOUCH_KINDS = ['call', 'sms', 'soomgo', 'quote'] as const;
export type CustomerFetchTouchKind = (typeof TOUCH_KINDS)[number] | 'open';

export function isCustomerFetchTouchKind(raw: unknown): raw is CustomerFetchTouchKind {
  return raw === 'open' || (TOUCH_KINDS as readonly string[]).includes(String(raw));
}

/** 잡은 지 30분 안이면 그 사람이 작업 중. DB 를 치지 않는다 */
export function customerFetchViewState(
  row: { status: string; claimedAt: Date | null },
  nowMs: number,
): 'todo' | 'working' | 'done' {
  if (row.status === 'done') return 'done';
  if (row.claimedAt && nowMs - row.claimedAt.getTime() < CUSTOMER_FETCH_CLAIM_MS) return 'working';
  return 'todo';
}

export type CustomerFetchClaimResult =
  | { claimed: true; state: CustomerFetchState }
  | { claimed: false; holderName: string | null; holderAt: string | null; state: CustomerFetchState };

export type CustomerFetchState = {
  config: CustomerFetchConfig;
  items: CustomerFetchItemDto[];
  lastScanAt: string | null;
  lastScanCount: number | null;
  added?: number;
};

export type CustomerFetchScanRow = {
  chatId: string;
  customerName: string | null;
  preview: string | null;
  region: string | null;
  timeText: string | null;
  matched: string[];
};

/** 목록에 반영하기 전의 한 줄. 테스트가 이 모양만 본다. */
export type CustomerFetchPlanItem = {
  chatId: string;
  customerName: string | null;
  preview: string | null;
  region: string | null;
  timeText: string | null;
  matched: string[];
  status: 'todo' | 'done';
  seq: number;
  isNew: boolean;
  doneAt: string | null;
  doneById: string | null;
  doneByName: string | null;
};

export const DEFAULT_CUSTOMER_FETCH_CONFIG: CustomerFetchConfig = {
  include: [],
  exclude: [],
  photo: false,
  unread: false,
  limit: 200,
  skipBooked: true,
  skipDoneAgain: true,
};

/** 부재·보류를 「예약됨」으로 보는 접수 상태와 같다. 취소·대기·보류는 빠진다. */
const BOOKED_INQUIRY_STATUSES = [
  'DEPOSIT_PENDING',
  'DEPOSIT_COMPLETED',
  'ORDER_FORM_PENDING',
  'RECEIVED',
  'ASSIGNED',
  'IN_PROGRESS',
  'COMPLETED',
  'CS_PROCESSING',
] as const;

const ITEM_CAP = 1000;

function clip(raw: unknown, max: number): string {
  return String(raw ?? '').trim().slice(0, max);
}

function wordList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const text = clip(item, 40);
    if (!text || seen.has(text)) continue;
    seen.add(text);
    out.push(text);
    if (out.length >= 60) break;
  }
  return out;
}

export function normalizeCustomerFetchConfig(raw: unknown): CustomerFetchConfig {
  const body = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const limit = Number(body.limit);
  return {
    include: wordList(body.include),
    exclude: wordList(body.exclude),
    photo: body.photo === true,
    unread: body.unread === true,
    limit: limit === 100 || limit === 500 ? limit : 200,
    skipBooked: body.skipBooked !== false,
    skipDoneAgain: body.skipDoneAgain !== false,
  };
}

function asMatched(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((item) => clip(item, 40)).filter(Boolean).slice(0, 20);
}

function previewSame(left: string | null, right: string | null): boolean {
  return (left ?? '') === (right ?? '');
}

/**
 * 스캔 한 번을 목록에 반영한다. DB를 치지 않는다.
 * 새 줄·되살린 줄은 맨 아래(seq 가 가장 큼). todo 는 미리보기만 바꾼다.
 */
export function planCustomerFetchScan(input: {
  items: CustomerFetchPlanItem[];
  rows: CustomerFetchScanRow[];
  skipDoneAgain: boolean;
  skipBooked: boolean;
  bookedChatIds: ReadonlySet<string>;
}): { items: CustomerFetchPlanItem[]; added: number } {
  const next = input.items.map((item) => ({ ...item, isNew: false, matched: [...item.matched] }));
  const byChat = new Map(next.map((item) => [item.chatId, item]));
  let maxSeq = next.reduce((max, item) => Math.max(max, item.seq), 0);
  let added = 0;
  const seen = new Set<string>();
  for (const row of input.rows) {
    if (!row.chatId || seen.has(row.chatId)) continue;
    seen.add(row.chatId);
    const booked = input.skipBooked && input.bookedChatIds.has(row.chatId);
    const current = byChat.get(row.chatId);
    if (!current) {
      if (booked) continue;
      maxSeq += 1;
      const created: CustomerFetchPlanItem = {
        chatId: row.chatId,
        customerName: row.customerName,
        preview: row.preview,
        region: row.region,
        timeText: row.timeText,
        matched: [...row.matched],
        status: 'todo',
        seq: maxSeq,
        isNew: true,
        doneAt: null,
        doneById: null,
        doneByName: null,
      };
      next.push(created);
      byChat.set(row.chatId, created);
      added += 1;
      continue;
    }
    if (current.status === 'todo') {
      current.preview = row.preview;
      current.timeText = row.timeText;
      current.matched = [...row.matched];
      continue;
    }
    if (input.skipDoneAgain && previewSame(current.preview, row.preview)) continue;
    if (booked) continue;
    maxSeq += 1;
    current.status = 'todo';
    current.isNew = true;
    current.doneAt = null;
    current.doneById = null;
    current.doneByName = null;
    current.preview = row.preview;
    current.timeText = row.timeText;
    current.matched = [...row.matched];
    current.customerName = row.customerName;
    current.region = row.region;
    current.seq = maxSeq;
    added += 1;
  }
  return { items: next, added };
}

function brandWhere(tenantId: string, operatingCompanyId: string | null): { tenantId: string; operatingCompanyId: string | null } {
  return { tenantId, operatingCompanyId };
}

function toDto(row: {
  id: string;
  chatId: string;
  customerName: string | null;
  preview: string | null;
  region: string | null;
  timeText: string | null;
  matched: Prisma.JsonValue;
  status: string;
  seq: number;
  isNew: boolean;
  doneAt: Date | null;
  doneByName: string | null;
  doneKind: string | null;
  claimedById: string | null;
  claimedByName: string | null;
  claimedAt: Date | null;
  touchKind: string | null;
  touchAt: Date | null;
  touchByName: string | null;
}, viewerId: string | null, nowMs: number): CustomerFetchItemDto {
  const state = customerFetchViewState(row, nowMs);
  return {
    id: row.id,
    chatId: row.chatId,
    customerName: row.customerName,
    preview: row.preview,
    region: row.region,
    timeText: row.timeText,
    matched: asMatched(row.matched),
    status: row.status === 'done' ? 'done' : 'todo',
    seq: row.seq,
    isNew: row.isNew,
    doneAt: row.doneAt ? row.doneAt.toISOString() : null,
    doneByName: row.doneByName,
    doneKind: row.doneKind,
    state,
    claimedByName: state === 'working' ? row.claimedByName : null,
    claimedAt: state === 'working' && row.claimedAt ? row.claimedAt.toISOString() : null,
    claimedByMe: state === 'working' && Boolean(viewerId) && row.claimedById === viewerId,
    touchKind: row.touchKind,
    touchAt: row.touchAt ? row.touchAt.toISOString() : null,
    touchByName: row.touchByName,
  };
}

/**
 * 남은 줄 가운데, 올라온 뒤에 같은 채팅 번호로 부재·보류나 접수가 저장된 줄을 완료로 넘긴다.
 * 저장 쪽 코드를 건드리지 않으려고 목록을 읽을 때 맞춘다. 실패해도 목록은 그대로 보여 준다.
 */
async function syncSavedContacts(tenantId: string, operatingCompanyId: string | null): Promise<void> {
  const where = brandWhere(tenantId, operatingCompanyId);
  const todo = await prisma.telecrmCustomerFetchItem.findMany({
    where: { ...where, status: 'todo' },
    select: { id: true, chatId: true, todoSince: true, customerName: true },
    take: ITEM_CAP,
  });
  if (todo.length === 0) return;
  const byKey = new Map<string, Array<{ id: string; todoSince: Date; customerName: string | null }>>();
  let oldest = todo[0].todoSince;
  for (const item of todo) {
    const key = mobileQuoteChatKey('soomgo', item.chatId);
    if (!key) continue;
    const list = byKey.get(key) ?? [];
    list.push({ id: item.id, todoSince: item.todoSince, customerName: item.customerName });
    byKey.set(key, list);
    if (item.todoSince < oldest) oldest = item.todoSince;
  }
  if (byKey.size === 0) return;
  const keys = [...byKey.keys()];
  const [followups, inquiries] = await Promise.all([
    prisma.orderFollowup.findMany({
      where: { tenantId, chatKey: { in: keys }, updatedAt: { gt: oldest } },
      select: { chatKey: true, updatedAt: true, nickname: true, customerName: true, createdBy: { select: { name: true } }, handledBy: { select: { name: true } } },
      orderBy: { updatedAt: 'desc' },
    }),
    prisma.inquiry.findMany({
      where: { tenantId, crmChatKey: { in: keys }, createdAt: { gt: oldest } },
      select: { crmChatKey: true, createdAt: true, nickname: true, customerName: true, createdBy: { select: { name: true } } },
      orderBy: { createdAt: 'desc' },
    }),
  ]);
  // 방 번호가 같아도 이름이 다르면 다른 고객 — 방 번호가 남의 기록에 잘못 붙어 있어도 이 고객을 「완료」로 빼지 않는다
  const sameCustomer = (item: { customerName: string | null }, row: { nickname: string | null; customerName: string | null }) =>
    !(item.customerName ?? '').trim() || soomgoRoomNameMatches(item.customerName, [row.nickname, row.customerName]);
  const hits = new Map<string, { at: Date; name: string | null; kind: 'followup' | 'inquiry' }>();
  // 접수가 부재·보류보다 앞선다(발주서까지 간 고객)
  for (const row of inquiries) {
    for (const item of byKey.get(row.crmChatKey ?? '') ?? []) {
      if (row.createdAt > item.todoSince && !hits.has(item.id) && sameCustomer(item, row)) {
        hits.set(item.id, { at: row.createdAt, name: row.createdBy?.name ?? null, kind: 'inquiry' });
      }
    }
  }
  for (const row of followups) {
    for (const item of byKey.get(row.chatKey ?? '') ?? []) {
      if (row.updatedAt > item.todoSince && !hits.has(item.id) && sameCustomer(item, row)) {
        hits.set(item.id, { at: row.updatedAt, name: row.handledBy?.name ?? row.createdBy?.name ?? null, kind: 'followup' });
      }
    }
  }
  for (const [id, hit] of hits) {
    await prisma.telecrmCustomerFetchItem.updateMany({
      where: { id, status: 'todo' },
      data: { status: 'done', doneAt: hit.at, doneById: null, doneByName: hit.name, doneKind: hit.kind, isNew: false, claimedById: null, claimedByName: null, claimedAt: null },
    });
  }
}

async function readState(
  tenantId: string,
  operatingCompanyId: string | null,
  added?: number,
  viewerId: string | null = null,
): Promise<CustomerFetchState> {
  const where = brandWhere(tenantId, operatingCompanyId);
  try {
    await syncSavedContacts(tenantId, operatingCompanyId);
  } catch (error) {
    console.warn('[customer-fetch] 저장된 접촉 맞추기를 건너뜀', error instanceof Error ? error.message : error);
  }
  const nowMs = Date.now();
  const [configRow, items] = await Promise.all([
    prisma.telecrmCustomerFetchConfig.findFirst({ where }),
    prisma.telecrmCustomerFetchItem.findMany({
      where,
      orderBy: [{ seq: 'asc' }, { createdAt: 'asc' }],
      take: ITEM_CAP,
    }),
  ]);
  const config = configRow ? normalizeCustomerFetchConfig(configRow.config) : DEFAULT_CUSTOMER_FETCH_CONFIG;
  return {
    config,
    items: items.map((row) => toDto(row, viewerId, nowMs)),
    lastScanAt: configRow?.lastScanAt ? configRow.lastScanAt.toISOString() : null,
    lastScanCount: configRow?.lastScanCount ?? null,
    ...(added != null ? { added } : {}),
  };
}

export async function assertCustomerFetchBrand(tenantId: string, raw: unknown): Promise<string | null> {
  if (raw == null || raw === '') return null;
  const id = clip(raw, 80);
  if (!id) return null;
  const brand = await prisma.operatingCompany.findFirst({ where: { id, tenantId }, select: { id: true } });
  if (!brand) {
    const error = new Error('작업 브랜드를 찾지 못했어요.');
    (error as Error & { status?: number }).status = 400;
    throw error;
  }
  return brand.id;
}

export async function getCustomerFetchState(
  tenantId: string,
  operatingCompanyId: string | null,
  viewerId: string | null = null,
): Promise<CustomerFetchState> {
  return readState(tenantId, operatingCompanyId, undefined, viewerId);
}

function notFound(): Error {
  const error = new Error('목록에서 그 고객을 찾지 못했어요.');
  (error as Error & { status?: number }).status = 404;
  return error;
}

/**
 * 「열기」 — 누른 사람 이름으로 잡는다. 남이 30분 안에 잡아 둔 줄이면 잡지 않고 누가 잡았는지 돌려준다.
 * 한 번의 조건부 갱신이라 거의 동시에 눌러도 먼저 누른 한 사람만 잡는다.
 */
export async function claimCustomerFetchItem(
  tenantId: string,
  id: string,
  actor: { id: string; name: string | null },
  force: boolean,
): Promise<CustomerFetchClaimResult> {
  const row = await prisma.telecrmCustomerFetchItem.findFirst({ where: { id, tenantId }, select: { id: true, operatingCompanyId: true } });
  if (!row) throw notFound();
  const now = new Date();
  const stale = new Date(now.getTime() - CUSTOMER_FETCH_CLAIM_MS);
  const data = { claimedById: actor.id, claimedByName: actor.name, claimedAt: now, isNew: false };
  const result = await prisma.telecrmCustomerFetchItem.updateMany({
    where: force
      ? { id: row.id, status: 'todo' }
      : { id: row.id, status: 'todo', OR: [{ claimedAt: null }, { claimedAt: { lt: stale } }, { claimedById: actor.id }] },
    data,
  });
  const state = await readState(tenantId, row.operatingCompanyId, undefined, actor.id);
  if (result.count > 0) return { claimed: true, state };
  const held = await prisma.telecrmCustomerFetchItem.findFirst({
    where: { id: row.id },
    select: { status: true, claimedByName: true, claimedAt: true, doneByName: true, doneAt: true },
  });
  const done = held?.status === 'done';
  return {
    claimed: false,
    holderName: (done ? held?.doneByName : held?.claimedByName) ?? null,
    holderAt: ((done ? held?.doneAt : held?.claimedAt) ?? null)?.toISOString() ?? null,
    state,
  };
}

/** 「놓기」 — 내가 잡은 줄만 남은 목록으로 돌려놓는다 */
export async function releaseCustomerFetchItem(
  tenantId: string,
  id: string,
  actor: { id: string },
): Promise<CustomerFetchState> {
  const row = await prisma.telecrmCustomerFetchItem.findFirst({ where: { id, tenantId }, select: { id: true, operatingCompanyId: true } });
  if (!row) throw notFound();
  await prisma.telecrmCustomerFetchItem.updateMany({
    where: { id: row.id, claimedById: actor.id },
    data: { claimedById: null, claimedByName: null, claimedAt: null },
  });
  return readState(tenantId, row.operatingCompanyId, undefined, actor.id);
}

/**
 * 목록을 거치지 않고 그 고객을 열었거나(open), 전화·문자·숨고 메시지·견적을 보냈을 때.
 * 남은 줄이면 그 사람 이름으로 잡고, 접촉 종류를 남긴다. 남이 잡고 있는 줄은 open 으로는 빼앗지 않는다.
 */
export async function touchCustomerFetchByChat(
  tenantId: string,
  operatingCompanyId: string | null,
  chatId: string,
  kind: CustomerFetchTouchKind,
  actor: { id: string; name: string | null },
): Promise<{ matched: boolean; heldByName: string | null; heldAt: string | null }> {
  const id = clip(chatId, 64);
  if (!id) return { matched: false, heldByName: null, heldAt: null };
  const row = await prisma.telecrmCustomerFetchItem.findFirst({
    where: { ...brandWhere(tenantId, operatingCompanyId), chatId: id, status: 'todo' },
    select: { id: true, claimedById: true, claimedByName: true, claimedAt: true },
  });
  if (!row) return { matched: false, heldByName: null, heldAt: null };
  const now = new Date();
  const heldByOther =
    row.claimedById != null &&
    row.claimedById !== actor.id &&
    row.claimedAt != null &&
    now.getTime() - row.claimedAt.getTime() < CUSTOMER_FETCH_CLAIM_MS;
  if (kind === 'open') {
    if (heldByOther) {
      return { matched: true, heldByName: row.claimedByName, heldAt: row.claimedAt ? row.claimedAt.toISOString() : null };
    }
    await prisma.telecrmCustomerFetchItem.update({
      where: { id: row.id },
      data: { claimedById: actor.id, claimedByName: actor.name, claimedAt: now, isNew: false },
    });
    return { matched: true, heldByName: null, heldAt: null };
  }
  await prisma.telecrmCustomerFetchItem.update({
    where: { id: row.id },
    data: {
      claimedById: actor.id,
      claimedByName: actor.name,
      claimedAt: now,
      isNew: false,
      touchKind: kind,
      touchAt: now,
      touchByName: actor.name,
    },
  });
  return { matched: true, heldByName: null, heldAt: null };
}

export async function saveCustomerFetchConfig(
  tenantId: string,
  operatingCompanyId: string | null,
  raw: unknown,
  viewerId: string | null = null,
): Promise<CustomerFetchState> {
  const config = normalizeCustomerFetchConfig(raw);
  const where = brandWhere(tenantId, operatingCompanyId);
  const existing = await prisma.telecrmCustomerFetchConfig.findFirst({ where, select: { id: true } });
  if (existing) {
    await prisma.telecrmCustomerFetchConfig.update({
      where: { id: existing.id },
      data: { config: config as unknown as Prisma.InputJsonValue },
    });
  } else {
    await prisma.telecrmCustomerFetchConfig.create({
      data: {
        tenantId,
        operatingCompanyId,
        config: config as unknown as Prisma.InputJsonValue,
      },
    });
  }
  return readState(tenantId, operatingCompanyId, undefined, viewerId);
}

/**
 * 숨고 채팅 번호가 보낸 견적의 채팅 열쇠로 접수에 이어져 있고, 그 접수가 예약된 상태면 그 채팅 번호.
 * 이어진 기록이 없으면 빈 집합 — 이름으로는 찾지 않는다.
 */
export async function bookedCustomerFetchChatIds(
  tenantId: string,
  operatingCompanyId: string | null,
  chatIds: string[],
): Promise<Set<string>> {
  const keyToChats = new Map<string, string[]>();
  for (const chatId of chatIds) {
    const key = mobileQuoteChatKey('soomgo', chatId);
    if (!key) continue;
    const list = keyToChats.get(key) ?? [];
    list.push(chatId);
    keyToChats.set(key, list);
  }
  if (keyToChats.size === 0) return new Set();
  const quotes = await prisma.telecrmConsultationQuote.findMany({
    where: {
      tenantId,
      ...(operatingCompanyId ? { operatingCompanyId } : {}),
      phone: { in: [...keyToChats.keys()] },
      OR: [{ inquiryId: { not: null } }, { followupId: { not: null } }],
    },
    select: { phone: true, inquiryId: true, followupId: true },
  });
  if (quotes.length === 0) return new Set();
  const followupIds = [...new Set(quotes.map((row) => row.followupId).filter((id): id is string => Boolean(id)))];
  const followups = followupIds.length
    ? await prisma.orderFollowup.findMany({
        where: { tenantId, id: { in: followupIds } },
        select: { id: true, inquiryId: true },
      })
    : [];
  const followupInquiry = new Map(followups.map((row) => [row.id, row.inquiryId]));
  const inquiryIds = new Set<string>();
  for (const quote of quotes) {
    if (quote.inquiryId) inquiryIds.add(quote.inquiryId);
    const via = quote.followupId ? followupInquiry.get(quote.followupId) : null;
    if (via) inquiryIds.add(via);
  }
  if (inquiryIds.size === 0) return new Set();
  const bookedInquiries = await prisma.inquiry.findMany({
    where: { tenantId, id: { in: [...inquiryIds] }, status: { in: [...BOOKED_INQUIRY_STATUSES] } },
    select: { id: true },
  });
  const bookedIds = new Set(bookedInquiries.map((row) => row.id));
  const out = new Set<string>();
  for (const quote of quotes) {
    const inquiryId = quote.inquiryId || (quote.followupId ? followupInquiry.get(quote.followupId) : null);
    if (!inquiryId || !bookedIds.has(inquiryId)) continue;
    for (const chatId of keyToChats.get(quote.phone) ?? []) out.add(chatId);
  }
  return out;
}

export function parseCustomerFetchRows(raw: unknown): CustomerFetchScanRow[] | string {
  if (!Array.isArray(raw)) return '가져온 고객 목록이 비어 있어요.';
  if (raw.length > 1500) return '한 번에 너무 많이 가져왔어요. 나눠서 다시 해 주세요.';
  const rows: CustomerFetchScanRow[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') return '고객 한 줄의 모양이 이상해요.';
    const rec = item as Record<string, unknown>;
    const chatId = clip(rec.chatId, 64);
    if (!chatId) return '고객을 구분할 번호가 없는 줄이 있어요.';
    rows.push({
      chatId,
      customerName: clip(rec.customerName, 120) || null,
      preview: typeof rec.preview === 'string' ? rec.preview.slice(0, 4000) : null,
      region: clip(rec.region, 120) || null,
      timeText: clip(rec.timeText, 40) || null,
      matched: asMatched(rec.matched),
    });
  }
  return rows;
}

export async function applyCustomerFetchScan(
  tenantId: string,
  operatingCompanyId: string | null,
  scanned: number,
  rows: CustomerFetchScanRow[],
  viewerId: string | null = null,
): Promise<CustomerFetchState> {
  const where = brandWhere(tenantId, operatingCompanyId);
  const configRow = await prisma.telecrmCustomerFetchConfig.findFirst({ where });
  const config = configRow ? normalizeCustomerFetchConfig(configRow.config) : DEFAULT_CUSTOMER_FETCH_CONFIG;
  let booked = new Set<string>();
  if (config.skipBooked) {
    try {
      booked = await bookedCustomerFetchChatIds(tenantId, operatingCompanyId, rows.map((row) => row.chatId));
    } catch (error) {
      console.warn(
        '[customer-fetch] 예약된 고객 걸러내기를 건너뜀',
        error instanceof Error ? error.message : error,
      );
      booked = new Set();
    }
  }
  const existing = await prisma.telecrmCustomerFetchItem.findMany({ where, orderBy: { seq: 'asc' } });
  const planned = planCustomerFetchScan({
    items: existing.map((row) => ({
      chatId: row.chatId,
      customerName: row.customerName,
      preview: row.preview,
      region: row.region,
      timeText: row.timeText,
      matched: asMatched(row.matched),
      status: row.status === 'done' ? 'done' : 'todo',
      seq: row.seq,
      isNew: row.isNew,
      doneAt: row.doneAt ? row.doneAt.toISOString() : null,
      doneById: row.doneById,
      doneByName: row.doneByName,
    })),
    rows,
    skipDoneAgain: config.skipDoneAgain,
    skipBooked: config.skipBooked,
    bookedChatIds: booked,
  });
  const byChat = new Map(existing.map((row) => [row.chatId, row]));
  await prisma.$transaction(async (tx) => {
    if (existing.length > 0) {
      await tx.telecrmCustomerFetchItem.updateMany({ where, data: { isNew: false } });
    }
    for (const item of planned.items) {
      const prev = byChat.get(item.chatId);
      const data = {
        customerName: item.customerName,
        preview: item.preview,
        region: item.region,
        timeText: item.timeText,
        matched: item.matched as unknown as Prisma.InputJsonValue,
        status: item.status,
        seq: item.seq,
        isNew: item.isNew,
        doneAt: item.doneAt ? new Date(item.doneAt) : null,
        doneById: item.doneById,
        doneByName: item.doneByName,
      };
      if (prev) {
        // 완료였다가 고객이 새 글을 써서 다시 올라온 줄 — 지난 접촉 표시는 지우고 지금부터 다시 센다
        const revived = prev.status === 'done' && item.status === 'todo';
        await tx.telecrmCustomerFetchItem.update({
          where: { id: prev.id },
          data: revived
            ? { ...data, doneKind: null, claimedById: null, claimedByName: null, claimedAt: null, touchKind: null, touchAt: null, touchByName: null, todoSince: new Date() }
            : data,
        });
      } else {
        await tx.telecrmCustomerFetchItem.create({
          data: { tenantId, operatingCompanyId, chatId: item.chatId, ...data },
        });
      }
    }
    const scanData = { lastScanAt: new Date(), lastScanCount: scanned, config: config as unknown as Prisma.InputJsonValue };
    if (configRow) await tx.telecrmCustomerFetchConfig.update({ where: { id: configRow.id }, data: scanData });
    else await tx.telecrmCustomerFetchConfig.create({ data: { tenantId, operatingCompanyId, ...scanData } });
  });
  return readState(tenantId, operatingCompanyId, planned.added, viewerId);
}

export async function setCustomerFetchItemStatus(
  tenantId: string,
  id: string,
  status: 'todo' | 'done',
  actor: { id: string; name: string | null },
): Promise<CustomerFetchState> {
  const row = await prisma.telecrmCustomerFetchItem.findFirst({ where: { id, tenantId }, select: { id: true, operatingCompanyId: true } });
  if (!row) {
    const error = new Error('목록에서 그 고객을 찾지 못했어요.');
    (error as Error & { status?: number }).status = 404;
    throw error;
  }
  await prisma.telecrmCustomerFetchItem.update({
    where: { id: row.id },
    data:
      status === 'done'
        ? {
            status: 'done',
            doneAt: new Date(),
            doneById: actor.id,
            doneByName: actor.name,
            doneKind: 'manual',
            isNew: false,
            claimedById: null,
            claimedByName: null,
            claimedAt: null,
          }
        : { status: 'todo', doneAt: null, doneById: null, doneByName: null, doneKind: null, todoSince: new Date() },
  });
  return readState(tenantId, row.operatingCompanyId, undefined, actor.id);
}

export async function deleteCustomerFetchItems(
  tenantId: string,
  operatingCompanyId: string | null,
  ids: string[],
  viewerId: string | null = null,
): Promise<CustomerFetchState> {
  const unique = [...new Set(ids.map((id) => id.trim()).filter(Boolean))].slice(0, 1000);
  if (unique.length === 0) {
    const error = new Error('뺄 고객을 골라 주세요.');
    (error as Error & { status?: number }).status = 400;
    throw error;
  }
  await prisma.telecrmCustomerFetchItem.deleteMany({
    where: { ...brandWhere(tenantId, operatingCompanyId), id: { in: unique } },
  });
  return readState(tenantId, operatingCompanyId, undefined, viewerId);
}

export async function clearCustomerFetch(
  tenantId: string,
  operatingCompanyId: string | null,
  scope: 'done' | 'all',
  viewerId: string | null = null,
): Promise<CustomerFetchState> {
  await prisma.telecrmCustomerFetchItem.deleteMany({
    where: { ...brandWhere(tenantId, operatingCompanyId), ...(scope === 'done' ? { status: 'done' } : {}) },
  });
  return readState(tenantId, operatingCompanyId, undefined, viewerId);
}

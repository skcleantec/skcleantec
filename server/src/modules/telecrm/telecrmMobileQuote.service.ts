import type { Prisma } from '@prisma/client';
/**
 * 마케터 앱 숨고·미소 채팅방 「견적보내기」
 *  - prepare: 평수(와 구조) → AI 견적 금액 → 브랜드 「견적보내기」 서식에 채운 글
 *  - recordSent: 고객에게 보낸 뒤 PC 처럼 「보낸 견적」 기록 (전화번호를 모르면 채팅 열쇠 + 그 고객의 부재·보류·접수에 묶음)
 */
import { prisma } from '../../lib/prisma.js';
import { computeEstimateTotalFromPyeong } from '../../lib/estimateTotal.js';
import type { SoomgoMessageStep } from '../../lib/soomgoMessagePresets.js';
import type { TelecrmConsultationQuotePayload } from '../../lib/telecrmConsultationQuote.js';
import { normalizeKrPhoneDigits } from '../cs/matchInquiryForCs.js';
import { getOrCreateEstimateConfig } from '../tenants/tenantConfigSeed.service.js';
import { predictTelecrmAiQuote } from './telecrmAiQuoteModel.service.js';
import {
  recordTelecrmConsultationQuoteSent,
  type TelecrmConsultationQuoteDto,
} from './telecrmConsultationQuote.service.js';
import { resolveTelecrmSoomgoQuoteAutoMessageForSend } from './telecrmSoomgoQuoteAutoMessage.service.js';
import {
  buildMobileQuotePayload,
  fillMobileQuoteSteps,
  mobileQuoteChatKey,
} from './telecrmMobileQuote.logic.js';

export type MobileQuotePrepareInput = {
  pyeong: number;
  propertyType?: string | null;
  isOneRoom?: boolean;
  roomCount?: number | null;
  bathroomCount?: number | null;
  balconyCount?: number | null;
  oneRoomLoft?: boolean | null;
  memoText?: string | null;
  /** 접수란 주소 — 지역 비율 규칙 */
  address?: string | null;
  customerName?: string | null;
  nickname?: string | null;
  marketerName?: string | null;
  /** 이 금액으로 보낸다(지난번 보낸 금액·직접 넣은 금액). 없으면 AI 견적 */
  amountWon?: number | null;
  /** amountWon 이 어디서 왔는지 — last: 지난번 보낸 금액 / manual: 직접 */
  amountSource?: 'last' | 'manual' | null;
};

export type MobileQuotePrepareResult = {
  totalWon: number;
  /** ai: AI 견적 / basic: 평당 단가(설정)로 계산 */
  source: 'ai' | 'basic' | 'last' | 'manual';
  /** 금액을 지난번·직접 금액으로 맞췄을 때 참고로 보여 줄 AI(또는 평당) 금액 */
  aiWon: number | null;
  parts: { label: string; amountWon: number }[];
  steps: SoomgoMessageStep[];
  /** 「견적보내기」 서식이 없거나 꺼져 있으면 false — 앱은 견적 글만 보낸다 */
  presetReady: boolean;
  paybackWon: number;
  payload: TelecrmConsultationQuotePayload;
};

export async function prepareMobileQuote(
  tenantId: string,
  operatingCompanyId: string,
  input: MobileQuotePrepareInput,
): Promise<MobileQuotePrepareResult> {
  const ai = await predictTelecrmAiQuote(tenantId, {
    operatingCompanyId,
    areaPyeong: input.pyeong,
    propertyType: input.propertyType ?? null,
    isOneRoom: input.isOneRoom === true,
    roomCount: input.roomCount ?? null,
    bathroomCount: input.bathroomCount ?? null,
    balconyCount: input.balconyCount ?? null,
    oneRoomLoft: input.oneRoomLoft ?? null,
    memoText: input.memoText ?? null,
    address: input.address ?? null,
  }).catch(() => null);

  let totalWon = ai?.amountWon ?? 0;
  let source: MobileQuotePrepareResult['source'] = 'ai';
  let parts = (ai?.parts ?? []).map((p) => ({ label: p.label, amountWon: p.amountWon }));
  if (!(totalWon > 0)) {
    // 배운 예약이 없으면 PC 와 같이 평당 단가 × 평수(최소 금액)
    const config = await getOrCreateEstimateConfig(prisma, tenantId);
    totalWon = computeEstimateTotalFromPyeong(input.pyeong, config.pricePerPyeong, config.minimumTotalAmount);
    source = 'basic';
    parts = totalWon > 0 ? [{ label: `${input.pyeong}평 기본(평당 ${config.pricePerPyeong.toLocaleString('ko-KR')}원)`, amountWon: totalWon }] : [];
  }
  const aiWon = totalWon > 0 ? totalWon : null;
  const fixed = input.amountWon != null && Number.isFinite(input.amountWon) ? Math.round(input.amountWon) : 0;
  if (fixed > 0) {
    totalWon = fixed;
    source = input.amountSource === 'last' ? 'last' : 'manual';
    parts = [{ label: source === 'last' ? '지난번 보낸 금액' : '직접 넣은 금액', amountWon: fixed }];
  }
  if (!(totalWon > 0)) throw new Error('견적 금액을 계산하지 못했어요. 평수를 확인해 주세요.');

  const preset = await resolveTelecrmSoomgoQuoteAutoMessageForSend(tenantId, operatingCompanyId).catch(() => null);
  const paybackWon = Math.max(0, Math.floor(Number(preset?.paybackWon) || 0));
  const payload = buildMobileQuotePayload(input.pyeong, totalWon);
  const ctx = {
    customerName: input.customerName,
    nickname: input.nickname,
    quoteTotalWon: totalWon,
    paybackWon,
    pyeong: payload.pyeong,
    marketerName: input.marketerName,
  };
  const presetReady = Boolean(preset?.isActive && preset.steps.length);
  const steps: SoomgoMessageStep[] = presetReady
    ? fillMobileQuoteSteps(preset!.steps as SoomgoMessageStep[], ctx)
    : [{ type: 'text', text: payload.copyText }];
  return { totalWon, source, aiWon: fixed > 0 ? aiWon : null, parts, steps, presetReady, paybackWon, payload };
}

export type MobileQuoteSentInput = {
  platform: 'soomgo' | 'miso';
  chatId: string;
  nickname?: string | null;
  phone?: string | null;
  payload: TelecrmConsultationQuotePayload;
  structure?: {
    propertyType?: string | null;
    isOneRoom?: boolean;
    roomCount?: number | null;
    bathroomCount?: number | null;
    balconyCount?: number | null;
  } | null;
};

/** 이 채팅 고객의 부재·보류·접수 찾기 — 숨고: 닉네임(숨고 유입), 미소: 닉네임 = 고객번호 */
async function findChatCustomer(tenantId: string, operatingCompanyId: string, platform: string, chatId: string, nickname: string) {
  const key = platform === 'miso' ? chatId.replace(/\D/g, '') : nickname.trim();
  if (key.length < 2) return { followup: null, inquiry: null };
  const lead = platform === 'miso' ? '미소' : '숨고';
  const [followup, inquiry] = await Promise.all([
    prisma.orderFollowup.findFirst({
      where: { tenantId, operatingCompanyId, nickname: key, OR: [{ leadSource: { contains: lead } }, { leadSource: null }] },
      orderBy: { updatedAt: 'desc' },
      select: { id: true, customerPhone: true, customerPhone2: true, inquiryId: true },
    }),
    prisma.inquiry.findFirst({
      where: { tenantId, operatingCompanyId, nickname: key },
      orderBy: { createdAt: 'desc' },
      select: { id: true, customerPhone: true, customerPhone2: true },
    }),
  ]);
  return { followup, inquiry };
}

export async function recordMobileQuoteSent(
  tenantId: string,
  operatingCompanyId: string,
  userId: string,
  input: MobileQuoteSentInput,
): Promise<TelecrmConsultationQuoteDto> {
  const { followup, inquiry } = await findChatCustomer(
    tenantId,
    operatingCompanyId,
    input.platform,
    input.chatId,
    input.nickname ?? '',
  );
  // 전화번호: 앱이 읽은 번호 → 저장된 고객 번호(일반 → 0504) → 없으면 채팅 열쇠
  const pick = (...list: (string | null | undefined)[]) =>
    list.map((p) => normalizeKrPhoneDigits(p ?? '')).find((d) => d.length >= 8) ?? '';
  const phone = pick(input.phone, followup?.customerPhone, inquiry?.customerPhone, followup?.customerPhone2, inquiry?.customerPhone2);
  return recordTelecrmConsultationQuoteSent(
    tenantId,
    operatingCompanyId,
    userId,
    phone,
    input.payload,
    input.structure
      ? {
          propertyType: input.structure.propertyType ?? null,
          isOneRoom: input.structure.isOneRoom === true,
          roomCount: input.structure.roomCount ?? null,
          bathroomCount: input.structure.bathroomCount ?? null,
          balconyCount: input.structure.balconyCount ?? null,
        }
      : null,
    {
      chatKey: mobileQuoteChatKey(input.platform, input.chatId),
      followupId: followup?.id ?? null,
      inquiryId: inquiry?.id ?? followup?.inquiryId ?? null,
    },
  );
}


/** 이 채팅 고객에게 마지막으로 보낸 견적 — 앱 견적보내기 창 위에 보여 실수로 다른 금액을 보내지 않게 */
export async function findLastSentQuoteForChat(
  tenantId: string,
  operatingCompanyId: string,
  input: { platform: 'soomgo' | 'miso'; chatId: string; nickname?: string | null; phone?: string | null },
): Promise<{ totalWon: number | null; pyeong: string | null; at: string; byName: string | null } | null> {
  const { followup, inquiry } = await findChatCustomer(tenantId, operatingCompanyId, input.platform, input.chatId, input.nickname ?? '');
  const keys = new Set<string>();
  const chatKey = mobileQuoteChatKey(input.platform, input.chatId);
  if (chatKey) keys.add(chatKey);
  for (const p of [input.phone, followup?.customerPhone, followup?.customerPhone2, inquiry?.customerPhone, inquiry?.customerPhone2]) {
    const d = normalizeKrPhoneDigits(p ?? '');
    if (d.length >= 8) keys.add(d);
  }
  const or: Prisma.TelecrmConsultationQuoteWhereInput[] = [];
  if (keys.size) or.push({ phone: { in: [...keys] } });
  if (followup?.id) or.push({ followupId: followup.id });
  if (inquiry?.id) or.push({ inquiryId: inquiry.id });
  if (!or.length) return null;
  const row = await prisma.telecrmConsultationQuote.findFirst({
    where: { tenantId, operatingCompanyId, status: 'SENT', OR: or },
    orderBy: { updatedAt: 'desc' },
    select: { payload: true, updatedAt: true, createdBy: { select: { name: true } } },
  });
  if (!row) return null;
  const pl = (row.payload ?? {}) as { grandTotalWon?: unknown; pyeong?: unknown };
  const total = typeof pl.grandTotalWon === 'number' && Number.isFinite(pl.grandTotalWon) ? Math.round(pl.grandTotalWon) : null;
  return {
    totalWon: total,
    pyeong: typeof pl.pyeong === 'string' && pl.pyeong.trim() ? pl.pyeong.trim() : null,
    at: row.updatedAt.toISOString(),
    byName: row.createdBy?.name ?? null,
  };
}

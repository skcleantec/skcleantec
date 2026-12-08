import type { TenantStatus } from '@prisma/client';
import type { AuthPayload } from '../auth/auth.middleware.js';
import { prisma } from '../../lib/prisma.js';
import {
  ALIMTALK_ALREADY_SENT_CHARGE_STATUSES,
  ALIMTALK_MODULE_ID,
  alimtalkPlanAllowsFeature,
} from '../../lib/alimtalkPolicy.js';
import { canAdminOrMarketerViewInquiry } from '../inquiry-cleaning-photos/inquiryCleaningPhotos.access.js';
import { isFeatureEnabled } from '../tenants/tenantFeatures.service.js';
import { chooseAlimtalkSendChannel } from './alimtalkBrandChannel.select.js';
import { prepareBarobillMessage } from './alimtalkBarobillMessage.js';
import { resolveAlimtalkCustomerContextFromInquiry } from './alimtalkCustomerContext.service.js';
import { CUSTOMER_CHANGE_ALREADY_SENT } from './customerChangeNotice.dedupe.js';
import { buildCustomerChangeText, type CustomerChangeSchedule } from './customerChangeNotice.text.js';
import { maskAlimtalkPhone, normalizeAlimtalkPhone } from './alimtalkPhone.js';
import { executeAlimtalkSend } from './alimtalkSend.service.js';
import { buildCustomerChangeAlimtalkVariables } from './alimtalkTemplateRegistry.js';
import { validateAlimtalkTemplateVariables } from './alimtalkVariableValidation.js';
import { isTenantAlimtalkTemplateEnabled } from './alimtalkWallet.service.js';

const TEMPLATE_CODE = 'CBISEO_CUST_CHANGE' as const;

export type CustomerChangeNotice = {
  inquiryId: string;
  changeLogId: string;
  customerName: string;
  brandName: string;
  channelLabel: string;
  changeText: string;
  previewText: string;
  phoneMasked: string;
};

export type CustomerChangeSendResult =
  | { ok: true; message: string }
  | { ok: false; status: number; error: string };

type ReadyNotice = {
  notice: CustomerChangeNotice;
  billingTenantId: string;
  tenant: { id: string; slug: string; plan: string; status: TenantStatus };
  phone: string;
  variables: Record<string, string>;
  orderFormId: string;
  sourceInquiryId: string;
  customerFacingTenantId: string;
  customerFacingOperatingCompanyId: string | null;
};

function linesFromJson(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((line): line is string => typeof line === 'string');
}

function sentMessage(customerName: string): string {
  const name = customerName.trim();
  if (!name || name === '고객') return '고객에게 변경 알림톡을 보냈습니다.';
  return `${name} 고객에게 변경 알림톡을 보냈습니다.`;
}

async function policyBlock(tenant: {
  id: string;
  status: TenantStatus;
  plan: string;
}): Promise<string | null> {
  if (tenant.status === 'SUSPENDED') return '이용이 중지된 업체입니다.';
  if (!alimtalkPlanAllowsFeature(tenant.plan)) {
    return '현재 플랜에서는 알림톡을 사용할 수 없습니다. (Standard 이상)';
  }
  const licensed = await isFeatureEnabled(tenant.id, ALIMTALK_MODULE_ID);
  if (!licensed) return '알림톡 기능이 활성화되지 않았습니다. 플랫폼에 문의해 주세요.';
  const templateOn = await isTenantAlimtalkTemplateEnabled(tenant.id, TEMPLATE_CODE);
  if (!templateOn) return '이 알림톡 서식이 꺼져 있어 발송할 수 없습니다.';
  return null;
}

async function assemble(params: {
  user: AuthPayload;
  viewerTenantId: string;
  inquiryId: string;
  changeLogId: string;
  lines?: string[];
  schedule?: CustomerChangeSchedule | null;
}): Promise<{ ok: true; ready: ReadyNotice } | { ok: false; status: number; error: string }> {
  if (params.user.role !== 'ADMIN' && params.user.role !== 'MARKETER') {
    return { ok: false, status: 403, error: '권한이 없습니다.' };
  }
  if (!(await canAdminOrMarketerViewInquiry(params.user, params.inquiryId))) {
    return { ok: false, status: 403, error: '권한이 없습니다.' };
  }

  const log = await prisma.inquiryChangeLog.findFirst({
    where: {
      id: params.changeLogId,
      inquiryId: params.inquiryId,
      inquiry: { tenantId: params.viewerTenantId },
    },
    select: { id: true, lines: true },
  });
  if (!log) return { ok: false, status: 404, error: '변경 이력을 찾을 수 없습니다.' };

  const saved = await prisma.inquiry.findFirst({
    where: { id: params.inquiryId, tenantId: params.viewerTenantId },
    select: { preferredDate: true, preferredTime: true },
  });
  const lines = params.lines ?? linesFromJson(log.lines);
  const schedule = params.schedule ?? {
    date: saved?.preferredDate ?? null,
    timeSlot: saved?.preferredTime ?? null,
  };
  const changeText = buildCustomerChangeText(lines, schedule);
  if (!changeText) return { ok: false, status: 400, error: '고객에게 알릴 변경 내용이 없습니다.' };

  const ctx = await resolveAlimtalkCustomerContextFromInquiry(params.inquiryId);
  if ('error' in ctx) return { ok: false, status: 400, error: '발주서를 제출한 고객만 변경 알림톡을 보낼 수 있습니다.' };
  if (!ctx.order.submittedAt) {
    return { ok: false, status: 400, error: '발주서를 제출한 고객만 변경 알림톡을 보낼 수 있습니다.' };
  }

  const blocked = await policyBlock(ctx.billingTenant);
  if (blocked) return { ok: false, status: 400, error: blocked };

  const phone = normalizeAlimtalkPhone(ctx.inquiry.customerPhone || ctx.order.customerPhone);
  if (!phone) return { ok: false, status: 400, error: '고객 연락처가 없거나 형식이 올바르지 않습니다.' };

  const template = await prisma.alimtalkTemplate.findFirst({
    where: { code: TEMPLATE_CODE },
    select: {
      provider: true,
      barobillStatus: true,
      barobillContent: true,
      barobillTitle: true,
      barobillButtonsJson: true,
      barobillSmsSubject: true,
      barobillSmsMessage: true,
    },
  });
  if (!template || template.provider !== 'barobill') {
    return { ok: false, status: 400, error: '알림톡 서식 심사가 끝나지 않았습니다.' };
  }

  const channel = ctx.customerFacingOperatingCompanyId
    ? await prisma.alimtalkBrandChannel.findFirst({
        where: {
          tenantId: ctx.billingTenantId,
          operatingCompanyId: ctx.customerFacingOperatingCompanyId,
        },
        select: {
          status: true,
          providerChannelId: true,
          templates: {
            where: { templateCode: TEMPLATE_CODE },
            select: { status: true, providerTemplateName: true, content: true, title: true, buttonsJson: true },
            take: 1,
          },
        },
      })
    : null;
  const brandRow = channel?.templates[0] ?? null;
  const choice = chooseAlimtalkSendChannel({
    channel: channel ? { status: channel.status, providerChannelId: channel.providerChannelId } : null,
    template: brandRow,
    templateCode: TEMPLATE_CODE,
  });

  const useBrand = choice.route === 'brand';
  const content = useBrand ? (brandRow?.content ?? '') : (template.barobillContent ?? '');
  const title = useBrand ? (brandRow?.title ?? '') : (template.barobillTitle ?? '');
  const buttons = useBrand ? brandRow?.buttonsJson ?? null : template.barobillButtonsJson;
  if (useBrand) {
    if (!content.trim()) return { ok: false, status: 400, error: '알림톡 서식 심사가 끝나지 않았습니다.' };
  } else if (template.barobillStatus !== 3 || !content.trim()) {
    return { ok: false, status: 400, error: '알림톡 서식 심사가 끝나지 않았습니다.' };
  }

  const variables = await buildCustomerChangeAlimtalkVariables({
    order: ctx.order,
    tenant: ctx.customerFacingTenant,
    inquiry: ctx.inquiry,
    brandOperatingCompany: ctx.brandOperatingCompany,
    brandOperatingCompanyId: ctx.customerFacingOperatingCompanyId,
    changeText,
  });
  const variableError = validateAlimtalkTemplateVariables(TEMPLATE_CODE, variables);
  if (variableError) return { ok: false, status: 400, error: variableError };
  if (content.includes('#{업체명}') && !variables['#{업체명}']?.trim()) {
    return { ok: false, status: 400, error: '업체명이 없습니다. 접수 영업 브랜드·업체등록 정보를 확인해 주세요.' };
  }

  const prepared = prepareBarobillMessage(
    {
      barobillContent: content,
      barobillTitle: title,
      barobillButtonsJson: buttons,
      barobillSmsSubject: template.barobillSmsSubject,
      barobillSmsMessage: template.barobillSmsMessage,
    },
    variables,
  );
  if (!prepared.ok) return { ok: false, status: 400, error: prepared.error };

  const customerName = (ctx.inquiry.customerName || ctx.order.customerName || '').trim() || '고객';
  const brandName = variables['#{브랜드명}']?.trim() || '업체';
  const previewText = prepared.message.title.trim()
    ? `${prepared.message.title.trim()}\n${prepared.message.message}`
    : prepared.message.message;

  return {
    ok: true,
    ready: {
      notice: {
        inquiryId: params.inquiryId,
        changeLogId: log.id,
        customerName,
        brandName,
        channelLabel: useBrand ? `${brandName} 채널` : '청소비서 채널',
        changeText,
        previewText,
        phoneMasked: maskAlimtalkPhone(phone),
      },
      billingTenantId: ctx.billingTenantId,
      tenant: ctx.billingTenant,
      phone,
      variables,
      orderFormId: ctx.order.id,
      sourceInquiryId: ctx.inquiry.id,
      customerFacingTenantId: ctx.customerFacingTenant.id,
      customerFacingOperatingCompanyId: ctx.customerFacingOperatingCompanyId,
    },
  };
}

/** 저장 응답에 붙일 안내. 보낼 조건이 아니면 null. */
export async function loadCustomerChangeNotice(params: {
  user: AuthPayload;
  viewerTenantId: string;
  inquiryId: string;
  changeLogId: string;
  lines?: string[];
  schedule?: CustomerChangeSchedule | null;
}): Promise<CustomerChangeNotice | null> {
  const built = await assemble(params);
  if (!built.ok) return null;
  return built.ready.notice;
}

export async function sendCustomerChangeAlimtalk(params: {
  user: AuthPayload;
  viewerTenantId: string;
  inquiryId: string;
  changeLogId: string;
}): Promise<CustomerChangeSendResult> {
  const built = await assemble(params);
  if (!built.ok) return built;

  const already = await prisma.alimtalkSendLog.findFirst({
    where: {
      tenantId: built.ready.billingTenantId,
      changeLogId: params.changeLogId,
      templateCode: TEMPLATE_CODE,
      chargeStatus: { in: [...ALIMTALK_ALREADY_SENT_CHARGE_STATUSES] },
    },
    select: { id: true },
  });
  if (already) return { ok: false, status: 409, error: CUSTOMER_CHANGE_ALREADY_SENT };

  const sent = await executeAlimtalkSend({
    billingTenantId: built.ready.billingTenantId,
    tenant: built.ready.tenant,
    templateCode: TEMPLATE_CODE,
    toPhone: built.ready.phone,
    variables: built.ready.variables,
    orderFormId: built.ready.orderFormId,
    inquiryId: built.ready.sourceInquiryId,
    customerFacingTenantId: built.ready.customerFacingTenantId,
    customerFacingOperatingCompanyId: built.ready.customerFacingOperatingCompanyId,
    changeLogId: params.changeLogId,
  });
  if (!sent.ok) {
    const status = sent.error === CUSTOMER_CHANGE_ALREADY_SENT ? 409 : 400;
    return { ok: false, status, error: sent.error };
  }
  return { ok: true, message: sentMessage(built.ready.notice.customerName) };
}

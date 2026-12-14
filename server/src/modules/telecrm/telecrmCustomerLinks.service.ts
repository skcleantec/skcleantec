import { prisma } from '../../lib/prisma.js';
import { kstYmdFromDate } from '../inquiries/happyCall.helpers.js';
import { parseOperatingCompanyConfig } from '../operating-companies/operatingCompany.schema.js';
import {
  buildTelecrmCustomerLinks,
  type TelecrmCustomerLinkCopy,
  type TelecrmCustomerLinksDto,
} from './telecrmCustomerLinks.logic.js';

const copySelect = {
  formTitle: true,
  priceLabel: true,
  reviewEventText: true,
  footerNotice1: true,
  footerNotice2: true,
  customerLinkTotalLine: true,
  customerLinkBalanceLine: true,
  customerLinkScheduleLine: true,
  customerLinkTimeDetailLine: true,
  customerLinkOrderIntro: true,
  customerLinkCsNotice: true,
  customerLinkCsUrlLabel: true,
  customerLinkPaybackBlock: true,
  customerLinkMessageTemplate: true,
} as const;

export async function loadTelecrmCustomerLinks(
  tenantId: string,
  inquiryId: string,
  origin: string,
): Promise<TelecrmCustomerLinksDto | null> {
  const inquiry = await prisma.inquiry.findFirst({
    where: { id: inquiryId, tenantId },
    select: {
      customerName: true,
      preferredDate: true,
      preferredTime: true,
      preferredTimeDetail: true,
      serviceTotalAmount: true,
      serviceDepositAmount: true,
      serviceBalanceAmount: true,
      tenant: { select: { name: true, slug: true } },
      operatingCompany: { select: { id: true, name: true, slug: true, config: true } },
      orderForm: {
        select: {
          token: true,
          submittedAt: true,
          reviewPaybackToken: true,
          totalAmount: true,
          depositAmount: true,
          balanceAmount: true,
          preferredDate: true,
          preferredTime: true,
          preferredTimeDetail: true,
          optionNote: true,
          operatingCompany: { select: { id: true, name: true, slug: true, config: true } },
        },
      },
    },
  });
  if (!inquiry) return null;

  const brand = inquiry.orderForm?.operatingCompany ?? inquiry.operatingCompany;
  // 고객에게 보이는 브랜드 이름 — 브랜드 설정의 표시 이름이 먼저(웹 발주서 메시지와 같게)
  const brandName =
    (brand ? parseOperatingCompanyConfig(brand.config).branding?.displayName?.trim() : '') ||
    brand?.name?.trim() ||
    inquiry.tenant.name?.trim() ||
    '';
  const brandId = brand?.id;
  const [tenantCopy, brandCopy] = await Promise.all([
    prisma.orderFormConfig.findFirst({ where: { tenantId }, select: copySelect }),
    brandId
      ? prisma.orderFormBrandCustomerLinkConfig.findFirst({
          where: { tenantId, operatingCompanyId: brandId },
          select: copySelect,
        })
      : Promise.resolve(null),
  ]);
  const copy = mergeCopy(tenantCopy, brandCopy);
  const order = inquiry.orderForm;
  return buildTelecrmCustomerLinks({
    origin,
    tenantSlug: inquiry.tenant.slug,
    brandSlug: brand?.slug ?? null,
    brandName,
    customerName: inquiry.customerName,
    orderToken: order?.token ?? null,
    submittedAt: order?.submittedAt ?? null,
    reviewPaybackToken: order?.reviewPaybackToken ?? null,
    totalAmount: inquiry.serviceTotalAmount ?? order?.totalAmount ?? null,
    depositAmount: inquiry.serviceDepositAmount ?? order?.depositAmount ?? null,
    balanceAmount: inquiry.serviceBalanceAmount ?? order?.balanceAmount ?? null,
    preferredDate: order?.preferredDate?.trim() || (inquiry.preferredDate ? kstYmdFromDate(inquiry.preferredDate) : null),
    preferredTime: inquiry.preferredTime ?? order?.preferredTime ?? null,
    preferredTimeDetail: inquiry.preferredTimeDetail ?? order?.preferredTimeDetail ?? null,
    optionNote: order?.optionNote ?? null,
    copy,
  });
}

function mergeCopy(
  tenantCopy: TelecrmCustomerLinkCopy | null,
  brandCopy: TelecrmCustomerLinkCopy | null,
): TelecrmCustomerLinkCopy {
  if (!brandCopy) return tenantCopy ?? {};
  return {
    formTitle: tenantCopy?.formTitle,
    priceLabel: tenantCopy?.priceLabel,
    reviewEventText: tenantCopy?.reviewEventText,
    footerNotice1: tenantCopy?.footerNotice1,
    footerNotice2: tenantCopy?.footerNotice2,
    customerLinkTotalLine: brandCopy.customerLinkTotalLine ?? tenantCopy?.customerLinkTotalLine,
    customerLinkBalanceLine: brandCopy.customerLinkBalanceLine ?? tenantCopy?.customerLinkBalanceLine,
    customerLinkScheduleLine: brandCopy.customerLinkScheduleLine ?? tenantCopy?.customerLinkScheduleLine,
    customerLinkTimeDetailLine: brandCopy.customerLinkTimeDetailLine ?? tenantCopy?.customerLinkTimeDetailLine,
    customerLinkOrderIntro: brandCopy.customerLinkOrderIntro ?? tenantCopy?.customerLinkOrderIntro,
    customerLinkCsNotice: brandCopy.customerLinkCsNotice ?? tenantCopy?.customerLinkCsNotice,
    customerLinkCsUrlLabel: brandCopy.customerLinkCsUrlLabel ?? tenantCopy?.customerLinkCsUrlLabel,
    customerLinkPaybackBlock: brandCopy.customerLinkPaybackBlock ?? tenantCopy?.customerLinkPaybackBlock,
    customerLinkMessageTemplate: brandCopy.customerLinkMessageTemplate ?? tenantCopy?.customerLinkMessageTemplate,
  };
}

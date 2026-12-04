import { prisma } from '../../lib/prisma.js';
import { buildTelecrmOrderFormUrl } from './telecrmCustomerLinks.logic.js';

/** 접수에 연결된 발주서 공개 링크 (SMS `{발주서링크}` 치환용) */
export async function resolveTelecrmOrderFormLink(
  tenantId: string,
  inquiryId: string,
  origin: string,
): Promise<string | null> {
  const inquiry = await prisma.inquiry.findFirst({
    where: { id: inquiryId, tenantId },
    select: {
      orderForm: {
        select: {
          token: true,
          operatingCompany: { select: { slug: true } },
        },
      },
      operatingCompany: { select: { slug: true } },
      tenant: { select: { slug: true } },
    },
  });
  const token = inquiry?.orderForm?.token;
  if (!inquiry || !token) return null;
  const brandSlug =
    inquiry.orderForm?.operatingCompany?.slug?.trim() ||
    inquiry.operatingCompany?.slug?.trim() ||
    '';
  return buildTelecrmOrderFormUrl({
    origin,
    token,
    tenantSlug: inquiry.tenant.slug,
    brandSlug,
  });
}

/** PC `getOrderFormPublicUrl`·`getReviewPaybackPublicUrl`·`getCsPublicUrl` 과 같은 공개 주소. */

const COPY = {
  priceLabel: '(특가)',
  reviewEventText: '* 리뷰 별5점 이벤트 참여, 1만원 입금',
  footerNotice1: '‼️ 청소 전일 저녁, 담당 팀장 연락 드림',
  footerNotice2: '❌ 연락 없을 시, 본사 확인 요청 필수',
  formTitle: '입주청소 발주서',
  orderIntro: '아래 링크에서 예약확정서를 작성해 주세요.',
  totalLine: '총 금액 {{amount}}원 {{priceLabel}}',
  balanceLine: '잔금 {{balance}}원, 예약금 {{deposit}}원',
  scheduleLine: '청소일시: {{date}} ({{timeSlot}})',
  timeDetailLine: '희망 시각: {{timeDetail}}',
  csNotice:
    '청소 후 청소팀 태도, 고객 불편 관련 신고는 본사에 직접 요청해주시면 바로 시정처리 해드리겠습니다.',
  csUrlLabel: '신고 URL:',
  paybackBlock: `★ 리뷰 페이백 신청 (전화·카톡 확인 없이 링크에서만 접수됩니다)
리뷰 작성 후 반드시 아래 링크에 접속해 캡처·계좌를 등록해 주세요.
전화나 메시지로 보내주시면 확인이 지연될 수 있습니다.

페이백 신청: {{paybackLink}}`,
} as const;

export type TelecrmCustomerLinkCopy = {
  formTitle?: string | null;
  priceLabel?: string | null;
  reviewEventText?: string | null;
  footerNotice1?: string | null;
  footerNotice2?: string | null;
  customerLinkTotalLine?: string | null;
  customerLinkBalanceLine?: string | null;
  customerLinkScheduleLine?: string | null;
  customerLinkTimeDetailLine?: string | null;
  customerLinkOrderIntro?: string | null;
  customerLinkCsNotice?: string | null;
  customerLinkCsUrlLabel?: string | null;
  customerLinkPaybackBlock?: string | null;
  customerLinkMessageTemplate?: string | null;
};

export type TelecrmCustomerLinksInput = {
  origin: string;
  tenantSlug: string | null;
  brandSlug: string | null;
  brandName: string;
  customerName?: string | null;
  orderToken: string | null;
  submittedAt: Date | null;
  reviewPaybackToken: string | null;
  totalAmount: number | null;
  depositAmount: number | null;
  balanceAmount: number | null;
  preferredDate?: string | null;
  preferredTime?: string | null;
  preferredTimeDetail?: string | null;
  optionNote?: string | null;
  copy?: TelecrmCustomerLinkCopy | null;
};

export type TelecrmCustomerLinksDto = {
  orderFormUrl: string | null;
  orderFormSubmitted: boolean;
  paybackUrl: string | null;
  csUrl: string | null;
  brandName: string;
  messages: { orderForm?: string; payback?: string; cs?: string };
};

export function telecrmPublicLinkOrigin(explicit: string | null | undefined, configured: string | null | undefined): string {
  const picked = explicit?.trim() || configured?.trim() || 'https://www.cbiseo.com';
  return picked.replace(/\/$/, '');
}

/** 기존 `resolveTelecrmOrderFormLink` 와 같은 발주서 주소 */
export function buildTelecrmOrderFormUrl(input: {
  origin: string;
  token: string;
  tenantSlug?: string | null;
  brandSlug?: string | null;
}): string {
  const base = input.origin.replace(/\/$/, '');
  const url = new URL(`${base}/order/${encodeURIComponent(input.token)}`);
  const tenantSlug = input.tenantSlug?.trim() ?? '';
  const brandSlug = input.brandSlug?.trim().toLowerCase() ?? '';
  if (tenantSlug) url.searchParams.set('tenant', tenantSlug);
  if (brandSlug) url.searchParams.set('brand', brandSlug);
  return url.toString();
}

export function buildTelecrmPaybackUrl(input: {
  origin: string;
  token: string;
  tenantSlug?: string | null;
  brandSlug?: string | null;
}): string {
  const base = input.origin.replace(/\/$/, '');
  const url = new URL(`${base}/review-payback/${encodeURIComponent(input.token)}`);
  appendPublicSlugQuery(url, input.tenantSlug, input.brandSlug);
  return url.toString();
}

export function buildTelecrmCsUrl(input: {
  origin: string;
  tenantSlug?: string | null;
  brandSlug?: string | null;
}): string {
  const base = input.origin.replace(/\/$/, '');
  const url = new URL(`${base}/cs`);
  appendPublicSlugQuery(url, input.tenantSlug, input.brandSlug);
  return url.toString();
}

function appendPublicSlugQuery(url: URL, tenantSlug?: string | null, brandSlug?: string | null): void {
  const tenant = tenantSlug?.trim().toLowerCase() ?? '';
  const brand = brandSlug?.trim().toLowerCase() ?? '';
  if (tenant) url.searchParams.set('tenant', tenant);
  if (brand) url.searchParams.set('brand', brand);
}

function line(raw: string | null | undefined, fallback: string): string {
  const text = raw?.trim() ?? '';
  return text || fallback;
}

function fill(template: string, vars: Record<string, string>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key: string) => vars[key] ?? '');
}

function won(amount: number): string {
  return amount.toLocaleString('ko-KR');
}

function stripEmptyPayback(text: string): string {
  const lines = text.split('\n');
  const out: string[] = [];
  let skipping = false;
  for (const row of lines) {
    const trimmed = row.trim();
    const paybackHead = /리뷰\s*페이백|페이백\s*신청\s*:/.test(trimmed) || (/^★/.test(trimmed) && /페이백/.test(trimmed));
    if (!skipping && paybackHead) {
      skipping = true;
      continue;
    }
    if (skipping) {
      if (trimmed === '') skipping = false;
      continue;
    }
    out.push(row);
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

export function buildTelecrmCustomerLinks(input: TelecrmCustomerLinksInput): TelecrmCustomerLinksDto {
  const origin = input.origin.replace(/\/$/, '');
  const orderToken = input.orderToken?.trim() ?? '';
  const paybackToken = input.reviewPaybackToken?.trim() ?? '';
  const orderFormUrl = orderToken
    ? buildTelecrmOrderFormUrl({
        origin,
        token: orderToken,
        tenantSlug: input.tenantSlug,
        brandSlug: input.brandSlug,
      })
    : null;
  const paybackUrl = paybackToken
    ? buildTelecrmPaybackUrl({
        origin,
        token: paybackToken,
        tenantSlug: input.tenantSlug,
        brandSlug: input.brandSlug,
      })
    : null;
  const csUrl = buildTelecrmCsUrl({ origin, tenantSlug: input.tenantSlug, brandSlug: input.brandSlug });
  const copy = input.copy;
  const brandName = input.brandName.trim();
  const customerName = input.customerName?.trim() ?? '';
  const priceLabel = line(copy?.priceLabel, COPY.priceLabel);
  const total = input.totalAmount;
  const deposit = input.depositAmount;
  const balance = input.balanceAmount;
  const date = input.preferredDate?.trim() ?? '';
  const timeSlot = input.preferredTime?.trim() ?? '';
  const timeDetail = input.preferredTimeDetail?.trim() ?? '';
  const vars: Record<string, string> = {
    customerName,
    customerNameHonorific: customerName ? `${customerName}님` : '',
    brandName,
    messageTitle: brandName ? `${brandName} 발주서` : line(copy?.formTitle, COPY.formTitle),
    amount: total != null ? won(total) : '',
    priceLabel,
    balance: balance != null ? won(balance) : '',
    deposit: deposit != null ? won(deposit) : '',
    date,
    timeSlot,
    timeDetail,
    optionNote: input.optionNote?.trim() ?? '',
    orderLink: orderFormUrl ?? '',
    csLink: csUrl,
    paybackLink: paybackUrl ?? '',
  };
  const csLabel = brandName ? `${brandName} C/S` : line(copy?.customerLinkCsUrlLabel, COPY.csUrlLabel);
  vars.csUrlLabel = csLabel;
  const paybackBody = fill(line(copy?.customerLinkPaybackBlock, COPY.paybackBlock), vars);
  vars.paybackSection = paybackUrl ? paybackBody : '';

  const messages: TelecrmCustomerLinksDto['messages'] = {};
  if (orderFormUrl) {
    const template = copy?.customerLinkMessageTemplate?.trim() ?? '';
    if (template) {
      let rendered = fill(template, vars);
      if (!paybackUrl) rendered = stripEmptyPayback(rendered);
      messages.orderForm = rendered.trim();
    } else {
      messages.orderForm = defaultOrderMessage({
        copy,
        vars,
        brandName,
        orderFormUrl,
        csUrl,
        csLabel,
        paybackBody: paybackUrl ? paybackBody : '',
        total,
        date,
        timeSlot,
        timeDetail,
      });
    }
  }
  if (paybackUrl) messages.payback = paybackBody.trim();
  messages.cs = `${fill(line(copy?.customerLinkCsNotice, COPY.csNotice), vars)}\n${csLabel} ${csUrl}`.trim();

  return {
    orderFormUrl,
    orderFormSubmitted: Boolean(input.submittedAt),
    paybackUrl,
    csUrl,
    brandName,
    messages,
  };
}

function defaultOrderMessage(input: {
  copy: TelecrmCustomerLinkCopy | null | undefined;
  vars: Record<string, string>;
  brandName: string;
  orderFormUrl: string;
  csUrl: string;
  csLabel: string;
  paybackBody: string;
  total: number | null;
  date: string;
  timeSlot: string;
  timeDetail: string;
}): string {
  const title = input.brandName ? `${input.brandName} 발주서` : line(input.copy?.formTitle, COPY.formTitle);
  const chunks: string[] = [title, ''];
  if (input.total != null) {
    chunks.push(fill(line(input.copy?.customerLinkTotalLine, COPY.totalLine), input.vars));
    chunks.push(fill(line(input.copy?.customerLinkBalanceLine, COPY.balanceLine), input.vars));
  }
  const review = input.copy?.reviewEventText == null ? COPY.reviewEventText : input.copy.reviewEventText.trim();
  if (review) chunks.push(review);
  if (input.date || input.timeSlot || input.timeDetail) chunks.push('');
  if (input.date || input.timeSlot) {
    chunks.push(fill(line(input.copy?.customerLinkScheduleLine, COPY.scheduleLine), input.vars));
  }
  if (input.timeDetail) chunks.push(fill(line(input.copy?.customerLinkTimeDetailLine, COPY.timeDetailLine), input.vars));
  if (input.vars.optionNote) {
    chunks.push('', input.vars.optionNote);
  }
  chunks.push(
    '',
    fill(line(input.copy?.customerLinkOrderIntro, COPY.orderIntro), input.vars),
    input.orderFormUrl,
    '',
    fill(line(input.copy?.customerLinkCsNotice, COPY.csNotice), input.vars),
    `${input.csLabel} ${input.csUrl}`,
  );
  if (input.paybackBody) chunks.push('', input.paybackBody);
  const footer1 = line(input.copy?.footerNotice1, COPY.footerNotice1);
  const footer2 = line(input.copy?.footerNotice2, COPY.footerNotice2);
  chunks.push('', footer1, footer2);
  return chunks.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

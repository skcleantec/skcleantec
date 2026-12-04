import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildTelecrmCustomerLinks,
  buildTelecrmOrderFormUrl,
  telecrmPublicLinkOrigin,
} from './telecrmCustomerLinks.logic.js';

const origin = 'https://www.cbiseo.com';

describe('고객 링크', () => {
  it('공개 origin 이 없으면 운영 주소를 쓴다', () => {
    assert.equal(telecrmPublicLinkOrigin('', ''), 'https://www.cbiseo.com');
    assert.equal(telecrmPublicLinkOrigin('https://staging.example/', 'https://www.cbiseo.com'), 'https://staging.example');
  });

  it('발주서 주소는 기존 링크와 같은 쿼리다', () => {
    const url = buildTelecrmOrderFormUrl({
      origin,
      token: 'order-token',
      tenantSlug: 'cbiseo',
      brandSlug: 'Clean',
    });
    assert.equal(url, 'https://www.cbiseo.com/order/order-token?tenant=cbiseo&brand=clean');
  });

  it('발주서가 없으면 발주서·페이백 주소는 없고 C/S 만 있다', () => {
    const dto = buildTelecrmCustomerLinks({
      origin,
      tenantSlug: 'cbiseo',
      brandSlug: 'brand',
      brandName: '청소비서',
      orderToken: null,
      submittedAt: null,
      reviewPaybackToken: null,
      totalAmount: null,
      depositAmount: null,
      balanceAmount: null,
    });
    assert.equal(dto.orderFormUrl, null);
    assert.equal(dto.orderFormSubmitted, false);
    assert.equal(dto.paybackUrl, null);
    assert.equal(dto.csUrl, 'https://www.cbiseo.com/cs?tenant=cbiseo&brand=brand');
    assert.equal(dto.messages.orderForm, undefined);
    assert.equal(dto.messages.payback, undefined);
    assert.match(dto.messages.cs ?? '', /https:\/\/www\.cbiseo\.com\/cs\?tenant=cbiseo&brand=brand/);
  });

  it('페이백 토큰이 있으면 공개 주소와 안내 글이 있다', () => {
    const dto = buildTelecrmCustomerLinks({
      origin,
      tenantSlug: 'cbiseo',
      brandSlug: null,
      brandName: '브랜드',
      orderToken: 'order-token',
      submittedAt: new Date('2026-12-01T00:00:00.000Z'),
      reviewPaybackToken: 'pay-token',
      totalAmount: 150000,
      depositAmount: 20000,
      balanceAmount: 130000,
      preferredDate: '2026-12-10',
      preferredTime: '오전',
    });
    assert.equal(dto.orderFormSubmitted, true);
    assert.equal(dto.orderFormUrl, 'https://www.cbiseo.com/order/order-token?tenant=cbiseo');
    assert.equal(dto.paybackUrl, 'https://www.cbiseo.com/review-payback/pay-token?tenant=cbiseo');
    assert.match(dto.messages.orderForm ?? '', /예약확정서를 작성/);
    assert.match(dto.messages.orderForm ?? '', /order-token/);
    assert.match(dto.messages.payback ?? '', /페이백 신청/);
    assert.match(dto.messages.payback ?? '', /pay-token/);
    assert.match(dto.messages.cs ?? '', /브랜드 C\/S/);
  });
});

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  lookupSoomgoCustomersFromRows,
  parseSoomgoCustomerLookupRows,
  type SoomgoCustomerStoredRow,
} from './soomgoCustomerLookup.logic.js';

const TENANT = 'tenant-a';
const OTHER_TENANT = 'tenant-b';
const BRAND = 'brand-a';
const OTHER_BRAND = 'brand-b';
const PHONE = '010-0000-0000';

function stored(partial: Partial<SoomgoCustomerStoredRow> & Pick<SoomgoCustomerStoredRow, 'id'>): SoomgoCustomerStoredRow {
  return {
    tenantId: TENANT,
    operatingCompanyId: BRAND,
    status: 'RECEIVED',
    nickname: '홍길동',
    customerPhone: PHONE,
    customerPhone2: null,
    address: '서울 강남구 역삼동',
    addressDetail: null,
    leadSource: '숨고',
    updatedAt: new Date('2026-12-01T00:00:00.000Z'),
    ...partial,
  };
}

describe('숨고 고객 조회', () => {
  it('닉네임은 공백과 대소문자를 무시하고 같은 기록으로 본다', () => {
    const customers = lookupSoomgoCustomersFromRows({
      tenantId: TENANT,
      operatingCompanyId: BRAND,
      rows: [{ chatId: 'chat-1', nickname: ' 홍 길동 ' }],
      inquiries: [stored({ id: 'inq-1', nickname: '홍길동', status: 'RECEIVED' })],
      followups: [],
    });
    assert.equal(customers.length, 1);
    assert.equal(customers[0]?.chatId, 'chat-1');
    assert.equal(customers[0]?.kind, 'inquiry');
    assert.equal(customers[0]?.status, 'RECEIVED');
    assert.equal(customers[0]?.statusLabel, '예약완료');
    assert.equal(customers[0]?.customerPhone, true);
    assert.equal(JSON.stringify(customers).includes(PHONE), false);
    assert.equal(JSON.stringify(customers).includes('홍길동'), false);

    const english = lookupSoomgoCustomersFromRows({
      tenantId: TENANT,
      operatingCompanyId: BRAND,
      rows: [{ chatId: 'chat-en', nickname: 'SoomgoUser' }],
      inquiries: [],
      followups: [stored({ id: 'fu-en', nickname: 'soomgouser', status: 'ABSENT', leadSource: '숨고(광고)' })],
    });
    assert.equal(english[0]?.kind, 'followup');
    assert.equal(english[0]?.statusLabel, '부재');
  });

  it('같은 닉네임이 여럿이면 지역이 주소에 있는 기록을 고르고, 그것도 여럿이면 최근 것이다', () => {
    const customers = lookupSoomgoCustomersFromRows({
      tenantId: TENANT,
      operatingCompanyId: BRAND,
      rows: [{ chatId: 'chat-region', nickname: '홍길동', region: '인천 연수구 동춘1동' }],
      inquiries: [
        stored({
          id: 'old-region',
          address: '인천광역시 연수구 동춘1동 12',
          updatedAt: new Date('2026-11-01T00:00:00.000Z'),
          status: 'PENDING',
        }),
        stored({
          id: 'new-region',
          address: '인천 연수구 동춘1동 99',
          updatedAt: new Date('2026-12-03T00:00:00.000Z'),
          status: 'ON_HOLD',
        }),
        stored({
          id: 'newer-other',
          address: '서울 강남구 역삼동',
          updatedAt: new Date('2026-12-05T00:00:00.000Z'),
          status: 'CANCELLED',
        }),
      ],
      followups: [],
    });
    assert.equal(customers[0]?.kind, 'inquiry');
    assert.equal(customers[0]?.status, 'ON_HOLD');
    assert.equal(customers[0]?.statusLabel, '보류');
  });

  it('접수가 있으면 더 최근인 부재·보류보다 접수를 고른다', () => {
    const customers = lookupSoomgoCustomersFromRows({
      tenantId: TENANT,
      operatingCompanyId: BRAND,
      rows: [{ chatId: 'chat-pri', nickname: '홍길동' }],
      inquiries: [
        stored({
          id: 'inq-old',
          status: 'DEPOSIT_PENDING',
          updatedAt: new Date('2026-11-01T00:00:00.000Z'),
          customerPhone: '',
        }),
      ],
      followups: [
        stored({
          id: 'fu-new',
          status: 'ON_HOLD',
          updatedAt: new Date('2026-12-04T00:00:00.000Z'),
        }),
      ],
    });
    assert.equal(customers[0]?.kind, 'inquiry');
    assert.equal(customers[0]?.statusLabel, '입금대기');
    assert.equal(customers[0]?.customerPhone, false);
  });

  it('다른 브랜드와 다른 업체 기록은 빼 둔다', () => {
    const customers = lookupSoomgoCustomersFromRows({
      tenantId: TENANT,
      operatingCompanyId: BRAND,
      rows: [{ chatId: 'chat-scope', nickname: '홍길동' }],
      inquiries: [
        stored({ id: 'other-brand', operatingCompanyId: OTHER_BRAND }),
        stored({ id: 'other-tenant', tenantId: OTHER_TENANT }),
        stored({ id: 'phone', leadSource: '전화' }),
      ],
      followups: [stored({ id: 'fu-other', operatingCompanyId: OTHER_BRAND, status: 'ABSENT' })],
    });
    assert.deepEqual(customers, []);
  });

  it('닉네임이 2글자 미만이면 건너뛰고 응답에 넣지 않는다', () => {
    const parsed = parseSoomgoCustomerLookupRows({
      rows: [
        { chatId: 'short', nickname: '김' },
        { chatId: 'blank', nickname: '  ' },
        { chatId: 'ok', nickname: '김철' },
      ],
    });
    assert.equal('rows' in parsed, true);
    if (!('rows' in parsed)) return;
    assert.deepEqual(
      parsed.rows.map((row) => row.chatId),
      ['ok'],
    );
    const customers = lookupSoomgoCustomersFromRows({
      tenantId: TENANT,
      operatingCompanyId: BRAND,
      rows: parsed.rows,
      inquiries: [stored({ id: 'short-row', nickname: '김' }), stored({ id: 'ok-row', nickname: '김철', status: 'ASSIGNED' })],
      followups: [],
    });
    assert.equal(customers.length, 1);
    assert.equal(customers[0]?.chatId, 'ok');
    assert.equal(customers[0]?.statusLabel, '분배완료');
  });
});

it('방 번호 + 이름: 방 닉네임이 기록의 닉네임·고객명과 같을 때만 같은 고객', async () => {
  const { soomgoRoomNameMatches, soomgoRowUsableForChat } = await import('./soomgoCustomerLookup.logic.js');
  // lee jae 방 번호가 김정현 기록에 잘못 붙은 경우 — 같은 고객이 아니다
  assert.equal(soomgoRoomNameMatches('lee jae', ['김정현', '김정현']), false);
  assert.equal(soomgoRoomNameMatches('lee jae', ['Lee Jae', '이재']), true);
  assert.equal(soomgoRoomNameMatches('lee jae', [null, 'LEEJAE']), true);
  assert.equal(soomgoRoomNameMatches('김', ['김']), false);
  // 닉네임만으로 찾을 때: 다른 방에 묶인 기록은 빼고, 방 번호 없는 예전 기록·같은 방 기록은 쓴다
  assert.equal(soomgoRowUsableForChat({ chatKey: 'sg:111' }, 'sg:222'), false);
  assert.equal(soomgoRowUsableForChat({ chatKey: 'sg:222' }, 'sg:222'), true);
  assert.equal(soomgoRowUsableForChat({ chatKey: null }, 'sg:222'), true);
});

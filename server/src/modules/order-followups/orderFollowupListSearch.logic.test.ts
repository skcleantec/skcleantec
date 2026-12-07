import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  appendFollowupListSearchFilter,
  buildFollowupListSearch,
  followupListLegacyTextFilters,
  followupRowMatchesListSearch,
} from './orderFollowupListSearch.logic.js';

const row = {
  customerName: '김 철수',
  nickname: 'SoomgoUser',
  customerPhone: '010-9999-8888',
  customerPhone2: '010-1234-5678',
};

describe('부재·보류 목록 검색', () => {
  it('공백을 빼고 이름·닉네임을 찾고, 숫자는 4자리 미만이면 번호 조건이 없다', () => {
    assert.equal(buildFollowupListSearch('   '), null);
    assert.deepEqual(buildFollowupListSearch(' 김 철수 '), {
      text: '김철수',
      phoneDigits: null,
    });
    assert.deepEqual(buildFollowupListSearch('123'), {
      text: '123',
      phoneDigits: null,
    });
    assert.equal(followupRowMatchesListSearch(row, '김철수'), true);
    assert.equal(followupRowMatchesListSearch(row, '김 철수'), true);
    assert.equal(followupRowMatchesListSearch(row, 'soomgo'), true);
    assert.equal(followupRowMatchesListSearch(row, '123'), false);
    assert.equal(followupRowMatchesListSearch({ ...row, nickname: 'M12345' }, '123'), true);
    assert.equal(followupRowMatchesListSearch({ ...row, nickname: 'M12345' }, '다른'), false);
  });

  it('전화번호는 하이픈을 빼고 그 숫자가 들어 있으면 찾는다', () => {
    const search = buildFollowupListSearch('010-9999-8888');
    assert.equal(search?.phoneDigits, '01099998888');
    assert.equal(followupRowMatchesListSearch(row, '01099998888'), true);
    assert.equal(followupRowMatchesListSearch(row, '9999'), true);
    assert.equal(followupRowMatchesListSearch(row, '1234'), true);
    assert.equal(followupRowMatchesListSearch(row, '7777'), false);
    assert.equal(followupRowMatchesListSearch(row, '88889999'), false);
  });

  it('q 가 있으면 같이 온 이름·번호 조건은 쓰지 않는다', () => {
    assert.deepEqual(
      followupListLegacyTextFilters({
        q: '김철수',
        customerName: '다른이름',
        phone: '010-1111-2222',
      }),
      { customerName: '', phoneDigits: '' },
    );
    assert.deepEqual(
      followupListLegacyTextFilters({
        q: '   ',
        customerName: ' 김 ',
        phone: '010-1111-2222',
      }),
      { customerName: '김', phoneDigits: '01011112222' },
    );
  });

  it('검색 결과는 기존 목록 조건 위에 겹친다', () => {
    const where: { tenantId: string; AND?: unknown } = {
      tenantId: 'tenant-1',
      AND: [{ status: { in: ['ABSENT'] } }],
    };
    appendFollowupListSearchFilter(where, ['followup-1']);
    assert.deepEqual(where.AND, [
      { status: { in: ['ABSENT'] } },
      { id: { in: ['followup-1'] } },
    ]);
    appendFollowupListSearchFilter(where, []);
    const and = where.AND as Array<{ id?: { in: string[] } }>;
    assert.equal(and[2]?.id?.in[0], '00000000-0000-0000-0000-000000000000');
  });
});

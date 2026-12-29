import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  CUSTOMER_FETCH_CLAIM_MS,
  customerFetchViewState,
  planCustomerFetchScan,
  type CustomerFetchPlanItem,
} from './telecrmCustomerFetch.service.js';

function item(patch: Partial<CustomerFetchPlanItem> & Pick<CustomerFetchPlanItem, 'chatId' | 'status' | 'seq'>): CustomerFetchPlanItem {
  return {
    customerName: '김',
    preview: '처음',
    region: null,
    timeText: '어제',
    matched: ['급해'],
    isNew: true,
    doneAt: patch.status === 'done' ? '2026-12-01T00:00:00.000Z' : null,
    doneById: patch.status === 'done' ? 'u1' : null,
    doneByName: patch.status === 'done' ? '상담' : null,
    ...patch,
  };
}

const row = (chatId: string, preview: string) => ({
  chatId,
  customerName: '김',
  preview,
  region: null,
  timeText: '오늘',
  matched: ['급해'],
});

describe('고객 갖고오기 스캔', () => {
  it('없던 고객은 맨 아래에 할 일로 넣고, 있던 줄의 새 표시는 끈다', () => {
    const result = planCustomerFetchScan({
      items: [item({ chatId: '1', status: 'todo', seq: 3 })],
      rows: [row('2', '새 말')],
      skipDoneAgain: true,
      skipBooked: false,
      bookedChatIds: new Set(),
    });
    assert.equal(result.added, 1);
    assert.equal(result.items[0]?.isNew, false);
    assert.equal(result.items[1]?.chatId, '2');
    assert.equal(result.items[1]?.status, 'todo');
    assert.equal(result.items[1]?.isNew, true);
    assert.equal(result.items[1]?.seq, 4);
  });

  it('할 일로 있는 고객은 미리보기만 바꾸고 순서는 그대로', () => {
    const result = planCustomerFetchScan({
      items: [item({ chatId: '1', status: 'todo', seq: 7, customerName: '그대로' })],
      rows: [{ ...row('1', '바뀐 말'), customerName: '다른이름' }],
      skipDoneAgain: true,
      skipBooked: true,
      bookedChatIds: new Set(),
    });
    assert.equal(result.added, 0);
    assert.equal(result.items[0]?.preview, '바뀐 말');
    assert.equal(result.items[0]?.timeText, '오늘');
    assert.equal(result.items[0]?.seq, 7);
    assert.equal(result.items[0]?.customerName, '그대로');
    assert.equal(result.items[0]?.isNew, false);
  });

  it('완료했고 미리보기가 같으면 그대로 둔다', () => {
    const result = planCustomerFetchScan({
      items: [item({ chatId: '1', status: 'done', seq: 2, preview: '같은 말' })],
      rows: [row('1', '같은 말')],
      skipDoneAgain: true,
      skipBooked: false,
      bookedChatIds: new Set(),
    });
    assert.equal(result.added, 0);
    assert.equal(result.items[0]?.status, 'done');
    assert.equal(result.items[0]?.seq, 2);
    assert.equal(result.items[0]?.doneByName, '상담');
  });

  it('완료했는데 말이 바뀌면 할 일로 되살려 맨 아래로 보낸다', () => {
    const result = planCustomerFetchScan({
      items: [
        item({ chatId: '1', status: 'done', seq: 2, preview: '예전' }),
        item({ chatId: '9', status: 'todo', seq: 5 }),
      ],
      rows: [row('1', '새 말')],
      skipDoneAgain: true,
      skipBooked: false,
      bookedChatIds: new Set(),
    });
    assert.equal(result.added, 1);
    const revived = result.items.find((rowItem) => rowItem.chatId === '1');
    assert.equal(revived?.status, 'todo');
    assert.equal(revived?.isNew, true);
    assert.equal(revived?.seq, 6);
    assert.equal(revived?.doneAt, null);
    assert.equal(revived?.doneByName, null);
    assert.equal(revived?.preview, '새 말');
  });
});

describe('고객 갖고오기 — 누가 잡았는지', () => {
  const now = Date.parse('2026-12-29T03:00:00.000Z');
  it('잡은 지 30분 안이면 작업 중이다', () => {
    assert.equal(customerFetchViewState({ status: 'todo', claimedAt: new Date(now - 60_000) }, now), 'working');
  });
  it('30분이 지나면 다시 남은 목록이다', () => {
    assert.equal(customerFetchViewState({ status: 'todo', claimedAt: new Date(now - CUSTOMER_FETCH_CLAIM_MS) }, now), 'todo');
  });
  it('아무도 안 잡았으면 남은 목록이다', () => {
    assert.equal(customerFetchViewState({ status: 'todo', claimedAt: null }, now), 'todo');
  });
  it('완료는 잡은 기록이 있어도 완료다', () => {
    assert.equal(customerFetchViewState({ status: 'done', claimedAt: new Date(now - 1000) }, now), 'done');
  });
});

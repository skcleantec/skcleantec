import assert from 'node:assert/strict';
import test from 'node:test';
import { entryFileOf } from './appVersionCheck';
import { canSoftNavigate } from './softNavRules';

test('자주 쓰는 메뉴끼리만 화면만 바꾼다', () => {
  assert.equal(canSoftNavigate('/admin/dashboard', '/admin/schedule'), true);
  assert.equal(canSoftNavigate('/admin/inquiries/order-forms', '/admin/inquiries'), true);
  assert.equal(canSoftNavigate('/admin/easy', '/admin/easy/money'), true);
  assert.equal(canSoftNavigate('/team/schedule', '/team/cs'), true);
});
test('다른 틀·뒤에서 일이 도는 화면은 전체를 새로 연다', () => {
  for (const to of ['/admin/crm', '/admin/ai-chatbot', '/platform/tenants', '/login', '/admin/easy', '/team/dashboard', '/admin/inquiries/card-pay', '/admin/schedule/ai-dispatch', '/admin/schedulex']) assert.equal(canSoftNavigate('/admin/schedule', to), false, to);
  assert.equal(canSoftNavigate('/admin/crm', '/admin/schedule'), false);
});
test('시작 파일 이름 찾기', () => {
  assert.equal(entryFileOf('<script type="module" crossorigin src="/assets/index-C-I1lFvx.js">'), '/assets/index-C-I1lFvx.js');
  assert.equal(entryFileOf('<html>'), null);
});

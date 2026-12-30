import test from 'node:test';
import assert from 'node:assert/strict';
import { crmChatKeyForCustomer, crmChatRoomNameMatches, SOOMGO_ROOM_NICK_UNVERIFIED } from './crmChatRoomMatch';

test('방 닉네임이 접수란 닉네임·고객명과 같을 때만 방 번호를 쓴다', () => {
  assert.equal(crmChatKeyForCustomer('sg:246000774', 'lee jae', ['Lee Jae', '']), 'sg:246000774');
  assert.equal(crmChatKeyForCustomer('sg:246000774', 'lee jae', ['이재', 'LEEJAE']), 'sg:246000774');
  // 다른 고객(김정현)을 올린 채 lee jae 방에 가 있는 경우 — 붙이지 않는다
  assert.equal(crmChatKeyForCustomer('sg:246000774', 'lee jae', ['김정현', '김정현']), '');
});

test('확인 전에는 쓰지 않고, 미소·예전 방식은 그대로', () => {
  assert.equal(crmChatKeyForCustomer('sg:1234', SOOMGO_ROOM_NICK_UNVERIFIED, ['김정현']), '');
  assert.equal(crmChatKeyForCustomer('sg:1234', null, ['김정현']), 'sg:1234');
  assert.equal(crmChatKeyForCustomer('miso:55555', null, ['55555']), 'miso:55555');
  assert.equal(crmChatKeyForCustomer('', 'a', ['a']), '');
});

test('한 글자 닉네임은 같다고 보지 않는다', () => {
  assert.equal(crmChatRoomNameMatches('김', ['김']), false);
});

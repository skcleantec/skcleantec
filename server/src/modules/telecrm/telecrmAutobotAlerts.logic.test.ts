import test from 'node:test';
import assert from 'node:assert/strict';
import { alertPushText, parseAlertsBody, selectNewAlerts, ALERT_MAX_AGE_MS, type AutobotAlert } from './telecrmAutobotAlerts.logic.js';

const NOW = 1_800_000_000_000;
const al = (over: Partial<AutobotAlert> = {}): AutobotAlert => ({
  id: 'sq:1',
  kind: 'req',
  platform: 'soomgo',
  brand: '타나클린',
  room: '12345678',
  customer: '홍길동',
  region: '인천 연수구',
  date: '12/14',
  preview: '',
  handled: '',
  at: NOW - 60_000,
  ...over,
});

test('parse: 모르는 종류·플랫폼·브랜드 없는 줄은 버리고, 방 번호가 이상하면 비운다', () => {
  const p = parseAlertsBody({
    ok: true,
    now: NOW,
    items: [al(), { ...al({ id: 'x' }), kind: 'weird' }, { ...al({ id: 'y' }), platform: 'kakao' }, al({ id: 'z', brand: '' }), al({ id: 'w', room: 'm:abc' })],
  });
  assert.ok(p);
  assert.deepEqual(p.items.map((i) => i.id), ['sq:1', 'w']);
  assert.equal(p.items[1].room, '');
  assert.equal(parseAlertsBody({ ok: true }), null);
});

test('같은 알림은 한 번만, 상담 잡은 요청은 알리지 않지만 메시지는 알린다, 3일 지난 것 제외', () => {
  const seen = new Set<string>();
  const items = [
    al(),
    al({ id: 'sr:1', kind: 'read', handled: '장유안' }),
    al({ id: 'im:1:100', kind: 'msg', handled: '장유안', preview: '언제 가능해요?' }),
    al({ id: 'mq:1', platform: 'miso', at: NOW - ALERT_MAX_AGE_MS - 1 }),
  ];
  assert.deepEqual(selectNewAlerts(items, seen, NOW).map((i) => i.id), ['sq:1', 'im:1:100']);
  assert.equal(selectNewAlerts(items, seen, NOW).length, 0);
  assert.equal(selectNewAlerts([al({ id: 'im:1:200', kind: 'msg' })], seen, NOW).length, 1);
});

test('알림 문구 — 이름 가림', () => {
  assert.deepEqual(alertPushText(al()), { title: '[타나클린] 📝 숨고 새 견적요청', body: '홍*동 고객 · 인천 연수구 · 12/14' });
  assert.equal(alertPushText(al({ kind: 'read' })).title, '[타나클린] 👀 숨고 고객이 견적을 읽었습니다');
  assert.equal(alertPushText(al({ platform: 'miso', brand: 'SK클린텍' })).title, '[SK클린텍] 👀 미소 고객이 견적을 확인했습니다');
  assert.deepEqual(alertPushText(al({ kind: 'msg', platform: 'miso', preview: '내일 되나요' })), {
    title: '[타나클린] 💬 미소 고객 메시지',
    body: '홍*동 고객 — 내일 되나요',
  });
});

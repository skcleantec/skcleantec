#!/usr/bin/env node
/**
 * 숨고 「고객 요청 정보 갖고오기」 고정 장치.
 *
 *   node tools/soomgo-request-lock/lock.mjs            → 점검(바뀐 곳이 있으면 실패)
 *   node tools/soomgo-request-lock/lock.mjs --update   → 고정값 새로 기록(표마왕 승인을 받은 뒤에만)
 *
 * 지금 쓰는 사람이 있는 기능이라, 여기 적힌 코드는 승인 없이 바꾸지 않는다.
 * 규칙: .cursor/rules/soomgo-request-import-frozen.mdc
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const LOCK = join(here, 'lock.json');
const read = (p) => readFileSync(join(root, p), 'utf8').replace(/\r\n/g, '\n');
const sha = (s) => createHash('sha256').update(s).digest('hex').slice(0, 16);

/** gen.js 의 SG["이름"] = function … 한 덩어리 */
function sgBlock(text, name) {
  const start = text.indexOf(`SG["${name}"] = function`);
  if (start < 0) return null;
  const next = text.indexOf('\nSG["', start + 1);
  return text.slice(start, next < 0 ? text.length : next);
}
/** bg.js 의 function 이름(…) { … } 한 덩어리 (다음 최상위 function·구분 주석 전까지) */
function fnBlock(text, name) {
  const m = new RegExp(`\\n(?:async )?function ${name}\\(`).exec(text);
  if (!m) return null;
  const rest = text.slice(m.index + 1);
  const end = rest.slice(1).search(/\n(?:async )?function \w+\(|\n\/\/ ─|\n\/\*\*/);
  return end < 0 ? rest : rest.slice(0, end + 1);
}

const GEN = 'tools/soomgo-extension/extension/soomgo-scripts.gen.js';
const BG = 'tools/soomgo-extension/extension/bg.js';
const ITEMS = [
  { id: '요청서 다듬기(parse.js)', get: () => read('tools/soomgo-extension/extension/parse.js') },
  ...['openProfileRequest', 'openCustomerRequestView', 'openInlineRequestView', 'clickRequestDetailTab', 'openRequestByHeader', 'extractBvRequest', 'extractRequest', 'isRequestOpen', 'closeRequest', 'requestReadyLight'].map((n) => ({
    id: `숨고 화면 읽기 ${n}`,
    get: () => sgBlock(read(GEN), n),
  })),
  ...['readRequestOnce', 'waitRequestReady', 'closeRequest', 'openRequest', 'extractCustomerRequest'].map((n) => ({
    id: `요청서 읽는 순서 ${n}`,
    get: () => fnBlock(read(BG), n),
  })),
  { id: '요청서 점검(shared/soomgoRequestCheck.ts)', get: () => read('shared/soomgoRequestCheck.ts') },
  { id: '접수란에 넣기(client/src/utils/crmSoomgoImport.ts)', get: () => read('client/src/utils/crmSoomgoImport.ts') },
];

const now = {};
for (const it of ITEMS) {
  const body = it.get();
  if (body == null) {
    console.error(`✗ 고정 대상이 사라졌습니다: ${it.id}`);
    process.exit(1);
  }
  now[it.id] = sha(body);
}

if (process.argv.includes('--update')) {
  writeFileSync(LOCK, JSON.stringify(now, null, 2) + '\n');
  console.log(`고정값을 새로 기록했습니다 (${Object.keys(now).length}곳). 표마왕 승인을 받은 변경인지 다시 확인하세요.`);
  process.exit(0);
}

const saved = JSON.parse(readFileSync(LOCK, 'utf8'));
const changed = Object.keys({ ...saved, ...now }).filter((k) => saved[k] !== now[k]);
if (changed.length) {
  console.error('✗ 숨고 「고객 요청 정보 갖고오기」 고정 코드가 바뀌었습니다:');
  for (const k of changed) console.error(`   - ${k}`);
  console.error('  지금 쓰는 사람이 있는 기능입니다. 표마왕 승인 없이 바꾸지 마세요 (.cursor/rules/soomgo-request-import-frozen.mdc).');
  console.error('  승인을 받았다면: 시험(client/src/utils/soomgoRequestCheck.test.ts) 통과 확인 후 --update 로 고정값을 새로 기록합니다.');
  process.exit(1);
}
console.log(`✔ 숨고 요청 정보 갖고오기 고정 코드 ${Object.keys(now).length}곳 — 바뀐 곳 없음`);

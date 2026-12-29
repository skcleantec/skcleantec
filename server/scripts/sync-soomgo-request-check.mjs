/**
 * shared/soomgoRequestCheck.ts → server/src/lib/soomgoRequestCheck.ts
 * (고정 코드 — shared 원본은 표마왕 승인 없이 바꾸지 않는다. 이 스크립트는 복사만 한다.)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const serverRoot = path.join(here, '..');
const repoRoot = path.join(serverRoot, '..');
const src = path.join(repoRoot, 'shared', 'soomgoRequestCheck.ts');
const dest = path.join(serverRoot, 'src', 'lib', 'soomgoRequestCheck.ts');

const banner = `/**
 * @generated-sync from shared/soomgoRequestCheck.ts — 직접 수정하지 마세요.
 * 변경: shared/soomgoRequestCheck.ts 수정 후 \`npm run sync:soomgo-request-check\` (prebuild/predev 자동).
 */

`;

const body = fs.readFileSync(src, 'utf8');
const stripped = body.replace(/^\/\*\*[\s\S]*?\*\/\s*\n/, '');
fs.mkdirSync(path.dirname(dest), { recursive: true });
fs.writeFileSync(dest, banner + stripped, 'utf8');
console.info('[sync-soomgo-request-check]', path.relative(repoRoot, dest));

/**
 * 숨고를 이미 쓰는 업체의 텔레CRM 설정에 soomgoConnectMode=bridge 를 한 번 넣는다.
 * 값이 이미 bridge 또는 extension 이면 다시 쓰지 않는다. 그 외 업체는 비워 둔다.
 *
 * 스테이징: server 디렉터리에서
 *   npx tsx scripts/backfill-soomgo-connect-mode.ts
 * DATABASE_URL 은 server/.env.staging 이 덮어쓴 공개 Proxy 만 허용한다.
 * 운영 대상(SKCT_TARGET_DATABASE_URL)과 같으면 거절한다.
 * 운영 반영은 main 배포 때, 운영 DATABASE_URL 로 같은 명령을 한 번 더 실행한다.
 */
import '../src/env.js';
import { prisma } from '../src/lib/prisma.js';
import { soomgoConnectModeBackfillAction } from '../src/lib/telecrmTenantPolicy.js';

const MODULE_ID = 'mod_telecrm';

function hostOf(url: string | undefined): string {
  const raw = url?.trim();
  if (!raw) return '';
  try {
    return new URL(raw).hostname;
  } catch {
    const at = raw.lastIndexOf('@');
    if (at < 0) return '';
    const after = raw.slice(at + 1).split(/[/?]/)[0] ?? '';
    return after.replace(/:\d+$/, '');
  }
}

function assertStagingProxy(): void {
  const dbHost = hostOf(process.env.DATABASE_URL);
  const prodHost = hostOf(process.env.SKCT_TARGET_DATABASE_URL);
  if (process.env.GUIDE_DEMO_TARGET_DB === 'production') {
    console.error('backfill refused: production target flag is set');
    process.exit(1);
  }
  if (!dbHost.endsWith('.rlwy.net')) {
    console.error('backfill refused: database is not a Railway proxy');
    process.exit(1);
  }
  if (prodHost && dbHost === prodHost) {
    console.error('backfill refused: database matches the production target');
    process.exit(1);
  }
}

async function main() {
  assertStagingProxy();
  const rows = await prisma.tenantFeature.findMany({
    where: { moduleId: MODULE_ID },
    select: { tenantId: true, meta: true },
  });

  let setBridge = 0;
  let skipped = 0;
  for (const row of rows) {
    if (soomgoConnectModeBackfillAction(row.meta) !== 'set-bridge') {
      skipped += 1;
      continue;
    }
    const meta =
      row.meta && typeof row.meta === 'object' && !Array.isArray(row.meta)
        ? { ...(row.meta as Record<string, unknown>) }
        : {};
    meta.soomgoConnectMode = 'bridge';
    const updated = await prisma.tenantFeature.updateMany({
      where: { tenantId: row.tenantId, moduleId: MODULE_ID },
      data: { meta },
    });
    if (updated.count !== 1) {
      console.error('backfill refused: row update count was not 1');
      process.exit(1);
    }
    setBridge += 1;
  }

  console.log(JSON.stringify({ scanned: rows.length, setBridge, skipped }));
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : 'backfill failed');
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

import { readAutobotMisoExtKey } from './telecrmMisoMarks.cache.js';
import { skTenantBrands, soomgoReadSender, tickSoomgoReads } from './telecrmSoomgoReads.cache.js';
import { brandKey } from './telecrmSoomgoReads.logic.js';
import {
  AUTOBOT_ALERTS_URL,
  alertPushText,
  parseAlertsBody,
  selectNewAlerts,
  type AutobotAlert,
} from './telecrmAutobotAlerts.logic.js';

type FetchLike = typeof fetch;
const WATCH_MS = 20_000;
/** 오토봇에 알림 묶음이 아직 없으면(404) 이 시간 동안은 예전 「견적 읽음」만 본다 */
const UNSUPPORTED_RETRY_MS = 5 * 60_000;

const seen = new Set<string>();
let since = 0;
let primed = false;
let running = false;
let timer: ReturnType<typeof setInterval> | null = null;
let unsupportedUntil = 0;

type FetchResult = { kind: 'ok'; now: number; items: AutobotAlert[] } | { kind: 'unsupported' } | { kind: 'fail' };

async function fetchAlerts(query: string, fetchImpl: FetchLike): Promise<FetchResult> {
  const key = readAutobotMisoExtKey();
  if (!key) return { kind: 'fail' };
  try {
    const res = await fetchImpl(`${AUTOBOT_ALERTS_URL}?${query}`, { method: 'GET', headers: { 'X-Miso-Ext-Key': key } });
    if (res.status === 404 || res.status === 405) return { kind: 'unsupported' };
    if (!res.ok) {
      console.info('[telecrm/alerts] autobot get failed', res.status);
      return { kind: 'fail' };
    }
    const parsed = parseAlertsBody(await res.json().catch(() => null));
    if (!parsed) {
      console.info('[telecrm/alerts] autobot get bad body');
      return { kind: 'fail' };
    }
    return { kind: 'ok', ...parsed };
  } catch {
    console.info('[telecrm/alerts] autobot get failed', 'network');
    return { kind: 'fail' };
  }
}

/** 20초마다 — 처음 보는 알림을 SK 업체 마케터 앱에 보낸다. 서버가 막 켜졌으면 본 것으로만 표시. */
export async function tickAutobotAlerts(fetchImpl: FetchLike = fetch): Promise<number | 'unsupported'> {
  if (running) return 0;
  running = true;
  try {
    const got = await fetchAlerts(primed && since ? `days=3&since=${since}` : 'days=3', fetchImpl);
    if (got.kind === 'unsupported') return 'unsupported';
    if (got.kind === 'fail') return 0;
    since = got.now;
    if (!primed) {
      for (const it of got.items) seen.add(it.id);
      primed = true;
      console.info('[telecrm/alerts] primed', got.items.length);
      return 0;
    }
    const fresh = selectNewAlerts(got.items, seen, Date.now());
    if (fresh.length === 0) return 0;
    const ctx = await skTenantBrands();
    if (!ctx) return 0;
    const send = soomgoReadSender();
    let sent = 0;
    for (const it of fresh) {
      const text = alertPushText(it);
      const ok = send(ctx.tenantId, {
        type: 'telecrm:alert',
        platform: it.platform,
        kind: it.kind,
        brand: it.brand,
        brandId: ctx.brandIdByKey.get(brandKey(it.brand)) ?? '',
        room: it.room,
        title: text.title,
        body: text.body,
      });
      if (ok) sent++;
    }
    console.info('[telecrm/alerts] new', fresh.length, 'delivered', sent);
    return sent;
  } finally {
    running = false;
  }
}

/** 오토봇 알림 묶음을 보고, 아직 없으면 예전 「숨고 견적 읽음」만 본다. SOOMGO_READ_WATCH=off 이면 멈춘다. */
export function startAutobotAlertsWatcher(): void {
  if (timer) return;
  if ((process.env.SOOMGO_READ_WATCH ?? '').trim().toLowerCase() === 'off') return;
  if (!readAutobotMisoExtKey()) return;
  const tick = async () => {
    if (Date.now() >= unsupportedUntil) {
      const r = await tickAutobotAlerts();
      if (r !== 'unsupported') return;
      unsupportedUntil = Date.now() + UNSUPPORTED_RETRY_MS;
    }
    await tickSoomgoReads();
  };
  const run = () => {
    void tick().catch(() => console.warn('[telecrm/alerts] tick failed'));
  };
  run();
  timer = setInterval(run, WATCH_MS);
  timer.unref();
}

export function resetAutobotAlertsForTests(): void {
  seen.clear();
  since = 0;
  primed = false;
  running = false;
  unsupportedUntil = 0;
}

import { prisma } from '../../lib/prisma.js';
import { broadcastJsonToTelecrmAppsInTenant } from '../realtime/realtimeHub.js';
import { readAutobotMisoExtKey } from './telecrmMisoMarks.cache.js';
import {
  AUTOBOT_SOOMGO_READS_URL,
  SOOMGO_READS_CACHE_MS,
  SOOMGO_READS_WATCH_MS,
  brandKey,
  markAllSeen,
  parseSoomgoReadsBody,
  selectNewReads,
  soomgoReadPushText,
  type NewSoomgoRead,
  type SoomgoReadsByBrand,
  type SoomgoReadsCache,
} from './telecrmSoomgoReads.logic.js';

type FetchLike = typeof fetch;

let cache: SoomgoReadsCache | null = null;
let flight: Promise<SoomgoReadsByBrand> | null = null;

function countRooms(b: SoomgoReadsByBrand | undefined): number {
  return b ? Object.values(b).reduce((n, rooms) => n + Object.keys(rooms).length, 0) : 0;
}

async function fetchReads(
  query: string,
  fetchImpl: FetchLike,
): Promise<{ now: number; brands: SoomgoReadsByBrand } | null> {
  const key = readAutobotMisoExtKey();
  if (!key) return null;
  try {
    const res = await fetchImpl(`${AUTOBOT_SOOMGO_READS_URL}?${query}`, {
      method: 'GET',
      headers: { 'X-Miso-Ext-Key': key },
    });
    if (!res.ok) {
      console.info('[telecrm/soomgo-reads] autobot get failed', res.status);
      return null;
    }
    const parsed = parseSoomgoReadsBody(await res.json().catch(() => null));
    if (!parsed) console.info('[telecrm/soomgo-reads] autobot get bad body');
    return parsed;
  } catch {
    console.info('[telecrm/soomgo-reads] autobot get failed', 'network');
    return null;
  }
}

/** 앱 딱지용 3일치 — 30초 캐시, 오토봇이 실패하면 마지막 캐시 */
export async function loadSoomgoReads(fetchImpl: FetchLike = fetch): Promise<SoomgoReadsByBrand> {
  if (cache && Date.now() - cache.at < SOOMGO_READS_CACHE_MS) return cache.brands;
  if (flight) return flight;
  flight = (async () => {
    try {
      const got = await fetchReads('days=3', fetchImpl);
      if (!got) return cache?.brands ?? {};
      cache = { at: Date.now(), brands: got.brands };
      return got.brands;
    } finally {
      flight = null;
    }
  })();
  return flight;
}

// ---------------- 새 견적 읽음 → 마케터 앱 알림 ----------------

const seen = new Set<string>();
let since = 0;
let primed = false;
let timer: ReturnType<typeof setInterval> | null = null;
let running = false;

type Sender = (tenantId: string, data: object) => boolean;
let sender: Sender = broadcastJsonToTelecrmAppsInTenant;
export function soomgoReadSender(): Sender {
  return sender;
}

/** 테스트에서 실제 앱 알림 대신 기록만 하게 바꾼다. */
export function setSoomgoReadSender(next: Sender | null): void {
  sender = next ?? broadcastJsonToTelecrmAppsInTenant;
}

export async function skTenantBrands(): Promise<{ tenantId: string; brandIdByKey: Map<string, string> } | null> {
  const tenant = await prisma.tenant.findFirst({ where: { slug: 'sk' }, select: { id: true } });
  if (!tenant) return null;
  const rows = await prisma.operatingCompany.findMany({
    where: { tenantId: tenant.id, isActive: true },
    select: { id: true, name: true },
  });
  return { tenantId: tenant.id, brandIdByKey: new Map(rows.map((r) => [brandKey(r.name), r.id] as const)) };
}

function deliver(tenantId: string, brandIdByKey: Map<string, string>, items: NewSoomgoRead[]): number {
  let n = 0;
  for (const it of items) {
    const brandId = brandIdByKey.get(brandKey(it.brand));
    if (!brandId) continue;
    const text = soomgoReadPushText(it.brand, it.read);
    const ok = sender(tenantId, {
      type: 'telecrm:soomgo-read',
      brand: it.brand,
      brandId,
      room: it.room,
      title: text.title,
      body: text.body,
    });
    if (ok) n++;
  }
  return n;
}

/** 20초마다 — since 뒤로 바뀐 것만 받아 처음 보는 방을 알린다. 서버가 막 켜졌으면 본 것으로만 표시. */
export async function tickSoomgoReads(fetchImpl: FetchLike = fetch): Promise<number> {
  if (running) return 0;
  running = true;
  try {
    const got = await fetchReads(primed && since ? `days=3&since=${since}` : 'days=3', fetchImpl);
    if (!got) return 0;
    since = got.now;
    if (!primed) {
      markAllSeen(got.brands, seen);
      primed = true;
      console.info('[telecrm/soomgo-reads] primed', countRooms(got.brands));
      return 0;
    }
    if (cache) cache = null; // 앱 딱지도 새로
    const fresh = selectNewReads(got.brands, seen, Date.now());
    if (fresh.length === 0) return 0;
    const ctx = await skTenantBrands();
    if (!ctx) return 0;
    const sent = deliver(ctx.tenantId, ctx.brandIdByKey, fresh);
    console.info('[telecrm/soomgo-reads] new reads', fresh.length, 'delivered', sent);
    return sent;
  } finally {
    running = false;
  }
}

/** SOOMGO_READ_WATCH=off 이면 멈춘다. 키가 없으면 켜지 않는다. */
export function startSoomgoReadsWatcher(): void {
  if (timer) return;
  if ((process.env.SOOMGO_READ_WATCH ?? '').trim().toLowerCase() === 'off') return;
  if (!readAutobotMisoExtKey()) return;
  const tick = () => {
    void tickSoomgoReads().catch(() => {
      console.warn('[telecrm/soomgo-reads] tick failed');
    });
  };
  tick();
  timer = setInterval(tick, SOOMGO_READS_WATCH_MS);
  timer.unref();
}

export function resetSoomgoReadsForTests(): void {
  cache = null;
  flight = null;
  seen.clear();
  since = 0;
  primed = false;
  running = false;
}

/**
 * 오토봇 숨고 「견적 읽음」 — 숨고 고객이 우리 견적을 읽은 방 목록(브랜드별).
 * GET https://auto.skcleantec.com/api/v1/ext/soomgo/reads?days=3[&since=ms]  (X-Miso-Ext-Key)
 * 응답: { ok, now, brands: { "타나클린": { "<방 번호>": { customer, region, date, read_at, updated_at, second, handled } } } }
 */
export const AUTOBOT_SOOMGO_READS_URL = 'https://auto.skcleantec.com/api/v1/ext/soomgo/reads';
export const SOOMGO_READS_CACHE_MS = 30_000;
export const SOOMGO_READS_WATCH_MS = 20_000;
/** 앱 딱지는 읽은 지 3일까지만 */
export const SOOMGO_READ_MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000;

const ROOM_RE = /^\d{4,12}$/;

export type SoomgoRead = {
  customer: string;
  region: string;
  date: string;
  read_at: number;
  updated_at: number;
  second: string;
  handled: string;
};

export type SoomgoReadsByBrand = Record<string, Record<string, SoomgoRead>>;

export type SoomgoReadsCache = { at: number; brands: SoomgoReadsByBrand };

export function brandKey(name: string | null | undefined): string {
  return String(name ?? '').replace(/\s/g, '').toLowerCase();
}

function str(v: unknown, max = 80): string {
  return typeof v === 'string' ? v.trim().slice(0, max) : '';
}

function num(v: unknown): number {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** 오토봇 응답을 검사해 쓸 수 있는 것만 남긴다 */
export function parseSoomgoReadsBody(raw: unknown): { now: number; brands: SoomgoReadsByBrand } | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const body = raw as { ok?: unknown; now?: unknown; brands?: unknown };
  if (body.ok !== true || !body.brands || typeof body.brands !== 'object' || Array.isArray(body.brands)) return null;
  const out: SoomgoReadsByBrand = {};
  for (const [brand, rooms] of Object.entries(body.brands as Record<string, unknown>)) {
    if (!brand.trim() || !rooms || typeof rooms !== 'object' || Array.isArray(rooms)) continue;
    const list: Record<string, SoomgoRead> = {};
    for (const [room, v] of Object.entries(rooms as Record<string, unknown>)) {
      if (!ROOM_RE.test(room) || !v || typeof v !== 'object') continue;
      const r = v as Record<string, unknown>;
      const readAt = num(r.read_at);
      if (!readAt) continue;
      list[room] = {
        customer: str(r.customer, 40),
        region: str(r.region, 60),
        date: str(r.date, 40),
        read_at: readAt,
        updated_at: num(r.updated_at) || readAt,
        second: str(r.second, 10),
        handled: str(r.handled, 30),
      };
    }
    out[brand.trim()] = list;
  }
  return { now: num(body.now) || Date.now(), brands: out };
}

/** 앱 딱지용 — 그 브랜드의 방만, 읽은 지 3일 안 된 것만 */
export function pickBrandReads(
  brands: SoomgoReadsByBrand,
  brandName: string,
  nowMs: number,
): Record<string, SoomgoRead> {
  const want = brandKey(brandName);
  if (!want) return {};
  const out: Record<string, SoomgoRead> = {};
  for (const [brand, rooms] of Object.entries(brands)) {
    if (brandKey(brand) !== want) continue;
    for (const [room, r] of Object.entries(rooms)) {
      if (nowMs - r.read_at <= SOOMGO_READ_MAX_AGE_MS) out[room] = r;
    }
  }
  return out;
}

export function seenKey(brand: string, room: string): string {
  return `${brandKey(brand)}|${room}`;
}

export type NewSoomgoRead = { brand: string; room: string; read: SoomgoRead };

/**
 * 처음 보는 방만 알림 대상으로 고른다. 이미 누가 상담을 잡은 방(handled)은 알리지 않는다.
 * 본 방은 handled 여부와 상관없이 seen 에 넣어 같은 방을 두 번 알리지 않는다.
 */
export function selectNewReads(brands: SoomgoReadsByBrand, seen: Set<string>, nowMs: number): NewSoomgoRead[] {
  const out: NewSoomgoRead[] = [];
  for (const [brand, rooms] of Object.entries(brands)) {
    for (const [room, read] of Object.entries(rooms)) {
      const key = seenKey(brand, room);
      if (seen.has(key)) continue;
      seen.add(key);
      if (read.handled) continue;
      if (nowMs - read.read_at > SOOMGO_READ_MAX_AGE_MS) continue;
      out.push({ brand, room, read });
    }
  }
  return out;
}

/** 첫 실행(서버 재시작) — 지금 있는 방은 「본 것」으로만 표시 */
export function markAllSeen(brands: SoomgoReadsByBrand, seen: Set<string>): void {
  for (const [brand, rooms] of Object.entries(brands)) {
    for (const room of Object.keys(rooms)) seen.add(seenKey(brand, room));
  }
}

/** 홍길동 → 홍*동, 홍길 → 홍*, 한 글자는 그대로 */
export function maskCustomerName(name: string): string {
  const n = name.trim();
  if (n.length <= 1) return n || '고객';
  if (n.length === 2) return `${n[0]}*`;
  return `${n[0]}${'*'.repeat(n.length - 2)}${n[n.length - 1]}`;
}

export function soomgoReadPushText(brand: string, read: SoomgoRead): { title: string; body: string } {
  const who = `${maskCustomerName(read.customer)} 고객`;
  const parts = [who, read.region, read.date].filter((s) => s && s.trim());
  return {
    title: `[${brand}] 👀 숨고 고객이 견적을 읽었습니다`,
    body: `${parts.join(' · ')} — 지금 연락하면 가장 좋은 때입니다`,
  };
}

/**
 * 오토봇 알림 묶음 → 마케터 앱(텔레CRM) 알림.
 * GET https://auto.skcleantec.com/api/v1/ext/alerts?days=3[&since=ms]  (X-Miso-Ext-Key)
 * 응답: { ok, now, items: [{ id, kind, platform, brand, room, customer, region, date, preview, handled, at }] }
 *   platform: soomgo | miso
 *   kind: req(새 견적요청·미소는 견적 확인 고객) | read(숨고 견적 읽음) | msg(고객 새 메시지)
 * 어떤 알림을 받을지는 앱(폰)마다 숨고·미소 × 종류 × 브랜드로 정한다 — 서버는 모두 보낸다.
 */
import { maskCustomerName } from './telecrmSoomgoReads.logic.js';

export const AUTOBOT_ALERTS_URL = 'https://auto.skcleantec.com/api/v1/ext/alerts';
export const ALERT_MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000;

export type AlertPlatform = 'soomgo' | 'miso';
export type AlertKind = 'req' | 'read' | 'msg';

export type AutobotAlert = {
  id: string;
  kind: AlertKind;
  platform: AlertPlatform;
  brand: string;
  room: string;
  customer: string;
  region: string;
  date: string;
  preview: string;
  handled: string;
  at: number;
};

function str(v: unknown, max = 80): string {
  return typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

function num(v: unknown): number {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function parseAlertsBody(raw: unknown): { now: number; items: AutobotAlert[] } | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const body = raw as { ok?: unknown; now?: unknown; items?: unknown };
  if (body.ok !== true || !Array.isArray(body.items)) return null;
  const items: AutobotAlert[] = [];
  for (const v of body.items) {
    if (!v || typeof v !== 'object') continue;
    const r = v as Record<string, unknown>;
    const platform = r.platform === 'soomgo' || r.platform === 'miso' ? r.platform : null;
    const kind = r.kind === 'req' || r.kind === 'read' || r.kind === 'msg' ? r.kind : null;
    const id = str(r.id, 120);
    const brand = str(r.brand, 40);
    const at = num(r.at);
    if (!platform || !kind || !id || !brand || !at) continue;
    const room = str(r.room, 20);
    items.push({
      id,
      kind,
      platform,
      brand,
      room: /^\d{4,12}$/.test(room) ? room : '',
      customer: str(r.customer, 40),
      region: str(r.region, 60),
      date: str(r.date, 40),
      preview: str(r.preview, 60),
      handled: str(r.handled, 30),
      at,
    });
  }
  return { now: num(body.now) || Date.now(), items };
}

/**
 * 처음 보는 알림만 고른다. 누가 이미 상담을 잡은 견적요청·견적 읽음은 알리지 않는다.
 * 본 것은 seen 에 넣어 같은 알림을 두 번 보내지 않는다 (고객 새 메시지는 오토봇이 메시지마다 id 를 바꿔 준다).
 */
export function selectNewAlerts(items: AutobotAlert[], seen: Set<string>, nowMs: number): AutobotAlert[] {
  const out: AutobotAlert[] = [];
  for (const it of items) {
    if (seen.has(it.id)) continue;
    seen.add(it.id);
    if (it.handled && it.kind !== 'msg') continue;
    if (nowMs - it.at > ALERT_MAX_AGE_MS) continue;
    out.push(it);
  }
  return out;
}

const PLATFORM_LABEL: Record<AlertPlatform, string> = { soomgo: '숨고', miso: '미소' };

export function alertPushText(it: AutobotAlert): { title: string; body: string } {
  const who = `${maskCustomerName(it.customer)} 고객`;
  const where = [who, it.region, it.date].filter((s) => s && s.trim()).join(' · ');
  const p = PLATFORM_LABEL[it.platform];
  if (it.kind === 'msg') {
    return { title: `[${it.brand}] 💬 ${p} 고객 메시지`, body: it.preview ? `${who} — ${it.preview}` : who };
  }
  if (it.kind === 'read') {
    return { title: `[${it.brand}] 👀 ${p} 고객이 견적을 읽었습니다`, body: `${where} — 지금 연락하면 가장 좋은 때입니다` };
  }
  if (it.platform === 'miso') {
    return { title: `[${it.brand}] 👀 미소 고객이 견적을 확인했습니다`, body: `${where} — 지금 연락하면 가장 좋은 때입니다` };
  }
  return { title: `[${it.brand}] 📝 ${p} 새 견적요청`, body: where };
}

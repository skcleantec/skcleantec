/**
 * 관제·CRM 방 목록용 「방 요약」.
 * 목록에는 마지막 말·사진 빠짐 표시만 필요한데, 부를 때마다 방 200개의 대화 전체와 보낸 기록 수천 줄을 읽고 있었다.
 * - 대화: 방의 updatedAt 이 그대로면 앞서 뽑아 둔 요약을 쓰고, 바뀐 방만 대화를 읽는다.
 * - 보낸 사람: 방의 보낸 기록 수·마지막 시각과 우리 마지막 말이 그대로면 앞서 찾은 답을 쓴다.
 * 기억이 비어 있어도(재시작) 다시 읽어 채우므로 결과는 늘 같다.
 */
import { prisma } from '../../lib/prisma.js';

export type LastBy = { who: 'bot' | 'person'; name: string | null; how: string | null };
type Turn = { from?: string; text?: unknown; images?: unknown };

export type RoomDigest = {
  updatedAt: number;
  /** 대화 맨 끝 말의 주인(그대로) — roomState 계산용 */
  lastFrom: string | null;
  /** 고객·우리 말만 놓고 본 마지막 주인 */
  lastTalkFrom: 'c' | 'p' | null;
  lastCustomer: string | null;
  /** 보낸 기록과 견줘야 해서 전체 글 */
  lastOurText: string | null;
  photoGap: boolean;
};

const BOT_KINDS = new Set(['bot', 'botEdit', 'form']);
const PHOTO = /\[사진 \d+장\]|\(사진 \d+장\)/;
const squash = (t: string) => t.replace(/\s+/g, ' ').trim();
const MAX_KEEP = 5000;

export function digestMessages(messages: unknown, updatedAt: Date): RoomDigest {
  const msgs = Array.isArray(messages) ? (messages as Turn[]) : [];
  let lastCustomer: string | null = null;
  let lastOurText: string | null = null;
  let lastTalkFrom: 'c' | 'p' | null = null;
  for (let i = msgs.length - 1; i >= 0 && (lastCustomer === null || lastOurText === null); i -= 1) {
    const m = msgs[i];
    if (m?.from !== 'c' && m?.from !== 'p') continue;
    lastTalkFrom ??= m.from;
    const text = typeof m.text === 'string' ? m.text : '';
    if (m.from === 'c') lastCustomer ??= text.slice(0, 160);
    else lastOurText ??= text;
  }
  return {
    updatedAt: updatedAt.getTime(),
    lastFrom: msgs.length ? (msgs[msgs.length - 1]?.from ?? null) : null,
    lastTalkFrom,
    lastCustomer,
    lastOurText,
    photoGap: msgs.some((m) => typeof m?.text === 'string' && PHOTO.test(m.text) && !(Array.isArray(m.images) && m.images.length)),
  };
}

const digests = new Map<string, RoomDigest>();

export async function loadRoomDigests(rooms: { id: string; updatedAt: Date }[]): Promise<Map<string, RoomDigest>> {
  const out = new Map<string, RoomDigest>();
  const need: string[] = [];
  for (const r of rooms) {
    const d = digests.get(r.id);
    if (d && d.updatedAt === r.updatedAt.getTime()) out.set(r.id, d);
    else need.push(r.id);
  }
  if (need.length) {
    if (digests.size > MAX_KEEP) digests.clear();
    const rows = await prisma.aiChatbotRoom.findMany({ where: { id: { in: need } }, select: { id: true, updatedAt: true, messages: true } });
    for (const row of rows) {
      const d = digestMessages(row.messages, row.updatedAt);
      digests.set(row.id, d);
      out.set(row.id, d);
    }
  }
  return out;
}

type SentLog = { channel: string; chatId: string; userName: string; kind: string; text: string };

/** 우리 마지막 말과 같은(없으면 앞 40자가 같은) 가장 최근 보낸 기록의 주인. logs 는 최근 것부터 */
export function pickLastBy(logs: SentLog[], text: string): LastBy {
  const t = squash(text);
  const head = t.slice(0, 40);
  const hit = logs.find((l) => squash(l.text) === t) ?? (head.length >= 12 ? logs.find((l) => squash(l.text).startsWith(head)) : undefined);
  // 기록이 없으면 숨고·미소 창에서 사람이 바로 보낸 글
  if (!hit) return { who: 'person', name: null, how: null };
  return { who: BOT_KINDS.has(hit.kind) ? 'bot' : 'person', name: hit.userName || null, how: hit.kind };
}

const lastBys = new Map<string, { sig: string; lastBy: LastBy }>();

export async function loadLastBys(
  tenantId: string,
  rooms: { id: string; channel: string; chatId: string }[],
  digestOf: Map<string, RoomDigest>,
): Promise<Map<string, LastBy>> {
  const out = new Map<string, LastBy>();
  const targets = rooms.filter((r) => digestOf.get(r.id)?.lastOurText != null);
  if (!targets.length) return out;
  const pair = (channel: string, chatId: string) => `${channel}|${chatId}`;
  const stats = await prisma.chatSentLog.groupBy({
    by: ['channel', 'chatId'],
    where: { tenantId, chatId: { in: targets.map((r) => r.chatId) } },
    _count: { _all: true },
    _max: { createdAt: true },
  });
  const statOf = new Map(stats.map((s) => [pair(s.channel, s.chatId), `${s._count._all}|${s._max.createdAt?.getTime() ?? 0}`]));
  const need: { room: (typeof targets)[number]; sig: string; text: string }[] = [];
  for (const room of targets) {
    const text = digestOf.get(room.id)!.lastOurText!;
    const stat = statOf.get(pair(room.channel, room.chatId));
    if (!stat) {
      out.set(room.id, pickLastBy([], text));
      continue;
    }
    const sig = `${stat}|${text}`;
    const kept = lastBys.get(room.id);
    if (kept && kept.sig === sig) out.set(room.id, kept.lastBy);
    else need.push({ room, sig, text });
  }
  if (lastBys.size > MAX_KEEP) lastBys.clear();
  for (let i = 0; i < need.length; i += 50) {
    const part = need.slice(i, i + 50);
    const logs = await prisma.chatSentLog.findMany({
      where: { tenantId, chatId: { in: part.map((p) => p.room.chatId) } },
      orderBy: { createdAt: 'desc' },
      take: 3000,
      select: { channel: true, chatId: true, userName: true, kind: true, text: true },
    });
    const byRoom = new Map<string, SentLog[]>();
    for (const l of logs) {
      const k = pair(l.channel, l.chatId);
      const list = byRoom.get(k);
      if (list) list.push(l);
      else byRoom.set(k, [l]);
    }
    for (const p of part) {
      const lastBy = pickLastBy(byRoom.get(pair(p.room.channel, p.room.chatId)) ?? [], p.text);
      lastBys.set(p.room.id, { sig: p.sig, lastBy });
      out.set(p.room.id, lastBy);
    }
  }
  return out;
}

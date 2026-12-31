/**
 * AI 상담봇 → 텔레그램 알림 (SK클린텍 사내용).
 * - 사람이 봐야 하는 방(봇이 넘김)·봇이 멈춤(로그인 풀림 등)을 텔레그램 방으로 알린다.
 * - 알림 아래 단추로 「초안 보내기 / 버리기」, 알림에 답장으로 글을 쓰면 그 글이 고객에게 나간다.
 * 설정: 봇 열쇠는 서버 환경값 TELEGRAM_BOT_TOKEN. 알림 받을 방은 화면(수집 설정 › 텔레그램 알림)에서
 * 「연결 코드 받기」 → 그 방에 `/link 123456` 을 보내 브랜드마다 연결한다(업체 설정에 저장). TELEGRAM_CHAT_ID 는 예비(연결한 방이 없을 때).
 */
import { createHash } from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import type { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import { broadcastJsonToStaff } from '../realtime/realtimeHub.js';
import { logRoomEvent } from './aiChatbotEvents.js';

const token = () => (process.env.TELEGRAM_BOT_TOKEN ?? '').trim();
const chatId = () => (process.env.TELEGRAM_CHAT_ID ?? '').trim();
export const telegramHasToken = (): boolean => Boolean(token());

/** 업체 설정에 저장하는 알림방 — 브랜드마다 하나 */
const TG_KEY = 'aiChatbotTelegram';
type TgRoom = { chatId: string; title: string; linkedAt: string; linkedBy: string };
/** off: 텔레그램 보내기를 꺼 둠(연결은 그대로 두고 알림만 멈춘다) */
type TgConf = { rooms: Record<string, TgRoom>; off: boolean };
const confCache = new Map<string, { at: number; conf: TgConf }>();
async function loadConf(tenantId: string, fresh = false): Promise<TgConf> {
  const c = confCache.get(tenantId);
  if (!fresh && c && Date.now() - c.at < 30_000) return c.conf;
  const t = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { config: true } });
  const raw = ((t?.config ?? {}) as Record<string, unknown>)[TG_KEY] as { rooms?: Record<string, Partial<TgRoom>>; off?: unknown } | undefined;
  const rooms: Record<string, TgRoom> = {};
  for (const [k, v] of Object.entries(raw?.rooms ?? {})) {
    const id = String(v?.chatId ?? '').trim();
    if (/^-?\d{3,20}$/.test(id)) rooms[k] = { chatId: id, title: String(v?.title ?? '').slice(0, 80), linkedAt: String(v?.linkedAt ?? ''), linkedBy: String(v?.linkedBy ?? '').slice(0, 40) };
  }
  const conf = { rooms, off: raw?.off === true };
  confCache.set(tenantId, { at: Date.now(), conf });
  return conf;
}
async function saveRoom(tenantId: string, brandId: string, room: TgRoom | null): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const t = await tx.tenant.findUnique({ where: { id: tenantId }, select: { config: true } });
    const cfg = (t?.config ?? {}) as Record<string, unknown>;
    const prev = (cfg[TG_KEY] ?? {}) as { rooms?: Record<string, TgRoom>; off?: boolean };
    const rooms = { ...(prev.rooms ?? {}) };
    if (room) rooms[brandId] = room;
    else delete rooms[brandId];
    await tx.tenant.update({ where: { id: tenantId }, data: { config: { ...cfg, [TG_KEY]: { ...prev, rooms } } as Prisma.InputJsonValue } });
  });
  confCache.delete(tenantId);
}
/** 이 브랜드 알림을 보낼 방 — 그 브랜드 방, 없으면 연결된 다른 방, 그것도 없으면 예비(환경값) */
async function roomFor(tenantId: string, brandId: string | null): Promise<string> {
  const { rooms, off } = await loadConf(tenantId);
  if (off) return '';
  if (brandId && rooms[brandId]) return rooms[brandId].chatId;
  const any = Object.values(rooms)[0];
  return any?.chatId ?? chatId();
}
/** 이 업체가 알림을 받는 방 모두(봇이 멈췄을 때처럼 브랜드를 가리지 않는 알림) */
async function allRooms(tenantId: string): Promise<string[]> {
  const { rooms, off } = await loadConf(tenantId);
  if (off) return [];
  const ids = [...new Set(Object.values(rooms).map((r) => r.chatId))];
  return ids.length ? ids : chatId() ? [chatId()] : [];
}
/** 이 방이 그 업체의 알림방인가(단추·답장을 받아 줄지) */
async function isTenantRoom(tenantId: string, from: string): Promise<boolean> {
  const { rooms } = await loadConf(tenantId);
  return Object.values(rooms).some((r) => r.chatId === from) || (Boolean(chatId()) && chatId() === from);
}
/** 텔레그램 보내기 켜기·끄기 */
export async function telegramSetOn(tenantId: string, on: boolean): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const t = await tx.tenant.findUnique({ where: { id: tenantId }, select: { config: true } });
    const cfg = (t?.config ?? {}) as Record<string, unknown>;
    const prev = (cfg[TG_KEY] ?? {}) as Record<string, unknown>;
    await tx.tenant.update({ where: { id: tenantId }, data: { config: { ...cfg, [TG_KEY]: { ...prev, off: !on } } as Prisma.InputJsonValue } });
  });
  confCache.delete(tenantId);
}

/** 연결 코드 — 화면에서 받은 6자리를 10분 안에 그 방에 `/link 코드` 로 보내면 그 방이 그 브랜드 알림방이 된다 */
const linkCodes = new Map<string, { tenantId: string; brandId: string; brandName: string; by: string; exp: number }>();
export function telegramLinkCode(tenantId: string, brandId: string, brandName: string, by: string): string {
  for (const [k, v] of linkCodes) if (v.exp < Date.now() || (v.tenantId === tenantId && v.brandId === brandId)) linkCodes.delete(k);
  let code = '';
  do code = String(Math.floor(100000 + Math.random() * 900000));
  while (linkCodes.has(code));
  linkCodes.set(code, { tenantId, brandId, brandName, by, exp: Date.now() + 10 * 60_000 });
  return code;
}
/** 화면에 보여 줄 연결 상태 */
export async function telegramStatus(tenantId: string): Promise<{ token: boolean; bot: string | null; on: boolean; rooms: Record<string, { title: string; linkedAt: string; linkedBy: string }> }> {
  const { rooms, off } = await loadConf(tenantId, true);
  const me = token() ? await call<{ username?: string }>('getMe', {}) : null;
  return { token: Boolean(token()), bot: me?.username ?? null, on: !off, rooms: Object.fromEntries(Object.entries(rooms).map(([k, v]) => [k, { title: v.title, linkedAt: v.linkedAt, linkedBy: v.linkedBy }])) };
}
export async function telegramUnlink(tenantId: string, brandId: string): Promise<void> {
  await saveRoom(tenantId, brandId, null);
}
export async function telegramTest(tenantId: string, brandId: string, brandName: string): Promise<boolean> {
  const { rooms } = await loadConf(tenantId);
  const to = rooms[brandId]?.chatId ?? Object.values(rooms)[0]?.chatId ?? chatId();
  return to ? telegramSend(`✅ ${brandName} AI 상담봇 알림 시험이에요. 이 방으로 알림이 와요.`, undefined, to) : false;
}
/** 텔레그램이 우리 서버를 부를 때 같이 보내는 확인값 — 봇 열쇠에서 만든다(따로 정할 것 없음) */
const hookSecret = () => createHash('sha256').update(`cb-aibot|${token()}`).digest('hex').slice(0, 40);

type Button = { text: string; callback_data?: string; url?: string };
async function call<T = unknown>(method: string, body: Record<string, unknown>): Promise<T | null> {
  if (!token()) return null;
  try {
    const res = await fetch(`https://api.telegram.org/bot${token()}/${method}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000) });
    const j = (await res.json().catch(() => null)) as { ok?: boolean; result?: T; description?: string } | null;
    if (!j?.ok) {
      console.warn('[ai-chatbot] 텔레그램', method, '실패:', String(j?.description ?? res.status).slice(0, 120));
      return null;
    }
    return (j.result ?? null) as T | null;
  } catch (e) {
    console.warn('[ai-chatbot] 텔레그램', method, '실패:', e instanceof Error ? e.name : 'error');
    return null;
  }
}
const cut = (v: string, n: number) => (v.length > n ? `${v.slice(0, n)}…` : v);

export async function telegramSend(text: string, buttons?: Button[][], to?: string): Promise<boolean> {
  const target = to ?? chatId();
  if (!token() || !target) return false;
  const r = await call('sendMessage', { chat_id: target, text: cut(text, 3900), disable_web_page_preview: true, ...(buttons?.length ? { reply_markup: { inline_keyboard: buttons } } : {}) });
  return Boolean(r);
}

const CHANNEL_KO: Record<string, string> = { soomgo: '숨고', miso: '미소' };
const tagOf = (kind: 'd' | 'r', id: string) => `#${kind}_${id.replace(/-/g, '')}`;
const uuidOf = (hex: string) => `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
const controlUrl = () => {
  const base = (process.env.AIBOT_PUBLIC_URL ?? process.env.PUBLIC_APP_URL ?? '').trim().replace(/\/$/, '');
  return base ? `${base}/admin/ai-chatbot?view=control` : '';
};

type HandoffDraft = { id: string; tenantId: string; operatingCompanyId: string | null; channel: string; chatId: string; customerLabel: string; customerMessage: string; draftText: string; handoffReason: string | null };
const reminded = new Map<string, { at: number; n: number }>();

/** 리뷰 페이백 링크를 못 찾은 방 — 봇이 「확인해서 보내 드릴게요」를 보내고, 링크가 나갈 때까지 계속 알린다 */
export const PAYBACK_NO_LINK_REASON = '리뷰 페이백 링크 없음 — 고객 접수에서 페이백 신청 링크를 찾아 보내 주세요';
const PAYBACK_DONE_TAG = '[페이백 처리끝]';
const isPaybackDraft = (d: { handoffReason: string | null }) => Boolean(d.handoffReason?.startsWith('리뷰 페이백 링크 없음'));

/** 봇이 사람에게 넘긴 방 — 고객 이름·브랜드·고객 번호·물어본 내용. again: 아직 답이 안 나간 방 다시 알림 */
export async function telegramHandoff(d: HandoffDraft, again = 0): Promise<void> {
  if (!token()) return;
  const to = await roomFor(d.tenantId, d.operatingCompanyId);
  if (!to) return;
  const oc = d.operatingCompanyId ? await prisma.operatingCompany.findFirst({ where: { id: d.operatingCompanyId, tenantId: d.tenantId }, select: { name: true } }).catch(() => null) : null;
  const pay = isPaybackDraft(d);
  const head = pay
    ? again ? `⏰ 리뷰 페이백 링크가 아직 안 나갔어요 (${again}번째 알림)` : '🎁 리뷰 페이백 링크를 보내 주세요'
    : again ? `⏰ 아직 답이 안 나갔어요 (${again}번째 알림)` : '🙋 사람 확인이 필요해요';
  const lines = [
    head,
    `브랜드: ${oc?.name ?? '—'} · ${CHANNEL_KO[d.channel] ?? d.channel}`,
    `고객: ${d.customerLabel} (고객 번호 ${d.chatId})`,
    ...(d.handoffReason ? [`넘긴 이유: ${cut(d.handoffReason, 150)}`] : []),
    '',
    '고객이 물어본 내용:',
    cut(d.customerMessage, 900),
    ...(d.draftText.trim() ? ['', pay ? '봇이 고객에게 보낸 말:' : '봇이 써 둔 초안:', cut(d.draftText, 1200)] : []),
    ...(pay ? ['', '링크를 보내면 알림이 멈춰요. 직접 보냈으면 「링크 보냈어요」를 눌러 주세요.'] : []),
    '',
    '↩️ 이 알림에 「답장」으로 글을 쓰면 그 글이 고객에게 나가요.',
    tagOf('d', d.id),
  ];
  const url = controlUrl();
  const row: Button[] = pay
    ? [{ text: '✅ 링크 보냈어요 (알림 끄기)', callback_data: `p:${d.id}` }]
    : [...(d.draftText.trim() ? [{ text: '✅ 초안 그대로 보내기', callback_data: `s:${d.id}` }] : []), { text: '🗑 버리기', callback_data: `x:${d.id}` }];
  await telegramSend(lines.join('\n'), [row, ...(url ? [[{ text: '관제 열기', url }]] : [])], to);
  reminded.set(d.id, { at: Date.now(), n: again });
}

/** 넘겼는데 여전히 답이 안 나간 방 — 15분마다, 세 번까지 다시 알린다 */
export async function telegramRemindHandoffs(tenantId: string): Promise<number> {
  if (!token() || !(await allRooms(tenantId)).length) return 0;
  const list = await prisma.aiChatbotDraft.findMany({
    where: { tenantId, status: 'PENDING', handoffReason: { not: null }, NOT: { handoffReason: { startsWith: '리뷰 페이백 링크 없음' } }, createdAt: { lt: new Date(Date.now() - 15 * 60_000), gt: new Date(Date.now() - 6 * 3600_000) } },
    orderBy: { createdAt: 'asc' },
    take: 20,
    select: { id: true, tenantId: true, operatingCompanyId: true, channel: true, chatId: true, customerLabel: true, customerMessage: true, draftText: true, handoffReason: true },
  });
  let sent = 0;
  for (const d of list) {
    const r = reminded.get(d.id) ?? { at: 0, n: 0 };
    if (r.n >= 3 || Date.now() - r.at < 15 * 60_000) continue;
    if (sent >= 3) break; // 한 번에 너무 많이 쏟아지지 않게
    await telegramHandoff(d, r.n + 1);
    sent += 1;
  }
  return sent;
}

/** 리뷰 페이백 링크 — 고객에게 링크가 나갈 때까지(또는 「링크 보냈어요」를 누를 때까지) 30분마다 알린다. 밤(22시~8시)에는 쉰다. 3일 지나면 그만 */
async function remindPaybacks(): Promise<void> {
  if (!token()) return;
  const h = new Date(Date.now() + 9 * 3600_000).getUTCHours();
  if (h < 8 || h >= 22) return;
  const list = await prisma.aiChatbotDraft.findMany({
    where: { handoffReason: { startsWith: '리뷰 페이백 링크 없음' }, status: { not: 'DISMISSED' }, createdAt: { gt: new Date(Date.now() - 3 * 24 * 3600_000) } },
    orderBy: { createdAt: 'asc' },
    take: 50,
    select: { id: true, tenantId: true, operatingCompanyId: true, channel: true, chatId: true, customerLabel: true, customerMessage: true, draftText: true, handoffReason: true, note: true, createdAt: true },
  });
  for (const d of list) {
    if (d.note?.includes(PAYBACK_DONE_TAG)) continue;
    // 링크가 나갔는지 — 그 뒤에 우리가 보낸 글(봇·사람·텔레그램)이나 방 대화에 페이백 주소가 있으면 끝
    const [later, room] = await Promise.all([
      prisma.aiChatbotDraft.count({ where: { tenantId: d.tenantId, channel: d.channel, chatId: d.chatId, createdAt: { gt: d.createdAt }, status: { in: ['APPROVED', 'SENT'] }, OR: [{ finalText: { contains: 'review-payback' } }, { draftText: { contains: 'review-payback' } }] } }),
      prisma.aiChatbotRoom.findFirst({ where: { tenantId: d.tenantId, channel: d.channel, chatId: d.chatId }, select: { messages: true, endedAt: true } }),
    ]);
    const talk = Array.isArray(room?.messages) ? (room!.messages as { from?: string; text?: string }[]) : [];
    if (later > 0 || talk.some((m) => m?.from !== 'c' && typeof m?.text === 'string' && m.text.includes('review-payback'))) {
      await prisma.aiChatbotDraft.update({ where: { id: d.id }, data: { note: [d.note, PAYBACK_DONE_TAG].filter(Boolean).join(' · ') } }).catch(() => null);
      continue;
    }
    const r = reminded.get(d.id) ?? { at: 0, n: 0 };
    if (Date.now() - r.at < 30 * 60_000) continue;
    await telegramHandoff(d, r.n + 1);
  }
}
let paybackTimer: ReturnType<typeof setInterval> | null = null;
export function startAiChatbotPaybackWatch(): void {
  if (paybackTimer) return;
  setTimeout(() => void remindPaybacks().catch(() => null), 90_000);
  paybackTimer = setInterval(() => void remindPaybacks().catch(() => null), 5 * 60_000);
}

/** 봇이 멈춤 — 로그인 풀림·창을 못 염 */
export async function telegramBotStopped(tenantId: string, title: string, body: string): Promise<void> {
  if (!token()) return;
  const url = controlUrl();
  for (const to of await allRooms(tenantId)) await telegramSend(`🚨 ${title}\n${body}`, url ? [[{ text: '관제 열기', url }]] : undefined, to);
}

/** 방을 주면 화면이 그 방만 다시 읽는다(aiChatbot.routes 의 notifyBot 과 같은 모양) */
const notifyBot = (tenantId: string, what: 'rooms' | 'outbox', room?: { channel: string; chatId: string } | null) =>
  broadcastJsonToStaff({ type: 'aibot:changed', what, ...(room ? { chats: [`${room.channel}:${room.chatId}`] } : {}) }, tenantId);

/** 텔레그램에서 쓴 글을 그 방 고객에게 보내기로 한다 — 확인 기다리던 초안이 있으면 그 초안을 고쳐 보내는 것으로 친다 */
async function sendFromTelegram(draftId: string, text: string, who = ''): Promise<string> {
  const d = await prisma.aiChatbotDraft.findUnique({ where: { id: draftId }, select: { id: true, tenantId: true, operatingCompanyId: true, channel: true, chatId: true, customerLabel: true, status: true } });
  if (!d) return '이 알림의 방을 찾지 못했어요.';
  const room = await prisma.aiChatbotRoom.findFirst({ where: { tenantId: d.tenantId, channel: d.channel, chatId: d.chatId }, select: { id: true, endedAt: true } });
  if (room?.endedAt) return '이미 끝난 방이에요. 숨고·미소에서 직접 답해 주세요.';
  await logRoomEvent(d.tenantId, { roomId: room?.id, channel: d.channel, chatId: d.chatId, customerLabel: d.customerLabel, operatingCompanyId: d.operatingCompanyId }, null, 'send', text.slice(0, 200), `텔레그램${who ? ` · ${who}` : ''}`);
  if (d.status === 'PENDING') {
    const r = await prisma.aiChatbotDraft.updateMany({ where: { id: d.id, status: 'PENDING' }, data: { status: 'APPROVED', finalText: text, decidedVia: 'telegram', decidedAt: new Date() } });
    if (r.count > 0) {
      notifyBot(d.tenantId, 'outbox', d);
      return `보내기로 했어요 → ${d.customerLabel} 님`;
    }
  }
  await prisma.aiChatbotDraft.updateMany({ where: { tenantId: d.tenantId, channel: d.channel, chatId: d.chatId, status: 'PENDING' }, data: { status: 'DISMISSED', decidedVia: 'telegram', decidedAt: new Date() } });
  await prisma.aiChatbotDraft.create({
    data: {
      tenantId: d.tenantId,
      operatingCompanyId: d.operatingCompanyId,
      channel: d.channel,
      chatId: d.chatId,
      customerLabel: d.customerLabel,
      customerMessage: '(직접 답함)',
      messageKey: createHash('sha256').update(`manual|${Date.now()}|${text}`).digest('hex'),
      context: [] as unknown as Prisma.InputJsonValue,
      draftText: text,
      finalText: text,
      model: 'manual',
      status: 'APPROVED',
      decidedVia: 'telegram',
      decidedAt: new Date(),
    },
  });
  notifyBot(d.tenantId, 'outbox', d);
  return `보내기로 했어요 → ${d.customerLabel} 님`;
}

type TgMessage = { message_id: number; chat: { id: number | string }; text?: string; from?: { first_name?: string }; reply_to_message?: { text?: string } };
type TgUpdate = { message?: TgMessage; callback_query?: { id: string; data?: string; from?: { first_name?: string }; message?: TgMessage } };

/** 텔레그램이 부르는 주소 — 로그인 없이 열려 있으므로 확인값과 방 번호로만 믿는다 */
export const aiChatbotTelegramRouter = Router();
aiChatbotTelegramRouter.post('/webhook', async (req: Request, res: Response) => {
  res.json({ ok: true }); // 텔레그램에는 바로 답한다(다시 보내지 않게)
  try {
    if (!token() || req.get('X-Telegram-Bot-Api-Secret-Token') !== hookSecret()) return;
    const u = (req.body ?? {}) as TgUpdate;
    const msg = u.message ?? u.callback_query?.message;
    const from = String(msg?.chat?.id ?? '');
    if (!from) return;
    const text = (u.message?.text ?? '').trim();
    // 방 연결 — 화면에서 받은 코드를 이 방에 `/link 123456` 으로 보낸다
    const link = u.message ? /^\/link(?:@\w+)?\s+(\d{6})\b/.exec(text) : null;
    if (link) {
      const c = linkCodes.get(link[1]);
      if (!c || c.exp < Date.now()) {
        await telegramSend('연결 코드가 맞지 않거나 10분이 지났어요. 청소비서 「수집 설정 › 텔레그램 알림」에서 코드를 새로 받아 주세요.', undefined, from);
        return;
      }
      linkCodes.delete(link[1]);
      const chat = u.message?.chat as { title?: string; first_name?: string } | undefined;
      await saveRoom(c.tenantId, c.brandId, { chatId: from, title: String(chat?.title ?? chat?.first_name ?? '').slice(0, 80), linkedAt: new Date().toISOString(), linkedBy: c.by });
      broadcastJsonToStaff({ type: 'aibot:telegram' }, c.tenantId);
      await telegramSend(`✅ 이 방은 이제 ${c.brandName} AI 상담봇 알림방이에요.\n사람 확인이 필요한 고객, 봇이 멈춘 일이 여기로 와요.`, undefined, from);
      return;
    }
    if (u.message && /^\/(start|id)\b/.test(text)) {
      await telegramSend('청소비서 AI 상담봇이에요.\n이 방에서 알림을 받으려면 청소비서 「AI 상담봇 › 수집 설정 › 텔레그램 알림」에서 「연결 코드 받기」를 누르고, 나온 `/link 123456` 을 이 방에 보내 주세요.', undefined, from);
      return;
    }
    const cq = u.callback_query;
    if (cq?.data) {
      const m = /^([sxp]):([0-9a-f-]{36})$/.exec(cq.data);
      let note = '처리하지 못했어요.';
      if (m && m[1] === 'p') {
        const d = await prisma.aiChatbotDraft.findUnique({ where: { id: m[2] }, select: { id: true, tenantId: true, note: true, customerLabel: true } });
        if (d && (await isTenantRoom(d.tenantId, from))) {
          if (!d.note?.includes(PAYBACK_DONE_TAG)) await prisma.aiChatbotDraft.update({ where: { id: d.id }, data: { note: [d.note, PAYBACK_DONE_TAG].filter(Boolean).join(' · ') } });
          note = `✅ ${d.customerLabel} 님 페이백 알림을 껐어요`;
        }
      } else if (m) {
        const d = await prisma.aiChatbotDraft.findUnique({ where: { id: m[2] }, select: { id: true, tenantId: true, draftText: true, customerLabel: true } });
        // 그 업체가 연결한 방에서 누른 것만 받는다
        if (d && (await isTenantRoom(d.tenantId, from))) {
          const r = await prisma.aiChatbotDraft.updateMany({
            where: { id: d.id, status: 'PENDING' },
            data: m[1] === 's' ? { status: 'APPROVED', finalText: d.draftText, decidedVia: 'telegram', decidedAt: new Date() } : { status: 'DISMISSED', decidedVia: 'telegram', decidedAt: new Date() },
          });
          if (r.count > 0) {
            const dd = await prisma.aiChatbotDraft.findUnique({ where: { id: d.id }, select: { channel: true, chatId: true, operatingCompanyId: true } });
            if (dd) await logRoomEvent(d.tenantId, { channel: dd.channel, chatId: dd.chatId, customerLabel: d.customerLabel, operatingCompanyId: dd.operatingCompanyId }, null, m[1] === 's' ? 'draft_send' : 'draft_dismiss', d.draftText.slice(0, 180), `텔레그램${cq.from?.first_name ? ` · ${cut(cq.from.first_name, 20)}` : ''}`);
            notifyBot(d.tenantId, m[1] === 's' ? 'outbox' : 'rooms', dd);
            note = m[1] === 's' ? `✅ 초안을 보내기로 했어요 → ${d.customerLabel} 님` : '🗑 초안을 버렸어요';
          } else note = '이미 처리한 건이에요.';
        }
      }
      await call('answerCallbackQuery', { callback_query_id: cq.id, text: cut(note, 180) });
      if (cq.message) {
        await call('editMessageReplyMarkup', { chat_id: from, message_id: cq.message.message_id, reply_markup: { inline_keyboard: [] } });
        await call('sendMessage', { chat_id: from, text: `${note}${cq.from?.first_name ? ` (${cut(cq.from.first_name, 20)})` : ''}`, reply_to_message_id: cq.message.message_id });
      }
      return;
    }
    // 알림에 답장으로 쓴 글 → 그 방 고객에게
    const tag = /#d_([0-9a-f]{32})/.exec(u.message?.reply_to_message?.text ?? '');
    if (u.message && tag && text && !text.startsWith('/')) {
      const owner = await prisma.aiChatbotDraft.findUnique({ where: { id: uuidOf(tag[1]) }, select: { tenantId: true } });
      if (!owner || !(await isTenantRoom(owner.tenantId, from))) return;
      const note = await sendFromTelegram(uuidOf(tag[1]), text.slice(0, 2000), cut(u.message.from?.first_name ?? '', 20));
      await call('sendMessage', { chat_id: from, text: note, reply_to_message_id: u.message.message_id });
    }
  } catch (e) {
    console.warn('[ai-chatbot] 텔레그램 받기 실패', e instanceof Error ? e.message : e);
  }
});

/** 연결 맞추기 — 텔레그램에 우리 주소를 알린다(서버를 옮기거나 주소가 바뀌었을 때) */
export async function telegramSetup(baseUrl: string): Promise<{ token: boolean; bot: string | null; hook: boolean }> {
  if (!token()) return { token: false, bot: null, hook: false };
  const me = await call<{ username?: string }>('getMe', {});
  const hook = await call('setWebhook', { url: `${baseUrl.replace(/\/$/, '')}/api/aibot-telegram/webhook`, secret_token: hookSecret(), allowed_updates: ['message', 'callback_query'] });
  return { token: true, bot: me?.username ?? null, hook: Boolean(hook) };
}

/**
 * AI 상담봇 → 텔레그램 알림 (SK클린텍 사내용).
 * - 사람이 봐야 하는 방(봇이 넘김)·봇이 멈춤(로그인 풀림 등)을 텔레그램 방으로 알린다.
 * - 알림 아래 단추로 「초안 보내기 / 버리기」, 알림에 답장으로 글을 쓰면 그 글이 고객에게 나간다.
 * 설정(서버 환경값): TELEGRAM_BOT_TOKEN(봇 열쇠) · TELEGRAM_CHAT_ID(알림 받을 방 번호). 둘 다 있어야 켜진다.
 */
import { createHash } from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import type { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import { broadcastJsonToStaff } from '../realtime/realtimeHub.js';

const token = () => (process.env.TELEGRAM_BOT_TOKEN ?? '').trim();
const chatId = () => (process.env.TELEGRAM_CHAT_ID ?? '').trim();
export const telegramOn = (): boolean => Boolean(token() && chatId());
export const telegramHasToken = (): boolean => Boolean(token());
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

/** 봇이 사람에게 넘긴 방 — 고객 이름·브랜드·고객 번호·물어본 내용. again: 아직 답이 안 나간 방 다시 알림 */
export async function telegramHandoff(d: HandoffDraft, again = 0): Promise<void> {
  if (!telegramOn()) return;
  const oc = d.operatingCompanyId ? await prisma.operatingCompany.findFirst({ where: { id: d.operatingCompanyId, tenantId: d.tenantId }, select: { name: true } }).catch(() => null) : null;
  const head = again ? `⏰ 아직 답이 안 나갔어요 (${again}번째 알림)` : '🙋 사람 확인이 필요해요';
  const lines = [
    head,
    `브랜드: ${oc?.name ?? '—'} · ${CHANNEL_KO[d.channel] ?? d.channel}`,
    `고객: ${d.customerLabel} (고객 번호 ${d.chatId})`,
    ...(d.handoffReason ? [`넘긴 이유: ${cut(d.handoffReason, 150)}`] : []),
    '',
    '고객이 물어본 내용:',
    cut(d.customerMessage, 900),
    ...(d.draftText.trim() ? ['', '봇이 써 둔 초안:', cut(d.draftText, 1200)] : []),
    '',
    '↩️ 이 알림에 「답장」으로 글을 쓰면 그 글이 고객에게 나가요.',
    tagOf('d', d.id),
  ];
  const url = controlUrl();
  const row: Button[] = [...(d.draftText.trim() ? [{ text: '✅ 초안 그대로 보내기', callback_data: `s:${d.id}` }] : []), { text: '🗑 버리기', callback_data: `x:${d.id}` }];
  await telegramSend(lines.join('\n'), [row, ...(url ? [[{ text: '관제 열기', url }]] : [])]);
  reminded.set(d.id, { at: Date.now(), n: again });
}

/** 넘겼는데 여전히 답이 안 나간 방 — 15분마다, 세 번까지 다시 알린다 */
export async function telegramRemindHandoffs(tenantId: string): Promise<number> {
  if (!telegramOn()) return 0;
  const list = await prisma.aiChatbotDraft.findMany({
    where: { tenantId, status: 'PENDING', handoffReason: { not: null }, createdAt: { lt: new Date(Date.now() - 15 * 60_000), gt: new Date(Date.now() - 6 * 3600_000) } },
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

/** 봇이 멈춤 — 로그인 풀림·창을 못 염 */
export async function telegramBotStopped(title: string, body: string): Promise<void> {
  if (!telegramOn()) return;
  const url = controlUrl();
  await telegramSend(`🚨 ${title}\n${body}`, url ? [[{ text: '관제 열기', url }]] : undefined);
}

const notifyBot = (tenantId: string, what: 'rooms' | 'outbox') => broadcastJsonToStaff({ type: 'aibot:changed', what }, tenantId);

/** 텔레그램에서 쓴 글을 그 방 고객에게 보내기로 한다 — 확인 기다리던 초안이 있으면 그 초안을 고쳐 보내는 것으로 친다 */
async function sendFromTelegram(draftId: string, text: string): Promise<string> {
  const d = await prisma.aiChatbotDraft.findUnique({ where: { id: draftId }, select: { id: true, tenantId: true, operatingCompanyId: true, channel: true, chatId: true, customerLabel: true, status: true } });
  if (!d) return '이 알림의 방을 찾지 못했어요.';
  const room = await prisma.aiChatbotRoom.findFirst({ where: { tenantId: d.tenantId, channel: d.channel, chatId: d.chatId }, select: { endedAt: true } });
  if (room?.endedAt) return '이미 끝난 방이에요. 숨고·미소에서 직접 답해 주세요.';
  if (d.status === 'PENDING') {
    const r = await prisma.aiChatbotDraft.updateMany({ where: { id: d.id, status: 'PENDING' }, data: { status: 'APPROVED', finalText: text, decidedVia: 'telegram', decidedAt: new Date() } });
    if (r.count > 0) {
      notifyBot(d.tenantId, 'outbox');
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
  notifyBot(d.tenantId, 'outbox');
  return `보내기로 했어요 → ${d.customerLabel} 님`;
}

type TgMessage = { message_id: number; chat: { id: number | string }; text?: string; reply_to_message?: { text?: string } };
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
    // 방 번호 알려 주기 — 처음 연결할 때
    if (u.message && /^\/(start|id)\b/.test(text)) {
      await telegramSend(from === chatId() ? '청소비서 AI 상담봇 알림이 이 방으로 와요. ✅' : `이 방 번호: ${from}\n이 번호를 서버 환경값 TELEGRAM_CHAT_ID 에 넣으면 알림이 이 방으로 와요.`, undefined, from);
      return;
    }
    if (from !== chatId()) return; // 등록한 방에서 온 것만 처리한다
    const cq = u.callback_query;
    if (cq?.data) {
      const m = /^([sx]):([0-9a-f-]{36})$/.exec(cq.data);
      let note = '처리하지 못했어요.';
      if (m) {
        const d = await prisma.aiChatbotDraft.findUnique({ where: { id: m[2] }, select: { id: true, tenantId: true, draftText: true, customerLabel: true } });
        if (d) {
          const r = await prisma.aiChatbotDraft.updateMany({
            where: { id: d.id, status: 'PENDING' },
            data: m[1] === 's' ? { status: 'APPROVED', finalText: d.draftText, decidedVia: 'telegram', decidedAt: new Date() } : { status: 'DISMISSED', decidedVia: 'telegram', decidedAt: new Date() },
          });
          if (r.count > 0) {
            notifyBot(d.tenantId, m[1] === 's' ? 'outbox' : 'rooms');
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
      const note = await sendFromTelegram(uuidOf(tag[1]), text.slice(0, 2000));
      await call('sendMessage', { chat_id: from, text: note, reply_to_message_id: u.message.message_id });
    }
  } catch (e) {
    console.warn('[ai-chatbot] 텔레그램 받기 실패', e instanceof Error ? e.message : e);
  }
});

/** 연결 맞추기 — 텔레그램에 우리 주소를 알리고 시험 글을 보낸다 */
export async function telegramSetup(baseUrl: string): Promise<{ token: boolean; chat: boolean; bot: string | null; hook: boolean; test: boolean }> {
  if (!token()) return { token: false, chat: Boolean(chatId()), bot: null, hook: false, test: false };
  const me = await call<{ username?: string }>('getMe', {});
  const hook = await call('setWebhook', { url: `${baseUrl.replace(/\/$/, '')}/api/aibot-telegram/webhook`, secret_token: hookSecret(), allowed_updates: ['message', 'callback_query'] });
  const test = chatId() ? await telegramSend('청소비서 AI 상담봇 알림 연결 시험이에요. ✅') : false;
  return { token: true, chat: Boolean(chatId()), bot: me?.username ?? null, hook: Boolean(hook), test };
}

import { applyPlaceholdersToSoomgoSteps } from '@shared/telecrmSoomgoFollowupAuto';
import { resolveTelecrmSoomgoCallAutoMessageForSend } from '../api/telecrmSoomgoMessagePresets';
import type { SoomgoBridgeStatus } from '@shared/soomgoBridge';
import { sendSoomgoBridgeSequence } from '../api/soomgoBridge';
import {
  resolveSoomgoSendStatus,
  soomgoAutoRoomBlocked,
  withSoomgoRoomNickname,
  soomgoSendErrorMessage,
  soomgoSendPreflightMessage,
  SOOMGO_AUTO_NOT_THIS_ROOM,
  type SoomgoAutoSendTarget,
} from './soomgoBridgeSendGuard';
import { telecrmCall, telecrmDispatchNotice } from './telecrmNativeBridge';

export type SoomgoCallAutoSendResult =
  | { sent: true }
  | { sent: false; reason: 'disabled' | 'empty' | 'skipped' }
  | { sent: false; reason: 'bridge' | 'error' | 'other_room'; message: string };

/** CRM 통화 버튼 — 작업 브랜드·내 계정 프리셋 ON이면 숨고 채팅 자동 전송 */
export async function trySoomgoCallAutoMessage(
  token: string,
  ctx: {
    operatingCompanyId?: string | null;
    customerName?: string;
    nickname?: string;
    marketerName?: string;
  },
  bridgeStatus: SoomgoBridgeStatus | null | undefined,
  target: SoomgoAutoSendTarget,
): Promise<SoomgoCallAutoSendResult> {
  if (!target.enabled) return { sent: false, reason: 'skipped' };
  try {
    const { item: preset } = await resolveTelecrmSoomgoCallAutoMessageForSend(
      token,
      ctx.operatingCompanyId ?? null,
    );
    if (!preset?.isActive) return { sent: false, reason: 'disabled' };
    if (!preset.steps.length) return { sent: false, reason: 'empty' };

    const steps = applyPlaceholdersToSoomgoSteps(preset.steps, ctx);
    if (!steps.length) return { sent: false, reason: 'empty' };

    const status = await resolveSoomgoSendStatus(bridgeStatus);
    const blocked = soomgoSendPreflightMessage(status);
    if (blocked) return { sent: false, reason: 'bridge', message: blocked };
    // 다른 고객 방에 자동 안내가 가지 않게 — 숨고 창이 바로 이 고객 방일 때만
    if (soomgoAutoRoomBlocked(await withSoomgoRoomNickname(status), target)) {
      return { sent: false, reason: 'other_room', message: SOOMGO_AUTO_NOT_THIS_ROOM };
    }
    await sendSoomgoBridgeSequence(steps, status);
    return { sent: true };
  } catch (e) {
    return { sent: false, reason: 'error', message: soomgoSendErrorMessage(e) };
  }
}

export function noticeForSoomgoCallAutoSend(result: SoomgoCallAutoSendResult): string | null {
  if (result.sent) return '숨고 채팅으로 통화 안내를 보냈습니다.';
  if (result.reason === 'other_room') return `통화는 시도했습니다. ${result.message.replace('자동 안내', '통화 안내')}`;
  if (result.reason === 'bridge' || result.reason === 'error') {
    return `통화는 시도했습니다. 숨고 통화 안내는 보내지 못했어요. ${result.message}`;
  }
  return null;
}

export async function runTelecrmCallWithSoomgoAuto(opts: {
  token: string;
  dialPhone: string;
  telecrmCallOpts: Parameters<typeof telecrmCall>[1];
  soomgoCtx: {
    operatingCompanyId?: string | null;
    customerName?: string;
    nickname?: string;
    marketerName?: string;
  };
  bridgeStatus?: SoomgoBridgeStatus | null;
  /** 없으면 고객명·닉네임이 숨고 창 닉네임과 같을 때만 보낸다(목록에서 다른 고객에게 거는 통화) */
  soomgoTarget?: Partial<SoomgoAutoSendTarget>;
}): Promise<{ autoNotice: string | null; callNotice: string | null }> {
  const target: SoomgoAutoSendTarget = {
    enabled: opts.soomgoTarget?.enabled ?? true,
    expectedChatId: opts.soomgoTarget?.expectedChatId ?? null,
    names: opts.soomgoTarget?.names ?? [opts.soomgoCtx.nickname, opts.soomgoCtx.customerName],
  };
  const autoResult = await trySoomgoCallAutoMessage(opts.token, opts.soomgoCtx, opts.bridgeStatus, target);
  const autoNotice = noticeForSoomgoCallAutoSend(autoResult);
  const callResult = await telecrmCall(opts.dialPhone, opts.telecrmCallOpts);
  const callNotice = telecrmDispatchNotice(callResult, 'call');
  return { autoNotice, callNotice };
}

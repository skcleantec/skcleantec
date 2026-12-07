import { prisma } from '../../lib/prisma.js';
import { sendJsonToWebStaff } from '../realtime/realtimeHub.js';
import { rememberTelecrmRecentOutbound } from './telecrmMobileIncoming.service.js';
import {
  buildMobileOpenFollowupPayload,
  claimMobileOpenFollowup,
  type TelecrmMobileOpenFollowupPayload,
} from './telecrmMobileOpenFollowup.logic.js';

const recentOpen = new Map<string, number>();

function pruneOldOpens(nowMs: number): void {
  if (recentOpen.size <= 500) return;
  for (const [key, at] of recentOpen) {
    if (nowMs - at > 60_000) recentOpen.delete(key);
  }
}

export async function notifyTelecrmMobileOpenFollowup(
  tenantId: string,
  userId: string,
  followupId: string,
): Promise<{ ok: true; wsDelivered: boolean } | { error: 'not_found' }> {
  const row = await prisma.orderFollowup.findFirst({
    where: { id: followupId, tenantId },
    select: {
      id: true,
      customerPhone: true,
      customerName: true,
      inquiryId: true,
      operatingCompanyId: true,
    },
  });
  if (!row) return { error: 'not_found' };

  const now = Date.now();
  if (!claimMobileOpenFollowup(recentOpen, { tenantId, userId, followupId: row.id }, now)) {
    return { ok: true, wsDelivered: false };
  }
  pruneOldOpens(now);

  const payload: TelecrmMobileOpenFollowupPayload = buildMobileOpenFollowupPayload({
    customerPhone: row.customerPhone,
    followupId: row.id,
    inquiryId: row.inquiryId,
    operatingCompanyId: row.operatingCompanyId,
    customerName: row.customerName,
  });
  rememberTelecrmRecentOutbound(tenantId, userId, payload.phone);
  const wsDelivered = sendJsonToWebStaff(userId, payload, tenantId);
  return { ok: true, wsDelivered };
}

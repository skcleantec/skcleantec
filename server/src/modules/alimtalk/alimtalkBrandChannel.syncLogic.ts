import { channelIdsMatch, isPlatformDefaultChannel } from './alimtalkBrandChannel.select.js';

/** 정기 점검 간격(1시간)보다 조금 짧게 잡아, 정시 점검이 몇 분 당겨져도 두 번째로 센다. */
export const BRAND_CHANNEL_MISS_GAP_MS = 50 * 60 * 1000;

export type BrandChannelMiss = { at: number };

export type BrandChannelSyncLocal = {
  id: string;
  tenantId: string;
  status: string;
  searchId: string;
  providerChannelId: string | null;
  approvedTemplateCount: number;
  label: string;
};

export type BrandChannelDisconnect = {
  id: string;
  tenantId: string;
  line: string;
};

export type BrandChannelRestore = {
  id: string;
  tenantId: string;
  status: 'ACTIVE' | 'LINKED';
  providerChannelId: string;
  line: string;
};

export type BrandChannelSyncPlan = {
  trusted: boolean;
  misses: Record<string, BrandChannelMiss>;
  disconnects: BrandChannelDisconnect[];
  restores: BrandChannelRestore[];
};

export function brandChannelListTrusted(remoteChannelIds: string[], platformChannelId: string): boolean {
  if (remoteChannelIds.length === 0) return false;
  if (!platformChannelId.trim()) return false;
  return remoteChannelIds.some((channelId) => isPlatformDefaultChannel(channelId, platformChannelId));
}

export function planBrandChannelSync(input: {
  remoteChannelIds: string[];
  locals: BrandChannelSyncLocal[];
  platformChannelId: string;
  misses: Record<string, BrandChannelMiss>;
  now: number;
}): BrandChannelSyncPlan {
  const trusted = brandChannelListTrusted(input.remoteChannelIds, input.platformChannelId);
  if (!trusted) {
    return { trusted: false, misses: { ...input.misses }, disconnects: [], restores: [] };
  }
  const misses: Record<string, BrandChannelMiss> = { ...input.misses };
  const disconnects: BrandChannelDisconnect[] = [];
  const restores: BrandChannelRestore[] = [];
  for (const local of input.locals) {
    const hit = input.remoteChannelIds.find((channelId) =>
      channelIdsMatch(local.searchId, local.providerChannelId, channelId),
    );
    if (hit) {
      delete misses[local.id];
      if (local.status === 'DISCONNECTED') {
        const status = local.approvedTemplateCount > 0 ? 'ACTIVE' : 'LINKED';
        restores.push({
          id: local.id,
          tenantId: local.tenantId,
          status,
          providerChannelId: hit,
          line: `${local.label} · 다시 연결됨`,
        });
      }
      continue;
    }
    if (local.status !== 'LINKED' && local.status !== 'ACTIVE') continue;
    const prev = misses[local.id];
    if (!prev) {
      misses[local.id] = { at: input.now };
      continue;
    }
    if (input.now - prev.at < BRAND_CHANNEL_MISS_GAP_MS) continue;
    delete misses[local.id];
    disconnects.push({
      id: local.id,
      tenantId: local.tenantId,
      line: `${local.label} · 발송 서비스 채널 목록에 없습니다.`,
    });
  }
  return { trusted: true, misses, disconnects, restores };
}

export function brandChannelGoneMail(lines: string[]): { subject: string; text: string } {
  return {
    subject: '[청소비서] 카카오 채널 연결이 끊어졌습니다',
    text: ['발송 서비스 채널 목록에서 사라진 브랜드입니다.', '', ...lines].join('\n'),
  };
}

export function brandChannelBackMail(lines: string[]): { subject: string; text: string } {
  return {
    subject: '[청소비서] 카카오 채널이 다시 연결되었습니다',
    text: ['발송 서비스 채널 목록에 다시 보여 연결을 되돌렸습니다.', '', ...lines].join('\n'),
  };
}

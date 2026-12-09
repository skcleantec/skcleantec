import type { BarobillKakaoChannel, BarobillKakaoTemplate } from '../../lib/barobill/kakaotalk.js';
import { getChannels, getTemplates } from '../../lib/barobill/kakaotalk.js';
import { prisma } from '../../lib/prisma.js';
import { sendAlimtalkOpsMail } from './alimtalkBarobillOpsMail.js';
import { BAROBILL_TEMPLATE_NAME_BY_CODE } from './alimtalkBarobillSync.service.js';
import {
  brandTemplateLabel,
  notifyBrandChannelLinked,
  notifyBrandTemplatesApproved,
  notifyBrandTemplatesRejected,
} from './alimtalkBrandChannel.notify.js';
import {
  BRAND_CHANNEL_TEMPLATE_CODES,
  channelIdsMatch,
  isBrandChannelTemplateCode,
  mapProviderTemplateStatus,
} from './alimtalkBrandChannel.select.js';
import {
  brandChannelBackMail,
  brandChannelGoneMail,
  planBrandChannelSync,
  type BrandChannelMiss,
} from './alimtalkBrandChannel.syncLogic.js';

const HOUR_MS = 60 * 60 * 1000;
let timer: ReturnType<typeof setInterval> | null = null;
let running = false;
let lastCheckedAt: string | null = null;
let absenceMisses: Record<string, BrandChannelMiss> = {};

export type BrandChannelSyncSummary = {
  checked: number;
  disconnected: number;
  restored: number;
  remote: number;
  trusted: boolean;
};

export async function brandChannelLastCheckedAt(): Promise<string | null> {
  const row = await prisma.platformBillingSettings.findUnique({
    where: { id: 'default' },
    select: { alimtalkBrandChannelLastCheckedAt: true },
  });
  return row?.alimtalkBrandChannelLastCheckedAt?.toISOString() ?? lastCheckedAt;
}

export async function syncAlimtalkBrandChannels(): Promise<BrandChannelSyncSummary> {
  await prisma.alimtalkBrandTemplate.deleteMany({
    where: { templateCode: { notIn: [...BRAND_CHANNEL_TEMPLATE_CODES] } },
  });
  const remoteChannels = await getChannels();
  const locals = await prisma.alimtalkBrandChannel.findMany({
    where: { status: { in: ['REQUESTED', 'LINKED', 'ACTIVE', 'DISCONNECTED'] } },
    include: {
      templates: true,
      tenant: { select: { name: true } },
      operatingCompany: { select: { name: true } },
    },
  });
  const now = new Date();
  const platformChannelId = process.env.BAROBILL_KAKAO_CHANNEL_ID?.trim() ?? '';
  const plan = planBrandChannelSync({
    remoteChannelIds: remoteChannels.map((row) => row.ChannelId),
    locals: locals.map((local) => ({
      id: local.id,
      tenantId: local.tenantId,
      status: local.status,
      searchId: local.searchId,
      providerChannelId: local.providerChannelId,
      approvedTemplateCount: local.templates.filter(
        (row) => row.status === 'APPROVED' && isBrandChannelTemplateCode(row.templateCode),
      ).length,
      label: `${local.tenant.name} · ${local.operatingCompany.name} · ${local.searchId}`,
    })),
    platformChannelId,
    misses: absenceMisses,
    now: now.getTime(),
  });
  absenceMisses = plan.misses;
  const summary: BrandChannelSyncSummary = {
    checked: locals.length,
    disconnected: 0,
    restored: 0,
    remote: remoteChannels.length,
    trusted: plan.trusted,
  };
  if (!plan.trusted) return summary;
  const gone: string[] = [];
  const back: string[] = [];
  for (const item of plan.disconnects) {
    const updated = await prisma.alimtalkBrandChannel.updateMany({
      where: { id: item.id, tenantId: item.tenantId, status: { in: ['LINKED', 'ACTIVE'] } },
      data: { status: 'DISCONNECTED' },
    });
    if (updated.count === 1) gone.push(item.line);
  }
  for (const item of plan.restores) {
    const updated = await prisma.alimtalkBrandChannel.updateMany({
      where: { id: item.id, tenantId: item.tenantId, status: 'DISCONNECTED' },
      data: { status: item.status, providerChannelId: item.providerChannelId },
    });
    if (updated.count === 1) back.push(item.line);
  }
  const restoredIds = new Set(plan.restores.map((item) => item.id));
  for (const local of locals) {
    const hit = remoteChannels.find((row) => channelIdsMatch(local.searchId, local.providerChannelId, row.ChannelId));
    if (!hit) continue;
    if (local.status === 'REQUESTED' && !restoredIds.has(local.id)) {
      const linked = await prisma.alimtalkBrandChannel.updateMany({
        where: { id: local.id, tenantId: local.tenantId, status: 'REQUESTED' },
        data: { status: 'LINKED', providerChannelId: hit.ChannelId, linkedAt: now },
      });
      if (linked.count === 1 && !local.linkedNotifiedAt) {
        await notifyBrandChannelLinked({
          tenantId: local.tenantId,
          channelId: local.id,
          tenantName: local.tenant.name,
          brandName: local.operatingCompany.name,
          searchId: local.searchId,
          now,
        });
      }
      await ensureReadyTemplates(local.id);
    } else if (!restoredIds.has(local.id) && local.providerChannelId !== hit.ChannelId) {
      await prisma.alimtalkBrandChannel.updateMany({
        where: { id: local.id, tenantId: local.tenantId, status: { in: ['LINKED', 'ACTIVE'] } },
        data: { providerChannelId: hit.ChannelId },
      });
    }
    // 나중에 생긴 서식(예: 예약 변경 안내)도 이미 연결된 채널에 칸을 만든다 — 이미 있으면 그대로
    await ensureReadyTemplates(local.id);
    const changes = await refreshTemplates(local.id, local.tenantId, hit.ChannelId, now);
    if (changes.approved.length > 0 || changes.rejected.length > 0) {
      const fresh = await prisma.alimtalkBrandTemplate.findMany({
        where: { brandChannelId: local.id, templateCode: { in: [...BRAND_CHANNEL_TEMPLATE_CODES] } },
      });
      const remaining = fresh
        .filter((row) => row.status !== 'APPROVED')
        .map((row) => ({ name: brandTemplateLabel(row.templateCode, row.providerTemplateName), status: row.status }));
      if (changes.approved.length > 0) {
        await notifyBrandTemplatesApproved({
          tenantId: local.tenantId,
          tenantName: local.tenant.name,
          brandName: local.operatingCompany.name,
          searchId: local.searchId,
          templateIds: changes.approved.map((row) => row.id),
          approvedNames: changes.approved.map((row) => row.name),
          remaining,
          now,
        });
      }
      if (changes.rejected.length > 0) {
        await notifyBrandTemplatesRejected({
          tenantId: local.tenantId,
          tenantName: local.tenant.name,
          brandName: local.operatingCompany.name,
          searchId: local.searchId,
          rejected: changes.rejected,
          now,
        });
      }
    }
  }
  await prisma.platformBillingSettings.upsert({
    where: { id: 'default' },
    create: { id: 'default', alimtalkBrandChannelLastCheckedAt: now },
    update: { alimtalkBrandChannelLastCheckedAt: now },
  });
  lastCheckedAt = now.toISOString();
  if (gone.length > 0) {
    const mail = brandChannelGoneMail(gone);
    await sendAlimtalkOpsMail(mail.subject, mail.text);
  }
  if (back.length > 0) {
    const mail = brandChannelBackMail(back);
    await sendAlimtalkOpsMail(mail.subject, mail.text);
  }
  summary.disconnected = gone.length;
  summary.restored = back.length;
  return summary;
}

async function ensureReadyTemplates(brandChannelId: string): Promise<void> {
  for (const templateCode of BRAND_CHANNEL_TEMPLATE_CODES) {
    const providerTemplateName = BAROBILL_TEMPLATE_NAME_BY_CODE[templateCode];
    await prisma.alimtalkBrandTemplate.upsert({
      where: { brandChannelId_templateCode: { brandChannelId, templateCode } },
      create: { brandChannelId, templateCode, providerTemplateName, status: 'READY' },
      update: {},
    });
  }
}

async function refreshTemplates(
  brandChannelId: string,
  tenantId: string,
  channelId: string,
  now: Date,
): Promise<{
  approved: { id: string; name: string }[];
  rejected: { id: string; name: string; reason: string }[];
}> {
  const approved: { id: string; name: string }[] = [];
  const rejected: { id: string; name: string; reason: string }[] = [];
  let remote: BarobillKakaoTemplate[] = [];
  try {
    remote = await getTemplates(channelId);
  } catch {
    return { approved, rejected };
  }
  const rows = await prisma.alimtalkBrandTemplate.findMany({
    where: { brandChannelId, templateCode: { in: [...BRAND_CHANNEL_TEMPLATE_CODES] } },
  });
  for (const row of rows) {
    const hit = remote.find((item) => item.TemplateName.trim() === row.providerTemplateName.trim());
    if (!hit) {
      await prisma.alimtalkBrandTemplate.updateMany({
        where: { id: row.id, brandChannel: { id: brandChannelId, tenantId } },
        data: { lastCheckedAt: now },
      });
      continue;
    }
    const status = mapProviderTemplateStatus(hit.Status);
    const reason = status === 'REJECTED' ? row.rejectReason || '카카오 심사에서 반려되었습니다.' : null;
    await prisma.alimtalkBrandTemplate.updateMany({
      where: { id: row.id, brandChannel: { id: brandChannelId, tenantId } },
      data: {
        status,
        content: hit.TemplateContent,
        title: hit.TemplateTitle,
        extra: hit.TemplateExtra,
        buttonsJson: hit.Buttons,
        messageType: hit.TemplateMessageType,
        emphasizeType: hit.TemplateEmphasizeType,
        rejectReason: reason,
        submittedAt: status === 'IN_REVIEW' || status === 'APPROVED' ? row.submittedAt ?? now : row.submittedAt,
        approvedAt: status === 'APPROVED' ? row.approvedAt ?? now : row.approvedAt,
        lastCheckedAt: now,
      },
    });
    const name = brandTemplateLabel(row.templateCode, row.providerTemplateName);
    if (status === 'APPROVED' && row.status !== 'APPROVED' && !row.approvedAt && !row.approvedNotifiedAt) {
      approved.push({ id: row.id, name });
    }
    if (status === 'REJECTED' && row.status !== 'REJECTED' && !row.rejectedNotifiedAt) {
      rejected.push({ id: row.id, name, reason: reason ?? '카카오 심사에서 반려되었습니다.' });
    }
  }
  const approvedCount = await prisma.alimtalkBrandTemplate.count({
    where: { brandChannelId, status: 'APPROVED', templateCode: { in: [...BRAND_CHANNEL_TEMPLATE_CODES] } },
  });
  if (approvedCount > 0) {
    await prisma.alimtalkBrandChannel.updateMany({
      where: { id: brandChannelId, tenantId, status: { in: ['LINKED', 'REQUESTED'] } },
      data: { status: 'ACTIVE' },
    });
  }
  return { approved, rejected };
}

export function startAlimtalkBrandChannelSync(): void {
  if (timer) return;
  const tick = () => {
    if (running) return;
    running = true;
    void syncAlimtalkBrandChannels()
      .then((summary) => {
        if (summary.checked > 0 || !summary.trusted) console.info('[alimtalk-brand-channel] sync', summary);
      })
      .catch((err) => {
        console.error('[alimtalk-brand-channel] sync failed', err instanceof Error ? err.name : 'error');
      })
      .finally(() => {
        running = false;
      });
  };
  timer = setInterval(tick, HOUR_MS);
  timer.unref();
}

export type { BarobillKakaoChannel };

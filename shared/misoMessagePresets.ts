/** 텔레CRM 미소 저장 문구 — 숨고 Dto와 같은 모양이되 이름과 저장소는 따로다. */

export type MisoMessageImageMode = 'bundle' | 'single';

export type MisoMessageStep =
  | { type: 'text'; text: string }
  | { type: 'images'; urls: string[]; mode: MisoMessageImageMode };

export type MisoMessagePresetDto = {
  id: string;
  /** 레거시 호환 — 신규 프리셋은 0, 정렬은 sortOrder 기준 */
  slotNumber: number;
  label: string;
  steps: MisoMessageStep[];
  sortOrder: number;
  isActive: boolean;
  ownerUserId: string | null;
  ownerScope: 'shared' | 'personal';
  /** 미소 수동 문구는 항상 null. 새 방 자동 전송은 별도 설정이 가리킨다. */
  triggerKind: null;
};

/** 브랜드별 새 채팅방 자동 메시지. 없으면 updatedAt 은 null. */
export type MisoNewRoomAutoMessageSetting = {
  enabled: boolean;
  presetId: string | null;
  updatedAt: string | null;
};

export type MisoAutoMessageResult = 'sent' | 'failed' | 'skipped';

export type MisoAutoMessageLogEntry = {
  id: string;
  operatingCompanyId: string;
  chatId: string;
  title: string;
  serviceSummary: string;
  presetId: string | null;
  result: MisoAutoMessageResult;
  error: string | null;
  createdAt: string;
};

export const MISO_MESSAGE_PRESET_MAX = 100;
export const MISO_MESSAGE_STEP_LIMIT = 20;
export const MISO_MESSAGE_TEXT_MAX = 4000;
export const MISO_MESSAGE_IMAGES_PER_STEP_MAX = 10;

export function isMisoMessageStep(value: unknown): value is MisoMessageStep {
  if (!value || typeof value !== 'object') return false;
  const row = value as Record<string, unknown>;
  if (row.type === 'text') {
    return typeof row.text === 'string' && row.text.trim().length > 0;
  }
  if (row.type === 'images') {
    const urls = row.urls;
    const mode = row.mode;
    return (
      Array.isArray(urls) &&
      urls.length > 0 &&
      urls.every((u) => typeof u === 'string' && /^https:\/\//i.test(u.trim())) &&
      (mode === 'bundle' || mode === 'single')
    );
  }
  return false;
}

export function parseMisoMessageSteps(raw: unknown): MisoMessageStep[] | null {
  if (!Array.isArray(raw)) return null;
  if (raw.length === 0 || raw.length > MISO_MESSAGE_STEP_LIMIT) return null;
  const steps: MisoMessageStep[] = [];
  for (const item of raw) {
    if (!isMisoMessageStep(item)) return null;
    if (item.type === 'text') {
      const text = item.text.trim().slice(0, MISO_MESSAGE_TEXT_MAX);
      if (!text) return null;
      steps.push({ type: 'text', text });
      continue;
    }
    const urls = item.urls
      .map((u) => u.trim())
      .filter(Boolean)
      .slice(0, MISO_MESSAGE_IMAGES_PER_STEP_MAX);
    if (!urls.length) return null;
    steps.push({ type: 'images', urls, mode: item.mode });
  }
  return steps;
}

export function isMisoAutoMessageResult(value: unknown): value is MisoAutoMessageResult {
  return value === 'sent' || value === 'failed' || value === 'skipped';
}

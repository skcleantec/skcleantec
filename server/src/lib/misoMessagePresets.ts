/** shared/misoMessagePresets.ts 와 같은 스텝 규칙. 숨고 파서는 쓰지 않는다. */

export type MisoMessageImageMode = 'bundle' | 'single';

export type MisoMessageStep =
  | { type: 'text'; text: string }
  | { type: 'images'; urls: string[]; mode: MisoMessageImageMode };

export const MISO_MESSAGE_PRESET_MAX = 100;
const STEP_LIMIT = 20;
const TEXT_MAX = 4000;
const IMAGES_PER_STEP_MAX = 10;

function isStep(value: unknown): value is MisoMessageStep {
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
  if (raw.length === 0 || raw.length > STEP_LIMIT) return null;
  const steps: MisoMessageStep[] = [];
  for (const item of raw) {
    if (!isStep(item)) return null;
    if (item.type === 'text') {
      const text = item.text.trim().slice(0, TEXT_MAX);
      if (!text) return null;
      steps.push({ type: 'text', text });
      continue;
    }
    const urls = item.urls
      .map((u) => u.trim())
      .filter(Boolean)
      .slice(0, IMAGES_PER_STEP_MAX);
    if (!urls.length) return null;
    steps.push({ type: 'images', urls, mode: item.mode });
  }
  return steps;
}

export function isMisoAutoMessageResult(value: unknown): value is 'sent' | 'failed' | 'skipped' {
  return value === 'sent' || value === 'failed' || value === 'skipped';
}

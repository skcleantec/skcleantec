import type { MisoMessageStep } from '@shared/misoMessagePresets';

export type MisoPresetDraft = {
  id: string | null;
  label: string;
  steps: MisoMessageStep[];
  isActive: boolean;
  sortOrder: number;
};

export function emptyMisoPresetDraft(sortOrder = 0): MisoPresetDraft {
  return { id: null, label: '', steps: [{ type: 'text', text: '' }], isActive: true, sortOrder };
}

export function normalizeMisoPresetSteps(steps: MisoMessageStep[]): MisoMessageStep[] {
  return steps
    .map((s): MisoMessageStep => (s.type === 'text' ? { type: 'text', text: s.text.trim() } : { ...s, mode: 'single', urls: s.urls.filter(Boolean) }))
    .filter((s) => (s.type === 'text' ? s.text.length > 0 : s.urls.length > 0));
}


import type { MisoBridgeStatus } from '@shared/misoBridge';

/** 미소 연동 처음 설정 5단계 */
export type MisoSetupStep = 1 | 2 | 3 | 4 | 5;

export const MISO_SETUP_STEPS: { step: MisoSetupStep; title: string; who: 'me' | 'auto'; whoLabel: string; short: string }[] = [
  { step: 1, title: '연동 프로그램 설치', who: 'me', whoLabel: '직접', short: '청소비서 미소 연동 프로그램을 설치해 주세요.' },
  { step: 2, title: 'LD플레이어 설치', who: 'me', whoLabel: '직접 · 버튼 2번', short: 'LD플레이어를 설치해 주세요.' },
  { step: 3, title: '자동 설정', who: 'auto', whoLabel: '자동', short: '프로그램이 LD플레이어를 설정하고 있습니다.' },
  { step: 4, title: '미소 설치·로그인', who: 'me', whoLabel: '직접', short: '미소 앱을 설치하고 로그인해 주세요.' },
  { step: 5, title: '채팅 목록 열기', who: 'me', whoLabel: '직접', short: '채팅 목록을 열어 주세요.' },
];

/** 연동 프로그램 상태로 지금 단계를 고른다. 5 = 설정 끝(평소 화면). */
export function misoSetupStep(status: MisoBridgeStatus | null | undefined, bridgeUp: boolean): MisoSetupStep {
  if (!bridgeUp) return 1;
  const stage = status?.setupStage ?? null;
  switch (stage) {
    case 'no_ldplayer':
    case 'ldplayer_installing':
    case 'no_emulator':
      return 2;
    case 'ldplayer_setup':
    case 'ldplayer_off':
    case 'emulator_off':
    case 'booting':
    case 'locale_pending':
    case 'warming':
    case 'phone_busy':
      return 3;
    case 'no_miso':
    case 'miso_logged_out':
      return 4;
    default:
      return 5;
  }
}

export type AutoSetupItem = { key: 'size' | 'adb' | 'boot' | 'locale'; label: string; state: 'todo' | 'doing' | 'done' | 'failed' };

const AUTO_LABELS: { key: AutoSetupItem['key']; label: string }[] = [
  { key: 'size', label: '창 크기를 휴대폰 크기(900×1600)로 맞춤' },
  { key: 'adb', label: '연동 연결 켜기(ADB 디버깅)' },
  { key: 'boot', label: 'LD플레이어 켜기 (1분 정도)' },
  { key: 'locale', label: '한국어·한국 시간 확인' },
];

function normState(v: string | undefined | null): AutoSetupItem['state'] {
  return v === 'doing' || v === 'done' || v === 'failed' ? v : 'todo';
}

/** 자동 설정 체크리스트. 예전 연동 프로그램(항목별 값 없음)은 단계로 짐작한다. */
export function autoSetupItems(status: MisoBridgeStatus | null | undefined): AutoSetupItem[] {
  const a = status?.autoSetup;
  if (a && Object.keys(a).length > 0) {
    return AUTO_LABELS.map((x) => ({ ...x, state: normState(a[x.key]) }));
  }
  const stage = status?.setupStage;
  const booting = stage === 'booting' || stage === 'warming' || stage === 'phone_busy' || stage === 'locale_pending';
  return AUTO_LABELS.map((x) => {
    if (x.key === 'size' || x.key === 'adb') return { ...x, state: stage === 'ldplayer_setup' ? 'doing' : 'done' };
    if (x.key === 'boot') return { ...x, state: booting ? 'doing' : stage === 'ldplayer_off' || stage === 'emulator_off' ? 'todo' : 'done' };
    return { ...x, state: stage === 'locale_pending' ? 'doing' : 'todo' };
  });
}

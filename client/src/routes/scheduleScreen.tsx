import { useState, type ComponentType } from 'react';
import { lazyWithRetry } from '../utils/lazyWithRetry';
import { loadScheduleScreen, readyScheduleScreen } from './scheduleScreenLoader';

const LazyScreen = lazyWithRetry(async () => ({ default: await loadScheduleScreen() }));

/**
 * 스케줄 화면 — 파일을 미리 받아 두었으면 「불러오는 중」을 거치지 않고 바로 그린다.
 * (React 는 불러오는 중 화면을 한 번 보이면 최소 0.3초 붙잡아 둔다)
 */
export function AdminSchedulePage() {
  // 열려 있는 동안에는 바꾸지 않는다 — 도중에 바뀌면 화면이 처음부터 다시 열린다
  const [Screen] = useState<ComponentType>(() => readyScheduleScreen() ?? LazyScreen);
  return <Screen />;
}

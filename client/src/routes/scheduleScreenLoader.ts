import type { ComponentType } from 'react';

let ready: ComponentType | null = null;

/** 스케줄 화면 파일 받기 — 받은 뒤에는 readyScheduleScreen() 이 바로 돌려준다 */
export async function loadScheduleScreen(): Promise<ComponentType> {
  const m = await import('../pages/admin/AdminSchedulePage');
  ready = m.AdminSchedulePage;
  return ready;
}

export function readyScheduleScreen(): ComponentType | null {
  return ready;
}

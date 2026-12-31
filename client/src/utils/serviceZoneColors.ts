/**
 * 팀장 그룹(서비스 권역) 색 — 등록 순서대로 서로 다른 색을 준다(저장하지 않고 화면에서 정함).
 * 옆 그룹과 헷갈리지 않게 비슷한 색은 떨어뜨려 놓았다. 색만으로 구분하지 않도록 이름을 항상 같이 쓴다.
 */
export type ServiceZoneColor = {
  /** 이름표(연한 바탕) */
  badge: string;
  /** 묶음 제목 줄 */
  header: string;
  dot: string;
  /** 줄 왼쪽 색 띠 */
  edge: string;
};

const COLORS: readonly ServiceZoneColor[] = [
  { badge: 'border-blue-300 bg-blue-50 text-blue-900', header: 'bg-blue-50 text-blue-900', dot: 'bg-blue-500', edge: 'border-l-blue-400' },
  { badge: 'border-orange-300 bg-orange-50 text-orange-900', header: 'bg-orange-50 text-orange-900', dot: 'bg-orange-500', edge: 'border-l-orange-400' },
  { badge: 'border-emerald-300 bg-emerald-50 text-emerald-900', header: 'bg-emerald-50 text-emerald-900', dot: 'bg-emerald-500', edge: 'border-l-emerald-400' },
  { badge: 'border-violet-300 bg-violet-50 text-violet-900', header: 'bg-violet-50 text-violet-900', dot: 'bg-violet-500', edge: 'border-l-violet-400' },
  { badge: 'border-rose-300 bg-rose-50 text-rose-900', header: 'bg-rose-50 text-rose-900', dot: 'bg-rose-500', edge: 'border-l-rose-400' },
  { badge: 'border-cyan-300 bg-cyan-50 text-cyan-900', header: 'bg-cyan-50 text-cyan-900', dot: 'bg-cyan-500', edge: 'border-l-cyan-400' },
  { badge: 'border-yellow-400 bg-yellow-50 text-yellow-900', header: 'bg-yellow-50 text-yellow-900', dot: 'bg-yellow-400', edge: 'border-l-yellow-400' },
  { badge: 'border-fuchsia-300 bg-fuchsia-50 text-fuchsia-900', header: 'bg-fuchsia-50 text-fuchsia-900', dot: 'bg-fuchsia-500', edge: 'border-l-fuchsia-400' },
  { badge: 'border-lime-400 bg-lime-50 text-lime-900', header: 'bg-lime-50 text-lime-900', dot: 'bg-lime-500', edge: 'border-l-lime-500' },
  { badge: 'border-indigo-300 bg-indigo-50 text-indigo-900', header: 'bg-indigo-50 text-indigo-900', dot: 'bg-indigo-600', edge: 'border-l-indigo-500' },
];

export const SERVICE_ZONE_COLOR_NONE: ServiceZoneColor = {
  badge: 'border-slate-300 bg-slate-50 text-slate-700',
  header: 'bg-slate-100 text-slate-700',
  dot: 'bg-slate-400',
  edge: 'border-l-slate-300',
};

export function buildServiceZoneColorMap(zones: readonly { id: string }[]): Map<string, ServiceZoneColor> {
  return new Map(zones.map((z, i) => [z.id, COLORS[i % COLORS.length]!]));
}

/** 같은 묶음 안에서 옮길 때만 화면만 바꾼다. CRM·상담봇·플랫폼처럼 뒤에서 일이 도는 화면은 넣지 않는다. */
const SOFT_NAV_GROUPS: readonly (readonly string[])[] = [
  ['/admin/dashboard', '/admin/inquiries', '/admin/schedule', '/admin/db-marketplace', '/admin/advertising', '/admin/messages', '/admin/team-leaders'],
  ['/admin/easy'],
  ['/team/dashboard', '/team/assignments', '/team/schedule', '/team/dayoffs', '/team/settlement', '/team/db-marketplace', '/team/cs', '/team/messages'],
];
/** 묶음 안이라도 업무 틀(머리글·메뉴) 밖에서 열리거나 큰 작업을 하는 화면 */
const SOFT_NAV_EXCEPT = ['/admin/inquiries/card-pay', '/admin/inquiries/bulk-excel', '/admin/schedule/ai-dispatch', '/admin/easy/start'];

const under = (path: string, base: string) => path === base || path.startsWith(`${base}/`);

export function canSoftNavigate(from: string, to: string): boolean {
  if (SOFT_NAV_EXCEPT.some((x) => under(from, x) || under(to, x))) return false;
  return SOFT_NAV_GROUPS.some((g) => g.some((x) => under(from, x)) && g.some((x) => under(to, x)));
}

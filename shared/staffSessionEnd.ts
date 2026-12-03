/** /crm 으로 들어온 관리자·마케터 화면. 장기 세션 복구는 여기서만 한다. */
export function isCrmLongSessionPath(pathname: string): boolean {
  if (pathname === '/crm' || pathname.startsWith('/crm/')) return true;
  if (pathname === '/m/quote' || pathname.startsWith('/m/quote/')) return true;
  if (pathname === '/admin/crm' || pathname.startsWith('/admin/crm/')) return true;
  return false;
}

/**
 * 이 응답만으로 저장 세션을 지우면 안 된다.
 * 502·503·504·429·연결 끊김은 서버 재시작·일시 오류다.
 */
export function shouldEndStaffSessionOnHttp(status: number): boolean {
  if (status === 401) return true;
  return false;
}

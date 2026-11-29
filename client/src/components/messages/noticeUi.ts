/** 공지 창들이 함께 쓰는 버튼 모양·역할 이름 */

/** 폰으로 가는 알림·앱 안내 창 문구 — 서버와 같은 글자 */
export const NOTICE_REMIND_TITLE = '공지사항이 있습니다';
export const NOTICE_REMIND_BODY = '공지사항을 읽고 답변 부탁드립니다.';

export const ghost =
  'inline-flex h-10 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 text-[13px] font-bold text-slate-700 hover:bg-slate-50 md:h-9';
export const primary =
  'inline-flex h-10 items-center justify-center rounded-lg bg-violet-700 px-4 text-[13px] font-bold text-white hover:bg-violet-800 disabled:opacity-50 md:h-9';


export function roleLabel(role: string): string {
  if (role === 'CREW') return '팀원 그룹';
  if (role === 'TEAM_LEADER') return '팀장';
  if (role === 'EXTERNAL_PARTNER') return '외부업체';
  if (role === 'MARKETER') return '마케터';
  return '';
}


/** 11.29 09:15 */
export function noticeShortTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const p = (x: number) => String(x).padStart(2, '0');
  return `${p(d.getMonth() + 1)}.${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** 오늘이면 「오늘 09:15」, 아니면 「11.27 18:02」 */
export function noticeWhen(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const p = (x: number) => String(x).padStart(2, '0');
  if (d.toDateString() === now.toDateString()) return `오늘 ${p(d.getHours())}:${p(d.getMinutes())}`;
  return noticeShortTime(iso);
}

/** 이름 목록을 「가 · 나 · 다 외 3명」으로 */
export function namesLine(names: string[], max = 8): string {
  const clean = names.filter(Boolean);
  if (clean.length <= max) return clean.join(' · ');
  return `${clean.slice(0, max).join(' · ')} 외 ${clean.length - max}명`;
}

/** 지금부터 몇 분 남았는지(올림). 지났으면 0 */
export function minutesUntil(iso: string | null | undefined, now = Date.now()): number {
  if (!iso) return 0;
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return 0;
  return Math.max(0, Math.ceil((t - now) / 60000));
}

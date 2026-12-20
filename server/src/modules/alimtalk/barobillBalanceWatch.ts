import { getMemberBalance, getPartnerBalanceOfInterOP } from '../../lib/barobill/kakaotalk.js';
import { notifyAlimtalkOpsOnceToday } from './alimtalkBarobillOpsMail.js';

/**
 * 바로빌 충전금 지켜보기 — 바로빌은 잔액을 알려 주는 웹훅이 없어 30분마다 직접 잔액을 묻는다.
 * 파트너(개발사) 충전금이나 회원사 잔액이 기준(기본 1만원) 이하로 내려가면 운영 알림 메일 주소로
 * 「충전 요청」 메일을 보낸다. 같은 날 같은 종류는 한 통만(충전하기 전까지 하루 한 번).
 * 운영 서버에서만 돈다(스테이징 메일 중복 방지). BAROBILL_BALANCE_WATCH=on/off 로 강제할 수 있다.
 */
const INTERVAL_MS = 30 * 60_000;
let timer: NodeJS.Timeout | null = null;
let running = false;

function watchEnabled(): boolean {
  const flag = (process.env.BAROBILL_BALANCE_WATCH ?? '').trim().toLowerCase();
  if (flag === 'off') return false;
  if (flag === 'on') return true;
  return (process.env.RAILWAY_ENVIRONMENT ?? '').trim() === 'production';
}

export function barobillBalanceAlertKrw(): number {
  const n = Number.parseInt(process.env.BAROBILL_BALANCE_ALERT_KRW ?? '', 10);
  return Number.isFinite(n) && n > 0 ? n : 10_000;
}

const won = (n: number) => `${Math.round(n).toLocaleString('ko-KR')}원`;

export async function checkBarobillBalanceOnce(): Promise<{ partner: number | null; member: number | null }> {
  const limit = barobillBalanceAlertKrw();
  const partner = await getPartnerBalanceOfInterOP().catch(() => null);
  const member = await getMemberBalance().catch(() => null);
  if (partner != null && partner <= limit) {
    await notifyAlimtalkOpsOnceToday(
      'barobill-balance-partner',
      `[청소비서] 바로빌 충전 요청 — 파트너 충전금 ${won(partner)} 남음`,
      [
        `바로빌 파트너(개발사) 충전금이 ${won(partner)} 남았어요. (알림 기준 ${won(limit)} 이하)`,
        '알림톡·문자·세금계산서·현금영수증 발송에 쓰는 돈이라, 다 떨어지면 발송이 멈춰요.',
        '',
        '할 일: 바로빌 파트너 계정에 로그인해 충전해 주세요.',
        member != null ? `참고: 회원사 잔액 ${won(member)}` : '',
        '',
        '충전하기 전까지 하루 한 번 이 메일이 와요.',
      ]
        .filter((l, i, a) => l || a[i - 1])
        .join('\n'),
    );
  }
  if (member != null && member <= limit) {
    await notifyAlimtalkOpsOnceToday(
      'barobill-balance-member',
      `[청소비서] 바로빌 충전 요청 — 회원사 잔액 ${won(member)} 남음`,
      [
        `바로빌 회원사(서비스브릿지) 잔액이 ${won(member)} 남았어요. (알림 기준 ${won(limit)} 이하)`,
        '알림톡이 실패해 대체문자로 넘어갈 때 이 잔액에서 빠져요.',
        '',
        '할 일: 바로빌 회원사 계정에 로그인해 충전해 주세요.',
        '',
        '충전하기 전까지 하루 한 번 이 메일이 와요.',
      ].join('\n'),
    );
  }
  return { partner, member };
}

export function startBarobillBalanceWatch(): void {
  if (!watchEnabled()) {
    console.info('[barobill-balance] watch off');
    return;
  }
  if (timer) return;
  const tick = () => {
    if (running) return;
    running = true;
    void checkBarobillBalanceOnce()
      .catch((err) => console.warn('[barobill-balance] check failed', err instanceof Error ? err.name : 'error'))
      .finally(() => {
        running = false;
      });
  };
  setTimeout(tick, 2 * 60_000).unref();
  timer = setInterval(tick, INTERVAL_MS);
  timer.unref();
  console.info(`[barobill-balance] watch on (every 30m, alert ≤ ${barobillBalanceAlertKrw()} KRW)`);
}

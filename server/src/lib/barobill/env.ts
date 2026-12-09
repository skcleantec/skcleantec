export type BarobillEnvName = 'test' | 'prod';

/** 기본은 test. prod 는 BAROBILL_ENV=prod 일 때만. */
export function resolveBarobillEnv(): BarobillEnvName {
  const raw = (process.env.BAROBILL_ENV ?? 'test').trim().toLowerCase();
  if (raw === 'prod' || raw === 'production') return 'prod';
  return 'test';
}

export function readBarobillCertKey(): string {
  const key = (process.env.BAROBILL_CERTKEY ?? '').trim();
  if (!key) {
    throw new Error('BAROBILL_CERTKEY 가 없습니다.');
  }
  return key;
}

/** 공개 계약서·푸터에 있는 서비스브릿지 사업자번호. 인증키가 아니다. */
export const SERVICE_BRIDGE_CORP_NUM = '1388704035';

/**
 * 알림톡(KAKAOTALK)·알림톡 대체문자(SMS)만 따로 바로빌 운영/테스트를 고를 때.
 * BAROBILL_KAKAO_ENV 가 비어 있으면 BAROBILL_ENV 를 그대로 따른다(운영은 지금처럼 하나로 씀).
 * 스테이징: 세금계산서·현금영수증은 테스트 그대로, 알림톡만 운영 바로빌(시험 번호로만 발송)에 붙일 때 쓴다.
 */
const KAKAO_SERVICES = new Set(['KAKAOTALK', 'SMS']);

export function resolveBarobillEnvFor(service?: string | null): BarobillEnvName {
  if (service && KAKAO_SERVICES.has(service)) {
    const raw = (process.env.BAROBILL_KAKAO_ENV ?? '').trim().toLowerCase();
    if (raw) return raw === 'prod' || raw === 'production' ? 'prod' : 'test';
  }
  return resolveBarobillEnv();
}

/** BAROBILL_KAKAO_CERTKEY 가 있으면 알림톡·대체문자에만 그 키를 쓴다. */
export function readBarobillCertKeyFor(service?: string | null): string {
  if (service && KAKAO_SERVICES.has(service)) {
    const key = (process.env.BAROBILL_KAKAO_CERTKEY ?? '').trim();
    if (key) return key;
  }
  return readBarobillCertKey();
}

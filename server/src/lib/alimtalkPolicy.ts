/**
 * 솔라피 알림톡 — 서버용 상수 (shared/alimtalkPolicy.ts 와 동기화)
 * @see docs/알림톡/메시지/솔라피_템플릿_명세.md
 */

import { normalizePlanId, type TenantPlanId } from '../modules/tenants/tenantFeatureCatalog.js';

export const ALIMTALK_MODULE_ID = 'mod_alimtalk' as const;

export const ALIMTALK_TEMPLATE_CODES = [
  'CBISEO_CUST_ORDER_LINK',
  'CBISEO_CUST_ORDER_DONE',
  'CBISEO_CUST_SCHEDULE_D2',
  'CBISEO_CUST_PAY_LINK',
  'CBISEO_CUST_CHANGE',
] as const;

export type AlimtalkTemplateCode = (typeof ALIMTALK_TEMPLATE_CODES)[number];

export const ALIMTALK_TEMPLATE_LABELS: Record<AlimtalkTemplateCode, string> = {
  CBISEO_CUST_ORDER_LINK: '발주 링크 안내 (수동)',
  CBISEO_CUST_ORDER_DONE: '발주 제출 완료 (자동)',
  CBISEO_CUST_SCHEDULE_D2: '무위약 마감일 (자동)',
  CBISEO_CUST_PAY_LINK: '결제 링크 안내 (수동)',
  CBISEO_CUST_CHANGE: '예약 변경 안내 (확인 후)',
};

/**
 * 운영사 부담 안내 서식. 업체 서식 목록(ALIMTALK_TEMPLATE_CODES)과 따로 둔다.
 * 업체 설정·요금제·지갑과 무관하고, 업체 화면에 나오지 않는다.
 * @see docs/알림톡/메시지/바로빌_템플릿_명세.md
 */
export const ALIMTALK_PLATFORM_TEMPLATE_CODES = ['CBISEO_BIZ_SIGNUP_DONE'] as const;

export type AlimtalkPlatformTemplateCode = (typeof ALIMTALK_PLATFORM_TEMPLATE_CODES)[number];

export const ALIMTALK_PLATFORM_TEMPLATE_LABELS: Record<AlimtalkPlatformTemplateCode, string> = {
  CBISEO_BIZ_SIGNUP_DONE: '가입 완료 안내 (자동·운영사 부담)',
};

/**
 * 운영사 부담 발송이 접수된 기록의 상태. 결과 확인·지갑 차감(AWAITING_RESULT)과
 * 사용량 집계(FREE·PAID) 어디에도 잡히지 않는다.
 */
export const ALIMTALK_PLATFORM_PAID_CHARGE_STATUS = 'PLATFORM_PAID' as const;

/** 알림톡 지갑 차감 단가 — 부가세 별도(공급가). */
export const ALIMTALK_UNIT_PRICE_ATA_KRW = 20;
export const ALIMTALK_UNIT_PRICE_LMS_KRW = 60;
/**
 * 대체 SMS 단가. 바로빌 결과의 본문이 90바이트 이하면 SMS.
 * 우선 LMS와 같은 60원. 무료 건수 차감도 LMS(3건)와 같다.
 */
export const ALIMTALK_UNIT_PRICE_SMS_KRW = 60;
export const ALIMTALK_LMS_FREE_UNITS = 3;

/** 이미 접수·발송된 것으로 보고 다시 보내지 않는 상태. FAILED 는 재시도 가능. */
export const ALIMTALK_ALREADY_SENT_CHARGE_STATUSES = ['FREE', 'PAID', 'PENDING', 'AWAITING_RESULT'] as const;

export const ALIMTALK_MONTHLY_FREE_BY_PLAN: Record<TenantPlanId, number> = {
  free: 0,
  standard: 100,
  standard_plus: 150,
  premium: 200,
};

export function alimtalkPlanAllowsFeature(plan: string | null | undefined): boolean {
  const p = normalizePlanId(plan);
  return p !== 'free';
}

export function alimtalkMonthlyFreeQuotaForPlan(plan: string | null | undefined): number {
  const p = normalizePlanId(plan);
  return ALIMTALK_MONTHLY_FREE_BY_PLAN[p] ?? 0;
}

export function isAlimtalkTemplateCode(code: string): code is AlimtalkTemplateCode {
  return (ALIMTALK_TEMPLATE_CODES as readonly string[]).includes(code);
}

/** 업체 지갑 충전(공급가). 최소 5만 · 1만 원 단위 · 최대 30만. shared/alimtalkPolicy.ts 와 동기화. */
export const ALIMTALK_CHARGE_MIN_KRW = 50_000;
export const ALIMTALK_CHARGE_STEP_KRW = 10_000;
export const ALIMTALK_CHARGE_UNIT_KRW = ALIMTALK_CHARGE_MIN_KRW;
export const ALIMTALK_CHARGE_MAX_KRW = 300_000;

export function walletChargeVatKrw(supplyKrw: number): number {
  if (!Number.isInteger(supplyKrw) || supplyKrw <= 0) return 0;
  return Math.round(supplyKrw * 0.1);
}

export function walletChargePayKrw(supplyKrw: number): number {
  return supplyKrw + walletChargeVatKrw(supplyKrw);
}

export function walletSupplyFromPayKrw(payKrw: number): { supplyKrw: number; vatKrw: number } {
  if (!Number.isInteger(payKrw) || payKrw <= 0) return { supplyKrw: 0, vatKrw: 0 };
  const supplyKrw = Math.floor(payKrw / 1.1);
  return { supplyKrw, vatKrw: payKrw - supplyKrw };
}

export function validateAlimtalkTopUpAmountKrw(amount: number): string | null {
  if (!Number.isInteger(amount) || amount <= 0) {
    return '충전 금액은 양의 정수(원)여야 합니다.';
  }
  if (amount < ALIMTALK_CHARGE_MIN_KRW) {
    return '5만 원부터 충전할 수 있어요.';
  }
  if (amount % ALIMTALK_CHARGE_STEP_KRW !== 0) {
    return `충전 금액은 ${(ALIMTALK_CHARGE_STEP_KRW / 10_000).toLocaleString('ko-KR')}만 원 단위여야 합니다.`;
  }
  if (amount > ALIMTALK_CHARGE_MAX_KRW) {
    return `1회 충전 상한은 ${ALIMTALK_CHARGE_MAX_KRW.toLocaleString('ko-KR')}원입니다.`;
  }
  return null;
}

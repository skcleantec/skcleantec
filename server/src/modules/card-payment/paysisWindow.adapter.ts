import crypto from 'node:crypto';

/** 페이시스 통합결제창. 카드번호는 이 창에서만 입력한다. */
const PAYSIS_WINDOW_BASE = (process.env.PAYSIS_WINDOW_BASE_URL || 'https://pgapi.paysis.co.kr').replace(
  /\/$/,
  '',
);

export function paysisSha256(parts: string[]): string {
  return crypto.createHash('sha256').update(parts.join(''), 'utf8').digest('hex');
}

export type PaysisWindowRequest = {
  mid: string;
  mKey: string;
  type: 'P' | 'M';
  amount: string;
  productName: string;
  userId: string;
  userName: string;
  orderNo: string;
  returnUrl: string;
  successUrl: string;
  failUrl: string;
  closeUrl: string;
};

/**
 * 페이시스 구매자 이름 — 숫자·「/」가 섞인 이름(예: 「이슬기/미소 10시시작」)은 페이시스가 「데이터 검증에 실패하였습니다」로 막는다.
 * 접수 고객명에 붙은 메모(「/미소」「10시시작」)를 떼고 한글·영문·공백만 남긴다. 비면 「고객」.
 */
export function paysisBuyerName(raw: string | null | undefined): string {
  // 「/」「|」「,」 뒤와 첫 숫자부터는 메모(「/미소」「10시시작」)로 보고 뗀다
  const head = (String(raw ?? '').split(/[\/|,]/)[0] ?? '').split(/[0-9]/)[0] ?? '';
  const clean = head
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^가-힣A-Za-z ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return (clean || '고객').slice(0, 20);
}

/** 페이시스 상품명 — 특수문자를 빼고 한글·영문·숫자·공백만 */
export function paysisProductName(raw: string | null | undefined): string {
  const clean = String(raw ?? '')
    .replace(/[^가-힣A-Za-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return (clean || '청소서비스').slice(0, 40);
}

export async function requestPaysisPaymentWindow(
  input: PaysisWindowRequest,
): Promise<{ ok: true; redirectUrl: string } | { ok: false; message: string }> {
  const urls = [input.returnUrl, input.successUrl, input.failUrl, input.closeUrl];
  if (urls.some((url) => url.length > 100)) {
    return { ok: false, message: '결제 결과 주소가 100자를 넘습니다. 공개 주소를 짧게 설정해 주세요.' };
  }
  const hashValue = paysisSha256([input.mid, input.type, input.orderNo, input.amount, input.mKey]);
  let res: Response;
  try {
    res = await fetch(`${PAYSIS_WINDOW_BASE}/dalgate/payment/init`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        mid: input.mid,
        type: input.type,
        amount: input.amount,
        productName: paysisProductName(input.productName),
        userId: input.userId.slice(0, 30),
        userName: paysisBuyerName(input.userName),
        orderNo: input.orderNo,
        hashValue,
        returnUrl: input.returnUrl,
        successUrl: input.successUrl,
        failUrl: input.failUrl,
        closeUrl: input.closeUrl,
      }),
    });
  } catch {
    return { ok: false, message: '페이시스 결제창 주소에 연결하지 못했습니다.' };
  }
  const json = (await res.json().catch(() => null)) as {
    resCode?: string;
    resMsg?: string;
    redirectUrl?: string;
  } | null;
  const redirectUrl = String(json?.redirectUrl ?? '');
  if (json?.resCode === '0000' && redirectUrl.startsWith('https://')) {
    return { ok: true, redirectUrl };
  }
  return { ok: false, message: json?.resMsg || '결제창 주소를 받지 못했습니다.' };
}

/** 페이시스 통합결제 당일 전액 취소. 부분 금액은 보내지 않는다. */
export async function requestPaysisFullCancel(input: {
  mid: string;
  ordNo: string;
  canNm: string;
  canMsg: string;
  canAmt: string;
}): Promise<{ ok: true } | { ok: false; message: string }> {
  let res: Response;
  try {
    res = await fetch(`${PAYSIS_WINDOW_BASE}/api/v1/manual/cancel`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        ordNo: input.ordNo,
        mid: input.mid,
        canNm: input.canNm.slice(0, 50),
        canMsg: input.canMsg.slice(0, 13),
        canAmt: input.canAmt,
      }),
    });
  } catch {
    return { ok: false, message: '페이시스 취소 요청에 연결하지 못했습니다.' };
  }
  const json = (await res.json().catch(() => null)) as { resCode?: string; resMsg?: string } | null;
  if (json?.resCode === '0000') return { ok: true };
  return { ok: false, message: json?.resMsg || '전액 취소를 하지 못했습니다.' };
}

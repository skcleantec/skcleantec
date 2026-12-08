import crypto from 'crypto';
import {
  ALIMTALK_TEMPLATE_CODES,
  type AlimtalkTemplateCode,
} from '../../lib/alimtalkPolicy.js';

export type SolapiSendMessageInput = {
  to: string;
  from: string;
  pfId: string;
  templateId: string;
  variables: Record<string, string>;
};

export type SolapiSendResult = {
  ok: boolean;
  messageId?: string;
  statusCode?: string;
  errorMessage?: string;
  channelType?: string;
  solapiGroupId?: string;
};

type SolapiSendManyDetailResponse = {
  errorCode?: string;
  errorMessage?: string;
  groupInfo?: { groupId?: string; count?: { registeredSuccess?: number; registeredFailed?: number } };
  failedMessageList?: {
    statusCode?: string;
    statusMessage?: string;
    to?: string;
    from?: string;
  }[];
  messageList?: {
    messageId?: string;
    statusCode?: string;
    statusMessage?: string;
    type?: string;
  }[];
};

/** Solapi message status — 2000=접수, 3000=처리중, 4000=발송중 (접수 성공으로 간주) */
function normalizeSolapiStatusCode(code: unknown): string {
  if (code == null || code === '') return '';
  return String(code);
}

function isSolapiAcceptanceSuccess(statusCode: string): boolean {
  return statusCode === '2000' || statusCode === '3000' || statusCode === '4000';
}

function formatSolapiSendFailure(json: SolapiSendManyDetailResponse, httpStatus: number): string {
  const failed = json.failedMessageList?.[0];
  if (failed?.statusMessage) {
    const code = failed.statusCode ? ` [${failed.statusCode}]` : '';
    return `${failed.statusMessage}${code}`;
  }
  if (json.errorMessage) return json.errorMessage;
  const pending = json.messageList?.[0];
  if (pending?.statusMessage && pending.statusCode !== '2000') {
    const code = pending.statusCode ? ` [${pending.statusCode}]` : '';
    return `${pending.statusMessage}${code}`;
  }
  if (json.groupInfo?.count?.registeredSuccess === 0) {
    return (
      '솔라피에 접수된 발송 건이 없습니다. pfId·templateId·발신번호·템플릿 승인 상태를 솔라피 콘솔에서 확인해 주세요.' +
      (json.groupInfo.groupId ? ` (그룹 ${json.groupInfo.groupId})` : '')
    );
  }
  return `솔라피 발송 실패 (HTTP ${httpStatus})`;
}

function solapiAuthHeader(apiKey: string, apiSecret: string): string {
  const date = new Date().toISOString();
  const salt = crypto.randomBytes(16).toString('hex');
  const signature = crypto.createHmac('sha256', apiSecret).update(date + salt).digest('hex');
  return `HMAC-SHA256 apiKey=${apiKey}, date=${date}, salt=${salt}, signature=${signature}`;
}

export function readSolapiConfig(): {
  apiKey: string;
  apiSecret: string;
  pfId: string;
  from: string;
} | null {
  const apiKey = process.env.SOLAPI_API_KEY?.trim();
  const apiSecret = process.env.SOLAPI_API_SECRET?.trim();
  const pfId = process.env.SOLAPI_KAKAO_PFID?.trim();
  const from = process.env.SOLAPI_FROM_NUMBER?.trim();
  if (!apiKey || !apiSecret || !pfId || !from) return null;
  return { apiKey, apiSecret, pfId, from };
}

/** Railway·로컬 `server/.env`에 넣을 SOLAPI_* 누락 항목 안내 */
export function describeSolapiConfigGap(): string | null {
  const missing: string[] = [];
  if (!process.env.SOLAPI_API_KEY?.trim()) missing.push('SOLAPI_API_KEY');
  if (!process.env.SOLAPI_API_SECRET?.trim()) missing.push('SOLAPI_API_SECRET');
  if (!process.env.SOLAPI_KAKAO_PFID?.trim()) missing.push('SOLAPI_KAKAO_PFID');
  if (!process.env.SOLAPI_FROM_NUMBER?.trim()) missing.push('SOLAPI_FROM_NUMBER');
  if (missing.length === 0) return null;
  return `솔라피 발송 설정이 완료되지 않았습니다. 서버 환경변수를 확인해 주세요: ${missing.join(', ')}`;
}

const ENV_TEMPLATE_MAP: Record<AlimtalkTemplateCode, string> = {
  CBISEO_CUST_ORDER_LINK: 'SOLAPI_ALIMTALK_TEMPLATE_ORDER_LINK',
  CBISEO_CUST_ORDER_DONE: 'SOLAPI_ALIMTALK_TEMPLATE_ORDER_DONE',
  CBISEO_CUST_SCHEDULE_D2: 'SOLAPI_ALIMTALK_TEMPLATE_SCHEDULE_D2',
  CBISEO_CUST_PAY_LINK: 'SOLAPI_ALIMTALK_TEMPLATE_PAY_LINK',
  CBISEO_CUST_CHANGE: 'SOLAPI_ALIMTALK_TEMPLATE_CUST_CHANGE',
};

/** 카카오 검수 승인 templateId — env 미설정 시 폴백 (PAY_LINK·변경 안내는 승인 후 env로 채움) */
export const DEFAULT_SOLAPI_TEMPLATE_IDS: Record<AlimtalkTemplateCode, string> = {
  CBISEO_CUST_ORDER_LINK: 'KA01TP260821085834166DanPJHVm7HA',
  CBISEO_CUST_ORDER_DONE: 'KA01TP2608210907017889JVtrqGLFhq',
  CBISEO_CUST_SCHEDULE_D2: 'KA01TP260827075253460PXsiB9GyDMa',
  CBISEO_CUST_PAY_LINK: '',
  CBISEO_CUST_CHANGE: '',
};

export function solapiTemplateIdFromEnv(code: AlimtalkTemplateCode): string | null {
  const key = ENV_TEMPLATE_MAP[code];
  const v = process.env[key]?.trim();
  return v || DEFAULT_SOLAPI_TEMPLATE_IDS[code] || null;
}

export async function sendSolapiAlimtalk(input: SolapiSendMessageInput): Promise<SolapiSendResult> {
  const cfg = readSolapiConfig();
  if (!cfg) {
    return { ok: false, errorMessage: '솔라피 환경변수(SOLAPI_API_KEY 등)가 설정되지 않았습니다.' };
  }

  const body = {
    showMessageList: true,
    messages: [
      {
        to: input.to,
        from: input.from,
        kakaoOptions: {
          pfId: input.pfId,
          templateId: input.templateId,
          variables: input.variables,
          disableSms: false,
        },
      },
    ],
  };

  try {
    const res = await fetch('https://api.solapi.com/messages/v4/send-many/detail', {
      method: 'POST',
      headers: {
        Authorization: solapiAuthHeader(cfg.apiKey, cfg.apiSecret),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    const json = (await res.json()) as SolapiSendManyDetailResponse;

    const first = json.messageList?.[0];
    const failed = json.failedMessageList?.[0];
    const statusCode = normalizeSolapiStatusCode(first?.statusCode ?? failed?.statusCode);
    const registeredSuccess = json.groupInfo?.count?.registeredSuccess ?? 0;
    const registeredFailed = json.groupInfo?.count?.registeredFailed ?? 0;
    const hasRegistrationFailure = Boolean(failed) || registeredFailed > 0;
    const acceptedByStatus = Boolean(first) && isSolapiAcceptanceSuccess(statusCode);
    const acceptedByGroupCount =
      res.ok && registeredSuccess > 0 && registeredFailed === 0 && !failed;
    const ok = res.ok && !hasRegistrationFailure && (acceptedByStatus || acceptedByGroupCount);

    if (!ok) {
      return {
        ok: false,
        statusCode: statusCode || undefined,
        solapiGroupId: json.groupInfo?.groupId,
        errorMessage: formatSolapiSendFailure(json, res.status),
      };
    }

    return {
      ok: true,
      messageId: first?.messageId,
      statusCode: statusCode || undefined,
      channelType: first?.type,
      solapiGroupId: json.groupInfo?.groupId,
    };
  } catch (e) {
    return { ok: false, errorMessage: e instanceof Error ? e.message : '솔라피 API 호출 실패' };
  }
}

function templateSeedMeta(code: AlimtalkTemplateCode): { name: string; triggerType: 'manual' | 'auto' } {
  switch (code) {
    case 'CBISEO_CUST_ORDER_LINK':
      return { name: '[고객] 발주서 작성·예약 안내', triggerType: 'manual' };
    case 'CBISEO_CUST_ORDER_DONE':
      return { name: '[고객] 예약(발주서) 접수 완료', triggerType: 'auto' };
    case 'CBISEO_CUST_SCHEDULE_D2':
      return { name: '[고객] 예약 일정 확인(무위약 마감일)', triggerType: 'auto' };
    case 'CBISEO_CUST_PAY_LINK':
      return { name: '[고객] 청소비 결제 안내', triggerType: 'manual' };
    case 'CBISEO_CUST_CHANGE':
      return { name: '[고객] 예약 내용 변경 안내', triggerType: 'manual' };
    default: {
      const unreachable: never = code;
      return unreachable;
    }
  }
}

export const ALIMTALK_TEMPLATE_SEED: {
  code: AlimtalkTemplateCode;
  name: string;
  triggerType: 'manual' | 'auto';
}[] = ALIMTALK_TEMPLATE_CODES.map((code) => ({ code, ...templateSeedMeta(code) }));

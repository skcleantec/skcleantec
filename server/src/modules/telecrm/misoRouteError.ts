import type { Response } from 'express';
import { MISO_MESSAGE_PRESET_MAX } from '../../lib/misoMessagePresets.js';

const MESSAGES: Record<string, { status: number; error: string; code?: string }> = {
  BRAND_REQUIRED: { status: 400, error: '브랜드를 선택한 뒤 다시 해 주세요.' },
  INVALID_BRAND: { status: 400, error: '브랜드를 찾을 수 없습니다.' },
  STEPS_REQUIRED: { status: 400, error: '전송 스텝을 1개 이상 입력해 주세요.' },
  LABEL_REQUIRED: { status: 400, error: '프리셋 이름을 입력해 주세요.' },
  PRESET_LIMIT: {
    status: 400,
    error: `프리셋은 최대 ${MISO_MESSAGE_PRESET_MAX}개까지 등록할 수 있습니다.`,
  },
  MOVE_LIMIT: { status: 400, error: '그쪽으로는 더 옮길 수 없어요.' },
  PRESET_REQUIRED: { status: 400, error: '자동 전송을 켜려면 저장 문구를 선택해 주세요.' },
  ENABLED_REQUIRED: { status: 400, error: '자동 전송 켜짐 여부를 지정해 주세요.' },
  NOT_FOUND: { status: 404, error: '문구를 찾을 수 없어요.' },
  CHAT_REQUIRED: { status: 400, error: '채팅방을 지정해 주세요.' },
  INVALID_RESULT: { status: 400, error: '결과 값이 올바르지 않습니다.' },
  ALREADY_SENT: { status: 409, error: '이미 보낸 채팅방입니다.', code: 'ALREADY_SENT' },
  CLAIMED: { status: 409, error: '다른 사람이 이 방에 메시지를 보내는 중입니다.', code: 'CLAIMED' },
};

export function sendMisoRouteError(res: Response, error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const hit = MESSAGES[error.message];
  if (!hit) return false;
  res.status(hit.status).json(hit.code ? { error: hit.error, code: hit.code } : { error: hit.error });
  return true;
}

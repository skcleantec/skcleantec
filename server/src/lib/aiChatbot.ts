/** shared/aiChatbot.ts 와 같은 내용 — 서버는 shared 를 바로 못 읽어 따로 둔다 */
/**
 * AI 상담봇 「청소비서」 — 설정·학습 자료 모양.
 * 설정은 업체 공용(tenant.config.aiChatbot), 브랜드별로 따로 켠다. 관리자만 바꾼다.
 */
export const AI_CHATBOT_STAGES = ['off', 'draft', 'partial', 'full'] as const;
export type AiChatbotStage = (typeof AI_CHATBOT_STAGES)[number];
export const AI_CHATBOT_STAGE_LABEL: Record<AiChatbotStage, string> = {
  off: '꺼짐',
  draft: '1단계 · 초안만 (사람이 눌러야 보냄)',
  partial: '2단계 · 쉬운 답만 자동',
  full: '3단계 · 24시간 자동',
};

export const AI_CHATBOT_DEFAULT_DISCLOSURE =
  '안녕하세요, AI 상담도우미 청소비서가 상담을 도와드리고 있어요. 관리자도 같이 내용을 보고 있으니 편하게 말씀해 주세요 😊';

export type AiChatbotBrandSettings = {
  stage: AiChatbotStage;
  /** 고객 방마다 봇이 처음 답할 때 한 번 붙이는 안내 */
  disclosure: string;
  /** 평수(공급면적)를 다시 확인한 뒤 AI 견적 금액을 말해도 되는지 */
  quoteAllowed: boolean;
  /** 사람 속도 — 읽고 답하기까지 기다리는 시간(초) */
  replyDelayMinSec: number;
  replyDelayMaxSec: number;
};

export type AiChatbotSettings = {
  /** 브랜드(운영 업체 id) → 설정 */
  brands: Record<string, AiChatbotBrandSettings>;
};

export const DEFAULT_AI_CHATBOT_BRAND: AiChatbotBrandSettings = {
  stage: 'off',
  disclosure: AI_CHATBOT_DEFAULT_DISCLOSURE,
  quoteAllowed: true,
  replyDelayMinSec: 3,
  replyDelayMaxSec: 15,
};

function clampInt(v: unknown, min: number, max: number, fallback: number): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback;
}

export function sanitizeAiChatbotBrand(raw: unknown): AiChatbotBrandSettings {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const stage = (AI_CHATBOT_STAGES as readonly string[]).includes(String(o.stage)) ? (o.stage as AiChatbotStage) : 'off';
  const disclosure = typeof o.disclosure === 'string' && o.disclosure.trim() ? o.disclosure.trim().slice(0, 300) : AI_CHATBOT_DEFAULT_DISCLOSURE;
  const min = clampInt(o.replyDelayMinSec, 1, 120, 3);
  const max = Math.max(min, clampInt(o.replyDelayMaxSec, 1, 300, 15));
  return { stage, disclosure, quoteAllowed: o.quoteAllowed !== false, replyDelayMinSec: min, replyDelayMaxSec: max };
}

export function sanitizeAiChatbotSettings(raw: unknown): AiChatbotSettings {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const brands: Record<string, AiChatbotBrandSettings> = {};
  if (o.brands && typeof o.brands === 'object') {
    for (const [id, v] of Object.entries(o.brands as Record<string, unknown>).slice(0, 50)) {
      if (/^[0-9a-f-]{8,40}$/i.test(id)) brands[id] = sanitizeAiChatbotBrand(v);
    }
  }
  return { brands };
}

/** 학습 자료 종류 */
export const AI_CHATBOT_DOC_KINDS = ['MANUAL', 'PRICE', 'CARD', 'PRINCIPLE', 'CALL_LOG', 'CHAT_LOG', 'ETC'] as const;
export type AiChatbotDocKind = (typeof AI_CHATBOT_DOC_KINDS)[number];
export const AI_CHATBOT_DOC_KIND_LABEL: Record<AiChatbotDocKind, string> = {
  MANUAL: '교본',
  PRICE: '견적·가격 기준',
  CARD: '대응 카드',
  PRINCIPLE: '상담 원칙',
  CALL_LOG: '통화 기록',
  CHAT_LOG: '채팅 기록',
  ETC: '기타',
};

/** 파일 이름으로 종류를 짐작 (올릴 때 기본값) */
export function guessAiChatbotDocKind(fileName: string): AiChatbotDocKind {
  const n = fileName.normalize('NFC');
  // 날짜로 시작하는 이름(261105_010_가격안내)은 내용 제목과 상관없이 통화 기록이다
  if (/^\d{6,8}[_-]/.test(n)) return 'CALL_LOG';
  if (/견적|가격|단가/.test(n)) return 'PRICE';
  if (/대응\s*카드/.test(n)) return 'CARD';
  if (/원칙|스킬/.test(n)) return 'PRINCIPLE';
  if (/교본|매뉴얼|가이드|확인/.test(n)) return 'MANUAL';
  if (/통화|녹취|전사|\d{6,8}[_-]/.test(n)) return 'CALL_LOG';
  if (/채팅|숨고|미소/.test(n)) return 'CHAT_LOG';
  return 'ETC';
}

/** 통화·채팅 기록 속 휴대폰·안심번호를 가린다 (010-1234-5678 → 010-****-****) */
export function maskPhonesInText(text: string): string {
  return text.replace(/\b(01[016789]|050\d)[\s.-]?\d{3,4}[\s.-]?\d{4,5}\b/g, (_m, head: string) => `${head}-****-****`);
}

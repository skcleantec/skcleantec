import type { AlimtalkTemplateCode } from './alimtalkPolicy.js';

export type AlimtalkTemplateHelp = {
  where: string;
  when: string;
  note?: string;
};

export const ALIMTALK_TEMPLATE_HELP: Record<AlimtalkTemplateCode, AlimtalkTemplateHelp> = {
  CBISEO_CUST_ORDER_LINK: {
    where: '서비스접수 → 발주서 발급·발주서 목록 화면의 「알림톡 발송」 버튼',
    when: '수동 — 마케터가 고객 연락처를 확인한 뒤 버튼을 눌렀을 때 1건 발송',
  },
  CBISEO_CUST_ORDER_DONE: {
    where: '별도 버튼 없음 (고객 발주서 제출 화면)',
    when: '자동 — 고객이 발주서를 제출·완료한 직후',
  },
  CBISEO_CUST_SCHEDULE_D2: {
    where: '별도 버튼 없음 (스케줄·접수 상태 연동)',
    when:
      '자동 — 브랜드 위약일(무위약 기준일)이 설정된 접수의 **무위약 마감일 당일** 매일 낮 12시(KST), 접수당 1회',
    note: '위약 없이 바꿀 수 있는 마지막 날은 영업브랜드 → 위약금에서 정합니다. 알림톡 화면의 「브랜드 위약금 설정 바로가기」로 이동합니다. 기준일이 없으면 보내지 않습니다.',
  },
  CBISEO_CUST_PAY_LINK: {
    where: '팀장·관리 카드결제 → 고객 링크 만든 뒤 「알림톡 보내기」',
    when: '수동 — 현장 인증결제 링크를 만든 뒤 고객 번호 확인·미리보기 후 발송',
    note: '카카오 승인·동기화 전이거나 서식이 꺼져 있으면 버튼이 비활성되고 공유·복사로 보낼 수 있습니다.',
  },
  CBISEO_CUST_CHANGE: {
    where: '서비스접수 저장, 관리 화면의 추가 청소 추가·수정·삭제 뒤 확인창',
    when: '수동 — 「고객에게 변경 알림톡을 보낼까요?」에서 보내기를 눌렀을 때 1건',
    note: '발주서를 제출한 고객이고, 일정·주소·금액·평수·추가 청소가 바뀌었을 때만 확인창이 뜹니다. 서식 심사가 끝나기 전에는 보내지 않습니다.',
  },
};

export function formatAlimtalkTemplateHelpText(code: AlimtalkTemplateCode): string {
  const h = ALIMTALK_TEMPLATE_HELP[code];
  const lines = [`발송 위치: ${h.where}`, `발송 시점: ${h.when}`];
  if (h.note) lines.push(h.note);
  lines.push('OFF면 수동·자동 발송 모두 건너뜁니다.');
  return lines.join('\n');
}

/** 고객 발주서 — 시간대 선택 확인 모달 기본 문구 (DB 비어 있을 때·관리자 미리보기 기본값) */
export const ORDER_FORM_TIME_SLOT_ACK_BODY_DEFAULT = `선택하신 시간대는 방문 일정·견적·서비스 범위에 그대로 반영됩니다. 원활한 진행을 위해 반드시 아래를 확인해 주시기 바랍니다.

① 오전·오후·사이청소 중 해당되는 한 구간을 반드시 정확히 선택해 주시기 바랍니다. 시작 시각 안내는 다음과 같습니다. 오전은 8시~9시 시작, 오후는 12시~14시 시작, 사이청소는 10시~13시(오후 1시) 시작을 원칙으로 합니다. 위 안내를 참고하여 선택해 주시기 바랍니다. 구분이 모호할 경우 일정 조정이 필요할 수 있음을 양해 부탁드립니다.

② 사이청소는 일반 오전·오후와 금액 기준이 다릅니다. 상담 시 안내드린 내용과 같이 선택하시고, 「구체적 시각」란에도 동일하게 기재해 주시기 바랍니다.

③ 잘못된 선택 또는 부정확한 입력으로 인해 희망하시는 시간대에 서비스가 어려울 수 있습니다. 이 경우 별도 안내 또는 일정 재조정이 이루어질 수 있음을 양해 부탁드립니다.`;

export const ORDER_FORM_TIME_SLOT_ACK_CONSENT_HINT_DEFAULT =
  '위 안내를 모두 확인하셨으며, 선택하신 시간대로 접수를 진행하시려면 아래 「동의하고 선택하기」를 눌러 주십시오.';

/** 기본 안내 문구 안의 「시작 시각」 문장 — 업체가 시간대 단추 이름을 바꾸면 안내와 단추가 어긋나서, 단추 이름으로 바꿔 보여 준다 */
const DEFAULT_SLOT_TIMES_SENTENCE =
  '시작 시각 안내는 다음과 같습니다. 오전은 8시~9시 시작, 오후는 12시~14시 시작, 사이청소는 10시~13시(오후 1시) 시작을 원칙으로 합니다.';

export function timeSlotAckBodyWithSlotLabels(body: string, slotLabels: string[]): string {
  if (!body.includes(DEFAULT_SLOT_TIMES_SENTENCE)) return body;
  const labels = slotLabels.map((l) => l.trim()).filter((l) => l && l !== '조율');
  if (!labels.length) return body;
  return body.replace(DEFAULT_SLOT_TIMES_SENTENCE, `시작 시각 안내는 다음과 같습니다. ${labels.join(' · ')}.`);
}

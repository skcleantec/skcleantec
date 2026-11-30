/** 텔레CRM ↔ 로컬 미소 브릿지 (127.0.0.1) */
export const MISO_BRIDGE_BASE_URL = 'http://127.0.0.1:17891';

export const MISO_BRIDGE_MIN_VERSION = 1;

export type MisoBridgePhase = 'skeleton' | 'motion' | 'release';

export type MisoSetupStage =
  /** 0.5.0~ LD플레이어 */
  | 'no_ldplayer'
  | 'ldplayer_installing'
  | 'ldplayer_setup'
  | 'ldplayer_off'
  /** ~0.4.x 가상폰 시절 값 — 예전 연동 프로그램 호환 */
  | 'no_emulator'
  | 'emulator_off'
  | 'booting'
  | 'locale_pending'
  | 'warming'
  | 'phone_busy'
  | 'phone_frozen'
  /** 0.7.2~: adb 서버만 응답이 없을 때. LD플레이어는 끄지 않는다 */
  | 'adb_stuck'
  | 'no_miso'
  | 'miso_logged_out'
  | 'ready';

export type MisoBridgeStatus = {
  ok: boolean;
  bridgeVersion?: number;
  appVersion?: string | null;
  phase?: MisoBridgePhase | string | null;
  setupStage?: MisoSetupStage | null;
  /** 0.7.1~: LD플레이어가 멈춘 시각 */
  frozenSince?: string | null;
  host?: string;
  port?: number;
  avdName?: string | null;
  locale?: string | null;
  timezone?: string | null;
  gpuMode?: string | null;
  adbConnected?: boolean;
  emulatorReady?: boolean;
  emulatorSerial?: string | null;
  misoInstalled?: boolean;
  misoAppVersion?: string | null;
  misoForeground?: boolean;
  misoLoggedIn?: boolean | null;
  misoLoggedInNote?: string | null;
  currentChatId?: string | null;
  currentChatTitle?: string | null;
  pageSize?: number | null;
  deviceCount?: number;
  notes?: string[];
  automationActive?: boolean;
  stubs?: string[];
  lastError?: string | null;
  /** 0.7.0~: LD플레이어에 지금 떠 있는 미소 화면(연동 프로그램이 2초마다 읽어 둔 값) */
  room?: MisoRoomState | null;
  /** 0.5.0~: LD플레이어 설치 진행 */
  install?: {
    phase: 'idle' | 'downloading' | 'installer_open' | 'installed' | 'failed' | string;
    percent?: number | null;
    message?: string | null;
  } | null;
  /** 0.5.0~: 자동 설정 항목별 진행 */
  autoSetup?: Partial<Record<'size' | 'adb' | 'boot' | 'locale' | 'speed', 'todo' | 'doing' | 'done' | 'failed' | string>> | null;
  chatAlerts?: MisoChatAlert[];
  /** 0.4.0부터: 폰으로 쓰는 것 — 'ldplayer'(LD플레이어) | 'avd'(가상폰) */
  phoneSource?: 'ldplayer' | 'avd' | string | null;
  /** 화면에 보일 이름(「LD플레이어」, 「가상폰」) */
  phoneName?: string | null;
  /** 실제 화면 크기, 예: 900x1600 */
  resolution?: string | null;
  /** 모바일 크기(900×1600)가 맞는지. false 면 「크기 맞추고 다시 켜기」가 필요 */
  resolutionOk?: boolean | null;
  /** CRM 편의 — HTTP 응답 수신 여부 */
  bridgeRunning?: boolean;
  /** CRM 편의 — 연동 프로그램은 켜져 있는데 상태 조회가 시간 안에 오지 않음 */
  bridgeUnresponsive?: boolean;
  /** 0.7.2~: 제한 시간 안에 새로 읽지 못해 마지막 값을 그대로 준 경우 */
  stale?: boolean;
  /** 0.7.4~: 미소 채팅 목록이고 연동 작업이 없을 때 */
  idleOnList?: boolean;
};

export type MisoChatListItem = {
  chatId: string;
  title: string;
  preview?: string | null;
  updatedAt?: string | null;
  updatedAtLabel?: string | null;
  unread?: boolean;
  statusLabel?: string | null;
  rawStatusText?: string | null;
};

export type MisoSendMessageResult = {
  ok: boolean;
  sentAt?: string;
  message?: string;
  chatId?: string | null;
  error?: string;
  code?: string;
};

export type MisoOpenChatsResult = {
  ok: boolean;
  items: MisoChatListItem[];
  count?: number;
  /** 0.5.1~: 목록을 더 내리면 대화가 더 있는지 */
  hasMore?: boolean;
  openedAt?: string;
  error?: string;
  code?: string;
};

export type MisoOrderDetail = {
  screenTitle?: string | null;
  serviceDate?: string | null;
  quoteAmount?: string | null;
  quoteSubmittedAt?: string | null;
  quoteSubmittedAuto?: boolean;
  areaPyung?: string | null;
  serviceTypeDetail?: string | null;
  roomLayout?: string | null;
  residenceType?: string | null;
  serviceAddress?: string | null;
  statusLabel?: string | null;
  statusCode?: string | null;
};

export type MisoExtractPayload = {
  ok?: boolean;
  source?: 'miso';
  extractedAt?: string;
  chatId?: string | null;
  customerName?: string | null;
  phone?: string | null;
  phoneAvailable?: boolean;
  /** 연락처 모달은 떴으나 번호 없음 등 안내 */
  phoneNote?: string | null;
  requestSummary?: string | null;
  serviceAddress?: string | null;
  address?: string | null;
  statusLabel?: string | null;
  statusCode?: string | null;
  quoteAmount?: string | null;
  scheduledAt?: string | null;
  rawStatusText?: string | null;
  messagesPreview?: string | null;
  orderDetail?: MisoOrderDetail | null;
  error?: string;
  code?: string;
};

export type MisoChatAlertKind = 'new_chat' | 'new_message' | 'new_room' | 'reply' | 'notification' | 'list_top';

export type MisoChatAlert = {
  chatId: string;
  title: string;
  preview: string;
  updatedAtLabel: string;
  unread: boolean;
  kind: MisoChatAlertKind;
  /** 0.7.4~ */
  alertId?: string;
  serviceSummary?: string | null;
  at?: string | null;
};

export type MisoChatTranscriptMessage = {
  from: 'customer' | 'me';
  text: string;
  timeLabel: string;
};

export type MisoChatTranscriptResult = {
  ok: boolean;
  chatId?: string;
  messages: MisoChatTranscriptMessage[];
  truncated?: boolean;
  error?: string;
  code?: string;
};

export type MisoChatOpenResult = {
  ok: boolean;
  chatId?: string;
  error?: string;
  code?: string;
};

/** 0.7.0~: 지금 LD플레이어 미소 화면 */
export type MisoRoomState = {
  pageMode: 'chat_list' | 'chat_room' | 'other' | 'unknown' | string;
  chatId: string | null;
  title: string | null;
  serviceSummary?: string | null;
  checkedAt?: string | null;
  /** 0.7.1~: 방 정보를 60초 넘게 갱신하지 못함 */
  stale?: boolean;
};

/** 0.7.0~: 여러 개 차례로 보내기 */
export type MisoSendStep = { type: 'text'; text: string } | { type: 'image'; url: string };

export type MisoSendSequenceResult = {
  ok: boolean;
  sent?: number;
  failedAt?: number | null;
  error?: string;
  code?: string;
};

/** 0.7.0~: LD플레이어를 CRM 오른쪽에 붙인 결과 */
export type MisoArrangeLayoutResult = {
  ok: boolean;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  error?: string;
};

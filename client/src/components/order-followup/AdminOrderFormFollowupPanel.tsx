import { FollowupStatusIcon } from './followupListDisplay';
import { useRememberedState } from '../../hooks/useRememberedState';
import { useOperatingCompanies } from '../../hooks/useOperatingCompanies';

/** 부재·보류 필터는 같은 날이면 메뉴로 다시 들어와도 유지 */
const KEEP = { restore: 'sameDay' } as const;

/** 추가 브랜드 색 — 기본 브랜드는 표시하지 않는다 */
const BRAND_TONES = [
  'bg-violet-600 text-white',
  'bg-teal-600 text-white',
  'bg-rose-600 text-white',
  'bg-sky-600 text-white',
  'bg-orange-500 text-white',
];

type BrandMark = { name: string; tone: string };

function BrandTag({ mark, className = '' }: { mark?: BrandMark | null; className?: string }) {
  if (!mark) return null;
  return (
    <span
      className={`inline-block max-w-full truncate rounded-md px-1.5 py-[3px] align-[1px] text-[11px] font-bold leading-none ${mark.tone} ${className}`}
      title={mark.name}
    >
      {mark.name}
    </span>
  );
}
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CrmHoverTextPreview } from '../crm/CrmHoverTextPreview';
import { useStaffAppScrollPreserve } from '../../hooks/useStaffAppScrollPreserve';
import { beginListRefresh, shouldShowListBlockingLoading } from '../../utils/listRefreshDisplay';
import { createPortal } from 'react-dom';
import { Link, useSearchParams } from 'react-router-dom';
import {
  deleteOrderFollowup,
  deferOrderFollowup,
  listOrderFollowupLogs,
  listOrderFollowups,
  patchOrderFollowup,
  type OrderFollowupDatePreset,
  type OrderFollowupItem,
  type OrderFollowupLogItem,
} from '../../api/orderFollowups';
import { getInquiries } from '../../api/inquiries';
import { YearMonthSelect, YmdSelect } from '../ui/DateQuerySelects';
import { AdminListIntakeModal } from '../admin/AdminListIntakeModal';
import { ConfirmPasswordModal } from '../admin/ConfirmPasswordModal';
import { ModalCloseButton } from '../admin/ModalCloseButton';
import { HelpTooltip } from '../ui/HelpTooltip';
import { PageTitleWithFavorite } from '../layout/NavFavoritePageTitle';
import { ListPaginationBar } from '../ui/ListPaginationBar';
import { usePaginatedListQuery } from '../../hooks/usePaginatedListQuery';
import {
  ORDER_FOLLOWUP_STATUS_LABEL,
  type OrderFollowupStatus,
} from '../../constants/orderFollowupStatus';
import { formatDateCompactWithWeekday, formatDateTimeCompactWithWeekday, kstTodayYmd } from '../../utils/dateFormat';
import { opsDrillBannerLabel } from '../../utils/opsDrillDown';
import {
  FollowupCallNotesHistory,
  FollowupDetailTabBar,
} from './FollowupCallNotesHistory';
import { SafePhoneExpiryBadge } from './SafePhoneExpiryBadge';
import { FollowupDuplicatesDialog } from './FollowupDuplicatesDialog';
import { OtherBrandsNote } from './OtherBrandsNote';
import { FollowupBookingNote } from './FollowupBookingNote';
import { useAdminStaffSession } from '../../hooks/useAdminStaffSession';
import { isSafePhoneCallBlocked } from '../../utils/safePhoneExpiry';
import { FollowupIntakeExtrasFields } from './FollowupIntakeExtrasFields';
import {
  buildFollowupIntakeExtrasPayload,
  emptyFollowupIntakeExtrasForm,
  followupIntakeExtrasFormFromItem,
  summarizeFollowupIntakeExtras,
  validateFollowupIntakeExtrasPyeong,
  type FollowupIntakeExtrasForm,
} from '../../utils/orderFollowupIntakeExtras';

function toLocalDatetimeValue(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const h = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${day}T${h}:${min}`;
}

function fromLocalDatetimeValue(local: string): string | null {
  if (!local.trim()) return null;
  const d = new Date(local);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

function displayPhone(phone: string | null | undefined): string {
  const t = phone?.trim() ?? '';
  return t ? t : '—';
}

/** 부재현황 편집 모달의 접수 검색 결과용 — 접수 목록 STATUS_LABELS와 동일 뜻 */
const INQUIRY_STATUS_LABEL: Record<string, string> = {
  PENDING: '대기',
  RECEIVED: '접수',
  DEPOSIT_PENDING: '입금대기',
  DEPOSIT_COMPLETED: '입금완료',
  ORDER_FORM_PENDING: '미제출',
  ASSIGNED: '분배완료',
  IN_PROGRESS: '진행중',
  COMPLETED: '완료',
  ON_HOLD: '보류',
  CANCELLED: '취소',
  CS_PROCESSING: 'C/S 처리중',
};

function statusLabelKo(code: string): string {
  if (code in ORDER_FOLLOWUP_STATUS_LABEL) {
    return ORDER_FOLLOWUP_STATUS_LABEL[code as OrderFollowupStatus];
  }
  return code;
}

function roleLabelKo(role: string): string {
  const map: Record<string, string> = {
    ADMIN: '관리자',
    MARKETER: '마케터',
    TEAM_LEADER: '팀장',
    EXTERNAL_PARTNER: '협력사',
  };
  return map[role] ?? role;
}

type FollowupListDateBasis = 'createdAt' | 'preferredMoveIn';

function actionLabelKo(action: string): string {
  const map: Record<string, string> = {
    CREATE: '등록',
    STATUS: '상태 변경',
    MEMO: '메모',
    NEXT_CONTACT: '다음 연락',
    DEFER: '부재 누적',
    GOLD_DB: '골드DB',
    CUSTOMER_NAME: '고객명 변경',
    NICKNAME: '닉네임 변경',
    LINK_ORDERFORM: '발주서 연결(구버전 기록)',
    UNLINK_ORDERFORM: '발주서 연결 해제(구버전 기록)',
    INQUIRY_LINK: '접수 연결',
    CUSTOMER_PHONE: '연락처 변경',
    PREFERRED_MOVE_IN_CLEANING_DATE: '입주청소 희망일',
  };
  return map[action] ?? action;
}

export const FOLLOWUP_PANEL_HELP =
  '전화 부재·보류 등 후속 관리입니다.\n' +
  '이 화면에서는 부재·보류 건만 목록·필터합니다. 재연락 후 이용 확정이면 편집에서 「예약금 대기」또는「입금 완료」로 바꾸면 접수가 자동으로 만들어지고 접수 목록에서 이어갈 수 있습니다.\n' +
  '상단에서 「등록일」또는「희망일(입주청소)」기준을 고른 뒤 오늘·월별·일별 등으로 범위를 좁힐 수 있습니다. 희망일 필터는 희망일이 입력된 행만 보여 줍니다.\n' +
  '상단 칩으로 「부재」「보류」등을 골라 볼 수 있습니다.\n' +
  '재연락 후에도 부재·보류가 이어지면 「부재+1」로 누적 횟수를 올릴 수 있습니다.\n' +
  '편집에서 「골드DB」를 켜면 고급 DB로 올릴 때까지 집중이 필요한 건으로, 목록에서 노란 배경으로 표시됩니다.\n' +
  '「골드DB만」을 켜면 골드DB 건만 목록에 남깁니다. 안내는 화면 상단 ? 아이콘에서 볼 수 있습니다.';

/** 로그 `detail` 을 화면용 한글 설명으로 */
function logDetailDescription(log: OrderFollowupLogItem): string {
  const d = log.detail?.trim();
  if (!d) {
    if (log.action === 'UNLINK_ORDERFORM') return '발주서 연결을 해제했습니다.';
    return '—';
  }

  if (log.action === 'MEMO') {
    return d ? `메모: ${d}` : '메모를 비웠습니다.';
  }

  if (log.action === 'NEXT_CONTACT') {
    const t = new Date(d);
    if (!Number.isNaN(t.getTime())) {
      return `다음 연락 시각을 ${formatDateTimeCompactWithWeekday(t.toISOString())}(으)로 설정했습니다.`;
    }
    return `다음 연락: ${d}`;
  }

  try {
    const j = JSON.parse(d) as Record<string, unknown>;

    if (log.action === 'CREATE') {
      const name = typeof j.customerName === 'string' ? j.customerName.trim() : '';
      const nick = typeof j.nickname === 'string' ? j.nickname.trim() : '';
      const phone = typeof j.customerPhone === 'string' ? j.customerPhone.trim() : '';
      const st = typeof j.status === 'string' ? statusLabelKo(j.status) : '';
      const head = name
        ? `「${name}${nick ? `(${nick})` : ''}」고객을 새로 등록했습니다.`
        : '신규 건을 등록했습니다.';
      const stPart = st ? ` 초기 상태는 「${st}」입니다.` : '';
      const phPart = phone ? ` 연락처: ${phone}.` : ' 연락처는 비어 있습니다.';
      const inqPart =
        typeof j.inquiryId === 'string' && j.inquiryId.trim() ? ' 특정 접수에 연결해 등록했습니다.' : '';
      const pref =
        typeof j.preferredMoveInCleaningDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(j.preferredMoveInCleaningDate)
          ? ` 입주청소 희망일: ${formatDateCompactWithWeekday(j.preferredMoveInCleaningDate)}.`
          : '';
      return `${head}${stPart}${phPart}${inqPart}${pref}`;
    }

    if (log.action === 'INQUIRY_LINK' && typeof j.from !== 'undefined') {
      const to = j.to === null || j.to === undefined || j.to === '' ? null : String(j.to);
      const from =
        j.from === null || j.from === undefined || j.from === '' ? null : String(j.from);
      if (!from && to) return `접수와 연결했습니다.`;
      if (from && !to) return '접수 연결을 해제했습니다.';
      if (from && to) return '연결된 접수를 다른 접수로 바꿨습니다.';
      return '접수 연결을 변경했습니다.';
    }

    if (log.action === 'STATUS' && typeof j.from === 'string' && typeof j.to === 'string') {
      return `상태를 「${statusLabelKo(j.from)}」에서 「${statusLabelKo(j.to)}」(으)로 바꿨습니다.`;
    }

    if (log.action === 'CUSTOMER_NAME' && typeof j.from === 'string' && typeof j.to === 'string') {
      return `고객명을 「${j.from}」에서 「${j.to}」(으)로 바꿨습니다.`;
    }

    if (log.action === 'NICKNAME') {
      const from = typeof j.from === 'string' && j.from.trim() ? j.from.trim() : null;
      const to = typeof j.to === 'string' && j.to.trim() ? j.to.trim() : null;
      if (from && to) return `닉네임을 「${from}」에서 「${to}」(으)로 바꿨습니다.`;
      if (!from && to) return `닉네임을 「${to}」(으)로 설정했습니다.`;
      if (from && !to) return '닉네임을 비웠습니다.';
      return '닉네임을 업데이트했습니다.';
    }

    if (
      log.action === 'CUSTOMER_PHONE' &&
      typeof j.from === 'string' &&
      typeof j.to === 'string'
    ) {
      return `연락처를 「${j.from}」에서 「${j.to}」(으)로 바꿨습니다.`;
    }

    if (log.action === 'DEFER') {
      const n = typeof j.deferCount === 'number' ? j.deferCount : Number(j.deferCount);
      const note = typeof j.note === 'string' && j.note.trim() ? j.note.trim() : '';
      const head = Number.isFinite(n) ? `부재·재연락 누적을 ${n}회차로 올렸습니다.` : '부재·재연락 누적을 올렸습니다.';
      return note ? `${head} 메모: ${note}` : head;
    }

    if (log.action === 'GOLD_DB' && typeof j.goldDb === 'boolean') {
      return j.goldDb
        ? '골드DB로 표시했습니다. (고급 DB 전까지 집중 관리)'
        : '골드DB 표시를 해제했습니다.';
    }

    if (log.action === 'PREFERRED_MOVE_IN_CLEANING_DATE') {
      const from =
        typeof j.from === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(j.from)
          ? formatDateCompactWithWeekday(j.from)
          : j.from === null || j.from === ''
            ? null
            : String(j.from);
      const to =
        typeof j.to === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(j.to)
          ? formatDateCompactWithWeekday(j.to)
          : j.to === null || j.to === ''
            ? null
            : String(j.to);
      if (!from && to) return `입주청소 희망일을 「${to}」로 설정했습니다.`;
      if (from && !to) return `입주청소 희망일(「${from}」)을 비웠습니다.`;
      if (from && to) return `입주청소 희망일을 「${from}」에서 「${to}」(으)로 바꿨습니다.`;
      return '입주청소 희망일을 변경했습니다.';
    }

    if (log.action === 'LINK_ORDERFORM' && typeof j.orderFormId === 'string') {
      return '(과거 기능) 발주서와 연결해 처리 완료로 바꾼 기록입니다.';
    }
  } catch {
    /* fall through */
  }

  return d.length > 200 ? `${d.slice(0, 200)}…` : d;
}

function statusToneClass(status: OrderFollowupStatus): string {
  return status === 'FULFILLED'
    ? 'bg-emerald-50 text-emerald-900 border border-emerald-200'
    : status === 'RESERVED'
      ? 'bg-blue-50 text-blue-900 border border-blue-200'
      : status === 'REQUESTED'
        ? 'bg-sky-50 text-sky-950 border border-sky-200'
        : status === 'CHAT'
          ? 'bg-violet-600 text-white border border-violet-700'
        : status === 'CONSULT_DONE'
          ? 'bg-teal-600 text-white border border-teal-700'
        : status === 'ON_HOLD'
          ? 'bg-amber-50 text-amber-950 border border-amber-200'
          : status === 'DEPOSIT_PENDING'
            ? 'bg-orange-50 text-orange-900 border border-orange-200'
            : 'bg-gray-100 text-gray-800 border border-gray-200';
}

/** 칸이 좁아져도 줄바꿈하지 않고 칸 폭 안에서 줄어든다(글자는 말줄임) */
const STATUS_BADGE_BASE =
  'inline-flex max-w-full min-w-0 items-center whitespace-nowrap rounded-md px-1.5 py-0.5 text-fluid-2xs font-semibold leading-tight tabular-nums';

function StatusBadge({ status }: { status: OrderFollowupStatus }) {
  return (
    <span className={`${STATUS_BADGE_BASE} ${statusToneClass(status)}`}>
      <FollowupStatusIcon status={status} />
      <span className="min-w-0 truncate">{ORDER_FOLLOWUP_STATUS_LABEL[status]}</span>
    </span>
  );
}

/**
 * 메모가 있을 때만 상호작용 — PC hover 로 짧은 팝오버 미리보기, 클릭(또는 모바일 탭) 시 전체 모달을 연다.
 * 메모가 없으면 기존 `StatusBadge` 그대로 렌더한다.
 */
function StatusBadgeWithMemo({
  row,
  onOpenMemo,
}: {
  row: OrderFollowupItem;
  onOpenMemo: (row: OrderFollowupItem) => void;
}) {
  const memo = row.memo?.trim();
  if (!memo) {
    return <StatusBadge status={row.status} />;
  }
  const preview = memo.length > 140 ? `${memo.slice(0, 140)}…` : memo;
  return (
    <span className="relative group inline-flex max-w-full min-w-0">
      <button
        type="button"
        onClick={() => onOpenMemo(row)}
        aria-label={`${ORDER_FOLLOWUP_STATUS_LABEL[row.status]} · 메모 보기`}
        title="메모 보기"
        className={`${STATUS_BADGE_BASE} ${statusToneClass(
          row.status
        )} cursor-pointer pr-1.5 ring-offset-1 hover:brightness-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-gray-400`}
      >
        <FollowupStatusIcon status={row.status} />
        <span className="min-w-0 truncate">{ORDER_FOLLOWUP_STATUS_LABEL[row.status]}</span>
        <svg
          className="ml-0.5 h-3 w-3 opacity-70"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
        >
          <path d="M4 5h16v11H7l-3 3V5z" />
        </svg>
      </button>
      <span
        role="tooltip"
        className="pointer-events-none absolute right-0 left-auto top-full z-30 mt-1 hidden w-64 max-w-[min(18rem,80vw)] whitespace-pre-wrap break-all rounded-md border border-gray-200 bg-white px-3 py-2 text-left text-[12px] leading-5 text-gray-700 shadow-lg lg:group-hover:block"
      >
        <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-gray-400">
          메모
        </span>
        {preview}
      </span>
    </span>
  );
}

function FollowupMemoCell({
  row,
  onOpenMemo,
}: {
  row: OrderFollowupItem;
  onOpenMemo: (row: OrderFollowupItem) => void;
}) {
  const memo = row.memo?.trim();
  if (!memo) {
    return <span className="text-slate-300">—</span>;
  }
  const short = memo.length > 56 ? `${memo.slice(0, 56)}…` : memo;
  return (
    <CrmHoverTextPreview text={memo} label="메모 · 숨고 요청·견적">
      <button
        type="button"
        onClick={() => onOpenMemo(row)}
        className="mx-auto block max-w-full truncate text-[12px] text-slate-700 hover:text-sky-800"
        title="클릭하면 전체 메모"
      >
        {short}
      </button>
    </CrmHoverTextPreview>
  );
}

export function AdminOrderFormFollowupPanel({
  token,
  linkedInquiryId = null,
  onClearLinkedInquiry,
}: {
  token: string;
  /** URL `inquiryId` — 목록을 해당 접수에 연결된 부재현황만으로 제한 */
  linkedInquiryId?: string | null;
  onClearLinkedInquiry?: () => void;
}) {
  const [searchParams] = useSearchParams();
  const [listIntakeOpen, setListIntakeOpen] = useState(false);
  const [duplicatesOpen, setDuplicatesOpen] = useState(false);
  const { role: staffRole } = useAdminStaffSession();
  const [items, setItems] = useState<OrderFollowupItem[]>([]);
  const [loading, setLoading] = useState(true);
  const { preserveScroll, scrollToTop } = useStaffAppScrollPreserve();
  const [error, setError] = useState<string | null>(null);
  const operatingCompanies = useOperatingCompanies(token);
  const [filterOperatingCompanyId, setFilterOperatingCompanyId] = useRememberedState(
    'followup.filterOperatingCompanyId',
    '',
    KEEP,
  );
  /** 기본 브랜드가 아닌 브랜드만 색 꼬리표를 단다 */
  const brandMarkById = useMemo(() => {
    const extra = operatingCompanies.filter((oc) => !(oc.isPrimary ?? oc.isDefault));
    return new Map<string, BrandMark>(
      extra.map((oc, idx) => [oc.id, { name: oc.name, tone: BRAND_TONES[idx % BRAND_TONES.length]! }] as const),
    );
  }, [operatingCompanies]);
  const showBrand = operatingCompanies.length > 1;
  const [filterGoldDbOnly, setFilterGoldDbOnly] = useRememberedState('followup.filterGoldDbOnly', false, KEEP);
  /** 같은 브랜드로 이미 예약 확정된 고객(기본 숨김)을 보일지 */
  const [showBooked, setShowBooked] = useRememberedState('followup.showBooked', false, KEEP);
  const [hiddenBookedCount, setHiddenBookedCount] = useState(0);
  const [filterStatus, setFilterStatus] = useRememberedState<OrderFollowupStatus | ''>('followup.filterStatus', '', KEEP);
  const [filterCustomerName, setFilterCustomerName] = useRememberedState('followup.filterCustomerName', '', KEEP);
  const [listDateBasis, setListDateBasis] = useRememberedState<FollowupListDateBasis>('followup.listDateBasis', 'createdAt', KEEP);
  /** 기본 '오늘' — 당일 후속 위주 조회(전체·월 스캔 부담 완화). */
  const [datePreset, setDatePreset] = useRememberedState<OrderFollowupDatePreset>('followup.datePreset', 'today', KEEP);
  const [dateMonthKey, setDateMonthKey] = useRememberedState('followup.dateMonthKey', () => kstTodayYmd().slice(0, 7), KEEP);
  const [dateDayKey, setDateDayKey] = useRememberedState('followup.dateDayKey', () => kstTodayYmd(), KEEP);
  const [opsRange, setOpsRange] = useState<{
    fromYmd: string;
    toYmd: string;
    kstHour: number;
  } | null>(null);

  useEffect(() => {
    const from = searchParams.get('fromYmd')?.trim();
    const to = searchParams.get('toYmd')?.trim();
    const kh = searchParams.get('kstHour');
    const hour = kh != null ? parseInt(kh, 10) : NaN;
    const st = searchParams.get('status')?.trim();
    if (from && to && Number.isFinite(hour) && hour >= 0 && hour <= 23 && searchParams.get('opsDrill') === '1') {
      setOpsRange({ fromYmd: from, toYmd: to, kstHour: hour });
      if (st === 'ABSENT' || st === 'ON_HOLD' || st === 'RESERVED') {
        setFilterStatus(st);
      }
    } else {
      setOpsRange(null);
    }
  }, [searchParams]);

  const listFilterKey = useMemo(
    () =>
      JSON.stringify({
        filterGoldDbOnly,
        showBooked,
        filterOperatingCompanyId,
        filterStatus,
        filterCustomerName: filterCustomerName.trim(),
        listDateBasis,
        datePreset,
        dateMonthKey,
        dateDayKey,
        linkedInquiryId: linkedInquiryId?.trim() ?? '',
        opsRange,
      }),
    [
      filterGoldDbOnly,
      showBooked,
      filterOperatingCompanyId,
      filterStatus,
      filterCustomerName,
      listDateBasis,
      datePreset,
      dateMonthKey,
      dateDayKey,
      linkedInquiryId,
      opsRange,
    ]
  );

  const {
    listPage,
    listPageSize,
    total,
    setTotal,
    handleListPageChange,
    handleListPageSizeChange,
  } = usePaginatedListQuery(listFilterKey);

  const [logFor, setLogFor] = useState<OrderFollowupItem | null>(null);
  const [logs, setLogs] = useState<OrderFollowupLogItem[]>([]);
  const [logsLoading, setLogsLoading] = useState(false);

  const [edit, setEdit] = useState<OrderFollowupItem | null>(null);
  const [editName, setEditName] = useState('');
  const [editNickname, setEditNickname] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editStatus, setEditStatus] = useState<OrderFollowupStatus>('ABSENT');
  const [editMemo, setEditMemo] = useState('');
  const [editNext, setEditNext] = useState('');
  const [editPreferredYmd, setEditPreferredYmd] = useState('');
  const [editIntakeExtras, setEditIntakeExtras] = useState<FollowupIntakeExtrasForm>(() =>
    emptyFollowupIntakeExtrasForm(),
  );
  const [editGoldDb, setEditGoldDb] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [connectInqQ, setConnectInqQ] = useState('');
  const [connectInqQuery, setConnectInqQuery] = useState('');
  const [connectInqRows, setConnectInqRows] = useState<
    Array<{
      id: string;
      inquiryNumber: string | null;
      customerName: string;
      customerPhone: string;
      status: string;
    }>
  >([]);
  const [connectInqLoading, setConnectInqLoading] = useState(false);
  const connectInqDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [deferTarget, setDeferTarget] = useState<OrderFollowupItem | null>(null);
  const [deferNote, setDeferNote] = useState('');
  const [deferSaving, setDeferSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<OrderFollowupItem | null>(null);
  const [memoView, setMemoView] = useState<OrderFollowupItem | null>(null);
  const [editDetailTab, setEditDetailTab] = useState<'followupMemo' | 'callNotes'>('followupMemo');
  const [memoViewTab, setMemoViewTab] = useState<'followupMemo' | 'callNotes'>('followupMemo');
  const editOpenIdRef = useRef<string | null>(null);
  const memoViewOpenIdRef = useRef<string | null>(null);

  const itemsLengthRef = useRef(items.length);
  itemsLengthRef.current = items.length;

  const listQueryKey = useMemo(
    () => `${listFilterKey}\0${listPage}\0${listPageSize}`,
    [listFilterKey, listPage, listPageSize]
  );
  const prevListQueryKeyRef = useRef<string | null>(null);

  /**
   * 목록 재조회.
   * - 기본: 로딩 스피너로 테이블을 갈아끼움(필터·초기 로드).
   * - silent: 테이블 유지(편집/부재+1/삭제 후) — 스크롤 위치가 맨 위로 튀는 현상 방지.
   */
  const load = useCallback(
    async (opts?: { status?: OrderFollowupStatus | ''; silent?: boolean }) => {
      const silent = opts?.silent === true;
      if (!silent) {
        beginListRefresh({
          showLoading: true,
          itemCount: itemsLengthRef.current,
          setLoading,
          preserveScroll,
        });
      } else if (itemsLengthRef.current > 0) {
        preserveScroll();
      }
      setError(null);
      const useStatus =
        opts !== undefined && 'status' in opts
          ? opts.status === ''
            ? undefined
            : opts.status
          : filterStatus || undefined;
      try {
        const r = await listOrderFollowups(token, {
          status: useStatus,
          customerName: filterCustomerName.trim() || undefined,
          goldDbOnly: filterGoldDbOnly || undefined,
          includeBooked: showBooked || undefined,
          suspectFirst: true,
          operatingCompanyId: filterOperatingCompanyId || undefined,
          ...(linkedInquiryId?.trim() ? { inquiryId: linkedInquiryId.trim() } : {}),
          ...(opsRange
            ? {
                fromYmd: opsRange.fromYmd,
                toYmd: opsRange.toYmd,
                kstHour: opsRange.kstHour,
                opsDrill: true,
              }
            : datePreset !== 'all'
              ? listDateBasis === 'preferredMoveIn'
                ? {
                    preferredDatePreset: datePreset,
                    ...(datePreset === 'month' ? { preferredMonth: dateMonthKey } : {}),
                    ...(datePreset === 'day' ? { preferredDay: dateDayKey } : {}),
                  }
                : {
                    datePreset,
                    ...(datePreset === 'month' ? { month: dateMonthKey } : {}),
                    ...(datePreset === 'day' ? { day: dateDayKey } : {}),
                  }
              : {}),
          limit: listPageSize,
          offset: (listPage - 1) * listPageSize,
        });
        setItems(r.items);
        setTotal(typeof r.total === 'number' ? r.total : r.items.length);
        setHiddenBookedCount(typeof r.hiddenBookedCount === 'number' ? r.hiddenBookedCount : 0);
      } catch (e) {
        setError(e instanceof Error ? e.message : '목록을 불러오지 못했습니다.');
        setItems([]);
        setTotal(0);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [
      token,
      filterGoldDbOnly,
      showBooked,
      filterOperatingCompanyId,
      filterStatus,
      filterCustomerName,
      datePreset,
      dateMonthKey,
      dateDayKey,
      linkedInquiryId,
      listDateBasis,
      listPage,
      listPageSize,
      opsRange,
      setTotal,
      preserveScroll,
    ]
  );

  /** 필터·페이지 변경 시에만 맨 위로 — 저장 등 silent 재조회 후 load 재생성으로 스크롤이 튀지 않게 한다. */
  useEffect(() => {
    const prev = prevListQueryKeyRef.current;
    prevListQueryKeyRef.current = listQueryKey;
    if (prev !== null && prev !== listQueryKey) {
      scrollToTop();
    }
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- listQueryKey·token만 구독(AdminInquiriesPage와 동일)
  }, [token, listQueryKey]);

  /** 예전에 다른 상태로 필터를 둔 경우 — 이 화면에서는 부재·보류만 (대시보드 drill-down 예외) */
  useEffect(() => {
    if (opsRange && filterStatus === 'RESERVED') return;
    if (
      filterStatus !== '' &&
      filterStatus !== 'REQUESTED' &&
      filterStatus !== 'ABSENT' &&
      filterStatus !== 'ON_HOLD' &&
      filterStatus !== 'CHAT' &&
      filterStatus !== 'CONSULT_DONE'
    ) {
      setFilterStatus('');
    }
  }, [filterStatus, opsRange]);

  useEffect(() => {
    if (!logFor) {
      setLogs([]);
      return;
    }
    setLogsLoading(true);
    listOrderFollowupLogs(token, logFor.id)
      .then((r) => setLogs(r.items))
      .catch(() => setLogs([]))
      .finally(() => setLogsLoading(false));
  }, [token, logFor]);

  /* 편집·삭제로 items가 바뀌면 모달의 메모도 최신 행으로 맞춘다 */
  useEffect(() => {
    if (!memoView) return;
    const fresh = items.find((it) => it.id === memoView.id);
    if (!fresh) {
      setMemoView(null);
      return;
    }
    if (fresh !== memoView) setMemoView(fresh);
  }, [items, memoView]);

  useEffect(() => {
    if (!memoView) {
      memoViewOpenIdRef.current = null;
      setMemoViewTab('followupMemo');
      return;
    }
    if (memoViewOpenIdRef.current !== memoView.id) {
      memoViewOpenIdRef.current = memoView.id;
      setMemoViewTab('followupMemo');
    }
  }, [memoView]);

  useEffect(() => {
    if (!edit) {
      editOpenIdRef.current = null;
      setEditDetailTab('followupMemo');
      return;
    }
    if (editOpenIdRef.current !== edit.id) {
      editOpenIdRef.current = edit.id;
      setEditDetailTab('followupMemo');
    }
    setEditName(edit.customerName);
    setEditNickname(edit.nickname ?? '');
    setEditPhone(edit.customerPhone ?? '');
    setEditStatus(edit.status);
    setEditMemo(edit.memo ?? '');
    setEditNext(toLocalDatetimeValue(edit.nextContactAt));
    setEditPreferredYmd(edit.preferredMoveInCleaningDate?.trim() ?? '');
    setEditIntakeExtras(followupIntakeExtrasFormFromItem(edit));
    setEditGoldDb(edit.goldDb ?? false);
    /** 편집 열자마자 자동 검색 요청을 보내면 입력·드롭다운 체감이 끊겨 보여 수동 검색으로 변경 */
    setConnectInqQ('');
    setConnectInqQuery('');
    setConnectInqRows([]);
  }, [edit]);

  useEffect(() => {
    if (!edit || edit.inquiry || edit.status === 'FULFILLED') {
      setConnectInqRows([]);
      setConnectInqLoading(false);
      return;
    }
    const q = connectInqQuery.trim();
    if (q.length < 2) {
      setConnectInqRows([]);
      setConnectInqLoading(false);
      return;
    }
    let cancelled = false;
    setConnectInqLoading(true);
    if (connectInqDebounceRef.current) clearTimeout(connectInqDebounceRef.current);
    connectInqDebounceRef.current = setTimeout(() => {
      connectInqDebounceRef.current = null;
      void getInquiries(token, { search: q, datePreset: 'all', limit: 15 })
        .then((res: { items: Array<Record<string, unknown>> }) => {
          if (cancelled) return;
          setConnectInqRows(
            res.items.map((it) => ({
              id: String(it.id),
              inquiryNumber: (it.inquiryNumber as string | null | undefined) ?? null,
              customerName: String(it.customerName ?? ''),
              customerPhone: String(it.customerPhone ?? ''),
              status: String(it.status ?? ''),
            }))
          );
        })
        .catch(() => {
          if (!cancelled) setConnectInqRows([]);
        })
        .finally(() => {
          if (!cancelled) setConnectInqLoading(false);
        });
    }, 350);
    return () => {
      cancelled = true;
      if (connectInqDebounceRef.current) {
        clearTimeout(connectInqDebounceRef.current);
        connectInqDebounceRef.current = null;
      }
    };
  }, [edit, connectInqQuery, token]);

  const saveEdit = async () => {
    if (!edit) return;
    const nextName = editName.trim();
    if (!nextName) {
      alert('고객명은 비워둘 수 없습니다.');
      return;
    }
    const pyeongErr = validateFollowupIntakeExtrasPyeong(editIntakeExtras.pyeong);
    if (pyeongErr) {
      alert(pyeongErr);
      return;
    }
    setSavingEdit(true);
    try {
      await patchOrderFollowup(token, edit.id, {
        customerName: nextName,
        nickname: editNickname.trim() || null,
        customerPhone: editPhone.trim(),
        status: editStatus,
        memo: editMemo.trim() || null,
        nextContactAt: fromLocalDatetimeValue(editNext),
        preferredMoveInCleaningDate: editPreferredYmd.trim() || null,
        goldDb: editGoldDb,
        ...buildFollowupIntakeExtrasPayload(editIntakeExtras),
      });
      preserveScroll();
      setEdit(null);
      await load({ silent: true });
    } catch (e) {
      alert(e instanceof Error ? e.message : '저장에 실패했습니다.');
    } finally {
      setSavingEdit(false);
    }
  };

  const confirmDefer = async () => {
    if (!deferTarget) return;
    setDeferSaving(true);
    try {
      await deferOrderFollowup(token, deferTarget.id, deferNote.trim());
      preserveScroll();
      setDeferTarget(null);
      setDeferNote('');
      await load({ silent: true });
    } catch (e) {
      alert(e instanceof Error ? e.message : '처리에 실패했습니다.');
    } finally {
      setDeferSaving(false);
    }
  };

  const closeDeleteModal = () => setDeleteTarget(null);

  const confirmDelete = async (password: string) => {
    if (!deleteTarget) return;
    await deleteOrderFollowup(token, deleteTarget.id, password);
    preserveScroll();
    if (edit?.id === deleteTarget.id) setEdit(null);
    setLogFor((prev) => (prev?.id === deleteTarget.id ? null : prev));
    setDeleteTarget(null);
    await load({ silent: true });
  };

  const filterChips = useMemo(
    () =>
      [
        { value: '' as const, label: '전체' },
        // CRM 「처리 구분」과 같은 순서
        { value: 'ABSENT' as const, label: ORDER_FOLLOWUP_STATUS_LABEL.ABSENT },
        { value: 'ON_HOLD' as const, label: ORDER_FOLLOWUP_STATUS_LABEL.ON_HOLD },
        { value: 'REQUESTED' as const, label: ORDER_FOLLOWUP_STATUS_LABEL.REQUESTED },
        { value: 'CHAT' as const, label: `💬 ${ORDER_FOLLOWUP_STATUS_LABEL.CHAT}` },
        { value: 'CONSULT_DONE' as const, label: `✓ ${ORDER_FOLLOWUP_STATUS_LABEL.CONSULT_DONE}` },
      ] as const,
    []
  );

  /**
   * 부재·보류 편집에서 고르는 상태 — CRM 「처리 구분」과 같은 항목·순서.
   * 예약금 대기·입금 완료는 발주서를 발급하는 과정에서 저절로 바뀌므로 고르는 목록에서 뺐다
   * (이미 그 상태인 건은 지금 상태로만 보여 준다).
   */
  const editStatusOptions = useMemo(() => {
    const base = (['ABSENT', 'ON_HOLD', 'REQUESTED', 'CHAT', 'CONSULT_DONE'] as const satisfies readonly OrderFollowupStatus[]).map((value) => ({
      value: value as OrderFollowupStatus,
      label: ORDER_FOLLOWUP_STATUS_LABEL[value],
    }));
    const cur = edit?.status;
    if (cur && cur !== 'FULFILLED' && !base.some((o) => o.value === cur)) {
      return [{ value: cur, label: ORDER_FOLLOWUP_STATUS_LABEL[cur] }, ...base];
    }
    return base;
  }, [edit?.status]);

  const unlinkInquiryFromEdit = async () => {
    if (!edit) return;
    setSavingEdit(true);
    try {
      const r = await patchOrderFollowup(token, edit.id, { inquiryId: null });
      setEdit(r.item);
      await load({ silent: true });
    } catch (e) {
      alert(e instanceof Error ? e.message : '연결 해제에 실패했습니다.');
    } finally {
      setSavingEdit(false);
    }
  };

  const connectInquiryToFollowup = async (inquiryId: string) => {
    if (!edit) return;
    setSavingEdit(true);
    try {
      const r = await patchOrderFollowup(token, edit.id, { inquiryId });
      setEdit(r.item);
      await load({ silent: true });
    } catch (e) {
      alert(e instanceof Error ? e.message : '접수 연결에 실패했습니다.');
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <div className="min-w-0 space-y-5">
      <PageTitleWithFavorite label="부재·보류">
        <h1 className="text-xl font-semibold text-slate-900">부재·보류</h1>
      </PageTitleWithFavorite>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-fluid-sm text-red-700">{error}</div>
      )}

      {opsRange ? (
        <p className="rounded-lg border border-indigo-100 bg-indigo-50/70 px-3 py-2 text-fluid-xs text-indigo-900">
          대시보드 시간대 필터:{' '}
          {opsDrillBannerLabel({
            fromYmd: opsRange.fromYmd,
            toYmd: opsRange.toYmd,
            kstHour: String(opsRange.kstHour),
            label: filterStatus ? ORDER_FOLLOWUP_STATUS_LABEL[filterStatus] : '부재현황',
          })}
        </p>
      ) : null}

      {linkedInquiryId?.trim() ? (
        <div className="flex flex-col gap-2 rounded-lg border border-blue-200 bg-blue-50/90 px-3 py-2.5 text-fluid-sm text-blue-950 sm:flex-row sm:items-center sm:justify-between">
          <p className="min-w-0">
            <span className="font-medium">접수 연결 모드</span>
            <span className="text-blue-900/90">
              {' '}
              — 목록은 이 접수에 연결된 부재·보류 부재현황만 보입니다.
            </span>
          </p>
          {onClearLinkedInquiry ? (
            <button
              type="button"
              onClick={onClearLinkedInquiry}
              className="shrink-0 self-start rounded-md border border-blue-300 bg-white px-2.5 py-1.5 text-fluid-2xs font-medium text-blue-900 hover:bg-blue-50 sm:self-auto"
            >
              필터 해제
            </button>
          ) : null}
        </div>
      ) : null}

      <section className="rounded-2xl border border-slate-200/60 bg-white shadow-sm overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-slate-100 bg-slate-50/60 px-4 py-3.5">
          <div className="flex flex-col gap-2 min-w-0 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-2 sm:gap-y-2">
            <div className="inline-flex shrink-0 rounded-xl border border-slate-200 overflow-hidden text-fluid-sm bg-white p-0.5 shadow-sm">
              <button
                type="button"
                onClick={() => setListDateBasis('createdAt')}
                className={`rounded-lg px-3 py-1.5 font-semibold transition-all duration-150 ${
                  listDateBasis === 'createdAt'
                    ? 'bg-slate-800 text-white shadow-sm'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-800'
                }`}
              >
                등록일
              </button>
              <button
                type="button"
                onClick={() => setListDateBasis('preferredMoveIn')}
                className={`rounded-lg px-3 py-1.5 font-semibold transition-all duration-150 ${
                  listDateBasis === 'preferredMoveIn'
                    ? 'bg-slate-800 text-white shadow-sm'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-800'
                }`}
              >
                희망일
              </button>
            </div>
            <span className="text-fluid-2xs font-semibold text-slate-500 shrink-0">
              {listDateBasis === 'createdAt' ? '등록일 범위' : '희망일 범위'}
            </span>
            <div className="inline-flex min-w-0 flex-wrap items-center gap-2">
              <div className="inline-flex shrink-0 rounded-xl border border-slate-200 overflow-hidden text-fluid-sm bg-white p-0.5 shadow-sm">
                <button
                  type="button"
                  onClick={() => setDatePreset('today')}
                  className={`rounded-lg px-3 py-1.5 font-semibold transition-all duration-150 ${
                    datePreset === 'today' ? 'bg-slate-800 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-800'
                  }`}
                >
                  오늘
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDatePreset('all');
                    setFilterGoldDbOnly(false);
                  }}
                  className={`rounded-lg px-3 py-1.5 font-semibold transition-all duration-150 ${
                    datePreset === 'all' ? 'bg-slate-800 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-800'
                  }`}
                >
                  전체
                </button>
                <button
                  type="button"
                  onClick={() => setDatePreset('month')}
                  className={`rounded-lg px-3 py-1.5 font-semibold transition-all duration-150 ${
                    datePreset === 'month' ? 'bg-slate-800 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-800'
                  }`}
                >
                  월별
                </button>
                <button
                  type="button"
                  onClick={() => setDatePreset('day')}
                  className={`rounded-lg px-3 py-1.5 font-semibold transition-all duration-150 ${
                    datePreset === 'day' ? 'bg-slate-800 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-800'
                  }`}
                >
                  일별
                </button>
              </div>
              <button
                type="button"
                onClick={() => setListIntakeOpen(true)}
                className="inline-flex min-h-[36px] shrink-0 items-center justify-center rounded-xl border border-sky-200 bg-sky-50/50 px-3.5 py-1.5 text-fluid-2xs sm:text-fluid-xs font-semibold text-sky-800 hover:bg-sky-100/60 hover:scale-[1.03] active:scale-[0.97] transition-all duration-150 shadow-sm"
                title="일반 워크플로우(부재/보류/입금)로 신규 등록 · 서비스접수와 동일"
              >
                일반 등록
              </button>
              {staffRole === 'ADMIN' ? (
                <button
                  type="button"
                  onClick={() => setDuplicatesOpen(true)}
                  className="inline-flex min-h-[36px] shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-fluid-2xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50 sm:text-fluid-xs"
                  title="이름·닉네임이나 번호가 같은 부재·보류를 찾아 한 줄로 합칩니다 (관리자)"
                >
                  중복 의심
                </button>
              ) : null}
              {datePreset === 'month' && (
                <YearMonthSelect
                  value={dateMonthKey}
                  onChange={setDateMonthKey}
                  idPrefix="followup-reg-month"
                  className="items-center"
                />
              )}
              {datePreset === 'day' && (
                <YmdSelect
                  value={dateDayKey}
                  onChange={setDateDayKey}
                  idPrefix="followup-reg-day"
                  className="items-center"
                />
              )}
            </div>
            <div className="flex min-w-0 flex-wrap items-center gap-2 sm:ml-auto">
              <ListPaginationBar
                mode="summary"
                page={listPage}
                pageSize={listPageSize}
                total={total}
                onPageChange={handleListPageChange}
                onPageSizeChange={handleListPageSizeChange}
              />
              <HelpTooltip className="shrink-0" text={FOLLOWUP_PANEL_HELP} />
            </div>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <div className="flex items-center gap-2 min-w-0 w-full sm:w-auto sm:min-w-[220px]">
                <input
                  type="text"
                  value={filterCustomerName}
                  onChange={(e) => setFilterCustomerName(e.target.value)}
                  placeholder="고객명 검색"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-fluid-2xs sm:text-fluid-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-300"
                />
                {filterCustomerName.trim() ? (
                  <button
                    type="button"
                    onClick={() => setFilterCustomerName('')}
                    className="shrink-0 rounded-xl border border-slate-200 bg-white px-3 py-2 text-fluid-2xs text-slate-600 hover:bg-slate-50 hover:scale-[1.03] active:scale-[0.97] transition-all"
                  >
                    초기화
                  </button>
                ) : null}
              </div>
              {showBrand ? (
                <label className="flex shrink-0 items-center gap-1.5 text-[12px] sm:text-fluid-2xs font-semibold text-slate-500 sm:ml-auto">
                  브랜드
                  <select
                    value={filterOperatingCompanyId}
                    onChange={(e) => setFilterOperatingCompanyId(e.target.value)}
                    className={`rounded-full border px-2.5 py-1 text-[12px] sm:text-fluid-2xs font-semibold focus:outline-none focus:ring-2 focus:ring-slate-900/10 ${
                      filterOperatingCompanyId
                        ? 'border-slate-800 bg-slate-900 text-white'
                        : 'border-slate-200 bg-white text-slate-700'
                    }`}
                  >
                    <option value="">전체</option>
                    {operatingCompanies.map((oc) => (
                      <option key={oc.id} value={oc.id}>
                        {oc.name}
                        {!oc.isActive ? ' (비활성)' : ''}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              <button
                type="button"
                onClick={() => setFilterGoldDbOnly((v) => !v)}
                className={`shrink-0 rounded-full border px-3 py-1 text-[12px] sm:text-fluid-2xs font-semibold touch-manipulation ${showBrand ? '' : 'sm:ml-auto'} transition-all duration-150 hover:scale-[1.03] active:scale-[0.97] ${
                  filterGoldDbOnly
                    ? 'border-amber-500 bg-amber-50 text-amber-800 ring-1 ring-amber-200/50'
                    : 'border-amber-200 bg-white text-amber-700 hover:bg-amber-50 hover:border-amber-300'
                }`}
              >
                골드DB만
              </button>
              <button
                type="button"
                onClick={() => setShowBooked((v) => !v)}
                title={showBooked ? '같은 브랜드로 이미 예약 확정된 고객도 보이는 중' : '같은 브랜드로 이미 예약 확정된 고객은 숨겨요 (누르면 보임)'}
                className={`shrink-0 rounded-full border px-3 py-1 text-[12px] sm:text-fluid-2xs font-semibold touch-manipulation transition-all duration-150 hover:scale-[1.03] active:scale-[0.97] ${
                  showBooked
                    ? 'border-rose-400 bg-rose-50 text-rose-800 ring-1 ring-rose-200/50'
                    : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50'
                }`}
              >
                {showBooked ? '예약 고객 보는 중' : '예약 고객 숨김'}
                {!showBooked && hiddenBookedCount > 0 ? (
                  <span className="ml-1 rounded-full bg-rose-100 px-1.5 text-[10px] font-bold text-rose-700">{hiddenBookedCount}</span>
                ) : null}
              </button>
              {filterChips.map((c) => (
                <button
                  key={String(c.value)}
                  type="button"
                  onClick={() => {
                    const next = c.value === filterStatus && c.value !== '' ? '' : c.value;
                    setFilterStatus(next);
                    if (next === '') setFilterGoldDbOnly(false);
                  }}
                  className={`rounded-full border px-3 py-1 text-[12px] sm:text-fluid-2xs font-semibold touch-manipulation transition-all duration-150 hover:scale-[1.03] active:scale-[0.97] ${
                    (c.value === '' && filterStatus === '') || c.value === filterStatus
                      ? 'border-slate-800 bg-slate-900 text-white'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:border-slate-300'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {shouldShowListBlockingLoading(loading, items.length) ? (
          <div className="p-10 text-center text-fluid-sm text-gray-500">불러오는 중…</div>
        ) : items.length === 0 ? (
          <div className="p-10 text-center text-fluid-sm text-gray-500">
            {filterGoldDbOnly
              ? '골드DB 건이 없습니다.'
              : linkedInquiryId?.trim()
                ? '이 접수에 연결된 부재현황이 없습니다.'
                : listDateBasis === 'preferredMoveIn' && datePreset !== 'all'
                  ? '선택한 희망일 범위에 맞는 건이 없습니다. 희망일이 비어 있는 행은 이 조회에서 제외됩니다.'
                  : '등록된 건이 없습니다.'}
          </div>
        ) : (
          <>
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full min-w-[760px] border-collapse text-fluid-xs text-center table-fixed">
                {showBrand ? (
                  <colgroup>
                    <col style={{ width: '13%' }} />
                    <col style={{ width: '7%' }} />
                    <col style={{ width: '11%' }} />
                    <col style={{ width: '8%' }} />
                    <col style={{ width: '5%' }} />
                    <col style={{ width: '7%' }} />
                    <col style={{ width: '8%' }} />
                    <col style={{ width: '8%' }} />
                    <col style={{ width: '19%' }} />
                    <col style={{ width: '14%' }} />
                  </colgroup>
                ) : (
                  <colgroup>
                    <col style={{ width: '12%' }} />
                    <col style={{ width: '11%' }} />
                    <col style={{ width: '9%' }} />
                    <col style={{ width: '6%' }} />
                    <col style={{ width: '9%' }} />
                    <col style={{ width: '10%' }} />
                    <col style={{ width: '10%' }} />
                    <col style={{ width: '18%' }} />
                    <col style={{ width: '15%' }} />
                  </colgroup>
                )}
                <thead>
                  <tr className="border-b border-slate-200/60 bg-slate-50/80">
                    <th className="py-2.5 px-2 font-semibold text-slate-500">고객</th>
                    {showBrand ? <th className="py-2.5 px-1 font-semibold text-slate-500">브랜드</th> : null}
                    <th className="py-2.5 px-2 font-semibold text-slate-500">연락처</th>
                    <th className="py-2.5 px-2 font-semibold text-slate-500">상태</th>
                    <th className="py-2.5 px-2 font-semibold text-slate-500">부재</th>
                    <th className="py-2.5 px-2 font-semibold text-slate-500">담당</th>
                    <th className="py-2.5 px-2 font-semibold text-slate-500">등록일</th>
                    <th className="py-2.5 px-2 font-semibold text-slate-500">희망일</th>
                    <th className="py-2.5 px-2 font-semibold text-slate-500">메모</th>
                    <th className="py-2.5 px-2 font-semibold text-slate-500">작업</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((row) => (
                    <tr
                      key={row.id}
                      className={`border-b border-slate-100/80 transition-colors ${
                        row.goldDb
                          ? 'bg-amber-50/40 hover:bg-amber-100/30 border-l-[4px] border-l-amber-500'
                          : 'hover:bg-slate-50/80'
                      }`}
                    >
                      <td className="py-2.5 px-2 font-medium text-slate-900 truncate max-w-[10rem]">
                        <span className="font-semibold">{row.customerName}</span>
                        {row.nickname?.trim() ? (
                          <>
                            <span className="mx-1 text-[12px] font-normal text-slate-400" aria-hidden>
                              ·
                            </span>
                            <span className="text-[12px] font-normal text-slate-500">
                              {row.nickname}
                            </span>
                          </>
                        ) : null}
                        {summarizeFollowupIntakeExtras(row) ? (
                          <p
                            className="mt-0.5 text-[11px] font-normal text-slate-500 truncate"
                            title={summarizeFollowupIntakeExtras(row)}
                          >
                            {summarizeFollowupIntakeExtras(row)}
                          </p>
                        ) : null}
                      </td>
                      {showBrand ? (
                        <td className="py-2.5 px-1">
                          <BrandTag mark={row.operatingCompanyId ? brandMarkById.get(row.operatingCompanyId) : null} />
                        </td>
                      ) : null}
                      <td className="py-2.5 px-2 tabular-nums text-slate-800 font-medium">
                        <span className="block">{displayPhone(row.customerPhone)}</span>
                        <SafePhoneExpiryBadge
                          phones={[row.customerPhone, row.customerPhone2]}
                          createdAt={row.createdAt}
                          className="mt-0.5"
                        />
                        <FollowupBookingNote booking={row.booking} className="mt-0.5" />
                        <OtherBrandsNote otherBrands={row.otherBrands} className="mt-0.5" />
                      </td>
                      <td className="py-2.5 px-2">
                        <StatusBadgeWithMemo row={row} onOpenMemo={setMemoView} />
                      </td>
                      <td className="py-2.5 px-2 tabular-nums text-slate-800 font-medium">{row.deferCount}</td>
                      <td className="py-2.5 px-2 text-slate-700 truncate max-w-[6rem] font-medium">
                        {row.handledBy?.name ?? '—'}
                      </td>
                      <td className="py-2.5 px-2 text-slate-500 text-[12px] tabular-nums truncate" title={formatDateCompactWithWeekday(row.createdAt)}>
                        {formatDateCompactWithWeekday(row.createdAt)}
                      </td>
                      <td className="py-2.5 px-2 text-slate-500 text-[12px] tabular-nums truncate" title={
                        row.preferredMoveInCleaningDate
                          ? formatDateCompactWithWeekday(row.preferredMoveInCleaningDate)
                          : ''
                      }
                      >
                        {row.preferredMoveInCleaningDate
                          ? formatDateCompactWithWeekday(row.preferredMoveInCleaningDate)
                          : '—'}
                      </td>
                      <td className="py-2.5 px-2 max-w-0">
                        <FollowupMemoCell row={row} onOpenMemo={setMemoView} />
                      </td>
                      <td className="py-2.5 px-2">
                        <div className="flex flex-wrap justify-center gap-1 [&>button]:inline-flex [&>button]:items-center [&>button]:rounded-lg [&>button]:border [&>button]:border-slate-200 [&>button]:bg-white [&>button]:px-2.5 [&>button]:py-1 [&>button]:text-fluid-2xs [&>button]:font-semibold [&>button]:leading-tight [&>button]:shadow-sm [&>button]:transition-all [&>button]:duration-150 hover:[&>button]:scale-[1.03] active:[&>button]:scale-[0.97] hover:[&>button]:bg-slate-50 hover:[&>button]:border-slate-300">
                          <Link
                            to="/admin/inquiries/order-issue"
                            className="inline-flex rounded-lg border border-emerald-100 bg-emerald-50/40 px-2.5 py-1 text-fluid-2xs font-semibold text-emerald-700 hover:scale-[1.03] active:scale-[0.97] transition-all duration-150 shadow-sm hover:bg-emerald-100/60 hover:border-emerald-200"
                          >
                            발주서
                          </Link>
                          <button
                            type="button"
                            onClick={() => setEdit(row)}
                            className="!text-slate-700"
                          >
                            편집
                          </button>
                          <button
                            type="button"
                            onClick={() => setLogFor(row)}
                            className="!text-slate-700"
                          >
                            로그
                          </button>
                          {row.status !== 'FULFILLED' ? (
                            <button
                              type="button"
                              onClick={() => setDeferTarget(row)}
                              className="!text-amber-700 !bg-amber-50/40 !border-amber-100"
                            >
                              부재+1
                            </button>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(row)}
                            className="!text-red-600 !bg-red-50/30 !border-red-100"
                          >
                            삭제
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-col gap-2 p-2 lg:hidden">
              {items.map((row) => (
                <div
                  key={row.id}
                  className={`rounded-xl border p-2.5 shadow-sm overflow-hidden max-lg:transition-none lg:shadow-md lg:transition-all ${
                    row.goldDb
                      ? 'border-amber-400 bg-amber-50/35 border-l-[3px] border-l-amber-500'
                      : 'border-slate-200/60 bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5 min-w-0">
                    <div className="min-w-0 flex-1">
                      <p className="text-fluid-xs font-semibold text-slate-900 truncate leading-tight">
                        {showBrand && row.operatingCompanyId ? (
                          <BrandTag mark={brandMarkById.get(row.operatingCompanyId)} className="mr-1 max-w-[5.5rem]" />
                        ) : null}
                        <span>{row.customerName}</span>
                        {row.nickname?.trim() ? (
                          <>
                            <span className="mx-0.5 text-[11px] font-normal text-slate-400" aria-hidden>
                              ·
                            </span>
                            <span className="text-[11px] font-normal text-slate-500">{row.nickname}</span>
                          </>
                        ) : null}
                        <span className="ml-1.5 text-[11px] font-normal tabular-nums text-slate-500">
                          {displayPhone(row.customerPhone)}
                        </span>
                        <SafePhoneExpiryBadge
                          phones={[row.customerPhone, row.customerPhone2]}
                          createdAt={row.createdAt}
                          className="ml-1.5 align-middle"
                        />
                        <FollowupBookingNote booking={row.booking} className="ml-1.5 align-middle" />
                        <OtherBrandsNote otherBrands={row.otherBrands} className="ml-1.5 align-middle" />
                      </p>
                    </div>
                    {(row.customerPhone ?? '').replace(/\D/g, '').length >= 8 &&
                    !isSafePhoneCallBlocked(row.customerPhone, row.createdAt) ? (
                      <a
                        href={`tel:${(row.customerPhone ?? '').replace(/\D/g, '')}`}
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex min-h-8 shrink-0 items-center rounded-lg bg-blue-600 px-2.5 text-fluid-2xs font-semibold text-white hover:bg-blue-700"
                        aria-label={`${row.customerName} 전화 걸기`}
                      >
                        전화
                      </a>
                    ) : null}
                    <div className="shrink-0 scale-[0.92] origin-right">
                      <StatusBadgeWithMemo row={row} onOpenMemo={setMemoView} />
                    </div>
                  </div>
                  <p className="mt-1 text-[11px] leading-snug text-slate-500">
                    <span className="font-medium tabular-nums">부재 {row.deferCount}회</span>
                    <span className="text-slate-300"> · </span>
                    <span>담당 {row.handledBy?.name ?? '—'}</span>
                    <span className="text-slate-300"> · </span>
                    <span className="tabular-nums">등록 {formatDateCompactWithWeekday(row.createdAt)}</span>
                    <span className="text-slate-300"> · </span>
                    <span className="text-slate-700">
                      희망{' '}
                      {row.preferredMoveInCleaningDate
                        ? formatDateCompactWithWeekday(row.preferredMoveInCleaningDate)
                        : '—'}
                    </span>
                  </p>
                  {summarizeFollowupIntakeExtras(row) ? (
                    <p
                      className="mt-0.5 text-[11px] leading-snug text-slate-600 truncate"
                      title={summarizeFollowupIntakeExtras(row)}
                    >
                      {summarizeFollowupIntakeExtras(row)}
                    </p>
                  ) : null}
                  {row.memo?.trim() ? (
                    <div className="mt-1">
                      <FollowupMemoCell row={row} onOpenMemo={setMemoView} />
                    </div>
                  ) : null}
                  <div className="mt-1.5 flex flex-wrap gap-1 border-t border-slate-100/80 pt-1.5 [&>button]:inline-flex [&>button]:items-center [&>button]:rounded-md [&>button]:border [&>button]:border-slate-200 [&>button]:bg-white [&>button]:px-2 [&>button]:py-0.5 [&>button]:text-[11px] [&>button]:font-semibold [&>button]:leading-tight [&>button]:shadow-sm">
                    <Link
                      to="/admin/inquiries/order-issue"
                      className="inline-flex items-center rounded-md border border-emerald-100 bg-emerald-50/40 px-2 py-0.5 text-[11px] font-semibold leading-tight text-emerald-700"
                    >
                      발주서
                    </Link>
                    <button type="button" onClick={() => setEdit(row)} className="!text-slate-700">
                      편집
                    </button>
                    <button type="button" onClick={() => setLogFor(row)} className="!text-slate-700">
                      로그
                    </button>
                    {row.status !== 'FULFILLED' ? (
                      <button
                        type="button"
                        onClick={() => setDeferTarget(row)}
                        className="!text-amber-700 !bg-amber-50/40 !border-amber-100"
                      >
                        부재+1
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(row)}
                      className="ml-auto !text-red-600 !bg-red-50/30 !border-red-100"
                    >
                      삭제
                    </button>
                  </div>
                </div>
              ))}
            </div>
            {!shouldShowListBlockingLoading(loading, items.length) && total > 0 ? (
              <div className="border-t border-gray-200 bg-gray-50 px-4 py-3">
                <ListPaginationBar
                  mode="nav"
                  page={listPage}
                  pageSize={listPageSize}
                  total={total}
                  onPageChange={handleListPageChange}
                  onPageSizeChange={handleListPageSizeChange}
                />
              </div>
            ) : null}
          </>
        )}
      </section>

      {duplicatesOpen ? (
        <FollowupDuplicatesDialog
          token={token}
          brands={operatingCompanies.map((oc) => ({ id: oc.id, name: oc.name }))}
          initialBrandId={filterOperatingCompanyId || undefined}
          onClose={() => setDuplicatesOpen(false)}
          onMerged={() => void load({ silent: true })}
        />
      ) : null}

      {logFor &&
        createPortal(
          <div
            className="fixed inset-0 z-[220] flex items-end justify-center bg-black/45 p-0 sm:items-center sm:p-4"
            role="dialog"
            aria-modal
            aria-labelledby="followup-log-title"
          >
            <div className="absolute inset-0" aria-hidden onClick={() => setLogFor(null)} />
            <div className="relative flex max-h-[min(88dvh,560px)] w-full max-w-lg flex-col rounded-t-2xl bg-white shadow-xl sm:rounded-2xl border border-gray-200">
              <ModalCloseButton onClick={() => setLogFor(null)} />
              <div className="shrink-0 border-b border-gray-100 px-4 pb-2 pt-4 pr-12">
                <h2 id="followup-log-title" className="text-fluid-base font-semibold text-gray-900">
                  활동 로그
                </h2>
                <p className="text-fluid-2xs text-gray-500 mt-0.5 truncate">
                  {logFor.customerName}
                  {logFor.customerPhone.trim() ? ` · ${logFor.customerPhone}` : ''}
                </p>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-4 py-3">
                {logsLoading ? (
                  <p className="text-fluid-sm text-gray-500">불러오는 중…</p>
                ) : logs.length === 0 ? (
                  <p className="text-fluid-sm text-gray-500">로그가 없습니다.</p>
                ) : (
                  <ul className="space-y-2">
                    {logs.map((log) => (
                      <li
                        key={log.id}
                        className="rounded-lg border border-gray-100 bg-gray-50/80 px-3 py-2 text-left"
                      >
                        <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                          <span className="text-[12px] font-semibold text-gray-800">
                            {actionLabelKo(log.action)}
                          </span>
                          <time className="text-[11px] tabular-nums text-gray-500">
                            {formatDateTimeCompactWithWeekday(log.createdAt)}
                          </time>
                        </div>
                        <p className="text-[12px] text-gray-600 mt-0.5">
                          {log.actor.name} · {roleLabelKo(log.actor.role)} · {log.actor.email}
                        </p>
                        <p className="text-[12px] text-gray-700 mt-1 whitespace-pre-wrap break-words leading-relaxed">
                          {logDetailDescription(log)}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}

      {edit &&
        createPortal(
          <div
            className="fixed inset-0 z-[220] flex items-end justify-center bg-black/45 p-0 sm:items-center sm:p-4"
            role="dialog"
            aria-modal
            aria-labelledby="followup-edit-title"
          >
            <div className="absolute inset-0" aria-hidden onClick={() => setEdit(null)} />
            <div className="relative flex max-h-[min(95dvh,720px)] w-full max-w-lg flex-col rounded-t-2xl bg-white shadow-xl sm:rounded-2xl border border-gray-200">
              <ModalCloseButton onClick={() => setEdit(null)} />
              <div className="shrink-0 border-b border-gray-100 px-4 pb-2 pt-4 pr-12 min-w-0">
                <h2
                  id="followup-edit-title"
                  className="text-fluid-base font-semibold text-gray-900 truncate tracking-tight"
                >
                  {edit.customerName.trim() || '고객명 없음'}
                  {edit.nickname?.trim() ? (
                    <span className="ml-1 text-fluid-sm font-normal text-gray-500">
                      ({edit.nickname})
                    </span>
                  ) : null}
                </h2>
                <p className="text-fluid-2xs text-gray-500 mt-0.5 truncate">
                  부재현황 편집
                  {edit.customerPhone.trim() ? (
                    <span className="tabular-nums"> · {edit.customerPhone}</span>
                  ) : null}
                </p>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-4 py-3 space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="min-w-0">
                    <label className="block text-fluid-2xs font-medium text-gray-500 mb-1">고객명</label>
                    <input
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="w-full rounded-lg border border-gray-200 px-3 py-2 text-fluid-sm text-gray-900 shadow-sm"
                      placeholder="홍길동"
                    />
                  </div>
                  <div className="min-w-0">
                    <label className="block text-fluid-2xs font-medium text-gray-500 mb-1">닉네임 (선택)</label>
                    <input
                      value={editNickname}
                      onChange={(e) => setEditNickname(e.target.value)}
                      className="w-full rounded-lg border border-gray-200 px-3 py-2 text-fluid-sm text-gray-900 shadow-sm"
                      placeholder="동명이인 구분용 별명"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-fluid-2xs font-medium text-gray-500 mb-1">연락처</label>
                  <input
                    type="tel"
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    className="w-full rounded-lg border border-gray-200 px-3 py-2 text-fluid-sm tabular-nums text-gray-900 shadow-sm"
                    inputMode="tel"
                    autoComplete="tel"
                    placeholder="숫자·하이픈"
                  />
                </div>
                <div>
                  <label className="block text-fluid-2xs font-medium text-gray-500 mb-1">상태</label>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as OrderFollowupStatus)}
                    disabled={edit.status === 'FULFILLED'}
                    className="w-full rounded-lg border border-gray-200 px-3 py-2 text-fluid-sm bg-white disabled:bg-gray-50"
                  >
                    {(edit.status === 'FULFILLED'
                      ? [
                          ...editStatusOptions,
                          {
                            value: 'FULFILLED' as const,
                            label: ORDER_FOLLOWUP_STATUS_LABEL.FULFILLED,
                          },
                        ]
                      : editStatusOptions
                    ).map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                  {edit.status !== 'FULFILLED' ? (
                    <p className="mt-1 text-fluid-2xs text-gray-500 leading-snug">
                      예약금 대기·입금 완료는 발주서를 발급하면 저절로 바뀌어요.
                    </p>
                  ) : null}
                </div>
                <div className="flex min-h-0 flex-col space-y-2">
                  <FollowupDetailTabBar tab={editDetailTab} onChange={setEditDetailTab} />
                  {editDetailTab === 'followupMemo' ? (
                    <div className="min-h-0 flex-1 flex flex-col">
                      <label className="block text-fluid-2xs font-medium text-gray-500 mb-1">
                        부재·보류 메모
                      </label>
                      <textarea
                        value={editMemo}
                        onChange={(e) => setEditMemo(e.target.value)}
                        rows={10}
                        className="min-h-[min(32vh,280px)] w-full resize-y rounded-lg border border-gray-200 px-2.5 py-2 text-[12px] leading-snug text-gray-900"
                      />
                    </div>
                  ) : (
                    <div className="min-h-[min(28vh,240px)]">
                      <p className="mb-2 text-fluid-2xs text-gray-500 leading-snug">
                        CRM에서 남긴 통화 메모입니다. 부재·보류 메모와 별도로 저장됩니다.
                      </p>
                      <FollowupCallNotesHistory
                        token={token}
                        phone={editPhone}
                        phone2={edit.customerPhone2}
                      />
                    </div>
                  )}
                </div>
                {!edit.inquiry && edit.status !== 'FULFILLED' ? (
                  <div className="rounded-lg border border-indigo-100 bg-indigo-50/70 px-3 py-2.5 space-y-2">
                    <p className="text-fluid-2xs font-medium text-indigo-950">접수 연결</p>
                    <p className="text-fluid-2xs text-gray-600">
                      접수 목록과 동일한 검색입니다. 두 글자 이상 입력 후 행에서 연결하세요. (권한 없는 접수는
                      서버에서 거절됩니다.)
                    </p>
                    <input
                      type="text"
                      value={connectInqQ}
                      onChange={(e) => setConnectInqQ(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key !== 'Enter') return;
                        e.preventDefault();
                        setConnectInqQuery(connectInqQ.trim());
                      }}
                      className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-fluid-sm text-gray-900 shadow-sm"
                      placeholder="고객명 검색"
                    />
                    <div className="flex items-center justify-end">
                      <button
                        type="button"
                        onClick={() => setConnectInqQuery(connectInqQ.trim())}
                        className="rounded-md border border-indigo-200 bg-white px-2.5 py-1 text-fluid-2xs font-medium text-indigo-900 hover:bg-indigo-50"
                      >
                        검색
                      </button>
                    </div>
                    {connectInqQuery.trim().length < 2 ? (
                      <p className="text-fluid-2xs text-gray-500">이름 두 글자 이상으로 검색합니다.</p>
                    ) : connectInqLoading ? (
                      <p className="text-fluid-2xs text-gray-500">검색 중…</p>
                    ) : connectInqRows.length === 0 ? (
                      <p className="text-fluid-2xs text-gray-500">검색 결과가 없습니다.</p>
                    ) : (
                      <ul className="max-h-40 space-y-1.5 overflow-y-auto overscroll-y-contain rounded-md border border-indigo-100 bg-white p-1.5">
                        {connectInqRows.map((row) => (
                          <li
                            key={row.id}
                            className="flex flex-col gap-1 rounded border border-gray-100 px-2 py-1.5 text-fluid-2xs sm:flex-row sm:items-center sm:justify-between"
                          >
                            <div className="min-w-0 text-center sm:text-left">
                              <span className="font-medium text-gray-900">
                                {INQUIRY_STATUS_LABEL[row.status] ?? row.status} ·{' '}
                                {row.inquiryNumber ?? '번호 없음'} — {row.customerName}
                              </span>
                              <span className="mt-0.5 block tabular-nums text-gray-600">{row.customerPhone || '—'}</span>
                            </div>
                            <button
                              type="button"
                              disabled={savingEdit}
                              onClick={() => void connectInquiryToFollowup(row.id)}
                              className="shrink-0 rounded-md bg-indigo-700 px-2 py-1 text-[12px] font-medium text-white hover:bg-indigo-800 disabled:opacity-40"
                            >
                              연결
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ) : null}
                {edit.inquiry ? (
                  <div className="rounded-lg border border-gray-200 bg-gray-50/90 px-3 py-2.5 space-y-2">
                    <p className="text-fluid-2xs font-medium text-gray-700">연결된 접수</p>
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        to={`/admin/inquiries?openInquiry=${encodeURIComponent(edit.inquiry.id)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-fluid-sm font-medium text-blue-700 underline underline-offset-2 hover:text-blue-900"
                      >
                        {edit.inquiry.inquiryNumber ?? '(번호 없음)'} · {edit.inquiry.customerName}
                      </Link>
                      <button
                        type="button"
                        disabled={savingEdit || edit.status === 'FULFILLED'}
                        onClick={() => void unlinkInquiryFromEdit()}
                        className="rounded-md border border-gray-300 bg-white px-2 py-1 text-fluid-2xs font-medium text-gray-800 hover:bg-gray-100 disabled:opacity-40"
                      >
                        연결 해제
                      </button>
                    </div>
                  </div>
                ) : null}
                <FollowupIntakeExtrasFields
                  compact
                  disabled={edit.status === 'FULFILLED' || savingEdit}
                  value={editIntakeExtras}
                  onChange={(patch) => setEditIntakeExtras((prev) => ({ ...prev, ...patch }))}
                />
                <div>
                  <label className="block text-fluid-2xs font-medium text-gray-500 mb-1">
                    입주청소 희망날짜 (선택)
                  </label>
                  <input
                    type="date"
                    value={editPreferredYmd}
                    onChange={(e) => setEditPreferredYmd(e.target.value)}
                    disabled={edit.status === 'FULFILLED'}
                    className="w-full max-w-[280px] rounded-lg border border-gray-200 px-3 py-2 text-fluid-sm tabular-nums bg-white disabled:bg-gray-50"
                  />
                  <p className="mt-1 text-fluid-3xs text-gray-500">
                    선택 시 목록 등록일 옆에 희망일이 표시됩니다.
                  </p>
                </div>
                <div>
                  <label className="block text-fluid-2xs font-medium text-gray-500 mb-1">다음 연락</label>
                  <input
                    type="datetime-local"
                    value={editNext}
                    onChange={(e) => setEditNext(e.target.value)}
                    className="w-full rounded-lg border border-gray-200 px-3 py-2 text-fluid-sm"
                  />
                </div>
                <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2.5">
                  <input
                    id="followup-gold-db"
                    type="checkbox"
                    checked={editGoldDb}
                    onChange={(e) => setEditGoldDb(e.target.checked)}
                    disabled={edit.status === 'FULFILLED'}
                    className="mt-0.5 rounded border-gray-300"
                  />
                  <div className="min-w-0 flex-1">
                    <label htmlFor="followup-gold-db" className="text-fluid-xs font-medium text-gray-900 cursor-pointer">
                      골드DB
                    </label>
                  </div>
                  <HelpTooltip
                    className="shrink-0"
                    text="고급 DB로 올릴 때까지 팀에서 더 촘촘히 챙길 고객으로 표시합니다. 켜면 목록에서 노란 배경으로 보입니다."
                  />
                </div>
              </div>
              <div className="shrink-0 border-t border-gray-100 bg-white px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px),var(--cbiseo-safe-area-bottom,0px))] sm:pb-3 rounded-b-none sm:rounded-b-2xl">
                <div className="flex items-center gap-2">
                  {(editPhone || edit.customerPhone || '').replace(/\D/g, '').length >= 8 ? (
                    <a
                      href={`tel:${(editPhone || edit.customerPhone || '').replace(/\D/g, '')}`}
                      className="inline-flex w-20 items-center justify-center rounded-lg bg-blue-600 py-2.5 text-fluid-sm font-medium text-white hover:bg-blue-700"
                      aria-label="고객에게 전화 걸기"
                    >
                      전화
                    </a>
                  ) : null}
                  <button
                    type="button"
                    disabled={savingEdit}
                    onClick={() => void saveEdit()}
                    className="flex-1 rounded-lg bg-gray-900 py-2.5 text-fluid-sm font-medium text-white hover:bg-gray-800 disabled:opacity-50"
                  >
                    저장
                  </button>
                  <button
                    type="button"
                    disabled={savingEdit}
                    onClick={() => setDeleteTarget(edit)}
                    className="w-24 rounded-lg border border-red-300 bg-red-50 py-2.5 text-fluid-sm font-medium text-red-700 hover:bg-red-100 disabled:opacity-50"
                  >
                    삭제
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {deferTarget &&
        createPortal(
          <div className="fixed inset-0 z-[220] flex items-center justify-center bg-black/45 p-4" role="dialog" aria-modal>
            <div className="absolute inset-0" aria-hidden onClick={() => setDeferTarget(null)} />
            <div className="relative w-full max-w-sm rounded-xl bg-white p-5 shadow-xl border border-gray-200">
              <h3 className="text-fluid-base font-semibold text-gray-900 mb-1">부재 누적</h3>
              <p className="text-fluid-2xs text-gray-600 mb-3">
                재연락 후에도 부재 등으로 이어질 때 횟수를 올립니다. (현재 {deferTarget.deferCount}회)
              </p>
              <label className="block text-fluid-2xs text-gray-500 mb-1">메모 (선택)</label>
              <textarea
                value={deferNote}
                onChange={(e) => setDeferNote(e.target.value)}
                rows={2}
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-fluid-sm mb-4"
                placeholder="통화 결과 등"
              />
              <div className="flex gap-2 justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setDeferTarget(null);
                    setDeferNote('');
                  }}
                  className="rounded-lg border border-gray-200 px-4 py-2 text-fluid-sm text-gray-700"
                >
                  취소
                </button>
                <button
                  type="button"
                  disabled={deferSaving}
                  onClick={() => void confirmDefer()}
                  className="rounded-lg bg-amber-600 px-4 py-2 text-fluid-sm font-medium text-white hover:bg-amber-700 disabled:opacity-50"
                >
                  {deferSaving ? '처리 중…' : '확인'}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
      {memoView &&
        createPortal(
          <div
            className="fixed inset-0 z-[230] flex items-end justify-center bg-black/45 p-0 sm:items-center sm:p-4"
            role="dialog"
            aria-modal
            aria-labelledby="followup-memo-title"
          >
            <div className="absolute inset-0" aria-hidden onClick={() => setMemoView(null)} />
            <div className="relative flex max-h-[min(92dvh,680px)] w-full max-w-lg min-w-0 flex-col overflow-hidden rounded-t-2xl bg-white shadow-xl sm:rounded-2xl border border-gray-200">
              <ModalCloseButton onClick={() => setMemoView(null)} />
              <div className="shrink-0 border-b border-gray-100 px-4 pb-2 pt-4 pr-12 min-w-0">
                <h2
                  id="followup-memo-title"
                  className="text-fluid-base font-semibold text-gray-900 truncate"
                >
                  메모 · {memoView.customerName || '고객명 없음'}
                  {memoView.nickname?.trim() ? (
                    <span className="ml-1 text-fluid-sm font-normal text-gray-500">
                      ({memoView.nickname})
                    </span>
                  ) : null}
                </h2>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-fluid-2xs text-gray-500">
                  <StatusBadge status={memoView.status} />
                  <span className="tabular-nums">
                    등록일 {formatDateCompactWithWeekday(memoView.createdAt)}
                  </span>
                  {memoView.preferredMoveInCleaningDate ? (
                    <span className="tabular-nums">
                      · 희망일 {formatDateCompactWithWeekday(memoView.preferredMoveInCleaningDate)}
                    </span>
                  ) : null}
                  {memoView.customerPhone.trim() ? (
                    <span className="tabular-nums">· {memoView.customerPhone}</span>
                  ) : null}
                </div>
                {summarizeFollowupIntakeExtras(memoView) ? (
                  <p
                    className="mt-1 text-fluid-2xs text-gray-600 leading-snug"
                    title={summarizeFollowupIntakeExtras(memoView)}
                  >
                    {summarizeFollowupIntakeExtras(memoView)}
                  </p>
                ) : null}
              </div>
              <div className="shrink-0 border-b border-gray-100 px-4 pb-2">
                <FollowupDetailTabBar tab={memoViewTab} onChange={setMemoViewTab} />
              </div>
              <div className="min-h-[min(36vh,300px)] min-w-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-y-contain px-4 py-3">
                {memoViewTab === 'followupMemo' ? (
                  memoView.memo?.trim() ? (
                    <p className="whitespace-pre-wrap break-words text-[12px] leading-snug text-gray-800">
                      {memoView.memo}
                    </p>
                  ) : (
                    <p className="text-fluid-2xs text-gray-500">부재·보류 메모가 비어 있습니다.</p>
                  )
                ) : (
                  <FollowupCallNotesHistory
                    token={token}
                    phone={memoView.customerPhone}
                    phone2={memoView.customerPhone2}
                  />
                )}
              </div>
              <div className="shrink-0 flex justify-end gap-2 border-t border-gray-100 bg-white px-4 py-3">
                <button
                  type="button"
                  onClick={() => {
                    setEdit(memoView);
                    setMemoView(null);
                  }}
                  className="rounded-lg border border-gray-200 bg-white px-4 py-2 text-fluid-sm font-medium text-gray-800 hover:bg-gray-50"
                >
                  편집
                </button>
                <button
                  type="button"
                  onClick={() => setMemoView(null)}
                  className="rounded-lg bg-gray-900 px-4 py-2 text-fluid-sm font-medium text-white hover:bg-gray-800"
                >
                  닫기
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
      <AdminListIntakeModal
        open={listIntakeOpen}
        token={token}
        editMode={false}
        editInquiryId={null}
        editSeed={null}
        onClose={() => setListIntakeOpen(false)}
        onCommitted={() => void load({ silent: true })}
      />
      <ConfirmPasswordModal
        open={Boolean(deleteTarget)}
        title={
          deleteTarget
            ? `부재현황 삭제: ${deleteTarget.customerName}`
            : '부재현황 삭제'
        }
        confirmLabel="삭제 확정"
        onClose={closeDeleteModal}
        onConfirm={confirmDelete}
      />
    </div>
  );
}

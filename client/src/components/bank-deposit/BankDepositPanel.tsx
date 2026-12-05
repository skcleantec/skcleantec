import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ListPaginationBar } from '../ui/ListPaginationBar';
import {
  INQUIRY_LIST_PAGE_SIZE_OPTIONS,
  parseInquiryListPageSize,
  parseListPage,
  type InquiryListPageSize,
} from '../../utils/listPagination';
import {
  deleteBankDeposit,
  fetchBankDepositSummary,
  ignoreBankDeposit,
  listBankDepositDevices,
  listBankDeposits,
  cancelBankDeposit,
  listUnparsedBankDeposits,
  uncancelBankDeposit,
  type BankDepositKind,
  type BankDepositStatus,
  resolveUnparsedBankDeposit,
  unlinkBankDeposit,
  type BankDepositUnparsedItem,
  type BankDepositCounts,
  type BankDepositItem,
  type BankDepositSummary,
} from '../../api/bankDeposits';
import { useBankDepositRealtime } from '../../hooks/useBankDepositRealtime';
import { useOperatingCompanies } from '../../hooks/useOperatingCompanies';
import { addDaysToKstYmd, kstTodayYmd } from '../../utils/dateFormat';
import { PageTitleWithFavorite } from '../layout/NavFavoritePageTitle';
import { Button } from '../ui/Button';
import { StatusChip, Tag } from '../ui/StatusChip';
import { toast } from '../ui/Toast';
import { BankDepositLinkDialog } from './BankDepositLinkDialog';
import { BankDepositManualDialog } from './BankDepositManualDialog';
import { BankDepositMuteDialog } from './BankDepositMuteDialog';
import { BankDepositSetupDialog } from './BankDepositSetupDialog';
import { notifyBankDepositNavBadgeRefresh } from './bankDepositNavBadge';
import {
  DEPOSIT_KIND_LABEL,
  DEPOSIT_STATUS_LABEL,
  DEPOSIT_STATUS_TONE,
  deviceSeen,
  lateArrivalText,
  phoneAlertText,
  kstDayLabel,
  kstTime,
  targetStatusLabel,
  won,
} from './bankDepositFormat';

type Filter = 'ALL' | 'REVIEW' | 'LINKED' | 'CANCELLED' | 'IGNORED';
type Range = 'day' | '7d' | '30d' | 'month';
type KindFilter = 'ALL' | BankDepositKind;

const RANGE_LABEL: Record<Range, string> = { day: '하루씩', '7d': '최근 7일', '30d': '최근 30일', month: '이번 달' };
const PREF_KEY = 'cbiseo.bankDeposit.filters.v1';

type Prefs = { range: Range; filter: Filter; brandId: string; kind: KindFilter };
const DEFAULT_PREFS: Prefs = { range: 'day', filter: 'ALL', brandId: '', kind: 'ALL' };

/** 마지막에 쓰던 필터를 이 브라우저에 기억한다. 못 읽으면 기본값. */
function readPrefs(): Prefs {
  try {
    const raw = localStorage.getItem(PREF_KEY);
    if (!raw) return DEFAULT_PREFS;
    const o = JSON.parse(raw) as Partial<Prefs>;
    return {
      range: o.range && o.range in RANGE_LABEL ? o.range : 'day',
      filter: ['ALL', 'REVIEW', 'LINKED', 'CANCELLED', 'IGNORED'].includes(String(o.filter)) ? (o.filter as Filter) : 'ALL',
      brandId: typeof o.brandId === 'string' ? o.brandId : '',
      kind: ['ALL', 'DEPOSIT', 'BALANCE', 'TOTAL', 'OTHER'].includes(String(o.kind)) ? (o.kind as KindFilter) : 'ALL',
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

function writePrefs(p: Prefs): void {
  try {
    localStorage.setItem(PREF_KEY, JSON.stringify(p));
  } catch {
    /* 기억하지 못해도 화면은 쓴다 */
  }
}

function rangeBounds(range: Range, day: string, today: string): { date?: string; from?: string; to?: string } {
  if (range === '7d') return { from: addDaysToKstYmd(today, -6), to: today };
  if (range === '30d') return { from: addDaysToKstYmd(today, -29), to: today };
  if (range === 'month') return { from: `${today.slice(0, 7)}-01`, to: today };
  return { date: day };
}

function ymdOf(iso: string): string {
  return new Date(iso).toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' }).slice(0, 10);
}

function isLinked(row: BankDepositItem): boolean {
  return row.status === 'AUTO_LINKED' || row.status === 'LINKED';
}

function LinkedCell({ row }: { row: BankDepositItem }) {
  if (row.status === 'CANCELLED') {
    const who = row.linked?.customerName?.trim();
    return (
      <span className="block min-w-0">
        <span className="block truncate text-fluid-xs font-semibold text-slate-700">{who || '예약 취소된 입금'}</span>
        <span className="block truncate text-fluid-2xs text-rose-700">{row.note?.trim() || '예약취소 · 환불 여부를 확인해 주세요'}</span>
      </span>
    );
  }
  if (!isLinked(row)) {
    if (row.status === 'IGNORED') return <span className="text-fluid-2xs text-slate-400">{row.note?.trim() || '연결하지 않음'}</span>;
    if (row.noOwner) {
      return (
        <span className="block text-fluid-2xs font-semibold text-rose-700">
          팀장 모두 「내 건 아니에요」 · 사무실에서 확인해 주세요
        </span>
      );
    }
    return (
      <span className="block text-fluid-2xs text-amber-800">
        누구 입금인지 골라 주세요
        {row.teamLeaderCount && row.teamLeaderCount > 0 && (row.teamDeclinedCount ?? 0) > 0 ? (
          <span className="ml-1 text-slate-500">
            · 팀장 {row.teamLeaderCount}명 중 {row.teamDeclinedCount}명이 내 건 아니라고 했어요
          </span>
        ) : null}
      </span>
    );
  }
  const kind = row.linkedKind ? DEPOSIT_KIND_LABEL[row.linkedKind] : '';
  const linked = row.linked ?? null;
  const target = linked?.target ?? (row.linkedFollowupId ? 'followup' : 'inquiry');
  const name = linked?.customerName?.trim() || (target === 'followup' ? '부재·보류 고객' : '접수 고객');
  const sub = [
    row.claimedByTeamLeaderName ? `${row.claimedByTeamLeaderName} 팀장 확인` : '',
    kind,
    linked?.preferredDate ? `청소 ${kstDayLabel(linked.preferredDate)}` : '',
    targetStatusLabel(target, linked?.status),
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <span className="block min-w-0">
      <span className="block truncate text-fluid-xs font-semibold text-slate-900">{name}</span>
      {sub ? <span className="block truncate text-fluid-2xs text-slate-500">{sub}</span> : null}
    </span>
  );
}

/** 담당 마케터와 배정된 팀장. 연결된 입금에만 나온다. */
function StaffCell({ row, inline = false }: { row: BankDepositItem; inline?: boolean }) {
  if (!isLinked(row) || !row.linked) return inline ? null : <span className="text-fluid-2xs text-slate-300">—</span>;
  const marketer = row.linked.marketerName?.trim() || '';
  const leaders = (row.linked.teamLeaderNames ?? []).map((x) => x.trim()).filter(Boolean);
  if (!marketer && leaders.length === 0) return inline ? null : <span className="text-fluid-2xs text-slate-300">—</span>;
  if (inline) {
    return (
      <span className="block truncate text-fluid-2xs text-slate-500">
        {[marketer ? `담당 ${marketer}` : '', leaders.length ? `팀장 ${leaders.join(', ')}` : ''].filter(Boolean).join(' · ')}
      </span>
    );
  }
  return (
    <span className="block min-w-0">
      <span className="block truncate text-fluid-xs text-slate-800">{marketer || '—'}</span>
      <span className="block truncate text-fluid-2xs text-slate-500">{leaders.length ? `팀장 ${leaders.join(', ')}` : '팀장 미배정'}</span>
    </span>
  );
}

function RowButtons({
  row,
  busy,
  canEdit,
  canDelete,
  deleteArmed,
  onFind,
  onIgnore,
  onMute,
  onUnlink,
  onArmDelete,
  onDelete,
  onCancel,
  onUncancel,
}: {
  row: BankDepositItem;
  busy: boolean;
  canEdit: boolean;
  canDelete: boolean;
  deleteArmed: boolean;
  onFind: () => void;
  onIgnore: () => void;
  /** 고정 입금처로 등록 (PG사·협력업체) */
  onMute: () => void;
  onUnlink: () => void;
  onArmDelete: (armed: boolean) => void;
  onDelete: () => void;
  onCancel: () => void;
  onUncancel: () => void;
}) {
  if (!canEdit) return null;
  if (deleteArmed) {
    return (
      <span className="flex items-center justify-end gap-1">
        <span className="mr-1 whitespace-nowrap text-fluid-2xs text-rose-700">되돌릴 수 없어요</span>
        <Button size="sm" variant="danger" onClick={onDelete} disabled={busy}>
          지우기
        </Button>
        <Button size="sm" variant="quiet" onClick={() => onArmDelete(false)} disabled={busy}>
          취소
        </Button>
      </span>
    );
  }
  const del = canDelete ? (
    <button
      type="button"
      onClick={() => onArmDelete(true)}
      disabled={busy}
      aria-label="이 입금 줄 지우기"
      title="이 입금 줄 지우기"
      className="inline-flex size-7 shrink-0 items-center justify-center rounded-[7px] text-slate-400 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-45"
    >
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-12M9 7V4h6v3" />
      </svg>
    </button>
  ) : null;
  if (row.status === 'CANCELLED') {
    return (
      <span className="flex justify-end gap-1">
        <Button size="sm" variant="quiet" onClick={onUncancel} disabled={busy}>
          취소 되돌리기
        </Button>
        {del}
      </span>
    );
  }
  const cancelBtn = (
    <Button size="sm" variant="quiet" onClick={onCancel} disabled={busy} title="입금은 됐지만 고객이 예약을 취소한 건으로 표시합니다">
      예약취소
    </Button>
  );
  if (row.status === 'NEEDS_REVIEW') {
    return (
      <span className="flex justify-end gap-1">
        <Button size="sm" variant="primary" onClick={onFind} disabled={busy}>
          고객 찾기
        </Button>
        <Button size="sm" variant="quiet" onClick={onIgnore} disabled={busy} title="청소와 상관없는 입금이면 목록에서 접어 둡니다">
          청소와 무관
        </Button>
        {cancelBtn}
        <button
          type="button"
          onClick={onMute}
          disabled={busy}
          title="PG사·협력업체처럼 늘 들어오는 입금자면 등록해 두세요. 다음부터 알림 없이 쌓입니다"
          className="inline-flex h-7 shrink-0 items-center whitespace-nowrap rounded-lg bg-blue-50 px-2.5 text-fluid-2xs font-semibold text-blue-700 hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-45"
        >
          고정 입금처
        </button>
        {del}
      </span>
    );
  }
  if (row.status === 'IGNORED') {
    return (
      <span className="flex justify-end gap-1">
        <Button size="sm" variant="quiet" onClick={onUnlink} disabled={busy}>
          되돌리기
        </Button>
        {del}
      </span>
    );
  }
  return (
    <span className="flex justify-end gap-1">
      <Button size="sm" onClick={onFind} disabled={busy}>
        바꾸기
      </Button>
      <Button size="sm" variant="quiet" onClick={onUnlink} disabled={busy}>
        연결 끊기
      </Button>
      {cancelBtn}
      {del}
    </span>
  );
}

/** 서비스접수 › 입금 확인 — 은행 입금 문자로 들어온 입금과 접수를 맞춰 본다. */
export function BankDepositPanel({ token }: { token: string }) {
  const brands = useOperatingCompanies(token);
  const brandOptions = useMemo(
    () => brands.filter((b) => b.isActive).map((b) => ({ id: b.id, name: b.displayName || b.name })),
    [brands],
  );
  const [date, setDateRaw] = useState(() => kstTodayYmd());
  const [prefs, setPrefs] = useState<Prefs>(() => readPrefs());
  const { range, filter, brandId: brandFilter, kind: kindFilter } = prefs;
  // 목록 30건씩 — 페이지·페이지당 건수는 주소에 남긴다(새로고침해도 그대로)
  const [searchParams, setSearchParams] = useSearchParams();
  const page = parseListPage(searchParams.get('page'));
  const pageSize = parseInquiryListPageSize(searchParams.get('pageSize'));
  const setPaging = (next: { page?: number; pageSize?: InquiryListPageSize }) =>
    setSearchParams(
      (prev) => {
        const sp = new URLSearchParams(prev);
        const p = next.page ?? page;
        const ps = next.pageSize ?? pageSize;
        if (p > 1) sp.set('page', String(p));
        else sp.delete('page');
        if (ps !== 30) sp.set('pageSize', String(ps));
        else sp.delete('pageSize');
        return sp;
      },
      { replace: true },
    );
  const [total, setTotal] = useState(0);
  /** 서버가 「연결됨 전체」 거르기와 정확한 건수(total)를 아는지 — 아는 서버면 연결됨 칸도 서버에서 거른다 */
  const serverHasTotal = useRef(false);
  const resetPage = () => {
    if (page !== 1) setPaging({ page: 1 });
  };
  const setDate = (ymd: string) => {
    resetPage();
    setDateRaw(ymd);
  };
  // 기간·칸·브랜드·종류를 바꾸면 1쪽부터
  const patchPrefs = (patch: Partial<Prefs>) => {
    resetPage();
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      writePrefs(next);
      return next;
    });
  };
  const setFilter = (f: Filter) => {
    patchPrefs({ filter: f });
  };
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<BankDepositItem[]>([]);
  const [counts, setCounts] = useState<BankDepositCounts>({ today: 0, autoLinked: 0, needsReview: 0, ignored: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [linkTarget, setLinkTarget] = useState<BankDepositItem | null>(null);
  const [setupOpen, setSetupOpen] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [muteTarget, setMuteTarget] = useState<BankDepositItem | null>(null);
  const [armedDeleteId, setArmedDeleteId] = useState<string | null>(null);
  /** 「확인 필요」 여러 건을 골라 한 번에 확인 처리(알림에서 빼기) */
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [summary, setSummary] = useState<BankDepositSummary | null>(null);
  const [freshIds, setFreshIds] = useState<Set<string>>(() => new Set());
  const [unparsed, setUnparsed] = useState<BankDepositUnparsedItem[]>([]);
  const [unparsedOpen, setUnparsedOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  // 고른 칸(확인 필요 등)도 서버에서 걸러 온다 — 화면에서만 거르면 앞 100건에 없으면 비어 보였음
  const viewKey = `${range}|${date}|${brandFilter}|${filter}|${kindFilter}|${page}|${pageSize}`;
  const dateRef = useRef(viewKey);
  dateRef.current = viewKey;

  const load = useCallback(
    async (opts?: { quiet?: boolean }) => {
      const ymd = dateRef.current;
      const [r0, d0, b0, f0, k0, p0, ps0] = ymd.split('|') as [Range, string, string, Filter, KindFilter, string, string];
      const pageNo = Math.max(1, Number(p0) || 1);
      const size = Math.max(1, Number(ps0) || 30);
      const serverStatus: BankDepositStatus | 'LINKED_ANY' | undefined =
        f0 === 'REVIEW'
          ? 'NEEDS_REVIEW'
          : f0 === 'IGNORED'
            ? 'IGNORED'
            : f0 === 'CANCELLED'
              ? 'CANCELLED'
              : f0 === 'LINKED' && serverHasTotal.current
                ? 'LINKED_ANY'
                : undefined;
      if (!opts?.quiet) setLoading(true);
      setError(null);
      try {
        const r = await listBankDeposits(token, {
          ...rangeBounds(r0, d0, kstTodayYmd()),
          ...(b0 ? { operatingCompanyId: b0 } : {}),
          ...(serverStatus ? { status: serverStatus } : {}),
          ...(k0 && k0 !== 'ALL' ? { kind: k0 } : {}),
          limit: size,
          offset: (pageNo - 1) * size,
        });
        if (dateRef.current !== ymd) return;
        setItems(r.items);
        setCounts(r.counts);
        if (typeof r.total === 'number') {
          serverHasTotal.current = true;
          setTotal(r.total);
        } else {
          // 예전 서버 — 칸별 숫자로 맞추고, 종류를 고른 경우엔 다음 쪽이 있을 만큼만
          const c = r.counts;
          const cancelled = c.cancelled ?? 0;
          const byFilter =
            f0 === 'REVIEW'
              ? c.needsReview
              : f0 === 'IGNORED'
                ? c.ignored
                : f0 === 'CANCELLED'
                  ? cancelled
                  : f0 === 'LINKED'
                    ? Math.max(0, c.today - c.needsReview - c.ignored - cancelled)
                    : c.today;
          const fallback = (pageNo - 1) * size + r.items.length + (r.items.length === size ? 1 : 0);
          setTotal(k0 && k0 !== 'ALL' ? fallback : byFilter);
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : '입금 내역을 불러오지 못했어요.');
      } finally {
        setLoading(false);
      }
    },
    [token],
  );
  const loadRef = useRef(load);
  loadRef.current = load;

  const loadStatus = useCallback(async () => {
    try {
      const s = await fetchBankDepositSummary(token);
      setSummary(s);
      if ((s.unparsedCount ?? 0) > 0) {
        const u = await listUnparsedBankDeposits(token);
        setUnparsed(u.items.filter((x) => !x.resolvedAt));
      } else {
        setUnparsed([]);
      }
    } catch {
      /* 요약이 없어도 목록은 쓴다 */
    }
    try {
      const d = await listBankDepositDevices(token);
      setIsAdmin(true);
      const active = d.items.filter((x) => x.isActive && !x.revokedAt);
      const last = active
        .map((x) => x.lastSeenAt)
        .filter((x): x is string => Boolean(x))
        .sort()
        .pop();
      setSummary((prev) => ({
        ...(prev ?? {}),
        needsReviewCount: prev?.needsReviewCount ?? 0,
        devices: { total: active.length, lastSeenAt: last ?? null },
      }));
    } catch {
      /* 관리자가 아니면 기기 목록을 볼 수 없다 */
    }
  }, [token]);

  useEffect(() => {
    void loadRef.current();
  }, [viewKey, token]);

  useEffect(() => {
    void loadStatus();
    const t = setInterval(() => {
      setNow(Date.now());
      void loadStatus();
    }, 60000);
    return () => clearInterval(t);
  }, [loadStatus]);

  useBankDepositRealtime(
    token,
    (p) => {
      if (range !== 'day' || date === kstTodayYmd()) {
        void loadRef.current({ quiet: true });
        if (p.event !== 'changed') setFreshIds((prev) => new Set(prev).add(p.id));
        setTimeout(() => {
          setFreshIds((prev) => {
            const next = new Set(prev);
            next.delete(p.id);
            return next;
          });
        }, 6000);
      }
      notifyBankDepositNavBadgeRefresh();
    },
    true,
  );

  const afterChange = async () => {
    await loadRef.current({ quiet: true });
    void loadStatus();
    notifyBankDepositNavBadgeRefresh();
  };

  /** 고른 「확인 필요」 입금을 한 번에 확인 처리 — 「청소와 무관」으로 접혀 메뉴 숫자에서 빠진다(되돌리기 가능) */
  const confirmPicked = async () => {
    const ids = [...picked];
    if (ids.length === 0) return;
    setBulkBusy(true);
    setError(null);
    let failed = 0;
    for (const id of ids) {
      try {
        await ignoreBankDeposit(token, id, '일괄 확인');
      } catch {
        failed += 1;
      }
    }
    setPicked(new Set());
    setBulkBusy(false);
    await afterChange();
    if (failed > 0) setError(`${ids.length}건 중 ${failed}건은 처리하지 못했어요. 다시 시도해 주세요.`);
  };

  const act = async (row: BankDepositItem, fn: () => Promise<unknown>) => {
    setBusyId(row.id);
    setError(null);
    try {
      await fn();
      await afterChange();
    } catch (e) {
      setError(e instanceof Error ? e.message : '처리하지 못했어요.');
    } finally {
      setBusyId(null);
    }
  };

  const cancelledCount = counts.cancelled ?? 0;
  const linkedCount = Math.max(0, counts.today - counts.needsReview - counts.ignored - cancelledCount);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((row) => {
      if (filter === 'REVIEW' && row.status !== 'NEEDS_REVIEW') return false;
      if (filter === 'LINKED' && !isLinked(row)) return false; // 예전 서버일 때만 의미 있음
      if (filter === 'IGNORED' && row.status !== 'IGNORED') return false;
      if (filter === 'CANCELLED' && row.status !== 'CANCELLED') return false;
      if (!q) return true;
      return (
        row.depositorName.toLowerCase().includes(q) ||
        (row.linked?.customerName ?? '').toLowerCase().includes(q) ||
        (row.linked?.marketerName ?? '').toLowerCase().includes(q) ||
        String(row.amountWon).includes(q.replace(/[^\d]/g, '') || '\u0000')
      );
    });
  }, [items, filter, query]);

  const today = kstTodayYmd();
  const device = summary?.devices ?? null;
  const seen = device && device.total > 0 ? deviceSeen(device.lastSeenAt, now) : null;
  // 서버 판단(12분 무신호 등)을 먼저 쓰고, 서버가 아무 말 없을 때만 화면의 20분 기준을 쓴다.
  const phoneAlert = seen ? (summary?.phoneAlert ?? null) : null;
  const phoneAlertCopy = phoneAlert ? phoneAlertText(phoneAlert.code) : null;
  const phoneBad = Boolean(phoneAlert && phoneAlertCopy && phoneAlert.level === 'error');
  const sum = shown.reduce((acc, row) => acc + (row.status === 'IGNORED' || row.status === 'CANCELLED' ? 0 : row.amountWon), 0);
  const brandName = (id: string | null) => (id ? brandOptions.find((b) => b.id === id)?.name ?? '' : '');
  const showBrand = brandOptions.length > 1;

  const pickable = shown.filter((row) => row.status === 'NEEDS_REVIEW');
  const pickedShown = pickable.filter((row) => picked.has(row.id));
  const allPicked = pickable.length > 0 && pickedShown.length === pickable.length;
  const togglePick = (id: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const toggleAll = () =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (allPicked) for (const row of pickable) next.delete(row.id);
      else for (const row of pickable) next.add(row.id);
      return next;
    });
  const checkboxClass = 'h-4 w-4 shrink-0 cursor-pointer accent-slate-900 disabled:cursor-default disabled:opacity-25';

  const FILTERS: Array<{ id: Filter; label: string; count: number }> = [
    { id: 'ALL', label: '전체', count: counts.today },
    { id: 'REVIEW', label: '확인 필요', count: counts.needsReview },
    { id: 'LINKED', label: '연결됨', count: linkedCount },
    { id: 'CANCELLED', label: '예약취소', count: cancelledCount },
    { id: 'IGNORED', label: '청소와 무관', count: counts.ignored },
  ];

  return (
    <div className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1">
          <PageTitleWithFavorite label="입금 확인">
            <h1 className="text-fluid-lg font-semibold text-slate-900">입금 확인</h1>
          </PageTitleWithFavorite>
          <p className="mt-1 text-fluid-xs text-slate-500">
            통장에 들어온 입금을 문자로 받아 접수와 맞춰 보여 줘요. 이름과 금액이 한 고객과 딱 맞으면 자동으로 잇고, 아니면 「확인 필요」로 남깁니다.
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {seen ? (
            <span
              className={`inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-fluid-2xs font-semibold ${
                seen.ok && !phoneBad ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-rose-200 bg-rose-50 text-rose-800'
              }`}
              title="입금 문자를 받는 폰이 마지막으로 서버와 연결된 때"
            >
              <span className={`size-1.5 rounded-full ${seen.ok && !phoneBad ? 'bg-emerald-500' : 'bg-rose-500'}`} aria-hidden />
              {phoneBad && phoneAlertCopy ? phoneAlertCopy.short : `폰 ${seen.ok ? '연결됨' : '연결 끊김'} · ${seen.text}`}
            </span>
          ) : null}
          <Button size="sm" onClick={() => setManualOpen(true)} title="문자로 들어오지 않은 입금을 직접 넣습니다">
            입금 직접 추가
          </Button>
          {isAdmin ? (
            <Button size="sm" onClick={() => setSetupOpen(true)}>
              폰·통장·알림 설정
            </Button>
          ) : null}
        </div>
      </div>

      {seen && !seen.ok && !phoneAlert ? (
        <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-fluid-xs leading-relaxed text-rose-900">
          입금 문자를 받는 폰이 {seen.text}부터 연결되지 않았어요. 그동안 들어온 입금은 여기에 안 보일 수 있습니다. 폰이 켜져 있는지, 앱이 실행 중인지 확인해 주세요.
        </p>
      ) : null}

      {phoneAlert && phoneAlertCopy ? (
        <div
          role={phoneAlert.level === 'error' ? 'alert' : 'status'}
          className={`rounded-xl border px-3 py-2 text-fluid-xs leading-relaxed ${
            phoneAlert.level === 'error'
              ? 'border-rose-200 bg-rose-50 text-rose-900'
              : 'border-amber-200 bg-amber-50 text-amber-900'
          }`}
        >
          <b className="font-bold">{phoneAlertCopy.title}</b>
          {phoneAlert.since ? ` (${deviceSeen(phoneAlert.since, now).text}부터)` : ''}
          <br />
          {phoneAlertCopy.body}
        </div>
      ) : null}

      {device && device.total === 0 ? (
        <div className="rounded-2xl border border-violet-200 bg-violet-50 px-4 py-3">
          <p className="text-fluid-sm font-bold text-violet-950">아직 연결된 폰이 없어요</p>
          <p className="mt-1 text-fluid-xs leading-relaxed text-violet-900">
            은행 입금 문자를 받는 폰에 「청소비서 입금 알림」 앱을 깔고 연결하면, 입금이 들어올 때마다 여기에 바로 나타납니다.
          </p>
          {isAdmin ? (
            <Button size="md" variant="primary" className="mt-2" onClick={() => setSetupOpen(true)}>
              폰 연결하기
            </Button>
          ) : (
            <p className="mt-1 text-fluid-2xs text-violet-800">연결은 관리자가 할 수 있어요.</p>
          )}
        </div>
      ) : null}

      {unparsed.length > 0 ? (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2">
          <div className="flex flex-wrap items-center gap-2">
            <p className="min-w-0 flex-1 text-fluid-xs leading-relaxed text-amber-950">
              <span className="font-bold">읽지 못한 입금 문자 {unparsed.length}건</span> · 모양이 달라서 금액이나 입금자를 읽지 못했어요. 내용을 보고 통장과 맞춰 주세요.
            </p>
            <Button size="sm" onClick={() => setUnparsedOpen((v) => !v)}>
              {unparsedOpen ? '접기' : '내용 보기'}
            </Button>
          </div>
          {unparsedOpen ? (
            <ul className="mt-2 space-y-1.5">
              {unparsed.map((u) => (
                <li key={u.id} className="flex items-start gap-2 rounded-lg border border-amber-200 bg-white px-3 py-2">
                  <span className="min-w-0 flex-1">
                    <span className="block text-fluid-2xs tabular-nums text-slate-500">
                      {kstDayLabel(new Date(u.receivedAt).toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' }).slice(0, 10))} {kstTime(u.receivedAt)}
                    </span>
                    <span className="mt-0.5 block whitespace-pre-wrap break-words text-fluid-xs text-slate-900">
                      {u.text ?? '잔액을 지우지 못해 내용을 저장하지 않았어요. 폰의 문자함에서 확인해 주세요.'}
                    </span>
                  </span>
                  <Button
                    size="sm"
                    variant="quiet"
                    onClick={() =>
                      void resolveUnparsedBankDeposit(token, u.id)
                        .then(() => loadStatus())
                        .catch((e) => setError(e instanceof Error ? e.message : '처리하지 못했어요.'))
                    }
                  >
                    확인함
                  </Button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      <div className="rounded-2xl border border-slate-200/60 bg-white shadow-sm">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-slate-100 px-4 py-3">
          <select
            value={range}
            onChange={(e) => patchPrefs({ range: e.target.value as Range })}
            aria-label="보는 기간"
            className="h-7 rounded-[7px] border border-[#dde3ea] bg-white px-1.5 text-fluid-xs font-semibold text-slate-900"
          >
            {(Object.keys(RANGE_LABEL) as Range[]).map((r) => (
              <option key={r} value={r}>
                {RANGE_LABEL[r]}
              </option>
            ))}
          </select>
          <div className={`items-center gap-1 ${range === 'day' ? 'flex' : 'hidden'}`}>
            <Button size="sm" icon aria-label="전날" onClick={() => setDate(addDaysToKstYmd(date, -1))}>
              ‹
            </Button>
            <label className="relative inline-flex h-7 items-center rounded-[7px] border border-[#dde3ea] px-2.5 text-fluid-xs font-semibold tabular-nums text-slate-900">
              {kstDayLabel(date)}
              {date === today ? <span className="ml-1 text-fluid-2xs font-medium text-slate-500">오늘</span> : null}
              <input
                type="date"
                value={date}
                max={today}
                onChange={(e) => e.target.value && setDate(e.target.value)}
                aria-label="날짜 고르기"
                className="absolute inset-0 cursor-pointer opacity-0"
              />
            </label>
            <Button size="sm" icon aria-label="다음 날" disabled={date >= today} onClick={() => setDate(addDaysToKstYmd(date, 1))}>
              ›
            </Button>
            {date !== today ? (
              <Button size="sm" variant="quiet" onClick={() => setDate(today)}>
                오늘로
              </Button>
            ) : null}
          </div>
          {/* 메뉴 숫자(최근 14일·모든 브랜드)와 지금 보는 기간이 달라 숫자가 안 줄어 보이던 문제 — 숨은 「확인 필요」로 바로 이동 */}
          {(summary?.needsReviewCount ?? 0) > counts.needsReview ? (
            <div className="flex w-full flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-fluid-xs text-amber-900">
              <span className="min-w-0 flex-1">
                최근 14일 안에 「확인 필요」 입금이 {summary?.needsReviewCount}건 있어요. 지금 보는 기간·브랜드에는 {counts.needsReview}건만 보여요.
              </span>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  setDate(today);
                  patchPrefs({ range: '30d', filter: 'REVIEW', brandId: '' });
                }}
              >
                확인 필요 모두 보기
              </Button>
            </div>
          ) : null}
          <div className="flex flex-wrap gap-1" role="tablist" aria-label="입금 구분">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                role="tab"
                aria-selected={filter === f.id}
                onClick={() => setFilter(f.id)}
                className={`inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-fluid-2xs font-semibold ${
                  filter === f.id
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : f.id === 'REVIEW' && f.count > 0
                      ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {f.label}
                <span className="tabular-nums">{f.count}</span>
              </button>
            ))}
          </div>
          <span className="ml-auto flex flex-wrap items-center gap-1.5">
            {showBrand ? (
              <select
                value={brandFilter}
                onChange={(e) => patchPrefs({ brandId: e.target.value })}
                aria-label="브랜드"
                className="h-7 rounded-[7px] border border-slate-300 bg-white px-1.5 text-fluid-xs text-slate-900"
              >
                <option value="">브랜드 전체</option>
                {brandOptions.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            ) : null}
            <select
              value={kindFilter}
              onChange={(e) => patchPrefs({ kind: e.target.value as KindFilter })}
              aria-label="입금 종류"
              className="h-7 rounded-[7px] border border-slate-300 bg-white px-1.5 text-fluid-xs text-slate-900"
            >
              <option value="ALL">종류 전체</option>
              <option value="DEPOSIT">계약금</option>
              <option value="BALANCE">잔금</option>
              <option value="TOTAL">총액</option>
              <option value="OTHER">기타</option>
            </select>
            {filter !== 'ALL' || kindFilter !== 'ALL' || brandFilter || range !== 'day' ? (
              <Button
                size="sm"
                variant="quiet"
                onClick={() => {
                  setPrefs(DEFAULT_PREFS);
                  writePrefs(DEFAULT_PREFS);
                  setDate(kstTodayYmd());
                }}
              >
                필터 처음으로
              </Button>
            ) : null}
          </span>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="입금자·고객·담당 이름, 금액"
            aria-label="목록에서 찾기"
            className="h-7 w-full rounded-[7px] border border-slate-300 px-2.5 text-fluid-xs text-slate-900 placeholder:text-slate-400 sm:w-48"
          />
        </div>

        {error ? <p className="border-b border-rose-100 bg-rose-50 px-4 py-2 text-fluid-xs text-rose-800">{error}</p> : null}

        {loading && items.length === 0 ? (
          <p className="px-4 py-10 text-center text-fluid-xs text-slate-500">불러오는 중이에요.</p>
        ) : shown.length === 0 ? (
          <p className="px-4 py-10 text-center text-fluid-xs leading-relaxed text-slate-500">
            {items.length === 0
              ? range !== 'day'
                ? '이 기간에 들어온 입금이 없어요.'
                : date === today
                  ? '오늘 들어온 입금이 아직 없어요. 입금 문자가 오면 바로 여기에 나타납니다.'
                  : '이날 들어온 입금이 없어요.'
              : '조건에 맞는 입금이 없어요.'}
          </p>
        ) : (
          <>
            <ListPaginationBar
              mode="summary"
              className="border-b border-slate-100 px-4 py-2"
              page={page}
              pageSize={pageSize}
              total={total}
              pageSizeOptions={INQUIRY_LIST_PAGE_SIZE_OPTIONS}
              onPageChange={(p) => setPaging({ page: p })}
              onPageSizeChange={(ps) => setPaging({ page: 1, pageSize: ps as InquiryListPageSize })}
            />
            {pickedShown.length > 0 ? (
              <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-900 px-4 py-2 text-fluid-xs text-white">
                <span className="font-semibold">{pickedShown.length}건 선택</span>
                <span className="text-white/70">확인하면 「청소와 무관」으로 접혀 메뉴 숫자에서 빠져요. 되돌리기 가능.</span>
                <span className="ml-auto flex gap-1.5">
                  <Button size="sm" variant="quiet" className="!text-white/80" disabled={bulkBusy} onClick={() => setPicked(new Set())}>
                    선택 풀기
                  </Button>
                  <Button size="sm" variant="secondary" disabled={bulkBusy} onClick={() => void confirmPicked()}>
                    {bulkBusy ? '처리 중' : `${pickedShown.length}건 확인`}
                  </Button>
                </span>
              </div>
            ) : null}
            {/* PC */}
            <div className="hidden lg:block">
              <table className="w-full table-fixed text-left">
                <thead>
                  <tr className="border-b border-slate-100 text-fluid-2xs font-semibold text-slate-500">
                    <th className="w-[132px] px-4 py-2">
                      <label className="inline-flex items-center gap-2">
                        <input
                          type="checkbox"
                          className={checkboxClass}
                          checked={allPicked}
                          disabled={pickable.length === 0}
                          onChange={toggleAll}
                          aria-label="확인 필요 전체 선택"
                          title={pickable.length === 0 ? '고를 「확인 필요」 입금이 없어요' : '보이는 「확인 필요」 입금 전체 선택'}
                        />
                        시각
                      </label>
                    </th>
                    <th className="w-[120px] px-2 py-2 text-right">금액</th>
                    <th className="w-[220px] px-4 py-2">입금자</th>
                    <th className="w-[104px] px-2 py-2">상태</th>
                    <th className="px-2 py-2">연결된 고객</th>
                    <th className="w-[150px] px-2 py-2">담당 · 팀장</th>
                    <th className="w-[290px] px-4 py-2" />
                  </tr>
                </thead>
                <tbody>
                  {shown.map((row) => (
                    <tr
                      key={row.id}
                      className={`border-b border-slate-100 align-middle transition-colors duration-700 last:border-b-0 ${
                        freshIds.has(row.id) ? 'bg-emerald-50' : row.status === 'IGNORED' || row.status === 'CANCELLED' ? 'bg-slate-50/60' : ''
                      }`}
                    >
                      <td className="whitespace-nowrap px-4 py-2.5 text-fluid-xs tabular-nums text-slate-600">
                        <span className="flex items-start gap-2">
                          <input
                            type="checkbox"
                            className={`${checkboxClass} mt-0.5`}
                            checked={picked.has(row.id)}
                            disabled={row.status !== 'NEEDS_REVIEW'}
                            onChange={() => togglePick(row.id)}
                            aria-label={`${row.depositorName || '입금'} 선택`}
                          />
                          <span>
                        {range !== 'day' ? <span className="block text-fluid-2xs text-slate-500">{kstDayLabel(ymdOf(row.depositedAt))}</span> : null}
                        {kstTime(row.depositedAt)}
                        {row.source === 'manual' ? (
                          <span className="mt-0.5 block" title="사람이 직접 넣은 입금이에요">
                            <Tag>직접 추가</Tag>
                          </span>
                        ) : null}
                        {row.source === 'scan' ? (
                          <span className="mt-0.5 block" title={`문자를 받은 순간에는 못 가져왔고, 점검에서 ${kstTime(row.receivedAt)}에 찾아왔어요`}>
                            <Tag>뒤늦게 가져옴</Tag>
                          </span>
                        ) : null}
                        {row.source !== 'scan' && row.source !== 'manual' && lateArrivalText(row.receivedAt, row.ingestedAt) ? (
                          <span
                            className="mt-0.5 block"
                            title={`폰은 ${kstTime(row.receivedAt)}에 문자를 받았지만 서버에는 ${kstTime(row.ingestedAt ?? row.receivedAt)}에 올라왔어요. 그 사이 폰 앱이 멈춰 있었습니다.`}
                          >
                            <Tag>{lateArrivalText(row.receivedAt, row.ingestedAt)} 들어옴</Tag>
                          </span>
                        ) : null}
                          </span>
                        </span>
                      </td>
                      <td
                        className={`px-2 py-2.5 text-right text-fluid-sm font-bold tabular-nums ${
                          row.status === 'IGNORED' ? 'text-slate-400' : row.status === 'CANCELLED' ? 'text-slate-400 line-through' : 'text-slate-900'
                        }`}
                      >
                        {won(row.amountWon)}
                      </td>
                      <td className="px-4 py-2.5">
                        <span className="block truncate text-fluid-xs font-semibold text-slate-900">{row.depositorName || '입금자명 없음'}</span>
                        <span className="block truncate text-fluid-2xs tabular-nums text-slate-500">
                          {[row.bankName, row.accountMask, showBrand ? brandName(row.operatingCompanyId) : ''].filter(Boolean).join(' ')}
                        </span>
                      </td>
                      <td className="px-2 py-2.5">
                        <StatusChip tone={DEPOSIT_STATUS_TONE[row.status]}>{DEPOSIT_STATUS_LABEL[row.status]}</StatusChip>
                      </td>
                      <td className="px-2 py-2.5">
                        <LinkedCell row={row} />
                      </td>
                      <td className="px-2 py-2.5">
                        <StaffCell row={row} />
                      </td>
                      <td className="px-4 py-2.5">
                        <RowButtons
                          row={row}
                          busy={busyId === row.id}
                          canEdit
                          canDelete={isAdmin}
                          deleteArmed={armedDeleteId === row.id}
                          onCancel={() => void act(row, () => cancelBankDeposit(token, row.id))}
                          onUncancel={() => void act(row, () => uncancelBankDeposit(token, row.id))}
                          onArmDelete={(armed) => setArmedDeleteId(armed ? row.id : null)}
                          onDelete={() => void act(row, () => deleteBankDeposit(token, row.id)).then(() => setArmedDeleteId(null))}
                          onFind={() => setLinkTarget(row)}
                          onIgnore={() => void act(row, () => ignoreBankDeposit(token, row.id))}
                          onMute={() => setMuteTarget(row)}
                          onUnlink={() => void act(row, () => unlinkBankDeposit(token, row.id))}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* 모바일 */}
            {pickable.length > 0 ? (
              <label className="flex items-center gap-2 border-b border-slate-100 px-4 py-2 text-fluid-xs text-slate-600 lg:hidden">
                <input type="checkbox" className={checkboxClass} checked={allPicked} onChange={toggleAll} aria-label="확인 필요 전체 선택" />
                확인 필요 전체 선택 ({pickable.length})
              </label>
            ) : null}
            <ul className="divide-y divide-slate-100 lg:hidden">
              {shown.map((row) => (
                <li key={row.id} className={`px-4 py-3 ${freshIds.has(row.id) ? 'bg-emerald-50' : ''}`}>
                  <div className="flex items-baseline gap-2">
                    {row.status === 'NEEDS_REVIEW' ? (
                      <input
                        type="checkbox"
                        className={`${checkboxClass} self-center`}
                        checked={picked.has(row.id)}
                        onChange={() => togglePick(row.id)}
                        aria-label={`${row.depositorName || '입금'} 선택`}
                      />
                    ) : null}
                    <span className={`text-fluid-base font-bold tabular-nums ${row.status === 'IGNORED' ? 'text-slate-400' : 'text-slate-900'}`}>
                      {won(row.amountWon)}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-fluid-xs font-semibold text-slate-800">{row.depositorName || '입금자명 없음'}</span>
                    <span className="shrink-0 text-fluid-2xs tabular-nums text-slate-500">
                      {range !== 'day' ? `${kstDayLabel(ymdOf(row.depositedAt))} ` : ''}
                      {kstTime(row.depositedAt)}
                      {row.source === 'scan'
                        ? ' · 뒤늦게 가져옴'
                        : row.source === 'manual'
                          ? ' · 직접 추가'
                          : lateArrivalText(row.receivedAt, row.ingestedAt)
                            ? ` · ${lateArrivalText(row.receivedAt, row.ingestedAt)}`
                            : ''}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center gap-2">
                    <StatusChip tone={DEPOSIT_STATUS_TONE[row.status]}>{DEPOSIT_STATUS_LABEL[row.status]}</StatusChip>
                    <span className="min-w-0 flex-1">
                      <LinkedCell row={row} />
                      <StaffCell row={row} inline />
                    </span>
                  </div>
                  <div className="mt-2">
                    <RowButtons
                      row={row}
                      busy={busyId === row.id}
                      canEdit
                      canDelete={isAdmin}
                      deleteArmed={armedDeleteId === row.id}
                      onCancel={() => void act(row, () => cancelBankDeposit(token, row.id))}
                      onUncancel={() => void act(row, () => uncancelBankDeposit(token, row.id))}
                      onArmDelete={(armed) => setArmedDeleteId(armed ? row.id : null)}
                      onDelete={() => void act(row, () => deleteBankDeposit(token, row.id)).then(() => setArmedDeleteId(null))}
                      onFind={() => setLinkTarget(row)}
                      onIgnore={() => void act(row, () => ignoreBankDeposit(token, row.id))}
                      onMute={() => setMuteTarget(row)}
                      onUnlink={() => void act(row, () => unlinkBankDeposit(token, row.id))}
                    />
                  </div>
                </li>
              ))}
            </ul>

            <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 px-4 py-2.5 text-fluid-2xs text-slate-500">
              <span>
                {shown.length}건 · 합계 <span className="font-bold tabular-nums text-slate-800">{won(sum)}</span>
                {filter === 'ALL' && counts.ignored + cancelledCount > 0 ? ' (청소와 무관·예약취소 제외)' : ''}
              </span>
            </div>
            <ListPaginationBar
              mode="nav"
              className="border-t border-slate-100 px-4 py-2.5"
              page={page}
              pageSize={pageSize}
              total={total}
              pageSizeOptions={INQUIRY_LIST_PAGE_SIZE_OPTIONS}
              onPageChange={(p) => setPaging({ page: p })}
              onPageSizeChange={(ps) => setPaging({ page: 1, pageSize: ps as InquiryListPageSize })}
            />
          </>
        )}
      </div>

      <p className="text-fluid-2xs leading-relaxed text-slate-500">
        입금이 연결돼도 접수 상태는 저절로 바뀌지 않아요. 통장 잔액은 폰에서 지우고 보내므로 여기에 저장되지 않습니다.
      </p>

      {linkTarget ? (
        <BankDepositLinkDialog
          token={token}
          deposit={linkTarget}
          onClose={() => setLinkTarget(null)}
          onLinked={() => {
            setLinkTarget(null);
            void afterChange();
          }}
        />
      ) : null}
      {manualOpen ? (
        <BankDepositManualDialog
          token={token}
          brands={brandOptions}
          defaultDate={date}
          onClose={() => setManualOpen(false)}
          onCreated={() => {
            setManualOpen(false);
            void afterChange();
          }}
        />
      ) : null}
      {muteTarget ? (
        <BankDepositMuteDialog
          token={token}
          brands={brandOptions}
          initial={{ depositorName: muteTarget.depositorName, operatingCompanyId: muteTarget.operatingCompanyId }}
          openSameNameCount={items.filter((x) => x.status === 'NEEDS_REVIEW' && x.depositorName.replace(/\s/g, '') === muteTarget.depositorName.replace(/\s/g, '')).length}
          onClose={() => setMuteTarget(null)}
          onSaved={(item, ignoredIds) => {
            setMuteTarget(null);
            toast.success(ignoredIds.length > 0 ? `「${item.displayName}」을 고정 입금처로 등록하고 ${ignoredIds.length}건을 접었어요.` : `「${item.displayName}」을 고정 입금처로 등록했어요.`);
            void afterChange();
          }}
        />
      ) : null}
      {setupOpen ? (
        <BankDepositSetupDialog
          token={token}
          brands={brandOptions}
          onClose={() => setSetupOpen(false)}
          onChanged={() => void loadStatus()}
        />
      ) : null}
    </div>
  );
}

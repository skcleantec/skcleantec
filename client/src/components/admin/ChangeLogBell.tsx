import { cleanChangeLogLine } from '../../utils/changeLogLineText';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import {
  type ChangeHistoryItem,
  type ChangeLogCategory,
  type UnseenChangeCount,
} from '../../api/inquiryChangeLogs';
import { useChangeLogRealtime, type ChangeLogRtPayload } from '../../hooks/useInboxRealtime';
import { ModalCloseButton } from './ModalCloseButton';
import { formatDateTimeCompactWithWeekday } from '../../utils/dateFormat';
import {
  filterMarketerOnlyChangeLogLines,
  isMarketerOnlyChangeLogLine,
} from '../../constants/internalCustomerTone';
import { staffDesktopDockButtonClass } from '../layout/staffRightRailStyles';
import {
  MOBILE_STAFF_DOCK_BTN_CLASS,
  MOBILE_STAFF_DOCK_FACE_CLASS,
  MOBILE_STAFF_DOCK_ICON_CLASS,
  STAFF_MOBILE_FAB_BADGE_CLASS,
  STAFF_MOBILE_FAB_GLASS_EMERALD,
  STAFF_MOBILE_FAB_GLASS_WHITE_EMERALD,
} from '../layout/mobileStaffDockStyles';
import type { StaffDesktopDockDragHandlers } from '../layout/staffRightRailStyles';

const PAGE_SIZE = 50;
const BELL_POS_STORAGE_KEY = 'changeLogBellTopPx';

const BTN_PRIMARY_SM =
  'shrink-0 rounded-lg bg-slate-900 px-3 py-1.5 text-fluid-xs font-medium text-white hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2 disabled:opacity-50 disabled:pointer-events-none';

/** lg 미만 — AdminLayout·TeamLayout 모바일 FAB 스택 안에 embed */
export type ChangeLogBellMobileStackProps = {
  onPointerDown: (evt: React.PointerEvent<HTMLButtonElement>) => void;
  dragging?: boolean;
  /** FAB 스택 flex 내부 마운트 지점 (데스크톱 fixed와 분리) */
  mountNode?: HTMLDivElement | null;
};

type CategoryMeta = { label: string; chip: string; dot: string };

const CATEGORY_META: Record<ChangeLogCategory, CategoryMeta> = {
  date: { label: '날짜', chip: 'bg-blue-50 text-blue-700 border-blue-200', dot: 'bg-blue-500' },
  cost: { label: '비용', chip: 'bg-emerald-50 text-emerald-700 border-emerald-200', dot: 'bg-emerald-500' },
  extra: { label: '추가청소', chip: 'bg-amber-50 text-amber-700 border-amber-200', dot: 'bg-amber-500' },
  team: { label: '팀장', chip: 'bg-violet-50 text-violet-700 border-violet-200', dot: 'bg-violet-500' },
  status: { label: '상태', chip: 'bg-rose-50 text-rose-700 border-rose-200', dot: 'bg-rose-500' },
  etc: { label: '기타', chip: 'bg-gray-100 text-gray-600 border-gray-200', dot: 'bg-gray-400' },
};

const FILTERS: ChangeLogCategory[] = ['date', 'cost', 'extra', 'team', 'status'];

function formatWhen(iso: string): string {
  try {
    return formatDateTimeCompactWithWeekday(iso);
  } catch {
    return iso;
  }
}

function CategoryChips({ categories }: { categories: ChangeLogCategory[] }) {
  if (!categories?.length) return null;
  return (
    <span className="inline-flex flex-wrap gap-1 align-middle">
      {categories.map((c) => {
        const m = CATEGORY_META[c] ?? CATEGORY_META.etc;
        return (
          <span
            key={c}
            className={`inline-flex items-center rounded-full border px-1.5 py-0.5 text-[11px] font-medium leading-none ${m.chip}`}
          >
            {m.label}
          </span>
        );
      })}
    </span>
  );
}

type Props = {
  token: string;
  /** 미확인 변경 수 조회 (관리자/팀장 엔드포인트 분기) */
  fetchUnseen: (token: string) => Promise<UnseenChangeCount>;
  /** 변경 이력 목록 (페이지) */
  fetchList: (
    token: string,
    opts: { limit: number; offset: number; search?: string }
  ) => Promise<{ items: ChangeHistoryItem[]; total: number }>;
  /** 확인(읽음) 처리 */
  markSeen: (token: string) => Promise<unknown>;
  /** 항목 클릭 시 해당 접수로 이동 */
  onOpenInquiry: (inquiryId: string) => void;
  /** 팀장·타업체 — 마케터 전용(내부 표시) 이력·토스트 숨김 */
  hideMarketerOnlyLines?: boolean;
  /** 모바일 FAB 스택에 포함 — 독립 fixed·드래그 비활성 */
  mobileStack?: ChangeLogBellMobileStackProps;
  /** PC 우측 독(★와 세로 붙음) — 공통 드래그 */
  desktopDock?: (StaffDesktopDockDragHandlers & { mountNode: HTMLElement | null }) | null;
  /** desktop 전용 fixed (기본). mobileStack·desktopDock(lg) 있으면 fixed 비활성 */
  desktopFixed?: boolean;
  /** 관리자 전용 전체 이력 페이지 (ADMIN만) */
  archivePageHref?: string;
  /** 미확인 건수 — 종이 접혀 있을 때 바깥 단추 배지용 */
  onUnseenChange?: (count: number) => void;
};

/**
 * 우측 고정 종 아이콘 — 미확인 접수 변경 이력이 있으면 깜빡이고 배지 숫자 표시.
 * 클릭 시 모달로 변경 내역(유형 칩·필터·과거 이력 스크롤)을 보여주고,
 * 항목을 누르면 해당 접수 상세로 이동한다.
 */
export function ChangeLogBell({
  token,
  fetchUnseen,
  fetchList,
  markSeen,
  onOpenInquiry,
  hideMarketerOnlyLines = false,
  mobileStack,
  desktopDock = null,
  desktopFixed = true,
  archivePageHref,
  onUnseenChange,
}: Props) {
  const [unseen, setUnseen] = useState(0);
  useEffect(() => {
    onUnseenChange?.(unseen);
  }, [unseen, onUnseenChange]);
  const [blink, setBlink] = useState(false);
  const [toast, setToast] = useState<ChangeLogRtPayload | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<ChangeHistoryItem[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(false);
  const [activeFilters, setActiveFilters] = useState<Set<ChangeLogCategory>>(new Set());
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  // 길게 눌러 위아래로만 위치 조정 (드래그). 위치는 localStorage에 기억.
  const [posTop, setPosTop] = useState<number | null>(() => {
    try {
      const raw = localStorage.getItem(BELL_POS_STORAGE_KEY);
      if (raw == null) return null;
      const n = parseFloat(raw);
      return Number.isFinite(n) ? n : null;
    } catch {
      return null;
    }
  });
  const [dragging, setDragging] = useState(false);
  const [isLgViewport, setIsLgViewport] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 1024px)').matches : false,
  );
  const onDockDesktop = Boolean(desktopDock?.mountNode) && isLgViewport;
  const pressTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const longPressRef = useRef(false);
  const suppressClickRef = useRef(false);
  const startYRef = useRef(0);
  const latestTopRef = useRef<number | null>(posTop);
  const prevDockDraggingRef = useRef(false);
  const prevMobileStackDraggingRef = useRef(false);

  useEffect(() => {
    const dragging = mobileStack?.dragging ?? false;
    if (prevMobileStackDraggingRef.current && !dragging && mobileStack) {
      suppressClickRef.current = true;
      setTimeout(() => {
        suppressClickRef.current = false;
      }, 0);
    }
    prevMobileStackDraggingRef.current = dragging;
  }, [mobileStack]);

  const clampTop = (y: number) => {
    const margin = 56;
    const h = typeof window !== 'undefined' ? window.innerHeight : 800;
    return Math.min(Math.max(y, margin), Math.max(margin, h - margin));
  };

  const onBellPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (mobileStack) {
      mobileStack.onPointerDown(e);
      return;
    }
    if (onDockDesktop && desktopDock) {
      desktopDock.onPointerDown(e);
      return;
    }
    longPressRef.current = false;
    startYRef.current = e.clientY;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* setPointerCapture 미지원 무시 */
    }
    if (pressTimer.current) clearTimeout(pressTimer.current);
    pressTimer.current = setTimeout(() => {
      longPressRef.current = true;
      setDragging(true);
      try {
        navigator.vibrate?.(15);
      } catch {
        /* 진동 미지원 무시 */
      }
    }, 350);
  };

  const onBellPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (mobileStack || onDockDesktop) return;
    if (!longPressRef.current) {
      // 롱프레스 전 큰 움직임이면 우발 방지로 취소
      if (Math.abs(e.clientY - startYRef.current) > 12 && pressTimer.current) {
        clearTimeout(pressTimer.current);
      }
      return;
    }
    const v = clampTop(e.clientY);
    latestTopRef.current = v;
    setPosTop(v);
    e.preventDefault();
  };

  const onBellPointerEnd = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (mobileStack || onDockDesktop) return;
    if (pressTimer.current) clearTimeout(pressTimer.current);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* releasePointerCapture 미지원 무시 */
    }
    if (longPressRef.current) {
      // 롱프레스(이동) 직후의 click 은 모달 열기로 처리하지 않는다
      suppressClickRef.current = true;
      setTimeout(() => {
        suppressClickRef.current = false;
      }, 0);
      setDragging(false);
      if (latestTopRef.current != null) {
        try {
          localStorage.setItem(BELL_POS_STORAGE_KEY, String(latestTopRef.current));
        } catch {
          /* 저장 불가 환경 무시 */
        }
      }
    }
    longPressRef.current = false;
  };

  const refreshUnseen = useCallback(() => {
    fetchUnseen(token)
      .then((r) => {
        setUnseen(r.count);
        if (r.count > 0) setBlink(true);
      })
      .catch(() => {});
  }, [token, fetchUnseen]);

  useEffect(() => {
    refreshUnseen();
  }, [refreshUnseen]);

  useChangeLogRealtime(
    token,
    useCallback((p: ChangeLogRtPayload) => {
      if (hideMarketerOnlyLines && isMarketerOnlyChangeLogLine(p.summary)) return;
      setUnseen((c) => c + 1);
      setBlink(true);
      setToast(p);
      if (toastTimer.current) clearTimeout(toastTimer.current);
      toastTimer.current = setTimeout(() => setToast(null), 6000);
    }, [hideMarketerOnlyLines]),
    Boolean(token),
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(min-width: 1024px)');
    const sync = () => setIsLgViewport(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    if (!onDockDesktop || !desktopDock) {
      prevDockDraggingRef.current = false;
      return;
    }
    if (prevDockDraggingRef.current && !desktopDock.dragging) {
      suppressClickRef.current = true;
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 0);
    }
    prevDockDraggingRef.current = desktopDock.dragging;
  }, [onDockDesktop, desktopDock?.dragging, desktopDock]);

  useEffect(() => {
    return () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
      if (pressTimer.current) clearTimeout(pressTimer.current);
    };
  }, []);

  const loadPage = useCallback(
    async (nextOffset: number, append: boolean, search?: string) => {
      setLoading(true);
      try {
        const r = await fetchList(token, {
          limit: PAGE_SIZE,
          offset: nextOffset,
          search: search?.trim() || undefined,
        });
        setTotal(r.total);
        setOffset(nextOffset);
        setItems((prev) => (append ? [...prev, ...r.items] : r.items));
      } catch {
        if (!append) setItems([]);
      } finally {
        setLoading(false);
      }
    },
    [token, fetchList],
  );

  useEffect(() => {
    if (!open) return;
    void loadPage(0, false, searchQuery);
  }, [open, searchQuery, loadPage]);

  const applySearch = useCallback(() => {
    setSearchQuery(searchInput.trim());
  }, [searchInput]);

  const openModal = useCallback(async () => {
    setOpen(true);
    setBlink(false);
    setToast(null);
    setActiveFilters(new Set());
    setSearchInput('');
    setSearchQuery('');
    try {
      await markSeen(token);
      setUnseen(0);
    } catch {
      /* ignore */
    }
  }, [markSeen, token]);

  const toggleFilter = (c: ChangeLogCategory) => {
    setActiveFilters((prev) => {
      const next = new Set(prev);
      if (next.has(c)) next.delete(c);
      else next.add(c);
      return next;
    });
  };

  const goToInquiry = (item: ChangeHistoryItem) => {
    if (!item.inquiryId) return;
    setOpen(false);
    onOpenInquiry(item.inquiryId);
  };

  const normalizedItems = hideMarketerOnlyLines
    ? items
        .map((row) => {
          const lines = filterMarketerOnlyChangeLogLines(row.lines);
          if (lines.length === 0) return null;
          const summaryLine =
            lines.length === 1 ? lines[0] : `${lines[0]} 외 ${lines.length - 1}건`;
          return { ...row, lines, summaryLine };
        })
        .filter((row): row is NonNullable<typeof row> => row != null)
    : items;

  const visibleItems =
    activeFilters.size === 0
      ? normalizedItems
      : normalizedItems.filter((it) => it.categories.some((c) => activeFilters.has(c)));

  const hasMore = items.length < total;

  const bellDragging =
    mobileStack?.dragging ?? (onDockDesktop && desktopDock ? desktopDock.dragging : dragging);

  const unseenBadge =
    unseen > 0 ? (
      <span
        className={`${STAFF_MOBILE_FAB_BADGE_CLASS} bg-red-600 text-white ring-2 ring-white ${
          mobileStack ? 'text-[10px]' : 'text-[11px]'
        }`}
      >
        {unseen > 99 ? '99+' : unseen}
      </span>
    ) : null;

  const bellButton = (
    <button
      type="button"
      onClick={(e) => {
        if (suppressClickRef.current || bellDragging) {
          e.preventDefault();
          return;
        }
        void openModal();
      }}
      onPointerDown={onBellPointerDown}
      onPointerMove={onBellPointerMove}
      onPointerUp={onBellPointerEnd}
      onPointerCancel={onBellPointerEnd}
      title={
        onDockDesktop
          ? desktopDock?.dragging
            ? '세로 위치 이동 중'
            : '접수 변경 이력 (길게 눌러 세로 이동)'
          : mobileStack
            ? '접수 변경 이력 (길게 눌러 세로 위치만 이동)'
            : '길게 눌러 위아래로 이동'
      }
      aria-label={`접수 변경 이력${unseen > 0 ? ` (미확인 ${unseen}건)` : ''}${
        onDockDesktop
          ? ' · 길게 눌러 세로 이동'
          : mobileStack
            ? ' · 길게 눌러 세로 위치만 이동'
            : ' · 길게 눌러 위아래로 이동'
      }`}
      className={
        onDockDesktop
          ? staffDesktopDockButtonClass(unseen > 0, {
              pulse: blink && unseen > 0 && !bellDragging,
              dragging: bellDragging,
            })
          : mobileStack
            ? `${MOBILE_STAFF_DOCK_BTN_CLASS} ${unseen > 0 ? 'text-white' : 'text-emerald-700'} ${bellDragging ? 'scale-110 cursor-grabbing ring-2 ring-emerald-400/80' : 'cursor-pointer'} ${
                blink && unseen > 0 && !bellDragging ? 'animate-pulse' : ''
              }`
            : `relative flex h-10 w-10 shrink-0 touch-none items-center justify-center rounded-full border shadow-md transition-[transform,box-shadow,colors] active:scale-[0.94] ${
              unseen > 0
                ? 'border-emerald-600/80 bg-gradient-to-b from-emerald-500 to-emerald-700 text-white shadow-[0_4px_14px_rgba(5,150,105,0.32),0_1px_4px_rgba(15,23,42,0.1)] ring-1 ring-inset ring-white/20 hover:from-emerald-400 hover:to-emerald-600'
                : 'border-gray-300 bg-white text-emerald-700 hover:bg-emerald-50/80'
            } ${bellDragging ? 'scale-110 cursor-grabbing ring-2 ring-emerald-400' : 'cursor-pointer'} ${
              blink && unseen > 0 && !bellDragging ? 'animate-pulse' : ''
            }`
      }
    >
      {mobileStack ? (
        <span
          aria-hidden
          className={`${MOBILE_STAFF_DOCK_FACE_CLASS} ${
            unseen > 0 ? STAFF_MOBILE_FAB_GLASS_EMERALD : STAFF_MOBILE_FAB_GLASS_WHITE_EMERALD
          }`}
        />
      ) : null}
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={mobileStack ? MOBILE_STAFF_DOCK_ICON_CLASS : 'h-5 w-5'}
      >
        <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
        <path d="M13.73 21a2 2 0 0 1-3.46 0" />
      </svg>
      {!mobileStack ? unseenBadge : null}
    </button>
  );

  const toastBubble =
    toast != null ? (
      <button
        type="button"
        onClick={() => void openModal()}
        className={`absolute top-1/2 z-10 w-60 -translate-y-1/2 rounded-lg border border-gray-200 bg-white p-3 text-left shadow-lg ${
          onDockDesktop ? 'right-full mr-2' : 'right-12'
        }`}
      >
        <p className="text-fluid-xs font-semibold text-gray-900 truncate">
          {toast.customerName || '접수'} 변경
        </p>
        <p className="mt-0.5 text-fluid-xs text-gray-600 line-clamp-2">{toast.summary}</p>
        <span className="mt-1 inline-block">
          <CategoryChips categories={toast.categories} />
        </span>
      </button>
    ) : null;

  const showDesktopFixed = desktopFixed && !onDockDesktop;

  const mobileBellLayer =
    mobileStack != null ? (
      <div className="relative shrink-0">
        {toastBubble}
        <div className="relative h-[44px] w-[44px]">
          {bellButton}
          {unseenBadge}
        </div>
      </div>
    ) : null;

  const dockBellLayer = (
    <div className="relative flex items-center justify-center">
      {toastBubble}
      {bellButton}
    </div>
  );

  return (
    <>
      {mobileStack?.mountNode && mobileBellLayer
        ? createPortal(mobileBellLayer, mobileStack.mountNode)
        : mobileStack && !mobileStack.mountNode
          ? mobileBellLayer
          : null}

      {onDockDesktop && desktopDock?.mountNode
        ? createPortal(dockBellLayer, desktopDock.mountNode)
        : null}

      {showDesktopFixed ? (
        <div
          className={`fixed right-2 z-[100] -translate-y-1/2 ${mobileStack ? 'hidden lg:block' : ''} ${posTop == null ? 'top-1/2' : ''}`}
          style={posTop == null ? undefined : { top: `${posTop}px` }}
        >
          {toastBubble}
          {bellButton}
        </div>
      ) : null}

      {open ? (
        <div
          className="fixed inset-0 z-[130] flex items-center justify-center bg-black/40 p-4"
          onClick={() => setOpen(false)}
        >
          <div
            role="dialog"
            data-fab-sheet
            className="relative flex max-h-[85vh] w-full max-w-2xl flex-col rounded-lg border border-gray-200 bg-white shadow-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <ModalCloseButton onClick={() => setOpen(false)} />
            <div className="shrink-0 border-b border-gray-200 p-4 pr-12">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-gray-900">접수 변경 이력</h2>
                  <p className="mt-0.5 text-fluid-xs text-gray-500">
                    항목을 누르면 해당 접수로 이동합니다 · 총 {total}건
                  </p>
                </div>
                {archivePageHref ? (
                  <Link
                    to={archivePageHref}
                    onClick={() => setOpen(false)}
                    className="shrink-0 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-fluid-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    전체 이력 보기 →
                  </Link>
                ) : null}
              </div>
              <div className="mt-2 flex flex-wrap items-end gap-2">
                <input
                  type="search"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      applySearch();
                    }
                  }}
                  placeholder="고객명 또는 연락처"
                  className="min-h-9 min-w-0 flex-1 rounded-lg border border-gray-300 px-2.5 py-1.5 text-fluid-xs focus:border-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-400/30 sm:max-w-xs"
                  aria-label="변경 이력 검색"
                />
                <button
                  type="button"
                  onClick={applySearch}
                  disabled={loading}
                  className={BTN_PRIMARY_SM}
                >
                  검색
                </button>
                {searchQuery ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchInput('');
                      setSearchQuery('');
                    }}
                    className="shrink-0 rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-fluid-xs text-gray-600 hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2 disabled:opacity-50 disabled:pointer-events-none"
                  >
                    검색 지우기
                  </button>
                ) : null}
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap gap-1.5 border-b border-gray-100 p-3">
              {FILTERS.map((c) => {
                const m = CATEGORY_META[c];
                const on = activeFilters.has(c);
                return (
                  <button
                    key={c}
                    type="button"
                    onClick={() => toggleFilter(c)}
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-fluid-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2 ${
                      on ? `${m.chip} ring-1 ring-inset ring-current` : 'border-gray-200 bg-white text-gray-500 hover:bg-gray-50'
                    }`}
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${m.dot}`} />
                    {m.label}
                  </button>
                );
              })}
              {activeFilters.size > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveFilters(new Set())}
                  className="ml-1 text-fluid-xs text-gray-500 underline hover:text-gray-700"
                >
                  필터 해제
                </button>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-4">
              {loading && items.length === 0 && (
                <p className="text-fluid-sm text-gray-500">불러오는 중…</p>
              )}
              {!loading && visibleItems.length === 0 && (
                <p className="text-fluid-sm text-gray-500">표시할 변경 이력이 없습니다.</p>
              )}
              <ul className="space-y-2.5">
                {visibleItems.map((row) => {
                  const clickable = Boolean(row.inquiryId);
                  return (
                    <li key={row.id}>
                      <button
                        type="button"
                        disabled={!clickable}
                        onClick={() => goToInquiry(row)}
                        className={`w-full rounded-lg border border-gray-100 p-3 text-left transition-colors ${
                          clickable ? 'hover:border-gray-300 hover:bg-gray-50' : 'cursor-default opacity-80'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-gray-900">{row.customerName}</span>
                          <CategoryChips categories={row.categories} />
                        </div>
                        <ul className="mt-1.5 list-inside list-disc text-fluid-sm text-gray-700">
                          {row.lines.map(cleanChangeLogLine).map((line, i) => (
                            <li key={i}>{line}</li>
                          ))}
                        </ul>
                        <p className="mt-1.5 text-fluid-xs text-gray-500">
                          {formatWhen(row.createdAt)} · {row.actorName ?? '시스템'}
                          {clickable && <span className="ml-1 text-blue-600">접수 보기 →</span>}
                        </p>
                      </button>
                    </li>
                  );
                })}
              </ul>
              {hasMore && (
                <div className="mt-3 text-center">
                  <button
                    type="button"
                    onClick={() => void loadPage(offset + PAGE_SIZE, true, searchQuery)}
                    disabled={loading}
                    className="rounded-md border border-gray-300 bg-white px-4 py-1.5 text-fluid-sm text-gray-700 hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2 disabled:opacity-50 disabled:pointer-events-none"
                  >
                    {loading ? '불러오는 중…' : '과거 이력 더 보기'}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}

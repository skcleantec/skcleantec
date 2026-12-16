import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  deferOrderFollowup,
  fetchOrderFollowup,
  fetchOrderFollowupHotSummary,
  listOrderFollowups,
  patchOrderFollowup,
  type OrderFollowupItem,
} from '../../../api/orderFollowups';
import { getUsers } from '../../../api/users';
import { fetchMyOperatingCompanies } from '../../../api/operatingCompanies';
import {
  ORDER_FOLLOWUP_MANUAL_STATUS_OPTIONS,
  ORDER_FOLLOWUP_STATUS_LABEL as FOLLOWUP_LABEL_FOR_SELECT,
  type OrderFollowupStatus,
} from '../../../constants/orderFollowupStatus';
import { FollowupListFilters } from '../../order-followup/FollowupListFilters';
import { FollowupListTable } from '../../order-followup/FollowupListTable';
import {
  buildFollowupListQuery,
  followupListQueryKey,
} from '../../order-followup/followupListQuery';
import { ModalCloseButton } from '../../admin/ModalCloseButton';
import { ListPaginationBar } from '../../ui/ListPaginationBar';
import { getToken } from '../../../stores/auth';
import { useCrmFollowupListFilters } from '../../../hooks/useCrmFollowupListFilters';
import { crmFollowupApplyFromItem } from '../../../utils/crmFollowupApply';
import {
  buildFollowupIntakeExtrasPayload,
  followupIntakeExtrasFormFromItem,
  validateFollowupIntakeExtrasPyeong,
  type FollowupIntakeExtrasForm,
} from '../../../utils/orderFollowupIntakeExtras';
import { FollowupIntakeExtrasFields } from '../../order-followup/FollowupIntakeExtrasFields';
import { runTelecrmCallWithSoomgoAuto } from '../../../utils/soomgoCallAutoSend';
import { useAdminStaffSession } from '../../../hooks/useAdminStaffSession';
import { resolveCrmOutboundPhone } from '../../../utils/crmContactPhone';
import { isSafePhoneCallBlocked } from '../../../utils/safePhoneExpiry';
import { SafePhoneExpiryBadge } from '../../order-followup/SafePhoneExpiryBadge';
import { FollowupBookingNote } from '../../order-followup/FollowupBookingNote';
import { shouldShowListBlockingLoading } from '../../../utils/listRefreshDisplay';

type DetailDraft = {
  customerName: string;
  nickname: string;
  contactPhone: string;
  safePhone: string;
  status: OrderFollowupStatus;
  memo: string;
  preferredMoveInCleanYmd: string;
  goldDb: boolean;
  intakeExtras: FollowupIntakeExtrasForm;
};

function itemToDraft(item: OrderFollowupItem): DetailDraft {
  const { contactPhone, safePhone } = crmFollowupApplyFromItem(item);
  return {
    customerName: item.customerName,
    nickname: item.nickname?.trim() ?? '',
    contactPhone,
    safePhone,
    status: item.status,
    memo: item.memo?.trim() ?? '',
    preferredMoveInCleanYmd: item.preferredMoveInCleaningDate?.trim() ?? '',
    goldDb: item.goldDb,
    intakeExtras: followupIntakeExtrasFormFromItem(item),
  };
}

/** CRM 부재·보류 — 목록 + 상세 편집 (인라인) */
export function FollowupInlinePanel({
  operatingCompanyId,
  selectedFollowupId,
  onSelectFollowupId,
  crmPhone = '',
  onApplyToCrm,
  onSaved,
}: {
  operatingCompanyId: string | null;
  selectedFollowupId: string | null;
  onSelectFollowupId: (id: string | null) => void;
  crmPhone?: string;
  onApplyToCrm: (item: OrderFollowupItem) => void;
  onSaved?: () => void;
}) {
  const token = getToken();
  const { userName, userId, role } = useAdminStaffSession();
  const isAdmin = role === 'ADMIN';
  const [hotOpenCount, setHotOpenCount] = useState(0);
  /** 이번 페이지에서 숨긴 같은 브랜드 예약 확정 고객 수 */
  const [hiddenBookedCount, setHiddenBookedCount] = useState(0);
  /** 이미 예약한 고객에게 전화를 누르면 한 번 더 묻는다 */
  const [callAskId, setCallAskId] = useState<string | null>(null);
  const [hotUsers, setHotUsers] = useState<{ id: string; name: string }[]>([]);
  const {
    filters,
    patchFilters,
    listPage,
    listPageSize,
    total,
    setTotal,
    handleListPageChange,
    handleListPageSizeChange,
  } = useCrmFollowupListFilters();

  const [items, setItems] = useState<OrderFollowupItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<OrderFollowupItem | null>(null);
  const [draft, setDraft] = useState<DetailDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [memoView, setMemoView] = useState<OrderFollowupItem | null>(null);

  /** 브랜드 이름표·브랜드별 필터용 */
  const [brandOptions, setBrandOptions] = useState<{ id: string; name: string }[]>([]);
  useEffect(() => {
    if (!token) return;
    let alive = true;
    void fetchMyOperatingCompanies(token)
      .then((res) => {
        if (!alive) return;
        setBrandOptions(
          res.items
            .filter((b) => b.isActive !== false)
            .map((b) => ({ id: b.operatingCompanyId, name: (b.displayName || b.name || '').trim() || '브랜드' })),
        );
      })
      .catch(() => {
        if (alive) setBrandOptions([]);
      });
    return () => {
      alive = false;
    };
  }, [token]);
  const brandNameById = useMemo(() => {
    if (brandOptions.length < 2) return undefined;
    return Object.fromEntries(brandOptions.map((b) => [b.id, b.name]));
  }, [brandOptions]);

  const crmPhoneDigits = useMemo(() => crmPhone.replace(/\D/g, ''), [crmPhone]);
  const crmPhoneAvailable = crmPhoneDigits.length >= 4;

  const listQueryKey = useMemo(
    () => followupListQueryKey(filters, listPage, listPageSize),
    [filters, listPage, listPageSize],
  );

  const loadList = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!token) return;
      const silent = opts?.silent === true;
      if (!silent) setLoading(true);
      setError(null);
      try {
        const res = await listOrderFollowups(
          token,
          buildFollowupListQuery({
            filters,
            allowHotUser: isAdmin,
            operatingCompanyId,
            crmPhone,
            listPage,
            listPageSize,
          }),
        );
        setItems(res.items);
        setTotal(typeof res.total === 'number' ? res.total : res.items.length);
        setHiddenBookedCount(typeof res.hiddenBookedCount === 'number' ? res.hiddenBookedCount : 0);
      } catch (e) {
        setError(e instanceof Error ? e.message : '목록을 불러올 수 없습니다.');
        setItems([]);
        setTotal(0);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [token, filters, operatingCompanyId, crmPhone, listPage, listPageSize, setTotal, isAdmin],
  );

  const loadHotSummary = useCallback(async () => {
    if (!token) return;
    try {
      const summary = await fetchOrderFollowupHotSummary(token);
      setHotOpenCount(summary.open);
    } catch {
      setHotOpenCount(0);
    }
  }, [token]);

  useEffect(() => {
    void loadHotSummary();
    const onRefresh = () => void loadHotSummary();
    window.addEventListener('crm-hot-summary-refresh', onRefresh);
    return () => window.removeEventListener('crm-hot-summary-refresh', onRefresh);
  }, [loadHotSummary, listQueryKey]);

  useEffect(() => {
    if (!token || !isAdmin) return;
    void Promise.all([getUsers(token, 'MARKETER'), getUsers(token, 'ADMIN')])
      .then(([marketers, admins]) => {
        const rows = [...marketers, ...admins]
          .filter((user) => user.id !== userId)
          .map((user) => ({ id: user.id, name: user.name }))
          .sort((a, b) => a.name.localeCompare(b.name, 'ko'));
        setHotUsers(rows);
      })
      .catch(() => setHotUsers([]));
  }, [token, isAdmin, userId]);

  useEffect(() => {
    void loadList();
  }, [listQueryKey, loadList]);

  const loadSelected = useCallback(
    async (id: string) => {
      if (!token) return;
      setBusy(true);
      setError(null);
      try {
        const res = await fetchOrderFollowup(token, id);
        setSelected(res.item);
        setDraft(itemToDraft(res.item));
      } catch (e) {
        setError(e instanceof Error ? e.message : '상세를 불러올 수 없습니다.');
        setSelected(null);
        setDraft(null);
      } finally {
        setBusy(false);
      }
    },
    [token],
  );

  useEffect(() => {
    if (!selectedFollowupId) {
      setSelected(null);
      setDraft(null);
      return;
    }
    void loadSelected(selectedFollowupId);
  }, [selectedFollowupId, loadSelected]);

  const selectRow = (row: OrderFollowupItem) => {
    onSelectFollowupId(row.id);
    setSelected(row);
    setDraft(itemToDraft(row));
  };

  const refreshAfterMutation = useCallback(async () => {
    await loadList({ silent: true });
    onSaved?.();
  }, [loadList, onSaved]);

  const saveDetail = async () => {
    if (!token || !selected || !draft) return;
    if (!draft.customerName.trim()) {
      setError('고객명을 입력해 주세요.');
      return;
    }
    const pyeongErr = validateFollowupIntakeExtrasPyeong(draft.intakeExtras.pyeong);
    if (pyeongErr) {
      setError(pyeongErr);
      return;
    }
    setBusy(true);
    setError(null);
    setMsg(null);
    try {
      const primary = draft.contactPhone.trim() || draft.safePhone.trim();
      const res = await patchOrderFollowup(token, selected.id, {
        customerName: draft.customerName.trim(),
        nickname: draft.nickname.trim() || null,
        customerPhone: primary,
        customerPhone2:
          draft.contactPhone.trim() && draft.safePhone.trim() ? draft.safePhone.trim() : null,
        status: draft.status,
        memo: draft.memo.trim() || null,
        preferredMoveInCleaningDate: draft.preferredMoveInCleanYmd.trim() || null,
        goldDb: draft.goldDb,
        ...buildFollowupIntakeExtrasPayload(draft.intakeExtras),
      });
      setSelected(res.item);
      setDraft(itemToDraft(res.item));
      setMsg('저장했습니다.');
      window.setTimeout(() => setMsg(null), 3000);
      await refreshAfterMutation();
    } catch (e) {
      setError(e instanceof Error ? e.message : '저장 실패');
    } finally {
      setBusy(false);
    }
  };

  const handleDefer = async () => {
    if (!token || !selected) return;
    setBusy(true);
    setError(null);
    try {
      const res = await deferOrderFollowup(token, selected.id);
      setSelected(res.item);
      setDraft(itemToDraft(res.item));
      setMsg('부재 횟수를 누적했습니다.');
      window.setTimeout(() => setMsg(null), 3000);
      await refreshAfterMutation();
    } catch (e) {
      setError(e instanceof Error ? e.message : '부재+1 실패');
    } finally {
      setBusy(false);
    }
  };

  const handleCall = async (force = false) => {
    if (!draft || !token) return;
    const bookingLevel = selected?.booking?.level;
    if (!force && (bookingLevel === 'booked' || bookingLevel === 'otherBrand')) {
      setCallAskId(selected?.id ?? null);
      return;
    }
    setCallAskId(null);
    const dial = resolveCrmOutboundPhone(draft.contactPhone, draft.safePhone);
    if (dial.replace(/\D/g, '').length < 8) {
      setError('통화할 연락처가 없습니다.');
      return;
    }
    const storedPhones = [selected?.customerPhone, selected?.customerPhone2].map((p) => (p ?? '').replace(/\D/g, ''));
    if (
      storedPhones.includes(dial.replace(/\D/g, '')) &&
      isSafePhoneCallBlocked(dial, selected?.createdAt)
    ) {
      setError('안심번호를 받은 지 48시간이 지났어요. 번호가 끊겼거나 다른 사람에게 넘어갔을 수 있어 전화를 걸지 않았어요.');
      return;
    }
    const { autoNotice, callNotice } = await runTelecrmCallWithSoomgoAuto({
      token,
      dialPhone: dial,
      telecrmCallOpts: {
        customerMatch: 'existing',
        inquiryId: selected?.inquiryId ?? undefined,
      },
      soomgoCtx: {
        operatingCompanyId,
        customerName: draft.customerName,
        nickname: draft.nickname,
        marketerName: userName ?? undefined,
      },
    });
    const notice = autoNotice ?? callNotice;
    if (notice) setMsg(notice);
  };

  const viewingOtherHot = isAdmin && filters.filterHotOnly && Boolean(filters.hotUserId) && filters.hotUserId !== userId;

  const handleApply = () => {
    if (!selected) return;
    onApplyToCrm({ ...selected, myHotMarkEditable: !viewingOtherHot });
  };

  const emptyMessage = filters.filterHotOnly
    ? '내 가망으로 표시한 건이 없습니다.'
    : filters.filterGoldDbOnly
    ? '골드DB 건이 없습니다.'
    : filters.listDateBasis === 'preferredMoveIn' && filters.datePreset !== 'all'
      ? '선택한 희망일 범위에 맞는 건이 없습니다.'
      : filters.phoneLock && crmPhoneAvailable
        ? 'CRM 연락처와 일치하는 부재·보류 건이 없습니다.'
        : '부재·보류 건이 없어요';

  return (
    <div className="flex min-h-0 flex-col gap-3">
      {msg ? (
        <p className="rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-fluid-xs text-green-800">
          {msg}
        </p>
      ) : null}
      {error ? (
        <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-fluid-xs text-red-700">
          {error}
        </p>
      ) : null}

      <FollowupListFilters
        compact
        filters={filters}
        defaultCollapsed
        listDateBasis={filters.listDateBasis}
        onListDateBasisChange={(v) => patchFilters({ listDateBasis: v })}
        datePreset={filters.datePreset}
        onDatePresetChange={(v) => patchFilters({ datePreset: v })}
        dateMonthKey={filters.dateMonthKey}
        onDateMonthKeyChange={(v) => patchFilters({ dateMonthKey: v })}
        dateDayKey={filters.dateDayKey}
        onDateDayKeyChange={(v) => patchFilters({ dateDayKey: v })}
        filterStatus={filters.filterStatus}
        onFilterStatusChange={(v) => patchFilters({ filterStatus: v })}
        filterCustomerName={filters.filterCustomerName}
        onFilterCustomerNameChange={(v) => patchFilters({ filterCustomerName: v })}
        filterGoldDbOnly={filters.filterGoldDbOnly}
        onFilterGoldDbOnlyChange={(v) => patchFilters({ filterGoldDbOnly: v })}
        showBooked={Boolean(filters.showBooked)}
        onShowBookedChange={(v) => patchFilters({ showBooked: v })}
        hiddenBookedCount={hiddenBookedCount}
        filterHotOnly={filters.filterHotOnly}
        hotCount={hotOpenCount}
        onFilterHotOnlyChange={(v) =>
          patchFilters({
            filterHotOnly: v,
            hotUserId: v ? filters.hotUserId : '',
            ...(v ? { datePreset: 'all' as const } : {}),
          })
        }
        hotUserId={isAdmin ? filters.hotUserId : ''}
        onHotUserIdChange={isAdmin ? (v) => patchFilters({ hotUserId: v }) : undefined}
        hotUserOptions={isAdmin && filters.filterHotOnly ? hotUsers : []}
        brandScope={
          filters.brandScope === 'work' && brandOptions.length >= 2 && operatingCompanyId
            ? operatingCompanyId
            : filters.brandScope
        }
        onBrandScopeChange={(v) => patchFilters({ brandScope: v })}
        showBrandScope
        brandOptions={brandOptions}
        phoneLock={filters.phoneLock}
        onPhoneLockChange={(v) => patchFilters({ phoneLock: v })}
        platform={filters.platform ?? ''}
        onPlatformChange={(v) => patchFilters({ platform: v })}
        crmPhoneAvailable={crmPhoneAvailable}
        listPage={listPage}
        listPageSize={listPageSize}
        total={total}
        onPageChange={handleListPageChange}
        onPageSizeChange={handleListPageSizeChange}
      />

      <div className="min-h-0 flex-1 overflow-hidden rounded-xl border border-slate-200 bg-white">
        <p className="border-b border-slate-100 px-3 py-1 text-fluid-2xs text-slate-500 lg:hidden">
          표는 좌우로 스크롤할 수 있습니다.
        </p>
        {shouldShowListBlockingLoading(loading, items.length) ? (
          <p className="px-3 py-6 text-center text-fluid-xs text-slate-500">불러오는 중…</p>
        ) : items.length === 0 ? (
          <p className="px-3 py-6 text-center text-fluid-xs text-slate-500">{emptyMessage}</p>
        ) : (
          <div className="max-h-[min(42vh,360px)] overflow-y-auto overscroll-contain">
            <FollowupListTable
              items={items}
              selectedId={selectedFollowupId}
              onSelect={selectRow}
              onOpenMemo={setMemoView}
              brandNameById={brandNameById}
              hotToken={token}
              hotEditable={!viewingOtherHot}
              onHotChanged={() => {
                void loadList({ silent: true });
                void loadHotSummary();
                window.dispatchEvent(new Event('crm-hot-summary-refresh'));
              }}
            />
          </div>
        )}
      </div>

      {!loading ? (
        <ListPaginationBar
          mode="nav"
          page={listPage}
          pageSize={listPageSize}
          total={total}
          onPageChange={handleListPageChange}
          onPageSizeChange={handleListPageSizeChange}
        />
      ) : null}

      {selected && draft ? (
        <div className="space-y-3 rounded-xl border border-amber-200/80 bg-amber-50/30 p-3">
          <FollowupBookingNote booking={selected.booking} variant="banner" />
          {callAskId === selected.id ? (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-rose-300 bg-white px-3 py-2 text-fluid-xs">
              <span className="font-semibold text-rose-800">이미 예약한 고객입니다. 그래도 전화를 걸까요?</span>
              <span className="ml-auto flex gap-1.5">
                <button
                  type="button"
                  onClick={() => setCallAskId(null)}
                  className="inline-flex h-7 items-center rounded-lg border border-slate-300 bg-white px-2.5 text-fluid-2xs font-semibold text-slate-700"
                >
                  걸지 않기
                </button>
                <button
                  type="button"
                  onClick={() => void handleCall(true)}
                  className="inline-flex h-7 items-center rounded-lg bg-rose-600 px-2.5 text-fluid-2xs font-semibold text-white hover:bg-rose-700"
                >
                  그래도 걸기
                </button>
              </span>
            </div>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleApply}
              className="inline-flex h-8 items-center whitespace-nowrap rounded-lg bg-emerald-600 px-3 text-fluid-xs font-semibold text-white hover:bg-emerald-700"
            >
              CRM 접수란으로 가져오기
            </button>
            <button
              type="button"
              onClick={() => void handleCall()}
              className="inline-flex h-8 items-center whitespace-nowrap rounded-lg border border-sky-200 bg-sky-50 px-3 text-fluid-xs font-semibold text-sky-800 hover:bg-sky-100"
            >
              전화
            </button>
            <SafePhoneExpiryBadge
              phones={[selected.customerPhone, selected.customerPhone2]}
              createdAt={selected.createdAt}
              className="self-center"
            />
            {selected.status !== 'FULFILLED' ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleDefer()}
                className="inline-flex h-8 items-center whitespace-nowrap rounded-lg border border-amber-300 bg-white px-3 text-fluid-xs font-semibold text-amber-900 hover:bg-amber-50 disabled:opacity-50"
              >
                부재+1 ({selected.deferCount})
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => void loadList()}
              className="ml-auto inline-flex h-8 items-center whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 text-fluid-xs text-slate-600 hover:bg-slate-50"
            >
              새로고침
            </button>
          </div>

          <div className="grid gap-3 md:grid-cols-[330px_minmax(0,1fr)]">
          <div className="grid grid-cols-2 content-start gap-x-2 gap-y-2">
            <label className="block col-span-2">
              <span className="mb-1 block text-fluid-2xs font-semibold text-slate-700">고객명</span>
              <input
                type="text"
                value={draft.customerName}
                onChange={(e) => setDraft((d) => (d ? { ...d, customerName: e.target.value } : d))}
                className="h-9 w-full rounded-lg border border-slate-300 px-2.5 text-fluid-sm"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-fluid-2xs font-semibold text-slate-700">닉네임</span>
              <input
                type="text"
                value={draft.nickname}
                onChange={(e) => setDraft((d) => (d ? { ...d, nickname: e.target.value } : d))}
                className="h-9 w-full rounded-lg border border-slate-300 px-2.5 text-fluid-sm"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-fluid-2xs font-semibold text-slate-700">상태</span>
              <select
                value={draft.status}
                onChange={(e) =>
                  setDraft((d) => (d ? { ...d, status: e.target.value as OrderFollowupStatus } : d))
                }
                className="h-9 w-full rounded-lg border border-slate-300 px-2.5 text-fluid-sm"
              >
                {/* 예약금 대기·입금 완료는 발주서 과정에서 저절로 바뀌는 상태 — 이미 그 상태인 건만 보여 준다 */}
                {ORDER_FOLLOWUP_MANUAL_STATUS_OPTIONS.some((opt) => opt.value === draft.status) ? null : (
                  <option value={draft.status}>{FOLLOWUP_LABEL_FOR_SELECT[draft.status]}</option>
                )}
                {ORDER_FOLLOWUP_MANUAL_STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-fluid-2xs font-semibold text-slate-700">연락처</span>
              <input
                type="text"
                value={draft.contactPhone}
                onChange={(e) => setDraft((d) => (d ? { ...d, contactPhone: e.target.value } : d))}
                className="h-9 w-full rounded-lg border border-slate-300 px-2.5 text-fluid-sm"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-fluid-2xs font-semibold text-slate-700">안심번호</span>
              <input
                type="text"
                value={draft.safePhone}
                onChange={(e) => setDraft((d) => (d ? { ...d, safePhone: e.target.value } : d))}
                className="h-9 w-full rounded-lg border border-slate-300 px-2.5 text-fluid-sm"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-fluid-2xs font-semibold text-slate-700">입주청소 희망일</span>
              <input
                type="date"
                value={draft.preferredMoveInCleanYmd}
                onChange={(e) =>
                  setDraft((d) => (d ? { ...d, preferredMoveInCleanYmd: e.target.value } : d))
                }
                className="h-9 w-full rounded-lg border border-slate-300 px-2.5 text-fluid-sm"
              />
            </label>
            <label className="flex items-end gap-2 pb-2">
              <input
                type="checkbox"
                checked={draft.goldDb}
                onChange={(e) => setDraft((d) => (d ? { ...d, goldDb: e.target.checked } : d))}
                className="rounded-lg border-slate-300"
              />
              <span className="text-fluid-xs font-medium text-slate-700">골드DB</span>
            </label>
            <div className="col-span-2">
              <FollowupIntakeExtrasFields
                compact
                disabled={busy}
                value={draft.intakeExtras}
                onChange={(patch) =>
                  setDraft((d) =>
                    d ? { ...d, intakeExtras: { ...d.intakeExtras, ...patch } } : d,
                  )
                }
              />
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => void saveDetail()}
              className="col-span-2 mt-1 inline-flex h-9 w-full items-center justify-center rounded-lg bg-slate-900 px-4 text-fluid-sm text-white disabled:opacity-50"
            >
              {busy ? '저장 중…' : '저장'}
            </button>
          </div>

          <div className="flex min-h-[220px] flex-col md:min-h-0">
            <div className="mb-1 flex items-center justify-between">
              <span className="text-fluid-2xs font-semibold text-slate-700">메모</span>
              <button
                type="button"
                onClick={() => setMemoView({ ...selected, memo: draft.memo })}
                className="inline-flex h-6 items-center gap-1 rounded-md border border-slate-300 bg-white px-2 text-fluid-2xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <svg aria-hidden viewBox="0 0 24 24" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
                </svg>
                크게 보기
              </button>
            </div>
            <textarea
              value={draft.memo}
              onChange={(e) => setDraft((d) => (d ? { ...d, memo: e.target.value } : d))}
              className="min-h-[200px] w-full flex-1 resize-y rounded-lg border border-slate-300 px-2.5 py-2 text-fluid-sm leading-relaxed"
            />
          </div>
          </div>
        </div>
      ) : null}

      {memoView
        ? createPortal(
            <div
              className="fixed inset-0 z-[220] flex items-center justify-center bg-black/40 p-4"
              role="dialog"
              aria-modal="true"
              aria-labelledby="crm-followup-memo-title"
            >
              <div className="max-h-[85vh] w-full max-w-2xl overflow-hidden rounded-2xl bg-white shadow-xl">
                <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
                  <h2 id="crm-followup-memo-title" className="text-fluid-sm font-semibold text-slate-900">
                    메모 — {memoView.customerName}
                  </h2>
                  <ModalCloseButton onClick={() => setMemoView(null)} />
                </div>
                <div className="max-h-[72vh] overflow-y-auto whitespace-pre-wrap break-words px-4 py-3 text-fluid-sm leading-relaxed text-slate-800">
                  {memoView.memo?.trim() || '—'}
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}

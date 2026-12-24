import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { fetchCardPaymentList, type CardPaymentListResponse, type CardPaymentRow } from '../../../api/cardPayment';
import { isAuthSessionExpiredError } from '../../../api/auth';
import { clearTeamToken } from '../../../stores/teamAuth';
import { YearMonthSelect, YmdSelect } from '../../ui/DateQuerySelects';
import { ListPaginationBar } from '../../ui/ListPaginationBar';
import { parseInquiryListPageSize, parseListPage, type InquiryListPageSize } from '../../../utils/listPagination';
import { kstTodayYmd } from '../../../utils/dateFormat';

type DatePreset = 'today' | 'month' | 'day' | 'all';

const STATUS_FILTERS: { id: string; label: string }[] = [
  { id: '', label: '전체' },
  { id: 'APPROVED', label: '결제완료' },
  { id: 'PENDING', label: '대기' },
  { id: 'CANCELLED', label: '취소' },
  { id: 'FAILED', label: '실패' },
];

function statusBadge(status: CardPaymentRow['status']): { label: string; cls: string } {
  switch (status) {
    case 'APPROVED':
      return { label: '결제완료', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' };
    case 'CANCELLED':
      return { label: '취소', cls: 'bg-slate-100 text-slate-600 border-slate-200' };
    case 'FAILED':
      return { label: '실패', cls: 'bg-rose-50 text-rose-800 border-rose-200' };
    case 'LINK_SENT':
      return { label: '결제 대기', cls: 'bg-amber-50 text-amber-900 border-amber-200' };
    default:
      return { label: '대기', cls: 'bg-amber-50 text-amber-900 border-amber-200' };
  }
}

function methodLabel(m: CardPaymentRow['method']): string {
  return m === 'KEYIN' ? '수기결제' : '결제 링크';
}

function won(n: number): string {
  return `${n.toLocaleString('ko-KR')}원`;
}

function kstMonthKeyNow(): string {
  return new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' }).slice(0, 7);
}

function formatKst(iso: string | null): string {
  if (!iso) return '';
  return new Date(iso).toLocaleString('ko-KR', {
    timeZone: 'Asia/Seoul',
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

/** 팀장 가계부 「카드결제」 탭 — 본인이 받은 카드결제만 */
export function TeamCardPaymentHistory({ token }: { token: string }) {
  const navigate = useNavigate();
  const [sp, setSp] = useSearchParams();
  const rawPreset = sp.get('cpPreset');
  const preset: DatePreset =
    rawPreset === 'today' || rawPreset === 'day' || rawPreset === 'all' ? rawPreset : 'month';
  const month = /^\d{4}-\d{2}$/.test(sp.get('cpMonth') ?? '') ? (sp.get('cpMonth') as string) : kstMonthKeyNow();
  const day = /^\d{4}-\d{2}-\d{2}$/.test(sp.get('cpDay') ?? '') ? (sp.get('cpDay') as string) : kstTodayYmd();
  const status = sp.get('cpStatus') ?? '';
  const page = parseListPage(sp.get('cpPage'));
  const pageSize = parseInquiryListPageSize(sp.get('cpPageSize'));

  const [data, setData] = useState<CardPaymentListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const patch = useCallback(
    (fn: (n: URLSearchParams) => void) =>
      setSp(
        (prev) => {
          const n = new URLSearchParams(prev);
          fn(n);
          return n;
        },
        { replace: true },
      ),
    [setSp],
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchCardPaymentList(token, {
        mine: 1,
        datePreset: preset,
        month: preset === 'month' ? month : undefined,
        day: preset === 'day' ? day : undefined,
        status: status || undefined,
        limit: pageSize,
        offset: (page - 1) * pageSize,
      });
      setData(res);
    } catch (e) {
      if (isAuthSessionExpiredError(e)) {
        clearTeamToken();
        navigate('/login', { replace: true, state: { sessionExpired: true } });
        return;
      }
      setError(e instanceof Error ? e.message : '카드결제 내역을 불러오지 못했습니다.');
    } finally {
      setLoading(false);
    }
  }, [token, preset, month, day, status, page, pageSize, navigate]);

  useEffect(() => {
    void load();
  }, [load]);

  const btn = (active: boolean) =>
    `min-h-8 rounded-lg border px-2.5 text-fluid-2xs font-medium transition-colors sm:text-fluid-xs ${
      active ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
    }`;

  const items = data?.items ?? [];
  const summary = data?.summary;
  const pendingCount = useMemo(
    () => items.filter((r) => r.status === 'DRAFT' || r.status === 'AWAITING_PG' || r.status === 'LINK_SENT').length,
    [items],
  );

  return (
    <div className="flex flex-col gap-2 sm:gap-3">
      <div className="rounded-xl border border-slate-200 bg-white p-2 sm:rounded-2xl sm:p-4">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-fluid-2xs font-medium text-slate-500 sm:text-fluid-xs">결제일</span>
          {(
            [
              ['today', '당일'],
              ['month', '월별'],
              ['day', '날짜'],
              ['all', '전체'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={btn(preset === id)}
              onClick={() =>
                patch((n) => {
                  n.set('cpPreset', id);
                  n.delete('cpPage');
                })
              }
            >
              {label}
            </button>
          ))}
          {preset === 'month' ? (
            <YearMonthSelect
              value={month}
              onChange={(v) =>
                patch((n) => {
                  n.set('cpMonth', v);
                  n.delete('cpPage');
                })
              }
            />
          ) : null}
          {preset === 'day' ? (
            <YmdSelect
              value={day}
              onChange={(v) =>
                patch((n) => {
                  n.set('cpDay', v);
                  n.delete('cpPage');
                })
              }
            />
          ) : null}
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {STATUS_FILTERS.map((f) => (
            <button
              key={f.id || 'all'}
              type="button"
              className={btn(status === f.id)}
              onClick={() =>
                patch((n) => {
                  if (f.id) n.set('cpStatus', f.id);
                  else n.delete('cpStatus');
                  n.delete('cpPage');
                })
              }
            >
              {f.label}
            </button>
          ))}
        </div>

        {summary ? (
          <div className="mt-3 grid grid-cols-2 gap-2 sm:gap-3">
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-2">
              <p className="text-fluid-2xs text-emerald-800">결제완료 합계</p>
              <p className="text-fluid-sm font-bold tabular-nums text-emerald-950">{won(summary.amountWon)}</p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2">
              <p className="text-fluid-2xs text-slate-600">결제완료 건수</p>
              <p className="text-fluid-sm font-bold tabular-nums text-slate-900">{summary.approvedCount}건</p>
            </div>
          </div>
        ) : null}
      </div>

      {error ? (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-fluid-2xs text-red-900 sm:text-fluid-sm">
          {error}
        </div>
      ) : null}

      <div className="rounded-xl border border-slate-200 bg-white sm:rounded-2xl">
        {loading && !data ? (
          <p className="px-3 py-8 text-center text-fluid-sm text-slate-500">불러오는 중…</p>
        ) : items.length === 0 ? (
          <p className="px-3 py-8 text-center text-fluid-sm text-slate-500">이 기간에 받은 카드결제가 없어요.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {items.map((r) => {
              const b = statusBadge(r.status);
              return (
                <li key={r.id} className="flex flex-col gap-1 px-3 py-2.5 sm:px-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate text-fluid-sm font-semibold text-slate-900">
                      {r.customerName || '고객'}
                    </span>
                    <span className="shrink-0 text-fluid-sm font-bold tabular-nums text-slate-900">{won(r.amountWon)}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-fluid-2xs text-slate-600">
                    <span className={`rounded-md border px-1.5 py-0.5 font-medium ${b.cls}`}>{b.label}</span>
                    <span>{methodLabel(r.method)}</span>
                    <span className="tabular-nums">{formatKst(r.paidAt ?? r.createdAt)}</span>
                    {r.cardLast4 ? <span className="tabular-nums">카드 ····{r.cardLast4}</span> : null}
                    {r.approvalNo ? <span className="tabular-nums">승인 {r.approvalNo}</span> : null}
                    {r.inquiryNumber ? <span className="tabular-nums">접수 {r.inquiryNumber}</span> : null}
                  </div>
                  {r.status === 'FAILED' && r.failReason ? (
                    <p className="text-fluid-2xs text-rose-700">{r.failReason}</p>
                  ) : null}
                  {r.pgReceiptUrl && r.status === 'APPROVED' ? (
                    <a
                      href={r.pgReceiptUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="self-start text-fluid-2xs font-medium text-sky-700 underline underline-offset-2"
                    >
                      카드 영수증 보기
                    </a>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {data && data.total > 0 ? (
        <ListPaginationBar
          compact
          page={page}
          pageSize={pageSize}
          total={data.total}
          onPageChange={(p) =>
            patch((n) => {
              if (p <= 1) n.delete('cpPage');
              else n.set('cpPage', String(p));
            })
          }
          onPageSizeChange={(s: InquiryListPageSize) =>
            patch((n) => {
              n.set('cpPageSize', String(s));
              n.delete('cpPage');
            })
          }
        />
      ) : null}
      {pendingCount > 0 ? (
        <p className="px-1 text-fluid-2xs text-slate-500">대기 건은 고객이 결제 링크에서 결제를 마치면 결제완료로 바뀌어요.</p>
      ) : null}
    </div>
  );
}

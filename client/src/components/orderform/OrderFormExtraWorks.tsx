import { useState } from 'react';
import {
  ORDER_FORM_EXTRA_WORK_MAX_LINES,
  ORDER_FORM_EXTRA_WORK_NAME_MAX,
  type OrderFormExtraWorkLine,
} from '@shared/orderFormExtraWorks';
import type { ExtraWorkNameSuggestion } from '../../api/orderform';
import {
  ORDER_FORM_CLEANING_KIND_OPTIONS,
  type OrderFormCleaningKind,
} from '@shared/orderFormCleaningKind';
import { applyManwonUnitZeros, parseIssueAmountWon } from '../../utils/orderFormIssueAmountInput';

/** 발급 화면에서 적는 중인 추가 시공 한 줄 — 금액은 글자 그대로 둔다 */
export type IssueExtraWorkRow = { name: string; amount: string };

export function issueExtraWorkLines(rows: IssueExtraWorkRow[]): OrderFormExtraWorkLine[] {
  return rows
    .map((row) => ({ name: row.name.trim(), amountWon: parseIssueAmountWon(row.amount) }))
    .filter((line) => line.name.length > 0);
}

/** 이름 없이 금액만 적었거나, 이름은 있는데 금액이 0인 줄을 찾아 안내 문구를 돌려준다 */
export function issueExtraWorkRowsError(rows: IssueExtraWorkRow[]): string | null {
  for (const row of rows) {
    const name = row.name.trim();
    const won = parseIssueAmountWon(row.amount);
    if (!name && won > 0) return '추가 시공 이름을 적어 주세요.';
    if (name && won <= 0) return `「${name}」 추가 금액을 적어 주세요.`;
  }
  return null;
}

const won = (n: number) => n.toLocaleString('ko-KR');

function IconClose() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}

/** 「눌러서 넣기」에 한 번에 보여 주는 이름 수 — 나머지는 「더 보기」 */
const NAME_CHIPS_COLLAPSED = 8;

/**
 * 총금액 · 청소 종류 금액 · 추가 ①② · 예약금 · 잔금 — 어느 화면에서나 같은 모양으로 보여 주는 금액 표.
 * 추가 시공이 없으면 총금액·예약금·잔금만 나온다.
 */
export function OrderFormAmountTable({
  baseLabel,
  baseAmountWon,
  extraWorks,
  totalAmountWon,
  depositAmountWon,
  balanceAmountWon,
  tone = 'light',
  className = '',
}: {
  baseLabel: string;
  baseAmountWon: number | null | undefined;
  extraWorks: OrderFormExtraWorkLine[] | null | undefined;
  totalAmountWon: number;
  depositAmountWon: number | null | undefined;
  balanceAmountWon: number | null | undefined;
  tone?: 'light' | 'dark';
  className?: string;
}) {
  const lines = extraWorks ?? [];
  const dark = tone === 'dark';
  const sub = dark ? 'text-gray-300' : 'text-gray-700';
  const extra = dark ? 'text-violet-200' : 'text-violet-700';
  const otherDiff = amountTableOtherDiff(baseAmountWon, lines, totalAmountWon);
  return (
    <dl
      className={`space-y-1 text-fluid-xs tabular-nums ${dark ? 'rounded-lg bg-gray-900 px-3 py-2.5 text-white' : 'text-gray-900'} ${className}`}
    >
      <div className="flex items-baseline justify-between gap-3 text-sm font-bold">
        <dt>총금액</dt>
        <dd>{won(totalAmountWon)}원</dd>
      </div>
      {lines.length > 0 ? (
        <>
          <div className={`flex items-baseline justify-between gap-3 pl-2.5 ${sub}`}>
            <dt className="min-w-0 break-keep">{baseLabel}</dt>
            <dd className="shrink-0">{baseAmountWon != null ? `${won(baseAmountWon)}원` : '-'}</dd>
          </div>
          {lines.map((line, index) => (
            <div key={`${line.name}-${index}`} className={`flex items-baseline justify-between gap-3 pl-2.5 ${extra}`}>
              <dt className="min-w-0 break-keep">
                추가 {extraWorkOrdinal(index)} {line.name}
              </dt>
              <dd className="shrink-0">{won(line.amountWon)}원</dd>
            </div>
          ))}
          {otherDiff !== 0 ? (
            <div className={`flex items-baseline justify-between gap-3 pl-2.5 ${sub}`}>
              <dt>그 밖의 변경</dt>
              <dd className="shrink-0">
                {otherDiff > 0 ? '+' : '-'}
                {won(Math.abs(otherDiff))}원
              </dd>
            </div>
          ) : null}
        </>
      ) : null}
      {depositAmountWon != null || balanceAmountWon != null ? (
        <div className={`mt-1 space-y-1 border-t pt-1.5 ${dark ? 'border-gray-700' : 'border-gray-200'}`}>
          {depositAmountWon != null ? (
            <div className="flex items-baseline justify-between gap-3">
              <dt>예약금</dt>
              <dd>{won(depositAmountWon)}원</dd>
            </div>
          ) : null}
          {balanceAmountWon != null ? (
            <div className="flex items-baseline justify-between gap-3 font-bold">
              <dt>잔금</dt>
              <dd>{won(balanceAmountWon)}원</dd>
            </div>
          ) : null}
        </div>
      ) : null}
    </dl>
  );
}

/** ①②③… — 10줄을 넘는 일은 없지만 넘으면 숫자로 */
export function extraWorkOrdinal(index: number): string {
  const marks = '①②③④⑤⑥⑦⑧⑨⑩';
  return marks[index] ?? `${index + 1}.`;
}

/** 금액 표를 글로 — 「정보 보기 · 복사」 등에 쓴다 */
export function orderFormAmountTableRows(input: {
  baseLabel: string;
  baseAmountWon: number | null | undefined;
  extraWorks: OrderFormExtraWorkLine[] | null | undefined;
  /** 지금 총금액 — 발급 뒤 총금액만 따로 고쳐 합이 안 맞으면 그 차이를 한 줄로 보여 준다 */
  totalAmountWon?: number | null;
}): Array<{ label: string; value: string }> {
  const lines = input.extraWorks ?? [];
  if (lines.length === 0) return [];
  const diff = amountTableOtherDiff(input.baseAmountWon, lines, input.totalAmountWon);
  return [
    { label: input.baseLabel, value: input.baseAmountWon != null ? `${won(input.baseAmountWon)}원` : '-' },
    ...lines.map((line, index) => ({
      label: `추가 ${extraWorkOrdinal(index)} ${line.name}`,
      value: `${won(line.amountWon)}원`,
    })),
    ...(diff ? [{ label: '그 밖의 변경', value: `${diff > 0 ? '+' : '-'}${won(Math.abs(diff))}원` }] : []),
  ];
}

/** 총금액 − (기본 청소 금액 + 추가 시공 합계). 발급 뒤 총금액이 따로 바뀐 만큼이며, 맞으면 0 */
export function amountTableOtherDiff(
  baseAmountWon: number | null | undefined,
  extraWorks: OrderFormExtraWorkLine[],
  totalAmountWon: number | null | undefined,
): number {
  if (baseAmountWon == null || totalAmountWon == null || extraWorks.length === 0) return 0;
  return totalAmountWon - baseAmountWon - extraWorks.reduce((sum, line) => sum + line.amountWon, 0);
}

/** 이름을 누르거나 직접 적어 추가 시공 줄을 만드는 입력 — 발급 화면과 CRM 견적이 같이 쓴다 */
export function ExtraWorkRowsEditor({
  rows,
  onRowsChange,
  suggestions,
  inputCls,
  compact,
}: {
  rows: IssueExtraWorkRow[];
  onRowsChange: (next: IssueExtraWorkRow[]) => void;
  suggestions: ExtraWorkNameSuggestion[];
  inputCls: string;
  compact?: boolean;
}) {
  const [showAllNames, setShowAllNames] = useState(false);
  const setRow = (index: number, patch: Partial<IssueExtraWorkRow>) =>
    onRowsChange(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  const full = rows.length >= ORDER_FORM_EXTRA_WORK_MAX_LINES;
  const usedNames = new Set(rows.map((row) => row.name.replace(/\s+/g, '')));
  const pickName = (item: ExtraWorkNameSuggestion) => {
    const amount = item.lastAmountWon != null && item.lastAmountWon > 0 ? String(item.lastAmountWon) : '';
    const emptyIndex = rows.findIndex((row) => !row.name.trim() && !row.amount.trim());
    if (emptyIndex >= 0) setRow(emptyIndex, { name: item.name, amount });
    else if (!full) onRowsChange([...rows, { name: item.name, amount }]);
  };
  const chips = showAllNames ? suggestions : suggestions.slice(0, NAME_CHIPS_COLLAPSED);

  return (
    <div className="space-y-2">
      {rows.length > 0 ? (
        <div className="space-y-2">
          {rows.map((row, index) => (
            <div
              key={index}
              className={`grid items-center gap-1.5 ${
                compact
                  ? 'grid-cols-[minmax(0,1fr)_6.5rem_auto]'
                  : 'grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,1fr)_9rem_auto_auto]'
              }`}
            >
              <input
                type="text"
                aria-label={`추가 시공 ${index + 1} 이름`}
                className={inputCls}
                placeholder="예: 곰팡이제거"
                maxLength={ORDER_FORM_EXTRA_WORK_NAME_MAX}
                value={row.name}
                onChange={(e) => setRow(index, { name: e.target.value })}
              />
              <button
                type="button"
                aria-label="이 줄 지우기"
                onClick={() => onRowsChange(rows.filter((_, i) => i !== index))}
                className={`inline-flex h-9 w-9 items-center justify-center rounded text-gray-500 hover:bg-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gray-400 ${
                  compact ? 'order-last' : 'sm:order-last'
                }`}
              >
                <IconClose />
              </button>
              <input
                type="text"
                inputMode="numeric"
                aria-label={`추가 시공 ${index + 1} 금액`}
                className={`${inputCls} text-right tabular-nums`}
                placeholder="금액"
                value={row.amount}
                onChange={(e) => setRow(index, { amount: e.target.value.replace(/[^\d,]/g, '') })}
              />
              {compact ? null : (
                <button
                  type="button"
                  onClick={() => setRow(index, { amount: applyManwonUnitZeros(row.amount) })}
                  className="rounded-md border border-sky-600 bg-sky-50 px-2 py-1.5 text-fluid-2xs font-semibold text-sky-900 hover:bg-sky-100"
                >
                  단위만원
                </button>
              )}
            </div>
          ))}
        </div>
      ) : null}

      {full ? (
        <p className="text-fluid-2xs text-gray-500">추가 시공은 {ORDER_FORM_EXTRA_WORK_MAX_LINES}줄까지 넣을 수 있어요.</p>
      ) : (
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => onRowsChange([...rows, { name: '', amount: '' }])}
            className="inline-flex min-h-[2rem] items-center rounded-full bg-violet-700 px-3 text-fluid-xs font-semibold text-white hover:bg-violet-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
          >
            + 추가 시공
          </button>
          {chips.length > 0 ? <span className="text-fluid-2xs text-gray-500">눌러서 넣기</span> : null}
          {chips.map((item) => {
            const used = usedNames.has(item.name.replace(/\s+/g, ''));
            return (
              <button
                key={`${item.kind}:${item.name}`}
                type="button"
                disabled={used}
                onClick={() => pickName(item)}
                className={`inline-flex min-h-[2rem] items-center rounded-full border px-2.5 text-fluid-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 ${
                  used
                    ? 'border-violet-300 bg-violet-100 font-medium text-violet-800'
                    : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50'
                }`}
              >
                {item.name}
              </button>
            );
          })}
          {suggestions.length > NAME_CHIPS_COLLAPSED ? (
            <button
              type="button"
              onClick={() => setShowAllNames((v) => !v)}
              className="inline-flex min-h-[2rem] items-center rounded-full border border-violet-200 bg-white px-2.5 text-fluid-xs font-medium text-violet-700 hover:bg-violet-50"
            >
              {showAllNames ? '접기' : '더 보기'}
            </button>
          ) : null}
        </div>
      )}
    </div>
  );
}

/** 발급 금액 상자 안 — 추가 시공 줄과 금액 표 */
export function OrderFormIssueExtraWorksBox({
  rows,
  onRowsChange,
  cleaningKind,
  onCleaningKindChange,
  baseAmountWon,
  depositWon,
  inputCls,
  suggestions = [],
  tableClassName,
}: {
  /** 금액 표에 붙일 모양 — 넓은 발급 화면은 오른쪽에 표가 따로 있어 여기 표를 감춘다 */
  tableClassName?: string;
  rows: IssueExtraWorkRow[];
  onRowsChange: (next: IssueExtraWorkRow[]) => void;
  cleaningKind: OrderFormCleaningKind;
  onCleaningKindChange: (next: OrderFormCleaningKind) => void;
  baseAmountWon: number;
  depositWon: number;
  inputCls: string;
  suggestions?: ExtraWorkNameSuggestion[];
}) {
  const lines = issueExtraWorkLines(rows);
  const extraSum = lines.reduce((sum, line) => sum + line.amountWon, 0);
  const total = baseAmountWon + extraSum;
  const kindLabel = ORDER_FORM_CLEANING_KIND_OPTIONS.find((o) => o.value === cleaningKind)?.label ?? '기본 청소';

  return (
    <div className="space-y-2">
      <div className="space-y-2.5 rounded-lg border border-violet-200 bg-white p-2.5 sm:p-3">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <span className="text-xs font-bold text-violet-800">추가 시공</span>
          <span className="text-fluid-2xs text-gray-500">이름을 누르거나 직접 적어요. 금액은 언제든 고칠 수 있어요.</span>
        </div>
        <ExtraWorkRowsEditor rows={rows} onRowsChange={onRowsChange} suggestions={suggestions} inputCls={inputCls} />
        {rows.length > 0 ? (
          <label className="flex flex-wrap items-center gap-2 text-fluid-2xs text-gray-600">
            기본 청소 종류
            <select
              value={cleaningKind}
              onChange={(e) => onCleaningKindChange(e.target.value as OrderFormCleaningKind)}
              className="h-8 rounded border border-gray-300 bg-white px-2 text-fluid-xs text-gray-900"
            >
              {ORDER_FORM_CLEANING_KIND_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </div>

      {rows.length > 0 ? (
        <OrderFormAmountTable
          tone="dark"
          className={tableClassName}
          baseLabel={kindLabel}
          baseAmountWon={baseAmountWon}
          extraWorks={lines}
          totalAmountWon={total}
          depositAmountWon={depositWon}
          balanceAmountWon={Math.max(0, total - depositWon)}
        />
      ) : null}
    </div>
  );
}

/** 고객 발주서 첫 화면 — 기본 청소와 함께 받는 추가 시공을 한 카드로 보여 준다 */
export function OrderFormPackageSummary({
  brandName,
  baseLabel,
  baseHint,
  baseAmountWon,
  extraWorks,
  totalAmountWon,
  depositAmountWon,
  balanceAmountWon,
}: {
  brandName?: string | null;
  baseLabel: string;
  baseHint?: string | null;
  baseAmountWon: number | null;
  extraWorks: OrderFormExtraWorkLine[];
  totalAmountWon: number;
  depositAmountWon: number;
  balanceAmountWon: number;
}) {
  const count = extraWorks.length + 1;
  return (
    <div className="space-y-3">
      <p className="text-fluid-sm leading-relaxed text-slate-500">
        {brandName ? `${brandName}에서 ` : ''}
        {count === 2 ? '두 가지' : `${count}가지`} 청소를 함께 진행합니다.
      </p>
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_8px_24px_rgba(15,23,42,0.06)]">
        <div className="flex items-start gap-3.5 px-4 pb-4 pt-[1.125rem]">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] bg-slate-900 text-white" aria-hidden>
            <svg className="h-[22px] w-[22px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 11l9-7 9 7" />
              <path d="M5 10v10h14V10" />
              <path d="M10 20v-6h4v6" />
            </svg>
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-fluid-2xs font-bold text-slate-600">기본 청소</span>
            <span className="block break-keep text-lg font-extrabold text-slate-900">{baseLabel}</span>
            {baseHint ? <span className="block whitespace-pre-line text-fluid-xs text-slate-500">{baseHint}</span> : null}
          </span>
          {baseAmountWon != null ? (
            <span className="shrink-0 pt-[1.125rem] text-fluid-sm font-bold tabular-nums text-slate-900">{won(baseAmountWon)}원</span>
          ) : null}
        </div>

        {extraWorks.map((line, index) => (
          <div key={`${line.name}-${index}`}>
            <div className="flex items-center gap-2.5 px-4" aria-hidden>
              <span className="h-px flex-1 bg-slate-200" />
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-violet-700 text-white">
                <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
                  <path d="M12 5v14M5 12h14" />
                </svg>
              </span>
              <span className="h-px flex-1 bg-slate-200" />
            </div>
            <div className="flex items-start gap-3.5 px-4 py-4">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] bg-violet-100 text-violet-700" aria-hidden>
                <svg className="h-[22px] w-[22px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 3l1.8 4.6L18 9l-4.2 1.4L12 15l-1.8-4.6L6 9l4.2-1.4z" />
                  <path d="M18.5 15l.8 2 .2.2 2 .8-2 .8-.2.2-.8 2-.8-2-.2-.2-2-.8 2-.8.2-.2z" />
                </svg>
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-fluid-2xs font-bold text-violet-700">함께 받는 추가 시공</span>
                <span className="block break-keep text-lg font-extrabold text-slate-900">{line.name}</span>
              </span>
              <span className="shrink-0 pt-[1.125rem] text-fluid-sm font-bold tabular-nums text-slate-900">{won(line.amountWon)}원</span>
            </div>
          </div>
        ))}

        <div className="space-y-1.5 bg-slate-900 px-4 py-4 text-white">
          <div className="flex items-baseline justify-between">
            <span className="text-fluid-sm font-medium text-slate-300">총 견적</span>
            <span className="text-2xl font-extrabold tabular-nums">{won(totalAmountWon)}원</span>
          </div>
          <div className="flex flex-wrap justify-between gap-x-3 text-fluid-xs tabular-nums text-slate-300">
            <span>{depositAmountWon > 0 ? `예약금 ${won(depositAmountWon)}원` : '예약금 없음'}</span>
            <span>청소 당일 잔금 {won(balanceAmountWon)}원</span>
          </div>
        </div>
      </div>
      <p className="px-1 text-fluid-xs leading-relaxed text-slate-500">
        내용이 다르면 담당자에게 알려 주세요. 다음 화면부터 주소와 일정을 적습니다.
      </p>
    </div>
  );
}

/** 금액 안내·목록에 쓰는 한 줄 요약. 예: 「입주청소 240,000 + 인테리어 청소 100,000」 */
export function extraWorksBreakdownText(
  baseLabel: string,
  baseAmountWon: number | null | undefined,
  extraWorks: OrderFormExtraWorkLine[] | null | undefined,
): string {
  if (!extraWorks?.length) return '';
  const head = baseAmountWon != null ? `${baseLabel} ${won(baseAmountWon)}원` : baseLabel;
  return [head, ...extraWorks.map((line) => `${line.name} ${won(line.amountWon)}원`)].join(' + ');
}

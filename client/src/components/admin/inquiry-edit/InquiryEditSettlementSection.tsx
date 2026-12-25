import { useEffect, useState, type Dispatch, type RefObject, type SetStateAction } from 'react';
import { getToken } from '../../../stores/auth';
import { getExtraWorkNameSuggestions, type ExtraWorkNameSuggestion } from '../../../api/orderform';
import type { ScheduleItem } from '../../../api/schedule';
import { formatAssignableUserLabel, type UserItem } from '../../../api/users';
import { HelpTooltip } from '../../ui/HelpTooltip';
import { isActivePartnerShareSource } from '../../../utils/tenantShareSettlement';
import type { DbMarketplaceExchangePrefill } from '../InquiryDbMarketplaceSellPanel';
import { InquiryDbMarketplaceSellPanel } from '../InquiryDbMarketplaceSellPanel';
import { PartnerReceivedBanner } from '../PartnerReceivedBanner';
import { MarketplaceHandoffBuyerBanner } from '../MarketplaceHandoffBuyerBanner';
import { TenantInquiryShareBadge } from '../TenantInquiryShareBadge';
import type { ProfessionalSpecialtyOption, ProfessionalOptionSelection } from '../../../constants/professionalSpecialtyOptions';
import { AdminScheduleDetailSection } from './AdminScheduleDetailSection';
import { InquiryEditProfessionalOptionsPanel } from './InquiryEditProfessionalOptionsPanel';
import {
  inqEditAmountRow,
  inqEditInput,
  inqEditLabel,
  inqEditPartnerExternalRow,
} from './inquiryEditFormClasses';
import type { InquiryEditFormFields } from './inquiryEditTypes';
import { cleaningKindOption } from '@shared/orderFormCleaningKind';
import {
  ExtraWorkRowsEditor,
  OrderFormAmountTable,
  issueExtraWorkLines,
  type IssueExtraWorkRow,
} from '../../orderform/OrderFormExtraWorks';

/** 금액 칸 글자 → 원. 비었거나 숫자가 아니면 null */
function wonOf(text: string): number | null {
  const n = Number.parseInt(text.replace(/,/g, '').trim(), 10);
  return Number.isFinite(n) ? n : null;
}

/** 접수 수정 — 금액 구분 표와 「추가 시공 고치기」 */
function InquiryEditExtraWorksBox({
  item,
  editForm,
  setEditForm,
}: {
  item: ScheduleItem;
  editForm: InquiryEditFormFields;
  setEditForm: Dispatch<SetStateAction<InquiryEditFormFields>>;
}) {
  const of = item.orderForm!;
  const [names, setNames] = useState<ExtraWorkNameSuggestion[]>([]);
  const editing = editForm.extraWorkRows != null;
  useEffect(() => {
    if (!editing || names.length > 0) return;
    const token = getToken();
    if (!token) return;
    let alive = true;
    void getExtraWorkNameSuggestions(token).then((items) => {
      if (alive) setNames(items);
    });
    return () => {
      alive = false;
    };
  }, [editing, names.length]);

  const baseLabel = cleaningKindOption(of.prefillAnswers?.cleaningKind)?.label ?? '기본 청소';
  const savedLines = of.extraWorks ?? [];
  const total = wonOf(editForm.amountTotal) ?? item.serviceTotalAmount ?? of.totalAmount;
  const deposit = wonOf(editForm.amountDeposit) ?? item.serviceDepositAmount ?? of.depositAmount;
  const balance = wonOf(editForm.amountBalance) ?? item.serviceBalanceAmount ?? of.balanceAmount;

  /** 줄·기본 금액이 바뀌면 총금액과 잔금을 다시 계산해 위 칸에 넣는다 */
  const applyRows = (rows: IssueExtraWorkRow[], baseText: string) => {
    const base = wonOf(baseText) ?? 0;
    const nextTotal = base + issueExtraWorkLines(rows).reduce((sum, line) => sum + line.amountWon, 0);
    setEditForm((p) => ({
      ...p,
      extraWorkRows: rows,
      extraBaseAmount: baseText,
      amountTotal: String(nextTotal),
      amountBalance: String(Math.max(0, nextTotal - (wonOf(p.amountDeposit) ?? 0))),
    }));
  };
  const startEdit = () => {
    const base = savedLines.length > 0 ? (of.baseAmount ?? 0) : total;
    applyRows(
      savedLines.length > 0 ? savedLines.map((line) => ({ name: line.name, amount: String(line.amountWon) })) : [{ name: '', amount: '' }],
      String(base ?? 0),
    );
  };

  if (!editing && savedLines.length === 0) {
    return (
      <button
        type="button"
        onClick={startEdit}
        className="self-start rounded text-fluid-xs font-semibold text-violet-700 hover:text-violet-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
      >
        + 추가 시공 넣기
      </button>
    );
  }

  const rows = editForm.extraWorkRows ?? [];
  return (
    <div className="space-y-2 rounded-lg border border-violet-200 bg-violet-50/50 px-3 py-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-fluid-2xs font-bold text-violet-800">금액 구분 — 발급 때 넣은 추가 시공 포함</p>
        {editing ? null : (
          <button
            type="button"
            onClick={startEdit}
            className="rounded-full border border-violet-300 bg-white px-2.5 py-1 text-fluid-2xs font-semibold text-violet-700 hover:bg-violet-50"
          >
            추가 시공 고치기
          </button>
        )}
      </div>
      {editing ? (
        <div className="space-y-2">
          <label className="block">
            <span className={inqEditLabel}>{baseLabel} 금액 (원)</span>
            <input
              value={editForm.extraBaseAmount ?? ''}
              onChange={(e) => applyRows(rows, e.target.value.replace(/[^\d,]/g, ''))}
              className={`${inqEditInput} text-right tabular-nums`}
              inputMode="numeric"
            />
          </label>
          <ExtraWorkRowsEditor
            rows={rows}
            onRowsChange={(next) => applyRows(next, editForm.extraBaseAmount ?? '')}
            suggestions={names}
            inputCls={inqEditInput}
            compact
          />
          <p className="text-fluid-2xs text-gray-600">
            줄을 고치면 위 총액과 잔금이 자동으로 바뀝니다. 아래 「저장」을 눌러야 반영됩니다.
          </p>
        </div>
      ) : null}
      <OrderFormAmountTable
        baseLabel={baseLabel}
        baseAmountWon={editing ? (wonOf(editForm.extraBaseAmount ?? '') ?? 0) : (of.baseAmount ?? null)}
        extraWorks={editing ? issueExtraWorkLines(rows) : savedLines}
        totalAmountWon={total}
        depositAmountWon={deposit}
        balanceAmountWon={balance}
      />
    </div>
  );
}

type TenantSharePartnership = {
  id: string;
  partner: { name: string };
};

export type InquiryEditSettlementSectionProps = {
  isCreate: boolean;
  item: ScheduleItem | null | undefined;
  editForm: InquiryEditFormFields;
  setEditForm: Dispatch<SetStateAction<InquiryEditFormFields>>;
  resolvedExternalLeadId: string;
  activeNativePartnerShareSource: boolean;
  externalLegacyShareSource: boolean;
  externalPartnerBlocksShare: boolean;
  assignableTeamLeaders: UserItem[];
  externalPartnerOptions: UserItem[];
  hasTenantExchange: boolean;
  hasDbMarketplace: boolean;
  hasExternalCo: boolean;
  handleRegisterViaMarketplace: () => void;
  tenantShareEditFee: string;
  setTenantShareEditFee: (v: string) => void;
  tenantShareFeeBusy: boolean;
  handleTenantShareFeeSave: () => void | Promise<void>;
  tenantShareRevokeBusy: boolean;
  handleTenantShareRevoke: () => void | Promise<void>;
  tenantSharePartnerships: TenantSharePartnership[];
  tenantSharePartnershipId: string;
  setTenantSharePartnershipId: (v: string) => void;
  tenantShareTransferFee: string;
  setTenantShareTransferFee: (v: string) => void;
  tenantShareCustomerScheduleOnly: boolean;
  setTenantShareCustomerScheduleOnly: (v: boolean) => void;
  tenantShareBusy: boolean;
  handleTenantShare: () => void | Promise<void>;
  marketplacePanelRef: RefObject<HTMLDivElement | null>;
  marketplaceExchangePrefill: DbMarketplaceExchangePrefill | null | undefined;
  onInquiryRefresh?: () => void;
  professionalCatalog: ProfessionalSpecialtyOption[];
  savedProfSelections?: ProfessionalOptionSelection[];
  profCatOpen: Record<string, boolean>;
  setProfCatOpen: Dispatch<SetStateAction<Record<string, boolean>>>;
  professionalCatalogLoading?: boolean;
  professionalCatalogLoadError?: boolean;
  onRefetchProfessionalCatalog?: () => void;
  showProfessionalOptions?: boolean;
};

export function InquiryEditSettlementSection({
  isCreate,
  item,
  editForm,
  setEditForm,
  resolvedExternalLeadId,
  activeNativePartnerShareSource,
  externalLegacyShareSource,
  externalPartnerBlocksShare,
  assignableTeamLeaders,
  externalPartnerOptions,
  hasTenantExchange,
  hasDbMarketplace,
  hasExternalCo,
  handleRegisterViaMarketplace,
  tenantShareEditFee,
  setTenantShareEditFee,
  tenantShareFeeBusy,
  handleTenantShareFeeSave,
  tenantShareRevokeBusy,
  handleTenantShareRevoke,
  tenantSharePartnerships,
  tenantSharePartnershipId,
  setTenantSharePartnershipId,
  tenantShareTransferFee,
  setTenantShareTransferFee,
  tenantShareCustomerScheduleOnly,
  setTenantShareCustomerScheduleOnly,
  tenantShareBusy,
  handleTenantShare,
  marketplacePanelRef,
  marketplaceExchangePrefill,
  onInquiryRefresh,
  professionalCatalog,
  savedProfSelections,
  profCatOpen,
  setProfCatOpen,
  professionalCatalogLoading,
  professionalCatalogLoadError,
  onRefetchProfessionalCatalog,
  showProfessionalOptions = true,
}: InquiryEditSettlementSectionProps) {
  return (
    <AdminScheduleDetailSection title="정산 · 옵션" sectionAnchor="settlement">
      <div className="space-y-2">
        <div className={inqEditAmountRow}>
          <div>
            <label className={inqEditLabel}>총액 (원)</label>
            <input
              value={editForm.amountTotal}
              onChange={(e) => setEditForm((p) => ({ ...p, amountTotal: e.target.value }))}
              className={`${inqEditInput} text-right tabular-nums`}
              inputMode="numeric"
              placeholder="0"
            />
          </div>
          <div>
            <label className={inqEditLabel}>예약금 (원)</label>
            <input
              value={editForm.amountDeposit}
              onChange={(e) => setEditForm((p) => ({ ...p, amountDeposit: e.target.value }))}
              className={`${inqEditInput} text-right tabular-nums`}
              inputMode="numeric"
            />
          </div>
          <div>
            <label className={inqEditLabel}>잔금 (원)</label>
            <input
              value={editForm.amountBalance}
              onChange={(e) => setEditForm((p) => ({ ...p, amountBalance: e.target.value }))}
              className={`${inqEditInput} text-right tabular-nums`}
              inputMode="numeric"
            />
          </div>
        </div>
        {item?.orderForm ? (
          <InquiryEditExtraWorksBox item={item} editForm={editForm} setEditForm={setEditForm} />
        ) : null}
        {hasExternalCo ? (
        <div className={inqEditPartnerExternalRow}>
          <div>
            <label className={`${inqEditLabel} inline-flex items-center gap-1`}>
              타업체 담당
              <HelpTooltip
                text={
                  activeNativePartnerShareSource
                    ? '파트너 연계 중에는 타업체 담당을 지정할 수 없습니다. 연계를 취소한 뒤 선택하세요.'
                    : externalLegacyShareSource
                      ? '파트너 DB 이관(타업체 정산 유지) 건입니다. 수수료는 타업체 정산·파트너 수수료에 함께 반영됩니다.'
                      : '타업체를 선택하면 자사 팀장·파트너 연계와 동시에 지정할 수 없습니다. 수수료는 옆 입력란에만 해당합니다.'
                }
              />
            </label>
            <select
              value={resolvedExternalLeadId}
              disabled={activeNativePartnerShareSource}
              onChange={(e) => {
                const v = e.target.value;
                setEditForm((p) => {
                  if (v === '') {
                    const keep = p.teamLeaderIds.filter((id) => {
                      const u = assignableTeamLeaders.find((x) => x.id === id);
                      return id.trim() !== '' && u?.role !== 'EXTERNAL_PARTNER';
                    });
                    return { ...p, teamLeaderIds: keep.length > 0 ? keep : [''] };
                  }
                  return { ...p, teamLeaderIds: [v] };
                });
              }}
              className={inqEditInput}
            >
              <option value="">선택 안 함 (자사 팀장만)</option>
              {externalPartnerOptions.map((u) => (
                <option key={u.id} value={u.id}>
                  {formatAssignableUserLabel(u)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={`${inqEditLabel} inline-flex items-center gap-1`}>
              타업체 수수료 (원)
              <HelpTooltip
                text={
                  activeNativePartnerShareSource
                    ? '파트너 연계 중에는 타업체 수수료를 입력할 수 없습니다.'
                    : externalLegacyShareSource
                      ? '타업체 정산 유지 이관 건 — 수수료 변경 시 파트너 수수료와 동기화됩니다.'
                      : '타업체 담당으로 분배된 건에 대해 받는 수수료 (파트너 연계와 둘 중 하나만 선택)'
                }
              />
            </label>
            <input
              value={editForm.externalTransferFee}
              disabled={activeNativePartnerShareSource}
              onChange={(e) => setEditForm((p) => ({ ...p, externalTransferFee: e.target.value }))}
              className={`${inqEditInput} text-right tabular-nums`}
              inputMode="numeric"
              placeholder="비우면 미입력"
            />
          </div>
        </div>
        ) : null}
        {!isCreate && hasTenantExchange && item ? (
          <details className="rounded-lg border border-indigo-200 bg-indigo-50/40 px-2 py-1.5">
            <summary className="cursor-pointer select-none text-fluid-2xs font-semibold text-indigo-900">
              파트너에 접수 연계
            </summary>
            <div className="mt-2 space-y-2">
              <p className="text-fluid-2xs leading-relaxed text-gray-600">
                {externalPartnerBlocksShare
                  ? '타업체 담당이 지정된 접수는 파트너 연계할 수 없습니다. 타업체 담당을 해제한 뒤 이용하세요.'
                  : '연결된 파트너 업체 접수 목록에 같은 건을 복제합니다. 타업체 담당과 둘 중 하나만 선택할 수 있습니다.'}
              </p>
              {hasDbMarketplace &&
              !isActivePartnerShareSource(item.tenantShare) &&
              !externalPartnerBlocksShare ? (
                <div className="space-y-2 rounded-lg border border-violet-200 bg-violet-50/60 p-2.5">
                  <p className="text-fluid-2xs leading-relaxed text-violet-900">
                    특정 파트너 한 곳이 아니라 여러 업체에 공개하려면{' '}
                    <strong>정보공유(마켓)</strong>를 이용하세요. 인수 업체가 선택한 뒤 양쪽 확정됩니다.
                  </p>
                  <button
                    type="button"
                    onClick={handleRegisterViaMarketplace}
                    className="mr-8 min-h-10 w-[calc(100%-2rem)] touch-manipulation rounded-lg border border-violet-300 bg-white px-3 py-2 text-fluid-xs font-medium text-violet-900 hover:bg-violet-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 focus-visible:ring-offset-2 sm:mr-0 sm:min-h-9 sm:w-full"
                  >
                    정보공유로 등록하기
                  </button>
                </div>
              ) : null}
              {item.tenantShare ? (
                <div className="space-y-2">
                  <TenantInquiryShareBadge share={item.tenantShare} />
                  {item.tenantShare.role === 'TARGET' && !item.tenantShare.viaMarketplace ? (
                    <PartnerReceivedBanner share={item.tenantShare} />
                  ) : null}
                  {item.tenantShare.role === 'SOURCE' &&
                  item.tenantShare.syncStatus === 'ACTIVE' &&
                  !item.tenantShare.viaMarketplace ? (
                    <>
                      <div>
                        <label className={`${inqEditLabel} inline-flex items-center gap-1`}>
                          파트너 수수료 (원)
                          <HelpTooltip text="파트너 정산·수신 업체 잔금에 반영됩니다. 타업체 담당과 둘 중 하나만 선택할 수 있습니다." />
                        </label>
                        <input
                          value={tenantShareEditFee}
                          onChange={(e) => setTenantShareEditFee(e.target.value)}
                          className={`${inqEditInput} text-right tabular-nums`}
                          inputMode="numeric"
                          placeholder="비우면 미입력"
                        />
                      </div>
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <button
                          type="button"
                          disabled={tenantShareFeeBusy}
                          onClick={() => void handleTenantShareFeeSave()}
                          className="flex-1 rounded-lg border border-indigo-300 bg-white px-3 py-2 text-fluid-sm font-medium text-indigo-900 hover:bg-indigo-50 disabled:opacity-50"
                        >
                          {tenantShareFeeBusy ? '저장 중…' : '파트너 수수료 저장'}
                        </button>
                        <button
                          type="button"
                          disabled={tenantShareRevokeBusy}
                          onClick={() => void handleTenantShareRevoke()}
                          className="flex-1 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-fluid-sm font-medium text-rose-900 hover:bg-rose-100 disabled:opacity-50"
                        >
                          {tenantShareRevokeBusy ? '취소 중…' : '접수연계 취소'}
                        </button>
                      </div>
                    </>
                  ) : item.tenantShare.role === 'SOURCE' &&
                    item.tenantShare.syncStatus === 'ACTIVE' &&
                    item.tenantShare.viaMarketplace ? (
                    <p className="text-fluid-2xs text-violet-800">
                      정보공유 인계 건입니다. 회수·환불은 아래 「완전 회수」를 사용해 주세요.
                      {item.tenantShare.transferFee != null ? (
                        <>
                          {' '}
                          (수수료 {item.tenantShare.transferFee.toLocaleString()}원)
                        </>
                      ) : null}
                    </p>
                  ) : item.tenantShare.role === 'SOURCE' && item.tenantShare.transferFee != null ? (
                    <p className="text-fluid-2xs tabular-nums text-gray-600">
                      파트너 수수료: {item.tenantShare.transferFee.toLocaleString()}원
                    </p>
                  ) : null}
                  {item.tenantShare.role === 'TARGET' && item.tenantShare.sourceInquiryNumberSnapshot ? (
                    <p className="text-fluid-2xs text-gray-600">
                      원 송신 접수번호:{' '}
                      <span className="font-mono tabular-nums">
                        {item.tenantShare.sourceInquiryNumberSnapshot}
                      </span>
                    </p>
                  ) : null}
                </div>
              ) : tenantSharePartnerships.length === 0 ? (
                <p className="text-fluid-2xs text-gray-500">
                  연결된 파트너가 없습니다. 관리 → 파트너 연결에서 초대해 주세요.
                </p>
              ) : externalPartnerBlocksShare ? null : (
                <>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <div>
                      <label className={inqEditLabel}>파트너 업체</label>
                      <select
                        value={tenantSharePartnershipId}
                        onChange={(e) => setTenantSharePartnershipId(e.target.value)}
                        className={inqEditInput}
                      >
                        <option value="">선택</option>
                        {tenantSharePartnerships.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.partner.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className={inqEditLabel}>파트너 수수료 (원)</label>
                      <input
                        value={tenantShareTransferFee}
                        onChange={(e) => setTenantShareTransferFee(e.target.value)}
                        className={`${inqEditInput} text-right tabular-nums`}
                        inputMode="numeric"
                        placeholder="비우면 미입력"
                      />
                    </div>
                  </div>
                  <label className="flex cursor-pointer items-start gap-2 text-fluid-2xs text-gray-700">
                    <input
                      type="checkbox"
                      checked={tenantShareCustomerScheduleOnly}
                      onChange={(e) => setTenantShareCustomerScheduleOnly(e.target.checked)}
                      className="mt-0.5"
                    />
                    <span>
                      고객·일정만 연계 (금액·메모·상담사진 제외)
                      <HelpTooltip text="체크 시 파트너 접수에 고객정보·일정만 복제되며 이후 동기화도 동일 범위입니다. 상담사진은 전체 연계 시에만 공유됩니다." />
                    </span>
                  </label>
                  <button
                    type="button"
                    disabled={tenantShareBusy || !tenantSharePartnershipId.trim()}
                    onClick={() => void handleTenantShare()}
                    className="w-full rounded-lg bg-indigo-600 px-3 py-2 text-fluid-sm font-medium text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {tenantShareBusy ? '연계 중…' : '접수 연계'}
                  </button>
                </>
              )}
            </div>
          </details>
        ) : null}
        {!isCreate && item ? (
          item.tenantShare?.role === 'TARGET' && item.tenantShare.viaMarketplace ? (
            <PartnerReceivedBanner share={item.tenantShare} />
          ) : item.marketplaceHandoffAsBuyer ? (
            <MarketplaceHandoffBuyerBanner meta={item.marketplaceHandoffAsBuyer} />
          ) : null
        ) : null}
        {!isCreate && hasDbMarketplace && item ? (
          <div ref={marketplacePanelRef}>
            <InquiryDbMarketplaceSellPanel
              inquiryId={item.id}
              serviceTotalAmount={item.serviceTotalAmount}
              serviceDepositAmount={item.serviceDepositAmount}
              serviceBalanceAmount={item.serviceBalanceAmount}
              disabled={isActivePartnerShareSource(item.tenantShare) || externalPartnerBlocksShare}
              exchangePrefill={marketplaceExchangePrefill}
              onListingChange={() => onInquiryRefresh?.()}
            />
          </div>
        ) : null}
            {showProfessionalOptions ? (
            <InquiryEditProfessionalOptionsPanel
              professionalCatalog={professionalCatalog}
              savedProfSelections={savedProfSelections}
              profCatOpen={profCatOpen}
          setProfCatOpen={setProfCatOpen}
          editForm={editForm}
          setEditForm={setEditForm}
          catalogLoading={professionalCatalogLoading}
          catalogLoadError={professionalCatalogLoadError}
          onRetryCatalog={onRefetchProfessionalCatalog}
        />
            ) : null}
      </div>
    </AdminScheduleDetailSection>
  );
}

import { API } from './apiPrefix';

function headers(token: string) {
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

function payrollQuery(month: string, operatingCompanyId?: string): string {
  const params = new URLSearchParams();
  const mk = month.trim();
  if (/^\d{4}-\d{2}$/.test(mk)) params.set('month', mk);
  const oc = operatingCompanyId?.trim();
  if (oc) params.set('operatingCompanyId', oc);
  const s = params.toString();
  return s ? `?${s}` : '';
}

export type PayrollSheetRow = {
  kind: 'POOL_MEMBER' | 'TEAM_LEADER' | 'MARKETER' | 'OFFICE_STAFF';
  id: string;
  name: string;
  roleLabel: string;
  /** 현장 팀원: 팀원 등록 「월 급여 지급일」(1~31). 미설정 null — 수입·지출 매트릭스 열 구성용 */
  monthlyPayDay?: number | null;
  payDateYmd: string | null;
  accrualStartYmd: string | null;
  accrualEndYmd: string | null;
  /** 월급 주기 종료일. 조회 기간 미리보기면 accrualEndYmd와 다를 수 있음 */
  accrualCycleEndYmd?: string | null;
  /** 조회 기간이 월급 주기 전체가 아니라 근무 횟수·일당이 미리보기인 경우 */
  poolAsOfClipped?: boolean;
  /** 현장 팀원: 급여 산정 근무일 수(같은 KST 예약일은 1일로 통합). 팀장·마케터는 null */
  jobCount: number | null;
  /** 현장 팀원: 일당(원). 팀장·마케터는 null */
  unitAmount: number | null;
  amount: number | null;
  notes: string[];
  /** 현장만: 접수 기준 자동 산정 근무일 */
  poolSystemDays?: number | null;
  /** 현장만: 해당 월 수기 추가 근무일 */
  poolManualExtraDays?: number | null;
  /** 현장만: 해당 월 정산 완료 여부 */
  poolSettlementComplete?: boolean;
  /** 현장만: 정산 완료 시 확정 지급액(실지급 스냅샷) */
  poolSettledAmount?: number | null;
  /** 팀장만: 해당 귀속 월 지급 건수 */
  leaderPaymentCount?: number;
  /** 팀장: 일반(건당) 정산 지급 합 */
  leaderGeneralPaidSum?: number;
  /** 팀장: 추가결재 정산 지급 합 */
  leaderAdditionalPaidSum?: number;
  /** 팀장: 귀속 월(KST) 예약일 기준 배정 접수 수 */
  leaderMonthAssignedJobCount?: number;
  /** 팀장: 위 접수 서비스 총액 합 */
  leaderMonthGeneralSalesSum?: number;
  /** 팀장: 추가결재 매출 합 */
  leaderMonthAdditionalSalesSum?: number;
  /** 팀장: 일반 정산 예상 지급(규칙 미설정 시 null) */
  leaderMonthSettlementDueGeneral?: number | null;
  /** 팀장: 추가결재 팀장 몫 예상 */
  leaderMonthSettlementDueAdditional?: number;
  /** 추가 시공 비율로 따로 계산한 몫(일반 예상 안에 포함) */
  leaderMonthSettlementDueExtraWork?: number;
  leaderMonthExtraWorkSalesSum?: number;
  /** 팀장: 일반+추가 예상 합(일반 미산출 시 null) */
  leaderMonthSettlementDueTotal?: number | null;
  /** 팀장: 일반 미정산(예상 없으면 null) */
  leaderMonthUnsettledGeneral?: number | null;
  leaderMonthUnsettledAdditional?: number;
  /** 팀장: 미정산 합(일반 미설정 시 추가 미정산만 합산) */
  leaderMonthUnsettledCombined?: number;
  /** 팀장: 추가결재 금액이 있는 배정 접수 건수 */
  leaderMonthAdditionalReceiptInquiryCount?: number;
  /** 팀장: 입사월~선택 귀속 월까지 월별 미정산 합산 */
  leaderCumulativeUnsettledWon?: number;
  /** 팀장: 사용자 등록 일반 정산 방식 */
  teamLeaderGeneralSettlementMode?: 'FIXED_PER_JOB_WON' | 'PERCENT_OF_GENERAL_SERVICE_BPS' | null;
  teamLeaderGeneralSettlementValue?: number | null;
  teamLeaderAdditionalReceiptCompanyShareBps?: number | null;
  /** 추가 시공 비율(만분율). null이면 따로 계산하지 않음 */
  teamLeaderExtraWorkShareBps?: number | null;
  /** 마케터: 미정산 이월 합산 전 금액 */
  marketerOpeningCarryForward?: number;
  marketerMonthlySalary?: number | null;
  marketerTotalDue?: number | null;
  marketerSettlementComplete?: boolean;
  marketerSettledAmount?: number | null;
  /** 마케터: 급여 지급일(1~31, 미등록 시 말일과 동일하게 31) — 수입·지출 매트릭스 열 */
  payrollPayDay?: number;
  /** 마케터: 해당 귀속 월 정산 후 차월 이월 미정산 */
  marketerUnsettledRemainder?: number | null;
  /** 마케터: 미정산 시 등록 월급 일할 누적(오늘 KST까지, 이월 제외). 귀속 시작 전이면 0 */
  marketerAccruedSalaryEstimateAsOfToday?: number | null;
  /** 현장 팀원: 해당 귀속 월 크루 등록 지출 합계 */
  crewExpenseTotal?: number;
  /** 현장 팀원: 수기 장부 지출 중 본인에게 연결된 합계 — 실지급 예상 차감 */
  poolLedgerManualDeductionTotal?: number;
  /** 현장 팀원: 예상 급여 − 지출 (최소 0) — 실지급 예상·정산 확정 기준 */
  amountNet?: number | null;
};

export type PayrollWorkRangeQuery = { from?: string | null; to?: string | null };

function appendPayrollWorkRange(params: URLSearchParams, range?: PayrollWorkRangeQuery | null) {
  const from = range?.from?.trim();
  const to = range?.to?.trim();
  if (from && to && /^\d{4}-\d{2}-\d{2}$/.test(from) && /^\d{4}-\d{2}-\d{2}$/.test(to)) {
    params.set('from', from);
    params.set('to', to);
  }
}

export type PayrollSheetResponse = {
  month: string;
  monthLabel: string;
  fromYmd?: string | null;
  toYmd?: string | null;
  rows: PayrollSheetRow[];
  totals: {
    rowsTotal: number;
    rowsWithAmount: number;
    amountSum: number;
  };
};

export type PayrollSheetScope = 'pool' | 'staff' | 'leader';

export async function getAdminPayrollSheet(
  token: string,
  month?: string,
  opts?: { scope?: PayrollSheetScope } & PayrollWorkRangeQuery,
): Promise<PayrollSheetResponse> {
  const params = new URLSearchParams();
  const mk = month?.trim();
  if (mk && /^\d{4}-\d{2}$/.test(mk)) params.set('month', mk);
  if (opts?.scope) params.set('scope', opts.scope);
  appendPayrollWorkRange(params, opts);
  const q = params.toString() ? `?${params.toString()}` : '';
  const res = await fetch(`${API}/admin/payroll/sheet${q}`, { headers: headers(token) });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || '급여표를 불러올 수 없습니다.');
  }
  return res.json();
}

export type PayrollExpenseForwardPoolRow = {
  teamMemberId: string;
  name: string;
  monthlyPayDay: number;
  cycleStartYmd: string;
  cycleEndYmd: string;
  partialEndYmd: string;
  payMonthKey: string;
  autoJobDays: number;
  manualExtraDays: number;
  jobDays: number | null;
  unitAmount: number | null;
  partialGross: number | null;
  crewExpenseTotal: number;
  poolLedgerManualDeductionTotal: number;
  partialNet: number | null;
  poolSettlementComplete: boolean;
  notes: string[];
};

export type PayrollExpenseForwardMarketerRow = {
  userId: string;
  name: string;
  payrollPayDay: number;
  cycleStartYmd: string;
  cycleEndYmd: string;
  partialEndYmd: string;
  payMonthKey: string;
  monthlySalary: number | null;
  settlementComplete: boolean;
  rateBasis: 'cycle_days';
  denominatorDays: number | null;
  elapsedDays: number;
  cycleDaysTotal: number;
  accruedEstimate: number | null;
};

export type PayrollExpenseForwardResponse = {
  todayYmd: string;
  fromYmd?: string | null;
  toYmd?: string | null;
  pool: PayrollExpenseForwardPoolRow[];
  marketers: PayrollExpenseForwardMarketerRow[];
  totals: {
    poolPartialGross: number;
    poolPartialNet: number;
    marketerAccrued: number;
  };
};

export async function getPayrollExpenseForward(
  token: string,
  range?: PayrollWorkRangeQuery | null,
): Promise<PayrollExpenseForwardResponse> {
  const params = new URLSearchParams();
  appendPayrollWorkRange(params, range);
  const q = params.toString() ? `?${params.toString()}` : '';
  const res = await fetch(`${API}/admin/payroll/expense-forward${q}`, { headers: headers(token) });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || '실시간 급여 집계를 불러올 수 없습니다.');
  }
  return res.json();
}

export type PayrollIncomeSummaryResponse = {
  month: string;
  monthLabel: string;
  operatingCompanyId?: string;
  inquiryCount: number;
  inquiriesWithTotalAmount: number;
  inquiriesMissingTotalAmount: number;
  serviceTotalSum: number;
};

export async function getPayrollIncomeSummary(
  token: string,
  month: string,
  operatingCompanyId?: string,
): Promise<PayrollIncomeSummaryResponse> {
  const res = await fetch(
    `${API}/admin/payroll/income-summary${payrollQuery(month, operatingCompanyId)}`,
    { headers: headers(token) },
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || '수입 집계를 불러올 수 없습니다.');
  }
  return res.json();
}

export type PayrollAccountLedgerLine = {
  id: string;
  occurredAt: string;
  dateYmd: string;
  direction: 'in' | 'out';
  amount: number;
  category: string;
  summary: string;
  memo: string | null;
  sourceType: string;
  entryKind: 'cash' | 'accrual';
  runningAll: number;
  runningCash: number;
};

export type PayrollAccountLedgerResponse = {
  month: string;
  monthLabel: string;
  operatingCompanyId?: string;
  lines: PayrollAccountLedgerLine[];
  totals: {
    cashIn: number;
    cashOut: number;
    cashNet: number;
    accrualIn: number;
    allNet: number;
  };
};

export async function getPayrollAccountLedger(
  token: string,
  month: string,
  operatingCompanyId?: string,
): Promise<PayrollAccountLedgerResponse> {
  const res = await fetch(
    `${API}/admin/payroll/account-ledger${payrollQuery(month, operatingCompanyId)}`,
    { headers: headers(token) },
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || '수입·지출 내역을 불러올 수 없습니다.');
  }
  return res.json();
}

export async function postPayrollAccountLedgerManualEntry(
  token: string,
  body: {
    month: string;
    occurredOn: string;
    direction: 'in' | 'out';
    accountLabel: string;
    amount: number | string;
    memo?: string | null;
    payrollLinkKind?: 'none' | 'pool_member' | 'team_leader' | 'marketer' | 'external_company';
    linkTeamMemberId?: string | null;
    linkUserId?: string | null;
    linkExternalCompanyId?: string | null;
  },
): Promise<{ ok: boolean }> {
  const res = await fetch(`${API}/admin/payroll/account-ledger/manual`, {
    method: 'POST',
    headers: {
      ...headers(token),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || '등록에 실패했습니다.');
  }
  return res.json();
}

export async function deletePayrollAccountLedgerManualEntry(
  token: string,
  entryId: string,
  password: string,
): Promise<{ ok: boolean }> {
  const res = await fetch(`${API}/admin/payroll/account-ledger/manual/${encodeURIComponent(entryId)}`, {
    method: 'DELETE',
    headers: {
      ...headers(token),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ password }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || '삭제에 실패했습니다.');
  }
  return res.json();
}

export type PayrollExternalSettlementReceivedItem = {
  id: string;
  paidAt: string;
  amount: number;
  memo: string | null;
  externalCompany: { id: string; name: string };
  actor: { id: string; name: string } | null;
};

export type PayrollExternalSettlementReceivedResponse = {
  month: string;
  monthLabel: string;
  operatingCompanyId?: string;
  paymentCount: number;
  totalAmount: number;
  items: PayrollExternalSettlementReceivedItem[];
};

export async function getPayrollExternalSettlementReceived(
  token: string,
  month: string,
  operatingCompanyId?: string,
): Promise<PayrollExternalSettlementReceivedResponse> {
  const res = await fetch(
    `${API}/admin/payroll/external-settlement-received${payrollQuery(month, operatingCompanyId)}`,
    { headers: headers(token) },
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || '타업체 정산 내역을 불러올 수 없습니다.');
  }
  return res.json();
}

export type PayrollPoolMemberDetailLine = {
  inquiryId: string;
  inquiryNumber: string | null;
  customerName: string;
  nickname: string | null;
  preferredDateYmd: string | null;
  crewMemberNote: string | null;
};

export type PayrollCrewExpenseLedgerLine = {
  id: string;
  amount: number;
  memo: string | null;
  createdAt: string;
  crewGroupName: string;
  attachmentCount: number;
};

export type PayrollSettlementSnapshot = {
  amount: number;
  settledAt: string;
};

export type PayrollPaymentHistoryItem = {
  monthKey: string;
  monthLabel: string;
  amount: number;
  settledAt: string;
};

export type PayrollPoolMemberDetailResponse = {
  month: string;
  monthLabel: string;
  member: { id: string; name: string };
  payDateYmd: string | null;
  accrualStartYmd: string | null;
  accrualEndYmd: string | null;
  accrualCycleEndYmd?: string | null;
  poolAsOfClipped?: boolean;
  unitAmount: number | null;
  poolSystemDays: number | null;
  poolManualExtraDays: number;
  /** 근무일 수(같은 예약일 여러 접수는 1일) + 수기 추가 */
  jobCount: number | null;
  /** 근무일×일당 예상(차감 전) */
  amount: number | null;
  crewExpenseTotal: number;
  poolLedgerManualDeductionTotal: number;
  /** 예상 급여 − 지출 (최소 0) */
  amountNet: number | null;
  crewExpenseLines: PayrollCrewExpenseLedgerLine[];
  notes: string[];
  lines: PayrollPoolMemberDetailLine[];
  /** 해당 귀속 월 정산 완료 시 스냅샷 */
  settlement: PayrollSettlementSnapshot | null;
  paymentHistory: {
    totalPaid: number;
    items: PayrollPaymentHistoryItem[];
  };
};

export async function getPayrollPoolMemberDetail(
  token: string,
  teamMemberId: string,
  month?: string,
  range?: PayrollWorkRangeQuery | null,
): Promise<PayrollPoolMemberDetailResponse> {
  const params = new URLSearchParams();
  if (month && /^\d{4}-\d{2}$/.test(month.trim())) params.set('month', month.trim());
  appendPayrollWorkRange(params, range);
  const q = params.toString() ? `?${params.toString()}` : '';
  const res = await fetch(`${API}/admin/payroll/pool-member/${encodeURIComponent(teamMemberId)}/detail${q}`, {
    headers: headers(token),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || '상세를 불러올 수 없습니다.');
  }
  return res.json();
}

export async function patchPayrollPoolMemberMonthAdjust(
  token: string,
  teamMemberId: string,
  extraWorkDays: number,
  month?: string
): Promise<{ ok: boolean; teamMemberId: string; monthKey: string; extraWorkDays: number }> {
  const q = month && /^\d{4}-\d{2}$/.test(month.trim()) ? `?month=${encodeURIComponent(month.trim())}` : '';
  const res = await fetch(`${API}/admin/payroll/pool-member/${encodeURIComponent(teamMemberId)}/month-adjust${q}`, {
    method: 'PATCH',
    headers: {
      ...headers(token),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ extraWorkDays }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || '저장에 실패했습니다.');
  }
  return res.json();
}

export async function postPayrollPoolMemberSettle(
  token: string,
  teamMemberId: string,
  month?: string
): Promise<{ ok: boolean; teamMemberId: string; monthKey: string; amount: number; settledAt: string }> {
  const q = month && /^\d{4}-\d{2}$/.test(month.trim()) ? `?month=${encodeURIComponent(month.trim())}` : '';
  const res = await fetch(`${API}/admin/payroll/pool-member/${encodeURIComponent(teamMemberId)}/settle${q}`, {
    method: 'POST',
    headers: headers(token),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || '정산 완료 처리에 실패했습니다.');
  }
  return res.json();
}

export type PayrollTeamLeaderPaymentRow = {
  id: string;
  paidOnYmd: string;
  amount: number;
  memo: string | null;
  createdAt: string;
  monthKey: string;
  monthLabel: string;
  settlementBucket?: 'GENERAL_JOB_SETTLEMENT' | 'ADDITIONAL_RECEIPT_SETTLEMENT';
};

export type PayrollTeamLeaderMonthAccrual = {
  assignedJobCount: number;
  /** 추가결재 금액이 있는 배정 접수 건수 */
  additionalReceiptInquiryCount?: number;
  generalSalesSum: number;
  additionalSalesSum: number;
  settlementDueGeneral: number | null;
  settlementDueAdditional: number;
  /** 발급 때 넣은 추가 시공 매출 합 */
  extraWorkSalesSum?: number;
  /** 추가 시공 비율로 따로 계산한 몫 — settlementDueGeneral 안에 들어 있다 */
  settlementDueExtraWork?: number;
  settlementDueTotal: number | null;
  paidGeneralSum: number;
  paidAdditionalSum: number;
  unsettledGeneral: number | null;
  unsettledAdditional: number;
  unsettledCombined: number;
};

export type PayrollTeamLeaderPaymentsResponse = {
  month: string;
  monthLabel: string;
  user: { id: string; name: string };
  contractSalary: number | null;
  teamLeaderGeneralSettlementMode?: 'FIXED_PER_JOB_WON' | 'PERCENT_OF_GENERAL_SERVICE_BPS' | null;
  teamLeaderGeneralSettlementValue?: number | null;
  teamLeaderAdditionalReceiptCompanyShareBps?: number | null;
  /** 추가 시공 비율(만분율). null이면 따로 계산하지 않음 */
  teamLeaderExtraWorkShareBps?: number | null;
  monthPaidTotal: number;
  /** 귀속 월 배정·매출·예상 정산·입금·미정산 */
  monthAccrual: PayrollTeamLeaderMonthAccrual;
  monthPayments: PayrollTeamLeaderPaymentRow[];
  priorPayments: PayrollTeamLeaderPaymentRow[];
};

export async function getPayrollTeamLeaderPayments(
  token: string,
  userId: string,
  month?: string
): Promise<PayrollTeamLeaderPaymentsResponse> {
  const q = month && /^\d{4}-\d{2}$/.test(month.trim()) ? `?month=${encodeURIComponent(month.trim())}` : '';
  const res = await fetch(`${API}/admin/payroll/team-leader/${encodeURIComponent(userId)}/payments${q}`, {
    headers: headers(token),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || '팀장 지급 내역을 불러올 수 없습니다.');
  }
  return res.json();
}

export async function postPayrollTeamLeaderPayment(
  token: string,
  userId: string,
  body: {
    amount: number;
    paidOn?: string;
    memo?: string;
    settlementBucket?: 'GENERAL_JOB_SETTLEMENT' | 'ADDITIONAL_RECEIPT_SETTLEMENT';
  },
  month?: string
): Promise<{ ok: boolean; payment: PayrollTeamLeaderPaymentRow }> {
  const q = month && /^\d{4}-\d{2}$/.test(month.trim()) ? `?month=${encodeURIComponent(month.trim())}` : '';
  const res = await fetch(`${API}/admin/payroll/team-leader/${encodeURIComponent(userId)}/payments${q}`, {
    method: 'POST',
    headers: headers(token),
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || '지급 등록에 실패했습니다.');
  }
  return res.json();
}

export async function deletePayrollTeamLeaderPayment(
  token: string,
  paymentId: string,
  password: string
): Promise<{ ok: boolean }> {
  const res = await fetch(`${API}/admin/payroll/team-leader/payment/${encodeURIComponent(paymentId)}`, {
    method: 'DELETE',
    headers: {
      ...headers(token),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ password }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || '삭제에 실패했습니다.');
  }
  return res.json();
}

export type PayrollMarketerSettlementSnapshot = {
  openingCarryForward: number;
  scheduledMonthlySalary: number | null;
  settledAmount: number;
  remainderCarriedForward: number;
  memo: string | null;
  settledAt: string;
};

export type PayrollMarketerSettlementHistoryItem = {
  monthKey: string;
  monthLabel: string;
  settledAmount: number;
  openingCarryForward: number;
  scheduledMonthlySalary: number | null;
  remainderCarriedForward: number;
  memo: string | null;
  settledAt: string;
};

export type PayrollMarketerDetailResponse = {
  month: string;
  monthLabel: string;
  member: { id: string; name: string };
  payDateYmd: string | null;
  accrualStartYmd: string | null;
  accrualEndYmd: string | null;
  openingCarryForward: number;
  scheduledMonthlySalary: number | null;
  totalDue: number | null;
  notes: string[];
  settlement: PayrollMarketerSettlementSnapshot | null;
  settlementHistory: PayrollMarketerSettlementHistoryItem[];
  totalSettledSum: number;
};

export async function getPayrollMarketerDetail(
  token: string,
  userId: string,
  month?: string
): Promise<PayrollMarketerDetailResponse> {
  const q = month && /^\d{4}-\d{2}$/.test(month.trim()) ? `?month=${encodeURIComponent(month.trim())}` : '';
  const res = await fetch(`${API}/admin/payroll/marketer/${encodeURIComponent(userId)}/detail${q}`, {
    headers: headers(token),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || '급여 상세를 불러올 수 없습니다.');
  }
  return res.json();
}

export async function postPayrollMarketerSettle(
  token: string,
  userId: string,
  body: { settledAmount: number; memo?: string },
  month?: string
): Promise<{
  ok: boolean;
  userId: string;
  monthKey: string;
  openingCarryForward: number;
  scheduledMonthlySalary: number | null;
  settledAmount: number;
  remainderCarriedForward: number;
  settledAt: string;
}> {
  const q = month && /^\d{4}-\d{2}$/.test(month.trim()) ? `?month=${encodeURIComponent(month.trim())}` : '';
  const res = await fetch(`${API}/admin/payroll/marketer/${encodeURIComponent(userId)}/settle${q}`, {
    method: 'POST',
    headers: {
      ...headers(token),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || '정산 처리에 실패했습니다.');
  }
  return res.json();
}

export type PayrollCrewExpenseAdminItem = {
  id: string;
  crewGroupId: string;
  crewGroupName: string;
  teamMemberId: string;
  memberName: string;
  memberNameTh: string | null;
  amount: number;
  memo: string | null;
  attachmentCount: number;
  createdAt: string;
};

export type PayrollCrewExpenseDetailResponse = {
  id: string;
  monthKey: string;
  amount: number;
  memo: string | null;
  createdAt: string;
  updatedAt: string;
  crewGroup: { id: string; name: string };
  teamMember: { id: string; name: string; nameTh: string | null };
  attachments: Array<{
    id: string;
    secureUrl: string;
    width: number | null;
    height: number | null;
    createdAt: string;
  }>;
};

export async function getPayrollCrewExpenses(
  token: string,
  month?: string,
): Promise<{ month: string; items: PayrollCrewExpenseAdminItem[] }> {
  const q = month && /^\d{4}-\d{2}$/.test(month.trim()) ? `?month=${encodeURIComponent(month.trim())}` : '';
  const res = await fetch(`${API}/admin/payroll/crew-expenses${q}`, { headers: headers(token) });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || '크루 지출을 불러올 수 없습니다.');
  }
  return res.json();
}

export async function getPayrollCrewExpenseDetail(
  token: string,
  expenseId: string,
): Promise<PayrollCrewExpenseDetailResponse> {
  const res = await fetch(`${API}/admin/payroll/crew-expenses/${encodeURIComponent(expenseId)}`, {
    headers: headers(token),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || '지출 상세를 불러올 수 없습니다.');
  }
  return res.json();
}

export type PayrollAdminPersonalExpenseItem = {
  id: string;
  amount: number;
  memo: string | null;
  createdAt: string;
  createdBy: { id: string; name: string; email: string };
};

export async function getPayrollAdminPersonalExpenses(
  token: string,
  month?: string,
): Promise<{ month: string; items: PayrollAdminPersonalExpenseItem[] }> {
  const q = month && /^\d{4}-\d{2}$/.test(month.trim()) ? `?month=${encodeURIComponent(month.trim())}` : '';
  const res = await fetch(`${API}/admin/payroll/admin-personal-expenses${q}`, { headers: headers(token) });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || '관리자 개인 지출을 불러올 수 없습니다.');
  }
  return res.json();
}

export async function postPayrollAdminPersonalExpense(
  token: string,
  body: { month: string; amount: number; memo?: string },
): Promise<{ ok: boolean; item: PayrollAdminPersonalExpenseItem }> {
  const res = await fetch(`${API}/admin/payroll/admin-personal-expenses`, {
    method: 'POST',
    headers: {
      ...headers(token),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || '등록에 실패했습니다.');
  }
  return res.json();
}

export async function deletePayrollAdminPersonalExpense(
  token: string,
  expenseId: string,
  password: string,
): Promise<{ ok: boolean }> {
  const res = await fetch(`${API}/admin/payroll/admin-personal-expenses/${encodeURIComponent(expenseId)}`, {
    method: 'DELETE',
    headers: {
      ...headers(token),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ password }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || '삭제에 실패했습니다.');
  }
  return res.json();
}

export type PayrollAdminSharedExpenseItem = {
  id: string;
  amount: number;
  memo: string | null;
  createdAt: string;
  createdBy: { id: string; name: string; email: string };
};

export async function getPayrollAdminSharedExpenses(
  token: string,
  month?: string,
): Promise<{ month: string; items: PayrollAdminSharedExpenseItem[] }> {
  const q = month && /^\d{4}-\d{2}$/.test(month.trim()) ? `?month=${encodeURIComponent(month.trim())}` : '';
  const res = await fetch(`${API}/admin/payroll/admin-shared-expenses${q}`, { headers: headers(token) });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || '공용 지출을 불러올 수 없습니다.');
  }
  return res.json();
}

export async function postPayrollAdminSharedExpense(
  token: string,
  body: { month: string; amount: number; memo?: string },
): Promise<{ ok: boolean; item: PayrollAdminSharedExpenseItem }> {
  const res = await fetch(`${API}/admin/payroll/admin-shared-expenses`, {
    method: 'POST',
    headers: {
      ...headers(token),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || '등록에 실패했습니다.');
  }
  return res.json();
}

export async function deletePayrollAdminSharedExpense(
  token: string,
  expenseId: string,
  password: string,
): Promise<{ ok: boolean }> {
  const res = await fetch(`${API}/admin/payroll/admin-shared-expenses/${encodeURIComponent(expenseId)}`, {
    method: 'DELETE',
    headers: {
      ...headers(token),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ password }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || '삭제에 실패했습니다.');
  }
  return res.json();
}

export type PayrollIncomeDepositItem = {
  id: string;
  depositedOnYmd: string;
  amount: number;
  memo: string | null;
  createdAt: string;
  createdBy: { id: string; name: string; email: string };
};

export async function getPayrollIncomeDeposits(
  token: string,
  month?: string,
): Promise<{ month: string; items: PayrollIncomeDepositItem[] }> {
  const q = month && /^\d{4}-\d{2}$/.test(month.trim()) ? `?month=${encodeURIComponent(month.trim())}` : '';
  const res = await fetch(`${API}/admin/payroll/income-deposits${q}`, { headers: headers(token) });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || '입금 내역을 불러올 수 없습니다.');
  }
  return res.json();
}

export async function postPayrollIncomeDeposit(
  token: string,
  body: { month: string; depositedOn: string; amount: number; memo?: string },
): Promise<{ ok: boolean; item: PayrollIncomeDepositItem }> {
  const res = await fetch(`${API}/admin/payroll/income-deposits`, {
    method: 'POST',
    headers: {
      ...headers(token),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || '등록에 실패했습니다.');
  }
  return res.json();
}

export async function deletePayrollIncomeDeposit(
  token: string,
  depositId: string,
  password: string,
): Promise<{ ok: boolean }> {
  const res = await fetch(`${API}/admin/payroll/income-deposits/${encodeURIComponent(depositId)}`, {
    method: 'DELETE',
    headers: {
      ...headers(token),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ password }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || '삭제에 실패했습니다.');
  }
  return res.json();
}

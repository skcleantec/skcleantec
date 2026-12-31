import type { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import { scheduleListSelectLite } from './scheduleListSelect.js';

/**
 * 스케줄 월 목록 읽기 — 딸린 정보를 한 줄로 차례차례 묻지 않고 네 묶음으로 나눠 동시에 묻는다.
 * DB 를 오가는 횟수만큼 기다리던 시간이 줄어든다. 결과 모양·순서는 한 번에 읽던 것과 같다.
 */
const {
  operatingCompany,
  createdBy,
  collaborationMarketer,
  orderForm,
  assignments,
  crewLeaderAssignments,
  extraWorkRecords,
  cardPayments,
  ...scalars
} = scheduleListSelectLite;

type Row = Prisma.InquiryGetPayload<{ select: typeof scheduleListSelectLite }>;

export async function loadScheduleListLite(
  where: Prisma.InquiryWhereInput,
  orderBy: Prisma.InquiryOrderByWithRelationInput[],
): Promise<Row[]> {
  const [base, people, forms, teams] = await Promise.all([
    prisma.inquiry.findMany({ where, orderBy, select: scalars }),
    prisma.inquiry.findMany({ where, select: { id: true, operatingCompany, createdBy, collaborationMarketer } }),
    prisma.inquiry.findMany({ where, select: { id: true, orderForm, extraWorkRecords, cardPayments } }),
    prisma.inquiry.findMany({ where, select: { id: true, assignments, crewLeaderAssignments } }),
  ]);
  const peopleById = new Map(people.map((r) => [r.id, r]));
  const formsById = new Map(forms.map((r) => [r.id, r]));
  const teamsById = new Map(teams.map((r) => [r.id, r]));

  const rows: Row[] = [];
  for (const b of base) {
    const p = peopleById.get(b.id);
    const f = formsById.get(b.id);
    const t = teamsById.get(b.id);
    // 읽는 사이에 날짜가 바뀌거나 새로 생긴 접수 — 일부만 채워 보여 주지 않고 예전처럼 한 번에 다시 읽는다
    if (!p || !f || !t) return prisma.inquiry.findMany({ where, orderBy, select: scheduleListSelectLite });
    rows.push({ ...b, ...p, ...f, ...t });
  }
  return rows;
}

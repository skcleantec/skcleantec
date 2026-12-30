import { Router } from 'express';
import { prisma } from '../../lib/prisma.js';
import type { AuthPayload } from '../auth/auth.middleware.js';
import { getTenantIdFromAuth } from '../tenants/tenant.middleware.js';
import {
  buildHouseholdLedgerPrefillOptions,
  HouseholdLedgerAccessError,
} from './teamLeaderHouseholdLedgerPrefill.service.js';
import {
  createHouseholdLedgerEntry,
  deleteHouseholdLedgerEntry,
  householdLedgerCategoriesResponse,
  HouseholdLedgerValidationError,
  listHouseholdLedgerEntries,
  updateHouseholdLedgerEntry,
} from './teamLeaderHouseholdLedger.service.js';
import { syncHouseholdLedgerFromAssignments } from './teamLeaderHouseholdLedgerSync.service.js';
import {
  getHouseholdWageSetting,
  isHouseholdWageEditableByLeader,
  upsertHouseholdWageSetting,
} from './teamLeaderHouseholdWage.service.js';
import { getEffectiveEnabledModules } from '../tenants/tenantFeatures.service.js';
import { isSoloOperation } from '../../lib/soloOperator.js';

const router = Router();

/** 팀장 본인, 또는 1인 업체 관리자 본인. 그 외는 기존처럼 차단. */
async function requireHouseholdSelf(
  req: import('express').Request,
  res: import('express').Response,
): Promise<AuthPayload | null> {
  const user = (req as unknown as { user: AuthPayload }).user;
  const tenantId = getTenantIdFromAuth(user);
  if (!tenantId) {
    res.status(403).json({ error: '테넌트 업무 세션이 필요합니다.' });
    return null;
  }
  if (user.role === 'TEAM_LEADER') return user;
  if (user.role === 'ADMIN') {
    const enabled = await getEffectiveEnabledModules(tenantId);
    if (await isSoloOperation(tenantId, enabled)) return user;
  }
  res.status(403).json({ error: '팀장 전용 메뉴입니다.' });
  return null;
}

router.get('/wage-settings', async (req, res) => {
  const user = await requireHouseholdSelf(req, res);
  if (!user) return;
  const tenantId = getTenantIdFromAuth(user);
  if (!tenantId) {
    res.status(403).json({ error: '테넌트 업무 세션이 필요합니다.' });
    return;
  }
  const [{ setting }, leaderLocked] = await Promise.all([
    getHouseholdWageSetting(prisma, {
      tenantId,
      teamLeaderId: user.userId,
    }),
    isHouseholdWageEditableByLeader(prisma, tenantId),
  ]);
  const leaderCanEdit = user.role === 'ADMIN' ? true : leaderLocked;
  res.json({ setting, leaderCanEdit });
});

router.put('/wage-settings', async (req, res) => {
  const user = await requireHouseholdSelf(req, res);
  if (!user) return;
  const tenantId = getTenantIdFromAuth(user);
  if (!tenantId) {
    res.status(403).json({ error: '테넌트 업무 세션이 필요합니다.' });
    return;
  }
  try {
    const leaderCanEdit =
      user.role === 'ADMIN' ? true : await isHouseholdWageEditableByLeader(prisma, tenantId);
    if (!leaderCanEdit) {
      res.status(403).json({ error: '관리자가 임금 설정을 잠갔습니다.' });
      return;
    }
    const setting = await upsertHouseholdWageSetting(prisma, {
      tenantId,
      teamLeaderId: user.userId,
      body: req.body as Record<string, unknown>,
    });
    res.json({ setting });
  } catch (e) {
    if (e instanceof HouseholdLedgerValidationError) {
      res.status(e.status).json({ error: e.message });
      return;
    }
    console.error('[household-ledger PUT /wage-settings]', e);
    res.status(500).json({ error: '임금 설정을 저장하지 못했습니다.' });
  }
});

router.get('/categories', async (req, res) => {
  const user = await requireHouseholdSelf(req, res);
  if (!user) return;
  res.json(householdLedgerCategoriesResponse());
});

router.get('/entries', async (req, res) => {
  const user = await requireHouseholdSelf(req, res);
  if (!user) return;
  const tenantId = getTenantIdFromAuth(user);
  if (!tenantId) {
    res.status(403).json({ error: '테넌트 업무 세션이 필요합니다.' });
    return;
  }
  try {
    const data = await listHouseholdLedgerEntries(prisma, {
      tenantId,
      teamLeaderId: user.userId,
      query: req.query as Record<string, unknown>,
    });
    res.json(data);
  } catch (e) {
    console.error('[household-ledger GET /entries]', e);
    res.status(500).json({ error: '목록 조회에 실패했습니다.' });
  }
});

router.get('/prefill/:inquiryId', async (req, res) => {
  const user = await requireHouseholdSelf(req, res);
  if (!user) return;
  const tenantId = getTenantIdFromAuth(user);
  if (!tenantId) {
    res.status(403).json({ error: '테넌트 업무 세션이 필요합니다.' });
    return;
  }
  try {
    const data = await buildHouseholdLedgerPrefillOptions(prisma, {
      tenantId,
      teamLeaderId: user.userId,
      inquiryId: req.params.inquiryId,
    });
    res.json({
      ...data,
      suggestedOccurredOn: data.suggestedOccurredOn.toISOString().slice(0, 10),
    });
  } catch (e) {
    if (e instanceof HouseholdLedgerAccessError) {
      res.status(e.status).json({ error: e.message });
      return;
    }
    console.error('[household-ledger GET /prefill]', e);
    res.status(500).json({ error: '접수 정보를 불러오지 못했습니다.' });
  }
});

router.post('/sync-assignments', async (req, res) => {
  const user = await requireHouseholdSelf(req, res);
  if (!user) return;
  const tenantId = getTenantIdFromAuth(user);
  if (!tenantId) {
    res.status(403).json({ error: '테넌트 업무 세션이 필요합니다.' });
    return;
  }
  try {
    const result = await syncHouseholdLedgerFromAssignments(prisma, {
      tenantId,
      teamLeaderId: user.userId,
    });
    res.json(result);
  } catch (e) {
    console.error('[household-ledger POST /sync-assignments]', e);
    res.status(500).json({ error: '배정 접수 불러오기에 실패했습니다.' });
  }
});

router.post('/entries', async (req, res) => {
  const user = await requireHouseholdSelf(req, res);
  if (!user) return;
  const tenantId = getTenantIdFromAuth(user);
  if (!tenantId) {
    res.status(403).json({ error: '테넌트 업무 세션이 필요합니다.' });
    return;
  }
  try {
    const item = await createHouseholdLedgerEntry(prisma, {
      tenantId,
      teamLeaderId: user.userId,
      body: req.body as Record<string, unknown>,
    });
    res.status(201).json({ item });
  } catch (e) {
    if (e instanceof HouseholdLedgerValidationError) {
      res.status(e.status).json({ error: e.message });
      return;
    }
    if (e instanceof HouseholdLedgerAccessError) {
      res.status(e.status).json({ error: e.message });
      return;
    }
    console.error('[household-ledger POST /entries]', e);
    res.status(500).json({ error: '저장에 실패했습니다.' });
  }
});

router.patch('/entries/:id', async (req, res) => {
  const user = await requireHouseholdSelf(req, res);
  if (!user) return;
  const tenantId = getTenantIdFromAuth(user);
  if (!tenantId) {
    res.status(403).json({ error: '테넌트 업무 세션이 필요합니다.' });
    return;
  }
  try {
    const item = await updateHouseholdLedgerEntry(prisma, {
      tenantId,
      teamLeaderId: user.userId,
      entryId: req.params.id,
      body: req.body as Record<string, unknown>,
    });
    res.json({ item });
  } catch (e) {
    if (e instanceof HouseholdLedgerValidationError) {
      res.status(e.status).json({ error: e.message });
      return;
    }
    if (e instanceof HouseholdLedgerAccessError) {
      res.status(e.status).json({ error: e.message });
      return;
    }
    console.error('[household-ledger PATCH /entries/:id]', e);
    res.status(500).json({ error: '수정에 실패했습니다.' });
  }
});

router.delete('/entries/:id', async (req, res) => {
  const user = await requireHouseholdSelf(req, res);
  if (!user) return;
  const tenantId = getTenantIdFromAuth(user);
  if (!tenantId) {
    res.status(403).json({ error: '테넌트 업무 세션이 필요합니다.' });
    return;
  }
  try {
    await deleteHouseholdLedgerEntry(prisma, {
      tenantId,
      teamLeaderId: user.userId,
      entryId: req.params.id,
    });
    res.json({ ok: true });
  } catch (e) {
    if (e instanceof HouseholdLedgerValidationError) {
      res.status(e.status).json({ error: e.message });
      return;
    }
    console.error('[household-ledger DELETE /entries/:id]', e);
    res.status(500).json({ error: '삭제에 실패했습니다.' });
  }
});

export default router;

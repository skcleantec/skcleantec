import { Router } from 'express';
import { requireStaffPermission } from '../auth/marketerPermission.middleware.js';
import { requireTelecrmTenant } from './telecrm.helpers.js';
import type { AuthPayload } from '../auth/auth.middleware.js';
import { prisma } from '../../lib/prisma.js';
import { compareUserPasswordHash } from '../../lib/userPassword.js';
import { normalizeAreaRuleSpec } from './telecrmAreaResolve.js';
import {
  createTelecrmAreaRule,
  deleteTelecrmAreaRule,
  listTelecrmAreaRules,
  recordTelecrmAreaCase,
  resolveTelecrmAreaForTenant,
  updateTelecrmAreaRule,
} from './telecrmAreaResolve.service.js';
import { predictTelecrmAiQuote } from './telecrmAiQuoteModel.service.js';
import {
  applyTelecrmAiQuoteCorrection,
  dismissTelecrmAiQuoteCorrection,
  listTelecrmAiQuoteBaseRowDtos,
  listTelecrmAiQuoteCorrectionPrompts,
  updateTelecrmAiQuoteBaseRow,
} from './telecrmAiQuoteBase.service.js';
import { DEFAULT_LOFT_SURCHARGE_WON } from './telecrmAiQuoteLoft.js';
import { getTelecrmAiQuoteLoftAmount, saveTelecrmAiQuoteLoftAmount } from './telecrmAiQuoteLoft.store.js';
import { listTelecrmAiQuoteLearnLogs, writeTelecrmAiQuoteLearnLog } from './telecrmAiQuoteLearnLog.js';
import { telecrmAiQuoteRulePart, type TelecrmAiQuoteLearnLine } from '../../lib/telecrmQuoteCrewLearning.js';
import { addTelecrmAiQuoteCheckField, listTelecrmAiQuoteCheckFields, removeTelecrmAiQuoteCheckField } from './telecrmAiQuoteCheckFields.store.js';
import {
  applyTelecrmAiQuoteEdits,
  ensureTelecrmAiQuoteCheckFields,
  buildTelecrmAiQuoteRuleExamples,
  chatTelecrmAiQuoteRule,
  getTelecrmAiQuoteStatus,
  parseTelecrmAiQuoteRule,
  validateTelecrmAiQuoteRuleSpec,
} from './telecrmAiQuoteRules.service.js';
import {
  createTelecrmAiQuoteRule,
  deleteTelecrmAiQuoteRule,
  listTelecrmAiQuoteRules,
  updateTelecrmAiQuoteRule,
} from './telecrmAiQuoteRules.store.js';
import {
  createTelecrmAiQuoteGuideline,
  deleteTelecrmAiQuoteGuideline,
  listTelecrmAiQuoteGuidelines,
  updateTelecrmAiQuoteGuideline,
} from './telecrmAiQuoteGuidelines.store.js';
import { assertOperatingCompanyForTenant } from './telecrmBrand.helpers.js';
import {
  backfillTelecrmQuoteCrewLearningSnapshots,
  getTelecrmPropertyChoiceOptions,
  getTelecrmQuoteCrewLearningHints,
  getTelecrmQuoteCrewLearningOverview,
} from './telecrmQuoteCrewLearning.service.js';

const router = Router();

const wonMan = (n: number) => (n % 10000 === 0 ? `${(n / 10000).toLocaleString('ko-KR')}만원` : `${n.toLocaleString('ko-KR')}원`);
/** 학습 기록 남기기 — 누가·어디서·시킨 말·바뀐 줄 */
function learnLog(req: unknown, tenantId: string, lines: TelecrmAiQuoteLearnLine[], source?: string, instruction?: string | null) {
  const r = req as { user?: AuthPayload; body?: { learnSource?: unknown; instruction?: unknown }; query: Record<string, unknown> };
  const src = source ?? (typeof r.body?.learnSource === 'string' && r.body.learnSource.trim() ? r.body.learnSource.trim() : '설정 화면');
  const said = instruction ?? (typeof r.body?.instruction === 'string' ? r.body.instruction : null);
  return writeTelecrmAiQuoteLearnLog({ tenantId, operatingCompanyId: brandOf(r as never), userId: r.user?.userId ?? null, source: src, instruction: said, lines });
}

router.get('/overview', requireStaffPermission('crm.view', 'crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  try {
    const overview = await getTelecrmQuoteCrewLearningOverview(tenantId);
    res.json(overview);
  } catch (e) {
    console.error('[telecrm-quote-learning] overview failed', e instanceof Error ? e.message : e);
    res.status(500).json({ error: '학습 현황을 불러올 수 없습니다.' });
  }
});

router.get('/hints', requireStaffPermission('crm.view', 'crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  try {
    const hints = await getTelecrmQuoteCrewLearningHints(tenantId, req.query as Record<string, unknown>);
    res.json(hints);
  } catch (e) {
    console.error('[telecrm-quote-learning] hints failed', e instanceof Error ? e.message : e);
    res.status(500).json({ error: '학습 힌트를 불러올 수 없습니다.' });
  }
});

/** 접수란 건축물 유형·건물 형태 선택지 — 손님 발주서와 같은 목록 */
router.get('/property-options', requireStaffPermission('crm.view', 'crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  try {
    const options = await getTelecrmPropertyChoiceOptions(tenantId);
    res.json(options);
  } catch (e) {
    console.error('[telecrm-quote-learning] property-options failed', e instanceof Error ? e.message : e);
    res.status(500).json({ error: '유형 선택지를 불러올 수 없습니다.' });
  }
});

router.post('/backfill', requireStaffPermission('crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const limitInput = (req.body as { limit?: number } | undefined)?.limit ?? req.query.limit;
  const limitRaw = limitInput == null || limitInput === '' ? NaN : Number(limitInput);
  /** limit 미지정 → 전체 접수(500건 단위 페이지) */
  const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.max(50, Math.floor(limitRaw)) : null;
  try {
    const result = await backfillTelecrmQuoteCrewLearningSnapshots(tenantId, limit);
    const overview = await getTelecrmQuoteCrewLearningOverview(tenantId);
    res.json({ ...result, overview });
  } catch (e) {
    console.error('[telecrm-quote-learning] backfill failed', e instanceof Error ? e.message : e);
    res.status(500).json({ error: '학습 동기화에 실패했습니다.' });
  }
});


// ── AI 견적 — 말로 넣는 규칙 · 학습 상태 · 직접 물어보기 ──

function brandOf(req: { query: Record<string, unknown>; body?: unknown }): string | null {
  const fromBody = (req.body as { operatingCompanyId?: unknown } | undefined)?.operatingCompanyId;
  const raw = typeof fromBody === 'string' ? fromBody : typeof req.query.operatingCompanyId === 'string' ? req.query.operatingCompanyId : '';
  return raw.trim() || null;
}

router.get('/ai-quote/status', requireStaffPermission('crm.view', 'crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  try {
    res.json(await getTelecrmAiQuoteStatus(tenantId, brandOf(req)));
  } catch (e) {
    console.error('[telecrm-ai-quote] status failed', e instanceof Error ? e.message : e);
    res.status(500).json({ error: 'AI 견적 상태를 불러올 수 없습니다.' });
  }
});

router.get('/ai-quote/rules', requireStaffPermission('crm.view', 'crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  try {
    res.json({ items: await listTelecrmAiQuoteRules(tenantId) });
  } catch (e) {
    console.error('[telecrm-ai-quote] rules list failed', e instanceof Error ? e.message : e);
    res.status(500).json({ error: '규칙을 불러올 수 없습니다.' });
  }
});

router.post('/ai-quote/rules/parse', requireStaffPermission('crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const user = (req as unknown as { user: AuthPayload }).user;
  const text = String((req.body as { text?: unknown } | undefined)?.text ?? '');
  try {
    res.json(await parseTelecrmAiQuoteRule(tenantId, user.userId, text, brandOf(req)));
  } catch (e) {
    console.error('[telecrm-ai-quote] rule parse failed', e instanceof Error ? e.message : e);
    res.status(500).json({ error: '규칙을 알아듣지 못했어요. 다시 시도해 주세요.' });
  }
});

/** 대화로 가르치기 — 되묻기 또는 규칙(여러 개) */
router.post('/ai-quote/rules/chat', requireStaffPermission('crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const user = (req as unknown as { user: AuthPayload }).user;
  const raw = (req.body as { messages?: unknown } | undefined)?.messages;
  const messages = Array.isArray(raw)
    ? (raw as { role?: unknown; text?: unknown }[]).map((m) => ({
        role: m.role === 'ai' ? ('ai' as const) : ('user' as const),
        text: String(m.text ?? ''),
      }))
    : [];
  try {
    res.json(await chatTelecrmAiQuoteRule(tenantId, user.userId, messages, brandOf(req)));
  } catch (e) {
    console.error('[telecrm-ai-quote] rule chat failed', e instanceof Error ? e.message : e);
    res.status(500).json({ error: 'AI가 답하지 못했어요. 다시 보내 주세요.' });
  }
});

router.post('/ai-quote/rules', requireStaffPermission('crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const user = (req as unknown as { user: AuthPayload }).user;
  const body = (req.body ?? {}) as { text?: unknown; spec?: unknown };
  const text = String(body.text ?? '').trim();
  if (!text) {
    res.status(400).json({ error: '규칙 문장이 비어 있어요.' });
    return;
  }
  try {
    const spec = await validateTelecrmAiQuoteRuleSpec(tenantId, body.spec);
    if (typeof spec === 'string') {
      res.status(400).json({ error: spec });
      return;
    }
    const me = await prisma.user.findUnique({ where: { id: user.userId }, select: { name: true } }).catch(() => null);
    // 규칙이 보는 체크 칸이 접수란에 없으면 같이 만든다
    await ensureTelecrmAiQuoteCheckFields(tenantId, spec);
    const rule = await createTelecrmAiQuoteRule(tenantId, {
      text,
      spec,
      createdById: user.userId,
      createdByName: me?.name?.trim() || null,
    });
    await learnLog(req, tenantId, [{ part: telecrmAiQuoteRulePart(spec), key: `rule:${rule.id}`, text: `규칙 새로 넣음: 「${rule.summary}」` }], typeof (req.body as { learnSource?: unknown }).learnSource === 'string' ? undefined : '말로 가르치기', text);
    // 저장 직후 실제로 바뀐 금액 — 「배웠어요」 확인용
    const [examples, status] = await Promise.all([
      buildTelecrmAiQuoteRuleExamples(tenantId, spec, brandOf(req), 'add'),
      getTelecrmAiQuoteStatus(tenantId, brandOf(req)),
    ]);
    res.status(201).json({ rule, examples, status });
  } catch (e) {
    console.error('[telecrm-ai-quote] rule save failed', e instanceof Error ? e.message : e);
    res.status(500).json({ error: '규칙을 저장하지 못했어요.' });
  }
});

router.patch('/ai-quote/rules/:id', requireStaffPermission('crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const body = (req.body ?? {}) as { isActive?: unknown; sortOrder?: unknown };
  try {
    const rule = await updateTelecrmAiQuoteRule(tenantId, String(req.params.id), {
      isActive: typeof body.isActive === 'boolean' ? body.isActive : undefined,
      sortOrder: typeof body.sortOrder === 'number' ? body.sortOrder : undefined,
    });
    if (!rule) {
      res.status(404).json({ error: '규칙을 찾을 수 없어요.' });
      return;
    }
    if (typeof body.isActive === 'boolean') await learnLog(req, tenantId, [{ part: telecrmAiQuoteRulePart(rule.spec), key: `rule:${rule.id}`, text: `규칙 ${body.isActive ? '켬' : '끔'}: 「${rule.summary}」` }]);
    res.json({ rule, status: await getTelecrmAiQuoteStatus(tenantId, brandOf(req)) });
  } catch (e) {
    console.error('[telecrm-ai-quote] rule update failed', e instanceof Error ? e.message : e);
    res.status(500).json({ error: '규칙을 바꾸지 못했어요.' });
  }
});

router.delete('/ai-quote/rules/:id', requireStaffPermission('crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  try {
    const gone = (await listTelecrmAiQuoteRules(tenantId).catch(() => [])).find((r) => r.id === String(req.params.id));
    const ok = await deleteTelecrmAiQuoteRule(tenantId, String(req.params.id));
    if (!ok) {
      res.status(404).json({ error: '규칙을 찾을 수 없어요.' });
      return;
    }
    if (gone) await learnLog(req, tenantId, [{ part: telecrmAiQuoteRulePart(gone.spec), key: `rule:${gone.id}`, text: `규칙 지움: 「${gone.summary}」` }]);
    res.json({ ok: true, status: await getTelecrmAiQuoteStatus(tenantId, brandOf(req)) });
  } catch (e) {
    console.error('[telecrm-ai-quote] rule delete failed', e instanceof Error ? e.message : e);
    res.status(500).json({ error: '규칙을 지우지 못했어요.' });
  }
});

router.get('/ai-quote/guidelines', requireStaffPermission('crm.view', 'crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  try {
    res.json({ items: await listTelecrmAiQuoteGuidelines(tenantId, brandOf(req)) });
  } catch (e) {
    console.error('[telecrm-ai-quote] guidelines list failed', e instanceof Error ? e.message : e);
    res.status(500).json({ error: '지침을 불러올 수 없습니다.' });
  }
});

router.post('/ai-quote/guidelines', requireStaffPermission('crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const user = (req as unknown as { user: AuthPayload }).user;
  const text = String((req.body as { text?: unknown } | undefined)?.text ?? '').trim();
  if (!text) {
    res.status(400).json({ error: '지침 문장이 비어 있어요.' });
    return;
  }
  const brand = brandOf(req);
  try {
    if (brand) await assertOperatingCompanyForTenant(tenantId, brand);
    const me = await prisma.user.findUnique({ where: { id: user.userId }, select: { name: true } }).catch(() => null);
    const item = await createTelecrmAiQuoteGuideline(tenantId, {
      text,
      operatingCompanyId: brand,
      createdById: user.userId,
      createdByName: me?.name?.trim() || null,
    });
    await learnLog(req, tenantId, [{ part: 'guideline', key: item.id, text: item.summary }], undefined, text);
    res.status(201).json({ item });
  } catch (e) {
    if (e instanceof Error && e.message === 'INVALID_BRAND') {
      res.status(400).json({ error: '브랜드를 찾을 수 없어요.' });
      return;
    }
    console.error('[telecrm-ai-quote] guideline save failed', e instanceof Error ? e.message : e);
    res.status(500).json({ error: '지침을 저장하지 못했어요.' });
  }
});

router.patch('/ai-quote/guidelines/:id', requireStaffPermission('crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const body = (req.body ?? {}) as { text?: unknown; isActive?: unknown; sortOrder?: unknown };
  const text = typeof body.text === 'string' ? body.text.trim() : undefined;
  if (text === '') {
    res.status(400).json({ error: '지침 문장이 비어 있어요.' });
    return;
  }
  try {
    const item = await updateTelecrmAiQuoteGuideline(tenantId, String(req.params.id), {
      text,
      isActive: typeof body.isActive === 'boolean' ? body.isActive : undefined,
      sortOrder: typeof body.sortOrder === 'number' ? body.sortOrder : undefined,
    });
    if (!item) {
      res.status(404).json({ error: '지침을 찾을 수 없어요.' });
      return;
    }
    await learnLog(req, tenantId, [{ part: 'guideline', key: item.id, text: item.summary }]);
    res.json({ item });
  } catch (e) {
    console.error('[telecrm-ai-quote] guideline update failed', e instanceof Error ? e.message : e);
    res.status(500).json({ error: '지침을 바꾸지 못했어요.' });
  }
});

router.delete('/ai-quote/guidelines/:id', requireStaffPermission('crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  try {
    const gone = (await listTelecrmAiQuoteGuidelines(tenantId).catch(() => [])).find((row) => row.id === String(req.params.id));
    const ok = await deleteTelecrmAiQuoteGuideline(tenantId, String(req.params.id));
    if (!ok) {
      res.status(404).json({ error: '지침을 찾을 수 없어요.' });
      return;
    }
    if (gone) await learnLog(req, tenantId, [{ part: 'guideline', key: gone.id, text: gone.summary }]);
    res.json({ ok: true });
  } catch (e) {
    console.error('[telecrm-ai-quote] guideline delete failed', e instanceof Error ? e.message : e);
    res.status(500).json({ error: '지침을 지우지 못했어요.' });
  }
});

/** 대화에서 정한 바꾸기(규칙 고치기·끄기·지우기, 기준표·복층 금액, 체크 칸)를 적용 */
router.post('/ai-quote/chat/apply', requireStaffPermission('crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  try {
    const body = (req.body ?? {}) as { edits?: unknown; guidelines?: unknown };
    const user = (req as unknown as { user: AuthPayload }).user;
    const me = Array.isArray(body.guidelines) && body.guidelines.length
      ? await prisma.user.findUnique({ where: { id: user.userId }, select: { name: true } }).catch(() => null)
      : null;
    const { lines, ...result } = await applyTelecrmAiQuoteEdits(tenantId, brandOf(req), body.edits, {
      guidelines: body.guidelines,
      createdById: user.userId,
      createdByName: me?.name?.trim() || null,
    });
    await learnLog(req, tenantId, lines, typeof (req.body as { learnSource?: unknown }).learnSource === 'string' ? undefined : '말로 가르치기');
    res.json({ ...result, status: await getTelecrmAiQuoteStatus(tenantId, brandOf(req)) });
  } catch (e) {
    console.error('[telecrm-ai-quote] chat apply failed', e instanceof Error ? e.message : e);
    res.status(500).json({ error: '바꾸지 못했어요. 다시 눌러 주세요.' });
  }
});

/** 학습 기록 — 가르칠 때마다 무엇이 어떻게 바뀌었는지 (새것부터) */
router.get('/ai-quote/learn-log', requireStaffPermission('crm.view', 'crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  res.json({ items: await listTelecrmAiQuoteLearnLogs(tenantId) });
});

/** 접수란 보조 체크 칸 */
router.get('/ai-quote/check-fields', requireStaffPermission('crm.view', 'crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  res.json({ items: await listTelecrmAiQuoteCheckFields(tenantId) });
});

router.post('/ai-quote/check-fields', requireStaffPermission('crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  try {
    const out = await addTelecrmAiQuoteCheckField(tenantId, String((req.body as { label?: unknown } | undefined)?.label ?? ''));
    if (typeof out === 'string') {
      res.status(400).json({ error: out });
      return;
    }
    await learnLog(req, tenantId, [{ part: 'extra', key: `field:${out.label.replace(/\s+/g, '')}`, text: `접수란에 체크 칸 만듦: 「${out.label}」` }]);
    res.status(201).json({ item: out });
  } catch (e) {
    console.error('[telecrm-ai-quote] check field add failed', e instanceof Error ? e.message : e);
    res.status(500).json({ error: '체크 칸을 만들지 못했어요.' });
  }
});

router.delete('/ai-quote/check-fields/:id', requireStaffPermission('crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  try {
    const goneField = (await listTelecrmAiQuoteCheckFields(tenantId)).find((f) => f.id === String(req.params.id));
    if (!(await removeTelecrmAiQuoteCheckField(tenantId, String(req.params.id)))) {
      res.status(404).json({ error: '체크 칸을 찾을 수 없어요.' });
      return;
    }
    if (goneField) await learnLog(req, tenantId, [{ part: 'extra', key: `field:${goneField.label.replace(/\s+/g, '')}`, text: `접수란 체크 칸 없앰: 「${goneField.label}」` }]);
    res.json({ ok: true });
  } catch (e) {
    console.error('[telecrm-ai-quote] check field remove failed', e instanceof Error ? e.message : e);
    res.status(500).json({ error: '체크 칸을 지우지 못했어요.' });
  }
});

router.get('/ai-quote/base-rows', requireStaffPermission('crm.view', 'crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  try {
    res.json({ items: await listTelecrmAiQuoteBaseRowDtos(tenantId) });
  } catch (e) {
    console.error('[telecrm-ai-quote] base rows failed', e instanceof Error ? e.message : e);
    res.status(500).json({ error: '기준표를 불러오지 못했어요.' });
  }
});

router.patch('/ai-quote/base-rows/:id', requireStaffPermission('crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const body = (req.body ?? {}) as { amountWon?: unknown; isActive?: unknown };
  const amountWon = body.amountWon == null ? undefined : Math.round(Number(body.amountWon));
  if (amountWon != null && (!Number.isFinite(amountWon) || amountWon <= 0)) {
    res.status(400).json({ error: '금액을 확인해 주세요.' });
    return;
  }
  try {
    const baseBefore = (await listTelecrmAiQuoteBaseRowDtos(tenantId).catch(() => [])).find((r) => r.id === String(req.params.id));
    const row = await updateTelecrmAiQuoteBaseRow(tenantId, String(req.params.id), {
      amountWon,
      isActive: typeof body.isActive === 'boolean' ? body.isActive : undefined,
    });
    if (!row) {
      res.status(404).json({ error: '기준표 줄을 찾을 수 없어요.' });
      return;
    }
    if (baseBefore) {
      const baseLines: TelecrmAiQuoteLearnLine[] = [];
      if (amountWon != null && amountWon !== baseBefore.amountWon) baseLines.push({ part: 'price', key: `base:${baseBefore.id}`, text: `기준표: ${baseBefore.label} (${baseBefore.condition}) ${wonMan(baseBefore.amountWon)} → ${wonMan(amountWon)}` });
      if (typeof body.isActive === 'boolean' && body.isActive !== baseBefore.isActive) baseLines.push({ part: 'price', key: `base:${baseBefore.id}`, text: `기준표 줄 ${body.isActive ? '켬' : '끔'}: ${baseBefore.label} (${baseBefore.condition})` });
      await learnLog(req, tenantId, baseLines);
    }
    res.json({ ok: true });
  } catch (e) {
    console.error('[telecrm-ai-quote] base row update failed', e instanceof Error ? e.message : e);
    res.status(500).json({ error: '기준표를 바꾸지 못했어요.' });
  }
});

router.get('/ai-quote/corrections', requireStaffPermission('crm.view', 'crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  try {
    const items = await listTelecrmAiQuoteCorrectionPrompts(tenantId, brandOf(req));
    res.json({ items });
  } catch (e) {
    console.error('[telecrm-ai-quote] corrections failed', e instanceof Error ? e.message : e);
    res.status(500).json({ error: '상담사 견적 차이를 불러오지 못했어요.' });
  }
});

router.post('/ai-quote/corrections/:baseRowId/apply', requireStaffPermission('crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const amountWon = Math.round(Number((req.body as { amountWon?: unknown } | undefined)?.amountWon));
  if (!Number.isFinite(amountWon) || amountWon <= 0) {
    res.status(400).json({ error: '금액을 확인해 주세요.' });
    return;
  }
  try {
    const corrBefore = (await listTelecrmAiQuoteBaseRowDtos(tenantId).catch(() => [])).find((r) => r.id === String(req.params.baseRowId));
    const row = await applyTelecrmAiQuoteCorrection(tenantId, String(req.params.baseRowId), amountWon);
    if (!row) {
      res.status(404).json({ error: '기준표 줄을 찾을 수 없어요.' });
      return;
    }
    if (corrBefore && corrBefore.amountWon !== amountWon) {
      await learnLog(req, tenantId, [{ part: 'price', key: `base:${corrBefore.id}`, text: `기준표: ${corrBefore.label} (${corrBefore.condition}) ${wonMan(corrBefore.amountWon)} → ${wonMan(amountWon)}` }], '상담사 견적 반영');
    }
    res.json({ ok: true });
  } catch (e) {
    console.error('[telecrm-ai-quote] correction apply failed', e instanceof Error ? e.message : e);
    res.status(500).json({ error: '기준표 금액을 바꾸지 못했어요.' });
  }
});

router.post('/ai-quote/corrections/:baseRowId/dismiss', requireStaffPermission('crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const sentAmountWon = Math.round(Number((req.body as { sentAmountWon?: unknown } | undefined)?.sentAmountWon));
  if (!Number.isFinite(sentAmountWon) || sentAmountWon <= 0) {
    res.status(400).json({ error: '금액을 확인해 주세요.' });
    return;
  }
  try {
    const ok = await dismissTelecrmAiQuoteCorrection(tenantId, String(req.params.baseRowId), sentAmountWon);
    if (!ok) {
      res.status(404).json({ error: '기준표 줄을 찾을 수 없어요.' });
      return;
    }
    res.json({ ok: true });
  } catch (e) {
    console.error('[telecrm-ai-quote] correction dismiss failed', e instanceof Error ? e.message : e);
    res.status(500).json({ error: '확인을 미루지 못했어요.' });
  }
});

router.get('/ai-quote/loft', requireStaffPermission('crm.view', 'crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  try {
    const amountWon = await getTelecrmAiQuoteLoftAmount(tenantId, brandOf(req));
    res.json({ amountWon });
  } catch (e) {
    console.error('[telecrm-ai-quote] loft load failed', e instanceof Error ? e.message : e);
    res.json({ amountWon: DEFAULT_LOFT_SURCHARGE_WON });
  }
});

router.put('/ai-quote/loft', requireStaffPermission('crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const brand = brandOf(req);
  if (!brand) {
    res.status(400).json({ error: '작업 브랜드를 선택해 주세요.' });
    return;
  }
  const amountWon = Math.round(Number((req.body as { amountWon?: unknown } | undefined)?.amountWon));
  if (!Number.isFinite(amountWon) || amountWon < 0) {
    res.status(400).json({ error: '금액을 확인해 주세요.' });
    return;
  }
  try {
    const loftBefore = await getTelecrmAiQuoteLoftAmount(tenantId, brand).catch(() => DEFAULT_LOFT_SURCHARGE_WON);
    const loftSaved = await saveTelecrmAiQuoteLoftAmount(tenantId, brand, amountWon);
    if (loftBefore !== loftSaved) await learnLog(req, tenantId, [{ part: 'extra', key: 'loft', text: `복층 추가금: ${wonMan(loftBefore)} → ${loftSaved === 0 ? '더하지 않음' : wonMan(loftSaved)}` }]);
    res.json({ amountWon: loftSaved });
  } catch (e) {
    console.error('[telecrm-ai-quote] loft save failed', e instanceof Error ? e.message : e);
    res.status(500).json({ error: '복층 추가금을 저장하지 못했어요.' });
  }
});

/** 직접 물어보기 — 조건을 넣으면 지금 AI 견적이 얼마로 계산하는지 */
router.post('/ai-quote/preview', requireStaffPermission('crm.view', 'crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const b = (req.body ?? {}) as Record<string, unknown>;
  const num = (v: unknown) => (v == null || v === '' ? null : Number.isFinite(Number(v)) ? Math.round(Number(v)) : null);
  const pyeong = Number(b.pyeong);
  if (!Number.isFinite(pyeong) || pyeong <= 0) {
    res.status(400).json({ error: '평수를 넣어 주세요.' });
    return;
  }
  try {
    const quote = await predictTelecrmAiQuote(tenantId, {
      operatingCompanyId: brandOf(req),
      areaPyeong: pyeong,
      propertyType: typeof b.propertyType === 'string' ? b.propertyType : null,
      isOneRoom: b.isOneRoom === true,
      roomCount: num(b.roomCount),
      bathroomCount: num(b.bathroomCount),
      balconyCount: num(b.balconyCount),
      oneRoomLoft: b.oneRoomLoft === true ? true : b.oneRoomLoft === false ? false : null,
      memoText: typeof b.memoText === 'string' ? b.memoText : null,
      address: typeof b.address === 'string' ? b.address : null,
    });
    res.json({ quote });
  } catch (e) {
    console.error('[telecrm-ai-quote] preview failed', e instanceof Error ? e.message : e);
    res.status(500).json({ error: 'AI 견적을 계산하지 못했어요.' });
  }
});

router.post('/area/resolve', requireStaffPermission('crm.view', 'crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const body = (req.body ?? {}) as {
    raw?: unknown;
    buildingType?: unknown;
    propertyType?: unknown;
    address?: unknown;
    roomCount?: unknown;
    bathroomCount?: unknown;
    isOneRoom?: unknown;
    roomText?: unknown;
  };
  const raw = String(body.raw ?? '').trim().slice(0, 500);
  const optNum = (value: unknown): number | null => {
    if (value == null || value === '') return null;
    const n = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(n) ? n : null;
  };
  if (!raw) {
    res.status(400).json({ error: '면적 글이 비어 있어요.' });
    return;
  }
  try {
    res.json(
      await resolveTelecrmAreaForTenant({
        tenantId,
        operatingCompanyId: brandOf(req),
        raw,
        buildingType: typeof body.buildingType === 'string' ? body.buildingType : null,
        propertyType: typeof body.propertyType === 'string' ? body.propertyType : null,
        address: typeof body.address === 'string' ? body.address : null,
        roomCount: optNum(body.roomCount),
        bathroomCount: optNum(body.bathroomCount),
        isOneRoom: body.isOneRoom === true ? true : body.isOneRoom === false ? false : null,
        roomText: typeof body.roomText === 'string' ? body.roomText.slice(0, 200) : null,
      }),
    );
  } catch (e) {
    console.error('[telecrm-area] resolve failed', e instanceof Error ? e.message : e);
    res.status(500).json({ error: '면적을 해석하지 못했어요.' });
  }
});

router.post('/area/cases', requireStaffPermission('crm.view', 'crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const body = (req.body ?? {}) as {
    address?: unknown;
    customerValue?: unknown;
    customerMark?: unknown;
    supplyPyeong?: unknown;
  };
  const customerValue = Number(body.customerValue);
  const supplyPyeong = Number(body.supplyPyeong);
  if (!Number.isFinite(customerValue) || !Number.isFinite(supplyPyeong)) {
    res.status(400).json({ error: '고른 평수가 없어요.' });
    return;
  }
  try {
    res.status(201).json(
      await recordTelecrmAreaCase({
        tenantId,
        operatingCompanyId: brandOf(req),
        address: String(body.address ?? ''),
        customerValue,
        customerMark: typeof body.customerMark === 'string' ? body.customerMark : null,
        supplyPyeong,
      }),
    );
  } catch (e) {
    console.error('[telecrm-area] case save failed', e instanceof Error ? e.message : e);
    res.status(500).json({ error: '사례를 남기지 못했어요.' });
  }
});

router.get('/area/rules', requireStaffPermission('crm.view', 'crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  try {
    res.json(await listTelecrmAreaRules(tenantId, brandOf(req)));
  } catch (e) {
    console.error('[telecrm-area] rules list failed', e instanceof Error ? e.message : e);
    res.status(500).json({ error: '면적 기준을 불러올 수 없어요.' });
  }
});

router.post('/area/rules', requireStaffPermission('crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const spec = normalizeAreaRuleSpec((req.body as { spec?: unknown } | undefined)?.spec);
  if (!spec) {
    res.status(400).json({ error: '면적 기준을 알아듣지 못했어요.' });
    return;
  }
  try {
    const row = await createTelecrmAreaRule(tenantId, brandOf(req), spec);
    await learnLog(req, tenantId, [{ part: 'explain', key: `area:${row.id}`, text: `면적 기준 새로 넣음: 「${row.summary}」` }], '말로 가르치기');
    res.status(201).json({
      rule: {
        id: row.id,
        spec,
        summary: row.summary,
        isActive: row.isActive,
        sortOrder: row.sortOrder,
        createdAt: row.createdAt.toISOString(),
      },
    });
  } catch (e) {
    console.error('[telecrm-area] rule save failed', e instanceof Error ? e.message : e);
    res.status(500).json({ error: '면적 기준을 저장하지 못했어요.' });
  }
});

router.patch('/area/rules/:id', requireStaffPermission('crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const body = (req.body ?? {}) as { isActive?: unknown };
  try {
    const row = await updateTelecrmAreaRule(tenantId, String(req.params.id), {
      isActive: typeof body.isActive === 'boolean' ? body.isActive : undefined,
    });
    if (!row) {
      res.status(404).json({ error: '면적 기준을 찾을 수 없어요.' });
      return;
    }
    if (typeof body.isActive === 'boolean') {
      const summary = (await prisma.telecrmAreaRule.findFirst({ where: { id: String(req.params.id), tenantId }, select: { summary: true } }).catch(() => null))?.summary ?? '';
      await learnLog(req, tenantId, [{ part: 'explain', key: `area:${String(req.params.id)}`, text: `면적 기준 ${body.isActive ? '켬' : '끔'}: 「${summary}」` }]);
    }
    res.json({ ok: true });
  } catch (e) {
    console.error('[telecrm-area] rule update failed', e instanceof Error ? e.message : e);
    res.status(500).json({ error: '면적 기준을 바꾸지 못했어요.' });
  }
});

router.delete('/area/rules/:id', requireStaffPermission('crm.settings'), async (req, res) => {
  const tenantId = requireTelecrmTenant(req, res);
  if (!tenantId) return;
  const password = String((req.body as { password?: unknown } | undefined)?.password ?? '');
  if (!password) {
    res.status(400).json({ error: '비밀번호를 입력해 주세요.' });
    return;
  }
  const user = (req as unknown as { user: AuthPayload }).user;
  const dbUser = await prisma.user.findFirst({ where: { id: user.userId, tenantId }, select: { passwordHash: true } });
  if (!dbUser || !(await compareUserPasswordHash(dbUser.passwordHash, password))) {
    res.status(401).json({ error: '비밀번호가 일치하지 않습니다.' });
    return;
  }
  try {
    const goneArea = await prisma.telecrmAreaRule.findFirst({ where: { id: String(req.params.id), tenantId }, select: { summary: true } }).catch(() => null);
    const ok = await deleteTelecrmAreaRule(tenantId, String(req.params.id));
    if (!ok) {
      res.status(404).json({ error: '면적 기준을 찾을 수 없어요.' });
      return;
    }
    if (goneArea) await learnLog(req, tenantId, [{ part: 'explain', key: `area:${String(req.params.id)}`, text: `면적 기준 지움: 「${goneArea.summary}」` }]);
    res.json({ ok: true });
  } catch (e) {
    console.error('[telecrm-area] rule delete failed', e instanceof Error ? e.message : e);
    res.status(500).json({ error: '면적 기준을 지우지 못했어요.' });
  }
});

export const telecrmQuoteCrewLearningRouter = router;

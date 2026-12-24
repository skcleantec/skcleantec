/** 관리자 GNB 항목 — 드래그 순서 저장용 id */

import {
  ADMIN_NAV_MODULE_MAP,
  hasFeature,
  type TenantFeatureModuleId,
} from '@shared/tenantFeatureModules';
import { getModuleVisibility } from '@shared/tenantModuleVisibility';
import { isSoloOperatorTenant } from '@shared/soloOperator';
import type { MarketerPermissionMap } from '@shared/marketerPermissions';
import { canShowAdminGnbItem, type AdminNavId as PermissionNavId } from '@shared/marketerPermissionNav';

export type AdminNavId =
  | 'dashboard'
  | 'inquiries'
  | 'schedule'
  | 'db-marketplace'
  | 'team-leaders'
  | 'advertising'
  | 'messages'
  | 'ai-chatbot'
  | 'crm-settings'
  | 'my-ledger';

export type AdminNavContext = {
  /** @deprecated marketerPermissions 기반 canShowAdminGnbItem 사용 */
  isAdmin: boolean;
  role?: string | null;
  marketerPermissions?: MarketerPermissionMap | null;
  /** null = /auth/me features 로드 전 — 기존처럼 모듈 필터 생략 */
  enabledModules: readonly string[] | null;
  /** null = 플랜 미수신. 잠금/숨김을 가르지 않고 켜진 메뉴만 둔다 */
  plan?: string | null;
};

export function canShowAdminNavItem(id: AdminNavId, ctx: AdminNavContext | boolean): boolean {
  const isLegacyBoolean = typeof ctx === 'boolean';
  const isAdmin = isLegacyBoolean ? ctx : ctx.isAdmin;
  const enabledModules = isLegacyBoolean ? null : ctx.enabledModules;
  const role = isLegacyBoolean ? (isAdmin ? 'ADMIN' : 'MARKETER') : ctx.role;
  const permissions = isLegacyBoolean ? null : ctx.marketerPermissions;

  if (id === 'my-ledger') {
    if (role !== 'ADMIN' && !isAdmin) return false;
    return Boolean(enabledModules && isSoloOperatorTenant(enabledModules));
  }

  const d = ADMIN_NAV_DEF[id];
  if (d.adminOnly && !isAdmin && role !== 'ADMIN') return false;

  // AI 상담봇: 텔레CRM 을 쓰면서 플랫폼이 켜 준 업체의 관리자·마케터 (기능 목록을 받기 전에는 숨긴다). 마케터에게 보일 화면은 상담봇 메뉴의 「마케터 화면 설정」
  // 텔레CRM 설정(AI 견적 학습 등): 텔레CRM 을 쓰는 업체의 관리자만 — 마케터는 CRM 창의 「설정」으로 들어간다
  // → 상단 메뉴에서는 빼고 대시보드 「텔레CRM」 상자 안 「CRM 설정」 단추로 옮겼다 (주소는 그대로)
  if (id === 'crm-settings') return false;
  if (id === 'ai-chatbot') {
    return Boolean(enabledModules && hasFeature(enabledModules, 'mod_telecrm') && hasFeature(enabledModules, 'mod_ai_chatbot'));
  }

  if (role === 'MARKETER' && permissions) {
    if (!canShowAdminGnbItem(id as PermissionNavId, role, permissions)) return false;
  } else if (d.adminOnly && role !== 'ADMIN' && !isAdmin) {
    return false;
  }

  if (!enabledModules) return true;
  const mod = ADMIN_NAV_MODULE_MAP[id as keyof typeof ADMIN_NAV_MODULE_MAP];
  if (!mod) return true;
  if (!isLegacyBoolean && ctx.plan) {
    return getModuleVisibility(mod, ctx.plan, enabledModules).state !== 'hidden';
  }
  return hasFeature(enabledModules, mod as TenantFeatureModuleId);
}

/** 상단 메뉴가 플랜 잠금이면 「Standard부터」 같은 문구. 숨김·사용 가능이면 null. */
export function adminNavLockLabel(id: AdminNavId, ctx: AdminNavContext): string | null {
  if (!ctx.enabledModules || !ctx.plan) return null;
  /** 메시지는 잠긴 플랜에서도 「청소비서 운영팀」 대화가 열리므로 잠금 표시를 달지 않는다 */
  if (id === 'messages') return null;
  const mod = ADMIN_NAV_MODULE_MAP[id as keyof typeof ADMIN_NAV_MODULE_MAP];
  if (!mod) return null;
  const vis = getModuleVisibility(mod, ctx.plan, ctx.enabledModules);
  if (vis.state !== 'locked' || !vis.requiredPlanLabel) return null;
  return `${vis.requiredPlanLabel}부터`;
}

export const ADMIN_NAV_DEF: Record<
  AdminNavId,
  { to: string; label: string; adminOnly?: boolean }
> = {
  dashboard: { to: '/admin/dashboard', label: '대시보드' },
  /** 상단 GNB 명칭 — 본문 첫 탭은 `AdminInquiriesLayout`에서 「접수목록」으로 별도 표기 */
  inquiries: { to: '/admin/inquiries', label: '서비스접수' },
  schedule: { to: '/admin/schedule', label: '스케쥴' },
  'my-ledger': { to: '/admin/my-ledger', label: '가계부', adminOnly: true },
  'db-marketplace': { to: '/admin/db-marketplace', label: '정보공유' },
  /** 팀장·마케터·타업체 등 — 관리자만 GNB에 노출 */
  'team-leaders': { to: '/admin/team-leaders', label: '관리자 전용', adminOnly: true },
  advertising: { to: '/admin/advertising', label: '광고비' },
  messages: { to: '/admin/messages', label: '메시지' },
  /** 텔레CRM + 플랫폼에서 켠 업체의 관리자만 */
  /** 텔레CRM 을 쓰는 업체의 관리자만 */
  'crm-settings': { to: '/admin/crm/settings/quote-learning', label: 'CRM 설정', adminOnly: true },
  'ai-chatbot': { to: '/admin/ai-chatbot', label: 'AI 상담봇' },
};

const STORAGE_ADMIN = 'sk_admin_nav_order_v1_admin';
const STORAGE_NON_ADMIN = 'sk_admin_nav_order_v1_marketer';

export const DEFAULT_ADMIN_NAV_ORDER: AdminNavId[] = [
  'dashboard',
  'inquiries',
  'schedule',
  'my-ledger',
  'db-marketplace',
  'team-leaders',
  'advertising',
  'messages',
  'crm-settings',
  'ai-chatbot',
];

/** 관리자 전용 메뉴 제외 — 마케터 등 */
export const DEFAULT_NON_ADMIN_NAV_ORDER: AdminNavId[] = [
  'dashboard',
  'inquiries',
  'schedule',
  'db-marketplace',
  'advertising',
  'messages',
  'ai-chatbot',
];


function navContext(
  isAdmin: boolean,
  enabledModules: readonly string[] | null,
  plan: string | null,
): AdminNavContext {
  return { isAdmin, enabledModules, plan };
}

function mergeWithDefaults(saved: string[], defaults: AdminNavId[]): AdminNavId[] {
  const valid = new Set<AdminNavId>();
  const out: AdminNavId[] = [];
  for (const raw of saved) {
    if (!(raw in ADMIN_NAV_DEF)) continue;
    const id = raw as AdminNavId;
    if (valid.has(id)) continue;
    valid.add(id);
    out.push(id);
  }
  for (const id of defaults) {
    if (!valid.has(id)) out.push(id);
  }
  return out;
}

export function loadAdminNavOrder(
  isAdmin: boolean,
  enabledModules: readonly string[] | null = null,
  plan: string | null = null,
): AdminNavId[] {
  const defaults = isAdmin ? DEFAULT_ADMIN_NAV_ORDER : DEFAULT_NON_ADMIN_NAV_ORDER;
  const key = isAdmin ? STORAGE_ADMIN : STORAGE_NON_ADMIN;
  const ctx = navContext(isAdmin, enabledModules, plan);
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return defaults.filter((id) => canShowAdminNavItem(id, ctx));
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return defaults.filter((id) => canShowAdminNavItem(id, ctx));
    const merged = mergeWithDefaults(
      parsed.filter((x): x is string => typeof x === 'string'),
      defaults
    );
    return merged.filter((id) => canShowAdminNavItem(id, ctx));
  } catch {
    return defaults.filter((id) => canShowAdminNavItem(id, ctx));
  }
}

export function saveAdminNavOrder(isAdmin: boolean, order: AdminNavId[]): void {
  const key = isAdmin ? STORAGE_ADMIN : STORAGE_NON_ADMIN;
  try {
    localStorage.setItem(key, JSON.stringify(order));
  } catch {
    /* Safari 사설 모드 등 */
  }
}

/** 드래그한 항목을 대상 앞에 끼워 넣기 */
export function insertBefore(
  order: AdminNavId[],
  dragId: AdminNavId,
  targetId: AdminNavId
): AdminNavId[] {
  if (dragId === targetId) return order;
  const next = order.filter((id) => id !== dragId);
  const ti = next.indexOf(targetId);
  if (ti === -1) return order;
  next.splice(ti, 0, dragId);
  return next;
}

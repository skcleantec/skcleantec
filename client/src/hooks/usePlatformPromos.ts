import { useCallback, useEffect, useRef, useState } from 'react';
import { useVisibilityInterval } from './useVisibilityInterval';
import {
  fetchAdminActivePlatformPromos,
  fetchTeamActivePlatformPromos,
  type PlatformPromoActiveItem,
} from '../api/platformPartnerPromo';
import { subscribeAdminAuth, getToken } from '../stores/auth';
import { subscribeTeamAuth, getTeamToken } from '../stores/teamAuth';
import { isCbiseoStaffNativeApp } from '../utils/cbiseoNativeApp';
import {
  platformPromoTeamMenuFromPath,
  promoVisibleOnTeamMenu,
  type PlatformPromoTeamMenu,
} from '@shared/platformPromoTeamSurfaces';

/** 창을 볼 때 focus·visibilitychange·pageshow·타이머가 한꺼번에 울린다 — 이 시간 안에는 한 번만 부른다 */
const REFRESH_GAP_MS = 5_000;

export function usePlatformPromos(surface: 'admin' | 'team', teamPreviewSearch = '') {
  const [items, setItems] = useState<PlatformPromoActiveItem[]>([]);
  const [loading, setLoading] = useState(true);

  /** 마지막으로 부른 때 — 로그인·미리보기 대상이 바뀌면(key) 바로 다시 부른다 */
  const last = useRef({ key: '', at: 0 });

  const refresh = useCallback(async () => {
    const auth = surface === 'admin' ? getToken() : getTeamToken();
    if (!auth) return;
    const key = `${surface}|${teamPreviewSearch}|${auth}`;
    if (last.current.key === key && Date.now() - last.current.at < REFRESH_GAP_MS) return;
    last.current = { key, at: Date.now() };

    setLoading(true);
    try {
      const rows =
        surface === 'admin'
          ? await fetchAdminActivePlatformPromos()
          : await fetchTeamActivePlatformPromos(teamPreviewSearch);
      setItems(rows);
    } catch {
      last.current.at = 0;
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [surface, teamPreviewSearch]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  /** Android WebView — native localStorage 주입이 fetch보다 늦을 수 있음 */
  useEffect(() => {
    let cancelled = false;
    let attempts = 0;
    const id = window.setInterval(() => {
      if (cancelled || attempts >= 20) {
        clearInterval(id);
        return;
      }
      attempts += 1;
      const hasAuth =
        surface === 'admin' ? Boolean(getToken()) : Boolean(getTeamToken());
      if (hasAuth) {
        void refresh();
        clearInterval(id);
      }
    }, 250);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [surface, refresh]);

  useEffect(() => {
    const unsub =
      surface === 'admin'
        ? subscribeAdminAuth(() => void refresh())
        : subscribeTeamAuth(() => void refresh());
    return unsub;
  }, [surface, refresh]);

  useEffect(() => {
    const onExternalRefresh = () => void refresh();
    const onSurfaceVisible = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    window.addEventListener('cbiseo:inbox-refresh', onExternalRefresh);
    window.addEventListener('cbiseo:staff-resume', onExternalRefresh);
    window.addEventListener('focus', onExternalRefresh);
    window.addEventListener('pageshow', onExternalRefresh);
    document.addEventListener('visibilitychange', onSurfaceVisible);
    return () => {
      window.removeEventListener('cbiseo:inbox-refresh', onExternalRefresh);
      window.removeEventListener('cbiseo:staff-resume', onExternalRefresh);
      window.removeEventListener('focus', onExternalRefresh);
      window.removeEventListener('pageshow', onExternalRefresh);
      document.removeEventListener('visibilitychange', onSurfaceVisible);
    };
  }, [refresh]);

  const pollMs = isCbiseoStaffNativeApp() ? 30_000 : 45_000;
  useVisibilityInterval(refresh, pollMs);

  return { items, loading, refresh };
}

import {
  platformPromoHasBannerImage,
} from '@shared/platformPromoImageSpec';

export function filterPromosForMobile(items: PlatformPromoActiveItem[]): PlatformPromoActiveItem[] {
  return items.filter((item) => item.showOnMobile && platformPromoHasBannerImage(item));
}

export function filterPromosForDesktop(items: PlatformPromoActiveItem[]): PlatformPromoActiveItem[] {
  return items.filter((item) => item.showOnDesktop && platformPromoHasBannerImage(item));
}

export function filterPromosForTeamMenu(
  items: PlatformPromoActiveItem[],
  menu: PlatformPromoTeamMenu,
): PlatformPromoActiveItem[] {
  return items.filter((item) => promoVisibleOnTeamMenu(item, menu));
}

export function filterPromosForTeamPath(items: PlatformPromoActiveItem[], pathname: string): PlatformPromoActiveItem[] {
  const menu = platformPromoTeamMenuFromPath(pathname);
  if (!menu) return [];
  return filterPromosForTeamMenu(items, menu);
}

/** 자사 팀장 앱 — 테넌트 스태프 배너는 /team/dashboard 에서 타업체 메뉴 플래그 없이 노출 */
export function filterPromosForTeamLeaderPath(
  items: PlatformPromoActiveItem[],
  pathname: string,
): PlatformPromoActiveItem[] {
  if (pathname === '/team/dashboard') return items;
  return [];
}

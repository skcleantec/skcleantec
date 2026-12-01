import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';

export type CrmPanel = 'settings' | 'issue' | 'followup' | 'quick';
export type CrmQuickTab = 'all' | 'asap' | 'week';
export type CrmSettingsTab =
  | 'scripts'
  | 'pricing'
  | 'general'
  | 'leadSource'
  | 'sms'
  | 'soomgo'
  | 'soomgo-presets'
  | 'soomgo-auto'
  | 'miso-presets'
  | 'quote-learning'
  | 'response-cards';
export type CrmCatalogScope = 'shared' | 'personal';

const SETTINGS_TABS: CrmSettingsTab[] = [
  'scripts',
  'pricing',
  'quote-learning',
  'response-cards',
  'general',
  'leadSource',
  'sms',
  'soomgo',
  'soomgo-presets',
  'soomgo-auto',
  'miso-presets',
];

function parseSettingsTab(raw: string | null): CrmSettingsTab {
  if (raw && SETTINGS_TABS.includes(raw as CrmSettingsTab)) return raw as CrmSettingsTab;
  return 'scripts';
}

function parseCatalogScope(raw: string | null): CrmCatalogScope {
  return raw === 'shared' ? 'shared' : 'personal';
}

/** 텔레CRM `?panel=` · `?tab=` URL 동기화 (popup=1 유지) */
export function useCrmPanelUrl() {
  const [searchParams, setSearchParams] = useSearchParams();
  const panelRaw = searchParams.get('panel');
  const panel =
    panelRaw === 'settings' || panelRaw === 'issue' || panelRaw === 'followup' || panelRaw === 'quick'
      ? panelRaw
      : null;
  const quickTabRaw = searchParams.get('quickTab');
  const quickTab: CrmQuickTab = quickTabRaw === 'asap' || quickTabRaw === 'week' ? quickTabRaw : 'all';
  const settingsTab = parseSettingsTab(searchParams.get('tab'));
  const catalogScope = parseCatalogScope(searchParams.get('catalog'));
  const pendingInquiryId = searchParams.get('pendingInquiryId')?.trim() || '';
  const followupId = searchParams.get('followupId')?.trim() || '';

  const patchParams = useCallback(
    (patch: (next: URLSearchParams) => void) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          patch(next);
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const openSettings = useCallback(
    (tab: CrmSettingsTab = 'scripts', catalog: CrmCatalogScope = 'personal') => {
      patchParams((next) => {
        next.set('panel', 'settings');
        next.set('tab', tab);
        next.set(
          'catalog',
          tab === 'soomgo' || tab === 'general' || tab === 'leadSource' || tab === 'quote-learning' || tab === 'response-cards'
            ? 'shared'
            : catalog,
        );
        next.delete('pendingInquiryId');
        next.delete('followupId');
        next.delete('quickTab');
      });
    },
    [patchParams],
  );

  const openIssue = useCallback(
    (inquiryId?: string | null) => {
      patchParams((next) => {
        next.set('panel', 'issue');
        next.delete('tab');
        next.delete('followupId');
        if (inquiryId?.trim()) next.set('pendingInquiryId', inquiryId.trim());
        else next.delete('pendingInquiryId');
        next.delete('quickTab');
      });
    },
    [patchParams],
  );

  const openFollowup = useCallback(
    (id?: string | null) => {
      patchParams((next) => {
        next.set('panel', 'followup');
        next.delete('tab');
        next.delete('pendingInquiryId');
        if (id?.trim()) next.set('followupId', id.trim());
        else next.delete('followupId');
        next.delete('quickTab');
      });
    },
    [patchParams],
  );

  const openHotFollowups = useCallback(() => {
    patchParams((next) => {
      next.set('panel', 'followup');
      next.delete('tab');
      next.delete('pendingInquiryId');
      next.delete('followupId');
      next.set('fuHot', '1');
      next.set('fuDatePreset', 'all');
      next.delete('fuMonth');
      next.delete('fuDay');
      next.delete('quickTab');
    });
  }, [patchParams]);

  const openQuickSchedule = useCallback(() => {
    patchParams((next) => {
      next.set('panel', 'quick');
      next.delete('tab');
      next.delete('pendingInquiryId');
      next.delete('followupId');
      if (!next.get('quickTab')) next.set('quickTab', 'all');
    });
  }, [patchParams]);

  const setQuickTab = useCallback(
    (tab: CrmQuickTab) => {
      patchParams((next) => {
        next.set('panel', 'quick');
        next.set('quickTab', tab);
      });
    },
    [patchParams],
  );

  const setFollowupId = useCallback(
    (id: string | null) => {
      patchParams((next) => {
        if (id?.trim()) next.set('followupId', id.trim());
        else next.delete('followupId');
      });
    },
    [patchParams],
  );

  const closePanel = useCallback(() => {
    patchParams((next) => {
      next.delete('panel');
      next.delete('tab');
      next.delete('catalog');
      next.delete('pendingInquiryId');
      next.delete('followupId');
      next.delete('quickTab');
    });
  }, [patchParams]);

  const setSettingsTab = useCallback(
    (tab: CrmSettingsTab) => {
      patchParams((next) => {
        next.set('panel', 'settings');
        next.set('tab', tab);
        if (tab === 'soomgo' || tab === 'general' || tab === 'leadSource' || tab === 'quote-learning' || tab === 'response-cards') {
          next.set('catalog', 'shared');
        }
      });
    },
    [patchParams],
  );

  const setCatalogScope = useCallback(
    (catalog: CrmCatalogScope) => {
      patchParams((next) => {
        next.set('panel', 'settings');
        next.set('catalog', catalog);
      });
    },
    [patchParams],
  );

  const soomgoBarOpen = searchParams.get('soomgoBar') === '1';
  const misoBarOpen = searchParams.get('misoBar') === '1';

  const setSoomgoBarOpen = useCallback(
    (open: boolean) => {
      patchParams((next) => {
        if (open) next.set('soomgoBar', '1');
        else next.delete('soomgoBar');
      });
    },
    [patchParams],
  );

  const setMisoBarOpen = useCallback(
    (open: boolean) => {
      patchParams((next) => {
        if (open) next.set('misoBar', '1');
        else next.delete('misoBar');
      });
    },
    [patchParams],
  );

  /**
   * 숨고·미소 연동은 하나만 — 한 번에 주소를 고친다.
   * (setSoomgoBarOpen·setMisoBarOpen 을 연달아 부르면 두 번째가 첫 번째 값을 덮어써서 켜지지 않는다)
   */
  const setIntegrationBar = useCallback(
    (bar: 'soomgo' | 'miso' | null) => {
      patchParams((next) => {
        if (bar === 'soomgo') next.set('soomgoBar', '1');
        else next.delete('soomgoBar');
        if (bar === 'miso') next.set('misoBar', '1');
        else next.delete('misoBar');
      });
    },
    [patchParams],
  );

  return {
    setIntegrationBar,
    panel,
    settingsTab,
    catalogScope,
    pendingInquiryId,
    followupId,
    isSettingsOpen: panel === 'settings',
    isIssueOpen: panel === 'issue',
    isFollowupOpen: panel === 'followup',
    isQuickOpen: panel === 'quick',
    quickTab,
    openSettings,
    openIssue,
    openFollowup,
    openHotFollowups,
    openQuickSchedule,
    setQuickTab,
    setFollowupId,
    closePanel,
    setSettingsTab,
    setCatalogScope,
    soomgoBarOpen,
    setSoomgoBarOpen,
    misoBarOpen,
    setMisoBarOpen,
  };
}

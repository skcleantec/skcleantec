import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { fetchInquiryListDisplay } from '../../../api/inquiryListDisplay';
import { listOperatingCompanies, type OperatingCompanyItem } from '../../../api/operatingCompanies';
import {
  assignDistinctBrandColors,
  type OperatingCompanyBadgeColorKey,
} from '../../../utils/operatingCompanyBadgeColors';
import type { InquiryListDisplaySettings } from '@shared/inquiryListDisplay';

/** 서비스접수 「목록 보기 설정」을 스케쥴 목록에도 쓸 때 넘기는 값 (설정에서 켰을 때만) */
export type ScheduleListDisplay = {
  settings: InquiryListDisplaySettings;
  brandColor: (companyId: string | null | undefined) => OperatingCompanyBadgeColorKey | null;
};

export const ScheduleListDisplayContext = createContext<ScheduleListDisplay | null>(null);

export function useScheduleListDisplay(): ScheduleListDisplay | null {
  return useContext(ScheduleListDisplayContext);
}

/** 설정을 읽어서 「스케쥴에도 적용」이 켜져 있으면 값을, 아니면 null */
export function useLoadScheduleListDisplay(token: string | null): ScheduleListDisplay | null {
  const [settings, setSettings] = useState<InquiryListDisplaySettings | null>(null);
  const [companies, setCompanies] = useState<OperatingCompanyItem[]>([]);
  useEffect(() => {
    if (!token) return;
    let alive = true;
    void fetchInquiryListDisplay(token).then((r) => {
      if (!alive) return;
      setSettings(r.settings.applyToSchedule ? r.settings : null);
      if (r.settings.applyToSchedule) {
        listOperatingCompanies(token)
          .then((res) => alive && setCompanies(res.items))
          .catch(() => undefined);
      }
    });
    return () => {
      alive = false;
    };
  }, [token]);
  return useMemo(() => {
    if (!settings) return null;
    const sorted = [...companies].sort(
      (a, b) => Number(b.isActive) - Number(a.isActive) || a.sortOrder - b.sortOrder,
    );
    const map = assignDistinctBrandColors(
      sorted.map((c) => ({
        id: c.id,
        badgeColorKey: settings.brandColors[c.id] ?? c.config?.branding?.badgeColorKey ?? null,
      })),
    );
    return { settings, brandColor: (id) => (id ? map.get(id) ?? null : null) };
  }, [settings, companies]);
}

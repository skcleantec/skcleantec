import { useEffect, useState } from 'react';
import { getOrderFormChoiceSettings } from '../api/orderform';
import { getToken } from '../stores/auth';
import {
  DEFAULT_PROPERTY_TYPE_OPTIONS,
  propertyTypeOptionsWithCurrent,
  type PropertyTypeOption,
} from '@shared/orderFormPropertyTypeOptions';

/**
 * 접수 수정 등 — 발급 화면 톱니바퀴로 저장한 업체 공통 건축물 유형 목록.
 * 한 번 받은 목록은 화면 사이에서 같이 쓰고, 저장하면 setTenantPropertyTypeOptionsCache 로 바꾼다.
 */
let cache: PropertyTypeOption[] | null = null;
let pending: Promise<PropertyTypeOption[]> | null = null;
const listeners = new Set<(list: PropertyTypeOption[]) => void>();

export function setTenantPropertyTypeOptionsCache(list: PropertyTypeOption[]) {
  cache = list;
  for (const fn of listeners) fn(list);
}

function load(): Promise<PropertyTypeOption[]> {
  if (cache) return Promise.resolve(cache);
  if (pending) return pending;
  const token = getToken();
  if (!token) return Promise.resolve([...DEFAULT_PROPERTY_TYPE_OPTIONS]);
  pending = getOrderFormChoiceSettings(token)
    .then((s) => {
      const list = s.propertyTypes.length ? s.propertyTypes : [...DEFAULT_PROPERTY_TYPE_OPTIONS];
      cache = list;
      return list;
    })
    .catch(() => [...DEFAULT_PROPERTY_TYPE_OPTIONS])
    .finally(() => {
      pending = null;
    });
  return pending;
}

/** 지금 값이 목록에 없으면(지운 유형·예전 값) 맨 뒤에 붙여 그대로 보이게 한다 */
export function useTenantPropertyTypeOptions(current?: string | null): PropertyTypeOption[] {
  const [list, setList] = useState<PropertyTypeOption[]>(() => cache ?? [...DEFAULT_PROPERTY_TYPE_OPTIONS]);
  useEffect(() => {
    let alive = true;
    void load().then((l) => {
      if (alive) setList(l);
    });
    const fn = (l: PropertyTypeOption[]) => setList(l);
    listeners.add(fn);
    return () => {
      alive = false;
      listeners.delete(fn);
    };
  }, []);
  return propertyTypeOptionsWithCurrent(list, current);
}

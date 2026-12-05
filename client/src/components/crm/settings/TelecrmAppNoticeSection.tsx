import { useCallback, useEffect, useState } from 'react';
import { getToken } from '../../../stores/auth';
import {
  appSeenLabel,
  fetchTelecrmAppNoticeSettings,
  patchTelecrmAppNotice,
  type TelecrmAppNoticeUser,
} from '../../../api/telecrmAppPresence';
import { SettingsCard } from './DeletePasswordModal';

const ROLE_LABEL: Record<string, string> = { ADMIN: '관리자', MARKETER: '마케터' };

/**
 * CRM 설정 › 기본 — 직원별 「휴대폰 앱 연결 안내」 켜기·끄기.
 * 아이폰을 쓰거나 앱이 필요 없는 직원은 꺼 두면 CRM 맨 위 「앱 연결 안 됨」이 안 보인다.
 */
export function TelecrmAppNoticeSection() {
  const [users, setUsers] = useState<TelecrmAppNoticeUser[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [unsupported, setUnsupported] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(async () => {
    const token = getToken();
    if (!token) return;
    try {
      const list = await fetchTelecrmAppNoticeSettings(token);
      if (list == null) {
        setUnsupported(true);
        return;
      }
      setUsers(list);
      setNow(Date.now());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : '불러오지 못했어요.');
    }
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(t);
  }, [load]);

  if (unsupported) return null;

  const toggle = async (u: TelecrmAppNoticeUser) => {
    const token = getToken();
    if (!token) return;
    setBusyId(u.id);
    setError(null);
    try {
      await patchTelecrmAppNotice(token, u.id, !u.noticeOff);
      setUsers((prev) => (prev ?? []).map((x) => (x.id === u.id ? { ...x, noticeOff: !u.noticeOff } : x)));
    } catch (e) {
      setError(e instanceof Error ? e.message : '저장하지 못했어요.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <SettingsCard title="휴대폰 앱 연결 안내">
      <p className="text-fluid-sm text-slate-600">
        CRM 맨 위에 직원의 휴대폰 「청소비서 마케터」 앱 연결 상태를 보여 줘요. 아이폰을 쓰거나 앱이 필요 없는 직원은 안내를 꺼 두세요.
      </p>
      {error ? (
        <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-fluid-sm text-red-700">{error}</p>
      ) : null}
      {users == null ? (
        <p className="text-fluid-sm text-slate-500">불러오는 중</p>
      ) : users.length === 0 ? (
        <p className="text-fluid-sm text-slate-500">CRM을 쓰는 직원이 없어요.</p>
      ) : (
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
          {users.map((u) => (
            <li key={u.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-fluid-sm font-semibold text-slate-900">
                  {u.name || '이름 없음'}
                  <span className="ml-1.5 text-fluid-xs font-normal text-slate-500">{ROLE_LABEL[u.role] ?? u.role}</span>
                </p>
                <p className="text-fluid-xs text-slate-500">
                  {u.connected ? (
                    <span className="font-semibold text-emerald-700">● 앱 연결됨</span>
                  ) : (
                    <>앱 연결 안 됨 · 마지막 연결 {appSeenLabel(u.lastSeenAt, now)}</>
                  )}
                </p>
              </div>
              <label className="inline-flex cursor-pointer items-center gap-2 text-fluid-xs text-slate-700">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-slate-900"
                  checked={!u.noticeOff}
                  disabled={busyId === u.id}
                  onChange={() => void toggle(u)}
                />
                안내 보이기
              </label>
            </li>
          ))}
        </ul>
      )}
    </SettingsCard>
  );
}

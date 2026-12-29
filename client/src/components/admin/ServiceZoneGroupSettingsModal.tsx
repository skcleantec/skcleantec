/**
 * 팀장 그룹(서비스 권역) 바로 고치기 팝업 — 캘린더 수정 창 등의 톱니바퀴에서 연다.
 * 그룹 고르기 → 이름·담당 지역·팀장(드롭다운+태그) 고쳐 저장, 새 그룹 만들기, 삭제(비밀번호 확인).
 */
import { useEffect, useMemo, useState } from 'react';
import {
  createServiceZone,
  deleteServiceZone,
  setServiceZoneMembers,
  updateServiceZone,
  type ServiceZoneItem,
} from '../../api/serviceZones';
import { KoreanRegionPicker } from './KoreanRegionPicker';
import { ModalCloseButton } from './ModalCloseButton';
import { DropdownPickList } from '../ui/DropdownPickList';

const NEW_ID = '__new__';

type Leader = { id: string; name: string; zoneIds?: readonly string[] };

export function ServiceZoneGroupSettingsModal(props: {
  open: boolean;
  token: string;
  zones: readonly ServiceZoneItem[];
  teamLeaders: readonly Leader[];
  initialZoneId?: string | null;
  onClose: () => void;
  /** 저장·삭제 뒤 — 부모가 그룹·팀장 목록을 다시 불러옴. 새로 만든 그룹 id 전달 */
  onChanged: (info: { createdId?: string; deletedId?: string }) => Promise<void> | void;
}) {
  const { open, token, zones, teamLeaders } = props;
  const activeZones = useMemo(() => zones.filter((z) => z.isActive), [zones]);
  const [zoneId, setZoneId] = useState<string>(NEW_ID);
  const [name, setName] = useState('');
  const [regions, setRegions] = useState<string[]>([]);
  const [memberIds, setMemberIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [password, setPassword] = useState('');

  const loadZone = (id: string) => {
    setZoneId(id);
    setError(null);
    setDeleteOpen(false);
    setPassword('');
    const z = activeZones.find((x) => x.id === id);
    if (!z) {
      setName('');
      setRegions([]);
      setMemberIds([]);
      return;
    }
    setName(z.name);
    setRegions([...z.regions]);
    setMemberIds(teamLeaders.filter((t) => (t.zoneIds ?? []).includes(z.id)).map((t) => t.id));
  };

  useEffect(() => {
    if (!open) return;
    setNotice(null);
    const first =
      (props.initialZoneId && activeZones.some((z) => z.id === props.initialZoneId) && props.initialZoneId) ||
      activeZones[0]?.id ||
      NEW_ID;
    loadZone(first);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;
  const isNew = zoneId === NEW_ID;

  const save = async () => {
    const trimmed = name.trim();
    if (!trimmed) return setError('그룹 이름을 적어 주세요.');
    if (regions.length === 0) return setError('담당 지역을 하나 이상 골라 주세요.');
    setSaving(true);
    setError(null);
    try {
      let id = zoneId;
      if (isNew) {
        const created = await createServiceZone(token, { name: trimmed, regions });
        id = created.id;
      } else {
        await updateServiceZone(token, id, { name: trimmed, regions });
      }
      await setServiceZoneMembers(token, id, memberIds);
      await props.onChanged(isNew ? { createdId: id } : {});
      setZoneId(id);
      setNotice(`「${trimmed}」 저장했어요. 팀장 ${memberIds.length}명`);
    } catch (e) {
      setError(e instanceof Error ? e.message : '저장하지 못했어요.');
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (isNew) return;
    if (!password.trim()) return setError('비밀번호를 입력해 주세요.');
    setSaving(true);
    setError(null);
    try {
      const removedName = name;
      await deleteServiceZone(token, zoneId, password);
      await props.onChanged({ deletedId: zoneId });
      const next = activeZones.find((z) => z.id !== zoneId)?.id ?? NEW_ID;
      loadZone(next);
      setNotice(`「${removedName}」 그룹을 지웠어요.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : '삭제하지 못했어요.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[700] flex items-end justify-center bg-black/45 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="zone-group-settings-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) props.onClose();
      }}
    >
      <div className="flex max-h-[92dvh] w-full max-w-lg flex-col rounded-t-2xl bg-white shadow-xl sm:rounded-2xl pb-[env(safe-area-inset-bottom,0px)]">
        <div className="flex items-start justify-between gap-2 border-b border-slate-200 px-4 py-3">
          <div>
            <h2 id="zone-group-settings-title" className="text-base font-semibold text-slate-900">
              팀장 그룹 설정
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              여기서 고치면 팀장 목록·캘린더·배정 경고에 모두 바로 들어가요.
            </p>
          </div>
          <ModalCloseButton onClick={props.onClose} disabled={saving} />
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
          <div className="space-y-1">
            <label htmlFor="zone-group-pick" className="text-sm font-medium text-slate-800">
              고칠 그룹
            </label>
            <select
              id="zone-group-pick"
              value={zoneId}
              disabled={saving}
              onChange={(e) => loadZone(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              {activeZones.map((z) => (
                <option key={z.id} value={z.id}>
                  {z.name} ({teamLeaders.filter((t) => (t.zoneIds ?? []).includes(z.id)).length}명)
                </option>
              ))}
              <option value={NEW_ID}>+ 새 그룹 만들기</option>
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="zone-group-name" className="text-sm font-medium text-slate-800">
              그룹 이름
            </label>
            <input
              id="zone-group-name"
              value={name}
              maxLength={64}
              disabled={saving}
              onChange={(e) => setName(e.target.value)}
              placeholder="예: 수도권 A팀"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <KoreanRegionPicker
            selectId="zone-group-regions"
            value={regions}
            onChange={setRegions}
            disabled={saving}
            helpText="접수 주소가 이 지역이면 이 그룹으로 맞춰 봐요. 그룹 밖 팀장도 배정할 수 있고 경고만 떠요."
          />

          <div className="space-y-1">
            <span className="text-sm font-medium text-slate-800">그룹 팀장</span>
            <DropdownPickList
              id="zone-group-members"
              label="그룹 팀장"
              placeholder="팀장 골라서 추가"
              tone="violet"
              options={teamLeaders.map((t) => ({ id: t.id, label: t.name }))}
              value={memberIds}
              onChange={setMemberIds}
              emptyText="아직 팀장이 없어요."
            />
            <p className="text-xs text-slate-500">한 팀장이 여러 그룹에 들어갈 수 있어요.</p>
          </div>

          {!isNew ? (
            <div className="rounded-lg border border-red-100 bg-red-50/40 p-3">
              {!deleteOpen ? (
                <button
                  type="button"
                  onClick={() => setDeleteOpen(true)}
                  disabled={saving}
                  className="text-sm text-red-700 hover:underline"
                >
                  이 그룹 지우기
                </button>
              ) : (
                <div className="space-y-2">
                  <p className="text-xs text-red-800">
                    지우면 팀장 소속과 캘린더의 그룹 연결이 풀려요. 관리자 비밀번호로 확인해 주세요.
                  </p>
                  <div className="flex gap-2">
                    <input
                      type="password"
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="비밀번호"
                      aria-label="그룹 삭제 비밀번호"
                      className="min-w-0 flex-1 rounded-lg border border-red-200 bg-white px-3 py-2 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => void remove()}
                      disabled={saving}
                      className="rounded-lg bg-red-600 px-3 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
                    >
                      지우기
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDeleteOpen(false);
                        setPassword('');
                      }}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      취소
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : null}

          {error ? (
            <p role="alert" className="text-sm text-red-600">
              {error}
            </p>
          ) : null}
          {notice && !error ? (
            <p role="status" className="text-sm text-emerald-700">
              {notice}
            </p>
          ) : null}
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-200 px-4 py-3">
          <button
            type="button"
            onClick={props.onClose}
            disabled={saving}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm"
          >
            닫기
          </button>
          <button
            type="button"
            onClick={() => void save()}
            disabled={saving}
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {saving ? '저장 중…' : isNew ? '그룹 만들기' : '저장'}
          </button>
        </div>
      </div>
    </div>
  );
}

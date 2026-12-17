import { useEffect, useState } from 'react';
import { getToken } from '../../../stores/auth';
import { toast } from '../../../components/ui/Toast';
import { Button } from '../../../components/ui/Button';
import { OnOffSwitch } from '../../../components/ui/OnOffSwitch';
import { saveAiBotStaffView } from '../../../api/aiChatbot';
import { Modal } from './AiChatbotKnowledge';

/**
 * 마케터 화면 설정(관리자) — AI 상담봇 메뉴에서 마케터에게 보일 화면을 고르고, CRM 에 상담봇 알림을 띄울지 정한다.
 * 처음에는 모두 보인다. 고친 내용(설정 저장)은 지금처럼 관리자만 할 수 있다.
 */
export function AiBotStaffViewModal({
  groups,
  hide,
  crm,
  onClose,
  onSaved,
}: {
  groups: { group: string; items: { view: string; label: string }[] }[];
  hide: string[];
  crm: boolean;
  onClose: () => void;
  onSaved: (next: { hide: string[]; crm: boolean }) => void;
}) {
  const [hidden, setHidden] = useState<string[]>(hide);
  const [crmOn, setCrmOn] = useState(crm);
  const [busy, setBusy] = useState(false);
  useEffect(() => setHidden(hide), [hide]);

  const save = async () => {
    const t = getToken();
    if (!t) return;
    setBusy(true);
    try {
      await saveAiBotStaffView(t, { hide: hidden, crm: crmOn });
      onSaved({ hide: hidden, crm: crmOn });
      toast.success('마케터 화면 설정을 저장했어요.');
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '저장하지 못했어요.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      narrow
      title="마케터에게 보일 화면"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>닫기</Button>
          <Button variant="primary" disabled={busy} onClick={() => void save()}>
            {busy ? '저장하는 중…' : '저장'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5 py-1">
        <p className="text-fluid-xs leading-relaxed text-slate-600">
          켠 화면만 마케터의 AI 상담봇 메뉴에 보여요. 설정을 바꾸는 일(규칙·학습 자료·수집 설정 저장)은 지금처럼 관리자만 할 수 있고, 마케터는 볼 수만 있어요. 대화방 안의 일(보내기·초안 버리기·맡기·사진·문구)은 마케터도 할 수 있어요.
        </p>
        {groups.map((g) => (
          <fieldset key={g.group} className="flex flex-col gap-2">
            <legend className="pb-1 text-fluid-xs font-bold text-slate-500">{g.group}</legend>
            {g.items.map((it) => (
              <OnOffSwitch
                key={it.view}
                label={it.label}
                checked={!hidden.includes(it.view)}
                onChange={(on) => setHidden((cur) => (on ? cur.filter((v) => v !== it.view) : [...cur, it.view]))}
              />
            ))}
          </fieldset>
        ))}
        <fieldset className="flex flex-col gap-2 border-t border-slate-200 pt-4">
          <legend className="sr-only">CRM</legend>
          <OnOffSwitch label="CRM 에 상담봇 알림 띄우기" checked={crmOn} onChange={setCrmOn} />
          <p className="text-fluid-2xs leading-relaxed text-slate-500">켜 두면 CRM 위쪽 「상담봇」 단추에 사람이 볼 대화(확인 기다림·답할 차례) 수가 뜨고, 눌러서 바로 대화를 열 수 있어요.</p>
        </fieldset>
      </div>
    </Modal>
  );
}

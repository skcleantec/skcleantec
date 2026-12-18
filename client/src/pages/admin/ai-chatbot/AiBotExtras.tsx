import { toast, confirmDialog } from '../../../components/ui/Toast';
import { useMemo, useState } from 'react';
import { Button } from '../../../components/ui/Button';
import { SegmentedControl } from '../../../components/ui/SegmentedControl';
import { OnOffSwitch } from '../../../components/ui/OnOffSwitch';
import { AI_CHATBOT_EXTRA_MODE_LABEL, AI_CHATBOT_EXTRA_MODES, aiChatbotExtraAmountText, type AiChatbotExtra, type AiChatbotExtraMode } from '@shared/aiChatbot';
import { Chip, FIELD_INPUT } from './aiBotShared';

const NO_GROUP = '그 밖';
const digits = (v: string) => v.replace(/[^0-9]/g, '').slice(0, 9);
const fmt = (v: string) => (v ? Number(v).toLocaleString('ko-KR') : '');
const MODE_HELP: Record<AiChatbotExtraMode, string> = {
  fixed: '해당하면 이 금액을 견적에 더해 한 금액으로 안내해요. 깎아 주는 금액은 「빼기」를 켜요.',
  unit: '봇이 수량(몇 장·몇 대·몇 평)을 여쭌 뒤 곱해서 견적에 더해요.',
  range: '봇이 범위로만 말하고 「정확한 금액은 현장 팀장님이 현장에서 확인한 뒤 자세히 안내해 드려요」라고 덧붙여요. 총 견적에는 넣지 않아요.',
  site: '봇이 금액을 말하지 않고 「현장 팀장님이 현장에서 확인한 뒤 안내해 드려요」라고만 해요.',
};

type Form = { id: string | null; when: string; group: string; mode: AiChatbotExtraMode; amount: string; max: string; unit: string; minus: boolean; note: string };
const blank = (group = ''): Form => ({ id: null, when: '', group, mode: 'fixed', amount: '', max: '', unit: '개', minus: false, note: '' });
const toForm = (x: AiChatbotExtra): Form => ({
  id: x.id,
  when: x.when,
  group: x.group ?? '',
  mode: x.mode ?? 'fixed',
  amount: Math.abs(x.amount) ? String(Math.abs(x.amount)) : '',
  max: x.max ? String(x.max) : '',
  unit: x.unit ?? '개',
  minus: x.amount < 0,
  note: x.note ?? '',
});

/** 추가 요금 — 항목마다 받는 방식(정해진 금액·수량마다·범위·현장 확인)과 「봇이 먼저 여쭙기」를 정한다 */
export function AiBotExtrasEditor({
  extras,
  canEdit,
  onChange,
  others = [],
}: {
  extras: AiChatbotExtra[];
  canEdit: boolean;
  onChange: (next: AiChatbotExtra[]) => void;
  /** 다른 브랜드의 추가 요금표 — 「다른 브랜드에서 가져오기」 */
  others?: { id: string; name: string; extras: AiChatbotExtra[] }[];
}) {
  /** 다른 브랜드 표를 가져온다 — 이름이 같은 항목은 그대로 두고 없는 것만 더한다(저장을 눌러야 바뀐다) */
  const importFrom = async (o: { name: string; extras: AiChatbotExtra[] }) => {
    const have = new Set(extras.map((x) => x.when.replace(/\s+/g, '')));
    const add = o.extras.filter((x) => !have.has(x.when.replace(/\s+/g, '')));
    if (!add.length) {
      toast.info(`${o.name}에 있는 항목은 모두 이미 있어요.`);
      return;
    }
    const ok = await confirmDialog({
      title: `${o.name} 추가 요금 ${add.length}가지를 가져올까요?`,
      body: `같은 이름의 항목(${o.extras.length - add.length}가지)은 그대로 두고, 없는 것만 더해요. 금액은 이 브랜드에 맞게 고친 뒤 「저장」을 눌러야 바뀌어요.`,
      confirmLabel: '가져오기',
    });
    if (!ok) return;
    const stamp = Date.now().toString(36);
    onChange([...extras, ...add.map((x, i) => ({ ...x, id: `${x.id.slice(0, 20)}-${stamp}${i}` }))]);
    toast.success(`${add.length}가지를 가져왔어요. 금액을 확인하고 「저장」을 눌러 주세요.`);
  };
  const [form, setForm] = useState<Form | null>(null);
  const groups = useMemo(() => {
    const names: string[] = [];
    for (const x of extras) {
      const g = x.group || NO_GROUP;
      if (!names.includes(g)) names.push(g);
    }
    return names;
  }, [extras]);

  const formOk = (f: Form) => {
    if (!f.when.trim()) return false;
    if (f.mode === 'site') return true;
    const a = Number(f.amount) || 0;
    if (!a) return false;
    if (f.mode === 'range') return (Number(f.max) || 0) >= a;
    return true;
  };
  const apply = () => {
    if (!form || !formOk(form)) return;
    const a = Number(form.amount) || 0;
    const item: AiChatbotExtra = {
      id: form.id ?? `x${Date.now().toString(36)}`,
      when: form.when.trim(),
      amount: form.mode === 'site' ? 0 : form.mode === 'fixed' && form.minus ? -a : a,
      on: form.id ? (extras.find((x) => x.id === form.id)?.on ?? true) : true,
      ...(form.mode !== 'fixed' ? { mode: form.mode } : {}),
      ...(form.mode === 'range' ? { max: Number(form.max) || a } : {}),
      ...(form.mode === 'unit' ? { unit: form.unit.trim() || '개' } : {}),
      ...(form.note.trim() ? { note: form.note.trim() } : {}),
      ...(form.group.trim() && form.group.trim() !== NO_GROUP ? { group: form.group.trim() } : {}),
    };
    onChange(form.id ? extras.map((x) => (x.id === form.id ? item : x)) : [...extras, item]);
    setForm(null);
  };

  const editor = (f: Form) => (
    <div className="flex flex-col gap-3 rounded-xl bg-white p-4 ring-1 ring-inset ring-slate-200">
      <div className="flex flex-wrap items-center gap-2">
        <input type="text" aria-label="어떤 때" maxLength={200} value={f.when} onChange={(e) => setForm({ ...f, when: e.target.value })} placeholder="예: 화장실에 곰팡이가 심하면" className={`${FIELD_INPUT} min-w-0 flex-1`} />
        <input type="text" aria-label="묶음" list="aibot-extra-groups" maxLength={30} value={f.group} onChange={(e) => setForm({ ...f, group: e.target.value })} placeholder="묶음 (예: 곰팡이)" className={`${FIELD_INPUT} w-[160px]`} />
        <datalist id="aibot-extra-groups">
          {groups.filter((g) => g !== NO_GROUP).map((g) => (
            <option key={g} value={g} />
          ))}
        </datalist>
      </div>
      <SegmentedControl ariaLabel="받는 방식" value={f.mode} onChange={(mode) => setForm({ ...f, mode })} options={AI_CHATBOT_EXTRA_MODES.map((m) => ({ value: m, label: AI_CHATBOT_EXTRA_MODE_LABEL[m] }))} />
      <p className="text-fluid-2xs leading-relaxed text-slate-500">{MODE_HELP[f.mode]}</p>
      {f.mode === 'site' ? null : (
        <div className="flex flex-wrap items-center gap-2 text-fluid-sm text-slate-700">
          {f.mode === 'unit' ? (
            <>
              <input type="text" aria-label="단위" maxLength={10} value={f.unit} onChange={(e) => setForm({ ...f, unit: e.target.value })} placeholder="장" className={`${FIELD_INPUT} w-[72px] text-center`} />
              <span>마다</span>
            </>
          ) : null}
          <input type="text" inputMode="numeric" aria-label={f.mode === 'range' ? '적게는' : '금액'} value={fmt(f.amount)} onChange={(e) => setForm({ ...f, amount: digits(e.target.value) })} placeholder="50,000" className={`${FIELD_INPUT} w-[128px] text-right`} />
          {f.mode === 'range' ? (
            <>
              <span>~</span>
              <input type="text" inputMode="numeric" aria-label="많게는" value={fmt(f.max)} onChange={(e) => setForm({ ...f, max: digits(e.target.value) })} placeholder="150,000" className={`${FIELD_INPUT} w-[128px] text-right`} />
            </>
          ) : null}
          <span className="text-fluid-xs text-slate-500">원</span>
          {f.mode === 'fixed' ? <OnOffSwitch checked={f.minus} showState={false} label="빼기(깎아 주는 금액)" onChange={(v) => setForm({ ...f, minus: v })} /> : null}
          {f.mode === 'range' && f.amount && (Number(f.max) || 0) < Number(f.amount) ? <span className="text-fluid-xs text-rose-700">뒤 금액이 앞 금액보다 커야 해요.</span> : null}
        </div>
      )}
      <input type="text" aria-label="안내할 때 덧붙일 말" maxLength={200} value={f.note} onChange={(e) => setForm({ ...f, note: e.target.value })} placeholder="안내할 때 덧붙일 말 (예: 조금만 있으면 무상이에요)" className={`${FIELD_INPUT} w-full`} />
      <div className="flex flex-wrap items-center gap-3">
        <span className="flex-1" />
        <Button onClick={() => setForm(null)}>취소</Button>
        <Button variant="primary" disabled={!formOk(f)} onClick={apply}>
          {f.id ? '고치기' : '넣기'}
        </Button>
      </div>
    </div>
  );

  return (
    <div className="flex flex-col gap-4">
      <p className="text-fluid-xs leading-relaxed text-slate-500">
        여기 넣은 추가 요금이 학습 자료의 금액보다 먼저예요. 금액이 정해진 것은 봇이 견적에 더해 안내하고, 범위로 둔 것은 범위만 말한 뒤 현장 팀장님이 확정한다고 안내해요. 봇은 처음에 큰 질문만 하고, 고객이 「있다」고 한 것만 같은 묶음 안에서 어느 부위에 어느 정도인지 되물어 금액을 정해요. 발주서를 발급할 때 더해진 추가 요금은 「추가 시공」 칸으로 따로 들어가요.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Chip tone={extras.filter((x) => x.on).length ? 'on' : 'lock'}>켜진 것 {extras.filter((x) => x.on).length}가지</Chip>
        <span className="flex-1" />
        {canEdit && !form
          ? others.map((o) => (
              <Button key={o.id} onClick={() => void importFrom(o)} title={`${o.name}의 추가 요금 ${o.extras.length}가지 중 없는 것만 가져와요`}>
                {o.name}에서 가져오기
              </Button>
            ))
          : null}
        {canEdit && !form ? (
          <Button variant="primary" onClick={() => setForm(blank())}>
            추가 요금 넣기
          </Button>
        ) : null}
      </div>
      {form && !form.id ? editor(form) : null}
      {extras.length === 0 && !form ? <p className="rounded-xl bg-slate-50 px-4 py-6 text-center text-fluid-sm text-slate-500">아직 넣은 추가 요금이 없어요.</p> : null}
      {groups.map((g) => (
        <section key={g} aria-label={g} className="flex flex-col gap-1.5">
          <h3 className="text-fluid-sm font-bold text-slate-900">{g}</h3>
          {extras
            .filter((x) => (x.group || NO_GROUP) === g)
            .map((x) =>
              form?.id === x.id ? (
                <div key={x.id}>{editor(form)}</div>
              ) : (
                <div key={x.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl bg-slate-50 px-3 py-2">
                  <OnOffSwitch checked={x.on} disabled={!canEdit} showState={false} title={`${x.when} 켜기`} onChange={(v) => onChange(extras.map((y) => (y.id === x.id ? { ...y, on: v } : y)))} />
                  <div className="min-w-0 flex-1">
                    <p className={`text-fluid-sm ${x.on ? 'text-slate-900' : 'text-slate-500'}`}>{x.when}</p>
                    {x.note ? <p className="text-fluid-2xs text-slate-500">{x.note}</p> : null}
                  </div>
                  {(x.mode ?? 'fixed') !== 'fixed' ? <Chip tone={x.mode === 'unit' ? 'on' : 'warn'}>{AI_CHATBOT_EXTRA_MODE_LABEL[x.mode ?? 'fixed']}</Chip> : null}
                  <span className="shrink-0 text-fluid-sm font-bold tabular-nums text-slate-900">{aiChatbotExtraAmountText(x)}</span>
                  {canEdit ? (
                    <>
                      <Button size="sm" onClick={() => setForm(toForm(x))}>
                        고치기
                      </Button>
                      <Button size="sm" variant="quiet" aria-label={`${x.when} 지우기`} onClick={() => onChange(extras.filter((y) => y.id !== x.id))}>
                        지우기
                      </Button>
                    </>
                  ) : null}
                </div>
              ),
            )}
        </section>
      ))}
    </div>
  );
}

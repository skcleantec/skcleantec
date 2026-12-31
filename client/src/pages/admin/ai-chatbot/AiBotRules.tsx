import { useEffect, useState, type ReactNode } from 'react';
import { Button } from '../../../components/ui/Button';
import { SegmentedControl } from '../../../components/ui/SegmentedControl';
import { OnOffSwitch } from '../../../components/ui/OnOffSwitch';
import {
  AI_CHATBOT_DEFAULT_AFTER_HOURS,
  AI_CHATBOT_DEFAULT_DISCLOSURE,
  AI_CHATBOT_RULE_KIND_LABEL,
  AI_CHATBOT_SIDO,
  AI_CHATBOT_TONE_LABEL,
  aiChatbotExtraAmountText,
  type AiChatbotBrandSettings,
  type AiChatbotForm,
  type AiChatbotRule,
  type AiChatbotRuleKind,
  type AiChatbotTone,
} from '@shared/aiChatbot';
import { Modal } from './AiChatbotKnowledge';
import { CARD, Chip, FIELD_INPUT, type AiBotCtx } from './aiBotShared';
import { getToken } from '../../../stores/auth';
import { fetchAiBotLearnLog, type AiBotLearnLog } from '../../../api/aiChatbot';
import { AiBotExtrasEditor } from './AiBotExtras';

type Key = 'pricing' | 'extras' | 'notes' | 'forms' | 'hello' | 'tone' | AiChatbotRuleKind | 'regions' | 'channels' | 'notify' | 'presence' | 'callHours' | 'afterHours';
const TEXTAREA = 'w-full resize-none rounded-lg bg-field px-3 py-2.5 text-fluid-sm leading-relaxed text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-300 disabled:opacity-60';

/** 응대 규칙 — 카드에는 지금 값 요약과 「설정」 버튼만. 고치는 건 팝업에서 */
/** 말로 가르쳐서(또는 학습 내용에서 고쳐서) 바뀐 기록 — 시험용 줄은 뺀다 */
function useTaught(brandId: string, stamp: unknown): AiBotLearnLog[] {
  const [items, setItems] = useState<AiBotLearnLog[]>([]);
  useEffect(() => {
    const t = getToken();
    if (!t || !brandId) return;
    let alive = true;
    void fetchAiBotLearnLog(t, brandId)
      .then((r) => {
        if (alive) setItems(r.items.filter((x) => (x.source === '말로 가르치기' || x.source === '학습 내용') && !(x.instruction ?? '').startsWith('[시험')));
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [brandId, stamp]);
  return items;
}

export function AiBotRules({ ctx }: { ctx: AiBotCtx }) {
  const { brand } = ctx;
  // 설정이 바뀔 때마다(가르친 것을 적용하면 brand 가 새로 온다) 다시 읽는다
  const taught = useTaught(ctx.brandId, brand);
  const [open, setOpen] = useState<Key | null>(null);
  const ofKind = (k: AiChatbotRuleKind) => brand.rules.filter((r) => r.kind === k);
  const onCount = (k: AiChatbotRuleKind) => ofKind(k).filter((r) => r.on).length;
  const firstOn = (k: AiChatbotRuleKind) => ofKind(k).find((r) => r.on)?.title ?? '켜진 규칙이 없어요';
  const won = (n: number) => `${n.toLocaleString('ko-KR')}원`;
  const pr = brand.pricing;
  const cards: { key: Key; title: string; chip: ReactNode; line1: string; line2: string }[] = [
    {
      key: 'pricing',
      title: '견적 금액·페이백',
      chip: <Chip tone={pr.rows.length ? 'on' : 'lock'}>{pr.rows.length ? `금액 ${pr.rows.length}줄` : '금액표 없음'}</Chip>,
      line1:
        pr.rows
          .slice(0, 3)
          .map((r) => `${r.label} ${won(r.price)}`)
          .join(' · ') || '평수별 금액을 넣어 두면 봇이 이 금액으로 안내해요',
      line2: pr.payback > 0 ? `페이백 ${won(pr.payback)}` : '페이백 안내 안 함',
    },
    {
      key: 'extras',
      title: '추가 요금',
      chip: <Chip tone={pr.extras.some((x) => x.on) ? 'on' : 'lock'}>{pr.extras.filter((x) => x.on).length}가지</Chip>,
      line1:
        pr.extras
          .filter((x) => x.on)
          .slice(0, 3)
          .map((x) => `${x.when} ${aiChatbotExtraAmountText(x)}`)
          .join(' · ') || '곰팡이·준공·가전처럼 더 받는 것과 금액을 넣어 두면 봇이 이 기준으로 안내해요',
      line2: '고객이 「있다」고 한 것만 부위·정도를 되물어 금액을 정해요',
    },
    {
      key: 'notes',
      title: '가르친 것',
      chip: <Chip tone={taught.length + brand.notes.length ? 'on' : 'lock'}>{taught.length + brand.notes.length}개</Chip>,
      line1: taught[0]?.instruction ?? brand.notes[brand.notes.length - 1]?.text ?? '화면 아래 「말로 가르치기」로 가르친 내용이 여기 모여요',
      line2: `말로 가르친 것 ${taught.length}번 · 따로 적어 둔 것 ${brand.notes.length}개`,
    },
    {
      key: 'forms',
      title: '정해진 서식',
      chip: <Chip tone={brand.forms.some((f) => f.on) ? 'on' : 'lock'}>{brand.forms.filter((f) => f.on).length}개</Chip>,
      line1: brand.forms.filter((f) => f.on).map((f) => f.name).join(' · ') || '견적 안내·예약금 입금 방법처럼 그대로 보낼 글을 넣어 두세요',
      line2: '봇이 고쳐 쓰지 않고 글자 그대로 보내요',
    },
    {
      key: 'hello',
      title: 'AI 안내 문구',
      chip: <Chip tone={brand.disclosureOn ? 'on' : 'lock'}>{brand.disclosureOn ? '채팅으로 보냄' : '보내지 않음'}</Chip>,
      line1: brand.disclosureOn ? `「${brand.disclosure}」` : '채팅으로는 AI 라고 먼저 알리지 않아요',
      line2: '「사람이세요?」라고 물으면 AI 라고 답해요',
    },
    {
      key: 'tone',
      title: '말투',
      chip: <Chip tone="info">{AI_CHATBOT_TONE_LABEL[brand.tone]}</Chip>,
      line1: brand.replyLength === 'short' ? '2~3문장으로 짧게' : '자세히 풀어서',
      line2: `답하는 속도 ${brand.replyDelayMinSec}~${brand.replyDelayMaxSec}초`,
    },
    { key: 'quote', title: '견적 규칙', chip: <Chip tone={brand.quoteAllowed ? 'on' : 'warn'}>{brand.quoteAllowed ? `규칙 ${onCount('quote')}개` : '금액 말하지 않음'}</Chip>, line1: firstOn('quote'), line2: brand.quoteAllowed ? '금액은 「견적 금액·페이백」 표를 따라요' : '금액은 사람이 안내해요' },
    { key: 'handoff', title: '사람에게 넘기기', chip: <Chip tone="on">규칙 {onCount('handoff')}개</Chip>, line1: firstOn('handoff'), line2: '넘길 때 텔레그램으로 알려요' },
    { key: 'forbid', title: '하면 안 되는 말', chip: <Chip tone="lock">규칙 {onCount('forbid')}개</Chip>, line1: firstOn('forbid'), line2: '숨고 약관을 지키는 규칙은 끌 수 없어요' },
    {
      key: 'regions',
      title: '받는 지역',
      chip: <Chip tone="info">{brand.regions.allow.length ? `${brand.regions.allow.length}곳` : '없음'}</Chip>,
      line1: brand.regions.allow.join('·') || '받는 지역을 골라 주세요',
      line2: brand.regions.deny.length ? `받지 않는 곳: ${brand.regions.deny.join('·')}` : '받지 않는 곳 없음',
    },
    {
      key: 'channels',
      title: '채널',
      chip: <Chip tone="info">{[brand.channels.soomgo ? '숨고' : '', brand.channels.miso ? '미소' : ''].filter(Boolean).join('·') || '없음'}</Chip>,
      line1: '봇이 응대할 채팅 채널',
      line2: '미소는 숨고 다음에 붙여요',
    },
    {
      key: 'notify',
      title: '텔레그램 알림',
      chip: <Chip tone="on">{[brand.notify.onDraft, brand.notify.onHandoff, brand.notify.onStop].filter(Boolean).length}가지</Chip>,
      line1: [brand.notify.onDraft ? '초안이 생기면' : '', brand.notify.onHandoff ? '사람에게 넘길 때' : '', brand.notify.onStop ? '봇이 멈췄을 때' : ''].filter(Boolean).join(' · ') || '알림 없음',
      line2: '텔레그램 연결은 봇 엔진과 함께 붙여요',
    },
    {
      key: 'presence',
      title: '고객 접속 중 활용',
      chip: <Chip tone={brand.presence.nudgeOnline || brand.presence.tellBot ? 'on' : 'lock'}>{[brand.presence.nudgeOnline, brand.presence.tellBot].filter(Boolean).length ? `${[brand.presence.nudgeOnline, brand.presence.tellBot].filter(Boolean).length}가지` : '꺼짐'}</Chip>,
      line1: [brand.presence.nudgeOnline ? '접속 중일 때만 재문의' : '', brand.presence.tellBot ? '봇에게 접속 중 알리기' : ''].filter(Boolean).join(' · ') || '숨고 초록 점(접속 중)을 봇이 쓰지 않아요',
      line2: '관제에는 켜고 끄기와 상관없이 접속 중이 보여요',
    },
    { key: 'callHours', title: '마케터 통화 시간', chip: <Chip tone="on">{`${brand.callHours.from}~${brand.callHours.to}`}</Chip>, line1: '이 시간 안의 통화 요청은 바로 마케터에게 전달(텔레그램)', line2: '밖이면 연락처와 통화 가능한 편한 시간을 받아 둬요' },
    { key: 'afterHours', title: '근무 시간 밖 안내', chip: <Chip tone={brand.afterHours.on ? 'on' : 'lock'}>{brand.afterHours.on ? '켜짐' : '꺼짐'}</Chip>, line1: brand.afterHours.on ? `「${brand.afterHours.text}」` : '시간 밖에는 답하지 않아요', line2: '근무 시간은 「근무 일정」에서 정해요' },
  ];

  return (
    <div className="flex flex-col gap-4">
      <p className="text-fluid-xs text-slate-500">카드의 「설정」을 누르면 창이 열려요. 규칙은 평소 말로 적으면 봇이 그대로 따라요.</p>
      <section aria-label="설정 카드" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map((c) => (
          <div key={c.key} className={`${CARD} flex min-h-[156px] flex-col gap-2 px-5 py-4`}>
            <div className="flex items-center gap-2">
              <h2 className="text-fluid-sm font-bold text-slate-900">{c.title}</h2>
              {c.chip}
            </div>
            <p className="line-clamp-2 text-fluid-xs leading-relaxed text-slate-700">{c.line1}</p>
            <p className="line-clamp-1 text-fluid-2xs text-slate-500">{c.line2}</p>
            <div className="mt-auto flex justify-end">
              <Button onClick={() => setOpen(c.key)}>설정</Button>
            </div>
          </div>
        ))}
      </section>
      {open ? <SettingModal key={open} what={open} ctx={ctx} taught={taught} onClose={() => setOpen(null)} /> : null}
    </div>
  );
}

const TITLE: Record<Key, string> = {
  pricing: '견적 금액·페이백',
  extras: '추가 요금',
  notes: '가르친 것',
  forms: '정해진 서식',
  hello: 'AI 안내 문구',
  tone: '말투',
  quote: AI_CHATBOT_RULE_KIND_LABEL.quote,
  handoff: AI_CHATBOT_RULE_KIND_LABEL.handoff,
  forbid: AI_CHATBOT_RULE_KIND_LABEL.forbid,
  regions: '받는 지역',
  channels: '채널',
  notify: '텔레그램 알림',
  presence: '고객 접속 중 활용',
  callHours: '마케터 통화 시간',
  afterHours: '근무 시간 밖 안내',
};

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[88px_minmax(0,1fr)] items-center gap-x-3">
      <span className="text-fluid-xs text-slate-500">{label}</span>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

function SettingModal({ what, ctx, taught, onClose }: { what: Key; ctx: AiBotCtx; taught: AiBotLearnLog[]; onClose: () => void }) {
  const { canEdit, saveBrand } = ctx;
  const [d, setD] = useState<AiChatbotBrandSettings>(ctx.brand);
  const [saving, setSaving] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newBody, setNewBody] = useState('');
  const [denyInput, setDenyInput] = useState('');
  const [editId, setEditId] = useState<string | null>(null);
  const [formEdit, setFormEdit] = useState<AiChatbotForm | null>(null);
  // 서식은 브랜드마다 따로 — 위에서 브랜드를 바꾸지 않고 여기 드롭다운으로 골라 고친다
  const formBrandIds = Object.keys(ctx.brandNames ?? {}).length ? Object.keys(ctx.brandNames ?? {}) : [ctx.brandId];
  const [fBrand, setFBrand] = useState(ctx.brandId);
  const [fm, setFm] = useState<Record<string, AiChatbotForm[]>>(() =>
    Object.fromEntries(formBrandIds.map((id) => [id, id === ctx.brandId ? ctx.brand.forms : (ctx.settings.brands[id]?.forms ?? [])])),
  );
  const curForms = fm[fBrand] ?? [];
  const setForms = (fn: (cur: AiChatbotForm[]) => AiChatbotForm[]) => setFm((p) => ({ ...p, [fBrand]: fn(p[fBrand] ?? []) }));
  const brandLabel = (id: string) => ctx.brandNames?.[id] ?? (id === ctx.brandId ? ctx.brandName : '브랜드');
  const isRules = what === 'quote' || what === 'handoff' || what === 'forbid';
  const wide = isRules || what === 'forms' || what === 'pricing' || what === 'extras' || what === 'notes';
  const [newLabel, setNewLabel] = useState('');
  const [newPrice, setNewPrice] = useState('');
  const [newNote, setNewNote] = useState('');
  const delayBad = d.replyDelayMaxSec < d.replyDelayMinSec;
  // 긴 내용은 한 줄 목록으로 접어 두고, 누른 것만 펼친다
  const [openIds, setOpenIds] = useState<Set<string>>(new Set());
  const isOpen = (id: string) => openIds.has(id);
  const toggle = (id: string) =>
    setOpenIds((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const FOLD_BTN = 'flex min-w-0 flex-1 items-center gap-2 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500';
  const arrow = (open: boolean) => (
    <span aria-hidden className={`shrink-0 text-fluid-2xs text-slate-500 transition-transform ${open ? 'rotate-90' : ''}`}>
      ▶
    </span>
  );

  const save = async () => {
    setSaving(true);
    const ok = what === 'forms' && ctx.saveForms ? await ctx.saveForms(fm, `${TITLE[what]}을(를) 저장했어요.`) : await saveBrand(d, `${TITLE[what]}을(를) 저장했어요.`);
    setSaving(false);
    if (ok) onClose();
  };
  const setRule = (id: string, patch: Partial<AiChatbotRule>) => setD((p) => ({ ...p, rules: p.rules.map((r) => (r.id === id ? { ...r, ...patch } : r)) }));
  const addRule = () => {
    const title = newTitle.trim();
    if (!title || !isRules) return;
    const id = `u${Date.now().toString(36)}`;
    setD((p) => ({ ...p, rules: [...p.rules, { id, kind: what as AiChatbotRuleKind, title, body: newBody.trim(), on: true }] }));
    setNewTitle('');
    setNewBody('');
  };
  const addDeny = () => {
    const v = denyInput.trim();
    if (!v) return;
    setD((p) => ({ ...p, regions: { ...p.regions, deny: p.regions.deny.includes(v) ? p.regions.deny : [...p.regions.deny, v] } }));
    setDenyInput('');
  };

  let body: ReactNode = null;
  if (what === 'pricing') {
    const P = d.pricing;
    const setP = (patch: Partial<typeof P>) => setD((p) => ({ ...p, pricing: { ...p.pricing, ...patch } }));
    const digits = (v: string) => v.replace(/[^0-9]/g, '').slice(0, 9);
    const fmt = (n: number) => (n ? n.toLocaleString('ko-KR') : '');
    const addRow = () => {
      const label = newLabel.trim();
      if (!label || P.rows.some((r) => r.label === label)) return;
      setP({ rows: [...P.rows, { id: `p${Date.now().toString(36)}`, label, price: Number(digits(newPrice)) || 0 }] });
      setNewLabel('');
      setNewPrice('');
    };
    const HEAD = 'text-fluid-sm font-bold text-slate-900';
    const DEL = 'shrink-0 rounded-lg px-2 py-1 text-fluid-xs text-slate-500 hover:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400';
    body = (
      <div className="flex flex-col gap-5">
        <p className="text-fluid-xs leading-relaxed text-slate-500">여기 넣은 금액이 학습 자료의 금액보다 먼저예요. 봇은 이 금액표로 견적을 말하고, 해당하는 추가 금액을 더해 안내해요.</p>
        <div className="flex flex-col gap-2">
          <h3 className={HEAD}>금액표</h3>
          {P.rows.map((r) => (
            <div key={r.id} className="flex items-center gap-2">
              <input type="text" aria-label="항목" maxLength={60} disabled={!canEdit} value={r.label} onChange={(e) => setP({ rows: P.rows.map((x) => (x.id === r.id ? { ...x, label: e.target.value } : x)) })} className={`${FIELD_INPUT} min-w-0 flex-1`} />
              <input type="text" inputMode="numeric" aria-label={`${r.label} 금액`} disabled={!canEdit} value={fmt(r.price)} onChange={(e) => setP({ rows: P.rows.map((x) => (x.id === r.id ? { ...x, price: Number(digits(e.target.value)) || 0 } : x)) })} className={`${FIELD_INPUT} w-[128px] text-right`} />
              <span className="text-fluid-xs text-slate-500">원</span>
              {canEdit ? (
                <button type="button" aria-label={`${r.label} 지우기`} onClick={() => setP({ rows: P.rows.filter((x) => x.id !== r.id) })} className={DEL}>
                  지우기
                </button>
              ) : null}
            </div>
          ))}
          {canEdit ? (
            <div className="flex items-center gap-2">
              <input type="text" aria-label="새 항목" maxLength={60} value={newLabel} onChange={(e) => setNewLabel(e.target.value)} placeholder="예: 공급 35평 아파트" className={`${FIELD_INPUT} min-w-0 flex-1`} />
              <input type="text" inputMode="numeric" aria-label="새 금액" value={newPrice ? Number(digits(newPrice)).toLocaleString('ko-KR') : ''} onChange={(e) => setNewPrice(digits(e.target.value))} placeholder="350,000" className={`${FIELD_INPUT} w-[128px] text-right`} />
              <span className="text-fluid-xs text-slate-500">원</span>
              <Button disabled={!newLabel.trim() || P.rows.some((r) => r.label === newLabel.trim())} onClick={addRow}>
                넣기
              </Button>
            </div>
          ) : null}
        </div>
        <p className="rounded-xl bg-slate-50 px-3 py-2 text-fluid-xs text-slate-700">더 받는 금액(곰팡이·준공·가전 등)은 「추가 요금」 카드에서 정해요. 지금 켜진 것 {P.extras.filter((x) => x.on).length}가지.</p>
        <div className="flex flex-col gap-2">
          <h3 className={HEAD}>페이백</h3>
          <div className="flex flex-wrap items-center gap-2">
            <input type="text" inputMode="numeric" aria-label="페이백 금액" disabled={!canEdit} value={fmt(P.payback)} onChange={(e) => setP({ payback: Number(digits(e.target.value)) || 0 })} placeholder="0" className={`${FIELD_INPUT} w-[128px] text-right`} />
            <span className="text-fluid-xs text-slate-500">원</span>
            <input type="text" aria-label="페이백 조건" maxLength={200} disabled={!canEdit} value={P.paybackWhen} onChange={(e) => setP({ paybackWhen: e.target.value })} placeholder="예: 청소 후 별점 5점 리뷰를 남기면" className={`${FIELD_INPUT} min-w-[220px] flex-1`} />
          </div>
          <p className="text-fluid-2xs text-slate-500">0원이면 페이백을 안내하지 않아요.</p>
        </div>
        <div className="flex flex-col gap-2">
          <label htmlFor="aibot-price-memo" className={HEAD}>
            계산할 때 지킬 것
          </label>
          <textarea id="aibot-price-memo" rows={4} maxLength={2000} disabled={!canEdit} value={P.memo} onChange={(e) => setP({ memo: e.target.value })} placeholder="예: 표에 없는 평수는 가까운 위 평수 금액으로 안내한다. 40평이 넘으면 금액을 말하지 않고 담당자에게 넘긴다." className={TEXTAREA} />
        </div>
      </div>
    );
  } else if (what === 'extras') {
    body = (
      <AiBotExtrasEditor
        extras={d.pricing.extras}
        canEdit={canEdit}
        onChange={(extras) => setD((p) => ({ ...p, pricing: { ...p.pricing, extras } }))}
        others={Object.entries(ctx.settings.brands)
          .filter(([id, b]) => id !== ctx.brandId && b.pricing.extras.length > 0)
          .map(([id, b]) => ({ id, name: ctx.brandNames?.[id] ?? '다른 브랜드', extras: b.pricing.extras }))}
      />
    );
  } else if (what === 'notes') {
    body = (
      <div className="flex flex-col gap-2.5">
        <h3 className="text-fluid-sm font-bold text-slate-900">말로 가르친 것 {taught.length}번</h3>
        <p className="text-fluid-xs leading-relaxed text-slate-500">「말로 가르치기」에서 「적용」을 누른 것이 새것부터 모여요. 가르친 말은 알맞은 곳(규칙·견적 금액·추가 요금)에 들어가고, 무엇이 어떻게 바뀌었는지 여기서 볼 수 있어요.</p>
        {taught.length === 0 ? <p className="rounded-xl bg-slate-50 px-4 py-6 text-center text-fluid-xs text-slate-500">아직 말로 가르쳐서 적용한 것이 없어요.</p> : null}
        <div className="flex flex-col gap-1">
          {taught.map((x) => (
            <div key={x.id} className="rounded-xl bg-slate-50 px-3 py-2">
              <button type="button" aria-expanded={isOpen(x.id)} onClick={() => toggle(x.id)} className={`${FOLD_BTN} w-full`}>
                {arrow(isOpen(x.id))}
                <span className={`min-w-0 flex-1 text-fluid-xs text-slate-900 ${isOpen(x.id) ? 'whitespace-pre-wrap font-bold leading-relaxed' : 'truncate'}`}>{x.instruction || '(가르친 말 없음)'}</span>
                <span className="shrink-0 text-fluid-2xs tabular-nums text-slate-500">{new Date(x.createdAt).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
              </button>
              {isOpen(x.id) ? (
                <ul className="mt-2 flex flex-col gap-1 border-t border-slate-200 pt-2 pl-5">
                  {x.lines.map((l, k) => (
                    <li key={k} className="whitespace-pre-wrap text-fluid-2xs leading-relaxed text-slate-700">
                      → {l.text}
                    </li>
                  ))}
                  {x.userName ? <li className="text-fluid-2xs text-slate-500">{x.userName} 님이 가르침</li> : null}
                </ul>
              ) : null}
            </div>
          ))}
        </div>
        <h3 className="mt-2 text-fluid-sm font-bold text-slate-900">따로 적어 둔 것 {d.notes.length}개</h3>
        <p className="text-fluid-xs leading-relaxed text-slate-500">규칙으로 나누기 애매한 내용을 한 줄씩 적어 두는 곳이에요. 봇이 꼭 따라요.</p>
        {d.notes.map((n) => (
          <div key={n.id} className="flex items-start gap-3 rounded-xl bg-slate-50 px-4 py-3">
            <span className="min-w-0 flex-1 whitespace-pre-wrap text-fluid-xs leading-relaxed text-slate-900">{n.text}</span>
            {canEdit ? (
              <button type="button" onClick={() => setD((p) => ({ ...p, notes: p.notes.filter((x) => x.id !== n.id) }))} className="shrink-0 rounded-lg px-2 py-1 text-fluid-xs text-slate-500 hover:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400">
                지우기
              </button>
            ) : null}
          </div>
        ))}
        {canEdit ? (
          <div className="flex items-end gap-2">
            <textarea aria-label="새로 가르칠 것" rows={2} maxLength={600} value={newNote} onChange={(e) => setNewNote(e.target.value)} placeholder="예: 반려동물이 있는 집은 털 제거 추가 작업이 있다고 먼저 알린다" className={TEXTAREA} />
            <Button
              disabled={!newNote.trim()}
              onClick={() => {
                setD((p) => ({ ...p, notes: [...p.notes, { id: `n${Date.now().toString(36)}`, text: newNote.trim() }] }));
                setNewNote('');
              }}
            >
              넣기
            </Button>
          </div>
        ) : null}
      </div>
    );
  } else if (what === 'forms') {
    const setForm = (id: string, patch: Partial<AiChatbotForm>) => setForms((cur) => cur.map((f) => (f.id === id ? { ...f, ...patch } : f)));
    body = formEdit ? (
      <div className="flex flex-col gap-3">
        <p className="text-fluid-xs font-semibold text-slate-600">브랜드: {brandLabel(fBrand)}</p>
        <Row label="이름">
          <input type="text" aria-label="서식 이름" maxLength={40} value={formEdit.name} onChange={(e) => setFormEdit({ ...formEdit, name: e.target.value.replace(/[[\]]/g, '') })} placeholder="예: 예약금 입금 방법" className={`${FIELD_INPUT} w-full max-w-[320px]`} />
        </Row>
        <Row label="언제 보내나요">
          <input type="text" aria-label="언제 보내는지" maxLength={200} value={formEdit.when} onChange={(e) => setFormEdit({ ...formEdit, when: e.target.value })} placeholder="예: 고객이 예약하겠다고 하거나 입금 방법을 물을 때" className={`${FIELD_INPUT} w-full`} />
        </Row>
        <label htmlFor="aibot-form-body" className="text-fluid-xs text-slate-500">
          보낼 글 (글자 그대로 나가요. 한 줄에 --- 만 쓰면 거기서 메시지를 나눠 보내요)
        </label>
        <textarea id="aibot-form-body" rows={10} maxLength={3000} value={formEdit.body} onChange={(e) => setFormEdit({ ...formEdit, body: e.target.value })} className={TEXTAREA} />
        {curForms.some((f) => f.id !== formEdit.id && f.name === formEdit.name.trim()) ? <span className="text-fluid-xs text-rose-700">같은 이름의 서식이 있어요.</span> : null}
        <div className="flex gap-2">
          <Button
            variant="primary"
            disabled={!formEdit.name.trim() || !formEdit.body.trim() || curForms.some((f) => f.id !== formEdit.id && f.name === formEdit.name.trim())}
            onClick={() => {
              const clean = { ...formEdit, name: formEdit.name.trim(), when: formEdit.when.trim() };
              setForms((cur) => (cur.some((f) => f.id === clean.id) ? cur.map((f) => (f.id === clean.id ? clean : f)) : [...cur, clean]));
              setFormEdit(null);
            }}
          >
            목록에 넣기
          </Button>
          <Button onClick={() => setFormEdit(null)}>돌아가기</Button>
        </div>
      </div>
    ) : (
      <div className="flex flex-col gap-2.5">
        {formBrandIds.length > 1 ? (
          <label className="flex items-center gap-2 text-fluid-sm font-semibold text-slate-700">
            브랜드
            <select
              aria-label="서식 브랜드"
              value={fBrand}
              onChange={(e) => setFBrand(e.target.value)}
              className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-fluid-sm font-semibold text-slate-900 focus:border-blue-500 focus:outline-none"
            >
              {formBrandIds.map((id) => (
                <option key={id} value={id}>
                  {brandLabel(id)} ({(fm[id] ?? []).length}개)
                </option>
              ))}
            </select>
            <span className="text-fluid-2xs font-normal text-slate-500">서식은 브랜드마다 따로예요. 고른 브랜드 방에서만 써요.</span>
          </label>
        ) : null}
        <p className="text-fluid-xs leading-relaxed text-slate-500">견적 안내, 예약금 입금 방법, 발주서 안내처럼 늘 같은 글은 여기에 넣어 두세요. 봇이 「언제 보내나요」를 보고 알맞을 때 글자 그대로 보내요.</p>
        {curForms.length === 0 ? <p className="rounded-xl bg-slate-50 px-4 py-6 text-center text-fluid-xs text-slate-500">아직 서식이 없어요.</p> : null}
        {curForms.map((f) => (
          <div key={f.id} className="flex items-start gap-3 rounded-xl bg-slate-50 px-4 py-3">
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <button type="button" aria-expanded={isOpen(f.id)} onClick={() => toggle(f.id)} className={FOLD_BTN}>
                {arrow(isOpen(f.id))}
                <span className="shrink-0 text-fluid-sm font-bold text-slate-900">{f.name}</span>
                <span className="min-w-0 flex-1 truncate text-fluid-2xs text-slate-500">{f.when || '언제 보내는지 적어 주세요'}</span>
              </button>
              {isOpen(f.id) ? <span className="whitespace-pre-wrap pl-5 text-fluid-xs leading-relaxed text-slate-700">{f.body}</span> : null}
            </div>
            {canEdit ? (
              <>
                <button type="button" onClick={() => setFormEdit(f)} className="shrink-0 px-1 text-fluid-xs text-blue-700 hover:underline">
                  고치기
                </button>
                <button type="button" onClick={() => setForms((cur) => cur.filter((x) => x.id !== f.id))} className="shrink-0 px-1 text-fluid-xs text-rose-700 hover:underline">
                  지우기
                </button>
              </>
            ) : null}
            <OnOffSwitch checked={f.on} disabled={!canEdit} showState={false} title={`${f.name} 켜기`} onChange={(v) => setForm(f.id, { on: v })} />
          </div>
        ))}
        {canEdit && curForms.length < 30 ? (
          <div className="flex justify-end">
            <Button onClick={() => setFormEdit({ id: `f${Date.now().toString(36)}`, name: '', when: '', body: '', on: true })}>+ 서식</Button>
          </div>
        ) : null}
      </div>
    );
  } else if (what === 'hello') {
    body = (
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-4 py-3">
          <span className="text-fluid-sm text-slate-800">방마다 처음 답할 때 채팅으로 AI 안내를 보내요</span>
          <OnOffSwitch checked={d.disclosureOn} disabled={!canEdit} onChange={(v) => setD((p) => ({ ...p, disclosureOn: v }))} />
        </div>
        <p className="text-fluid-2xs leading-relaxed text-slate-500">꺼 두면 채팅으로는 먼저 알리지 않아요. 그래도 고객이 「사람이세요?」라고 물으면 AI 상담도우미라고 답해요(끌 수 없는 규칙).</p>
        <label htmlFor="aibot-hello" className="text-fluid-xs text-slate-500">
          안내 문구
        </label>
        <textarea id="aibot-hello" rows={3} maxLength={300} disabled={!canEdit} value={d.disclosure} onChange={(e) => setD((p) => ({ ...p, disclosure: e.target.value }))} className={TEXTAREA} />
        {d.disclosure.trim() === AI_CHATBOT_DEFAULT_DISCLOSURE ? (
          <span className="text-fluid-2xs text-slate-500">기본값</span>
        ) : (
          <button type="button" disabled={!canEdit} onClick={() => setD((p) => ({ ...p, disclosure: AI_CHATBOT_DEFAULT_DISCLOSURE }))} className="w-fit text-fluid-xs text-blue-700 hover:underline">
            기본 문구로 되돌리기
          </button>
        )}
        {!/AI/i.test(d.disclosure) ? <span className="text-fluid-xs text-rose-700">「AI」라는 말이 빠졌어요. 사람인 척하면 안 돼요.</span> : null}
      </div>
    );
  } else if (what === 'tone') {
    body = (
      <div className="flex flex-col gap-4">
        <Row label="분위기">
          <SegmentedControl<AiChatbotTone> ariaLabel="분위기" value={d.tone} onChange={(tone) => setD((p) => ({ ...p, tone }))} options={(['neat', 'warm', 'lively'] as const).map((t) => ({ value: t, label: AI_CHATBOT_TONE_LABEL[t], disabled: !canEdit }))} />
        </Row>
        <Row label="답 길이">
          <SegmentedControl
            ariaLabel="답 길이"
            value={d.replyLength}
            onChange={(replyLength) => setD((p) => ({ ...p, replyLength }))}
            options={[
              { value: 'short', label: '2~3문장', disabled: !canEdit },
              { value: 'detail', label: '자세히', disabled: !canEdit },
            ]}
          />
        </Row>
        <Row label="답하는 속도">
          <div className="flex flex-wrap items-center gap-2 text-fluid-sm text-slate-700">
            <input type="number" min={1} max={120} aria-label="가장 빠를 때(초)" disabled={!canEdit} value={d.replyDelayMinSec} onChange={(e) => setD((p) => ({ ...p, replyDelayMinSec: Number(e.target.value) || 1 }))} className={`${FIELD_INPUT} w-[72px]`} />
            초 ~
            <input type="number" min={1} max={300} aria-label="가장 느릴 때(초)" disabled={!canEdit} value={d.replyDelayMaxSec} onChange={(e) => setD((p) => ({ ...p, replyDelayMaxSec: Number(e.target.value) || 1 }))} className={`${FIELD_INPUT} w-[72px]`} />
            초 사이
            {delayBad ? <span className="text-fluid-xs text-rose-700">뒤 숫자가 더 커야 해요</span> : null}
          </div>
        </Row>
        <p className="text-fluid-2xs text-slate-500">사람이 읽고 치는 속도처럼 보이게, 이 사이에서 그때그때 다르게 기다렸다가 답해요.</p>
      </div>
    );
  } else if (isRules) {
    const list = d.rules.filter((r) => r.kind === what);
    body = (
      <div className="flex flex-col gap-2.5">
        {what === 'quote' ? (
          <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-4 py-3">
            <span className="text-fluid-sm text-slate-800">봇이 견적 금액을 말해도 돼요</span>
            <OnOffSwitch checked={d.quoteAllowed} disabled={!canEdit} onChange={(v) => setD((p) => ({ ...p, quoteAllowed: v }))} />
          </div>
        ) : null}
        {list.map((r) => (
          <div key={r.id} className="flex items-start gap-3 rounded-xl bg-slate-50 px-4 py-2.5">
            {editId === r.id ? (
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <input type="text" aria-label="규칙 제목" maxLength={80} value={r.title} onChange={(e) => setRule(r.id, { title: e.target.value })} className={`${FIELD_INPUT} w-full bg-white`} />
                <textarea aria-label="규칙 내용" rows={2} maxLength={600} value={r.body} onChange={(e) => setRule(r.id, { body: e.target.value })} className={`${TEXTAREA} bg-white`} />
                <div className="flex gap-2">
                  <Button size="sm" onClick={() => setEditId(null)}>
                    다 고쳤어요
                  </Button>
                  <Button size="sm" variant="danger" onClick={() => setD((p) => ({ ...p, rules: p.rules.filter((x) => x.id !== r.id) }))}>
                    지우기
                  </Button>
                </div>
              </div>
            ) : (
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <button type="button" aria-expanded={isOpen(r.id)} onClick={() => toggle(r.id)} className={FOLD_BTN}>
                  {arrow(isOpen(r.id))}
                  <span className={`min-w-0 flex-1 text-fluid-sm font-bold ${r.on ? 'text-slate-900' : 'text-slate-500'}`}>{r.title}</span>
                </button>
                {isOpen(r.id) ? <span className="whitespace-pre-wrap pl-5 text-fluid-xs leading-relaxed text-slate-700">{r.body || '내용을 적지 않았어요.'}</span> : null}
              </div>
            )}
            {r.locked ? (
              <Chip tone="lock">끌 수 없음</Chip>
            ) : (
              <>
                {canEdit && editId !== r.id ? (
                  <button type="button" onClick={() => setEditId(r.id)} className="shrink-0 px-1 text-fluid-xs text-blue-700 hover:underline">
                    고치기
                  </button>
                ) : null}
                <OnOffSwitch checked={r.on} disabled={!canEdit} showState={false} title={`${r.title} 켜기`} onChange={(v) => setRule(r.id, { on: v })} />
              </>
            )}
          </div>
        ))}
        {canEdit ? (
          <div className="flex flex-col gap-2 rounded-xl bg-blue-50 px-4 py-3">
            <label htmlFor="aibot-newrule" className="text-fluid-sm font-bold text-slate-900">
              새 규칙
            </label>
            <input id="aibot-newrule" type="text" maxLength={80} value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="한 줄 제목 (예: 복층은 사진 먼저 받기)" className={`${FIELD_INPUT} w-full bg-white`} />
            <textarea aria-label="새 규칙 내용" rows={2} maxLength={600} value={newBody} onChange={(e) => setNewBody(e.target.value)} placeholder="평소 말로 적어 주세요. 예: 복층·테라스가 있으면 금액을 바로 말하지 말고 사진을 먼저 받아 주세요." className={`${TEXTAREA} bg-white`} />
            <div className="flex justify-end">
              <Button disabled={!newTitle.trim()} onClick={addRule}>
                규칙 더하기
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    );
  } else if (what === 'regions') {
    body = (
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <span className="text-fluid-xs text-slate-500">받는 시·도 (누르면 켜지고 꺼져요)</span>
          <div className="flex flex-wrap gap-1.5">
            {AI_CHATBOT_SIDO.map((s) => {
              const on = d.regions.allow.includes(s);
              return (
                <button
                  key={s}
                  type="button"
                  aria-pressed={on}
                  disabled={!canEdit}
                  onClick={() => setD((p) => ({ ...p, regions: { ...p.regions, allow: on ? p.regions.allow.filter((x) => x !== s) : [...p.regions.allow, s] } }))}
                  className={`rounded-full px-3 py-1.5 text-fluid-xs ${on ? 'bg-slate-900 text-white' : 'bg-field text-slate-600'}`}
                >
                  {s}
                </button>
              );
            })}
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <label htmlFor="aibot-deny" className="text-fluid-xs text-slate-500">
            받는 시·도 안에서 받지 않는 곳 (시·군·구 이름)
          </label>
          <div className="flex flex-wrap gap-1.5">
            {d.regions.deny.map((x) => (
              <span key={x} className="inline-flex items-center gap-1 rounded-full bg-amber-100 py-1 pl-3 pr-1.5 text-fluid-xs text-amber-900">
                {x}
                {canEdit ? (
                  <button type="button" aria-label={`${x} 빼기`} onClick={() => setD((p) => ({ ...p, regions: { ...p.regions, deny: p.regions.deny.filter((y) => y !== x) } }))} className="inline-flex size-5 items-center justify-center rounded-full hover:bg-amber-200">
                    ×
                  </button>
                ) : null}
              </span>
            ))}
            {d.regions.deny.length === 0 ? <span className="text-fluid-xs text-slate-400">없음</span> : null}
          </div>
          {canEdit ? (
            <div className="flex gap-2">
              <input
                id="aibot-deny"
                type="text"
                maxLength={20}
                value={denyInput}
                onChange={(e) => setDenyInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addDeny();
                  }
                }}
                placeholder="예: 가평군"
                className={`${FIELD_INPUT} w-[200px]`}
              />
              <Button disabled={!denyInput.trim()} onClick={addDeny}>
                더하기
              </Button>
            </div>
          ) : null}
        </div>
        <p className="text-fluid-2xs text-slate-500">받지 않는 곳의 문의가 오면 봇이 정중히 안내하고 사람에게 넘겨요.</p>
      </div>
    );
  } else if (what === 'channels') {
    body = (
      <div className="flex flex-col gap-2.5">
        {(
          [
            ['soomgo', '숨고', '처음에는 숨고부터 시작해요'],
            ['miso', '미소', '숨고가 안정된 뒤에 붙여요 (지금 켜도 아직 일하지 않아요)'],
          ] as const
        ).map(([k, label, hint]) => (
          <div key={k} className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-4 py-3">
            <span className="flex flex-col">
              <span className="text-fluid-sm font-bold text-slate-900">{label}</span>
              <span className="text-fluid-2xs text-slate-500">{hint}</span>
            </span>
            <OnOffSwitch checked={d.channels[k]} disabled={!canEdit} onChange={(v) => setD((p) => ({ ...p, channels: { ...p.channels, [k]: v } }))} />
          </div>
        ))}
      </div>
    );
  } else if (what === 'notify') {
    body = (
      <div className="flex flex-col gap-2.5">
        {(
          [
            ['onDraft', '초안이 생기면', '봇이 답 초안을 쓰면 바로 알려요'],
            ['onHandoff', '사람에게 넘길 때', '가격 조율·불만처럼 사람이 답해야 할 때'],
            ['onStop', '봇이 멈췄을 때', '숨고 로그인이 풀렸거나 오류로 멈추면'],
          ] as const
        ).map(([k, label, hint]) => (
          <div key={k} className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-4 py-3">
            <span className="flex flex-col">
              <span className="text-fluid-sm font-bold text-slate-900">{label}</span>
              <span className="text-fluid-2xs text-slate-500">{hint}</span>
            </span>
            <OnOffSwitch checked={d.notify[k]} disabled={!canEdit} onChange={(v) => setD((p) => ({ ...p, notify: { ...p.notify, [k]: v } }))} />
          </div>
        ))}
        <p className="text-fluid-2xs text-slate-500">텔레그램 연결은 봇 엔진과 함께 붙여요. 지금은 받을 알림 종류만 정해 둬요.</p>
      </div>
    );
  } else if (what === 'callHours') {
    body = (
      <div className="flex flex-col gap-2.5">
        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 px-4 py-3">
          <span className="text-fluid-sm font-bold text-slate-900">통화 가능</span>
          <input type="time" aria-label="통화 시작" disabled={!canEdit} value={d.callHours.from} onChange={(e) => setD((p) => ({ ...p, callHours: { ...p.callHours, from: e.target.value || p.callHours.from } }))} className={`${FIELD_INPUT} w-[112px]`} />
          <span className="text-fluid-xs text-slate-500">~</span>
          <input type="time" aria-label="통화 끝" disabled={!canEdit} value={d.callHours.to} onChange={(e) => setD((p) => ({ ...p, callHours: { ...p.callHours, to: e.target.value || p.callHours.to } }))} className={`${FIELD_INPUT} w-[112px]`} />
        </div>
        <p className="text-fluid-2xs text-slate-500">고객이 통화를 원하거나 우리가 전화드리겠다고 한 뒤 알겠다고 하면 — 이 시간 안에는 「빠른 상담을 위해 담당 마케터에게 전달드릴게요」라고 하고 텔레그램으로 넘겨요. 밖에는 연락처와 통화 가능한 편한 시간을 받아 두고 넘겨요. 사이청소 안내도 같아요.</p>
      </div>
    );
  } else if (what === 'presence') {
    body = (
      <div className="flex flex-col gap-2.5">
        {(
          [
            ['nudgeOnline', '접속 중일 때만 재문의', '답 없는 고객에게 「업체는 정하셨나요?」를 물을 때, 숨고에 접속 중인 고객에게만 보내요(모르면 그냥 보내요)'],
            ['tellBot', '봇에게 접속 중 알리기', '고객이 지금 접속해 있으면 봇이 길게 늘어놓지 않고 짧은 질문 하나로 대화를 이어 가요'],
          ] as const
        ).map(([k, label, hint]) => (
          <div key={k} className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-4 py-3">
            <span className="flex flex-col">
              <span className="text-fluid-sm font-bold text-slate-900">{label}</span>
              <span className="text-fluid-2xs text-slate-500">{hint}</span>
            </span>
            <OnOffSwitch checked={d.presence[k]} disabled={!canEdit} onChange={(v) => setD((p) => ({ ...p, presence: { ...p.presence, [k]: v } }))} />
          </div>
        ))}
        <p className="text-fluid-2xs text-slate-500">접속 중은 숨고 목록 화면에 불러온 방만 알 수 있어요(처음 20개와 스크롤해 더 불러온 방). 관제에는 늘 보여요.</p>
      </div>
    );
  } else {
    body = (
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-4 py-3">
          <span className="text-fluid-sm text-slate-800">근무 시간 밖에 온 문의에 안내를 보내요</span>
          <OnOffSwitch checked={d.afterHours.on} disabled={!canEdit} onChange={(v) => setD((p) => ({ ...p, afterHours: { ...p.afterHours, on: v } }))} />
        </div>
        {d.afterHours.on ? (
          <>
            <label htmlFor="aibot-after" className="text-fluid-xs text-slate-500">
              안내 문구 (방마다 하루에 한 번만 보내요)
            </label>
            <textarea id="aibot-after" rows={2} maxLength={200} disabled={!canEdit} value={d.afterHours.text} onChange={(e) => setD((p) => ({ ...p, afterHours: { ...p.afterHours, text: e.target.value } }))} className={TEXTAREA} />
            {d.afterHours.text.trim() !== AI_CHATBOT_DEFAULT_AFTER_HOURS ? (
              <button type="button" disabled={!canEdit} onClick={() => setD((p) => ({ ...p, afterHours: { ...p.afterHours, text: AI_CHATBOT_DEFAULT_AFTER_HOURS } }))} className="w-fit text-fluid-xs text-blue-700 hover:underline">
                기본 문구로 되돌리기
              </button>
            ) : (
              <span className="text-fluid-2xs text-slate-500">기본값</span>
            )}
          </>
        ) : null}
      </div>
    );
  }

  const blocked = Boolean(formEdit) || (what === 'hello' && d.disclosureOn && (!d.disclosure.trim() || !/AI/i.test(d.disclosure))) || (what === 'tone' && delayBad) || (what === 'afterHours' && d.afterHours.on && !d.afterHours.text.trim());
  return (
    <Modal
      narrow={!wide}
      title={TITLE[what]}
      onClose={onClose}
      footer={
        canEdit ? (
          <>
            <span className="flex-1" />
            <Button size="lg" onClick={onClose}>
              닫기
            </Button>
            <Button variant="primary" size="lg" disabled={saving || blocked} onClick={save}>
              저장
            </Button>
          </>
        ) : (
          <Button size="lg" className="flex-1" onClick={onClose}>
            닫기
          </Button>
        )
      }
    >
      <div className="py-1">{body}</div>
    </Modal>
  );
}

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { getToken } from '../../stores/auth';
import { fetchMyOperatingCompanies, type MyOperatingCompanyItem } from '../../api/operatingCompanies';
import { listInquiryLeadSources, type InquiryLeadSourceOption } from '../../api/inquiryLeadSources';
import { fetchTelecrmCustomerLookup, type TelecrmCustomerLookupDto } from '../../api/telecrm';
import { createOrderFollowup, patchOrderFollowup } from '../../api/orderFollowups';
import {
  ORDER_FOLLOWUP_STATUS_LABEL,
  type OrderFollowupStatus,
} from '../../constants/orderFollowupStatus';
import {
  appendCrmIntakeMemo,
  submitCrmIntake,
  type CrmIntakeKind,
} from '../../components/crm/intake/crmIntakeSubmit';
import { isCrmSafePhone } from '../../utils/crmContactPhone';
import { useCrmSessionKeepAlive } from '../../hooks/useCrmSessionKeepAlive';

/**
 * 마케터 앱 「수신」 → 부재·보류 저장 (앱 안 웹 화면).
 * 주소 뒤 값: phone(필수), name, missed=1(부재중 전화), at(통화 시각 ms), dur(통화 초), brand(브랜드 id)
 * 저장은 PC CRM 접수란과 같은 순서(submitCrmIntake) — 예약금 대기·입금 완료는 서비스 접수도 함께 만든다.
 */

type StatusGroup = { title: string; tone: 'slate' | 'blue'; items: { value: OrderFollowupStatus; note?: string }[] };

const STATUS_GROUPS: StatusGroup[] = [
  {
    title: '부재·보류에 저장',
    tone: 'slate',
    items: [
      { value: 'REQUESTED' },
      { value: 'ABSENT' },
      { value: 'DEPOSIT_PENDING', note: '접수(입금대기)도 함께' },
      { value: 'ON_HOLD' },
      { value: 'CHAT', note: '채팅으로 상담 중' },
    ],
  },
  { title: '서비스 접수로', tone: 'blue', items: [{ value: 'RESERVED', note: '서비스 접수 생성' }] },
  { title: '마감', tone: 'slate', items: [{ value: 'CONSULT_DONE', note: '더 상담 안 함' }, { value: 'FULFILLED' }, { value: 'OTHER_COMPANY_HIRED' }] },
];

const KIND_BY_STATUS: Partial<Record<OrderFollowupStatus, CrmIntakeKind>> = {
  REQUESTED: 'requested',
  CHAT: 'chat',
  ABSENT: 'absent',
  ON_HOLD: 'hold',
  DEPOSIT_PENDING: 'deposit',
  RESERVED: 'reserved',
};

/** 이 상태의 접수가 있으면 부재·보류에 넣지 않는다(취소·완료만 다시 저장 가능) */
const INQUIRY_DONE = new Set(['CANCELLED', 'COMPLETED']);
const FOLLOWUP_CLOSED = new Set(['FULFILLED', 'OTHER_COMPANY_HIRED', 'CONSULT_DONE']);

const INQUIRY_STATUS_KO: Record<string, string> = {
  PENDING: '대기',
  ON_HOLD: '보류',
  RECEIVED: '예약완료',
  DEPOSIT_PENDING: '입금대기',
  DEPOSIT_COMPLETED: '입금완료',
  ORDER_FORM_PENDING: '발주서 미제출',
  ASSIGNED: '배정완료',
  IN_PROGRESS: '진행 중',
  CS_PROCESSING: 'CS 처리 중',
};

type NextPick = 'none' | 'tonight' | 'tomorrow' | 'dayafter' | 'date';

function ymd(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function nextContactIso(pick: NextPick, dateYmd: string): string | null {
  const now = new Date();
  const at = (days: number, hour: number) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, hour, 0, 0);
    return d.toISOString();
  };
  if (pick === 'tonight') return at(0, 18);
  if (pick === 'tomorrow') return at(1, 10);
  if (pick === 'dayafter') return at(2, 10);
  if (pick === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(dateYmd)) {
    const [y, m, d] = dateYmd.split('-').map(Number);
    return new Date(y, m - 1, d, 10, 0, 0).toISOString();
  }
  return null;
}

function callLine(atMs: number, durSec: number, missed: boolean): string {
  if (!atMs) return '';
  const d = new Date(atMs);
  const h = d.getHours();
  const time = `${h < 12 ? '오전' : '오후'} ${h % 12 === 0 ? 12 : h % 12}:${String(d.getMinutes()).padStart(2, '0')}`;
  const what = missed ? '부재중 전화' : durSec > 0 ? `수신 ${Math.max(1, Math.round(durSec / 60))}분` : '수신';
  return `${d.getMonth() + 1}/${d.getDate()} ${time} ${what}`;
}

function md(iso: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? '');
  return m ? `${Number(m[2])}/${Number(m[3])}` : '';
}

function digits(v: string) {
  return v.replace(/\D/g, '');
}

function closeInApp() {
  const app = (window as unknown as { CbiseoApp?: { close?: () => void } }).CbiseoApp;
  try {
    if (app?.close) {
      app.close();
      return;
    }
  } catch {
    /* 앱이 아닌 브라우저 */
  }
  window.history.back();
}

const label = 'text-[13px] font-bold text-slate-700';
const input =
  'h-11 w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 text-[15px] text-slate-900 outline-none focus:border-orange-500';

export function MobileFollowupSavePage() {
  const [params] = useSearchParams();
  const token = getToken();
  useCrmSessionKeepAlive();

  const incomingPhone = digits(params.get('phone') ?? '');
  const missed = params.get('missed') === '1';
  const atMs = Number(params.get('at') ?? 0) || 0;
  const durSec = Number(params.get('dur') ?? 0) || 0;
  const isSafe = isCrmSafePhone(incomingPhone);

  const [brands, setBrands] = useState<MyOperatingCompanyItem[]>([]);
  const [brandId, setBrandId] = useState('');
  const [sources, setSources] = useState<InquiryLeadSourceOption[]>([]);
  const [lookup, setLookup] = useState<TelecrmCustomerLookupDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [status, setStatus] = useState<OrderFollowupStatus>(missed ? 'ABSENT' : 'ON_HOLD');
  const [name, setName] = useState(params.get('name')?.trim() ?? '');
  const [phone, setPhone] = useState(isSafe ? '' : incomingPhone);
  const [leadSource, setLeadSource] = useState('');
  const [nextPick, setNextPick] = useState<NextPick>('tomorrow');
  const [nextDate, setNextDate] = useState('');
  const [cleanDate, setCleanDate] = useState('');
  const [pyeong, setPyeong] = useState('');
  const [address, setAddress] = useState('');
  const [memo, setMemo] = useState(() => callLine(atMs, durSec, missed));

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  // 브랜드·유입 경로
  useEffect(() => {
    if (!token) return;
    let alive = true;
    void Promise.all([fetchMyOperatingCompanies(token), listInquiryLeadSources(token)])
      .then(([b, s]) => {
        if (!alive) return;
        const list = b.items.filter((i) => i.isActive !== false);
        setBrands(list);
        if (list.length === 0) setLoadError('작업할 브랜드가 없습니다. 관리자에게 브랜드 소속을 요청해 주세요.');
        const want = params.get('brand')?.trim();
        const pick = list.find((i) => i.operatingCompanyId === want) ?? list.find((i) => i.isPrimary) ?? list[0];
        setBrandId(pick?.operatingCompanyId ?? '');
        setSources(s.items.filter((i) => i.isActive).sort((a, c) => a.sortOrder - c.sortOrder));
      })
      .catch((e) => alive && setLoadError(e instanceof Error ? e.message : '불러오지 못했습니다.'));
    return () => {
      alive = false;
    };
  }, [token, params]);

  // 이 번호가 이미 있는지 (브랜드마다)
  useEffect(() => {
    if (!token || !brandId || incomingPhone.length < 4) {
      if (brandId || incomingPhone.length < 4) setLoading(false);
      return;
    }
    let alive = true;
    setLoading(true);
    void fetchTelecrmCustomerLookup(token, { phone: incomingPhone }, brandId)
      .then((res) => alive && setLookup(res))
      .catch(() => alive && setLookup(null))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [token, brandId, incomingPhone]);

  const activeInquiry = useMemo(
    () => lookup?.inquiries.find((i) => !INQUIRY_DONE.has(i.status)) ?? null,
    [lookup],
  );
  const openFollowup = useMemo(
    () => lookup?.followups.find((f) => !FOLLOWUP_CLOSED.has(f.status)) ?? null,
    [lookup],
  );

  // 이미 부재·보류에 있으면 그 내용으로 채운다
  useEffect(() => {
    if (!openFollowup) return;
    setStatus(openFollowup.status as OrderFollowupStatus);
    if (openFollowup.customerName?.trim()) setName(openFollowup.customerName.trim());
    if (openFollowup.leadSource?.trim()) setLeadSource(openFollowup.leadSource.trim());
    if (openFollowup.preferredMoveInCleaningDate) setCleanDate(openFollowup.preferredMoveInCleaningDate.slice(0, 10));
    if (openFollowup.areaPyeong != null) setPyeong(String(openFollowup.areaPyeong));
    if (openFollowup.address?.trim()) setAddress(openFollowup.address.trim());
    const other = [openFollowup.customerPhone, openFollowup.customerPhone2 ?? '']
      .map(digits)
      .find((p) => p && !isCrmSafePhone(p));
    if (isSafe && other) setPhone(other);
  }, [openFollowup, isSafe]);

  useEffect(() => {
    if (openFollowup || name) return;
    const n = lookup?.customer?.name?.trim();
    if (n) setName(n);
  }, [lookup, openFollowup, name]);

  const isReserved = status === 'RESERVED';
  const toInquiry = status === 'RESERVED' || status === 'DEPOSIT_PENDING';
  const showNext = !toInquiry && !FOLLOWUP_CLOSED.has(status);

  const save = useCallback(async () => {
    if (!token || saving) return;
    setError(null);
    if (!brandId) return setError('브랜드를 골라 주세요.');
    if (!name.trim()) return setError('고객명을 입력해 주세요.');
    if (!leadSource) return setError('유입 경로를 골라 주세요.');
    if (isReserved && !cleanDate) return setError('입금 완료는 청소 날짜가 필요합니다.');
    if (isReserved && !address.trim()) return setError('입금 완료는 주소가 필요합니다.');
    if (showNext && nextPick === 'date' && !nextDate) return setError('다음 연락 날짜를 골라 주세요.');

    const contactPhone = isSafe ? digits(phone) : digits(phone) || incomingPhone;
    const safePhone = isSafe ? incomingPhone : '';
    const memoText = openFollowup ? appendCrmIntakeMemo(openFollowup.memo, memo) ?? '' : memo.trim();
    setSaving(true);
    try {
      let followupId: string | undefined;
      let inquiryMade = false;
      const kind = KIND_BY_STATUS[status];
      if (kind) {
        const res = await submitCrmIntake(
          token,
          {
            customerName: name.trim(),
            nickname: '',
            contactPhone,
            safePhone,
            contactUnknown: false,
            requestMemo: memoText,
            preferredMoveInCleanYmd: cleanDate,
            address,
            roomCount: '',
            bathroomCount: '',
            balconyCount: '',
            kind,
            goldDb: false,
            leadSource,
          },
          pyeong,
          { operatingCompanyId: brandId, targetFollowupId: openFollowup?.id ?? null },
        );
        if (res.kind === 'followup') followupId = res.followupId;
        else inquiryMade = true;
      } else {
        // 처리 완료·다른업체고용 — 부재·보류만(마감)
        const phones = [contactPhone, safePhone].filter(Boolean);
        const res = await createOrderFollowup(token, {
          customerName: name.trim(),
          customerPhone: phones[0] ?? '',
          customerPhone2: phones[1] ?? null,
          status,
          memo: memoText || null,
          preferredMoveInCleaningDate: cleanDate || null,
          address: address.trim() || null,
          areaPyeong: pyeong.trim() ? Number(pyeong) || null : null,
          leadSource,
          strictLeadSource: true,
          operatingCompanyId: brandId,
          ...(openFollowup ? { targetFollowupId: openFollowup.id } : {}),
        });
        followupId = res.item.id;
      }
      const nextAt = showNext ? nextContactIso(nextPick, nextDate) : null;
      if (followupId && nextAt) {
        await patchOrderFollowup(token, followupId, { nextContactAt: nextAt }).catch(() => null);
      }
      const st = ORDER_FOLLOWUP_STATUS_LABEL[status];
      setDone(
        inquiryMade
          ? `${name.trim()} 고객을 서비스 접수(${status === 'RESERVED' ? '입금완료' : '입금대기'})로 저장했어요.`
          : `${name.trim()} 고객을 ${st}(으)로 ${openFollowup ? '고쳤어요' : '저장했어요'}.`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : '저장하지 못했습니다.');
    } finally {
      setSaving(false);
    }
  }, [
    token, saving, brandId, name, leadSource, isReserved, cleanDate, address, showNext, nextPick, nextDate,
    isSafe, phone, incomingPhone, openFollowup, memo, status, pyeong,
  ]);

  if (incomingPhone.length < 4) {
    return <p className="px-4 py-10 text-center text-[15px] text-slate-500">전화번호가 없어 저장할 수 없습니다.</p>;
  }
  if (loadError) {
    return <p className="px-4 py-10 text-center text-[15px] text-rose-600">{loadError}</p>;
  }
  if (done) {
    return (
      <div className="mx-auto flex w-full max-w-[560px] flex-col items-center gap-4 px-5 py-14 text-center">
        <svg aria-hidden="true" width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#059669" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="10" />
          <path d="M7.5 12.5l3 3 6-6.5" />
        </svg>
        <p className="text-[17px] font-bold leading-snug text-slate-900">{done}</p>
        <p className="text-[13px] text-slate-500">PC CRM에도 바로 보입니다.</p>
        <button type="button" onClick={closeInApp} className="mt-2 h-12 w-full rounded-xl bg-slate-900 text-[16px] font-bold text-white">
          닫기
        </button>
      </div>
    );
  }
  if (loading && !lookup) {
    return <p className="px-4 py-10 text-center text-[15px] text-slate-500">불러오는 중</p>;
  }

  if (activeInquiry) {
    return (
      <div className="mx-auto flex w-full max-w-[560px] flex-col gap-3 px-4 py-6">
        <h1 className="text-[18px] font-extrabold text-slate-900">이미 접수된 고객이에요</h1>
        <p className="text-[14.5px] leading-relaxed text-slate-700">
          {activeInquiry.customerName || '이 고객'}은(는) 서비스 접수에{' '}
          <b>{INQUIRY_STATUS_KO[activeInquiry.status] ?? activeInquiry.status}</b>
          {activeInquiry.preferredDate ? ` (${md(activeInquiry.preferredDate)})` : ''}로 있어요.
          부재·보류에 넣으면 다른 마케터가 다시 전화할 수 있어 저장하지 않습니다.
        </p>
        <p className="text-[12.5px] text-slate-500">취소되거나 끝난 접수만 있으면 저장할 수 있어요.</p>
        <button type="button" onClick={closeInApp} className="h-12 rounded-xl bg-slate-900 text-[16px] font-bold text-white">
          닫기
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-[560px] flex-col gap-4 bg-white px-4 pt-4 pb-[max(88px,calc(env(safe-area-inset-bottom)+64px))]">
      {openFollowup ? (
        <div className="rounded-xl border border-blue-200 bg-blue-50 px-3 py-2.5 text-[13.5px] leading-relaxed text-blue-900">
          이미 부재·보류에 있는 고객이에요 ({ORDER_FOLLOWUP_STATUS_LABEL[openFollowup.status as OrderFollowupStatus] ?? openFollowup.status}
          {' · '}
          {md(openFollowup.createdAt)} 저장). 새로 만들지 않고 이 고객 정보를 고칩니다.
        </div>
      ) : null}
      {lookup?.otherBrand ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[13px] text-amber-900">
          {lookup.otherBrand.name}에도 기록이 있는 번호예요.
        </div>
      ) : null}

      {brands.length > 1 ? (
        <div className="flex flex-col gap-1.5">
          <span className={label}>브랜드</span>
          <div className="grid grid-cols-2 gap-2">
            {brands.map((b) => (
              <button
                key={b.operatingCompanyId}
                type="button"
                onClick={() => setBrandId(b.operatingCompanyId)}
                className={`h-11 rounded-xl border text-[15px] font-bold ${
                  brandId === b.operatingCompanyId ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-700'
                }`}
              >
                {b.name}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      <label className="flex flex-col gap-1.5">
        <span className={label}>
          상태 <span className="text-rose-600">*</span>
        </span>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value as OrderFollowupStatus)}
          className={`${input} font-bold ${toInquiry ? 'border-blue-500 bg-blue-50 text-blue-900' : 'border-orange-500 bg-orange-50 text-orange-800'}`}
        >
          {STATUS_GROUPS.map((g) => (
            <optgroup key={g.title} label={g.title}>
              {g.items.map((it) => (
                <option key={it.value} value={it.value}>
                  {ORDER_FOLLOWUP_STATUS_LABEL[it.value]}
                  {it.note ? ` — ${it.note}` : ''}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </label>
      {toInquiry ? (
        <div className="rounded-xl border border-blue-200 bg-blue-50 px-3 py-2.5 text-[13.5px] leading-relaxed text-blue-900">
          {isReserved ? (
            <>
              입금 완료는 <b>서비스 접수 목록</b>에 「입금완료」로 들어가고, 부재·보류에도 연결돼 다시 전화하지 않게 됩니다.
            </>
          ) : (
            <>
              예약금 대기는 <b>서비스 접수</b>에 「입금대기」로 함께 들어갑니다 (PC CRM과 같음).
            </>
          )}
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-2.5">
        <label className="flex min-w-0 flex-col gap-1.5">
          <span className={label}>
            고객명 <span className="text-rose-600">*</span>
          </span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="이름 또는 닉네임" className={input} />
        </label>
        <label className="flex min-w-0 flex-col gap-1.5">
          <span className={label}>{isSafe ? '안심번호' : '연락처'}</span>
          {isSafe ? (
            <input value={incomingPhone} readOnly className={`${input} bg-slate-50 text-slate-600`} />
          ) : (
            <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" className={input} />
          )}
        </label>
      </div>

      {isSafe ? (
        <div className="flex flex-col gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5">
          <p className="text-[13px] font-bold leading-snug text-rose-800">
            0504 안심번호는 48시간 뒤 사라져요. 실제 번호를 받았다면 아래에 넣어 주세요.
          </p>
          <input
            aria-label="실제 번호"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            inputMode="tel"
            placeholder="실제 번호 (010-)"
            className={`${input} h-10 border-rose-300`}
          />
        </div>
      ) : null}

      <div className="flex flex-col gap-1.5">
        <span className={label}>
          유입 경로 <span className="text-rose-600">*</span>
        </span>
        <div className="flex flex-wrap gap-1.5">
          {sources.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setLeadSource(s.label)}
              className={`h-9 rounded-full border px-3.5 text-[14px] ${
                leadSource === s.label ? 'border-slate-900 bg-slate-900 font-bold text-white' : 'border-slate-300 bg-white text-slate-700'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {showNext ? (
        <div className="flex flex-col gap-1.5">
          <span className={label}>다음 연락</span>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['none', '안 정함'],
                ...(new Date().getHours() < 17 ? [['tonight', '오늘 저녁']] : []),
                ['tomorrow', '내일 오전'],
                ['dayafter', '모레'],
                ['date', '날짜 고르기'],
              ] as [NextPick, string][]
            ).map(([v, t]) => (
              <button
                key={v}
                type="button"
                onClick={() => setNextPick(v)}
                className={`h-9 rounded-full border px-3.5 text-[14px] ${
                  nextPick === v ? 'border-orange-500 bg-orange-50 font-bold text-orange-700' : 'border-slate-300 bg-white text-slate-700'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
          {nextPick === 'date' ? (
            <input type="date" aria-label="다음 연락 날짜" value={nextDate} min={ymd(new Date())} onChange={(e) => setNextDate(e.target.value)} className={input} />
          ) : null}
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-2.5">
        <label className="flex min-w-0 flex-col gap-1.5">
          <span className={label}>
            청소 {isReserved ? '날짜' : '희망일'} {isReserved ? <span className="text-rose-600">*</span> : null}
          </span>
          <input type="date" value={cleanDate} onChange={(e) => setCleanDate(e.target.value)} className={input} />
        </label>
        <label className="flex min-w-0 flex-col gap-1.5">
          <span className={label}>평수</span>
          <input value={pyeong} onChange={(e) => setPyeong(e.target.value)} inputMode="decimal" placeholder="예: 24" className={input} />
        </label>
      </div>

      <label className="flex flex-col gap-1.5">
        <span className={label}>주소 {isReserved ? <span className="text-rose-600">*</span> : null}</span>
        <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="예: 인천 연수구 송도동 ○○아파트" className={input} />
      </label>

      <label className="flex flex-col gap-1.5">
        <span className={label}>메모</span>
        <textarea value={memo} onChange={(e) => setMemo(e.target.value)} rows={3} className={`${input} h-auto py-2.5 leading-relaxed`} />
        {openFollowup ? <span className="text-[12px] text-slate-500">적은 내용은 기존 메모 아래에 더해집니다.</span> : null}
      </label>

      {error ? <p className="rounded-xl bg-rose-50 px-3 py-2 text-[14px] font-bold text-rose-700">{error}</p> : null}

      {/* 하단 고정 단추는 휴대폰 시스템 바(내비게이션 바)에 가려질 수 있어 폼 끝에 두고, 아래 여백을 넉넉히 둔다 */}
      <div className="border-t border-slate-200 pt-4">
        <div className="flex gap-2">
          <button type="button" onClick={closeInApp} className="h-12 rounded-xl border border-slate-300 px-5 text-[15px] font-bold text-slate-700">
            취소
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void save()}
            className={`h-12 flex-1 rounded-xl text-[16px] font-extrabold text-white disabled:opacity-60 ${toInquiry ? 'bg-blue-700' : 'bg-orange-600'}`}
          >
            {saving
              ? '저장 중…'
              : toInquiry
                ? '서비스 접수로 저장'
                : openFollowup
                  ? '수정 저장'
                  : `${ORDER_FOLLOWUP_STATUS_LABEL[status]}(으)로 저장`}
          </button>
        </div>
      </div>
    </div>
  );
}

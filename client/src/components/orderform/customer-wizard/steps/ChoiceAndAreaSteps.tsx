import { isAllowedPreferredTimeValue } from '@shared/orderFormTimeSlotLabels';
import { PREFERRED_TIME_DETAIL_VARIANCE_NOTICE } from '../../../../constants/orderFormSchedule';
import { useEffect } from 'react';
import { applyOneRoomToSpecialNotes } from '../../../../utils/orderFormOneRoom';
import {
  configuredTimeDetailsForOrder,
  getPreferredTimeDetailSelectOptions,
} from '../../../../constants/orderFormPreferredTimeDetail';
import { isOrderTimeSlotValue, resolvePreferredTimeSlotForDetail } from '@shared/orderFormTimeSlotLabels';
import { YmdSelect } from '../../../ui/DateQuerySelects';
import { kstTodayYmd } from '../../../../utils/dateFormat';
import { normalizeOrderFormYmd } from '@shared/orderFormMoveInTiming';
import {
  ORDER_FORM_SPACE_COUNT_DEFAULT_ZERO_KEYS,
  ORDER_FORM_SPACE_COUNT_FIELDS,
  ORDER_FORM_SPACE_COUNT_HINT,
  parseOrderFormSpaceCount,
  validateOrderFormSpaceCountFields,
  type OrderFormSpaceCountKey,
} from '@shared/orderFormSpaceCounts';
import { Button } from '../../../ui/Button';
import { isOrderFormSpaceCountLocked } from '../../../../pages/order/orderFormFieldVisibility';
import {
  AREA_BASIS_COST_WARNING,
  ORDER_FORM_PREFERRED_DATE_PENALTY_NOTICE,
} from '../../../../pages/order/orderFormModel.types';
import {
  HomeStructureMultiChoices,
  OneRoomLoftChoices,
  OneRoomSlidingChoices,
} from '../../oneRoomStructureCards';
import { WizardChipGrid, WizardChoiceChip, WizardQuestion, WIZARD_INPUT_CLS } from '../wizardUi';
import type { CustomerStepBodyProps } from '../customerStepTypes';

export function PropertyStep({
  form,
  setForm,
  lockKey,
  step,
  propertyTypeOptions,
  oneRoomLabel,
}: CustomerStepBodyProps) {
  const typeChosen =
    !form.isOneRoom && propertyTypeOptions.some((o) => o.value === form.propertyType);
  const typeLocked = lockKey('propertyType') && typeChosen;
  const oneLocked = lockKey('isOneRoom') && form.isOneRoom;
  const selectType = (value: string) => {
    if (typeLocked && value !== form.propertyType) return;
    setForm((f) => ({
      ...f,
      propertyType: value,
      isOneRoom: false,
      oneRoomLoft: null,
      oneRoomSlidingPartition: null,
      specialNotes: applyOneRoomToSpecialNotes(f.specialNotes, false),
    }));
    /* 자동 넘김 없음 — 「다음」만. (원룸 삽입 전 goNext가 집 구조로 두 칸 건너뛰는 사고 방지) */
  };
  const selectOneRoom = () => {
    if (oneLocked && form.isOneRoom) return;
    if (oneLocked) return;
    setForm((f) => ({
      ...f,
      isOneRoom: true,
      propertyType: '',
      oneRoomLoft: f.isOneRoom ? f.oneRoomLoft : null,
      oneRoomSlidingPartition: f.isOneRoom ? f.oneRoomSlidingPartition : null,
      specialNotes: applyOneRoomToSpecialNotes(f.specialNotes, true),
    }));
    /* 원룸 선택 후 복층·미닫이 단계가 steps에 붙은 뒤 「다음」으로만 이동 */
  };
  return (
    <WizardQuestion title={step.title} hint={step.hint}>
      <WizardChipGrid>
        {propertyTypeOptions.map((o) => {
          const selected = form.propertyType === o.value && !form.isOneRoom;
          return (
            <WizardChoiceChip
              key={o.value}
              selected={selected}
              disabled={typeLocked && !selected}
              onSelect={() => selectType(o.value)}
            >
              {o.label}
            </WizardChoiceChip>
          );
        })}
        <WizardChoiceChip
          selected={form.isOneRoom}
          disabled={oneLocked && !form.isOneRoom}
          onSelect={selectOneRoom}
        >
          {oneRoomLabel}
        </WizardChoiceChip>
      </WizardChipGrid>
    </WizardQuestion>
  );
}

export function OneRoomLoftStep({ form, setForm, step, goNext }: CustomerStepBodyProps) {
  return (
    <WizardQuestion title={step.title} hint={step.hint} notice={step.notice}>
      <OneRoomLoftChoices
        value={form.oneRoomLoft}
        onChange={(next) => {
          setForm((f) => ({ ...f, oneRoomLoft: next }));
          window.setTimeout(goNext, 220);
        }}
      />
    </WizardQuestion>
  );
}

export function OneRoomSlidingStep({ form, setForm, step, goNext }: CustomerStepBodyProps) {
  return (
    <WizardQuestion title={step.title} hint={step.hint} notice={step.notice}>
      <OneRoomSlidingChoices
        value={form.oneRoomSlidingPartition}
        onChange={(next) => {
          setForm((f) => ({ ...f, oneRoomSlidingPartition: next }));
          window.setTimeout(goNext, 220);
        }}
      />
    </WizardQuestion>
  );
}

export function HomeStructureStep({ form, setForm, step }: CustomerStepBodyProps) {
  const flags = {
    structureBalconyNonExpanded: form.structureBalconyNonExpanded,
    structurePartitionWall: form.structurePartitionWall,
    structureOutdoorTerrace: form.structureOutdoorTerrace,
  };
  return (
    <WizardQuestion title={step.title} hint={step.hint} notice={step.notice}>
      <HomeStructureMultiChoices
        value={flags}
        onChange={(next) => setForm((f) => ({ ...f, ...next }))}
      />
    </WizardQuestion>
  );
}

export function BuildingStep({ form, setForm, lockKey, step, buildingTypeOptions, goNext }: CustomerStepBodyProps) {
  return (
    <WizardQuestion title={step.title} hint={step.hint}>
      <WizardChipGrid>
        {buildingTypeOptions.map((o) => (
          <WizardChoiceChip
            key={o.value}
            selected={form.buildingType === o.value}
            disabled={lockKey('buildingType')}
            onSelect={() => {
              setForm((f) => ({ ...f, buildingType: o.value }));
              window.setTimeout(goNext, 220);
            }}
          >
            {o.label}
          </WizardChoiceChip>
        ))}
      </WizardChipGrid>
    </WizardQuestion>
  );
}

export function TimeStep({
  form,
  handleCustomerPreferredTimeChange,
  lockKey,
  order,
  step,
  timeSlotOptions,
  timeSlotLabels,
  goNext,
}: CustomerStepBodyProps) {
  // 마케터가 정해 둔 시간대라도 이 발주서 보기에 없는 값이면 잠그지 않는다 — 잠그면 고를 수도 다음으로 갈 수도 없어 막힌다
  const presetTime = form.preferredTime?.trim() || order?.preferredTime?.trim() || '';
  const presetAllowed =
    Boolean(presetTime) &&
    isAllowedPreferredTimeValue(
      presetTime,
      order?.template?.systemFields?.find((f) => f.systemField === 'preferredTime')?.options,
      order?.formConfig?.timeSlotLabels ?? order?.formConfig?.timeSlotLabelsJson,
    );
  const timeLocked =
    presetAllowed &&
    (lockKey('preferredTime') ||
      Boolean(order?.preferredTime?.trim() && isOrderTimeSlotValue(order.preferredTime.trim())));
  const selectedSlot = resolvePreferredTimeSlotForDetail(form.preferredTime, timeSlotLabels);
  return (
    <WizardQuestion title={step.title} hint={step.hint}>
      <div className="order-wizard-chip-grid grid grid-cols-1 gap-2.5">
        {timeSlotOptions.map((o) => (
          <WizardChoiceChip
            key={o.value}
            selected={
              form.preferredTime === o.value ||
              (selectedSlot != null &&
                resolvePreferredTimeSlotForDetail(o.value, timeSlotLabels) === selectedSlot)
            }
            disabled={timeLocked}
            onSelect={() => {
              const already =
                form.preferredTime === o.value ||
                (selectedSlot != null &&
                  resolvePreferredTimeSlotForDetail(o.value, timeSlotLabels) === selectedSlot);
              handleCustomerPreferredTimeChange(o.value);
              if (already) window.setTimeout(goNext, 220);
            }}
          >
            {o.label}
          </WizardChoiceChip>
        ))}
      </div>
    </WizardQuestion>
  );
}

export function TimeDetailStep({ form, setForm, lockKey, step, goNext, order, timeSlotLabels }: CustomerStepBodyProps) {
  const configured = configuredTimeDetailsForOrder(order, form.preferredTime);
  const options = getPreferredTimeDetailSelectOptions(form.preferredTime, timeSlotLabels, configured);
  const slot = resolvePreferredTimeSlotForDetail(form.preferredTime, timeSlotLabels);
  return (
    <WizardQuestion title={step.title} hint={step.hint}>
      {options.length === 0 ? (
        <p className="text-sm text-gray-600 leading-relaxed">
          {slot === '조율'
            ? '조율은 구체적 시각을 고르지 않아도 됩니다.'
            : '먼저 시간대를 선택하면 시각이 나타납니다.'}
        </p>
      ) : null}
      <div className="order-wizard-chip-grid grid grid-cols-2 gap-2.5">
        {options.map((o) => (
          <WizardChoiceChip
            key={o.value}
            selected={form.preferredTimeDetail === o.value}
            disabled={lockKey('preferredTimeDetail')}
            onSelect={() => {
              setForm((f) => ({ ...f, preferredTimeDetail: o.value }));
              window.setTimeout(goNext, 220);
            }}
          >
            {o.label}
          </WizardChoiceChip>
        ))}
      </div>
      <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[13px] leading-relaxed text-amber-900">
        {PREFERRED_TIME_DETAIL_VARIANCE_NOTICE}
      </p>
    </WizardQuestion>
  );
}

export function DateStep({
  form,
  setForm,
  handleCustomerPreferredDateChange,
  lockKey,
  order,
  step,
}: CustomerStepBodyProps) {
  const todayYmd = kstTodayYmd();
  const prefillRaw = order?.prefillAnswers?.preferredDate;
  const counselorDate =
    normalizeOrderFormYmd(typeof prefillRaw === 'string' ? prefillRaw : '') ||
    normalizeOrderFormYmd(order?.preferredDate);
  const formDate = normalizeOrderFormYmd(form.preferredDate);
  const counselorLocked = lockKey('preferredDate') || Boolean(normalizeOrderFormYmd(order?.preferredDate));
  const dateIsUsable = Boolean(formDate) && formDate >= todayYmd;
  const dateLocked = counselorLocked && dateIsUsable;
  useEffect(() => {
    if (formDate || !counselorDate || counselorDate < todayYmd) return;
    setForm((f) => {
      if (normalizeOrderFormYmd(f.preferredDate)) return f;
      return { ...f, preferredDate: counselorDate };
    });
  }, [counselorDate, formDate, setForm, todayYmd]);
  useEffect(() => {
    if (dateLocked) return;
    const raw = normalizeOrderFormYmd(form.preferredDate);
    if (raw && raw < todayYmd) handleCustomerPreferredDateChange('');
  }, [dateLocked, form.preferredDate, handleCustomerPreferredDateChange, todayYmd]);
  const value = dateLocked ? formDate : formDate && formDate < todayYmd ? '' : formDate;
  return (
    <WizardQuestion title={step.title} hint={step.hint}>
      <YmdSelect
        idPrefix="order-wizard-preferredDate"
        value={value}
        onChange={handleCustomerPreferredDateChange}
        className="w-full"
        minYmd={todayYmd}
        allowEmpty
        emitOnCompleteOnly
        disabled={dateLocked}
      />
      <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-fluid-2xs font-medium leading-relaxed text-amber-950">
        {ORDER_FORM_PREFERRED_DATE_PENALTY_NOTICE}
      </p>
    </WizardQuestion>
  );
}

export function AreaStep({
  form,
  setForm,
  lockKey,
  step,
  requestAreaBasisSelection,
}: CustomerStepBodyProps) {
  return (
    <WizardQuestion title={step.title} hint={step.hint}>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-2.5">
          {(['공급', '전용'] as const).map((basis) => (
            <WizardChoiceChip
              key={basis}
              selected={form.areaBasis === basis}
              disabled={lockKey('areaBasis')}
              onSelect={() => requestAreaBasisSelection(basis)}
            >
              {basis === '공급' ? '공급면적' : '전용면적'}
            </WizardChoiceChip>
          ))}
        </div>
        <div>
          <label className="mb-1.5 block text-fluid-xs font-medium text-slate-600" htmlFor="order-wizard-area">
            평수
          </label>
          <input
            id="order-wizard-area"
            inputMode="decimal"
            className={WIZARD_INPUT_CLS}
            value={form.areaPyeong}
            disabled={lockKey('areaPyeong') || !form.areaBasis}
            onChange={(e) => setForm((f) => ({ ...f, areaPyeong: e.target.value }))}
            placeholder="예: 32"
          />
        </div>
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-fluid-2xs font-medium text-amber-950">
          {AREA_BASIS_COST_WARNING}
        </p>
      </div>
    </WizardQuestion>
  );
}

export function RoomsStep({ form, setForm, order, step, fieldErrorsActive }: CustomerStepBodyProps) {
  useEffect(() => {
    setForm((f) => {
      let changed = false;
      const next = { ...f };
      for (const key of ORDER_FORM_SPACE_COUNT_DEFAULT_ZERO_KEYS) {
        if (!String(f[key] ?? '').trim()) {
          next[key] = '0';
          changed = true;
        }
      }
      return changed ? next : f;
    });
  }, [setForm]);

  const fieldErrors = fieldErrorsActive
    ? validateOrderFormSpaceCountFields({
        roomCount: form.roomCount,
        balconyCount: form.balconyCount,
        bathroomCount: form.bathroomCount,
        kitchenCount: form.kitchenCount,
      })
    : {};

  const bump = (key: OrderFormSpaceCountKey, delta: number) => {
    setForm((f) => {
      const cur = parseOrderFormSpaceCount(f[key]);
      const base = cur ?? (ORDER_FORM_SPACE_COUNT_DEFAULT_ZERO_KEYS.includes(key) ? 0 : 0);
      const next = Math.max(0, base + delta);
      return { ...f, [key]: String(next) };
    });
  };

  return (
    <WizardQuestion title={step.title} hint={step.hint ?? ORDER_FORM_SPACE_COUNT_HINT}>
      <div className="grid grid-cols-2 gap-3">
        {ORDER_FORM_SPACE_COUNT_FIELDS.map(({ key, label }) => {
          const locked = isOrderFormSpaceCountLocked(false, order?.prefillAnswers, key);
          const err = fieldErrors[key];
          const display = form[key];
          return (
            <div key={key}>
              <label
                className="mb-1.5 block text-fluid-xs font-medium text-slate-600"
                htmlFor={`order-field-${key}`}
              >
                {label}
              </label>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="secondary"
                  size="lg"
                  icon
                  disabled={locked}
                  aria-label={`${label} 감소`}
                  onClick={() => bump(key, -1)}
                  className="shrink-0"
                >
                  −
                </Button>
                <input
                  id={`order-field-${key}`}
                  inputMode="numeric"
                  className={`${WIZARD_INPUT_CLS} min-w-0 flex-1 text-center tabular-nums ${
                    err ? 'border-red-400 focus:border-red-500 focus:ring-red-200' : ''
                  }`}
                  value={display}
                  disabled={locked}
                  onChange={(e) => {
                    // 전각 숫자(１２３)로 쳐도 받아 준다 — 지워져서 「다음」이 안 되던 일 방지
                    const raw = e.target.value
                      .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
                      .replace(/[^\d]/g, '')
                      .slice(0, 2);
                    setForm((f) => ({ ...f, [key]: raw }));
                  }}
                  placeholder="-"
                />
                <Button
                  type="button"
                  variant="secondary"
                  size="lg"
                  icon
                  disabled={locked}
                  aria-label={`${label} 증가`}
                  onClick={() => bump(key, 1)}
                  className="shrink-0"
                >
                  +
                </Button>
              </div>
              {err ? <p className="mt-1 text-fluid-2xs font-medium text-red-600">{err}</p> : null}
            </div>
          );
        })}
      </div>
    </WizardQuestion>
  );
}

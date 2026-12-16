'use client';

import type { PayComponentDto, PayrollSettingsDto } from '@hrms/shared';
import { useState, type FormEvent } from 'react';
import {
  Badge,
  Button,
  Card,
  Checkbox,
  Drawer,
  DrawerForm,
  ErrorNote,
  IconButton,
  PageHeader,
  SelectField,
  Table,
  TextField,
  useToast,
  type Column,
} from '@/components/ui';
import { useErrorText } from '@/lib/errors';
import { useI18n } from '@/lib/i18n/provider';
import { usePayComponents, usePayrollSettings, useSaveComponent, useSaveSettings } from './api';

export function PayrollSettingsPage() {
  const { t } = useI18n();
  const settings = usePayrollSettings();
  return (
    <>
      <PageHeader title={t('payroll.settings')} description={t('payroll.settingsHint')} />
      <div className="grid gap-6 xl:grid-cols-2">
        {settings.data ? (
          <SettingsForm key={settings.data.version ?? 'defaults'} settings={settings.data} />
        ) : (
          <p className="text-sm text-ink-3">{t('common.loading')}</p>
        )}
        <Components />
      </div>
    </>
  );
}

interface Bracket {
  key: number;
  upTo: string;
  rate: string;
}

function SettingsForm({ settings }: { settings: PayrollSettingsDto }) {
  const { t } = useI18n();
  const toast = useToast();
  const errorText = useErrorText();
  const save = useSaveSettings();
  const [error, setError] = useState<string | null>(null);
  const num = (n: number | null) => (n == null ? '' : String(n));
  const [currency, setCurrency] = useState(settings.currency);
  const [daysPerMonth, setDaysPerMonth] = useState(String(settings.daysPerMonth));
  const [employeeRate, setEmployeeRate] = useState(String(settings.employeeInsuranceRate));
  const [employerRate, setEmployerRate] = useState(String(settings.employerInsuranceRate));
  const [insurableMin, setInsurableMin] = useState(num(settings.insurableMin));
  const [insurableMax, setInsurableMax] = useState(num(settings.insurableMax));
  const [exemption, setExemption] = useState(String(settings.personalExemption));
  const [deductAbsence, setDeductAbsence] = useState(settings.deductAbsence);
  const [deductLateness, setDeductLateness] = useState(settings.deductLateness);
  const [brackets, setBrackets] = useState<Bracket[]>(() =>
    settings.taxBrackets.map((b, key) => ({ key, upTo: num(b.upTo), rate: String(b.rate) })),
  );
  const [nextKey, setNextKey] = useState(brackets.length);

  const update = (key: number, patch: Partial<Bracket>) => setBrackets(brackets.map((b) => (b.key === key ? { ...b, ...patch } : b)));

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    try {
      await save.mutateAsync({
        currency,
        daysPerMonth: Number(daysPerMonth),
        employeeInsuranceRate: Number(employeeRate),
        employerInsuranceRate: Number(employerRate),
        insurableMin: insurableMin === '' ? null : Number(insurableMin),
        insurableMax: insurableMax === '' ? null : Number(insurableMax),
        personalExemption: Number(exemption) || 0,
        taxBrackets: brackets.map((b) => ({ upTo: b.upTo === '' ? null : Number(b.upTo), rate: Number(b.rate) || 0 })),
        deductAbsence,
        deductLateness,
        version: settings.version ?? undefined,
      });
      toast(t('common.saved'));
    } catch (caught) {
      setError(errorText(caught));
    }
  };

  return (
    <Card className="p-5">
      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        {settings.version == null && <p className="rounded-lg bg-surface-low p-3 text-sm text-ink-2">{t('payroll.defaultsNote')}</p>}
        <ErrorNote error={error} />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label={t('payroll.currency')} dir="ltr" maxLength={3} required value={currency} onChange={(e) => setCurrency(e.target.value)} />
          <TextField
            label={t('payroll.daysPerMonth')}
            hint={t('payroll.daysPerMonthHint')}
            type="number"
            min="20"
            max="31"
            required
            value={daysPerMonth}
            onChange={(e) => setDaysPerMonth(e.target.value)}
          />
        </div>
        <h3 className="text-sm font-semibold">{t('payroll.insurance')}</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label={t('payroll.employeeRate')} type="number" step="0.01" min="0" max="100" value={employeeRate} onChange={(e) => setEmployeeRate(e.target.value)} />
          <TextField label={t('payroll.employerRate')} type="number" step="0.01" min="0" max="100" value={employerRate} onChange={(e) => setEmployerRate(e.target.value)} />
          <TextField label={t('payroll.insurableMin')} type="number" min="0" value={insurableMin} onChange={(e) => setInsurableMin(e.target.value)} />
          <TextField label={t('payroll.insurableMax')} type="number" min="0" value={insurableMax} onChange={(e) => setInsurableMax(e.target.value)} />
        </div>
        <h3 className="text-sm font-semibold">{t('payroll.tax')}</h3>
        <TextField
          label={t('payroll.exemption')}
          hint={t('payroll.exemptionHint')}
          type="number"
          min="0"
          value={exemption}
          onChange={(e) => setExemption(e.target.value)}
        />
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium">{t('payroll.brackets')}</legend>
          {brackets.map((b) => (
            <div key={b.key} className="grid grid-cols-[1fr_7rem_auto] items-end gap-2">
              <TextField
                label={t('payroll.upTo')}
                placeholder={t('payroll.andAbove')}
                type="number"
                min="0"
                value={b.upTo}
                onChange={(e) => update(b.key, { upTo: e.target.value })}
              />
              <TextField label={t('payroll.rate')} type="number" step="0.01" min="0" max="100" value={b.rate} onChange={(e) => update(b.key, { rate: e.target.value })} />
              <IconButton icon="trash" label={t('common.delete')} onClick={() => setBrackets(brackets.filter((x) => x.key !== b.key))} />
            </div>
          ))}
          <p className="text-xs text-ink-3">{t('payroll.bracketsHint')}</p>
          <Button
            variant="secondary"
            icon="plus"
            onClick={() => {
              setBrackets([...brackets, { key: nextKey, upTo: '', rate: '' }]);
              setNextKey(nextKey + 1);
            }}
          >
            {t('payroll.addBracket')}
          </Button>
        </fieldset>
        <h3 className="text-sm font-semibold">{t('payroll.attendanceRules')}</h3>
        <Checkbox
          label={t('payroll.deductAbsence')}
          description={t('payroll.deductAbsenceHint')}
          checked={deductAbsence}
          onChange={(e) => setDeductAbsence(e.target.checked)}
        />
        <Checkbox label={t('payroll.deductLateness')} checked={deductLateness} onChange={(e) => setDeductLateness(e.target.checked)} />
        <div className="flex justify-end">
          <Button type="submit" loading={save.isPending}>
            {t('common.save')}
          </Button>
        </div>
      </form>
    </Card>
  );
}

function Components() {
  const { t } = useI18n();
  const components = usePayComponents();
  const [editing, setEditing] = useState<PayComponentDto | null | undefined>(undefined);

  const columns: Column<PayComponentDto>[] = [
    {
      key: 'name',
      header: t('organization.name'),
      cell: (c) => <span className={c.isActive ? 'font-medium' : 'font-medium text-ink-3 line-through'}>{c.name}</span>,
    },
    {
      key: 'kind',
      header: t('payroll.kind'),
      cell: (c) => <Badge tone={c.kind === 'earning' ? 'success' : 'danger'}>{t(`payroll.kinds.${c.kind}`)}</Badge>,
    },
    {
      key: 'flags',
      header: '',
      cell: (c) =>
        c.kind === 'earning'
          ? [c.taxable && t('payroll.taxable'), c.insurable && t('payroll.insurable')].filter(Boolean).join(' · ')
          : '',
    },
  ];

  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="font-semibold">{t('payroll.components')}</h2>
        <Button icon="plus" onClick={() => setEditing(null)}>
          {t('payroll.addComponent')}
        </Button>
      </div>
      <Table
        columns={columns}
        rows={components.data}
        rowKey={(c) => c.id}
        onRowClick={setEditing}
        loading={components.isPending}
        error={components.isError}
        onRetry={() => components.refetch()}
      />
      <Drawer open={editing !== undefined} onClose={() => setEditing(undefined)} title={editing ? editing.name : t('payroll.addComponent')}>
        {editing !== undefined && <ComponentForm key={editing?.id ?? 'new'} component={editing} onClose={() => setEditing(undefined)} />}
      </Drawer>
    </div>
  );
}

function ComponentForm({ component, onClose }: { component: PayComponentDto | null; onClose: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const errorText = useErrorText();
  const save = useSaveComponent();
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState(component?.name ?? '');
  const [kind, setKind] = useState<'earning' | 'deduction'>(component?.kind ?? 'earning');
  const [taxable, setTaxable] = useState(component?.taxable ?? true);
  const [insurable, setInsurable] = useState(component?.insurable ?? false);
  const [isActive, setIsActive] = useState(component?.isActive ?? true);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError(t('common.required'));
      return;
    }
    const input = { name, kind, taxable, insurable, isActive };
    try {
      await save.mutateAsync({ id: component?.id, input: component ? { ...input, version: component.version } : input });
      toast(t('common.saved'));
      onClose();
    } catch (caught) {
      setError(errorText(caught));
    }
  };

  return (
    <DrawerForm
      onSubmit={onSubmit}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" loading={save.isPending}>
            {component ? t('common.save') : t('common.create')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <ErrorNote error={error} />
        <TextField label={t('organization.name')} required autoFocus value={name} onChange={(e) => setName(e.target.value)} />
        <SelectField
          label={t('payroll.kind')}
          value={kind}
          onChange={(e) => setKind(e.target.value as 'earning' | 'deduction')}
          options={[
            { value: 'earning', label: t('payroll.kinds.earning') },
            { value: 'deduction', label: t('payroll.kinds.deduction') },
          ]}
        />
        {kind === 'earning' && (
          <>
            <Checkbox label={t('payroll.taxable')} checked={taxable} onChange={(e) => setTaxable(e.target.checked)} />
            <Checkbox
              label={t('payroll.insurable')}
              description={t('payroll.insurableHint')}
              checked={insurable}
              onChange={(e) => setInsurable(e.target.checked)}
            />
          </>
        )}
        <Checkbox label={t('common.active')} checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
      </div>
    </DrawerForm>
  );
}

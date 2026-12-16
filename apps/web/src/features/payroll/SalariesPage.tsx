'use client';

import { PAYMENT_METHODS, type EmployeeSalaryDto, type PaymentMethod } from '@hrms/shared';
import { useState, type FormEvent } from 'react';
import {
  Badge,
  Button,
  Drawer,
  DrawerForm,
  ErrorNote,
  PageHeader,
  SearchInput,
  SelectField,
  Table,
  TextField,
  useToast,
  type Column,
} from '@/components/ui';
import { useErrorText } from '@/lib/errors';
import { useI18n } from '@/lib/i18n/provider';
import { fmtMoney, usePayComponents, usePayrollSettings, useSalaries, useSaveSalary } from './api';

export function SalariesPage() {
  const { t, locale } = useI18n();
  const salaries = useSalaries();
  const settings = usePayrollSettings();
  const currency = settings.data?.currency ?? 'EGP';
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState<EmployeeSalaryDto | null>(null);

  const rows = (salaries.data ?? []).filter(
    (r) => !q || `${r.employee.name} ${r.employee.employeeNo}`.toLowerCase().includes(q.toLowerCase()),
  );
  const monthly = (r: EmployeeSalaryDto) =>
    r.salary
      ? r.salary.basicSalary +
        r.salary.items.reduce((total, i) => total + (i.kind === 'earning' ? i.amount : 0), 0)
      : 0;

  const columns: Column<EmployeeSalaryDto>[] = [
    {
      key: 'employee',
      header: t('leave.employee'),
      cell: (r) => (
        <div>
          <p className="font-medium">{r.employee.name}</p>
          <p className="text-xs text-ink-3">{[r.employee.employeeNo, r.employee.department].filter(Boolean).join(' · ')}</p>
        </div>
      ),
    },
    {
      key: 'basic',
      header: t('payroll.basicSalary'),
      cell: (r) =>
        r.salary ? (
          <span className="tabular-nums">{fmtMoney(r.salary.basicSalary, currency, locale)}</span>
        ) : (
          <Badge tone="warning">{t('payroll.noSalary')}</Badge>
        ),
    },
    {
      key: 'gross',
      header: t('payroll.monthlyGross'),
      cell: (r) => (r.salary ? <span className="tabular-nums">{fmtMoney(monthly(r), currency, locale)}</span> : '—'),
    },
    {
      key: 'method',
      header: t('payroll.paymentMethod'),
      cell: (r) => (r.salary ? t(`payroll.methods.${r.salary.paymentMethod}`) : '—'),
    },
  ];

  return (
    <>
      <PageHeader title={t('payroll.salaries')} description={t('payroll.salariesHint')} />
      <SearchInput className="mb-4 w-72" placeholder={t('employees.searchPlaceholder')} value={q} onChange={(e) => setQ(e.target.value)} />
      <Table
        columns={columns}
        rows={salaries.data ? rows : undefined}
        rowKey={(r) => r.employee.id}
        onRowClick={setEditing}
        loading={salaries.isPending}
        error={salaries.isError}
        onRetry={() => salaries.refetch()}
      />
      <Drawer open={!!editing} onClose={() => setEditing(null)} title={editing?.employee.name ?? ''} size="lg">
        {editing && <SalaryForm key={editing.employee.id} row={editing} onClose={() => setEditing(null)} />}
      </Drawer>
    </>
  );
}

function SalaryForm({ row, onClose }: { row: EmployeeSalaryDto; onClose: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const errorText = useErrorText();
  const save = useSaveSalary();
  const components = usePayComponents();
  const [error, setError] = useState<string | null>(null);
  const s = row.salary;
  const [basic, setBasic] = useState(s ? String(s.basicSalary) : '');
  const [method, setMethod] = useState<PaymentMethod>(s?.paymentMethod ?? 'bank');
  const [bankName, setBankName] = useState(s?.bankName ?? '');
  const [bankAccount, setBankAccount] = useState(s?.bankAccount ?? '');
  const [amounts, setAmounts] = useState<Record<string, string>>(
    () => Object.fromEntries((s?.items ?? []).map((i) => [i.componentId, String(i.amount)])),
  );

  // Inactive components stay listed while the employee still has an amount on them.
  const list = (components.data ?? []).filter((c) => c.isActive || amounts[c.id]);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (basic === '' || Number(basic) < 0) {
      setError(t('common.required'));
      return;
    }
    try {
      await save.mutateAsync({
        employeeId: row.employee.id,
        input: {
          basicSalary: Number(basic),
          paymentMethod: method,
          bankName,
          bankAccount,
          items: Object.entries(amounts)
            .filter(([, v]) => Number(v) > 0)
            .map(([componentId, v]) => ({ componentId, amount: Number(v) })),
          version: s?.version,
        },
      });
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
            {t('common.save')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <ErrorNote error={error} />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label={t('payroll.basicSalary')}
            type="number"
            min="0"
            step="0.01"
            required
            autoFocus
            value={basic}
            onChange={(e) => setBasic(e.target.value)}
          />
          <SelectField
            label={t('payroll.paymentMethod')}
            value={method}
            onChange={(e) => setMethod(e.target.value as PaymentMethod)}
            options={PAYMENT_METHODS.map((m) => ({ value: m, label: t(`payroll.methods.${m}`) }))}
          />
          {method === 'bank' && (
            <>
              <TextField label={t('payroll.bank')} value={bankName} onChange={(e) => setBankName(e.target.value)} />
              <TextField label={t('payroll.account')} dir="ltr" value={bankAccount} onChange={(e) => setBankAccount(e.target.value)} />
            </>
          )}
        </div>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium">{t('payroll.recurring')}</legend>
          {list.length === 0 && <p className="text-sm text-ink-3">{t('payroll.noComponents')}</p>}
          <div className="grid gap-3 sm:grid-cols-2">
            {list.map((c) => (
              <TextField
                key={c.id}
                label={`${c.name} (${t(`payroll.kinds.${c.kind}`)})`}
                type="number"
                min="0"
                step="0.01"
                value={amounts[c.id] ?? ''}
                onChange={(e) => setAmounts({ ...amounts, [c.id]: e.target.value })}
              />
            ))}
          </div>
        </fieldset>
      </div>
    </DrawerForm>
  );
}

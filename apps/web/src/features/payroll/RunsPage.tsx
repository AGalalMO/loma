'use client';

import type { PayrollRunAction, PayrollRunDetailDto, PayrollRunDto, PayslipDto } from '@hrms/shared';
import { useState, type FormEvent } from 'react';
import {
  Badge,
  Button,
  Card,
  Checkbox,
  ConfirmDialog,
  Drawer,
  DrawerBody,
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
import { todayIso } from '../timesheet/api';
import {
  fmtMoney,
  fmtMonth,
  useAddAdjustment,
  useCreateRun,
  useDeleteRun,
  useRemoveAdjustment,
  useRun,
  useRunAction,
  useRuns,
} from './api';
import { PayslipView } from './PayslipView';

const STATUS_TONE = { draft: 'warning', approved: 'brand', paid: 'success' } as const;

export function RunsPage() {
  const { t, locale } = useI18n();
  const runs = useRuns();
  const [openId, setOpenId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  if (openId) return <RunDetail id={openId} onBack={() => setOpenId(null)} />;

  const columns: Column<PayrollRunDto>[] = [
    { key: 'month', header: t('payroll.month'), cell: (r) => <span className="font-medium">{fmtMonth(r.month, locale)}</span> },
    { key: 'status', header: t('recruitment.status'), cell: (r) => <Badge tone={STATUS_TONE[r.status]}>{t(`payroll.statuses.${r.status}`)}</Badge> },
    { key: 'employees', header: t('payroll.employees'), cell: (r) => r.employeeCount },
    { key: 'gross', header: t('payroll.gross'), cell: (r) => <span className="tabular-nums">{fmtMoney(r.totalGross, r.currency, locale)}</span> },
    { key: 'net', header: t('payroll.net'), cell: (r) => <span className="tabular-nums">{fmtMoney(r.totalNet, r.currency, locale)}</span> },
    {
      key: 'cost',
      header: t('payroll.employerCost'),
      cell: (r) => <span className="tabular-nums">{fmtMoney(r.totalEmployerCost, r.currency, locale)}</span>,
    },
  ];

  return (
    <>
      <PageHeader
        title={t('payroll.runs')}
        description={t('payroll.runsHint')}
        actions={
          <Button icon="plus" onClick={() => setCreating(true)}>
            {t('payroll.newRun')}
          </Button>
        }
      />
      <Table
        columns={columns}
        rows={runs.data}
        rowKey={(r) => r.id}
        onRowClick={(r) => setOpenId(r.id)}
        loading={runs.isPending}
        error={runs.isError}
        onRetry={() => runs.refetch()}
      />
      <Drawer open={creating} onClose={() => setCreating(false)} title={t('payroll.newRun')}>
        {creating && (
          <NewRunForm
            onDone={(id) => {
              setCreating(false);
              if (id) setOpenId(id);
            }}
          />
        )}
      </Drawer>
    </>
  );
}

function NewRunForm({ onDone }: { onDone: (id?: string) => void }) {
  const { t } = useI18n();
  const errorText = useErrorText();
  const create = useCreateRun();
  const [month, setMonth] = useState(todayIso().slice(0, 7));
  const [error, setError] = useState<string | null>(null);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    try {
      const run = await create.mutateAsync(month);
      onDone(run.id);
    } catch (caught) {
      setError(errorText(caught));
    }
  };

  return (
    <DrawerForm
      onSubmit={onSubmit}
      footer={
        <>
          <Button variant="secondary" onClick={() => onDone()}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" loading={create.isPending}>
            {t('payroll.calculate')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <ErrorNote error={error} />
        <TextField label={t('payroll.month')} type="month" required value={month} onChange={(e) => setMonth(e.target.value)} />
        <p className="text-sm text-ink-3">{t('payroll.newRunHint')}</p>
      </div>
    </DrawerForm>
  );
}

function RunDetail({ id, onBack }: { id: string; onBack: () => void }) {
  const { t, locale } = useI18n();
  const toast = useToast();
  const errorText = useErrorText();
  const run = useRun(id);
  const action = useRunAction();
  const remove = useDeleteRun();
  const [slip, setSlip] = useState<PayslipDto | null>(null);
  const [adding, setAdding] = useState(false);
  const [confirm, setConfirm] = useState<PayrollRunAction['action'] | 'delete' | null>(null);

  if (!run.data) {
    return <p className="text-sm text-ink-3">{run.isError ? t('common.loadFailed') : t('common.loading')}</p>;
  }
  const r = run.data;
  const money = (n: number) => fmtMoney(n, r.currency, locale);

  const act = async (name: PayrollRunAction['action']) => {
    try {
      await action.mutateAsync({ id, input: { action: name, version: r.version } });
      toast(t(`payroll.done.${name}`));
    } catch (caught) {
      toast(errorText(caught));
    } finally {
      setConfirm(null);
    }
  };

  const exportBank = () => {
    const rows = [
      [t('employees.employeeNo'), t('leave.employee'), t('payroll.bank'), t('payroll.account'), t('payroll.net')],
      ...r.payslips
        .filter((s) => s.paymentMethod === 'bank')
        .map((s) => [s.employee.employeeNo, s.employee.name, s.bankName ?? '', s.bankAccount ?? '', s.net.toFixed(2)]),
    ];
    const csv = rows.map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['﻿', csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `payroll-${r.month}-bank.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const columns: Column<PayslipDto>[] = [
    {
      key: 'employee',
      header: t('leave.employee'),
      cell: (s) => (
        <div>
          <p className="font-medium">{s.employee.name}</p>
          <p className="text-xs text-ink-3">
            {s.employee.employeeNo}
            {s.paidDays < s.monthDays && ` · ${t('payroll.paidDays', { days: s.paidDays, of: s.monthDays })}`}
          </p>
        </div>
      ),
    },
    { key: 'gross', header: t('payroll.gross'), cell: (s) => <span className="tabular-nums">{money(s.gross)}</span> },
    { key: 'si', header: t('payroll.insurance'), cell: (s) => <span className="tabular-nums">{money(s.employeeInsurance)}</span> },
    { key: 'tax', header: t('payroll.tax'), cell: (s) => <span className="tabular-nums">{money(s.tax)}</span> },
    { key: 'ded', header: t('payroll.deductions'), cell: (s) => <span className="tabular-nums">{money(s.totalDeductions)}</span> },
    { key: 'net', header: t('payroll.net'), cell: (s) => <span className="font-medium tabular-nums">{money(s.net)}</span> },
  ];

  const draft = r.status === 'draft';

  return (
    <>
      <PageHeader
        title={fmtMonth(r.month, locale)}
        description={
          <span className="flex items-center gap-2">
            <Badge tone={STATUS_TONE[r.status]}>{t(`payroll.statuses.${r.status}`)}</Badge>
            {r.approvedBy && t('payroll.approvedBy', { name: r.approvedBy })}
          </span>
        }
        actions={
          <>
            <Button variant="secondary" onClick={onBack}>
              {t('payroll.allRuns')}
            </Button>
            <Button variant="secondary" icon="download" onClick={exportBank}>
              {t('payroll.bankFile')}
            </Button>
            {draft && (
              <>
                <Button variant="secondary" icon="trash" onClick={() => setConfirm('delete')}>
                  {t('common.delete')}
                </Button>
                <Button variant="secondary" loading={action.isPending} onClick={() => act('recalculate')}>
                  {t('payroll.recalculate')}
                </Button>
                <Button icon="check" onClick={() => setConfirm('approve')}>
                  {t('payroll.approve')}
                </Button>
              </>
            )}
            {r.status === 'approved' && (
              <>
                <Button variant="secondary" onClick={() => setConfirm('reopen')}>
                  {t('payroll.reopen')}
                </Button>
                <Button icon="check" onClick={() => setConfirm('paid')}>
                  {t('payroll.markPaid')}
                </Button>
              </>
            )}
          </>
        }
      />

      <div className="mb-6 grid gap-3 sm:grid-cols-4">
        {[
          [t('payroll.employees'), String(r.employeeCount)],
          [t('payroll.gross'), money(r.totalGross)],
          [t('payroll.net'), money(r.totalNet)],
          [t('payroll.employerCost'), money(r.totalEmployerCost)],
        ].map(([label, value]) => (
          <Card key={label} className="p-4">
            <p className="text-xs text-ink-3">{label}</p>
            <p className="mt-1 text-lg font-semibold tabular-nums">{value}</p>
          </Card>
        ))}
      </div>

      {r.withoutSalary.length > 0 && (
        <p className="mb-4 rounded-lg bg-warning-soft p-3 text-sm text-warning">
          {t('payroll.withoutSalary', { names: r.withoutSalary.map((e) => e.name).join(', ') })}
        </p>
      )}

      <Adjustments run={r} onAdd={() => setAdding(true)} />

      <Table columns={columns} rows={r.payslips} rowKey={(s) => s.id} onRowClick={setSlip} />

      <Drawer open={!!slip} onClose={() => setSlip(null)} title={t('payroll.payslip')} size="lg">
        {slip && (
          <DrawerBody>
            <PayslipView slip={slip} />
          </DrawerBody>
        )}
      </Drawer>
      <Drawer open={adding} onClose={() => setAdding(false)} title={t('payroll.addAdjustment')}>
        {adding && <AdjustmentForm run={r} onClose={() => setAdding(false)} />}
      </Drawer>
      <ConfirmDialog
        open={!!confirm}
        title={confirm ? t(`payroll.confirm.${confirm}`) : ''}
        danger={confirm === 'delete'}
        loading={action.isPending || remove.isPending}
        onClose={() => setConfirm(null)}
        onConfirm={async () => {
          if (confirm === 'delete') {
            try {
              await remove.mutateAsync(id);
              toast(t('common.deleted'));
              onBack();
            } catch (caught) {
              toast(errorText(caught));
              setConfirm(null);
            }
          } else if (confirm) {
            await act(confirm);
          }
        }}
      />
    </>
  );
}

function Adjustments({ run, onAdd }: { run: PayrollRunDetailDto; onAdd: () => void }) {
  const { t, locale } = useI18n();
  const toast = useToast();
  const errorText = useErrorText();
  const remove = useRemoveAdjustment();
  const draft = run.status === 'draft';
  if (!draft && run.adjustments.length === 0) return null;
  return (
    <Card className="mb-6 p-4">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-sm font-semibold">{t('payroll.adjustments')}</h2>
        {draft && (
          <Button variant="secondary" icon="plus" onClick={onAdd}>
            {t('payroll.addAdjustment')}
          </Button>
        )}
      </div>
      {run.adjustments.length === 0 ? (
        <p className="text-sm text-ink-3">{t('payroll.adjustmentsHint')}</p>
      ) : (
        <ul className="divide-y divide-line text-sm">
          {run.adjustments.map((a) => (
            <li key={a.id} className="flex items-center justify-between gap-2 py-2">
              <span>
                {a.employeeName} · {a.name}
              </span>
              <span className="flex items-center gap-2">
                <span className={a.kind === 'earning' ? 'tabular-nums text-success' : 'tabular-nums text-danger'}>
                  {a.kind === 'earning' ? '+' : '−'}
                  {fmtMoney(a.amount, run.currency, locale)}
                </span>
                {draft && (
                  <IconButton
                    icon="trash"
                    label={t('common.delete')}
                    onClick={() =>
                      remove.mutate({ runId: run.id, id: a.id }, { onError: (error) => toast(errorText(error)) })
                    }
                  />
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function AdjustmentForm({ run, onClose }: { run: PayrollRunDetailDto; onClose: () => void }) {
  const { t } = useI18n();
  const errorText = useErrorText();
  const add = useAddAdjustment();
  const [error, setError] = useState<string | null>(null);
  const [employeeId, setEmployeeId] = useState('');
  const [kind, setKind] = useState<'earning' | 'deduction'>('earning');
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [taxable, setTaxable] = useState(true);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!employeeId || !name.trim() || !(Number(amount) > 0)) {
      setError(t('common.required'));
      return;
    }
    try {
      await add.mutateAsync({ runId: run.id, input: { employeeId, kind, name, amount: Number(amount), taxable } });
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
          <Button type="submit" loading={add.isPending}>
            {t('common.create')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <ErrorNote error={error} />
        <SelectField
          label={t('leave.employee')}
          required
          value={employeeId}
          onChange={(e) => setEmployeeId(e.target.value)}
          options={[{ value: '', label: '—' }, ...run.payslips.map((s) => ({ value: s.employee.id, label: s.employee.name }))]}
        />
        <SelectField
          label={t('payroll.kind')}
          value={kind}
          onChange={(e) => setKind(e.target.value as 'earning' | 'deduction')}
          options={[
            { value: 'earning', label: t('payroll.kinds.earning') },
            { value: 'deduction', label: t('payroll.kinds.deduction') },
          ]}
        />
        <TextField label={t('payroll.adjustmentName')} placeholder={t('payroll.adjustmentExample')} required value={name} onChange={(e) => setName(e.target.value)} />
        <TextField label={t('payroll.amount')} type="number" min="0" step="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} />
        {kind === 'earning' && <Checkbox label={t('payroll.taxable')} checked={taxable} onChange={(e) => setTaxable(e.target.checked)} />}
      </div>
    </DrawerForm>
  );
}

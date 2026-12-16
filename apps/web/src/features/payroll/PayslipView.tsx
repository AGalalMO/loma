'use client';

import type { PayslipDto } from '@hrms/shared';
import { useI18n } from '@/lib/i18n/provider';
import { fmtMoney, fmtMonth } from './api';

/** Lines the calculation names itself (in English); components and adjustments keep the company's names. */
const SYSTEM_LINES = {
  'Basic salary': 'basic',
  Absence: 'absence',
  'Unpaid leave': 'unpaidLeave',
  Lateness: 'lateness',
  'Social insurance': 'socialInsurance',
  'Income tax': 'incomeTax',
  'Loan repayment': 'loan',
  'Expense reimbursement': 'expenses',
} as const;
type SystemLine = keyof typeof SYSTEM_LINES;

/** A payslip: who, the month, earnings, deductions and net pay. */
export function PayslipView({ slip }: { slip: PayslipDto }) {
  const { t, locale } = useI18n();
  const money = (n: number) => fmtMoney(n, slip.currency, locale);
  const lines = (title: string, list: PayslipDto['earnings'], total: number) => (
    <div>
      <h3 className="mb-2 text-sm font-semibold">{title}</h3>
      <dl className="flex flex-col gap-1 text-sm">
        {list.map((line, i) => (
          <div key={i} className="flex justify-between gap-4">
            <dt className="text-ink-2">{Object.hasOwn(SYSTEM_LINES, line.name) ? t(`payroll.lines.${SYSTEM_LINES[line.name as SystemLine]}`) : line.name}</dt>
            <dd className="tabular-nums">{money(line.amount)}</dd>
          </div>
        ))}
        <div className="mt-1 flex justify-between gap-4 border-t border-line pt-1 font-medium">
          <dt>{t('payroll.total')}</dt>
          <dd className="tabular-nums">{money(total)}</dd>
        </div>
      </dl>
    </div>
  );

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-lg font-semibold">{slip.employee.name}</p>
          <p className="text-sm text-ink-3">
            {[slip.employee.employeeNo, slip.employee.jobTitle, slip.employee.department].filter(Boolean).join(' · ')}
          </p>
        </div>
        <p className="text-sm font-medium">{fmtMonth(slip.month, locale)}</p>
      </div>
      <div className="grid grid-cols-2 gap-2 rounded-xl bg-surface-low p-3 text-xs text-ink-2 sm:grid-cols-4">
        <span>{t('payroll.paidDays', { days: slip.paidDays, of: slip.monthDays })}</span>
        <span>{t('payroll.absenceDays', { count: slip.absenceDays })}</span>
        <span>{t('payroll.unpaidLeaveDays', { count: slip.unpaidLeaveDays })}</span>
        <span>{t('payroll.lateMinutes', { count: slip.lateMinutes })}</span>
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        {lines(t('payroll.earnings'), slip.earnings, slip.gross)}
        {lines(t('payroll.deductions'), slip.deductions, slip.totalDeductions)}
      </div>
      <div className="flex items-center justify-between rounded-xl bg-brand-soft p-4">
        <span className="font-semibold text-brand">{t('payroll.netPay')}</span>
        <span className="text-xl font-semibold tabular-nums text-brand">{money(slip.net)}</span>
      </div>
      <p className="text-xs text-ink-3">
        {slip.paymentMethod === 'bank'
          ? t('payroll.paidToBank', { bank: slip.bankName ?? '—', account: slip.bankAccount ?? '—' })
          : t('payroll.paidInCash')}
        {' · '}
        {t('payroll.employerInsurance')}: {money(slip.employerInsurance)}
      </p>
    </div>
  );
}

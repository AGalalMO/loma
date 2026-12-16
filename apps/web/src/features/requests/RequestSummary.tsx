'use client';

import type { EmployeeRequestDto } from '@hrms/shared';
import { Badge } from '@/components/ui';
import { useI18n } from '@/lib/i18n/provider';
import { fmtMoney, fmtMonth } from '../payroll/api';
import { STATUS_TONE, receiptUrl } from './api';

/** One-line title of a request, e.g. "Salary certificate" or "Loan · 12,000 over 6 months". */
export function useRequestTitle() {
  const { t } = useI18n();
  return (r: EmployeeRequestDto) =>
    r.type === 'letter' ? t(`requests.letterTypes.${r.letterType!}`) : t(`requests.types.${r.type}`);
}

/** The details of a request, shown in the employee's and HR's drawers. */
export function RequestSummary({ request: r }: { request: EmployeeRequestDto }) {
  const { t, locale, formatDateTime } = useI18n();
  const money = (n: number) => fmtMoney(n, r.currency, locale);
  return (
    <div className="flex flex-col gap-4 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={STATUS_TONE[r.status]}>{t(`leave.statuses.${r.status}`)}</Badge>
        <span className="text-ink-3">{formatDateTime(r.createdAt)}</span>
      </div>
      {r.type === 'letter' && (
        <dl className="grid gap-1">
          <dd>{t('requests.addressedTo')}: {r.addressedTo || t('requests.toWhom')}</dd>
          {r.includeSalary && <dd>{t('requests.includeSalary')}</dd>}
        </dl>
      )}
      {r.type === 'loan' && r.amount != null && (
        <div>
          <p className="font-medium">
            {t('requests.loanSummary', { amount: money(r.amount), count: r.installments ?? 1 })}
          </p>
          <ul className="mt-2 grid grid-cols-2 gap-1 text-xs text-ink-2 sm:grid-cols-3">
            {r.schedule.map((s) => (
              <li key={s.month} className="rounded bg-surface-low px-2 py-1">
                {fmtMonth(s.month, locale)}: <span className="tabular-nums">{money(s.amount)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {r.type === 'expense' && (
        <div>
          <ul className="divide-y divide-line">
            {r.lines.map((line, i) => (
              <li key={i} className="flex justify-between gap-3 py-1.5">
                <span>
                  {line.date} · {t(`requests.categories.${line.category}`)} · {line.description}
                </span>
                <span className="tabular-nums">{money(line.amount)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-1 flex justify-between border-t border-line pt-1 font-medium">
            <span>{t('payroll.total')}</span>
            <span className="tabular-nums">{money(r.amount ?? 0)}</span>
          </p>
          {r.paidInMonth && <p className="mt-1 text-xs text-success">{t('requests.reimbursedIn', { month: fmtMonth(r.paidInMonth, locale) })}</p>}
        </div>
      )}
      {r.attachments.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {r.attachments.map((file) => (
            <a key={file.id} className="text-brand underline" href={receiptUrl(r.id, file.id)} target="_blank" rel="noreferrer">
              {file.fileName}
            </a>
          ))}
        </div>
      )}
      {r.note && <p className="whitespace-pre-line text-ink-2">{r.note}</p>}
      {r.decidedBy && (
        <p className="text-xs text-ink-3">
          {t('requests.decidedBy', { name: r.decidedBy, at: formatDateTime(r.decidedAt) })}
          {r.decisionNote && ` · ${r.decisionNote}`}
        </p>
      )}
    </div>
  );
}

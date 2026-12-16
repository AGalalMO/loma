'use client';

import type { ReactNode } from 'react';
import { useI18n } from '@/lib/i18n/provider';
import { Icon, Spinner } from '../icons';
import { Button } from './Button';
import { cn } from './cn';

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h1 className="text-headline font-semibold">{title}</h1>
        {description && <p className="mt-1 text-sm text-ink-2">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-3">{actions}</div>}
    </div>
  );
}

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn('rounded-xl border border-line bg-surface', className)}>{children}</div>;
}

/** Initials in a soft brand circle, as in the Stitch tables. */
export function Avatar({ name, size = 'md' }: { name: string; size?: 'sm' | 'md' }) {
  const letters = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
  return (
    <span
      aria-hidden
      className={cn(
        'flex shrink-0 items-center justify-center rounded-full bg-brand-soft text-label font-medium text-brand-on-soft',
        size === 'sm' ? 'size-7' : 'size-9',
      )}
    >
      {letters}
    </span>
  );
}

/** The white strip above a list: search first, then pill filters. */
export function FilterBar({ children }: { children: ReactNode }) {
  return (
    <Card className="mb-6 flex flex-col items-stretch gap-3 p-4 md:flex-row md:flex-wrap md:items-center">
      {children}
    </Card>
  );
}

/** A KPI tile: label, a big number in the heading font, an optional note. */
export function StatCard({
  label,
  value,
  note,
  tone = 'neutral',
}: {
  label: ReactNode;
  value: ReactNode;
  note?: ReactNode;
  tone?: 'neutral' | 'brand' | 'success' | 'warning' | 'danger';
}) {
  const tones = {
    neutral: 'text-ink',
    brand: 'text-brand',
    success: 'text-success',
    warning: 'text-warning',
    danger: 'text-danger',
  };
  return (
    <Card className="flex flex-col gap-1 p-5">
      <span className="text-label font-medium text-ink-2">{label}</span>
      <span className={cn('font-display text-headline font-semibold tabular-nums', tones[tone])}>{value}</span>
      {note && <span className="text-[13px] text-ink-2">{note}</span>}
    </Card>
  );
}

export function Badge({
  tone = 'neutral',
  children,
}: {
  tone?: 'neutral' | 'success' | 'danger' | 'brand' | 'warning';
  children: ReactNode;
}) {
  const tones = {
    neutral: 'bg-surface-2 text-ink-2 border-transparent',
    success: 'bg-success-soft text-success-on-soft border-transparent',
    danger: 'bg-danger-soft text-danger-on-soft border-transparent',
    brand: 'bg-brand-soft text-brand-on-soft border-transparent',
    warning: 'bg-warning-soft text-warning-on-soft border-transparent',
  };
  return (
    <span
      className={cn(
        'inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-label font-medium',
        tones[tone],
      )}
    >
      {children}
    </span>
  );
}

export interface Column<T> {
  key: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  className?: string;
}

/** A plain table that scrolls sideways on small screens. Rows are clickable when `onRowClick` is set. */
export function Table<T>({
  columns,
  rows,
  rowKey,
  onRowClick,
  loading,
  error,
  onRetry,
}: {
  columns: Column<T>[];
  rows: T[] | undefined;
  rowKey: (row: T) => string;
  onRowClick?: (row: T) => void;
  loading?: boolean;
  error?: boolean;
  onRetry?: () => void;
}) {
  const { t } = useI18n();
  return (
    <Card className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-sm">
        <thead>
          <tr className="border-b border-line bg-surface-low text-start">
            {columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                className={cn(
                  'px-6 py-3.5 text-start text-label font-medium text-ink-2',
                  column.className,
                )}
              >
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows?.map((row) => (
            <tr
              key={rowKey(row)}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              className={cn(
                'border-b border-line last:border-0',
                onRowClick && 'cursor-pointer transition-colors duration-100 hover:bg-surface-low',
              )}
            >
              {columns.map((column) => (
                <td key={column.key} className={cn('px-6 py-4 align-middle', column.className)}>
                  {column.cell(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {loading && !rows?.length ? (
        <State>
          <Spinner /> {t('common.loading')}
        </State>
      ) : error ? (
        <State>
          <Icon name="alert" className="text-danger" /> {t('common.loadFailed')}
          {onRetry && (
            <Button variant="secondary" size="sm" onClick={onRetry}>
              {t('common.retry')}
            </Button>
          )}
        </State>
      ) : rows && rows.length === 0 ? (
        <State>{t('common.noResults')}</State>
      ) : null}
    </Card>
  );
}

function State({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-3 px-4 py-12 text-sm text-ink-3">
      {children}
    </div>
  );
}

export function Pagination({
  page,
  pageSize,
  total,
  onPage,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPage: (page: number) => void;
}) {
  const { t } = useI18n();
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <div className="mt-4 flex items-center justify-between gap-4 text-[13px] text-ink-2">
      <span>{t('common.total', { count: total })}</span>
      {pages > 1 && (
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            icon="chevronStart"
            disabled={page <= 1}
            onClick={() => onPage(page - 1)}
          >
            {t('common.previous')}
          </Button>
          <span>{t('common.pageOf', { page, pages })}</span>
          <Button variant="secondary" size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>
            {t('common.next')}
          </Button>
        </div>
      )}
    </div>
  );
}

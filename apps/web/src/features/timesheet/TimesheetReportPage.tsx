'use client';

import type { TimesheetReportRowDto } from '@hrms/shared';
import { useState } from 'react';
import {
  Button,
  Drawer,
  DrawerBody,
  PageHeader,
  SelectField,
  Table,
  TextField,
  cn,
  type Column,
} from '@/components/ui';
import { Spinner } from '@/components/icons';
import { useI18n } from '@/lib/i18n/provider';
import { can, useMe } from '@/lib/session';
import { useOrgUnits } from '../organization/api';
import {
  addDays,
  fmtHours,
  monthEnd,
  monthStart,
  todayIso,
  useEmployeeEntries,
  useProjects,
  useTimesheetReport,
  weekStart,
} from './api';

/** Logged hours against the target, per employee: a manager's team, or everyone for HR. */
export function TimesheetReportPage() {
  const { t } = useI18n();
  const { data: me } = useMe();
  const canSeeAll = can(me, 'timesheet.reports.view') || can(me, 'timesheet.settings.manage');
  const departments = useOrgUnits('departments', canSeeAll);
  const projects = useProjects();

  const today = todayIso();
  const [from, setFrom] = useState(monthStart(today));
  const [to, setTo] = useState(monthEnd(today));
  const [scope, setScope] = useState<'team' | 'all'>(canSeeAll ? 'all' : 'team');
  const [departmentId, setDepartmentId] = useState('');
  const [projectId, setProjectId] = useState('');
  const report = useTimesheetReport({
    from,
    to,
    scope,
    departmentId: departmentId || undefined,
    projectId: projectId || undefined,
  });
  const [open, setOpen] = useState<TimesheetReportRowDto | null>(null);

  const preset = (start: string, end: string) => {
    setFrom(start);
    setTo(end);
  };

  const columns: Column<TimesheetReportRowDto>[] = [
    {
      key: 'employee',
      header: t('leave.employee'),
      cell: (r) => (
        <div>
          <p className="font-medium">{r.employee.name}</p>
          <p className="text-xs text-ink-3">{r.employee.department ?? ''}</p>
        </div>
      ),
    },
    { key: 'logged', header: t('timesheet.logged'), cell: (r) => `${fmtHours(r.loggedHours)}h` },
    { key: 'target', header: t('timesheet.target'), cell: (r) => `${fmtHours(r.targetHours)}h` },
    {
      key: 'gap',
      header: t('timesheet.gap'),
      cell: (r) => (
        <span className={cn('font-medium tabular-nums', r.gapHours < 0 ? 'text-danger' : 'text-success')}>
          {r.gapHours > 0 ? '+' : ''}
          {fmtHours(r.gapHours)}h
        </span>
      ),
    },
    {
      key: 'missing',
      header: t('timesheet.missingDays'),
      cell: (r) => <span className={r.missingDays > 0 ? 'text-danger' : ''}>{r.missingDays}</span>,
    },
    {
      key: 'projects',
      header: t('timesheet.projects'),
      cell: (r) => (
        <span className="text-xs text-ink-2">
          {r.byProject
            .slice(0, 3)
            .map((p) => `${p.name} ${fmtHours(p.hours)}h`)
            .join(' · ')}
          {r.byProject.length > 3 && ' …'}
        </span>
      ),
    },
  ];

  const exportCsv = () => {
    const escape = (value: string | number) => `"${String(value).replaceAll('"', '""')}"`;
    const header = [
      t('leave.employee'),
      t('employees.department'),
      t('timesheet.workingDays'),
      t('timesheet.target'),
      t('timesheet.logged'),
      t('timesheet.gap'),
      t('timesheet.missingDays'),
      t('timesheet.projects'),
    ];
    const lines = [
      header.map(escape).join(','),
      ...(report.data ?? []).map((r) =>
        [
          r.employee.name,
          r.employee.department ?? '',
          r.workingDays,
          r.targetHours,
          r.loggedHours,
          r.gapHours,
          r.missingDays,
          r.byProject.map((p) => `${p.name}: ${p.hours}`).join('; '),
        ]
          .map(escape)
          .join(','),
      ),
    ];
    const blob = new Blob(['﻿' + lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `timesheet-${from}-${to}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  };

  return (
    <>
      <PageHeader
        title={t('timesheet.report')}
        description={t('timesheet.reportHint')}
        actions={
          <Button variant="secondary" icon="download" disabled={!report.data?.length} onClick={exportCsv}>
            {t('attendance.exportCsv')}
          </Button>
        }
      />
      <div className="mb-3 flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" onClick={() => preset(weekStart(today), addDays(weekStart(today), 6))}>
          {t('timesheet.thisWeek')}
        </Button>
        <Button size="sm" variant="secondary" onClick={() => preset(monthStart(today), monthEnd(today))}>
          {t('timesheet.thisMonth')}
        </Button>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => {
            const last = addDays(monthStart(today), -1);
            preset(monthStart(last), last);
          }}
        >
          {t('timesheet.lastMonth')}
        </Button>
      </div>
      <div className="mb-4 flex flex-col flex-wrap gap-3 sm:flex-row sm:items-end">
        <TextField label={t('leave.from')} type="date" value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} />
        <TextField label={t('leave.to')} type="date" value={to} onChange={(e) => e.target.value && setTo(e.target.value)} />
        {canSeeAll && (
          <>
            <SelectField
              label={t('leave.scope')}
              value={scope}
              onChange={(e) => setScope(e.target.value as 'team' | 'all')}
              options={[
                { value: 'team', label: t('leave.scopeTeam') },
                { value: 'all', label: t('leave.scopeAll') },
              ]}
            />
            <SelectField
              label={t('employees.department')}
              value={departmentId}
              onChange={(e) => setDepartmentId(e.target.value)}
              options={[
                { value: '', label: t('common.all') },
                ...(departments.data ?? []).map((d) => ({ value: d.id, label: d.name })),
              ]}
            />
          </>
        )}
        <SelectField
          label={t('timesheet.project')}
          value={projectId}
          onChange={(e) => setProjectId(e.target.value)}
          options={[
            { value: '', label: t('common.all') },
            ...(projects.data ?? []).map((p) => ({ value: p.id, label: p.name })),
          ]}
        />
      </div>
      <Table
        columns={columns}
        rows={report.data}
        rowKey={(r) => r.employee.id}
        onRowClick={setOpen}
        loading={report.isPending}
        error={report.isError}
        onRetry={() => report.refetch()}
      />

      <Drawer open={!!open} onClose={() => setOpen(null)} title={open?.employee.name ?? ''} description={`${from} → ${to}`}>
        {open && <EmployeeDetail row={open} from={from} to={to} />}
      </Drawer>
    </>
  );
}

function EmployeeDetail({ row, from, to }: { row: TimesheetReportRowDto; from: string; to: string }) {
  const { t } = useI18n();
  const entries = useEmployeeEntries(row.employee.id, from, to);
  const dates = [...new Set((entries.data ?? []).map((e) => e.date))];

  return (
    <DrawerBody>
      <div className="flex flex-col gap-5">
        <section className="grid grid-cols-2 gap-4">
          <Breakdown title={t('timesheet.projects')} items={row.byProject} />
          <Breakdown
            title={t('timesheet.activities')}
            items={row.byActivity.map((a) => ({ ...a, name: a.name ?? t('timesheet.noActivity') }))}
          />
        </section>
        <section>
          <h3 className="mb-2 text-sm font-semibold">{t('timesheet.entries')}</h3>
          {entries.isPending ? (
            <Spinner />
          ) : dates.length === 0 ? (
            <p className="text-sm text-ink-3">{t('common.noResults')}</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {dates.map((date) => (
                <li key={date}>
                  <p className="text-xs font-medium text-ink-3" dir="ltr">
                    {date}
                  </p>
                  {(entries.data ?? [])
                    .filter((e) => e.date === date)
                    .map((e) => (
                      <p key={e.id} className="text-sm">
                        <b className="tabular-nums">{fmtHours(e.hours)}h</b> {e.project.name}
                        {e.activity && <span className="text-ink-3"> · {e.activity.name}</span>}
                        {e.comment && <span className="block text-xs text-ink-3">{e.comment}</span>}
                      </p>
                    ))}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </DrawerBody>
  );
}

function Breakdown({ title, items }: { title: string; items: { name: string; hours: number }[] }) {
  const max = Math.max(1, ...items.map((i) => i.hours));
  return (
    <div>
      <h3 className="mb-2 text-sm font-semibold">{title}</h3>
      <ul className="flex flex-col gap-1.5">
        {items.map((item) => (
          <li key={item.name} className="text-xs">
            <div className="flex justify-between gap-2">
              <span className="truncate">{item.name}</span>
              <span className="tabular-nums">{fmtHours(item.hours)}h</span>
            </div>
            <div className="mt-0.5 h-1.5 rounded-full bg-surface-2">
              <div className="h-1.5 rounded-full bg-brand" style={{ width: `${(item.hours / max) * 100}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

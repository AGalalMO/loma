'use client';

import type { AttendanceSummaryRowDto } from '@hrms/shared';
import { useState } from 'react';
import { Button, PageHeader, SelectField, Table, TextField, type Column } from '@/components/ui';
import { useI18n } from '@/lib/i18n/provider';
import { can, useMe } from '@/lib/session';
import { useOrgUnits } from '../organization/api';
import { hours, thisMonth, useAttendanceSummary } from './api';

/** The month per employee: the figures payroll needs. */
export function AttendanceSummaryPage() {
  const { t } = useI18n();
  const { data: me } = useMe();
  const canSeeAll = can(me, 'attendance.records.view') || can(me, 'attendance.records.manage');
  const departments = useOrgUnits('departments', canSeeAll);
  const [month, setMonth] = useState(thisMonth());
  const [scope, setScope] = useState<'team' | 'all'>(canSeeAll ? 'all' : 'team');
  const [departmentId, setDepartmentId] = useState('');
  const rows = useAttendanceSummary({ month, scope, departmentId: departmentId || undefined });

  const fields: { key: keyof AttendanceSummaryRowDto; label: string; value: (r: AttendanceSummaryRowDto) => string | number }[] = [
    { key: 'workingDays', label: t('attendance.workingDays'), value: (r) => r.workingDays },
    { key: 'presentDays', label: t('attendance.presentDays'), value: (r) => r.presentDays },
    { key: 'absentDays', label: t('attendance.absentDays'), value: (r) => r.absentDays },
    { key: 'leaveDays', label: t('attendance.leaveDays'), value: (r) => r.leaveDays },
    { key: 'lateDays', label: t('attendance.lateDays'), value: (r) => r.lateDays },
    { key: 'lateMinutes', label: t('attendance.lateMinutes'), value: (r) => r.lateMinutes },
    { key: 'workedMinutes', label: t('attendance.workedHours'), value: (r) => hours(r.workedMinutes) },
  ];

  const columns: Column<AttendanceSummaryRowDto>[] = [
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
    ...fields.map((f) => ({
      key: f.key,
      header: f.label,
      cell: (r: AttendanceSummaryRowDto) => (
        <span className={f.key === 'absentDays' && r.absentDays > 0 ? 'font-medium text-danger' : ''}>{f.value(r)}</span>
      ),
    })),
  ];

  const exportCsv = () => {
    const escape = (value: string | number) => `"${String(value).replaceAll('"', '""')}"`;
    const lines = [
      [t('leave.employee'), t('employees.department'), ...fields.map((f) => f.label)].map(escape).join(','),
      ...(rows.data ?? []).map((r) =>
        [r.employee.name, r.employee.department ?? '', ...fields.map((f) => f.value(r))].map(escape).join(','),
      ),
    ];
    // A byte-order mark, so Excel reads Arabic names correctly.
    const blob = new Blob(['﻿' + lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `attendance-${month}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  };

  return (
    <>
      <PageHeader
        title={t('attendance.summary')}
        actions={
          <Button variant="secondary" icon="download" disabled={!rows.data?.length} onClick={exportCsv}>
            {t('attendance.exportCsv')}
          </Button>
        }
      />
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end">
        <TextField label={t('attendance.month')} type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />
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
      </div>
      <Table
        columns={columns}
        rows={rows.data}
        rowKey={(r) => r.employee.id}
        loading={rows.isPending}
        error={rows.isError}
        onRetry={() => rows.refetch()}
      />
    </>
  );
}

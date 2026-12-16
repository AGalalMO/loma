'use client';

import type { AttendanceDayRowDto } from '@hrms/shared';
import { useState } from 'react';
import {
  Badge,
  Button,
  Drawer,
  DrawerForm,
  ErrorNote,
  PageHeader,
  SelectField,
  Table,
  TextField,
  useToast,
  type Column,
} from '@/components/ui';
import { useErrorText } from '@/lib/errors';
import { useI18n } from '@/lib/i18n/provider';
import { can, useMe } from '@/lib/session';
import { useOrgUnits } from '../organization/api';
import { DAY_TONE, hours, timeIn, useAttendanceDay, useCompanyTimezone, useCorrectAttendance } from './api';

const today = () => new Date().toISOString().slice(0, 10);

/** Who came in on a day: a manager's team, or everyone for HR; HR corrects a day from here. */
export function DailyAttendancePage() {
  const { t } = useI18n();
  const { data: me } = useMe();
  const canSeeAll = can(me, 'attendance.records.view') || can(me, 'attendance.records.manage');
  const canCorrect = can(me, 'attendance.records.manage');
  const timezone = useCompanyTimezone().data;
  const departments = useOrgUnits('departments', canSeeAll);

  const [date, setDate] = useState(today());
  const [scope, setScope] = useState<'team' | 'all'>(canSeeAll ? 'all' : 'team');
  const [departmentId, setDepartmentId] = useState('');
  const rows = useAttendanceDay({ date, scope, departmentId: departmentId || undefined });
  const [editing, setEditing] = useState<AttendanceDayRowDto | null>(null);

  const columns: Column<AttendanceDayRowDto>[] = [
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
    {
      key: 'shift',
      header: t('attendance.shift'),
      cell: (r) => (r.shift ? <span dir="ltr">{`${r.shift.startTime}–${r.shift.endTime}`}</span> : '—'),
    },
    {
      key: 'status',
      header: t('attendance.status'),
      cell: (r) => <Badge tone={DAY_TONE[r.status]}>{t(`attendance.statuses.${r.status}`)}</Badge>,
    },
    { key: 'in', header: t('attendance.in'), cell: (r) => timeIn(r.record?.clockIn, timezone) || '—' },
    { key: 'out', header: t('attendance.out'), cell: (r) => timeIn(r.record?.clockOut, timezone) || '—' },
    { key: 'worked', header: t('attendance.worked'), cell: (r) => hours(r.record?.workedMinutes) },
    {
      key: 'late',
      header: t('attendance.late'),
      cell: (r) => (r.record && r.record.lateMinutes > 0 ? t('attendance.minutes', { count: r.record.lateMinutes }) : '—'),
    },
  ];

  return (
    <>
      <PageHeader title={t('attendance.daily')} />
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end">
        <TextField label={t('attendance.date')} type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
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
        onRowClick={canCorrect ? setEditing : undefined}
        loading={rows.isPending}
        error={rows.isError}
        onRetry={() => rows.refetch()}
      />

      {canCorrect && (
        <Drawer
          open={!!editing}
          onClose={() => setEditing(null)}
          title={t('attendance.correct')}
          description={editing ? `${editing.employee.name} · ${date}` : undefined}
        >
          {editing && (
            <CorrectForm
              key={editing.employee.id + date}
              row={editing}
              date={date}
              timezone={timezone}
              onClose={() => setEditing(null)}
            />
          )}
        </Drawer>
      )}
    </>
  );
}

function CorrectForm({
  row,
  date,
  timezone,
  onClose,
}: {
  row: AttendanceDayRowDto;
  date: string;
  timezone: string | undefined;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const errorText = useErrorText();
  const correct = useCorrectAttendance();
  const [clockIn, setClockIn] = useState(timeIn(row.record?.clockIn, timezone));
  const [clockOut, setClockOut] = useState(timeIn(row.record?.clockOut, timezone));
  const [note, setNote] = useState(row.record?.note ?? '');
  const [error, setError] = useState<string | null>(null);

  const save = async (values: { clockIn: string; clockOut: string }) => {
    setError(null);
    try {
      await correct.mutateAsync({ employeeId: row.employee.id, date, ...values, note });
      toast(t('common.saved'));
      onClose();
    } catch (caught) {
      setError(errorText(caught));
    }
  };

  return (
    <DrawerForm
      onSubmit={(event) => {
        event.preventDefault();
        void save({ clockIn, clockOut });
      }}
      footer={
        <>
          {row.record && (
            <Button variant="danger" icon="trash" className="me-auto" onClick={() => save({ clockIn: '', clockOut: '' })}>
              {t('attendance.clear')}
            </Button>
          )}
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" loading={correct.isPending}>
            {t('common.save')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <ErrorNote error={error} />
        <p className="text-sm text-ink-3">{t('attendance.timezoneHint', { timezone: timezone ?? '' })}</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label={t('attendance.in')} type="time" required value={clockIn} onChange={(e) => setClockIn(e.target.value)} />
          <TextField label={t('attendance.out')} type="time" value={clockOut} onChange={(e) => setClockOut(e.target.value)} />
        </div>
        <TextField label={t('leave.note')} value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
    </DrawerForm>
  );
}

'use client';

import type { AttendanceRecordDto } from '@hrms/shared';
import { useState } from 'react';
import { Badge, Button, Card, PageHeader, Table, TextField, useToast, type Column } from '@/components/ui';
import { Spinner } from '@/components/icons';
import { useErrorText } from '@/lib/errors';
import { useI18n } from '@/lib/i18n/provider';
import { hours, thisMonth, timeIn, useClock, useMyAttendance } from './api';

export function MyAttendancePage() {
  const { t } = useI18n();
  const toast = useToast();
  const errorText = useErrorText();
  const [month, setMonth] = useState(thisMonth());
  const mine = useMyAttendance(month);
  const clock = useClock();

  if (mine.isPending) {
    return (
      <div className="flex justify-center p-10">
        <Spinner />
      </div>
    );
  }
  if (mine.isError) return <p className="text-sm text-danger">{t('common.loadFailed')}</p>;
  const { employee, shift, current, records, timezone } = mine.data;

  const onClock = async (action: 'in' | 'out') => {
    try {
      await clock.mutateAsync({ action });
      toast(t(action === 'in' ? 'attendance.clockedIn' : 'attendance.clockedOut'));
    } catch (caught) {
      toast(errorText(caught));
    }
  };

  const columns: Column<AttendanceRecordDto>[] = [
    { key: 'date', header: t('attendance.date'), cell: (r) => <span dir="ltr">{r.date}</span> },
    { key: 'in', header: t('attendance.in'), cell: (r) => timeIn(r.clockIn, timezone) },
    { key: 'out', header: t('attendance.out'), cell: (r) => timeIn(r.clockOut, timezone) || '—' },
    { key: 'worked', header: t('attendance.worked'), cell: (r) => hours(r.workedMinutes) },
    {
      key: 'late',
      header: t('attendance.late'),
      cell: (r) =>
        r.lateMinutes > 0 ? <Badge tone="warning">{t('attendance.minutes', { count: r.lateMinutes })}</Badge> : '—',
    },
    {
      key: 'note',
      header: '',
      cell: (r) => (
        <span className="text-xs text-ink-3">
          {r.source === 'manual' && t('attendance.corrected')} {r.note}
        </span>
      ),
    },
  ];

  return (
    <>
      <PageHeader title={t('attendance.myAttendance')} />
      {!employee ? (
        <Card className="p-6 text-sm text-ink-2">{t('employees.noFile')}</Card>
      ) : (
        <>
          <Card className="mb-6 flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm text-ink-3">
                {shift
                  ? t('attendance.shiftLine', { name: shift.name, start: shift.startTime, end: shift.endTime })
                  : t('attendance.noShift')}
              </p>
              <p className="mt-1 text-lg font-semibold">
                {!current
                  ? t('attendance.notClockedIn')
                  : current.clockOut
                    ? t('attendance.doneToday', { worked: hours(current.workedMinutes) })
                    : t('attendance.clockedInAt', { time: timeIn(current.clockIn, timezone) })}
              </p>
              {current && current.lateMinutes > 0 && (
                <p className="text-sm text-warning">{t('attendance.lateBy', { count: current.lateMinutes })}</p>
              )}
            </div>
            {!current ? (
              <Button icon="check" loading={clock.isPending} onClick={() => onClock('in')}>
                {t('attendance.clockIn')}
              </Button>
            ) : (
              !current.clockOut && (
                <Button variant="secondary" icon="logout" loading={clock.isPending} onClick={() => onClock('out')}>
                  {t('attendance.clockOut')}
                </Button>
              )
            )}
          </Card>
          <div className="mb-3 flex items-end justify-between gap-3">
            <h2 className="font-semibold">{t('attendance.history')}</h2>
            <TextField
              label={t('attendance.month')}
              type="month"
              value={month}
              onChange={(e) => e.target.value && setMonth(e.target.value)}
            />
          </div>
          <Table columns={columns} rows={records} rowKey={(r) => r.id} />
        </>
      )}
    </>
  );
}

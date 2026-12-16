'use client';

import type { MyTimesheetDto, TimesheetEntryDto } from '@hrms/shared';
import { useState, type FormEvent } from 'react';
import {
  Button,
  Card,
  StatCard,
  Drawer,
  DrawerForm,
  ErrorNote,
  IconButton,
  PageHeader,
  SelectField,
  TextField,
  cn,
  useToast,
} from '@/components/ui';
import { Spinner } from '@/components/icons';
import { useErrorText } from '@/lib/errors';
import { useI18n } from '@/lib/i18n/provider';
import { addDays, fmtHours, todayIso, useMyTimesheet, useNamed, useSaveDay, weekStart } from './api';

/** The week, a day per line: what was logged against the day's target. A day opens in the drawer. */
export function MyTimesheetPage() {
  const { t, locale } = useI18n();
  const [from, setFrom] = useState(weekStart(todayIso()));
  const to = addDays(from, 6);
  const sheet = useMyTimesheet(from, to);
  const [openDay, setOpenDay] = useState<string | null>(null);
  const today = todayIso();

  const dayName = (date: string) =>
    new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-GB', {
      weekday: 'long',
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    }).format(new Date(`${date}T00:00:00Z`));

  return (
    <>
      <PageHeader
        title={t('timesheet.myTimesheet')}
        actions={
          <div className="flex items-center gap-1">
            <IconButton icon="chevronStart" label={t('common.previous')} onClick={() => setFrom(addDays(from, -7))} />
            <span className="px-2 text-sm tabular-nums" dir="ltr">
              {from} → {to}
            </span>
            <IconButton icon="chevronEnd" label={t('common.next')} onClick={() => setFrom(addDays(from, 7))} />
            <Button size="sm" variant="secondary" onClick={() => setFrom(weekStart(todayIso()))}>
              {t('timesheet.thisWeek')}
            </Button>
          </div>
        }
      />
      {sheet.isPending ? (
        <div className="flex justify-center p-10">
          <Spinner />
        </div>
      ) : sheet.isError ? (
        <p className="text-sm text-danger">{t('common.loadFailed')}</p>
      ) : !sheet.data.employee ? (
        <Card className="p-6 text-sm text-ink-2">{t('employees.noFile')}</Card>
      ) : (
        <Week sheet={sheet.data} from={from} today={today} dayName={dayName} onOpen={setOpenDay} />
      )}

      <Drawer
        open={!!openDay}
        onClose={() => setOpenDay(null)}
        title={openDay ? dayName(openDay) : ''}
        description={t('timesheet.dayHint')}
      >
        {openDay && sheet.data && (
          <DayForm
            key={openDay}
            date={openDay}
            sheet={sheet.data}
            entries={sheet.data.entries.filter((e) => e.date === openDay)}
            onClose={() => setOpenDay(null)}
          />
        )}
      </Drawer>
    </>
  );
}

function Week({
  sheet,
  from,
  today,
  dayName,
  onOpen,
}: {
  sheet: MyTimesheetDto;
  from: string;
  today: string;
  dayName: (date: string) => string;
  onOpen: (date: string) => void;
}) {
  const { t } = useI18n();
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i));
  const working = new Set(sheet.workingDates);
  const total = sheet.entries.reduce((sum, e) => sum + e.hours, 0);
  const target = days.filter((d) => working.has(d) && d <= today).length * sheet.dailyHours;

  return (
    <>
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <StatCard label={t('timesheet.logged')} value={`${fmtHours(total)}h`} />
        <StatCard label={t('timesheet.target')} value={`${fmtHours(target)}h`} />
        <StatCard
          label={t('timesheet.gap')}
          tone={total < target ? 'danger' : 'success'}
          value={`${fmtHours(total - target)}h`}
        />
      </div>
      <Card>
        <ul className="divide-y divide-line">
          {days.map((date) => {
            const entries = sheet.entries.filter((e) => e.date === date);
            const hours = entries.reduce((sum, e) => sum + e.hours, 0);
            const expects = working.has(date);
            const future = date > today;
            const short = expects && !future && hours < sheet.dailyHours;
            return (
              <li key={date}>
                <button
                  type="button"
                  disabled={future}
                  onClick={() => onOpen(date)}
                  className="flex w-full flex-col gap-2 px-4 py-3 text-start enabled:hover:bg-surface-low disabled:opacity-50 sm:flex-row sm:items-center"
                >
                  <span className={cn('w-44 shrink-0 font-medium', date === today && 'text-brand')}>
                    {dayName(date)}
                  </span>
                  <span className="flex flex-1 flex-wrap gap-1">
                    {entries.length === 0 ? (
                      <span className="text-sm text-ink-3">{expects ? (future ? '' : t('timesheet.nothing')) : t('timesheet.dayOff')}</span>
                    ) : (
                      entries.map((e) => <EntryChip key={e.id} entry={e} />)
                    )}
                  </span>
                  <span className={cn('text-sm tabular-nums', short ? 'text-danger' : 'text-ink-2')}>
                    {fmtHours(hours)}
                    {expects && ` / ${sheet.dailyHours}`}h
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </Card>
    </>
  );
}

function EntryChip({ entry }: { entry: TimesheetEntryDto }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-line px-2 py-0.5 text-xs">
      <span className="size-2 rounded-full" style={{ background: entry.project.color ?? 'var(--color-ink-3)' }} />
      {entry.project.name}
      {entry.activity && <span className="text-ink-3">· {entry.activity.name}</span>}
      <b className="tabular-nums">{fmtHours(entry.hours)}h</b>
    </span>
  );
}

interface Row {
  key: number;
  projectId: string;
  activityId: string;
  hours: string;
  comment: string;
}

function DayForm({
  date,
  sheet,
  entries,
  onClose,
}: {
  date: string;
  sheet: MyTimesheetDto;
  entries: TimesheetEntryDto[];
  onClose: () => void;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const errorText = useErrorText();
  const activities = useNamed('activities');
  const save = useSaveDay();
  const [error, setError] = useState<string | null>(null);
  const [nextKey, setNextKey] = useState(entries.length + 1);
  const [rows, setRows] = useState<Row[]>(() =>
    entries.length
      ? entries.map((e, i) => ({
          key: i,
          projectId: e.project.id,
          activityId: e.activity?.id ?? '',
          hours: String(e.hours),
          comment: e.comment ?? '',
        }))
      : [{ key: 0, projectId: '', activityId: '', hours: String(sheet.dailyHours), comment: '' }],
  );

  // Projects already logged on this day stay selectable, even if closed since.
  const projectOptions = [
    { value: '', label: '—' },
    ...sheet.projects.map((p) => ({ value: p.id, label: p.name })),
    ...entries
      .filter((e) => !sheet.projects.some((p) => p.id === e.project.id))
      .map((e) => ({ value: e.project.id, label: e.project.name })),
  ];
  const activityOptions = [
    { value: '', label: '—' },
    ...(activities.data ?? []).filter((a) => a.isActive).map((a) => ({ value: a.id, label: a.name })),
  ];
  const total = rows.reduce((sum, r) => sum + (Number(r.hours) || 0), 0);
  const update = (key: number, patch: Partial<Row>) =>
    setRows(rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    const filled = rows.filter((r) => r.projectId || Number(r.hours));
    if (filled.some((r) => !r.projectId || !(Number(r.hours) > 0))) {
      setError(t('timesheet.rowIncomplete'));
      return;
    }
    try {
      await save.mutateAsync({
        date,
        entries: filled.map((r) => ({
          projectId: r.projectId,
          activityId: r.activityId,
          hours: Number(r.hours),
          comment: r.comment,
        })),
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
          <span className="me-auto self-center text-sm tabular-nums">
            {t('timesheet.total')}: <b>{fmtHours(total)}h</b>
          </span>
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
        {rows.map((row) => (
          <div key={row.key} className="rounded-xl border border-line p-3">
            <div className="grid gap-3 sm:grid-cols-[1fr_1fr_6rem_auto] sm:items-end">
              <SelectField
                label={t('timesheet.project')}
                value={row.projectId}
                options={projectOptions}
                onChange={(e) => update(row.key, { projectId: e.target.value })}
              />
              <SelectField
                label={t('timesheet.activity')}
                value={row.activityId}
                options={activityOptions}
                onChange={(e) => update(row.key, { activityId: e.target.value })}
              />
              <TextField
                label={t('timesheet.hours')}
                type="number"
                step="0.25"
                min="0"
                max="24"
                value={row.hours}
                onChange={(e) => update(row.key, { hours: e.target.value })}
              />
              <IconButton
                icon="trash"
                label={t('common.delete')}
                onClick={() => setRows(rows.filter((r) => r.key !== row.key))}
              />
            </div>
            <TextField
              label={t('timesheet.comment')}
              containerClassName="mt-3"
              value={row.comment}
              onChange={(e) => update(row.key, { comment: e.target.value })}
            />
          </div>
        ))}
        <Button
          variant="secondary"
          icon="plus"
          onClick={() => {
            setRows([...rows, { key: nextKey, projectId: '', activityId: '', hours: '', comment: '' }]);
            setNextKey(nextKey + 1);
          }}
        >
          {t('timesheet.addRow')}
        </Button>
        {sheet.projects.length === 0 && <p className="text-sm text-warning">{t('timesheet.noProjects')}</p>}
      </div>
    </DrawerForm>
  );
}

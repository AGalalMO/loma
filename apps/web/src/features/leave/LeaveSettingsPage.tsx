'use client';

import { holidaySchema, leaveTypeSchema, type LeaveTypeDto } from '@hrms/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import {
  Badge,
  Button,
  Card,
  Checkbox,
  Drawer,
  DrawerForm,
  ErrorNote,
  IconButton,
  PageHeader,
  TextField,
  useToast,
} from '@/components/ui';
import { Spinner } from '@/components/icons';
import { useErrorText } from '@/lib/errors';
import { useI18n } from '@/lib/i18n/provider';
import { useCreateHoliday, useDeleteHoliday, useHolidays, useLeaveTypes, useSaveLeaveType } from './api';

export function LeaveSettingsPage() {
  const { t } = useI18n();
  return (
    <>
      <PageHeader title={t('leave.settings')} />
      <div className="grid gap-6 lg:grid-cols-2">
        <LeaveTypes />
        <Holidays />
      </div>
    </>
  );
}

function CardHeader({ title, onAdd }: { title: string; onAdd: () => void }) {
  const { t } = useI18n();
  return (
    <div className="flex items-center justify-between border-b border-line px-4 py-3">
      <h2 className="font-semibold">{title}</h2>
      <Button size="sm" variant="secondary" icon="plus" onClick={onAdd}>
        {t('common.create')}
      </Button>
    </div>
  );
}

function LeaveTypes() {
  const { t } = useI18n();
  const types = useLeaveTypes();
  const [editing, setEditing] = useState<LeaveTypeDto | null | undefined>(undefined);

  return (
    <Card>
      <CardHeader title={t('leave.types')} onAdd={() => setEditing(null)} />
      {types.isPending ? (
        <div className="flex justify-center p-6">
          <Spinner />
        </div>
      ) : (
        <ul className="divide-y divide-line">
          {(types.data ?? []).map((type) => (
            <li key={type.id}>
              <button
                type="button"
                onClick={() => setEditing(type)}
                className="flex w-full items-center justify-between gap-2 px-4 py-3 text-start hover:bg-surface-low"
              >
                <span className={type.isActive ? '' : 'text-ink-3 line-through'}>{type.name}</span>
                <span className="flex gap-1">
                  {type.requiresDocument && <Badge>{t('leave.documentBadge')}</Badge>}
                  {!type.paid && <Badge tone="warning">{t('leave.unpaid')}</Badge>}
                  <Badge>{t('leave.perYear', { days: type.daysPerYear })}</Badge>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <Drawer open={editing !== undefined} onClose={() => setEditing(undefined)} title={t('leave.types')}>
        {editing !== undefined && (
          <LeaveTypeForm key={editing?.id ?? 'new'} type={editing} onClose={() => setEditing(undefined)} />
        )}
      </Drawer>
    </Card>
  );
}

function LeaveTypeForm({ type, onClose }: { type: LeaveTypeDto | null; onClose: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const errorText = useErrorText();
  const save = useSaveLeaveType();
  const [error, setError] = useState<string | null>(null);
  const form = useForm({
    resolver: zodResolver(leaveTypeSchema),
    defaultValues: {
      name: type?.name ?? '',
      daysPerYear: type?.daysPerYear ?? 21,
      paid: type?.paid ?? true,
      requiresDocument: type?.requiresDocument ?? false,
      isActive: type?.isActive ?? true,
    },
  });

  const onSubmit = form.handleSubmit(async (values) => {
    setError(null);
    try {
      await save.mutateAsync({ id: type?.id, input: type ? { ...values, version: type.version } : values });
      toast(t('common.saved'));
      onClose();
    } catch (caught) {
      setError(errorText(caught));
    }
  });

  return (
    <DrawerForm
      onSubmit={onSubmit}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" loading={form.formState.isSubmitting}>
            {type ? t('common.save') : t('common.create')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <ErrorNote error={error} />
        <TextField
          label={t('organization.name')}
          required
          autoFocus
          error={form.formState.errors.name && t('common.required')}
          {...form.register('name')}
        />
        <TextField
          label={t('leave.daysPerYear')}
          type="number"
          step="0.5"
          min="0"
          required
          error={form.formState.errors.daysPerYear && t('common.required')}
          {...form.register('daysPerYear', { valueAsNumber: true })}
        />
        <Controller
          control={form.control}
          name="paid"
          render={({ field }) => (
            <Checkbox label={t('leave.paid')} checked={field.value} onChange={(e) => field.onChange(e.target.checked)} />
          )}
        />
        <Controller
          control={form.control}
          name="requiresDocument"
          render={({ field }) => (
            <Checkbox
              label={t('leave.requiresDocument')}
              description={t('leave.requiresDocumentHint')}
              checked={!!field.value}
              onChange={(e) => field.onChange(e.target.checked)}
            />
          )}
        />
        <Controller
          control={form.control}
          name="isActive"
          render={({ field }) => (
            <Checkbox
              label={t('common.active')}
              checked={!!field.value}
              onChange={(e) => field.onChange(e.target.checked)}
            />
          )}
        />
      </div>
    </DrawerForm>
  );
}

function Holidays() {
  const { t } = useI18n();
  const toast = useToast();
  const errorText = useErrorText();
  const [year, setYear] = useState(new Date().getFullYear());
  const holidays = useHolidays(year);
  const remove = useDeleteHoliday();
  const [adding, setAdding] = useState(false);

  return (
    <Card>
      <CardHeader title={t('leave.holidays')} onAdd={() => setAdding(true)} />
      <div className="flex items-center justify-center gap-3 border-b border-line py-2">
        <IconButton icon="chevronStart" label={t('common.previous')} onClick={() => setYear(year - 1)} />
        <span className="font-medium tabular-nums">{year}</span>
        <IconButton icon="chevronEnd" label={t('common.next')} onClick={() => setYear(year + 1)} />
      </div>
      {holidays.isPending ? (
        <div className="flex justify-center p-6">
          <Spinner />
        </div>
      ) : holidays.data?.length === 0 ? (
        <p className="p-4 text-sm text-ink-3">{t('common.noResults')}</p>
      ) : (
        <ul className="divide-y divide-line">
          {(holidays.data ?? []).map((h) => (
            <li key={h.id} className="flex items-center justify-between gap-2 px-4 py-2">
              <span>
                <span className="me-3 text-sm text-ink-3 tabular-nums" dir="ltr">
                  {h.date}
                </span>
                {h.name}
              </span>
              <IconButton
                icon="trash"
                label={t('common.delete')}
                onClick={async () => {
                  try {
                    await remove.mutateAsync(h.id);
                    toast(t('common.deleted'));
                  } catch (caught) {
                    toast(errorText(caught));
                  }
                }}
              />
            </li>
          ))}
        </ul>
      )}
      <Drawer open={adding} onClose={() => setAdding(false)} title={t('leave.holidays')}>
        {adding && <HolidayForm onClose={() => setAdding(false)} />}
      </Drawer>
    </Card>
  );
}

function HolidayForm({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const errorText = useErrorText();
  const create = useCreateHoliday();
  const [error, setError] = useState<string | null>(null);
  const form = useForm({ resolver: zodResolver(holidaySchema), defaultValues: { date: '', name: '' } });

  const onSubmit = form.handleSubmit(async (values) => {
    setError(null);
    try {
      await create.mutateAsync(values);
      toast(t('common.saved'));
      onClose();
    } catch (caught) {
      setError(errorText(caught));
    }
  });

  return (
    <DrawerForm
      onSubmit={onSubmit}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" loading={form.formState.isSubmitting}>
            {t('common.create')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <ErrorNote error={error} />
        <TextField
          label={t('leave.date')}
          type="date"
          required
          error={form.formState.errors.date && t('common.required')}
          {...form.register('date')}
        />
        <TextField
          label={t('organization.name')}
          required
          error={form.formState.errors.name && t('common.required')}
          {...form.register('name')}
        />
      </div>
    </DrawerForm>
  );
}

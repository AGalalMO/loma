'use client';

import { shiftSchema, type ShiftDto } from '@hrms/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import {
  Badge,
  Button,
  Card,
  Checkbox,
  ConfirmDialog,
  Drawer,
  DrawerForm,
  ErrorNote,
  PageHeader,
  SearchInput,
  TextField,
  useToast,
} from '@/components/ui';
import { Spinner } from '@/components/icons';
import { useErrorText } from '@/lib/errors';
import { useI18n } from '@/lib/i18n/provider';
import { useEmployees } from '../employees/api';
import { useDeleteShift, useSaveShift, useShifts } from './api';

export function ShiftsPage() {
  const { t } = useI18n();
  const shifts = useShifts();
  const [editing, setEditing] = useState<ShiftDto | null | undefined>(undefined);

  return (
    <>
      <PageHeader
        title={t('attendance.shifts')}
        description={t('attendance.shiftsHint')}
        actions={
          <Button icon="plus" onClick={() => setEditing(null)}>
            {t('attendance.addShift')}
          </Button>
        }
      />
      <Card>
        {shifts.isPending ? (
          <div className="flex justify-center p-6">
            <Spinner />
          </div>
        ) : shifts.data?.length === 0 ? (
          <p className="p-4 text-sm text-ink-3">{t('common.noResults')}</p>
        ) : (
          <ul className="divide-y divide-line">
            {(shifts.data ?? []).map((shift) => (
              <li key={shift.id}>
                <button
                  type="button"
                  onClick={() => setEditing(shift)}
                  className="flex w-full items-center justify-between gap-2 px-4 py-3 text-start hover:bg-surface-low"
                >
                  <span>
                    <span className="font-medium">{shift.name}</span>{' '}
                    <span className="text-sm text-ink-3" dir="ltr">
                      {shift.startTime}–{shift.endTime}
                    </span>
                  </span>
                  <span className="flex gap-1">
                    {shift.isDefault && <Badge tone="brand">{t('attendance.default')}</Badge>}
                    <Badge>{t('organization.employeeCount', { count: shift.employeeIds.length })}</Badge>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Drawer open={editing !== undefined} onClose={() => setEditing(undefined)} title={t('attendance.shift')}>
        {editing !== undefined && (
          <ShiftForm key={editing?.id ?? 'new'} shift={editing} onClose={() => setEditing(undefined)} />
        )}
      </Drawer>
    </>
  );
}

function ShiftForm({ shift, onClose }: { shift: ShiftDto | null; onClose: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const errorText = useErrorText();
  const save = useSaveShift();
  const remove = useDeleteShift();
  const [search, setSearch] = useState('');
  const employees = useEmployees({ q: search.trim() || undefined, page: 1, pageSize: 100 });
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  const form = useForm({
    resolver: zodResolver(shiftSchema),
    defaultValues: {
      name: shift?.name ?? '',
      startTime: shift?.startTime ?? '09:00',
      endTime: shift?.endTime ?? '17:00',
      graceMinutes: shift?.graceMinutes ?? 15,
      isDefault: shift?.isDefault ?? false,
      employeeIds: shift?.employeeIds ?? [],
    },
  });

  const onSubmit = form.handleSubmit(async (values) => {
    setError(null);
    try {
      await save.mutateAsync({ id: shift?.id, input: shift ? { ...values, version: shift.version } : values });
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
          {shift && (
            <Button variant="danger" icon="trash" className="me-auto" onClick={() => setConfirming(true)}>
              {t('common.delete')}
            </Button>
          )}
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" loading={form.formState.isSubmitting}>
            {shift ? t('common.save') : t('common.create')}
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
        <div className="grid gap-4 sm:grid-cols-3">
          <TextField label={t('attendance.start')} type="time" required {...form.register('startTime')} />
          <TextField label={t('attendance.end')} type="time" required {...form.register('endTime')} />
          <TextField
            label={t('attendance.grace')}
            type="number"
            min="0"
            {...form.register('graceMinutes', { valueAsNumber: true })}
          />
        </div>
        <Controller
          control={form.control}
          name="isDefault"
          render={({ field }) => (
            <Checkbox
              label={t('attendance.default')}
              description={t('attendance.defaultHint')}
              checked={!!field.value}
              onChange={(e) => field.onChange(e.target.checked)}
            />
          )}
        />
        <fieldset>
          <legend className="mb-2 text-sm font-medium">{t('attendance.assigned')}</legend>
          <SearchInput
            value={search}
            placeholder={t('employees.searchPlaceholder')}
            aria-label={t('common.search')}
            onChange={(e) => setSearch(e.target.value)}
          />
          <Controller
            control={form.control}
            name="employeeIds"
            render={({ field }) => {
              const selected = new Set(field.value ?? []);
              return (
                <div className="mt-2 flex max-h-72 flex-col overflow-y-auto">
                  {(employees.data?.items ?? []).map((e) => (
                    <Checkbox
                      key={e.id}
                      label={e.fullName}
                      description={e.department?.name}
                      checked={selected.has(e.id)}
                      onChange={(event) => {
                        const next = new Set(selected);
                        if (event.target.checked) next.add(e.id);
                        else next.delete(e.id);
                        field.onChange([...next]);
                      }}
                    />
                  ))}
                </div>
              );
            }}
          />
        </fieldset>
      </div>
      <ConfirmDialog
        open={confirming}
        danger
        title={t('organization.deleteTitle')}
        body={t('organization.deleteBody', { name: shift?.name ?? '' })}
        confirmLabel={t('common.delete')}
        loading={remove.isPending}
        onConfirm={async () => {
          try {
            await remove.mutateAsync(shift!.id);
            toast(t('common.deleted'));
            onClose();
          } catch (caught) {
            setConfirming(false);
            setError(errorText(caught));
          }
        }}
        onClose={() => setConfirming(false)}
      />
    </DrawerForm>
  );
}

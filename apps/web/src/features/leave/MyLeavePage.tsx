'use client';

import { countLeaveDays, leaveRequestSchema, type LeaveRequestDto } from '@hrms/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import {
  Badge,
  Button,
  Card,
  StatCard,
  ConfirmDialog,
  Drawer,
  DrawerForm,
  ErrorNote,
  PageHeader,
  SelectField,
  Table,
  TextAreaField,
  TextField,
  useToast,
  type Column,
} from '@/components/ui';
import { Spinner } from '@/components/icons';
import { useErrorText } from '@/lib/errors';
import { useI18n } from '@/lib/i18n/provider';
import {
  ACCEPTED_FILES,
  MAX_FILE_BYTES,
  STATUS_TONE,
  uploadAttachment,
  useCancelLeave,
  useHolidays,
  useLeaveTypes,
  useMyLeave,
  useRequestLeave,
} from './api';
import { Attachments } from './Attachments';

const today = () => new Date().toISOString().slice(0, 10);

export function MyLeavePage() {
  const { t } = useI18n();
  const toast = useToast();
  const errorText = useErrorText();
  const mine = useMyLeave();
  const cancel = useCancelLeave();
  const [requesting, setRequesting] = useState(false);
  const [cancelling, setCancelling] = useState<LeaveRequestDto | null>(null);

  const columns: Column<LeaveRequestDto>[] = [
    { key: 'type', header: t('leave.type'), cell: (r) => r.leaveType.name },
    {
      key: 'dates',
      header: t('leave.dates'),
      cell: (r) => (
        <span dir="ltr">{r.startDate === r.endDate ? r.startDate : `${r.startDate} → ${r.endDate}`}</span>
      ),
    },
    { key: 'days', header: t('leave.days'), cell: (r) => r.days },
    {
      key: 'status',
      header: t('leave.status'),
      cell: (r) => (
        <div>
          <Badge tone={STATUS_TONE[r.status]}>{t(`leave.statuses.${r.status}`)}</Badge>
          {r.decisionNote && <p className="mt-1 text-xs text-ink-3">{r.decisionNote}</p>}
        </div>
      ),
    },
    {
      key: 'documents',
      header: t('leave.documents'),
      cell: (r) => <Attachments request={r} editable />,
    },
    {
      key: 'actions',
      header: '',
      cell: (r) =>
        (r.status === 'pending' || (r.status === 'approved' && r.startDate > today())) && (
          <Button size="sm" variant="ghost" onClick={() => setCancelling(r)}>
            {t('leave.cancelRequest')}
          </Button>
        ),
    },
  ];

  if (mine.isPending) {
    return (
      <div className="flex justify-center p-10">
        <Spinner />
      </div>
    );
  }
  if (mine.isError) return <p className="text-sm text-danger">{t('common.loadFailed')}</p>;
  const { employee, balances, requests, weekendDays } = mine.data;

  return (
    <>
      <PageHeader
        title={t('leave.myLeave')}
        actions={
          employee && (
            <Button icon="plus" onClick={() => setRequesting(true)}>
              {t('leave.request')}
            </Button>
          )
        }
      />
      {!employee ? (
        <Card className="p-6 text-sm text-ink-2">{t('employees.noFile')}</Card>
      ) : (
        <>
          <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {balances.map((b) => (
              <StatCard
                key={b.leaveType.id}
                label={b.leaveType.name}
                tone="brand"
                value={
                  <>
                    {b.remaining}
                    <span className="text-sm font-normal text-ink-3"> / {b.entitled}</span>
                  </>
                }
                note={t('leave.balanceLine', { taken: b.taken, pending: b.pending })}
              />
            ))}
          </div>
          <Table columns={columns} rows={requests} rowKey={(r) => r.id} />
        </>
      )}

      <Drawer open={requesting} onClose={() => setRequesting(false)} title={t('leave.request')}>
        {requesting && <RequestForm weekendDays={weekendDays} onClose={() => setRequesting(false)} />}
      </Drawer>
      <ConfirmDialog
        open={!!cancelling}
        danger
        title={t('leave.cancelTitle')}
        body={t('leave.cancelBody')}
        confirmLabel={t('leave.cancelRequest')}
        loading={cancel.isPending}
        onConfirm={async () => {
          try {
            await cancel.mutateAsync(cancelling!.id);
            toast(t('common.saved'));
          } catch (caught) {
            toast(errorText(caught));
          }
          setCancelling(null);
        }}
        onClose={() => setCancelling(null)}
      />
    </>
  );
}

function RequestForm({ weekendDays, onClose }: { weekendDays: number[]; onClose: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const errorText = useErrorText();
  const types = useLeaveTypes();
  const request = useRequestLeave();
  const [error, setError] = useState<string | null>(null);

  const form = useForm({
    resolver: zodResolver(leaveRequestSchema),
    defaultValues: { leaveTypeId: '', startDate: today(), endDate: today(), reason: '' },
  });
  const [startDate, endDate, leaveTypeId] = useWatch({
    control: form.control,
    name: ['startDate', 'endDate', 'leaveTypeId'],
  });
  const needsDocument = !!types.data?.find((x) => x.id === leaveTypeId)?.requiresDocument;
  const [files, setFiles] = useState<File[]>([]);
  const holidays = useHolidays(Number(startDate?.slice(0, 4)) || new Date().getFullYear());
  const days =
    startDate && endDate && endDate >= startDate
      ? countLeaveDays(startDate, endDate, weekendDays, (holidays.data ?? []).map((h) => h.date))
      : 0;

  const onSubmit = form.handleSubmit(async (values) => {
    setError(null);
    if (needsDocument && files.length === 0) {
      setError(t('leave.documentRequired'));
      return;
    }
    if (files.some((file) => file.size > MAX_FILE_BYTES)) {
      setError(t('leave.fileTooBig'));
      return;
    }
    try {
      const created = await request.mutateAsync(values);
      // The request exists once created; a failed upload can be retried from the list.
      for (const file of files) await uploadAttachment(created.id, file);
      toast(t('leave.requested'));
      onClose();
    } catch (caught) {
      setError(errorText(caught));
    }
  });
  const { errors, isSubmitting } = form.formState;

  return (
    <DrawerForm
      onSubmit={onSubmit}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" loading={isSubmitting}>
            {t('leave.submit')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <ErrorNote error={error} />
        <SelectField
          label={t('leave.type')}
          required
          error={errors.leaveTypeId && t('common.required')}
          options={[
            { value: '', label: '—' },
            ...(types.data ?? []).filter((x) => x.isActive).map((x) => ({ value: x.id, label: x.name })),
          ]}
          {...form.register('leaveTypeId')}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label={t('leave.from')} type="date" required {...form.register('startDate')} />
          <TextField
            label={t('leave.to')}
            type="date"
            required
            error={errors.endDate?.message}
            {...form.register('endDate')}
          />
        </div>
        <p className="rounded-lg bg-surface-low px-3 py-2 text-sm">{t('leave.dayCount', { count: days })}</p>
        <TextAreaField label={t('leave.reason')} rows={3} {...form.register('reason')} />
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium">
            {t('leave.documents')}
            {needsDocument && <span className="text-danger"> *</span>}
          </span>
          <input
            type="file"
            multiple
            accept={ACCEPTED_FILES}
            onChange={(event) => setFiles([...(event.target.files ?? [])].slice(0, 5))}
            className="text-sm file:me-3 file:rounded-lg file:border file:border-line file:bg-surface file:px-3 file:py-1.5"
          />
          <span className="text-xs text-ink-3">
            {needsDocument ? t('leave.documentRequiredHint') : t('leave.documentHint')}
          </span>
        </label>
      </div>
    </DrawerForm>
  );
}

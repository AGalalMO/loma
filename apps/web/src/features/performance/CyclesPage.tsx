'use client';

import type { ReviewCycleDto } from '@hrms/shared';
import { useState, type FormEvent } from 'react';
import {
  Badge,
  Button,
  Checkbox,
  ConfirmDialog,
  Drawer,
  DrawerForm,
  ErrorNote,
  PageHeader,
  Table,
  TextField,
  useToast,
  type Column,
} from '@/components/ui';
import { useErrorText } from '@/lib/errors';
import { useI18n } from '@/lib/i18n/provider';
import { CYCLE_TONE, useCycleAction, useCycles, useDeleteCycle, useSaveCycle } from './api';
import { Progress } from './Goals';

export function CyclesPage() {
  const { t, locale } = useI18n();
  const cycles = useCycles();
  // undefined: closed; null: adding; an id: editing.
  const [editingId, setEditingId] = useState<string | null | undefined>(undefined);
  const editing = editingId ? (cycles.data?.find((c) => c.id === editingId) ?? null) : null;
  const dateFormat = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' });
  const fmt = (d: string) => dateFormat.format(new Date(`${d}T00:00:00`));

  const columns: Column<ReviewCycleDto>[] = [
    { key: 'name', header: t('performance.cycleName'), cell: (c) => <span className="font-medium">{c.name}</span> },
    {
      key: 'period',
      header: `${t('performance.periodStart')} – ${t('performance.periodEnd')}`,
      cell: (c) => `${fmt(c.startDate)} – ${fmt(c.endDate)}`,
    },
    { key: 'due', header: t('performance.dueDate'), cell: (c) => fmt(c.dueDate) },
    {
      key: 'progress',
      header: t('performance.progress'),
      className: 'min-w-48',
      cell: (c) =>
        c.status === 'draft' ? (
          '—'
        ) : (
          <div className="flex flex-col gap-1">
            <Progress value={c.total ? Math.round((c.completed / c.total) * 100) : 0} />
            <span className="text-[13px] text-ink-2">
              {t('performance.completedOf', { done: c.completed, total: c.total })}
            </span>
          </div>
        ),
    },
    {
      key: 'status',
      header: t('performance.status'),
      cell: (c) => <Badge tone={CYCLE_TONE[c.status]}>{t(`performance.cycleStatuses.${c.status}`)}</Badge>,
    },
  ];

  return (
    <>
      <PageHeader
        title={t('performance.cyclesTitle')}
        description={t('performance.cyclesSubtitle')}
        actions={
          <Button icon="plus" onClick={() => setEditingId(null)}>
            {t('performance.newCycle')}
          </Button>
        }
      />
      <Table
        columns={columns}
        rows={cycles.data}
        rowKey={(c) => c.id}
        onRowClick={(c) => setEditingId(c.id)}
        loading={cycles.isPending}
        error={cycles.isError}
        onRetry={() => cycles.refetch()}
      />
      <Drawer
        open={editingId !== undefined}
        onClose={() => setEditingId(undefined)}
        title={editing ? t('performance.editCycle') : t('performance.newCycle')}
      >
        {editingId !== undefined && (
          <CycleForm
            key={editing ? `${editing.id}-${editing.version}` : 'new'}
            cycle={editing}
            onClose={() => setEditingId(undefined)}
          />
        )}
      </Drawer>
    </>
  );
}

type Pending = 'launch' | 'close' | 'reopen' | 'delete' | null;

function CycleForm({ cycle, onClose }: { cycle: ReviewCycleDto | null; onClose: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const errorText = useErrorText();
  const save = useSaveCycle();
  const action = useCycleAction();
  const remove = useDeleteCycle();
  const year = new Date().getFullYear();
  const draft = !cycle || cycle.status === 'draft';
  const closed = cycle?.status === 'closed';
  const [name, setName] = useState(cycle?.name ?? '');
  const [startDate, setStartDate] = useState(cycle?.startDate ?? `${year}-01-01`);
  const [endDate, setEndDate] = useState(cycle?.endDate ?? `${year}-12-31`);
  const [dueDate, setDueDate] = useState(cycle?.dueDate ?? `${year + 1}-01-31`);
  const [selfReview, setSelfReview] = useState(cycle?.selfReview ?? true);
  const [error, setError] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const [confirm, setConfirm] = useState<Pending>(null);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (closed) return onClose();
    if (!name.trim()) return setMissing(true);
    setError(null);
    const values = draft
      ? { name: name.trim(), startDate, endDate, dueDate, selfReview }
      : { name: name.trim(), dueDate };
    try {
      await save.mutateAsync(
        cycle
          ? { id: cycle.id, input: { ...values, version: cycle.version } }
          : { input: { name: name.trim(), startDate, endDate, dueDate, selfReview } },
      );
      toast(t('common.saved'));
      if (!cycle) onClose();
    } catch (caught) {
      setError(errorText(caught));
    }
  };

  const run = async (kind: Exclude<Pending, null>) => {
    if (!cycle) return;
    setError(null);
    try {
      if (kind === 'delete') {
        await remove.mutateAsync(cycle.id);
        toast(t('common.deleted'));
        onClose();
      } else {
        await action.mutateAsync({ id: cycle.id, input: { action: kind, version: cycle.version } });
        toast(t('common.saved'));
      }
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setConfirm(null);
    }
  };

  const confirmText = {
    launch: { title: t('performance.launch'), body: t('performance.launchBody') },
    close: { title: t('performance.close'), body: undefined },
    reopen: { title: t('performance.reopen'), body: undefined },
    delete: { title: t('performance.deleteCycle'), body: t('performance.deleteCycleBody') },
  };

  return (
    <>
      <DrawerForm
        onSubmit={onSubmit}
        footer={
          <>
            {cycle?.status === 'draft' && (
              <Button variant="ghost" className="me-auto text-danger hover:bg-danger-soft" onClick={() => setConfirm('delete')}>
                {t('performance.deleteCycle')}
              </Button>
            )}
            {cycle?.status === 'draft' && (
              <Button variant="secondary" icon="check" onClick={() => setConfirm('launch')}>
                {t('performance.launch')}
              </Button>
            )}
            {cycle?.status === 'active' && (
              <Button variant="secondary" className="me-auto" onClick={() => setConfirm('close')}>
                {t('performance.close')}
              </Button>
            )}
            {closed && (
              <Button variant="secondary" className="me-auto" onClick={() => setConfirm('reopen')}>
                {t('performance.reopen')}
              </Button>
            )}
            {!closed && (
              <Button type="submit" loading={save.isPending}>
                {cycle ? t('common.save') : t('common.create')}
              </Button>
            )}
          </>
        }
      >
        <fieldset disabled={closed} className="flex flex-col gap-4">
          <ErrorNote error={error} />
          <TextField
            label={t('performance.cycleName')}
            required
            autoFocus={!cycle}
            value={name}
            error={missing ? t('common.required') : undefined}
            onChange={(e) => {
              setName(e.target.value);
              setMissing(false);
            }}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              label={t('performance.periodStart')}
              type="date"
              required
              disabled={!draft}
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
            <TextField
              label={t('performance.periodEnd')}
              type="date"
              required
              disabled={!draft}
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </div>
          <TextField
            label={t('performance.dueDate')}
            type="date"
            required
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
          />
          <Checkbox
            label={t('performance.selfReview')}
            disabled={!draft}
            checked={selfReview}
            onChange={(e) => setSelfReview(e.target.checked)}
          />
          {cycle && cycle.status !== 'draft' && (
            <p className="text-[13px] text-ink-2">
              {t('performance.completedOf', { done: cycle.completed, total: cycle.total })}
            </p>
          )}
        </fieldset>
      </DrawerForm>
      <ConfirmDialog
        open={!!confirm}
        danger={confirm === 'delete'}
        title={confirm ? confirmText[confirm].title : ''}
        body={confirm ? confirmText[confirm].body : undefined}
        confirmLabel={confirm ? confirmText[confirm].title : undefined}
        loading={action.isPending || remove.isPending}
        onConfirm={() => confirm && run(confirm)}
        onClose={() => setConfirm(null)}
      />
    </>
  );
}

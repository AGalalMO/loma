'use client';

import { CHECKLIST_KINDS, type ChecklistDto, type ChecklistKind } from '@hrms/shared';
import { useState, type FormEvent } from 'react';
import {
  Badge,
  Button,
  ConfirmDialog,
  Drawer,
  DrawerBody,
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
import { useEmployees } from '../employees/api';
import { todayIso } from '../timesheet/api';
import { useChecklists, useDeleteChecklist, useStartChecklist, useTemplates } from './api';
import { ProgressBar, TaskList } from './ChecklistView';

/** HR's view of every joiner's and leaver's checklist. */
export function ChecklistsPage() {
  const { t } = useI18n();
  const [kind, setKind] = useState<ChecklistKind | ''>('');
  const [status, setStatus] = useState<'open' | 'completed' | ''>('open');
  const lists = useChecklists({ kind: kind || undefined, status: status || undefined });
  const [openId, setOpenId] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const open = lists.data?.find((l) => l.id === openId) ?? null;

  const columns: Column<ChecklistDto>[] = [
    {
      key: 'employee',
      header: t('leave.employee'),
      cell: (l) => (
        <div>
          <p className="font-medium">{l.employee.name}</p>
          <p className="text-xs text-ink-3">{l.name}</p>
        </div>
      ),
    },
    { key: 'kind', header: t('onboarding.kind'), cell: (l) => <Badge tone={l.kind === 'onboarding' ? 'brand' : 'warning'}>{t(`onboarding.kinds.${l.kind}`)}</Badge> },
    { key: 'start', header: t('onboarding.startDate'), cell: (l) => l.startDate },
    { key: 'progress', header: t('onboarding.progress'), cell: (l) => <ProgressBar list={l} /> },
  ];

  return (
    <>
      <PageHeader
        title={t('onboarding.title')}
        description={t('onboarding.hint')}
        actions={
          <Button icon="plus" onClick={() => setStarting(true)}>
            {t('onboarding.start')}
          </Button>
        }
      />
      <div className="mb-4 flex flex-wrap gap-3">
        <div className="w-48">
          <SelectField
            label={t('onboarding.kind')}
            value={kind}
            onChange={(e) => setKind(e.target.value as ChecklistKind | '')}
            options={[{ value: '', label: t('common.all') }, ...CHECKLIST_KINDS.map((k) => ({ value: k, label: t(`onboarding.kinds.${k}`) }))]}
          />
        </div>
        <div className="w-48">
          <SelectField
            label={t('recruitment.status')}
            value={status}
            onChange={(e) => setStatus(e.target.value as 'open' | 'completed' | '')}
            options={[
              { value: '', label: t('common.all') },
              { value: 'open', label: t('onboarding.open') },
              { value: 'completed', label: t('onboarding.completed') },
            ]}
          />
        </div>
      </div>
      <Table
        columns={columns}
        rows={lists.data}
        rowKey={(l) => l.id}
        onRowClick={(l) => setOpenId(l.id)}
        loading={lists.isPending}
        error={lists.isError}
        onRetry={() => lists.refetch()}
      />
      <Drawer open={!!open} onClose={() => setOpenId(null)} title={open ? `${open.employee.name} · ${open.name}` : ''}>
        {open && <ChecklistDetail key={open.id} list={open} onClose={() => setOpenId(null)} />}
      </Drawer>
      <Drawer open={starting} onClose={() => setStarting(false)} title={t('onboarding.start')}>
        {starting && <StartForm onClose={() => setStarting(false)} />}
      </Drawer>
    </>
  );
}

function ChecklistDetail({ list, onClose }: { list: ChecklistDto; onClose: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const errorText = useErrorText();
  const remove = useDeleteChecklist();
  const [confirm, setConfirm] = useState(false);
  return (
    <DrawerBody
      footer={
        <Button variant="secondary" icon="trash" onClick={() => setConfirm(true)}>
          {t('common.delete')}
        </Button>
      }
    >
      <div className="mb-4 flex items-center justify-between">
        <span className="text-sm text-ink-3">{t('onboarding.startsOn', { date: list.startDate })}</span>
        <ProgressBar list={list} />
      </div>
      <TaskList list={list} />
      <ConfirmDialog
        open={confirm}
        title={t('onboarding.deleteTitle')}
        danger
        loading={remove.isPending}
        onClose={() => setConfirm(false)}
        onConfirm={async () => {
          try {
            await remove.mutateAsync(list.id);
            toast(t('common.deleted'));
            onClose();
          } catch (caught) {
            setConfirm(false);
            toast(errorText(caught));
          }
        }}
      />
    </DrawerBody>
  );
}

function StartForm({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const errorText = useErrorText();
  const start = useStartChecklist();
  const templates = useTemplates();
  const employees = useEmployees({ page: 1, pageSize: 100 });
  const [error, setError] = useState<string | null>(null);
  const [employeeId, setEmployeeId] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [startDate, setStartDate] = useState(todayIso());

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!employeeId || !templateId) {
      setError(t('common.required'));
      return;
    }
    try {
      await start.mutateAsync({ employeeId, templateId, startDate });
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
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" loading={start.isPending}>
            {t('onboarding.start')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <ErrorNote error={error} />
        <SelectField
          label={t('leave.employee')}
          required
          value={employeeId}
          onChange={(e) => setEmployeeId(e.target.value)}
          options={[{ value: '', label: '—' }, ...(employees.data?.items ?? []).map((e) => ({ value: e.id, label: e.fullName }))]}
        />
        <SelectField
          label={t('onboarding.template')}
          required
          value={templateId}
          onChange={(e) => setTemplateId(e.target.value)}
          options={[
            { value: '', label: '—' },
            ...(templates.data ?? []).map((x) => ({ value: x.id, label: `${x.name} (${t(`onboarding.kinds.${x.kind}`)})` })),
          ]}
        />
        <TextField
          label={t('onboarding.startDate')}
          hint={t('onboarding.startDateHint')}
          type="date"
          required
          value={startDate}
          onChange={(e) => setStartDate(e.target.value)}
        />
      </div>
    </DrawerForm>
  );
}

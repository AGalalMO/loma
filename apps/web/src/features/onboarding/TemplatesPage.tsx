'use client';

import { CHECKLIST_KINDS, TASK_ASSIGNEES, type ChecklistKind, type ChecklistTemplateDto, type TaskAssignee } from '@hrms/shared';
import { useState, type FormEvent } from 'react';
import {
  Badge,
  Button,
  Checkbox,
  ConfirmDialog,
  Drawer,
  DrawerForm,
  ErrorNote,
  IconButton,
  PageHeader,
  SelectField,
  Table,
  TextField,
  useToast,
  type Column,
} from '@/components/ui';
import { useErrorText } from '@/lib/errors';
import { useI18n } from '@/lib/i18n/provider';
import { useDeleteTemplate, useSaveTemplate, useTemplates } from './api';

export function TemplatesPage() {
  const { t } = useI18n();
  const templates = useTemplates();
  const [editing, setEditing] = useState<ChecklistTemplateDto | null | undefined>(undefined);

  const columns: Column<ChecklistTemplateDto>[] = [
    {
      key: 'name',
      header: t('organization.name'),
      cell: (x) => (
        <span className="flex items-center gap-2 font-medium">
          {x.name}
          {x.isDefault && <Badge tone="success">{t('onboarding.default')}</Badge>}
        </span>
      ),
    },
    { key: 'kind', header: t('onboarding.kind'), cell: (x) => t(`onboarding.kinds.${x.kind}`) },
    { key: 'tasks', header: t('onboarding.tasks'), cell: (x) => x.tasks.length },
  ];

  return (
    <>
      <PageHeader
        title={t('onboarding.templates')}
        description={t('onboarding.templatesHint')}
        actions={
          <Button icon="plus" onClick={() => setEditing(null)}>
            {t('onboarding.addTemplate')}
          </Button>
        }
      />
      <Table
        columns={columns}
        rows={templates.data}
        rowKey={(x) => x.id}
        onRowClick={setEditing}
        loading={templates.isPending}
        error={templates.isError}
        onRetry={() => templates.refetch()}
      />
      <Drawer
        open={editing !== undefined}
        onClose={() => setEditing(undefined)}
        title={editing ? editing.name : t('onboarding.addTemplate')}
        size="lg"
      >
        {editing !== undefined && (
          <TemplateForm key={editing?.id ?? 'new'} template={editing} onClose={() => setEditing(undefined)} />
        )}
      </Drawer>
    </>
  );
}

interface Task {
  key: number;
  title: string;
  assignee: TaskAssignee;
  dueDays: string;
}

function TemplateForm({ template, onClose }: { template: ChecklistTemplateDto | null; onClose: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const errorText = useErrorText();
  const save = useSaveTemplate();
  const remove = useDeleteTemplate();
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [name, setName] = useState(template?.name ?? '');
  const [kind, setKind] = useState<ChecklistKind>(template?.kind ?? 'onboarding');
  const [isDefault, setIsDefault] = useState(template?.isDefault ?? false);
  const [tasks, setTasks] = useState<Task[]>(
    () =>
      template?.tasks.map((x, key) => ({ key, title: x.title, assignee: x.assignee, dueDays: String(x.dueDays) })) ?? [
        { key: 0, title: '', assignee: 'hr', dueDays: '0' },
      ],
  );
  const [nextKey, setNextKey] = useState(tasks.length);

  const update = (key: number, patch: Partial<Task>) => setTasks(tasks.map((x) => (x.key === key ? { ...x, ...patch } : x)));

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    const list = tasks.filter((x) => x.title.trim());
    if (!name.trim() || list.length === 0) {
      setError(t('onboarding.templateRequired'));
      return;
    }
    const input = {
      name,
      kind,
      isDefault,
      tasks: list.map((x) => ({ title: x.title, assignee: x.assignee, dueDays: Number(x.dueDays) || 0 })),
    };
    try {
      await save.mutateAsync({ id: template?.id, input: template ? { ...input, version: template.version } : input });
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
          {template && (
            <Button variant="secondary" icon="trash" className="me-auto" onClick={() => setConfirm(true)}>
              {t('common.delete')}
            </Button>
          )}
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" loading={save.isPending}>
            {template ? t('common.save') : t('common.create')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <ErrorNote error={error} />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label={t('organization.name')} required autoFocus value={name} onChange={(e) => setName(e.target.value)} />
          <SelectField
            label={t('onboarding.kind')}
            value={kind}
            onChange={(e) => setKind(e.target.value as ChecklistKind)}
            options={CHECKLIST_KINDS.map((k) => ({ value: k, label: t(`onboarding.kinds.${k}`) }))}
          />
        </div>
        <Checkbox
          label={t('onboarding.default')}
          description={t('onboarding.defaultHint')}
          checked={isDefault}
          onChange={(e) => setIsDefault(e.target.checked)}
        />
        <fieldset className="flex flex-col gap-3">
          <legend className="mb-1 text-sm font-medium">{t('onboarding.tasks')}</legend>
          {tasks.map((x) => (
            <div key={x.key} className="grid gap-2 rounded-xl border border-line p-3 sm:grid-cols-[1fr_9rem_7rem_auto] sm:items-end">
              <TextField label={t('onboarding.task')} value={x.title} onChange={(e) => update(x.key, { title: e.target.value })} />
              <SelectField
                label={t('onboarding.assignee')}
                value={x.assignee}
                onChange={(e) => update(x.key, { assignee: e.target.value as TaskAssignee })}
                options={TASK_ASSIGNEES.map((a) => ({ value: a, label: t(`onboarding.assignees.${a}`) }))}
              />
              <TextField
                label={t('onboarding.dueDays')}
                type="number"
                value={x.dueDays}
                onChange={(e) => update(x.key, { dueDays: e.target.value })}
              />
              <IconButton icon="trash" label={t('common.delete')} onClick={() => setTasks(tasks.filter((y) => y.key !== x.key))} />
            </div>
          ))}
          <p className="text-xs text-ink-3">{t('onboarding.dueDaysHint')}</p>
          <Button
            variant="secondary"
            icon="plus"
            onClick={() => {
              setTasks([...tasks, { key: nextKey, title: '', assignee: 'hr', dueDays: '0' }]);
              setNextKey(nextKey + 1);
            }}
          >
            {t('onboarding.addTask')}
          </Button>
        </fieldset>
      </div>
      <ConfirmDialog
        open={confirm}
        title={t('onboarding.deleteTemplateTitle')}
        danger
        loading={remove.isPending}
        onClose={() => setConfirm(false)}
        onConfirm={async () => {
          try {
            await remove.mutateAsync(template!.id);
            toast(t('common.deleted'));
            onClose();
          } catch (caught) {
            setConfirm(false);
            setError(errorText(caught));
          }
        }}
      />
    </DrawerForm>
  );
}

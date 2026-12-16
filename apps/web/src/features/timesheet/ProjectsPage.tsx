'use client';

import type { ProjectDto } from '@hrms/shared';
import { useState, type FormEvent } from 'react';
import {
  Badge,
  Button,
  Checkbox,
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
import { can, useMe } from '@/lib/session';
import { useEmployees } from '../employees/api';
import { fmtHours, todayIso, useNamed, useProjects, useSaveProject } from './api';

export function ProjectsPage() {
  const { t } = useI18n();
  const { data: me } = useMe();
  const canManage = can(me, 'timesheet.settings.manage');
  const projects = useProjects();
  const [editing, setEditing] = useState<ProjectDto | null | undefined>(undefined);

  const columns: Column<ProjectDto>[] = [
    {
      key: 'name',
      header: t('timesheet.project'),
      cell: (p) => (
        <div className="flex items-center gap-2">
          <span className="size-2.5 shrink-0 rounded-full" style={{ background: p.type?.color ?? 'var(--color-ink-3)' }} />
          <div>
            <p className={p.isActive ? 'font-medium' : 'font-medium text-ink-3 line-through'}>{p.name}</p>
            <p className="text-xs text-ink-3">{[p.code, p.customer, p.type?.name].filter(Boolean).join(' · ')}</p>
          </div>
        </div>
      ),
    },
    {
      key: 'hours',
      header: t('timesheet.budget'),
      cell: (p) => {
        if (!p.budgetHours) return `${fmtHours(p.loggedHours)}h`;
        const used = p.loggedHours / p.budgetHours;
        return (
          <div className="w-40">
            <p className="text-xs tabular-nums">
              {fmtHours(p.loggedHours)} / {fmtHours(p.budgetHours)}h
            </p>
            <div className="mt-1 h-1.5 rounded-full bg-surface-2">
              <div
                className={used > 1 ? 'h-1.5 rounded-full bg-danger' : 'h-1.5 rounded-full bg-brand'}
                style={{ width: `${Math.min(100, used * 100)}%` }}
              />
            </div>
          </div>
        );
      },
    },
    {
      key: 'access',
      header: t('timesheet.access'),
      cell: (p) =>
        p.openToAll ? (
          <Badge>{t('timesheet.openToAll')}</Badge>
        ) : (
          <Badge tone="brand">{t('timesheet.allocatedCount', { count: p.allocations.length })}</Badge>
        ),
    },
  ];

  return (
    <>
      <PageHeader
        title={t('timesheet.projects')}
        actions={
          canManage && (
            <Button icon="plus" onClick={() => setEditing(null)}>
              {t('timesheet.addProject')}
            </Button>
          )
        }
      />
      <Table
        columns={columns}
        rows={projects.data}
        rowKey={(p) => p.id}
        onRowClick={canManage ? setEditing : undefined}
        loading={projects.isPending}
        error={projects.isError}
        onRetry={() => projects.refetch()}
      />
      {canManage && (
        <Drawer open={editing !== undefined} onClose={() => setEditing(undefined)} title={t('timesheet.project')}>
          {editing !== undefined && (
            <ProjectForm key={editing?.id ?? 'new'} project={editing} onClose={() => setEditing(undefined)} />
          )}
        </Drawer>
      )}
    </>
  );
}

interface Allocation {
  key: number;
  employeeId: string;
  startDate: string;
  endDate: string;
}

function ProjectForm({ project, onClose }: { project: ProjectDto | null; onClose: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const errorText = useErrorText();
  const save = useSaveProject();
  const types = useNamed('project-types');
  const employees = useEmployees({ page: 1, pageSize: 100, status: 'active' });
  const [error, setError] = useState<string | null>(null);

  const [name, setName] = useState(project?.name ?? '');
  const [code, setCode] = useState(project?.code ?? '');
  const [customer, setCustomer] = useState(project?.customer ?? '');
  const [typeId, setTypeId] = useState(project?.type?.id ?? '');
  const [budget, setBudget] = useState(project?.budgetHours != null ? String(project.budgetHours) : '');
  const [openToAll, setOpenToAll] = useState(project?.openToAll ?? true);
  const [isActive, setIsActive] = useState(project?.isActive ?? true);
  const [allocations, setAllocations] = useState<Allocation[]>(
    () =>
      project?.allocations.map((a, i) => ({
        key: i,
        employeeId: a.employeeId,
        startDate: a.startDate,
        endDate: a.endDate ?? '',
      })) ?? [],
  );
  const [nextKey, setNextKey] = useState(allocations.length);

  // Allocated people stay listed even when outside the first page of employees.
  const employeeOptions = [
    { value: '', label: '—' },
    ...(employees.data?.items ?? []).map((e) => ({ value: e.id, label: e.fullName })),
    ...(project?.allocations ?? [])
      .filter((a) => !employees.data?.items.some((e) => e.id === a.employeeId))
      .map((a) => ({ value: a.employeeId, label: a.employeeName })),
  ];

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError(t('common.required'));
      return;
    }
    const input = {
      name,
      code,
      customer,
      typeId,
      budgetHours: budget ? Number(budget) : null,
      openToAll,
      isActive,
      allocations: allocations
        .filter((a) => a.employeeId)
        .map((a) => ({ employeeId: a.employeeId, startDate: a.startDate, endDate: a.endDate })),
    };
    try {
      await save.mutateAsync({ id: project?.id, input: project ? { ...input, version: project.version } : input });
      toast(t('common.saved'));
      onClose();
    } catch (caught) {
      setError(errorText(caught));
    }
  };

  const update = (key: number, patch: Partial<Allocation>) =>
    setAllocations(allocations.map((a) => (a.key === key ? { ...a, ...patch } : a)));

  return (
    <DrawerForm
      onSubmit={onSubmit}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" loading={save.isPending}>
            {project ? t('common.save') : t('common.create')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <ErrorNote error={error} />
        <TextField label={t('organization.name')} required autoFocus value={name} onChange={(e) => setName(e.target.value)} />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label={t('timesheet.code')} dir="ltr" value={code} onChange={(e) => setCode(e.target.value)} />
          <TextField label={t('timesheet.customer')} value={customer} onChange={(e) => setCustomer(e.target.value)} />
          <SelectField
            label={t('timesheet.projectType')}
            value={typeId}
            onChange={(e) => setTypeId(e.target.value)}
            options={[{ value: '', label: '—' }, ...(types.data ?? []).map((x) => ({ value: x.id, label: x.name }))]}
          />
          <TextField
            label={t('timesheet.budgetHours')}
            type="number"
            min="0"
            value={budget}
            onChange={(e) => setBudget(e.target.value)}
          />
        </div>
        <Checkbox
          label={t('timesheet.openToAll')}
          description={t('timesheet.openToAllHint')}
          checked={openToAll}
          onChange={(e) => setOpenToAll(e.target.checked)}
        />
        <Checkbox label={t('common.active')} checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />

        <fieldset className="flex flex-col gap-3">
          <legend className="mb-1 text-sm font-medium">{t('timesheet.allocations')}</legend>
          {allocations.map((a) => (
            <div key={a.key} className="grid gap-2 rounded-xl border border-line p-3 sm:grid-cols-[1fr_9rem_9rem_auto] sm:items-end">
              <SelectField
                label={t('leave.employee')}
                value={a.employeeId}
                options={employeeOptions}
                onChange={(e) => update(a.key, { employeeId: e.target.value })}
              />
              <TextField label={t('leave.from')} type="date" value={a.startDate} onChange={(e) => update(a.key, { startDate: e.target.value })} />
              <TextField label={t('leave.to')} type="date" value={a.endDate} onChange={(e) => update(a.key, { endDate: e.target.value })} />
              <IconButton
                icon="trash"
                label={t('common.delete')}
                onClick={() => setAllocations(allocations.filter((x) => x.key !== a.key))}
              />
            </div>
          ))}
          <Button
            variant="secondary"
            icon="plus"
            onClick={() => {
              setAllocations([...allocations, { key: nextKey, employeeId: '', startDate: todayIso(), endDate: '' }]);
              setNextKey(nextKey + 1);
            }}
          >
            {t('timesheet.addAllocation')}
          </Button>
        </fieldset>
      </div>
    </DrawerForm>
  );
}

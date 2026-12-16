'use client';

import { EMPLOYEE_STATUSES, type EmployeeDto, type EmployeeStatus } from '@hrms/shared';
import Link from 'next/link';
import { useState } from 'react';
import { Icon } from '@/components/icons';
import {
  Avatar,
  Badge,
  Button,
  FilterBar,
  FilterSelect,
  Pagination,
  PageHeader,
  SearchInput,
  Table,
  type Column,
} from '@/components/ui';
import { useDebounced } from '@/lib/hooks';
import { useI18n } from '@/lib/i18n/provider';
import { can, useMe } from '@/lib/session';
import { useOrgUnits } from '../organization/api';
import { useEmployees } from './api';
import { EmployeeDrawer } from './EmployeeDrawer';
import { LoginCreatedDialog } from './LoginCreatedDialog';

const PAGE_SIZE = 20;

export const STATUS_TONE: Record<EmployeeStatus, 'success' | 'brand' | 'danger'> = {
  active: 'success',
  on_leave: 'brand',
  terminated: 'danger',
};

export function EmployeesPage() {
  const { t } = useI18n();
  const { data: me } = useMe();
  const canManage = can(me, 'core.employees.manage');
  const departments = useOrgUnits('departments');

  const [search, setSearch] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [status, setStatus] = useState<EmployeeStatus | ''>('');
  const [page, setPage] = useState(1);
  const q = useDebounced(search.trim());
  const employees = useEmployees({
    q: q || undefined,
    departmentId: departmentId || undefined,
    status: status || undefined,
    page,
    pageSize: PAGE_SIZE,
  });

  // undefined: closed; null: adding; an employee: editing.
  const [editing, setEditing] = useState<EmployeeDto | null | undefined>(undefined);
  const [login, setLogin] = useState<{ email: string; password: string } | null>(null);

  const columns: Column<EmployeeDto>[] = [
    {
      key: 'name',
      header: t('employees.name'),
      cell: (e) => (
        <div className="flex min-w-0 items-center gap-3">
          <Avatar name={e.fullName} />
          <div className="min-w-0">
            <p className="font-medium">{e.fullName}</p>
            <p className="truncate font-mono text-[13px] text-ink-2" dir="ltr">
              {e.employeeNo}
              {e.workEmail && ` · ${e.workEmail}`}
            </p>
          </div>
        </div>
      ),
    },
    { key: 'jobTitle', header: t('employees.jobTitle'), cell: (e) => e.jobTitle?.name ?? '—' },
    { key: 'department', header: t('employees.department'), cell: (e) => e.department?.name ?? '—' },
    { key: 'manager', header: t('employees.manager'), cell: (e) => e.manager?.name ?? '—' },
    {
      key: 'status',
      header: t('employees.status'),
      cell: (e) => <Badge tone={STATUS_TONE[e.status]}>{t(`employees.statuses.${e.status}`)}</Badge>,
    },
  ];

  const reset = () => setPage(1);

  return (
    <>
      <PageHeader
        title={t('employees.title')}
        actions={
          <>
            <Link
              href="/employees/org-chart"
              className="inline-flex h-10 items-center gap-2 rounded-full border border-line bg-surface px-4 text-sm font-medium transition-colors duration-100 hover:bg-surface-low"
            >
              <Icon name="sitemap" size={18} />
              {t('employees.orgChart')}
            </Link>
            {canManage && (
              <Button icon="plus" onClick={() => setEditing(null)}>
                {t('employees.add')}
              </Button>
            )}
          </>
        }
      />
      <FilterBar>
        <SearchInput
          value={search}
          placeholder={t('employees.searchPlaceholder')}
          aria-label={t('common.search')}
          onChange={(event) => {
            setSearch(event.target.value);
            reset();
          }}
        />
        <FilterSelect
          label={t('employees.department')}
          value={departmentId}
          onChange={(event) => {
            setDepartmentId(event.target.value);
            reset();
          }}
          options={[
            { value: '', label: t('employees.allDepartments') },
            ...(departments.data ?? []).map((d) => ({ value: d.id, label: d.name })),
          ]}
        />
        <FilterSelect
          label={t('employees.status')}
          value={status}
          onChange={(event) => {
            setStatus(event.target.value as EmployeeStatus | '');
            reset();
          }}
          options={[
            { value: '', label: t('employees.allStatuses') },
            ...EMPLOYEE_STATUSES.map((s) => ({ value: s, label: t(`employees.statuses.${s}`) })),
          ]}
        />
      </FilterBar>
      <Table
        columns={columns}
        rows={employees.data?.items}
        rowKey={(e) => e.id}
        onRowClick={(e) => setEditing(e)}
        loading={employees.isPending}
        error={employees.isError}
        onRetry={() => employees.refetch()}
      />
      {employees.data && (
        <Pagination page={page} pageSize={PAGE_SIZE} total={employees.data.total} onPage={setPage} />
      )}

      <EmployeeDrawer
        employee={editing}
        readOnly={!canManage}
        onClose={() => setEditing(undefined)}
        onLogin={setLogin}
      />
      <LoginCreatedDialog login={login} onClose={() => setLogin(null)} />
    </>
  );
}

'use client';

import type { UserDto } from '@hrms/shared';
import { useState } from 'react';
import { Badge, Button, Pagination, PageHeader, SearchInput, Table, type Column } from '@/components/ui';
import { useDebounced } from '@/lib/hooks';
import { useI18n } from '@/lib/i18n/provider';
import { can, useMe } from '@/lib/session';
import { useUsers } from './api';
import { UserDrawer } from './UserDrawer';

const PAGE_SIZE = 20;

export function UsersPage() {
  const { t, formatDateTime } = useI18n();
  const { data: me } = useMe();
  const canManage = can(me, 'core.users.manage');

  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const q = useDebounced(search.trim());
  const users = useUsers({ q: q || undefined, page, pageSize: PAGE_SIZE });

  // undefined: closed; null: adding; a user: editing.
  const [editing, setEditing] = useState<UserDto | null | undefined>(undefined);

  const columns: Column<UserDto>[] = [
    {
      key: 'name',
      header: t('users.name'),
      cell: (user) => (
        <div className="min-w-0">
          <p className="font-medium">
            {user.name}{' '}
            {user.id === me?.id && <span className="text-xs font-normal text-ink-3">({t('users.you')})</span>}
          </p>
          <p className="truncate text-xs text-ink-3" dir="ltr">
            {user.email}
          </p>
        </div>
      ),
    },
    {
      key: 'roles',
      header: t('users.roles'),
      cell: (user) => (
        <div className="flex flex-wrap gap-1">
          {user.roles.map((role) => (
            <Badge key={role.id}>{role.name}</Badge>
          ))}
        </div>
      ),
    },
    {
      key: 'employee',
      header: t('employees.title'),
      cell: (user) =>
        user.employee ? (
          <span className="text-sm">{user.employee.name}</span>
        ) : (
          <Badge tone="warning">{t('employees.noFileBadge')}</Badge>
        ),
    },
    {
      key: 'status',
      header: t('users.status'),
      cell: (user) => (
        <Badge tone={user.isActive ? 'success' : 'danger'}>
          {user.isActive ? t('common.active') : t('common.inactive')}
        </Badge>
      ),
    },
    {
      key: 'lastSignIn',
      header: t('users.lastSignIn'),
      cell: (user) => (
        <span className="text-ink-2">
          {user.lastSignInAt ? formatDateTime(user.lastSignInAt) : t('common.never')}
        </span>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title={t('users.title')}
        actions={
          canManage && (
            <Button icon="plus" onClick={() => setEditing(null)}>
              {t('users.add')}
            </Button>
          )
        }
      />
      <div className="mb-4">
        <SearchInput
          value={search}
          placeholder={t('users.searchPlaceholder')}
          aria-label={t('common.search')}
          onChange={(event) => {
            setSearch(event.target.value);
            setPage(1);
          }}
        />
      </div>
      <Table
        columns={columns}
        rows={users.data?.items}
        rowKey={(user) => user.id}
        onRowClick={canManage ? (user) => setEditing(user) : undefined}
        loading={users.isPending}
        error={users.isError}
        onRetry={() => users.refetch()}
      />
      {users.data && (
        <Pagination page={page} pageSize={PAGE_SIZE} total={users.data.total} onPage={setPage} />
      )}

      {canManage && <UserDrawer user={editing} onClose={() => setEditing(undefined)} />}
    </>
  );
}

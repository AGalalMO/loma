'use client';

import type { RoleDto } from '@hrms/shared';
import { useState } from 'react';
import { Badge, Button, PageHeader, Table, type Column } from '@/components/ui';
import { useI18n } from '@/lib/i18n/provider';
import { can, useMe } from '@/lib/session';
import { useRoles } from './api';
import { RoleDrawer } from './RoleDrawer';

export function RolesPage() {
  const { t } = useI18n();
  const { data: me } = useMe();
  const canManage = can(me, 'core.roles.manage');
  const roles = useRoles();
  const [editing, setEditing] = useState<RoleDto | null | undefined>(undefined);

  const columns: Column<RoleDto>[] = [
    {
      key: 'name',
      header: t('roles.name'),
      cell: (role) => (
        <div>
          <p className="flex items-center gap-2 font-medium">
            {role.name} {role.isSystem && <Badge tone="brand">{t('roles.builtIn')}</Badge>}
          </p>
          {role.description && <p className="text-xs text-ink-3">{role.description}</p>}
        </div>
      ),
    },
    {
      key: 'permissions',
      header: t('roles.permissions'),
      cell: (role) => <span className="text-ink-2">{role.permissions.length}</span>,
    },
    {
      key: 'users',
      header: t('roles.users'),
      cell: (role) => <span className="text-ink-2">{role.userCount}</span>,
    },
  ];

  return (
    <>
      <PageHeader
        title={t('roles.title')}
        actions={
          canManage && (
            <Button icon="plus" onClick={() => setEditing(null)}>
              {t('roles.add')}
            </Button>
          )
        }
      />
      <Table
        columns={columns}
        rows={roles.data}
        rowKey={(role) => role.id}
        onRowClick={canManage ? setEditing : undefined}
        loading={roles.isPending}
        error={roles.isError}
        onRetry={() => roles.refetch()}
      />
      {canManage && <RoleDrawer role={editing} onClose={() => setEditing(undefined)} />}
    </>
  );
}

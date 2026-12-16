'use client';

import type { AuditLogDto, Paginated } from '@hrms/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Badge, PageHeader, Pagination, SearchInput, SelectField, Table, type Column } from '@/components/ui';
import { api } from '@/lib/api';
import { useDebounced } from '@/lib/hooks';
import { useI18n } from '@/lib/i18n/provider';

const PAGE_SIZE = 50;
const ENTITY_TYPES = ['user', 'role', 'company'];

export function AuditPage() {
  const { t, formatDateTime } = useI18n();
  const [search, setSearch] = useState('');
  const [entityType, setEntityType] = useState('');
  const [page, setPage] = useState(1);
  const q = useDebounced(search.trim());

  const query = { q: q || undefined, entityType: entityType || undefined, page, pageSize: PAGE_SIZE };
  const logs = useQuery({
    queryKey: ['audit-logs', query],
    queryFn: ({ signal }) => api<Paginated<AuditLogDto>>('/audit-logs', { query, signal }),
    placeholderData: keepPreviousData,
  });

  const columns: Column<AuditLogDto>[] = [
    {
      key: 'when',
      header: t('audit.when'),
      cell: (log) => <span className="whitespace-nowrap text-ink-2">{formatDateTime(log.createdAt)}</span>,
    },
    {
      key: 'who',
      header: t('audit.who'),
      cell: (log) => log.actor?.name ?? <span className="text-ink-3">{t('audit.system')}</span>,
    },
    { key: 'action', header: t('audit.action'), cell: (log) => <Badge>{log.action}</Badge> },
    {
      key: 'record',
      header: t('audit.record'),
      cell: (log) => (
        <span className="text-xs text-ink-3" dir="ltr">
          {log.entityType}
          {log.entityId ? ` · ${log.entityId.slice(0, 8)}` : ''}
        </span>
      ),
    },
    {
      key: 'details',
      header: t('audit.details'),
      cell: (log) =>
        log.changes ? (
          <details>
            <summary className="cursor-pointer text-xs text-brand">{t('audit.details')}</summary>
            <pre className="mt-1 max-w-md overflow-x-auto rounded-lg bg-surface-low p-2 text-xs" dir="ltr">
              {JSON.stringify(log.changes, null, 2)}
            </pre>
          </details>
        ) : null,
    },
  ];

  return (
    <>
      <PageHeader title={t('audit.title')} />
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end">
        <SearchInput
          value={search}
          placeholder={t('audit.searchPlaceholder')}
          aria-label={t('common.search')}
          onChange={(event) => {
            setSearch(event.target.value);
            setPage(1);
          }}
        />
        <SelectField
          label={t('audit.filterType')}
          containerClassName="sm:w-48"
          value={entityType}
          onChange={(event) => {
            setEntityType(event.target.value);
            setPage(1);
          }}
          options={[
            { value: '', label: t('common.all') },
            ...ENTITY_TYPES.map((type) => ({ value: type, label: type })),
          ]}
        />
      </div>
      <Table
        columns={columns}
        rows={logs.data?.items}
        rowKey={(log) => log.id}
        loading={logs.isPending}
        error={logs.isError}
        onRetry={() => logs.refetch()}
      />
      {logs.data && <Pagination page={page} pageSize={PAGE_SIZE} total={logs.data.total} onPage={setPage} />}
    </>
  );
}

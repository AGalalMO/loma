'use client';

import type { CompanyDto, Paginated } from '@hrms/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Badge, Button, PageHeader, Pagination, SearchInput, Table, type Column } from '@/components/ui';
import { api } from '@/lib/api';
import { useDebounced } from '@/lib/hooks';
import { useI18n } from '@/lib/i18n/provider';
import { CompanyDrawer } from './CompanyDrawer';

const PAGE_SIZE = 20;
export const companiesKey = ['platform-companies'] as const;

export function CompaniesPage() {
  const { t, formatDateTime } = useI18n();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const q = useDebounced(search.trim());
  const query = { q: q || undefined, page, pageSize: PAGE_SIZE };
  const companies = useQuery({
    queryKey: [...companiesKey, query],
    queryFn: ({ signal }) => api<Paginated<CompanyDto>>('/platform/companies', { query, signal }),
    placeholderData: keepPreviousData,
  });
  const [editing, setEditing] = useState<CompanyDto | null | undefined>(undefined);

  const columns: Column<CompanyDto>[] = [
    {
      key: 'name',
      header: t('companies.name'),
      cell: (company) => (
        <div>
          <p className="font-medium">{company.name}</p>
          <p className="text-xs text-ink-3" dir="ltr">
            {company.slug}
          </p>
        </div>
      ),
    },
    {
      key: 'status',
      header: t('companies.status'),
      cell: (company) => (
        <Badge tone={company.status === 'active' ? 'success' : 'danger'}>
          {company.status === 'active' ? t('companies.statusActive') : t('companies.statusSuspended')}
        </Badge>
      ),
    },
    {
      key: 'modules',
      header: t('companies.modules'),
      cell: (company) => (
        <div className="flex flex-wrap gap-1">
          {company.modules.length ? (
            company.modules.map((key) => <Badge key={key}>{t(`modules.${key}`)}</Badge>)
          ) : (
            <span className="text-ink-3">—</span>
          )}
        </div>
      ),
    },
    { key: 'users', header: t('companies.users'), cell: (company) => company.userCount },
    {
      key: 'created',
      header: t('companies.created'),
      cell: (company) => <span className="text-ink-2">{formatDateTime(company.createdAt)}</span>,
    },
  ];

  return (
    <>
      <PageHeader
        title={t('companies.title')}
        actions={
          <Button icon="plus" onClick={() => setEditing(null)}>
            {t('companies.add')}
          </Button>
        }
      />
      <div className="mb-4">
        <SearchInput
          value={search}
          placeholder={t('companies.searchPlaceholder')}
          aria-label={t('common.search')}
          onChange={(event) => {
            setSearch(event.target.value);
            setPage(1);
          }}
        />
      </div>
      <Table
        columns={columns}
        rows={companies.data?.items}
        rowKey={(company) => company.id}
        onRowClick={setEditing}
        loading={companies.isPending}
        error={companies.isError}
        onRetry={() => companies.refetch()}
      />
      {companies.data && (
        <Pagination page={page} pageSize={PAGE_SIZE} total={companies.data.total} onPage={setPage} />
      )}
      <CompanyDrawer company={editing} onClose={() => setEditing(undefined)} />
    </>
  );
}

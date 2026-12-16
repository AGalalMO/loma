'use client';

import { REVIEW_STATUSES, type PerformanceReviewDto, type ReviewStatus } from '@hrms/shared';
import { useState } from 'react';
import { Avatar, Badge, Button, FilterBar, FilterSelect, PageHeader, StatCard, Table, type Column } from '@/components/ui';
import { useI18n } from '@/lib/i18n/provider';
import { can, useMe } from '@/lib/session';
import { REVIEW_TONE, useCycles, useReviews } from './api';
import { ReviewDrawer, Stars } from './ReviewDrawer';

export function TeamReviewsPage() {
  const { t } = useI18n();
  const { data: me } = useMe();
  const seeAll = can(me, 'performance.reviews.view') || can(me, 'performance.cycles.manage');
  const [scope, setScope] = useState<'team' | 'all'>('team');
  const [cycleId, setCycleId] = useState('');
  const [status, setStatus] = useState<ReviewStatus | ''>('');
  const [openId, setOpenId] = useState<string | null>(null);
  const cycles = useCycles(seeAll);
  const reviews = useReviews({ scope, cycleId: cycleId || undefined, status: status || undefined });

  const rows = reviews.data;
  const open = rows?.find((r) => r.id === openId) ?? null;
  const rated = (rows ?? []).filter((r) => r.manager?.rating);
  const average = rated.length ? rated.reduce((sum, r) => sum + (r.manager!.rating ?? 0), 0) / rated.length : null;

  const columns: Column<PerformanceReviewDto>[] = [
    {
      key: 'employee',
      header: t('performance.employee'),
      cell: (r) => (
        <div className="flex min-w-0 items-center gap-3">
          <Avatar name={r.employee.name} />
          <div className="min-w-0">
            <p className="font-medium">{r.employee.name}</p>
            <p className="truncate text-[13px] text-ink-2">
              {[r.employee.jobTitle, r.employee.department].filter(Boolean).join(' · ') || '—'}
            </p>
          </div>
        </div>
      ),
    },
    { key: 'cycle', header: t('performance.cycle'), cell: (r) => r.cycle.name },
    {
      key: 'reviewer',
      header: t('performance.reviewer'),
      cell: (r) => r.reviewer?.name ?? t('performance.noReviewer'),
    },
    {
      key: 'rating',
      header: t('performance.rating'),
      cell: (r) => (r.manager?.rating ? <Stars value={r.manager.rating} /> : '—'),
    },
    {
      key: 'status',
      header: t('performance.status'),
      cell: (r) => <Badge tone={REVIEW_TONE[r.status]}>{t(`performance.statuses.${r.status}`)}</Badge>,
    },
    {
      key: 'action',
      header: '',
      className: 'text-end',
      cell: (r) =>
        r.canEditManager ? (
          <Button size="sm" variant="ghost">
            {t('performance.openReview')}
          </Button>
        ) : null,
    },
  ];

  return (
    <>
      <PageHeader title={t('performance.teamTitle')} description={t('performance.teamSubtitle')} />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <StatCard
          label={t('performance.pending')}
          tone="warning"
          value={(rows ?? []).filter((r) => r.canEditManager).length}
        />
        <StatCard
          label={t('performance.completed')}
          tone="success"
          value={(rows ?? []).filter((r) => r.status === 'completed').length}
        />
        <StatCard label={t('performance.averageRating')} tone="brand" value={average ? average.toFixed(1) : '—'} />
      </div>
      <FilterBar>
        {seeAll && (
          <FilterSelect
            label={t('performance.employee')}
            value={scope}
            onChange={(e) => setScope(e.target.value as 'team' | 'all')}
            options={[
              { value: 'team', label: t('performance.scopeTeam') },
              { value: 'all', label: t('performance.scopeAll') },
            ]}
          />
        )}
        {seeAll && (
          <FilterSelect
            label={t('performance.cycle')}
            value={cycleId}
            onChange={(e) => setCycleId(e.target.value)}
            options={[
              { value: '', label: t('performance.allCycles') },
              ...(cycles.data ?? [])
                .filter((c) => c.status !== 'draft')
                .map((c) => ({ value: c.id, label: c.name })),
            ]}
          />
        )}
        <FilterSelect
          label={t('performance.status')}
          value={status}
          onChange={(e) => setStatus(e.target.value as ReviewStatus | '')}
          options={[
            { value: '', label: t('performance.allStatuses') },
            ...REVIEW_STATUSES.map((s) => ({ value: s, label: t(`performance.statuses.${s}`) })),
          ]}
        />
      </FilterBar>
      <Table
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
        onRowClick={(r) => setOpenId(r.id)}
        loading={reviews.isPending}
        error={reviews.isError}
        onRetry={() => reviews.refetch()}
      />
      <ReviewDrawer review={open} showGoals onClose={() => setOpenId(null)} />
    </>
  );
}

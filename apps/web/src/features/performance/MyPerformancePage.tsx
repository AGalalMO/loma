'use client';

import { useState } from 'react';
import { Spinner } from '@/components/icons';
import { Badge, Card, PageHeader, StatCard } from '@/components/ui';
import { useI18n } from '@/lib/i18n/provider';
import { REVIEW_TONE, useMyPerformance } from './api';
import { GoalsCard } from './Goals';
import { ReviewDrawer, Stars } from './ReviewDrawer';

export function MyPerformancePage() {
  const { t, locale } = useI18n();
  const me = useMyPerformance();
  const [openId, setOpenId] = useState<string | null>(null);
  const dateFormat = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' });

  const reviews = me.data?.reviews ?? [];
  const goals = me.data?.goals ?? [];
  const open = reviews.find((r) => r.id === openId) ?? null;
  const cycles = reviews.filter((r) => r.cycle.status !== 'closed').map((r) => ({ id: r.cycle.id, name: r.cycle.name }));
  const activeGoals = goals.filter((g) => g.status !== 'cancelled');
  const avgProgress = activeGoals.length
    ? Math.round(activeGoals.reduce((sum, g) => sum + g.progress, 0) / activeGoals.length)
    : 0;

  return (
    <>
      <PageHeader title={t('performance.myTitle')} description={t('performance.mySubtitle')} />
      {me.isPending ? (
        <div className="flex justify-center p-12">
          <Spinner />
        </div>
      ) : !me.data?.employee ? (
        <Card className="p-6 text-sm text-ink-2">{t('employees.noFile')}</Card>
      ) : (
        <div className="flex flex-col gap-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <StatCard
              label={t('performance.pending')}
              tone="warning"
              value={reviews.filter((r) => r.canEditSelf).length}
            />
            <StatCard label={t('performance.goals')} value={activeGoals.length} />
            <StatCard label={t('performance.progress')} tone="brand" value={`${avgProgress}%`} />
          </div>

          <Card>
            <h2 className="border-b border-line px-5 py-4 text-title font-semibold">{t('performance.reviews')}</h2>
            {reviews.length === 0 ? (
              <p className="px-5 py-8 text-center text-sm text-ink-3">{t('performance.noReviews')}</p>
            ) : (
              <ul className="divide-y divide-line">
                {reviews.map((r) => (
                  <li key={r.id}>
                    <button
                      type="button"
                      onClick={() => setOpenId(r.id)}
                      className="flex w-full flex-wrap items-center justify-between gap-3 px-5 py-4 text-start transition-colors duration-100 hover:bg-surface-low"
                    >
                      <span className="min-w-0">
                        <span className="block font-medium">{r.cycle.name}</span>
                        <span className="block text-[13px] text-ink-2">
                          {t('performance.dueDate')}: {dateFormat.format(new Date(`${r.cycle.dueDate}T00:00:00`))}
                          {' · '}
                          {t('performance.reviewer')}: {r.reviewer?.name ?? t('performance.noReviewer')}
                        </span>
                      </span>
                      <span className="flex items-center gap-3">
                        {r.status === 'completed' && r.manager?.rating && <Stars value={r.manager.rating} />}
                        {r.canEditSelf && <Badge tone="warning">{t('performance.pending')}</Badge>}
                        <Badge tone={REVIEW_TONE[r.status]}>{t(`performance.statuses.${r.status}`)}</Badge>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <GoalsCard goals={goals} canAdd cycles={cycles} />
        </div>
      )}
      <ReviewDrawer review={open} onClose={() => setOpenId(null)} />
    </>
  );
}

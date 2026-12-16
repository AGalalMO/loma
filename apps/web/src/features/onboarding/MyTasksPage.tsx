'use client';

import { Card, PageHeader } from '@/components/ui';
import { useI18n } from '@/lib/i18n/provider';
import { useMyChecklists } from './api';
import { ProgressBar, TaskList } from './ChecklistView';

/** Checklist tasks for the signed-in employee: their own onboarding/offboarding, and their reports'. */
export function MyTasksPage() {
  const { t } = useI18n();
  const lists = useMyChecklists();
  return (
    <>
      <PageHeader title={t('onboarding.myTasks')} description={t('onboarding.myTasksHint')} />
      {lists.isPending ? (
        <p className="text-sm text-ink-3">{t('common.loading')}</p>
      ) : !lists.data?.length ? (
        <Card className="p-6 text-sm text-ink-3">{t('onboarding.noTasks')}</Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {lists.data.map((list) => (
            <Card key={list.id} className="p-4">
              <div className="mb-3 flex items-start justify-between gap-2">
                <div>
                  <p className="font-medium">{list.employee.name}</p>
                  <p className="text-xs text-ink-3">
                    {list.name} · {t('onboarding.startsOn', { date: list.startDate })}
                  </p>
                </div>
                <ProgressBar list={list} />
              </div>
              <TaskList list={list} />
            </Card>
          ))}
        </div>
      )}
    </>
  );
}

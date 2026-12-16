'use client';

import type { ChecklistDto } from '@hrms/shared';
import { Badge, useToast } from '@/components/ui';
import { useErrorText } from '@/lib/errors';
import { useI18n } from '@/lib/i18n/provider';
import { todayIso } from '../timesheet/api';
import { useSetTask } from './api';

export function progressOf(list: ChecklistDto) {
  const done = list.tasks.filter((t) => t.doneAt).length;
  return { done, total: list.tasks.length };
}

export function ProgressBar({ list }: { list: ChecklistDto }) {
  const { done, total } = progressOf(list);
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-28 rounded-full bg-surface-2">
        <div className="h-1.5 rounded-full bg-brand" style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
      </div>
      <span className="text-xs tabular-nums text-ink-3">
        {done}/{total}
      </span>
    </div>
  );
}

/** The tasks of a checklist; the ones the user may complete have a working checkbox. */
export function TaskList({ list }: { list: ChecklistDto }) {
  const { t, formatDateTime } = useI18n();
  const setTask = useSetTask();
  const toast = useToast();
  const errorText = useErrorText();
  const today = todayIso();

  return (
    <ul className="flex flex-col gap-1">
      {list.tasks.map((task) => (
        <li key={task.id} className="flex items-start gap-3 rounded-lg px-2 py-2 hover:bg-surface-low">
          <input
            type="checkbox"
            className="mt-1"
            checked={!!task.doneAt}
            disabled={!task.canComplete || setTask.isPending}
            onChange={(e) =>
              setTask.mutate({ id: task.id, done: e.target.checked }, { onError: (error) => toast(errorText(error)) })
            }
            aria-label={task.title}
          />
          <div className="min-w-0 flex-1">
            <p className={task.doneAt ? 'text-sm text-ink-3 line-through' : 'text-sm'}>{task.title}</p>
            <p className="text-xs text-ink-3">
              {task.doneAt
                ? t('onboarding.doneBy', { name: task.doneBy ?? '—', at: formatDateTime(task.doneAt) })
                : t('onboarding.due', { date: task.dueDate })}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {!task.doneAt && task.dueDate < today && <Badge tone="danger">{t('onboarding.overdue')}</Badge>}
            <Badge>{t(`onboarding.assignees.${task.assignee}`)}</Badge>
          </div>
        </li>
      ))}
    </ul>
  );
}

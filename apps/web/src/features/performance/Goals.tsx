'use client';

import { GOAL_STATUSES, type GoalDto, type GoalStatus } from '@hrms/shared';
import { useState, type FormEvent } from 'react';
import { Spinner } from '@/components/icons';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  Drawer,
  DrawerForm,
  ErrorNote,
  SelectField,
  TextAreaField,
  TextField,
  useToast,
} from '@/components/ui';
import { useErrorText } from '@/lib/errors';
import { useI18n } from '@/lib/i18n/provider';
import { GOAL_TONE, useDeleteGoal, useSaveGoal } from './api';

export interface CycleOption {
  id: string;
  name: string;
}

/** A list of one employee's goals with progress; clicking one opens it in the drawer. */
export function GoalsCard({
  employeeId,
  goals,
  loading,
  canAdd,
  cycles,
  flat,
}: {
  /** Whose goals; left out for the signed-in employee's own. */
  employeeId?: string;
  goals: GoalDto[] | undefined;
  loading?: boolean;
  canAdd: boolean;
  /** Cycles a goal may be tied to. */
  cycles: CycleOption[];
  /** Inside a drawer: no card frame. */
  flat?: boolean;
}) {
  const { t, locale } = useI18n();
  // undefined: closed; null: adding; a goal: editing.
  const [editing, setEditing] = useState<GoalDto | null | undefined>(undefined);
  const dateFormat = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' });

  const body = (
    <>
      <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
        <h2 className="text-title font-semibold">{t('performance.goals')}</h2>
        {canAdd && (
          <Button size="sm" variant="secondary" icon="plus" onClick={() => setEditing(null)}>
            {t('performance.addGoal')}
          </Button>
        )}
      </div>
      {loading ? (
        <div className="flex justify-center p-6">
          <Spinner />
        </div>
      ) : !goals?.length ? (
        <p className="px-5 py-8 text-center text-sm text-ink-3">{t('performance.noGoals')}</p>
      ) : (
        <ul className="divide-y divide-line">
          {goals.map((goal) => (
            <li key={goal.id}>
              <button
                type="button"
                onClick={() => setEditing(goal)}
                className="flex w-full flex-col gap-2 px-5 py-4 text-start transition-colors duration-100 hover:bg-surface-low"
              >
                <span className="flex items-start justify-between gap-3">
                  <span className="min-w-0">
                    <span className="block font-medium">{goal.title}</span>
                    <span className="block text-[13px] text-ink-2">
                      {[
                        goal.cycle?.name,
                        goal.dueDate && dateFormat.format(new Date(`${goal.dueDate}T00:00:00`)),
                        goal.weight ? `${goal.weight}%` : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </span>
                  <Badge tone={GOAL_TONE[goal.status]}>{t(`performance.goalStatuses.${goal.status}`)}</Badge>
                </span>
                <Progress value={goal.progress} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <Drawer
        open={editing !== undefined}
        onClose={() => setEditing(undefined)}
        title={editing ? t('performance.editGoal') : t('performance.addGoal')}
      >
        {editing !== undefined && (
          <GoalForm
            key={editing?.id ?? 'new'}
            goal={editing}
            employeeId={employeeId}
            cycles={cycles}
            onClose={() => setEditing(undefined)}
          />
        )}
      </Drawer>
    </>
  );
  return flat ? <div className="rounded-xl border border-line">{body}</div> : <Card>{body}</Card>;
}

export function Progress({ value }: { value: number }) {
  return (
    <span className="flex items-center gap-3">
      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2">
        <span className="block h-full rounded-full bg-brand" style={{ width: `${value}%` }} />
      </span>
      <span className="w-10 text-end font-mono text-[13px] text-ink-2 tabular-nums">{value}%</span>
    </span>
  );
}

function GoalForm({
  goal,
  employeeId,
  cycles,
  onClose,
}: {
  goal: GoalDto | null;
  employeeId?: string;
  cycles: CycleOption[];
  onClose: () => void;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const errorText = useErrorText();
  const save = useSaveGoal();
  const remove = useDeleteGoal();
  const readOnly = !!goal && !goal.canEdit;
  const [title, setTitle] = useState(goal?.title ?? '');
  const [description, setDescription] = useState(goal?.description ?? '');
  const [cycleId, setCycleId] = useState(goal?.cycle?.id ?? '');
  const [weight, setWeight] = useState(String(goal?.weight ?? 0));
  const [dueDate, setDueDate] = useState(goal?.dueDate ?? '');
  const [progress, setProgress] = useState(goal?.progress ?? 0);
  const [status, setStatus] = useState<GoalStatus>(goal?.status ?? 'not_started');
  const [error, setError] = useState<string | null>(null);
  const [titleMissing, setTitleMissing] = useState(false);
  const [confirming, setConfirming] = useState(false);

  // The goal's own cycle stays selectable even when it is no longer offered (e.g. closed).
  const cycleOptions = goal?.cycle && !cycles.some((c) => c.id === goal.cycle!.id) ? [...cycles, goal.cycle] : cycles;

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (readOnly) return onClose();
    if (!title.trim()) return setTitleMissing(true);
    setError(null);
    const values = {
      title: title.trim(),
      description: description.trim() || null,
      cycleId: cycleId || null,
      weight: Number(weight) || 0,
      dueDate: dueDate || null,
    };
    try {
      await save.mutateAsync(
        goal
          ? { id: goal.id, input: { ...values, progress, status, version: goal.version } }
          : { input: { ...values, employeeId } },
      );
      toast(t('common.saved'));
      onClose();
    } catch (caught) {
      setError(errorText(caught));
    }
  };

  const onDelete = async () => {
    try {
      await remove.mutateAsync(goal!.id);
      toast(t('common.deleted'));
      onClose();
    } catch (caught) {
      setConfirming(false);
      setError(errorText(caught));
    }
  };

  return (
    <>
    <DrawerForm
      onSubmit={onSubmit}
      footer={
        readOnly ? (
          <Button variant="secondary" onClick={onClose}>
            {t('common.close')}
          </Button>
        ) : (
          <>
            {goal && (
              <Button variant="ghost" className="me-auto text-danger hover:bg-danger-soft" onClick={() => setConfirming(true)}>
                {t('performance.deleteGoal')}
              </Button>
            )}
            <Button variant="secondary" onClick={onClose}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" loading={save.isPending}>
              {goal ? t('common.save') : t('common.create')}
            </Button>
          </>
        )
      }
    >
      <fieldset disabled={readOnly} className="flex flex-col gap-4">
        <ErrorNote error={error} />
        <TextField
          label={t('performance.goalTitle')}
          required
          autoFocus={!goal}
          value={title}
          error={titleMissing ? t('common.required') : undefined}
          onChange={(e) => {
            setTitle(e.target.value);
            setTitleMissing(false);
          }}
        />
        <TextAreaField
          label={t('performance.description')}
          rows={3}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
        <SelectField
          label={t('performance.cycle')}
          value={cycleId}
          onChange={(e) => setCycleId(e.target.value)}
          options={[
            { value: '', label: t('performance.noCycle') },
            ...cycleOptions.map((c) => ({ value: c.id, label: c.name })),
          ]}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label={t('performance.weight')}
            type="number"
            min="0"
            max="100"
            value={weight}
            onChange={(e) => setWeight(e.target.value)}
          />
          <TextField
            label={t('performance.dueDate')}
            type="date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
          />
        </div>
        {goal && (
          <>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="goal-progress" className="text-label font-medium">
                {t('performance.progress')}
              </label>
              <div className="flex items-center gap-3">
                <input
                  id="goal-progress"
                  type="range"
                  min="0"
                  max="100"
                  step="5"
                  value={progress}
                  onChange={(e) => setProgress(Number(e.target.value))}
                  className="flex-1 accent-brand"
                />
                <span className="w-12 text-end font-mono text-[13px] tabular-nums">{progress}%</span>
              </div>
            </div>
            <SelectField
              label={t('performance.status')}
              value={status}
              onChange={(e) => setStatus(e.target.value as GoalStatus)}
              options={GOAL_STATUSES.map((s) => ({ value: s, label: t(`performance.goalStatuses.${s}`) }))}
            />
          </>
        )}
      </fieldset>
    </DrawerForm>
      <ConfirmDialog
        open={confirming}
        danger
        title={t('performance.deleteGoal')}
        body={t('performance.deleteGoalBody')}
        confirmLabel={t('performance.deleteGoal')}
        loading={remove.isPending}
        onConfirm={onDelete}
        onClose={() => setConfirming(false)}
      />
    </>
  );
}

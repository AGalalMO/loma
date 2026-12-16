'use client';

import { RATINGS, type PerformanceReviewDto, type ReviewPartDto } from '@hrms/shared';
import { useState } from 'react';
import { Badge, Button, Drawer, DrawerBody, ErrorNote, TextAreaField, useToast } from '@/components/ui';
import { useErrorText } from '@/lib/errors';
import { useI18n } from '@/lib/i18n/provider';
import { REVIEW_TONE, useGoals, useSaveReviewPart } from './api';
import { GoalsCard } from './Goals';

/** One review: the self part, the manager part, and (for the reviewer) the employee's goals. */
export function ReviewDrawer({
  review,
  showGoals,
  onClose,
}: {
  review: PerformanceReviewDto | null;
  /** The reviewer and HR see the employee's goals under the review. */
  showGoals?: boolean;
  onClose: () => void;
}) {
  const { t } = useI18n();
  return (
    <Drawer
      open={!!review}
      onClose={onClose}
      size="lg"
      title={review ? review.employee.name : ''}
      description={review ? `${review.cycle.name} · ${[review.employee.jobTitle, review.employee.department].filter(Boolean).join(' · ')}` : undefined}
    >
      {review && (
        <DrawerBody>
          <div className="flex flex-col gap-6">
            <div className="flex flex-wrap items-center gap-3 text-[13px] text-ink-2">
              <Badge tone={REVIEW_TONE[review.status]}>{t(`performance.statuses.${review.status}`)}</Badge>
              <span>
                {t('performance.reviewer')}: {review.reviewer?.name ?? t('performance.noReviewer')}
              </span>
            </div>
            {review.cycle.selfReview && (
              <Part
                key={`self-${review.version}`}
                title={t('performance.selfPart')}
                review={review}
                part="self"
                data={review.self}
                editable={review.canEditSelf}
                hidden={t('performance.hiddenUntilSelf')}
              />
            )}
            <Part
              key={`manager-${review.version}`}
              title={t('performance.managerPart')}
              review={review}
              part="manager"
              data={review.manager}
              editable={review.canEditManager}
              hidden={t('performance.hiddenUntilDone')}
            />
            {showGoals && <EmployeeGoals review={review} />}
          </div>
        </DrawerBody>
      )}
    </Drawer>
  );
}

function EmployeeGoals({ review }: { review: PerformanceReviewDto }) {
  const goals = useGoals(review.employee.id);
  const cycles = review.cycle.status === 'closed' ? [] : [{ id: review.cycle.id, name: review.cycle.name }];
  return (
    <GoalsCard
      flat
      employeeId={review.employee.id}
      goals={goals.data}
      loading={goals.isPending}
      canAdd={review.canEditManager || (goals.data?.some((g) => g.canEdit) ?? false)}
      cycles={cycles}
    />
  );
}

function Part({
  title,
  review,
  part,
  data,
  editable,
  hidden,
}: {
  title: string;
  review: PerformanceReviewDto;
  part: 'self' | 'manager';
  data: ReviewPartDto | null;
  editable: boolean;
  /** Said when the viewer may not see this part yet. */
  hidden: string;
}) {
  const { t } = useI18n();
  return (
    <section className="rounded-xl border border-line">
      <h3 className="border-b border-line bg-surface-low px-5 py-3 text-title font-semibold">{title}</h3>
      <div className="p-5">
        {editable ? (
          <PartForm review={review} part={part} data={data} />
        ) : !data ? (
          <p className="text-sm text-ink-3">{hidden}</p>
        ) : !data.submittedAt ? (
          <p className="text-sm text-ink-3">{t('performance.notSubmitted')}</p>
        ) : (
          <dl className="flex flex-col gap-4 text-sm">
            <div>
              <dt className="text-label font-medium text-ink-2">{t('performance.rating')}</dt>
              <dd className="mt-1">
                <Stars value={data.rating ?? 0} />
                {data.rating && <span className="ms-2 text-ink-2">{t(ratingKey(data.rating))}</span>}
              </dd>
            </div>
            <Text label={t('performance.strengths')} value={data.strengths} />
            <Text label={t('performance.improvements')} value={data.improvements} />
          </dl>
        )}
      </div>
    </section>
  );
}

function Text({ label, value }: { label: string; value: string | null }) {
  return (
    <div>
      <dt className="text-label font-medium text-ink-2">{label}</dt>
      <dd className="mt-1 whitespace-pre-line">{value || '—'}</dd>
    </div>
  );
}

const ratingKey = (n: number) => `performance.ratings.r${n as 1 | 2 | 3 | 4 | 5}` as const;

export function Stars({ value }: { value: number }) {
  return (
    <span className="text-warning" aria-label={`${value}/5`}>
      {'★'.repeat(value)}
      <span className="text-line">{'★'.repeat(5 - value)}</span>
    </span>
  );
}

function PartForm({
  review,
  part,
  data,
}: {
  review: PerformanceReviewDto;
  part: 'self' | 'manager';
  data: ReviewPartDto | null;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const errorText = useErrorText();
  const save = useSaveReviewPart();
  const [rating, setRating] = useState<number | null>(data?.rating ?? null);
  const [strengths, setStrengths] = useState(data?.strengths ?? '');
  const [improvements, setImprovements] = useState(data?.improvements ?? '');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<'draft' | 'submit' | null>(null);

  const send = async (submit: boolean) => {
    if (submit && rating == null) return setError(t('performance.ratingRequired'));
    setError(null);
    setPending(submit ? 'submit' : 'draft');
    try {
      await save.mutateAsync({
        id: review.id,
        part,
        input: {
          rating,
          strengths: strengths.trim() || null,
          improvements: improvements.trim() || null,
          submit,
          version: review.version,
        },
      });
      toast(t('common.saved'));
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setPending(null);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <ErrorNote error={error} />
      <fieldset>
        <legend className="mb-2 text-label font-medium">{t('performance.rating')}</legend>
        <div className="flex flex-wrap items-center gap-1">
          {RATINGS.map((n) => (
            <button
              key={n}
              type="button"
              aria-label={t(ratingKey(n))}
              title={t(ratingKey(n))}
              aria-pressed={rating === n}
              onClick={() => setRating(n)}
              className={n <= (rating ?? 0) ? 'text-2xl text-warning' : 'text-2xl text-line hover:text-warning/60'}
            >
              ★
            </button>
          ))}
          {rating && <span className="ms-2 text-sm text-ink-2">{t(ratingKey(rating))}</span>}
        </div>
      </fieldset>
      <TextAreaField
        label={t('performance.strengths')}
        rows={4}
        value={strengths}
        onChange={(e) => setStrengths(e.target.value)}
      />
      <TextAreaField
        label={t('performance.improvements')}
        rows={4}
        value={improvements}
        onChange={(e) => setImprovements(e.target.value)}
      />
      <div className="flex flex-wrap items-center justify-end gap-3">
        <span className="me-auto text-[13px] text-ink-3">{t('performance.submitHint')}</span>
        <Button variant="secondary" loading={pending === 'draft'} disabled={!!pending} onClick={() => send(false)}>
          {t('performance.saveDraft')}
        </Button>
        <Button loading={pending === 'submit'} disabled={!!pending} onClick={() => send(true)}>
          {t('performance.submit')}
        </Button>
      </div>
    </div>
  );
}

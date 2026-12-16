'use client';

import { RECOMMENDATIONS, type InterviewDto, type Recommendation } from '@hrms/shared';
import { useState, type FormEvent } from 'react';
import {
  Badge,
  Button,
  Card,
  Drawer,
  DrawerForm,
  ErrorNote,
  PageHeader,
  SelectField,
  TextAreaField,
  useToast,
} from '@/components/ui';
import { useErrorText } from '@/lib/errors';
import { useI18n } from '@/lib/i18n/provider';
import { cvUrl, useApplication, useMyInterviews, useSubmitScorecard } from './api';
import { Scorecards } from './Scorecards';

/** Interviews the signed-in employee sits on, with their scorecard. */
export function MyInterviewsPage() {
  const { t, formatDateTime } = useI18n();
  const list = useMyInterviews();
  const [open, setOpen] = useState<InterviewDto | null>(null);
  // Read once per mount: a render must not read the clock.
  const [now] = useState(() => Date.now());
  const upcoming = (list.data ?? []).filter((i) => i.status === 'scheduled' && Date.parse(i.scheduledAt) >= now).reverse();
  const past = (list.data ?? []).filter((i) => !upcoming.includes(i));

  const group = (title: string, items: InterviewDto[]) => (
    <section className="mb-6">
      <h2 className="mb-2 text-sm font-semibold text-ink-2">{title}</h2>
      {items.length === 0 ? (
        <p className="text-sm text-ink-3">{t('recruitment.noInterviews')}</p>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {items.map((i) => (
            <Card key={i.id} className="p-4">
              <button type="button" className="w-full text-start" onClick={() => setOpen(i)}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-medium">{i.candidateName}</p>
                    <p className="text-sm text-ink-3">{i.jobTitle}</p>
                  </div>
                  <Badge tone={i.status === 'cancelled' ? 'danger' : i.status === 'completed' ? 'success' : 'brand'}>
                    {t(`recruitment.interviewStatuses.${i.status}`)}
                  </Badge>
                </div>
                <p className="mt-2 text-sm">
                  {formatDateTime(i.scheduledAt)} · {t('recruitment.minutes', { count: i.durationMinutes })}
                </p>
                {i.location && <p className="text-sm text-ink-3">{i.location}</p>}
              </button>
            </Card>
          ))}
        </div>
      )}
    </section>
  );

  return (
    <>
      <PageHeader title={t('recruitment.myInterviews')} description={t('recruitment.myInterviewsHint')} />
      {list.isPending ? (
        <p className="text-sm text-ink-3">{t('common.loading')}</p>
      ) : (
        <>
          {group(t('recruitment.upcoming'), upcoming)}
          {group(t('recruitment.past'), past)}
        </>
      )}
      <Drawer open={!!open} onClose={() => setOpen(null)} title={open?.candidateName ?? ''}>
        {open && <ScorecardForm key={open.id} interview={(list.data ?? []).find((i) => i.id === open.id) ?? open} onClose={() => setOpen(null)} />}
      </Drawer>
    </>
  );
}

function ScorecardForm({ interview, onClose }: { interview: InterviewDto; onClose: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const errorText = useErrorText();
  const submit = useSubmitScorecard();
  const app = useApplication(interview.applicationId);
  const mine = interview.panel.find((p) => p.mine);
  const [error, setError] = useState<string | null>(null);
  const [rating, setRating] = useState(mine?.rating ?? 0);
  const [recommendation, setRecommendation] = useState<Recommendation | ''>(mine?.recommendation ?? '');
  const [strengths, setStrengths] = useState(mine?.strengths ?? '');
  const [concerns, setConcerns] = useState(mine?.concerns ?? '');
  const cancelled = interview.status === 'cancelled';

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!rating || !recommendation) {
      setError(t('recruitment.scoreRequired'));
      return;
    }
    try {
      await submit.mutateAsync({ id: interview.id, input: { rating, recommendation, strengths, concerns } });
      toast(t('common.saved'));
      onClose();
    } catch (caught) {
      setError(errorText(caught));
    }
  };

  return (
    <DrawerForm
      onSubmit={onSubmit}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.close')}
          </Button>
          {!cancelled && (
            <Button type="submit" loading={submit.isPending}>
              {t('recruitment.submitScore')}
            </Button>
          )}
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-sm text-ink-3">{interview.jobTitle}</p>
        {app.data?.candidate.cv && (
          <a className="text-sm text-brand underline" href={cvUrl(app.data.candidate.id)} target="_blank" rel="noreferrer">
            {t('recruitment.cv')}: {app.data.candidate.cv.fileName}
          </a>
        )}
        <ErrorNote error={error} />
        {!cancelled && (
          <>
            <fieldset>
              <legend className="mb-2 text-sm font-medium">{t('recruitment.rating')}</legend>
              <div className="flex gap-1">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    aria-label={String(n)}
                    aria-pressed={rating === n}
                    onClick={() => setRating(n)}
                    className={n <= rating ? 'text-2xl text-warning' : 'text-2xl text-ink-3'}
                  >
                    ★
                  </button>
                ))}
              </div>
            </fieldset>
            <SelectField
              label={t('recruitment.recommendation')}
              value={recommendation}
              onChange={(e) => setRecommendation(e.target.value as Recommendation)}
              options={[
                { value: '', label: '—' },
                ...RECOMMENDATIONS.map((r) => ({ value: r, label: t(`recruitment.recommendations.${r}`) })),
              ]}
            />
            <TextAreaField label={t('recruitment.strengths')} rows={4} value={strengths} onChange={(e) => setStrengths(e.target.value)} />
            <TextAreaField label={t('recruitment.concerns')} rows={4} value={concerns} onChange={(e) => setConcerns(e.target.value)} />
          </>
        )}
        <div>
          <h3 className="text-sm font-semibold">{t('recruitment.panel')}</h3>
          <Scorecards panel={interview.panel} />
        </div>
      </div>
    </DrawerForm>
  );
}

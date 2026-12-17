'use client';

import { APPLICATION_SOURCES, type ApplicationSource } from '@hrms/shared';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Button, Card, Checkbox, ErrorNote, TextField } from '@/components/ui';
import { ApiError } from '@/lib/api';
import { useI18n } from '@/lib/i18n/provider';
import { useApplyToJob, useCareers, usePublicJob } from './api';
import { PublicShell } from './PublicShell';

/** One job and its apply form. `?source=linkedin` (from the share link) is kept with the application. */
export function JobPage() {
  const { t } = useI18n();
  const { slug, id } = useParams<{ slug: string; id: string }>();
  const search = useSearchParams();
  const embedded = search.get('embed') === '1';
  const raw = search.get('source') ?? (embedded ? 'website' : 'careers');
  const source: ApplicationSource = (APPLICATION_SOURCES as readonly string[]).includes(raw) ? (raw as ApplicationSource) : 'careers';
  const careers = useCareers(slug);
  const job = usePublicJob(slug, id);

  const back = `/careers/${slug}${embedded ? '?embed=1' : ''}`;
  return (
    <PublicShell title={careers.data?.company.name} embedded={embedded}>
      <Link href={back} className="mb-4 inline-block text-sm text-brand">
        ← {t('careers.allJobs')}
      </Link>
      {job.isError && <p className="text-sm text-ink-3">{t('careers.jobClosed')}</p>}
      {job.data && (
        <>
          <h1 className="text-headline font-semibold">{job.data.title}</h1>
          <p className="mb-6 text-sm text-ink-3">
            {[job.data.department, job.data.location, t(`employees.contractTypes.${job.data.contractType}`)]
              .filter(Boolean)
              .join(' · ')}
          </p>
          {job.data.description && <p className="mb-8 whitespace-pre-line text-sm leading-relaxed">{job.data.description}</p>}
          <ApplyForm slug={slug} id={id} source={source} company={careers.data?.company.name ?? ''} />
        </>
      )}
    </PublicShell>
  );
}

function ApplyForm({ slug, id, source, company }: { slug: string; id: string; source: ApplicationSource; company: string }) {
  const { t } = useI18n();
  const apply = useApplyToJob(slug, id);
  const [error, setError] = useState<string | null>(null);
  const [consent, setConsent] = useState(false);

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    const form = new FormData(event.currentTarget);
    const cv = form.get('cv');
    if (!(cv instanceof File) || cv.size === 0) {
      setError(t('careers.cvRequired'));
      return;
    }
    if (!consent) {
      setError(t('careers.consentRequired'));
      return;
    }
    form.set('source', source);
    form.set('consent', 'true');
    try {
      await apply.mutateAsync(form);
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.errorCode === 'already_applied'
            ? t('careers.alreadyApplied')
            : caught.errorCode === 'file_type' || caught.errorCode === 'no_file' || caught.status === 413
              ? t('careers.cvInvalid')
              : caught.status === 429
                ? t('errors.tooMany')
                : caught.status === 400
                  ? t('careers.checkFields')
                  : t('errors.generic')
          : t('errors.generic'),
      );
    }
  };

  if (apply.isSuccess) {
    return (
      <Card className="p-6 text-center">
        <p className="text-title font-semibold">{t('careers.thanks')}</p>
        <p className="mt-1 text-sm text-ink-2">{t('careers.thanksHint', { company })}</p>
      </Card>
    );
  }

  return (
    <Card className="p-5">
      <h2 className="mb-4 text-title font-semibold">{t('careers.apply')}</h2>
      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        <ErrorNote error={error} />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label={t('employees.firstName')} name="firstName" required autoComplete="given-name" />
          <TextField label={t('employees.lastName')} name="lastName" required autoComplete="family-name" />
          <TextField label={t('recruitment.email')} name="email" type="email" required dir="ltr" autoComplete="email" />
          <TextField label={t('careers.phone')} name="phone" type="tel" dir="ltr" autoComplete="tel" />
        </div>
        <TextField label={t('careers.linkedin')} name="linkedinUrl" type="url" dir="ltr" placeholder="https://www.linkedin.com/in/…" />
        <TextField
          label={t('recruitment.cv')}
          name="cv"
          type="file"
          required
          accept="application/pdf,image/jpeg,image/png,image/webp"
          hint={t('careers.cvHint')}
        />
        <Checkbox
          label={t('careers.consent', { company })}
          checked={consent}
          onChange={(e) => setConsent(e.target.checked)}
        />
        <div className="flex justify-end">
          <Button type="submit" loading={apply.isPending}>
            {t('careers.submit')}
          </Button>
        </div>
      </form>
    </Card>
  );
}

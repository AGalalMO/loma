'use client';

import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { Card } from '@/components/ui';
import { useI18n } from '@/lib/i18n/provider';
import { useCareers } from './api';
import { PublicShell } from './PublicShell';

/** A company's open jobs, for anyone; `?embed=1` for an iframe on the company's website. */
export function CareersPage() {
  const { t } = useI18n();
  const { slug } = useParams<{ slug: string }>();
  const search = useSearchParams();
  const embedded = search.get('embed') === '1';
  const source = search.get('source') ?? (embedded ? 'website' : null);
  const careers = useCareers(slug);

  if (careers.isError) {
    return (
      <PublicShell embedded={embedded}>
        <p className="text-sm text-ink-3">{t('careers.notFound')}</p>
      </PublicShell>
    );
  }
  const data = careers.data;
  return (
    <PublicShell title={data?.company.name} embedded={embedded}>
      <h1 className="mb-1 text-headline font-semibold">{t('careers.openPositions')}</h1>
      <p className="mb-6 text-sm text-ink-3">{data && t('careers.count', { count: data.jobs.length })}</p>
      {!data && <p className="text-sm text-ink-3">{t('common.loading')}</p>}
      {data?.jobs.length === 0 && <p className="text-sm text-ink-3">{t('careers.noJobs')}</p>}
      <div className="flex flex-col gap-3">
        {data?.jobs.map((job) => (
          <Link
            key={job.id}
            href={`/careers/${slug}/jobs/${job.id}${source ? `?source=${source}` : ''}${embedded ? `${source ? '&' : '?'}embed=1` : ''}`}
          >
            <Card className="p-4 transition-colors hover:border-brand">
              <p className="font-medium">{job.title}</p>
              <p className="text-sm text-ink-3">
                {[job.department, job.location, t(`employees.contractTypes.${job.contractType}`)].filter(Boolean).join(' · ')}
              </p>
            </Card>
          </Link>
        ))}
      </div>
    </PublicShell>
  );
}

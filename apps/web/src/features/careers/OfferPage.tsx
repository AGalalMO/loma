'use client';

import { useParams } from 'next/navigation';
import { useState } from 'react';
import { Badge, Button, Card, ErrorNote } from '@/components/ui';
import { useErrorText } from '@/lib/errors';
import { useI18n } from '@/lib/i18n/provider';
import { useOffer, useRespondToOffer } from './api';
import { PublicShell } from './PublicShell';

/** The candidate's offer, opened from the link in their email or SMS; they accept or decline it once. */
export function OfferPage() {
  const { t, locale, formatDateTime } = useI18n();
  const { token } = useParams<{ token: string }>();
  const offer = useOffer(token);
  const respond = useRespondToOffer(token);
  const errorText = useErrorText();
  const [error, setError] = useState<string | null>(null);

  const answer = async (decision: 'accept' | 'decline') => {
    setError(null);
    try {
      await respond.mutateAsync({ decision });
    } catch (caught) {
      setError(errorText(caught));
    }
  };

  const o = offer.data;
  const money = (amount: number) =>
    `${new Intl.NumberFormat(locale).format(amount)}${o?.currency ? ` ${o.currency}` : ''}`;
  const day = (iso: string) =>
    new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));

  return (
    <PublicShell title={o?.companyName}>
      {offer.isError && <p className="text-sm text-ink-3">{t('careers.offerNotFound')}</p>}
      {o && (
        <Card className="flex flex-col gap-4 p-6">
          <div className="flex items-start justify-between gap-3">
            <h1 className="text-headline font-semibold">{t('careers.offerTitle', { job: o.jobTitle })}</h1>
            {o.status !== 'sent' && (
              <Badge tone={o.status === 'accepted' ? 'success' : 'danger'}>{t(`recruitment.offerStatuses.${o.status}`)}</Badge>
            )}
          </div>
          <p className="text-sm">{t('careers.offerIntro', { name: o.candidateName, company: o.companyName, job: o.jobTitle })}</p>
          <dl className="grid gap-3 rounded-xl bg-surface-low p-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-ink-3">{t('recruitment.offerSalary')}</dt>
              <dd className="font-medium">{o.salary != null ? money(o.salary) : '—'}</dd>
            </div>
            <div>
              <dt className="text-ink-3">{t('recruitment.offerStart')}</dt>
              <dd className="font-medium">{o.startDate ? day(o.startDate) : '—'}</dd>
            </div>
          </dl>
          <ErrorNote error={error} />
          {o.status === 'sent' ? (
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="secondary" onClick={() => answer('decline')} loading={respond.isPending && respond.variables?.decision === 'decline'}>
                {t('careers.decline')}
              </Button>
              <Button onClick={() => answer('accept')} loading={respond.isPending && respond.variables?.decision === 'accept'}>
                {t('careers.accept')}
              </Button>
            </div>
          ) : (
            <p className="text-sm text-ink-2">
              {t(o.status === 'accepted' ? 'careers.acceptedNote' : 'careers.declinedNote', {
                at: formatDateTime(o.respondedAt),
                company: o.companyName,
              })}
            </p>
          )}
        </Card>
      )}
    </PublicShell>
  );
}

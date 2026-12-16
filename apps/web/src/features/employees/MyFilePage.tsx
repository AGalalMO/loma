'use client';

import { Badge, Card, PageHeader } from '@/components/ui';
import { Spinner } from '@/components/icons';
import { useI18n } from '@/lib/i18n/provider';
import { useMyEmployee } from './api';
import { documentUrl, useMyDocuments } from '../documents/api';
import { ExpiryBadge } from '../documents/ExpiryBadge';
import { STATUS_TONE } from './EmployeesPage';

/** The signed-in employee's own file, read-only. */
export function MyFilePage() {
  const { t } = useI18n();
  const mine = useMyEmployee();
  const e = mine.data?.employee;

  return (
    <>
      <PageHeader title={t('employees.myFile')} />
      {mine.isPending ? (
        <div className="flex justify-center p-6">
          <Spinner />
        </div>
      ) : mine.isError ? (
        <p className="text-sm text-danger">{t('common.loadFailed')}</p>
      ) : !e ? (
        <Card className="p-6 text-sm text-ink-2">{t('employees.noFile')}</Card>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card className="p-5">
            <div className="mb-4 flex items-start justify-between gap-2">
              <div>
                <p className="text-lg font-semibold">{e.fullName}</p>
                <p className="text-sm text-ink-3">{e.jobTitle?.name ?? '—'}</p>
              </div>
              <Badge tone={STATUS_TONE[e.status]}>{t(`employees.statuses.${e.status}`)}</Badge>
            </div>
            <Details
              rows={[
                [t('employees.employeeNo'), e.employeeNo],
                [t('employees.department'), e.department?.name],
                [t('employees.manager'), e.manager?.name],
                [t('employees.hireDate'), e.hireDate],
                [t('employees.contractType'), t(`employees.contractTypes.${e.contractType}`)],
              ]}
            />
          </Card>
          <Card className="p-5">
            <h2 className="mb-4 font-semibold">{t('employees.personal')}</h2>
            <Details
              rows={[
                [t('employees.workEmail'), e.workEmail],
                [t('employees.phone'), e.phone],
                [t('employees.birthDate'), e.birthDate],
                [t('employees.nationalId'), e.nationalId],
                [t('employees.address'), e.address],
              ]}
            />
          </Card>
          <MyDocuments />
        </div>
      )}
    </>
  );
}

function Details({ rows }: { rows: [string, string | null | undefined][] }) {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-ink-3">{label}</dt>
          <dd>{value || '—'}</dd>
        </div>
      ))}
    </dl>
  );
}

function MyDocuments() {
  const { t } = useI18n();
  const docs = useMyDocuments();
  return (
    <Card className="p-5 lg:col-span-2">
      <h2 className="mb-4 font-semibold">{t('documents.mine')}</h2>
      {!docs.data?.length ? (
        <p className="text-sm text-ink-3">{t('documents.none')}</p>
      ) : (
        <ul className="divide-y divide-line text-sm">
          {docs.data.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <div>
                <a className="font-medium text-brand underline" href={documentUrl(d.id)} target="_blank" rel="noreferrer">
                  {d.title}
                </a>
                <p className="text-xs text-ink-3">{t(`documents.categories.${d.category}`)}</p>
              </div>
              <ExpiryBadge date={d.expiryDate} />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

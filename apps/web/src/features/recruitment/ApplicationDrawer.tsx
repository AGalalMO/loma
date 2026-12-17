'use client';

import {
  APPLICATION_STAGES,
  CONTRACT_TYPES,
  type ApplicationDto,
  type ApplicationStage,
  type ContractType,
  type InterviewDto,
} from '@hrms/shared';
import { useState, type FormEvent } from 'react';
import {
  Badge,
  Button,
  Drawer,
  DrawerBody,
  DrawerForm,
  ErrorNote,
  SelectField,
  TextAreaField,
  TextField,
  useToast,
} from '@/components/ui';
import { useErrorText } from '@/lib/errors';
import { useI18n } from '@/lib/i18n/provider';
import { can, useMe } from '@/lib/session';
import { useEmployees } from '../employees/api';
import { useOrgUnits } from '../organization/api';
import { todayIso } from '../timesheet/api';
import {
  OFFER_TONE,
  STAGE_TONE,
  cvUrl,
  fromLocalInput,
  toLocalInput,
  useApplication,
  useHire,
  useSaveInterview,
  useSendOffer,
  useUpdateApplication,
} from './api';
import { printOffer } from './printOffer';
import { Scorecards } from './Scorecards';

type Mode = { kind: 'main' } | { kind: 'interview'; interview: InterviewDto | null } | { kind: 'hire' };

export function ApplicationDrawer({ id, onClose }: { id: string | undefined; onClose: () => void }) {
  const { t } = useI18n();
  return (
    <Drawer open={!!id} onClose={onClose} title={t('recruitment.application')} size="lg">
      {id && <ApplicationView key={id} id={id} />}
    </Drawer>
  );
}

function ApplicationView({ id }: { id: string }) {
  const { t } = useI18n();
  const { data: me } = useMe();
  const canManage = can(me, 'recruitment.candidates.manage');
  const app = useApplication(id);
  const [mode, setMode] = useState<Mode>({ kind: 'main' });

  if (!app.data) {
    return (
      <DrawerBody>
        <p className="text-sm text-ink-3">{app.isError ? t('common.loadFailed') : t('common.loading')}</p>
      </DrawerBody>
    );
  }
  const a = app.data;
  const back = () => setMode({ kind: 'main' });

  if (mode.kind === 'interview')
    return (
      <InterviewForm key={mode.interview?.id ?? 'new'} app={a} interview={mode.interview} onDone={back} />
    );
  if (mode.kind === 'hire') return <HireForm app={a} onDone={back} />;

  return (
    <DrawerBody>
      <div className="flex flex-col gap-6">
        <section>
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-lg font-semibold">{a.candidate.fullName}</p>
              <p className="text-sm text-ink-3">{a.job.title}</p>
            </div>
            <Badge tone={STAGE_TONE[a.stage]}>{t(`recruitment.stages.${a.stage}`)}</Badge>
          </div>
          <dl className="mt-3 grid gap-x-4 gap-y-1 text-sm sm:grid-cols-2">
            <dd dir="ltr" className="text-start">
              {a.candidate.email}
            </dd>
            {a.candidate.phone && (
              <dd dir="ltr" className="text-start">
                {a.candidate.phone}
              </dd>
            )}
            {a.source ? (
              <dd>
                {t('recruitment.source')}: {t(`recruitment.sources.${a.source}`)}
              </dd>
            ) : (
              a.candidate.source && (
                <dd>
                  {t('recruitment.source')}: {a.candidate.source}
                </dd>
              )
            )}
            {a.candidate.linkedinUrl && (
              <dd>
                <a
                  className="text-brand underline"
                  href={a.candidate.linkedinUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  LinkedIn
                </a>
              </dd>
            )}
            {a.candidate.cv && (
              <dd>
                <a
                  className="text-brand underline"
                  href={cvUrl(a.candidate.id)}
                  target="_blank"
                  rel="noreferrer"
                >
                  {t('recruitment.cv')}: {a.candidate.cv.fileName}
                </a>
              </dd>
            )}
          </dl>
          {a.candidate.notes && (
            <p className="mt-2 whitespace-pre-line text-sm text-ink-2">{a.candidate.notes}</p>
          )}
        </section>

        {canManage && a.stage !== 'hired' && (
          <StageForm key={a.version} app={a} onHire={() => setMode({ kind: 'hire' })} />
        )}
        {(a.stage === 'offer' || a.offerStatus) && <OfferPanel app={a} canManage={canManage} />}
        {a.stage === 'hired' && (
          <p className="rounded-lg bg-success-soft p-3 text-sm text-success">{t('recruitment.hiredNote')}</p>
        )}

        <section>
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-sm font-semibold">
              {t('recruitment.interviews')}
              {a.averageRating != null && (
                <span className="ms-2 font-normal text-ink-3">★ {a.averageRating}</span>
              )}
            </h3>
            {canManage && a.stage !== 'hired' && a.stage !== 'rejected' && a.stage !== 'withdrawn' && (
              <Button
                variant="secondary"
                icon="plus"
                onClick={() => setMode({ kind: 'interview', interview: null })}
              >
                {t('recruitment.schedule')}
              </Button>
            )}
          </div>
          {a.interviews.length === 0 && <p className="text-sm text-ink-3">{t('recruitment.noInterviews')}</p>}
          <div className="flex flex-col gap-3">
            {a.interviews.map((i) => (
              <InterviewCard
                key={i.id}
                interview={i}
                onEdit={canManage ? () => setMode({ kind: 'interview', interview: i }) : undefined}
              />
            ))}
          </div>
        </section>

        <Messages app={a} />
      </div>
    </DrawerBody>
  );
}

/** The offer: send it (email/SMS with an accept/decline link), its answer, and a printable letter. */
function OfferPanel({ app, canManage }: { app: ApplicationDto; canManage: boolean }) {
  const { t, locale, dir, formatDateTime } = useI18n();
  const toast = useToast();
  const errorText = useErrorText();
  const send = useSendOffer();
  const ready = app.offerSalary != null && !!app.offerStartDate;

  const onSend = async () => {
    try {
      await send.mutateAsync({ id: app.id, version: app.version });
      toast(t('recruitment.offerSentToast'));
    } catch (caught) {
      toast(errorText(caught));
    }
  };

  return (
    <section className="rounded-xl border border-line p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">{t('recruitment.offer')}</h3>
        {app.offerStatus ? (
          <Badge tone={OFFER_TONE[app.offerStatus]}>
            {t(`recruitment.offerStatuses.${app.offerStatus}`)}
          </Badge>
        ) : (
          <Badge tone="neutral">{t('recruitment.offerNotSent')}</Badge>
        )}
      </div>
      <p className="text-sm text-ink-2">
        {app.offerSentAt && t('recruitment.offerSentAt', { at: formatDateTime(app.offerSentAt) })}
        {app.offerRespondedAt &&
          ` · ${t('recruitment.offerAnsweredAt', { at: formatDateTime(app.offerRespondedAt) })}`}
      </p>
      {!ready && app.stage === 'offer' && (
        <p className="mt-1 text-xs text-ink-3">{t('recruitment.offerFillFirst')}</p>
      )}
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        {ready && (
          <Button variant="secondary" icon="download" onClick={() => printOffer(app, t, locale, dir)}>
            {t('recruitment.printOffer')}
          </Button>
        )}
        {canManage && app.stage === 'offer' && app.offerStatus !== 'accepted' && (
          <Button onClick={onSend} loading={send.isPending} disabled={!ready}>
            {app.offerStatus ? t('recruitment.resendOffer') : t('recruitment.sendOffer')}
          </Button>
        )}
      </div>
    </section>
  );
}

/** Emails and SMS sent to the candidate about this application. */
function Messages({ app }: { app: ApplicationDto }) {
  const { t, formatDateTime } = useI18n();
  if (!app.messages.length) return null;
  return (
    <section>
      <h3 className="mb-2 text-sm font-semibold">{t('recruitment.messages')}</h3>
      <ul className="flex flex-col divide-y divide-line rounded-xl border border-line">
        {app.messages.map((m) => (
          <li key={m.id} className="flex items-start justify-between gap-3 p-3 text-sm">
            <details className="min-w-0 flex-1">
              <summary className="cursor-pointer list-none">
                <p className="font-medium">
                  {t(`recruitment.messageKeys.${m.key}`)} · {t(`recruitment.channels.${m.channel}`)}
                </p>
                <p dir="ltr" className="truncate text-start text-xs text-ink-3">
                  {m.recipient} · {formatDateTime(m.createdAt)}
                </p>
              </summary>
              {m.subject && <p className="mt-2 text-xs font-medium">{m.subject}</p>}
              <p className="mt-1 whitespace-pre-wrap rounded-lg bg-surface-low p-2 text-xs">{m.body}</p>
            </details>
            <span title={m.error ?? undefined}>
              <Badge tone={m.status === 'sent' ? 'success' : m.status === 'failed' ? 'danger' : 'neutral'}>
                {t(`recruitment.messageStatuses.${m.status}`)}
              </Badge>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function InterviewCard({ interview, onEdit }: { interview: InterviewDto; onEdit?: () => void }) {
  const { t, formatDateTime } = useI18n();
  return (
    <div className="rounded-xl border border-line p-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-sm font-medium">{formatDateTime(interview.scheduledAt)}</p>
          <p className="text-xs text-ink-3">
            {t('recruitment.minutes', { count: interview.durationMinutes })}
            {interview.location && ` · ${interview.location}`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge
            tone={
              interview.status === 'cancelled'
                ? 'danger'
                : interview.status === 'completed'
                  ? 'success'
                  : 'brand'
            }
          >
            {t(`recruitment.interviewStatuses.${interview.status}`)}
          </Badge>
          {onEdit && (
            <Button variant="secondary" onClick={onEdit}>
              {t('common.edit')}
            </Button>
          )}
        </div>
      </div>
      <Scorecards panel={interview.panel} />
    </div>
  );
}

function StageForm({ app, onHire }: { app: ApplicationDto; onHire: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const errorText = useErrorText();
  const update = useUpdateApplication();
  const [error, setError] = useState<string | null>(null);
  const [stage, setStage] = useState<Exclude<ApplicationStage, 'hired'>>(
    app.stage as Exclude<ApplicationStage, 'hired'>,
  );
  const [rejectReason, setRejectReason] = useState(app.rejectReason ?? '');
  const [salary, setSalary] = useState(app.offerSalary != null ? String(app.offerSalary) : '');
  const [startDate, setStartDate] = useState(app.offerStartDate ?? '');
  const [notes, setNotes] = useState(app.notes ?? '');

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    try {
      await update.mutateAsync({
        id: app.id,
        input: {
          stage,
          rejectReason,
          offerSalary: salary ? Number(salary) : null,
          offerStartDate: startDate,
          notes,
          version: app.version,
        },
      });
      toast(t('common.saved'));
    } catch (caught) {
      setError(errorText(caught));
    }
  };

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3 rounded-xl border border-line p-3">
      <ErrorNote error={error} />
      <SelectField
        label={t('recruitment.stage')}
        value={stage}
        onChange={(e) => setStage(e.target.value as typeof stage)}
        options={APPLICATION_STAGES.filter((s) => s !== 'hired').map((s) => ({
          value: s,
          label: t(`recruitment.stages.${s}`),
        }))}
      />
      {stage === 'rejected' && (
        <TextField
          label={t('recruitment.rejectReason')}
          value={rejectReason}
          onChange={(e) => setRejectReason(e.target.value)}
        />
      )}
      {stage === 'offer' && (
        <div className="grid gap-3 sm:grid-cols-2">
          <TextField
            label={t('recruitment.offerSalary')}
            type="number"
            min="0"
            value={salary}
            onChange={(e) => setSalary(e.target.value)}
          />
          <TextField
            label={t('recruitment.offerStart')}
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
          />
        </div>
      )}
      <TextAreaField
        label={t('recruitment.notes')}
        rows={3}
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
      />
      <div className="flex flex-wrap justify-end gap-2">
        {app.stage === 'offer' && (
          <Button variant="secondary" icon="check" onClick={onHire}>
            {t('recruitment.hire')}
          </Button>
        )}
        <Button type="submit" loading={update.isPending}>
          {t('common.save')}
        </Button>
      </div>
    </form>
  );
}

function InterviewForm({
  app,
  interview,
  onDone,
}: {
  app: ApplicationDto;
  interview: InterviewDto | null;
  onDone: () => void;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const errorText = useErrorText();
  const save = useSaveInterview();
  const employees = useEmployees({ page: 1, pageSize: 100, status: 'active' });
  const [error, setError] = useState<string | null>(null);
  const [at, setAt] = useState(interview ? toLocalInput(interview.scheduledAt) : '');
  const [duration, setDuration] = useState(String(interview?.durationMinutes ?? 60));
  const [location, setLocation] = useState(interview?.location ?? '');
  const [status, setStatus] = useState(interview?.status ?? 'scheduled');
  const [panel, setPanel] = useState<string[]>(interview?.panel.map((p) => p.interviewerId) ?? []);

  const people = [
    ...(employees.data?.items ?? []).map((e) => ({ id: e.id, name: e.fullName })),
    ...(interview?.panel ?? [])
      .filter((p) => !employees.data?.items.some((e) => e.id === p.interviewerId))
      .map((p) => ({ id: p.interviewerId, name: p.interviewerName })),
  ];

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!at || panel.length === 0) {
      setError(t('recruitment.interviewRequired'));
      return;
    }
    const values = {
      scheduledAt: fromLocalInput(at),
      durationMinutes: Number(duration) || 60,
      location,
      interviewerIds: panel,
    };
    try {
      if (interview) {
        await save.mutateAsync({
          id: interview.id,
          input: { ...values, status, version: interview.version },
        });
      } else {
        await save.mutateAsync({ input: { ...values, applicationId: app.id } });
      }
      toast(t('common.saved'));
      onDone();
    } catch (caught) {
      setError(errorText(caught));
    }
  };

  return (
    <DrawerForm
      onSubmit={onSubmit}
      footer={
        <>
          <Button variant="secondary" onClick={onDone}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" loading={save.isPending}>
            {interview ? t('common.save') : t('recruitment.schedule')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-sm text-ink-3">
          {app.candidate.fullName} · {app.job.title}
        </p>
        <ErrorNote error={error} />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label={t('recruitment.when')}
            type="datetime-local"
            required
            value={at}
            onChange={(e) => setAt(e.target.value)}
          />
          <TextField
            label={t('recruitment.duration')}
            type="number"
            min="5"
            step="5"
            value={duration}
            onChange={(e) => setDuration(e.target.value)}
          />
        </div>
        <TextField
          label={t('recruitment.where')}
          value={location}
          onChange={(e) => setLocation(e.target.value)}
        />
        {interview && (
          <SelectField
            label={t('recruitment.status')}
            value={status}
            onChange={(e) => setStatus(e.target.value as typeof status)}
            options={(['scheduled', 'completed', 'cancelled'] as const).map((s) => ({
              value: s,
              label: t(`recruitment.interviewStatuses.${s}`),
            }))}
          />
        )}
        <fieldset>
          <legend className="mb-2 text-sm font-medium">{t('recruitment.panel')}</legend>
          <div className="grid max-h-72 gap-1 overflow-y-auto rounded-xl border border-line p-2 sm:grid-cols-2">
            {people.map((p) => (
              <label
                key={p.id}
                className="flex items-center gap-2 rounded px-2 py-1 text-sm hover:bg-surface-low"
              >
                <input
                  type="checkbox"
                  checked={panel.includes(p.id)}
                  onChange={(e) =>
                    setPanel(e.target.checked ? [...panel, p.id] : panel.filter((x) => x !== p.id))
                  }
                />
                {p.name}
              </label>
            ))}
          </div>
        </fieldset>
      </div>
    </DrawerForm>
  );
}

function HireForm({ app, onDone }: { app: ApplicationDto; onDone: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const errorText = useErrorText();
  const hire = useHire();
  const departments = useOrgUnits('departments');
  const titles = useOrgUnits('job-titles');
  const employees = useEmployees({ page: 1, pageSize: 100, status: 'active' });
  const [error, setError] = useState<string | null>(null);
  const [employeeNo, setEmployeeNo] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [jobTitleId, setJobTitleId] = useState('');
  const [managerId, setManagerId] = useState('');
  const [hireDate, setHireDate] = useState(app.offerStartDate ?? todayIso());
  const [contractType, setContractType] = useState<ContractType>('full_time');
  const [workEmail, setWorkEmail] = useState('');

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!employeeNo.trim()) {
      setError(t('common.required'));
      return;
    }
    try {
      await hire.mutateAsync({
        id: app.id,
        input: {
          employeeNo,
          departmentId,
          jobTitleId,
          managerId,
          hireDate,
          contractType,
          workEmail,
          version: app.version,
        },
      });
      toast(t('recruitment.hired'));
      onDone();
    } catch (caught) {
      setError(errorText(caught));
    }
  };

  return (
    <DrawerForm
      onSubmit={onSubmit}
      footer={
        <>
          <Button variant="secondary" onClick={onDone}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" loading={hire.isPending}>
            {t('recruitment.hire')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-sm text-ink-2">{t('recruitment.hireHint', { name: app.candidate.fullName })}</p>
        <ErrorNote error={error} />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label={t('employees.employeeNo')}
            required
            autoFocus
            dir="ltr"
            value={employeeNo}
            onChange={(e) => setEmployeeNo(e.target.value)}
          />
          <TextField
            label={t('recruitment.hireDate')}
            type="date"
            required
            value={hireDate}
            onChange={(e) => setHireDate(e.target.value)}
          />
          <SelectField
            label={t('employees.department')}
            value={departmentId}
            onChange={(e) => setDepartmentId(e.target.value)}
            options={[
              { value: '', label: '—' },
              ...(departments.data ?? []).map((d) => ({ value: d.id, label: d.name })),
            ]}
          />
          <SelectField
            label={t('employees.jobTitle')}
            value={jobTitleId}
            onChange={(e) => setJobTitleId(e.target.value)}
            options={[
              { value: '', label: '—' },
              ...(titles.data ?? []).map((d) => ({ value: d.id, label: d.name })),
            ]}
          />
          <SelectField
            label={t('recruitment.manager')}
            value={managerId}
            onChange={(e) => setManagerId(e.target.value)}
            options={[
              { value: '', label: '—' },
              ...(employees.data?.items ?? []).map((e) => ({ value: e.id, label: e.fullName })),
            ]}
          />
          <SelectField
            label={t('employees.contractType')}
            value={contractType}
            onChange={(e) => setContractType(e.target.value as ContractType)}
            options={CONTRACT_TYPES.map((c) => ({ value: c, label: t(`employees.contractTypes.${c}`) }))}
          />
          <TextField
            label={t('recruitment.workEmail')}
            hint={t('recruitment.workEmailHint')}
            type="email"
            dir="ltr"
            containerClassName="sm:col-span-2"
            value={workEmail}
            onChange={(e) => setWorkEmail(e.target.value)}
          />
        </div>
      </div>
    </DrawerForm>
  );
}

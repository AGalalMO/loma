'use client';

import {
  CONTRACT_TYPES,
  JOB_STATUSES,
  type ApplicationDto,
  type ApplicationStage,
  type JobDto,
  type JobStatus,
} from '@hrms/shared';
import { useState, type FormEvent } from 'react';
import {
  Badge,
  Button,
  Card,
  Checkbox,
  Drawer,
  DrawerForm,
  ErrorNote,
  PageHeader,
  SelectField,
  Table,
  TextAreaField,
  TextField,
  useToast,
  type Column,
} from '@/components/ui';
import { useErrorText } from '@/lib/errors';
import { useI18n } from '@/lib/i18n/provider';
import { can, useMe } from '@/lib/session';
import { useEmployees } from '../employees/api';
import { useOrgUnits } from '../organization/api';
import { ApplicationDrawer } from './ApplicationDrawer';
import {
  JOB_TONE,
  OFFER_TONE,
  PIPELINE,
  STAGE_TONE,
  careersLinks,
  linkedInShareUrl,
  useJobs,
  usePipeline,
  useSaveJob,
  useUpdateApplication,
} from './api';

export function JobsPage() {
  const { t } = useI18n();
  const { data: me } = useMe();
  const canManage = can(me, 'recruitment.jobs.manage');
  const [status, setStatus] = useState<JobStatus | ''>('open');
  const jobs = useJobs(status || undefined);
  const [editing, setEditing] = useState<JobDto | null | undefined>(undefined);
  const [selected, setSelected] = useState<JobDto | null>(null);

  if (selected) {
    const fresh = jobs.data?.find((j) => j.id === selected.id) ?? selected;
    return <Pipeline job={fresh} onBack={() => setSelected(null)} onEdit={canManage ? () => setEditing(fresh) : undefined} editing={editing} setEditing={setEditing} />;
  }

  const columns: Column<JobDto>[] = [
    {
      key: 'title',
      header: t('recruitment.job'),
      cell: (j) => (
        <div>
          <p className="font-medium">{j.title}</p>
          <p className="text-xs text-ink-3">
            {[j.department?.name, j.location, t(`employees.contractTypes.${j.contractType}`)].filter(Boolean).join(' · ')}
          </p>
        </div>
      ),
    },
    { key: 'manager', header: t('recruitment.hiringManager'), cell: (j) => j.hiringManager?.name ?? '—' },
    {
      key: 'pipeline',
      header: t('recruitment.pipeline'),
      cell: (j) => (
        <div className="flex flex-wrap gap-1">
          {PIPELINE.filter((s) => j.stageCounts[s]).map((s) => (
            <Badge key={s} tone={STAGE_TONE[s]}>
              {t(`recruitment.stages.${s}`)} {j.stageCounts[s]}
            </Badge>
          ))}
        </div>
      ),
    },
    {
      key: 'openings',
      header: t('recruitment.openings'),
      cell: (j) => `${j.stageCounts.hired ?? 0} / ${j.openings}`,
    },
    {
      key: 'status',
      header: t('recruitment.status'),
      cell: (j) => (
        <div className="flex flex-wrap gap-1">
          <Badge tone={JOB_TONE[j.status]}>{t(`recruitment.jobStatuses.${j.status}`)}</Badge>
          {j.published && j.status === 'open' && <Badge tone="brand">{t('recruitment.onCareersPage')}</Badge>}
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title={t('recruitment.jobs')}
        actions={
          canManage && (
            <Button icon="plus" onClick={() => setEditing(null)}>
              {t('recruitment.addJob')}
            </Button>
          )
        }
      />
      <div className="mb-4 w-48">
        <SelectField
          label={t('recruitment.status')}
          value={status}
          onChange={(e) => setStatus(e.target.value as JobStatus | '')}
          options={[
            { value: '', label: t('common.all') },
            ...JOB_STATUSES.map((s) => ({ value: s, label: t(`recruitment.jobStatuses.${s}`) })),
          ]}
        />
      </div>
      <Table
        columns={columns}
        rows={jobs.data}
        rowKey={(j) => j.id}
        onRowClick={setSelected}
        loading={jobs.isPending}
        error={jobs.isError}
        onRetry={() => jobs.refetch()}
      />
      <JobDrawer editing={editing} onClose={() => setEditing(undefined)} />
    </>
  );
}

function JobDrawer({ editing, onClose }: { editing: JobDto | null | undefined; onClose: () => void }) {
  const { t } = useI18n();
  return (
    <Drawer open={editing !== undefined} onClose={onClose} title={editing ? editing.title : t('recruitment.addJob')} size="lg">
      {editing !== undefined && <JobForm key={editing?.id ?? 'new'} job={editing} onClose={onClose} />}
    </Drawer>
  );
}

/** The job's candidates as columns by stage; a card opens the application. */
function Pipeline({
  job,
  onBack,
  onEdit,
  editing,
  setEditing,
}: {
  job: JobDto;
  onBack: () => void;
  onEdit?: () => void;
  editing: JobDto | null | undefined;
  setEditing: (job: JobDto | null | undefined) => void;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const errorText = useErrorText();
  const { data: me } = useMe();
  const canMove = can(me, 'recruitment.candidates.manage');
  const apps = usePipeline(job.id);
  const move = useUpdateApplication();
  const [openId, setOpenId] = useState<string | undefined>();
  const [dragging, setDragging] = useState<ApplicationDto | null>(null);
  const [over, setOver] = useState<ApplicationStage | null>(null);
  const closed = (apps.data ?? []).filter((a) => a.stage === 'rejected' || a.stage === 'withdrawn');
  const links = me?.company && job.published && job.status === 'open' ? careersLinks(me.company.slug) : null;

  // Dropping a card on a column moves it to that stage; hiring still goes through the drawer's form.
  const drop = async (stage: ApplicationStage) => {
    const app = dragging;
    setDragging(null);
    setOver(null);
    if (!app || app.stage === stage) return;
    if (stage === 'hired') {
      setOpenId(app.id);
      toast(t('recruitment.hireFromDrawer'));
      return;
    }
    try {
      await move.mutateAsync({ id: app.id, input: { stage, version: app.version } });
      toast(t('recruitment.movedTo', { stage: t(`recruitment.stages.${stage}`) }));
    } catch (caught) {
      toast(errorText(caught));
    }
  };

  const copy = async (text: string) => {
    await navigator.clipboard.writeText(text);
    toast(t('employees.copied'));
  };

  return (
    <>
      <PageHeader
        title={job.title}
        description={[job.department?.name, job.hiringManager?.name, t(`recruitment.jobStatuses.${job.status}`)]
          .filter(Boolean)
          .join(' · ')}
        actions={
          <>
            <Button variant="secondary" onClick={onBack}>
              {t('recruitment.allJobs')}
            </Button>
            {links && (
              <>
                <a
                  href={linkedInShareUrl(links.job(job.id, 'linkedin'))}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex h-10 items-center gap-2 rounded-full bg-[#0a66c2] px-4 text-sm font-medium text-white hover:opacity-90"
                >
                  {t('recruitment.shareLinkedIn')}
                </a>
                <Button variant="secondary" onClick={() => copy(links.job(job.id))}>
                  {t('recruitment.copyJobLink')}
                </Button>
              </>
            )}
            {onEdit && (
              <Button variant="secondary" icon="pencil" onClick={onEdit}>
                {t('common.edit')}
              </Button>
            )}
          </>
        }
      />
      {apps.isPending ? (
        <p className="text-sm text-ink-3">{t('common.loading')}</p>
      ) : (
        <div className="grid gap-3 overflow-x-auto pb-2 md:grid-cols-5">
          {PIPELINE.map((stage) => {
            const list = (apps.data ?? []).filter((a) => a.stage === stage);
            return (
              <div
                key={stage}
                onDragOver={(e) => {
                  if (!dragging) return;
                  e.preventDefault();
                  setOver(stage);
                }}
                onDragLeave={() => setOver((current) => (current === stage ? null : current))}
                onDrop={(e) => {
                  e.preventDefault();
                  void drop(stage);
                }}
                className={`min-w-48 rounded-xl bg-surface-2 p-2 transition-colors ${over === stage && dragging?.stage !== stage ? 'ring-2 ring-brand' : ''}`}
              >
                <p className="mb-2 flex items-center justify-between px-1 text-xs font-semibold text-ink-2">
                  {t(`recruitment.stages.${stage}`)}
                  <span className="tabular-nums text-ink-3">{list.length}</span>
                </p>
                <div className="flex flex-col gap-2">
                  {list.map((a) => (
                    <AppCard
                      key={a.id}
                      app={a}
                      onOpen={() => setOpenId(a.id)}
                      draggable={canMove && a.stage !== 'hired'}
                      onDragStart={() => setDragging(a)}
                      onDragEnd={() => {
                        setDragging(null);
                        setOver(null);
                      }}
                    />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
      {closed.length > 0 && (
        <Card className="mt-4 p-3">
          <p className="mb-2 text-xs font-semibold text-ink-2">{t('recruitment.closedApplications')}</p>
          <div className="flex flex-wrap gap-2">
            {closed.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => setOpenId(a.id)}
                className="rounded-full border border-line px-3 py-1 text-xs hover:bg-surface-low"
              >
                {a.candidate.fullName} · {t(`recruitment.stages.${a.stage}`)}
              </button>
            ))}
          </div>
        </Card>
      )}
      <ApplicationDrawer id={openId} onClose={() => setOpenId(undefined)} />
      <JobDrawer editing={editing} onClose={() => setEditing(undefined)} />
    </>
  );
}

function AppCard({
  app,
  onOpen,
  draggable,
  onDragStart,
  onDragEnd,
}: {
  app: ApplicationDto;
  onOpen: () => void;
  draggable: boolean;
  onDragStart: () => void;
  onDragEnd: () => void;
}) {
  const { t } = useI18n();
  const next = app.interviews.find((i) => i.status === 'scheduled');
  const { formatDateTime } = useI18n();
  return (
    <button
      type="button"
      onClick={onOpen}
      draggable={draggable}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = 'move';
        onDragStart();
      }}
      onDragEnd={onDragEnd}
      className={`rounded-lg border border-line bg-surface p-2.5 text-start shadow-sm hover:border-brand ${draggable ? 'cursor-grab active:cursor-grabbing' : ''}`}
    >
      <p className="text-sm font-medium">{app.candidate.fullName}</p>
      <p className="truncate text-xs text-ink-3">
        {app.source ? t(`recruitment.sources.${app.source}`) : (app.candidate.source ?? app.candidate.email)}
      </p>
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-ink-3">
        {app.averageRating != null && <span>★ {app.averageRating}</span>}
        {app.offerStatus && <Badge tone={OFFER_TONE[app.offerStatus]}>{t(`recruitment.offerStatuses.${app.offerStatus}`)}</Badge>}
        {next && <span>{t('recruitment.nextInterview', { at: formatDateTime(next.scheduledAt) })}</span>}
      </div>
    </button>
  );
}

function JobForm({ job, onClose }: { job: JobDto | null; onClose: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const errorText = useErrorText();
  const save = useSaveJob();
  const departments = useOrgUnits('departments');
  const titles = useOrgUnits('job-titles');
  const employees = useEmployees({ page: 1, pageSize: 100, status: 'active' });
  const [error, setError] = useState<string | null>(null);

  const [title, setTitle] = useState(job?.title ?? '');
  const [departmentId, setDepartmentId] = useState(job?.department?.id ?? '');
  const [jobTitleId, setJobTitleId] = useState(job?.jobTitle?.id ?? '');
  const [hiringManagerId, setHiringManagerId] = useState(job?.hiringManager?.id ?? '');
  const [location, setLocation] = useState(job?.location ?? '');
  const [contractType, setContractType] = useState(job?.contractType ?? 'full_time');
  const [openings, setOpenings] = useState(String(job?.openings ?? 1));
  const [status, setStatus] = useState<JobStatus>(job?.status ?? 'open');
  const [description, setDescription] = useState(job?.description ?? '');
  const [published, setPublished] = useState(job?.published ?? false);

  const managerOptions = [
    { value: '', label: '—' },
    ...(employees.data?.items ?? []).map((e) => ({ value: e.id, label: e.fullName })),
    ...(job?.hiringManager && !employees.data?.items.some((e) => e.id === job.hiringManager!.id)
      ? [{ value: job.hiringManager.id, label: job.hiringManager.name }]
      : []),
  ];

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!title.trim()) {
      setError(t('common.required'));
      return;
    }
    const input = {
      title,
      departmentId,
      jobTitleId,
      hiringManagerId,
      location,
      contractType,
      openings: Math.max(1, Number(openings) || 1),
      status,
      description,
      published,
    };
    try {
      await save.mutateAsync({ id: job?.id, input: job ? { ...input, version: job.version } : input });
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
            {t('common.cancel')}
          </Button>
          <Button type="submit" loading={save.isPending}>
            {job ? t('common.save') : t('common.create')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <ErrorNote error={error} />
        <TextField label={t('recruitment.jobTitleField')} required autoFocus value={title} onChange={(e) => setTitle(e.target.value)} />
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField
            label={t('employees.department')}
            value={departmentId}
            onChange={(e) => setDepartmentId(e.target.value)}
            options={[{ value: '', label: '—' }, ...(departments.data ?? []).map((d) => ({ value: d.id, label: d.name }))]}
          />
          <SelectField
            label={t('employees.jobTitle')}
            value={jobTitleId}
            onChange={(e) => setJobTitleId(e.target.value)}
            options={[{ value: '', label: '—' }, ...(titles.data ?? []).map((d) => ({ value: d.id, label: d.name }))]}
          />
          <SelectField
            label={t('recruitment.hiringManager')}
            value={hiringManagerId}
            onChange={(e) => setHiringManagerId(e.target.value)}
            options={managerOptions}
          />
          <TextField label={t('recruitment.location')} value={location} onChange={(e) => setLocation(e.target.value)} />
          <SelectField
            label={t('employees.contractType')}
            value={contractType}
            onChange={(e) => setContractType(e.target.value as typeof contractType)}
            options={CONTRACT_TYPES.map((c) => ({ value: c, label: t(`employees.contractTypes.${c}`) }))}
          />
          <TextField
            label={t('recruitment.openings')}
            type="number"
            min="1"
            value={openings}
            onChange={(e) => setOpenings(e.target.value)}
          />
          <SelectField
            label={t('recruitment.status')}
            value={status}
            onChange={(e) => setStatus(e.target.value as JobStatus)}
            options={JOB_STATUSES.map((s) => ({ value: s, label: t(`recruitment.jobStatuses.${s}`) }))}
          />
        </div>
        <TextAreaField
          label={t('recruitment.description')}
          rows={8}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
        <Checkbox
          label={t('recruitment.publish')}
          description={t('recruitment.publishHint')}
          checked={published}
          onChange={(e) => setPublished(e.target.checked)}
        />
      </div>
    </DrawerForm>
  );
}

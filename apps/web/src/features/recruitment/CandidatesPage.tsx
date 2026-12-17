'use client';

import type { CandidateDto } from '@hrms/shared';
import { useState, type FormEvent } from 'react';
import {
  Badge,
  Button,
  Drawer,
  DrawerForm,
  ErrorNote,
  PageHeader,
  Pagination,
  SearchInput,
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
import { ApplicationDrawer } from './ApplicationDrawer';
import { STAGE_TONE, cvUrl, uploadCv, useApply, useCandidates, useJobs, useMergeCandidate, useSaveCandidate } from './api';

const PAGE_SIZE = 20;

export function CandidatesPage() {
  const { t } = useI18n();
  const { data: me } = useMe();
  const canManage = can(me, 'recruitment.candidates.manage');
  const [q, setQ] = useState('');
  const [jobId, setJobId] = useState('');
  const [page, setPage] = useState(1);
  const jobs = useJobs();
  const list = useCandidates({ q: q || undefined, jobId: jobId || undefined, page, pageSize: PAGE_SIZE });
  const [editing, setEditing] = useState<CandidateDto | null | undefined>(undefined);
  const [appId, setAppId] = useState<string | undefined>();

  const columns: Column<CandidateDto>[] = [
    {
      key: 'name',
      header: t('recruitment.candidate'),
      cell: (c) => (
        <div>
          <p className="font-medium">{c.fullName}</p>
          <p className="text-xs text-ink-3" dir="ltr">
            {c.email}
          </p>
        </div>
      ),
    },
    { key: 'source', header: t('recruitment.source'), cell: (c) => c.source ?? '—' },
    {
      key: 'apps',
      header: t('recruitment.applications'),
      cell: (c) => (
        <div className="flex flex-wrap gap-1">
          {c.applications.map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setAppId(a.id);
              }}
            >
              <Badge tone={STAGE_TONE[a.stage]}>
                {a.jobTitle} · {t(`recruitment.stages.${a.stage}`)}
              </Badge>
            </button>
          ))}
        </div>
      ),
    },
    {
      key: 'cv',
      header: t('recruitment.cv'),
      cell: (c) =>
        c.cv ? (
          <a
            className="text-brand underline"
            href={cvUrl(c.id)}
            target="_blank"
            rel="noreferrer"
            onClick={(e) => e.stopPropagation()}
          >
            {t('recruitment.open')}
          </a>
        ) : (
          '—'
        ),
    },
  ];

  return (
    <>
      <PageHeader
        title={t('recruitment.candidates')}
        actions={
          canManage && (
            <Button icon="plus" onClick={() => setEditing(null)}>
              {t('recruitment.addCandidate')}
            </Button>
          )
        }
      />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <SearchInput
          className="w-72"
          placeholder={t('recruitment.searchCandidates')}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
        />
        <div className="w-60">
          <SelectField
            label={t('recruitment.job')}
            value={jobId}
            onChange={(e) => {
              setJobId(e.target.value);
              setPage(1);
            }}
            options={[{ value: '', label: t('common.all') }, ...(jobs.data ?? []).map((j) => ({ value: j.id, label: j.title }))]}
          />
        </div>
      </div>
      <Table
        columns={columns}
        rows={list.data?.items}
        rowKey={(c) => c.id}
        onRowClick={canManage ? setEditing : undefined}
        loading={list.isPending}
        error={list.isError}
        onRetry={() => list.refetch()}
      />
      {list.data && <Pagination page={page} pageSize={PAGE_SIZE} total={list.data.total} onPage={setPage} />}
      {canManage && (
        <Drawer
          open={editing !== undefined}
          onClose={() => setEditing(undefined)}
          title={editing ? editing.fullName : t('recruitment.addCandidate')}
        >
          {editing !== undefined && (
            <CandidateForm key={editing?.id ?? 'new'} candidate={editing} onClose={() => setEditing(undefined)} />
          )}
        </Drawer>
      )}
      <ApplicationDrawer id={appId} onClose={() => setAppId(undefined)} />
    </>
  );
}

function CandidateForm({ candidate, onClose }: { candidate: CandidateDto | null; onClose: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const errorText = useErrorText();
  const save = useSaveCandidate();
  const apply = useApply();
  const jobs = useJobs('open');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [firstName, setFirstName] = useState(candidate?.firstName ?? '');
  const [lastName, setLastName] = useState(candidate?.lastName ?? '');
  const [email, setEmail] = useState(candidate?.email ?? '');
  const [phone, setPhone] = useState(candidate?.phone ?? '');
  const [source, setSource] = useState(candidate?.source ?? '');
  const [linkedinUrl, setLinkedinUrl] = useState(candidate?.linkedinUrl ?? '');
  const [notes, setNotes] = useState(candidate?.notes ?? '');
  const [cv, setCv] = useState<File | null>(null);
  const [jobId, setJobId] = useState('');

  const appliedTo = new Set(candidate?.applications.map((a) => a.jobId));
  const jobOptions = (jobs.data ?? []).filter((j) => !appliedTo.has(j.id));

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!firstName.trim() || !lastName.trim() || !email.trim()) {
      setError(t('common.required'));
      return;
    }
    const values = { firstName, lastName, email, phone, source, linkedinUrl, notes };
    setBusy(true);
    try {
      let saved: CandidateDto;
      if (candidate) {
        saved = await save.mutateAsync({ id: candidate.id, input: { ...values, version: candidate.version } });
        if (jobId) await apply.mutateAsync({ jobId, candidateId: candidate.id });
      } else {
        saved = await save.mutateAsync({ input: { ...values, jobIds: jobId ? [jobId] : [] } });
      }
      if (cv) await uploadCv(saved.id, cv);
      toast(t('common.saved'));
      onClose();
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setBusy(false);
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
          <Button type="submit" loading={busy}>
            {candidate ? t('common.save') : t('common.create')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <ErrorNote error={error} />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label={t('employees.firstName')} required autoFocus value={firstName} onChange={(e) => setFirstName(e.target.value)} />
          <TextField label={t('employees.lastName')} required value={lastName} onChange={(e) => setLastName(e.target.value)} />
          <TextField label={t('recruitment.email')} type="email" required dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} />
          <TextField label={t('employees.phone')} dir="ltr" value={phone} onChange={(e) => setPhone(e.target.value)} />
          <TextField label={t('recruitment.source')} value={source} onChange={(e) => setSource(e.target.value)} />
          <TextField label="LinkedIn" dir="ltr" value={linkedinUrl} onChange={(e) => setLinkedinUrl(e.target.value)} />
        </div>
        <TextAreaField label={t('recruitment.notes')} rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium">
            {t('recruitment.cv')}
            {candidate?.cv && <span className="ms-2 font-normal text-ink-3">({candidate.cv.fileName})</span>}
          </span>
          <input type="file" accept="application/pdf,image/png,image/jpeg,image/webp" onChange={(e) => setCv(e.target.files?.[0] ?? null)} />
          <span className="text-xs text-ink-3">{t('recruitment.cvHint')}</span>
        </label>
        <SelectField
          label={t('recruitment.applyTo')}
          value={jobId}
          onChange={(e) => setJobId(e.target.value)}
          options={[{ value: '', label: '—' }, ...jobOptions.map((j) => ({ value: j.id, label: j.title }))]}
        />
        {candidate && <MergeCandidate candidate={candidate} onMerged={onClose} />}
      </div>
    </DrawerForm>
  );
}

/** Folds this duplicate into the candidate picked by search; this record then disappears. */
function MergeCandidate({ candidate, onMerged }: { candidate: CandidateDto; onMerged: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const errorText = useErrorText();
  const merge = useMergeCandidate();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState(candidate.lastName);
  const [target, setTarget] = useState<CandidateDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const found = useCandidates({ q: q || undefined, page: 1, pageSize: 8 });

  if (!open) {
    return (
      <button type="button" className="self-start text-sm text-brand underline" onClick={() => setOpen(true)}>
        {t('recruitment.mergeOpen')}
      </button>
    );
  }

  const onMerge = async () => {
    if (!target) return;
    setError(null);
    try {
      await merge.mutateAsync({ id: candidate.id, intoId: target.id });
      toast(t('recruitment.merged', { name: target.fullName }));
      onMerged();
    } catch (caught) {
      setError(errorText(caught));
    }
  };

  return (
    <section className="flex flex-col gap-3 rounded-xl border border-line p-3">
      <p className="text-sm font-medium">{t('recruitment.mergeTitle')}</p>
      <p className="text-xs text-ink-3">{t('recruitment.mergeHint', { name: candidate.fullName })}</p>
      <ErrorNote error={error} />
      <SearchInput placeholder={t('recruitment.searchCandidates')} value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="flex flex-col gap-1">
        {(found.data?.items ?? [])
          .filter((c) => c.id !== candidate.id)
          .map((c) => (
            <label key={c.id} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-surface-low">
              <input type="radio" name="merge-into" checked={target?.id === c.id} onChange={() => setTarget(c)} />
              <span className="font-medium">{c.fullName}</span>
              <span dir="ltr" className="truncate text-xs text-ink-3">
                {c.email}
              </span>
            </label>
          ))}
      </div>
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={() => setOpen(false)}>
          {t('common.cancel')}
        </Button>
        <Button variant="danger" disabled={!target} loading={merge.isPending} onClick={onMerge}>
          {t('recruitment.mergeConfirm')}
        </Button>
      </div>
    </section>
  );
}

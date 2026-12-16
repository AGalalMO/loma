'use client';

import { DOCUMENT_CATEGORIES, type DocumentCategory, type EmployeeDocumentDto } from '@hrms/shared';
import { useState, type FormEvent } from 'react';
import {
  Button,
  Checkbox,
  ConfirmDialog,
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
import { useEmployees } from '../employees/api';
import { documentUrl, useDeleteDocument, useDocuments, useUpdateDocument, useUploadDocument } from './api';
import { ExpiryBadge } from './ExpiryBadge';

const PAGE_SIZE = 20;

export function DocumentsPage() {
  const { t } = useI18n();
  const { data: me } = useMe();
  const canManage = can(me, 'core.employees.manage');
  const [q, setQ] = useState('');
  const [category, setCategory] = useState<DocumentCategory | ''>('');
  const [expiring, setExpiring] = useState(false);
  const [page, setPage] = useState(1);
  const list = useDocuments({
    q: q || undefined,
    category: category || undefined,
    expiringWithinDays: expiring ? 60 : undefined,
    page,
    pageSize: PAGE_SIZE,
  });
  const [editing, setEditing] = useState<EmployeeDocumentDto | null | undefined>(undefined);

  const columns: Column<EmployeeDocumentDto>[] = [
    {
      key: 'title',
      header: t('documents.document'),
      cell: (d) => (
        <div>
          <a
            className="font-medium text-brand underline"
            href={documentUrl(d.id)}
            target="_blank"
            rel="noreferrer"
            onClick={(e) => e.stopPropagation()}
          >
            {d.title}
          </a>
          <p className="text-xs text-ink-3">{t(`documents.categories.${d.category}`)}</p>
        </div>
      ),
    },
    {
      key: 'employee',
      header: t('leave.employee'),
      cell: (d) => (
        <div>
          <p>{d.employee.name}</p>
          <p className="text-xs text-ink-3">{d.employee.employeeNo}</p>
        </div>
      ),
    },
    { key: 'expiry', header: t('documents.expiryDate'), cell: (d) => <ExpiryBadge date={d.expiryDate} /> },
  ];

  const reset = () => setPage(1);

  return (
    <>
      <PageHeader
        title={t('documents.title')}
        description={t('documents.hint')}
        actions={
          canManage && (
            <Button icon="plus" onClick={() => setEditing(null)}>
              {t('documents.upload')}
            </Button>
          )
        }
      />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <SearchInput
          className="w-72"
          placeholder={t('documents.search')}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            reset();
          }}
        />
        <div className="w-52">
          <SelectField
            label={t('documents.category')}
            value={category}
            onChange={(e) => {
              setCategory(e.target.value as DocumentCategory | '');
              reset();
            }}
            options={[
              { value: '', label: t('common.all') },
              ...DOCUMENT_CATEGORIES.map((c) => ({ value: c, label: t(`documents.categories.${c}`) })),
            ]}
          />
        </div>
        <Checkbox
          label={t('documents.expiringOnly')}
          checked={expiring}
          onChange={(e) => {
            setExpiring(e.target.checked);
            reset();
          }}
        />
      </div>
      <Table
        columns={columns}
        rows={list.data?.items}
        rowKey={(d) => d.id}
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
          title={editing ? editing.title : t('documents.upload')}
        >
          {editing !== undefined && (
            <DocumentForm key={editing?.id ?? 'new'} doc={editing} onClose={() => setEditing(undefined)} />
          )}
        </Drawer>
      )}
    </>
  );
}

function DocumentForm({ doc, onClose }: { doc: EmployeeDocumentDto | null; onClose: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const errorText = useErrorText();
  const upload = useUploadDocument();
  const update = useUpdateDocument();
  const remove = useDeleteDocument();
  const employees = useEmployees({ page: 1, pageSize: 100 }, !doc);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);

  const [employeeId, setEmployeeId] = useState('');
  const [category, setCategory] = useState<DocumentCategory>(doc?.category ?? 'contract');
  const [title, setTitle] = useState(doc?.title ?? '');
  const [issueDate, setIssueDate] = useState(doc?.issueDate ?? '');
  const [expiryDate, setExpiryDate] = useState(doc?.expiryDate ?? '');
  const [notes, setNotes] = useState(doc?.notes ?? '');
  const [file, setFile] = useState<File | null>(null);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!title.trim() || (!doc && (!employeeId || !file))) {
      setError(t('documents.required'));
      return;
    }
    try {
      if (doc) {
        await update.mutateAsync({
          id: doc.id,
          input: { category, title, issueDate, expiryDate, notes, version: doc.version },
        });
      } else {
        await upload.mutateAsync({ employeeId, category, title, issueDate, expiryDate, notes, file: file! });
      }
      toast(t('common.saved'));
      onClose();
    } catch (caught) {
      setError(errorText(caught));
    }
  };

  const onDelete = async () => {
    try {
      await remove.mutateAsync(doc!.id);
      toast(t('common.deleted'));
      onClose();
    } catch (caught) {
      setConfirm(false);
      setError(errorText(caught));
    }
  };

  return (
    <DrawerForm
      onSubmit={onSubmit}
      footer={
        <>
          {doc && (
            <Button variant="secondary" icon="trash" className="me-auto" onClick={() => setConfirm(true)}>
              {t('common.delete')}
            </Button>
          )}
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" loading={upload.isPending || update.isPending}>
            {doc ? t('common.save') : t('documents.upload')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <ErrorNote error={error} />
        {doc ? (
          <p className="text-sm">
            {doc.employee.name} ·{' '}
            <a className="text-brand underline" href={documentUrl(doc.id)} target="_blank" rel="noreferrer">
              {doc.fileName}
            </a>
          </p>
        ) : (
          <SelectField
            label={t('leave.employee')}
            required
            value={employeeId}
            onChange={(e) => setEmployeeId(e.target.value)}
            options={[
              { value: '', label: '—' },
              ...(employees.data?.items ?? []).map((e) => ({ value: e.id, label: `${e.fullName} (${e.employeeNo})` })),
            ]}
          />
        )}
        <SelectField
          label={t('documents.category')}
          value={category}
          onChange={(e) => setCategory(e.target.value as DocumentCategory)}
          options={DOCUMENT_CATEGORIES.map((c) => ({ value: c, label: t(`documents.categories.${c}`) }))}
        />
        <TextField label={t('documents.titleField')} required value={title} onChange={(e) => setTitle(e.target.value)} />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label={t('documents.issueDate')} type="date" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} />
          <TextField label={t('documents.expiryDate')} type="date" value={expiryDate} onChange={(e) => setExpiryDate(e.target.value)} />
        </div>
        <TextAreaField label={t('recruitment.notes')} rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
        {!doc && (
          <label className="flex flex-col gap-1 text-sm">
            <span className="font-medium">{t('documents.file')}</span>
            <input type="file" required accept="application/pdf,image/png,image/jpeg,image/webp" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            <span className="text-xs text-ink-3">{t('documents.fileHint')}</span>
          </label>
        )}
      </div>
      <ConfirmDialog
        open={confirm}
        title={t('documents.deleteTitle')}
        danger
        loading={remove.isPending}
        onConfirm={onDelete}
        onClose={() => setConfirm(false)}
      />
    </DrawerForm>
  );
}

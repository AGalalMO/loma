'use client';

import { LEAVE_STATUSES, type LeaveRequestDto, type LeaveStatus } from '@hrms/shared';
import { useState } from 'react';
import {
  Badge,
  Button,
  Drawer,
  DrawerBody,
  ErrorNote,
  PageHeader,
  Pagination,
  SelectField,
  Table,
  TextAreaField,
  useToast,
  type Column,
} from '@/components/ui';
import { Icon } from '@/components/icons';
import { useErrorText } from '@/lib/errors';
import { useI18n } from '@/lib/i18n/provider';
import { can, useMe } from '@/lib/session';
import { STATUS_TONE, useDecideLeave, useLeaveRequests } from './api';
import { Attachments } from './Attachments';

const PAGE_SIZE = 20;

/** Requests to decide: a manager sees their team's; HR can switch to everyone's. */
export function LeaveRequestsPage() {
  const { t } = useI18n();
  const { data: me } = useMe();
  const canSeeAll = can(me, 'leave.requests.view') || can(me, 'leave.requests.approve');

  const [scope, setScope] = useState<'team' | 'all'>('team');
  const [status, setStatus] = useState<LeaveStatus | ''>('pending');
  const [page, setPage] = useState(1);
  const requests = useLeaveRequests({ scope, status: status || undefined, page, pageSize: PAGE_SIZE });
  const [open, setOpen] = useState<LeaveRequestDto | null>(null);

  const columns: Column<LeaveRequestDto>[] = [
    { key: 'employee', header: t('leave.employee'), cell: (r) => <span className="font-medium">{r.employee.name}</span> },
    { key: 'type', header: t('leave.type'), cell: (r) => r.leaveType.name },
    {
      key: 'dates',
      header: t('leave.dates'),
      cell: (r) => <span dir="ltr">{r.startDate === r.endDate ? r.startDate : `${r.startDate} → ${r.endDate}`}</span>,
    },
    { key: 'days', header: t('leave.days'), cell: (r) => r.days },
    {
      key: 'status',
      header: t('leave.status'),
      cell: (r) => <Badge tone={STATUS_TONE[r.status]}>{t(`leave.statuses.${r.status}`)}</Badge>,
    },
    {
      key: 'documents',
      header: '',
      cell: (r) =>
        r.attachments.length > 0 ? (
          <span className="inline-flex items-center gap-1 text-xs text-ink-3">
            <Icon name="paperclip" size={14} />
            {r.attachments.length}
          </span>
        ) : (
          r.leaveType.requiresDocument && <Badge tone="warning">{t('leave.documentMissing')}</Badge>
        ),
    },
  ];

  return (
    <>
      <PageHeader title={t('leave.requests')} />
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end">
        {canSeeAll && (
          <SelectField
            label={t('leave.scope')}
            value={scope}
            onChange={(event) => {
              setScope(event.target.value as 'team' | 'all');
              setPage(1);
            }}
            options={[
              { value: 'team', label: t('leave.scopeTeam') },
              { value: 'all', label: t('leave.scopeAll') },
            ]}
          />
        )}
        <SelectField
          label={t('leave.status')}
          value={status}
          onChange={(event) => {
            setStatus(event.target.value as LeaveStatus | '');
            setPage(1);
          }}
          options={[
            { value: '', label: t('common.all') },
            ...LEAVE_STATUSES.map((s) => ({ value: s, label: t(`leave.statuses.${s}`) })),
          ]}
        />
      </div>
      <Table
        columns={columns}
        rows={requests.data?.items}
        rowKey={(r) => r.id}
        onRowClick={setOpen}
        loading={requests.isPending}
        error={requests.isError}
        onRetry={() => requests.refetch()}
      />
      {requests.data && (
        <Pagination page={page} pageSize={PAGE_SIZE} total={requests.data.total} onPage={setPage} />
      )}

      <Drawer open={!!open} onClose={() => setOpen(null)} title={open?.employee.name ?? ''} description={open?.leaveType.name}>
        {open && <Decision key={open.id} request={open} onClose={() => setOpen(null)} />}
      </Drawer>
    </>
  );
}

function Decision({ request, onClose }: { request: LeaveRequestDto; onClose: () => void }) {
  const { t, formatDateTime } = useI18n();
  const toast = useToast();
  const errorText = useErrorText();
  const decide = useDecideLeave();
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  const submit = async (decision: 'approved' | 'rejected') => {
    setError(null);
    try {
      await decide.mutateAsync({ id: request.id, input: { version: request.version, decision, note } });
      toast(t(decision === 'approved' ? 'leave.approvedToast' : 'leave.rejectedToast'));
      onClose();
    } catch (caught) {
      setError(errorText(caught));
    }
  };

  const pending = request.status === 'pending';
  const rows: [string, string][] = [
    [t('leave.dates'), `${request.startDate} → ${request.endDate}`],
    [t('leave.days'), String(request.days)],
    [t('leave.reason'), request.reason ?? '—'],
    [t('leave.status'), t(`leave.statuses.${request.status}`)],
  ];
  if (request.decidedBy) {
    rows.push([t('leave.decidedBy'), `${request.decidedBy.name} · ${formatDateTime(request.decidedAt)}`]);
  }
  if (request.decisionNote) rows.push([t('leave.note'), request.decisionNote]);

  return (
    <DrawerBody
      footer={
        pending ? (
          <>
            <Button variant="danger" loading={decide.isPending} onClick={() => submit('rejected')}>
              {t('leave.reject')}
            </Button>
            <Button icon="check" loading={decide.isPending} onClick={() => submit('approved')}>
              {t('leave.approve')}
            </Button>
          </>
        ) : (
          <Button variant="secondary" onClick={onClose}>
            {t('common.close')}
          </Button>
        )
      }
    >
      <div className="flex flex-col gap-4">
        <ErrorNote error={error} />
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
          {rows.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-ink-3">{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <div>
          <p className="mb-1 text-sm text-ink-3">{t('leave.documents')}</p>
          <Attachments request={request} editable={false} />
        </div>
        {pending && (
          <TextAreaField label={t('leave.note')} rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
        )}
      </div>
    </DrawerBody>
  );
}

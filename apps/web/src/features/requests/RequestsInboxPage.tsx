'use client';

import { LEAVE_STATUSES, REQUEST_TYPES, type EmployeeRequestDto, type LeaveStatus, type RequestType } from '@hrms/shared';
import { useState } from 'react';
import {
  Badge,
  Button,
  Drawer,
  DrawerBody,
  ErrorNote,
  PageHeader,
  SelectField,
  Table,
  TextAreaField,
  useToast,
  type Column,
} from '@/components/ui';
import { useErrorText } from '@/lib/errors';
import { useI18n } from '@/lib/i18n/provider';
import { fmtMoney } from '../payroll/api';
import { STATUS_TONE, fetchLetter, useDecideRequest, useRequests } from './api';
import { printLetter } from './printLetter';
import { RequestSummary, useRequestTitle } from './RequestSummary';

/** HR's queue of letters, loans and expense claims. */
export function RequestsInboxPage() {
  const { t, locale, formatDateTime } = useI18n();
  const title = useRequestTitle();
  const [type, setType] = useState<RequestType | ''>('');
  const [status, setStatus] = useState<LeaveStatus | ''>('pending');
  const requests = useRequests({ type: type || undefined, status: status || undefined });
  const [openId, setOpenId] = useState<string | null>(null);
  const open = requests.data?.find((r) => r.id === openId) ?? null;

  const columns: Column<EmployeeRequestDto>[] = [
    {
      key: 'employee',
      header: t('leave.employee'),
      cell: (r) => (
        <div>
          <p className="font-medium">{r.employee.name}</p>
          <p className="text-xs text-ink-3">{r.employee.employeeNo}</p>
        </div>
      ),
    },
    { key: 'title', header: t('requests.request'), cell: (r) => title(r) },
    {
      key: 'amount',
      header: t('payroll.amount'),
      cell: (r) => (r.amount != null ? <span className="tabular-nums">{fmtMoney(r.amount, r.currency, locale)}</span> : '—'),
    },
    { key: 'date', header: t('requests.submitted'), cell: (r) => formatDateTime(r.createdAt) },
    { key: 'status', header: t('recruitment.status'), cell: (r) => <Badge tone={STATUS_TONE[r.status]}>{t(`leave.statuses.${r.status}`)}</Badge> },
  ];

  return (
    <>
      <PageHeader title={t('requests.inbox')} description={t('requests.inboxHint')} />
      <div className="mb-4 flex flex-wrap gap-3">
        <div className="w-48">
          <SelectField
            label={t('requests.type')}
            value={type}
            onChange={(e) => setType(e.target.value as RequestType | '')}
            options={[{ value: '', label: t('common.all') }, ...REQUEST_TYPES.map((x) => ({ value: x, label: t(`requests.types.${x}`) }))]}
          />
        </div>
        <div className="w-48">
          <SelectField
            label={t('recruitment.status')}
            value={status}
            onChange={(e) => setStatus(e.target.value as LeaveStatus | '')}
            options={[{ value: '', label: t('common.all') }, ...LEAVE_STATUSES.map((x) => ({ value: x, label: t(`leave.statuses.${x}`) }))]}
          />
        </div>
      </div>
      <Table
        columns={columns}
        rows={requests.data}
        rowKey={(r) => r.id}
        onRowClick={(r) => setOpenId(r.id)}
        loading={requests.isPending}
        error={requests.isError}
        onRetry={() => requests.refetch()}
      />
      <Drawer open={!!open} onClose={() => setOpenId(null)} title={open ? `${open.employee.name} · ${title(open)}` : ''}>
        {open && <Decision key={open.id} request={open} onClose={() => setOpenId(null)} />}
      </Drawer>
    </>
  );
}

function Decision({ request, onClose }: { request: EmployeeRequestDto; onClose: () => void }) {
  const { t, locale, dir } = useI18n();
  const toast = useToast();
  const errorText = useErrorText();
  const decide = useDecideRequest();
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const pending = request.status === 'pending';

  const submit = async (approve: boolean) => {
    setError(null);
    try {
      await decide.mutateAsync({ id: request.id, input: { approve, note } });
      toast(approve ? t('requests.approved') : t('requests.rejected'));
      onClose();
    } catch (caught) {
      setError(errorText(caught));
    }
  };

  const print = async () => {
    try {
      const letter = await fetchLetter(request.id);
      if (!printLetter(letter, t, locale, dir)) toast(t('requests.popupBlocked'));
    } catch (caught) {
      toast(errorText(caught));
    }
  };

  return (
    <DrawerBody
      footer={
        pending ? (
          <>
            <Button variant="secondary" loading={decide.isPending} onClick={() => submit(false)}>
              {t('requests.reject')}
            </Button>
            <Button icon="check" loading={decide.isPending} onClick={() => submit(true)}>
              {t('requests.approve')}
            </Button>
          </>
        ) : request.type === 'letter' && request.status === 'approved' ? (
          <Button icon="download" onClick={print}>
            {t('requests.printLetter')}
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-4">
        <ErrorNote error={error} />
        <RequestSummary request={request} />
        {pending && request.type === 'loan' && <p className="rounded-lg bg-surface-low p-3 text-xs text-ink-2">{t('requests.loanPayrollNote')}</p>}
        {pending && request.type === 'expense' && <p className="rounded-lg bg-surface-low p-3 text-xs text-ink-2">{t('requests.expensePayrollNote')}</p>}
        {pending && <TextAreaField label={t('requests.decisionNote')} rows={3} value={note} onChange={(e) => setNote(e.target.value)} />}
      </div>
    </DrawerBody>
  );
}

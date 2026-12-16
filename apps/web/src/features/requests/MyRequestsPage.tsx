'use client';

import {
  EXPENSE_CATEGORIES,
  LETTER_TYPES,
  loanSchedule,
  type EmployeeRequestDto,
  type EmployeeRequestInput,
  type ExpenseCategory,
  type LetterType,
  type RequestType,
} from '@hrms/shared';
import { useState, type FormEvent } from 'react';
import {
  Badge,
  Button,
  Card,
  Checkbox,
  Drawer,
  DrawerBody,
  DrawerForm,
  ErrorNote,
  IconButton,
  PageHeader,
  SelectField,
  Table,
  TextAreaField,
  TextField,
  useToast,
  type Column,
} from '@/components/ui';
import { ApiError } from '@/lib/api';
import { useErrorText } from '@/lib/errors';
import { useI18n } from '@/lib/i18n/provider';
import { useMyEmployee } from '../employees/api';
import { fmtMoney, fmtMonth } from '../payroll/api';

const fmtNumber = (n: number, locale: string) =>
  new Intl.NumberFormat(locale === 'ar' ? 'ar-EG' : 'en-GB', { maximumFractionDigits: 2 }).format(n);
import { todayIso } from '../timesheet/api';
import { STATUS_TONE, fetchLetter, useCancelRequest, useCreateRequest, useMyRequests } from './api';
import { printLetter } from './printLetter';
import { RequestSummary, useRequestTitle } from './RequestSummary';

export function MyRequestsPage() {
  const { t, locale, formatDateTime } = useI18n();
  const mine = useMyEmployee();
  const requests = useMyRequests();
  const title = useRequestTitle();
  const [creating, setCreating] = useState<RequestType | null>(null);
  const [open, setOpen] = useState<EmployeeRequestDto | null>(null);

  if (mine.data && !mine.data.employee) {
    return (
      <>
        <PageHeader title={t('requests.mine')} />
        <Card className="p-6 text-sm text-ink-2">{t('employees.noFile')}</Card>
      </>
    );
  }

  const columns: Column<EmployeeRequestDto>[] = [
    { key: 'title', header: t('requests.request'), cell: (r) => <span className="font-medium">{title(r)}</span> },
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
      <PageHeader
        title={t('requests.mine')}
        description={t('requests.mineHint')}
        actions={
          <>
            <Button icon="plus" onClick={() => setCreating('letter')}>
              {t('requests.newLetter')}
            </Button>
            <Button variant="secondary" icon="plus" onClick={() => setCreating('loan')}>
              {t('requests.newLoan')}
            </Button>
            <Button variant="secondary" icon="plus" onClick={() => setCreating('expense')}>
              {t('requests.newExpense')}
            </Button>
          </>
        }
      />
      <Table
        columns={columns}
        rows={requests.data}
        rowKey={(r) => r.id}
        onRowClick={setOpen}
        loading={requests.isPending}
        error={requests.isError}
        onRetry={() => requests.refetch()}
      />
      <Drawer open={!!creating} onClose={() => setCreating(null)} title={creating ? t(`requests.new.${creating}`) : ''} size="lg">
        {creating && <RequestForm key={creating} type={creating} onClose={() => setCreating(null)} />}
      </Drawer>
      <Drawer open={!!open} onClose={() => setOpen(null)} title={open ? title(open) : ''}>
        {open && (
          <MyRequestDetail
            key={open.id}
            request={requests.data?.find((r) => r.id === open.id) ?? open}
            onClose={() => setOpen(null)}
          />
        )}
      </Drawer>
    </>
  );
}

function MyRequestDetail({ request, onClose }: { request: EmployeeRequestDto; onClose: () => void }) {
  const { t, locale, dir } = useI18n();
  const toast = useToast();
  const errorText = useErrorText();
  const cancel = useCancelRequest();
  const [printing, setPrinting] = useState(false);

  const print = async () => {
    setPrinting(true);
    try {
      const letter = await fetchLetter(request.id);
      if (!printLetter(letter, t, locale, dir)) toast(t('requests.popupBlocked'));
    } catch (caught) {
      toast(errorText(caught));
    } finally {
      setPrinting(false);
    }
  };

  return (
    <DrawerBody
      footer={
        <>
          {request.status === 'pending' && (
            <Button
              variant="secondary"
              loading={cancel.isPending}
              onClick={() =>
                cancel.mutate(request.id, {
                  onSuccess: () => {
                    toast(t('requests.cancelled'));
                    onClose();
                  },
                  onError: (error) => toast(errorText(error)),
                })
              }
            >
              {t('requests.cancel')}
            </Button>
          )}
          {request.type === 'letter' && request.status === 'approved' && (
            <Button icon="download" loading={printing} onClick={print}>
              {t('requests.printLetter')}
            </Button>
          )}
        </>
      }
    >
      <RequestSummary request={request} />
    </DrawerBody>
  );
}

interface Line {
  key: number;
  date: string;
  category: ExpenseCategory;
  description: string;
  amount: string;
}

function RequestForm({ type, onClose }: { type: RequestType; onClose: () => void }) {
  const { t, locale } = useI18n();
  const toast = useToast();
  const errorText = useErrorText();
  const create = useCreateRequest();
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState('');
  // letter
  const [letterType, setLetterType] = useState<LetterType>('salary_certificate');
  const [addressedTo, setAddressedTo] = useState('');
  const [includeSalary, setIncludeSalary] = useState(false);
  // loan
  const [amount, setAmount] = useState('');
  const [installments, setInstallments] = useState('1');
  const [startMonth, setStartMonth] = useState(todayIso().slice(0, 7));
  // expense
  const [lines, setLines] = useState<Line[]>([{ key: 0, date: todayIso(), category: 'transport', description: '', amount: '' }]);
  const [nextKey, setNextKey] = useState(1);
  const [files, setFiles] = useState<File[]>([]);

  const updateLine = (key: number, patch: Partial<Line>) => setLines(lines.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const total = lines.reduce((sum, l) => sum + (Number(l.amount) || 0), 0);
  const preview =
    type === 'loan' && Number(amount) > 0 && Number(installments) >= 1
      ? loanSchedule(Number(amount), Math.min(60, Math.floor(Number(installments))), startMonth)
      : [];

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    let input: EmployeeRequestInput;
    if (type === 'letter') {
      input = { type, letterType, addressedTo, includeSalary, note };
    } else if (type === 'loan') {
      if (!(Number(amount) > 0)) {
        setError(t('common.required'));
        return;
      }
      input = { type, amount: Number(amount), installments: Number(installments), startMonth, note };
    } else {
      const valid = lines.filter((l) => l.description.trim() && Number(l.amount) > 0);
      if (!valid.length) {
        setError(t('requests.linesRequired'));
        return;
      }
      input = {
        type,
        note,
        lines: valid.map((l) => ({ date: l.date, category: l.category, description: l.description, amount: Number(l.amount) })),
      };
    }
    try {
      await create.mutateAsync({ input, files });
      toast(t('requests.submittedToast'));
      onClose();
    } catch (caught) {
      // The request exists even if a receipt failed; say so rather than inviting a duplicate.
      setError(caught instanceof ApiError && files.length ? `${errorText(caught)} ${t('requests.receiptFailed')}` : errorText(caught));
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
          <Button type="submit" loading={create.isPending}>
            {t('requests.submit')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <ErrorNote error={error} />
        {type === 'letter' && (
          <>
            <SelectField
              label={t('requests.letterType')}
              value={letterType}
              onChange={(e) => setLetterType(e.target.value as LetterType)}
              options={LETTER_TYPES.map((x) => ({ value: x, label: t(`requests.letterTypes.${x}`) }))}
            />
            <TextField
              label={t('requests.addressedTo')}
              placeholder={t('requests.toWhom')}
              value={addressedTo}
              onChange={(e) => setAddressedTo(e.target.value)}
            />
            <Checkbox label={t('requests.includeSalary')} checked={includeSalary} onChange={(e) => setIncludeSalary(e.target.checked)} />
          </>
        )}
        {type === 'loan' && (
          <>
            <div className="grid gap-4 sm:grid-cols-3">
              <TextField label={t('payroll.amount')} type="number" min="1" step="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} />
              <TextField
                label={t('requests.installments')}
                hint={t('requests.installmentsHint')}
                type="number"
                min="1"
                max="60"
                required
                value={installments}
                onChange={(e) => setInstallments(e.target.value)}
              />
              <TextField label={t('requests.startMonth')} type="month" required value={startMonth} onChange={(e) => setStartMonth(e.target.value)} />
            </div>
            {preview.length > 0 && (
              <ul className="grid grid-cols-2 gap-1 text-xs text-ink-2 sm:grid-cols-3">
                {preview.map((s) => (
                  <li key={s.month} className="rounded bg-surface-low px-2 py-1">
                    {fmtMonth(s.month, locale)}: <span className="tabular-nums">{fmtNumber(s.amount, locale)}</span>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
        {type === 'expense' && (
          <fieldset className="flex flex-col gap-3">
            <legend className="mb-1 text-sm font-medium">{t('requests.expenseLines')}</legend>
            {lines.map((l) => (
              <div key={l.key} className="grid gap-2 rounded-xl border border-line p-3 sm:grid-cols-[9rem_9rem_1fr_7rem_auto] sm:items-end">
                <TextField label={t('requests.date')} type="date" value={l.date} onChange={(e) => updateLine(l.key, { date: e.target.value })} />
                <SelectField
                  label={t('requests.category')}
                  value={l.category}
                  onChange={(e) => updateLine(l.key, { category: e.target.value as ExpenseCategory })}
                  options={EXPENSE_CATEGORIES.map((c) => ({ value: c, label: t(`requests.categories.${c}`) }))}
                />
                <TextField label={t('requests.description')} value={l.description} onChange={(e) => updateLine(l.key, { description: e.target.value })} />
                <TextField label={t('payroll.amount')} type="number" min="0" step="0.01" value={l.amount} onChange={(e) => updateLine(l.key, { amount: e.target.value })} />
                <IconButton icon="trash" label={t('common.delete')} onClick={() => setLines(lines.filter((x) => x.key !== l.key))} />
              </div>
            ))}
            <div className="flex items-center justify-between">
              <Button
                variant="secondary"
                icon="plus"
                onClick={() => {
                  setLines([...lines, { key: nextKey, date: todayIso(), category: 'transport', description: '', amount: '' }]);
                  setNextKey(nextKey + 1);
                }}
              >
                {t('requests.addLine')}
              </Button>
              <span className="text-sm font-medium tabular-nums">
                {t('payroll.total')}: {fmtNumber(total, locale)}
              </span>
            </div>
            <label className="flex flex-col gap-1 text-sm">
              <span className="font-medium">{t('requests.receipts')}</span>
              <input
                type="file"
                multiple
                accept="application/pdf,image/png,image/jpeg,image/webp"
                onChange={(e) => setFiles(Array.from(e.target.files ?? []).slice(0, 10))}
              />
              <span className="text-xs text-ink-3">{t('requests.receiptsHint')}</span>
            </label>
          </fieldset>
        )}
        <TextAreaField label={t('requests.note')} rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
    </DrawerForm>
  );
}

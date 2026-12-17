'use client';

import {
  EMAIL_MODES,
  type EmailMode,
  type EmailSettingsDto,
  type EmailSettingsInput,
  type TestEmailResultDto,
} from '@hrms/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Badge, Button, Card, Checkbox, PageHeader, TextField, useToast } from '@/components/ui';
import { Spinner } from '@/components/icons';
import { api, ApiError } from '@/lib/api';
import { useErrorText } from '@/lib/errors';
import { useI18n } from '@/lib/i18n/provider';

const emailKey = ['company', 'email'] as const;

const STATUS_TONE = {
  verified: 'success',
  pending: 'warning',
  not_started: 'neutral',
  failed: 'danger',
} as const;

/** How the company's emails go out: Loma's sender, the company's own domain, or its own mailbox. */
export function EmailSettingsPage() {
  const { t } = useI18n();
  const settings = useQuery({
    queryKey: emailKey,
    queryFn: ({ signal }) => api<EmailSettingsDto>('/company/email', { signal }),
  });
  if (settings.isPending) return <Spinner className="text-ink-3" />;
  if (!settings.data) return <p className="text-sm text-ink-3">{t('common.loadFailed')}</p>;
  return (
    <>
      <PageHeader title={t('emailSettings.title')} />
      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <SettingsForm
          key={settings.data.version ?? 'new'}
          data={settings.data}
          onConflict={() => settings.refetch()}
        />
        <div className="flex flex-col gap-6">
          <StatusCard data={settings.data} />
          <TestCard />
        </div>
      </div>
    </>
  );
}

function SettingsForm({ data, onConflict }: { data: EmailSettingsDto; onConflict: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const errorText = useErrorText();
  const client = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<EmailMode>(data.mode);
  const [senderName, setSenderName] = useState(data.senderName ?? '');
  const [replyTo, setReplyTo] = useState(data.replyTo ?? '');
  const [domain, setDomain] = useState(data.domain ?? '');
  const [fromLocal, setFromLocal] = useState(data.fromLocal);
  const [smtpHost, setSmtpHost] = useState(data.smtpHost ?? '');
  const [smtpPort, setSmtpPort] = useState(String(data.smtpPort ?? 465));
  const [smtpSecure, setSmtpSecure] = useState(data.smtpPort ? data.smtpSecure : true);
  const [smtpUser, setSmtpUser] = useState(data.smtpUser ?? '');
  const [smtpPassword, setSmtpPassword] = useState('');
  const [smtpFrom, setSmtpFrom] = useState(data.smtpFrom ?? '');

  const save = useMutation({
    mutationFn: (input: EmailSettingsInput) =>
      api<EmailSettingsDto>('/company/email', { method: 'PUT', body: input }),
    onSuccess: (saved) => client.setQueryData(emailKey, saved),
  });
  const verify = useMutation({
    mutationFn: () => api<EmailSettingsDto>('/company/email/verify-domain', { method: 'POST' }),
    onSuccess: (saved) => client.setQueryData(emailKey, saved),
  });

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    try {
      await save.mutateAsync({
        mode,
        senderName,
        replyTo,
        domain,
        fromLocal,
        smtpHost,
        smtpPort: smtpPort ? Number(smtpPort) : null,
        smtpSecure,
        smtpUser,
        smtpPassword: smtpPassword || undefined,
        smtpFrom: smtpFrom || smtpUser,
        version: data.version,
      });
      toast(t('common.saved'));
    } catch (caught) {
      setError(errorText(caught));
      if (caught instanceof ApiError && caught.isVersionConflict) onConflict();
    }
  };

  const disabled = (m: EmailMode) =>
    (m === 'domain' && !data.domainAvailable) || (m === 'smtp' && !data.smtpAvailable);

  return (
    <Card className="p-6">
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
        {error && (
          <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
            {error}
          </p>
        )}
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-medium">{t('emailSettings.howSent')}</legend>
          {EMAIL_MODES.map((m) => (
            <label
              key={m}
              className="flex cursor-pointer items-start gap-3 rounded-xl border border-line p-3 has-checked:border-brand has-checked:bg-brand-soft has-disabled:cursor-not-allowed has-disabled:opacity-60"
            >
              <input
                type="radio"
                name="mode"
                className="mt-1 accent-brand"
                checked={mode === m}
                disabled={disabled(m) && data.mode !== m}
                onChange={() => setMode(m)}
              />
              <span className="flex flex-col">
                <span className="text-sm font-medium">{t(`emailSettings.modes.${m}`)}</span>
                <span className="text-xs text-ink-3">{t(`emailSettings.modeHints.${m}`)}</span>
                {disabled(m) && (
                  <span className="text-xs text-warning">{t('emailSettings.notOnServer')}</span>
                )}
              </span>
            </label>
          ))}
        </fieldset>

        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label={t('emailSettings.senderName')}
            hint={t('emailSettings.senderNameHint')}
            value={senderName}
            onChange={(e) => setSenderName(e.target.value)}
          />
          <TextField
            label={t('emailSettings.replyTo')}
            hint={t('emailSettings.replyToHint')}
            type="email"
            dir="ltr"
            value={replyTo}
            onChange={(e) => setReplyTo(e.target.value)}
          />
        </div>

        {mode === 'domain' && (
          <div className="flex flex-col gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField
                label={t('emailSettings.domain')}
                placeholder="acme.com"
                required
                dir="ltr"
                value={domain}
                onChange={(e) => setDomain(e.target.value)}
              />
              <TextField
                label={t('emailSettings.fromLocal')}
                hint={`${fromLocal || 'careers'}@${domain || 'acme.com'}`}
                dir="ltr"
                value={fromLocal}
                onChange={(e) => setFromLocal(e.target.value)}
              />
            </div>
            {data.mode === 'domain' && data.domain && (
              <DnsRecords data={data} verifying={verify.isPending} onVerify={() => verify.mutate()} />
            )}
          </div>
        )}

        {mode === 'smtp' && (
          <div className="flex flex-col gap-4">
            <p className="text-xs text-ink-3">{t('emailSettings.smtpHint')}</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField
                label={t('emailSettings.smtpHost')}
                placeholder="smtp.gmail.com"
                required
                dir="ltr"
                value={smtpHost}
                onChange={(e) => setSmtpHost(e.target.value)}
              />
              <TextField
                label={t('emailSettings.smtpPort')}
                type="number"
                required
                dir="ltr"
                value={smtpPort}
                onChange={(e) => setSmtpPort(e.target.value)}
              />
              <TextField
                label={t('emailSettings.smtpUser')}
                required
                dir="ltr"
                value={smtpUser}
                onChange={(e) => setSmtpUser(e.target.value)}
              />
              <TextField
                label={t('emailSettings.smtpPassword')}
                type="password"
                dir="ltr"
                autoComplete="new-password"
                placeholder={data.smtpPasswordSet ? t('emailSettings.passwordKept') : ''}
                value={smtpPassword}
                onChange={(e) => setSmtpPassword(e.target.value)}
              />
              <TextField
                label={t('emailSettings.smtpFrom')}
                type="email"
                dir="ltr"
                placeholder={smtpUser}
                value={smtpFrom}
                onChange={(e) => setSmtpFrom(e.target.value)}
              />
            </div>
            <Checkbox
              label={t('emailSettings.smtpSecure')}
              checked={smtpSecure}
              onChange={(e) => setSmtpSecure(e.target.checked)}
            />
          </div>
        )}

        <div>
          <Button type="submit" loading={save.isPending}>
            {t('common.save')}
          </Button>
        </div>
      </form>
    </Card>
  );
}

function DnsRecords({
  data,
  verifying,
  onVerify,
}: {
  data: EmailSettingsDto;
  verifying: boolean;
  onVerify: () => void;
}) {
  const { t } = useI18n();
  const status = data.domainStatus ?? 'not_started';
  return (
    <section className="flex flex-col gap-3 rounded-xl border border-line p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium">
          {t('emailSettings.dnsTitle')}{' '}
          <Badge tone={STATUS_TONE[status]}>{t(`emailSettings.domainStatuses.${status}`)}</Badge>
        </p>
        <Button variant="secondary" loading={verifying} onClick={onVerify}>
          {t('emailSettings.verify')}
        </Button>
      </div>
      <p className="text-xs text-ink-3">{t('emailSettings.dnsHint')}</p>
      <div className="overflow-x-auto">
        <table className="w-full text-start text-xs" dir="ltr">
          <thead className="text-ink-3">
            <tr>
              <th className="p-2 text-start">Type</th>
              <th className="p-2 text-start">Name</th>
              <th className="p-2 text-start">Value</th>
              <th className="p-2 text-start">Priority</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {data.dnsRecords.map((r) => (
              <tr key={`${r.type}-${r.name}-${r.value}`}>
                <td className="p-2 font-mono">{r.type}</td>
                <td className="p-2 font-mono break-all">{r.name}</td>
                <td className="p-2 font-mono break-all">{r.value}</td>
                <td className="p-2 font-mono">{r.priority ?? ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function StatusCard({ data }: { data: EmailSettingsDto }) {
  const { t } = useI18n();
  return (
    <Card className="h-fit p-6">
      <dl className="flex flex-col gap-4 text-sm">
        <div>
          <dt className="text-ink-3">{t('emailSettings.sendsAs')}</dt>
          <dd className="font-medium break-all" dir="ltr">
            {data.sendsAs}
          </dd>
        </div>
        <div>
          <dt className="text-ink-3">{t('emailSettings.replies')}</dt>
          <dd className="font-medium" dir="ltr">
            {data.replyTo ?? '—'}
          </dd>
        </div>
        <div>
          <dt className="mb-1 text-ink-3">{t('emailSettings.state')}</dt>
          <dd>
            <Badge tone={data.ready ? 'success' : 'warning'}>
              {data.ready ? t('emailSettings.ready') : t('emailSettings.notReady')}
            </Badge>
          </dd>
        </div>
        {data.mode === 'domain' && data.domainStatus !== 'verified' && (
          <p className="text-xs text-ink-3">{t('emailSettings.untilVerified')}</p>
        )}
      </dl>
    </Card>
  );
}

function TestCard() {
  const { t } = useI18n();
  const errorText = useErrorText();
  const [to, setTo] = useState('');
  const [result, setResult] = useState<TestEmailResultDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const test = useMutation({
    mutationFn: () => api<TestEmailResultDto>('/company/email/test', { method: 'POST', body: { to } }),
  });
  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setResult(null);
    try {
      setResult(await test.mutateAsync());
    } catch (caught) {
      setError(errorText(caught));
    }
  };
  return (
    <Card className="h-fit p-6">
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-3">
        <p className="text-sm font-medium">{t('emailSettings.testTitle')}</p>
        <TextField
          label={t('emailSettings.testTo')}
          type="email"
          dir="ltr"
          value={to}
          onChange={(e) => setTo(e.target.value)}
        />
        <div>
          <Button type="submit" variant="secondary" loading={test.isPending} disabled={!to}>
            {t('emailSettings.sendTest')}
          </Button>
        </div>
        {error && <p className="text-xs text-danger">{error}</p>}
        {result && (
          <p className={result.status === 'sent' ? 'text-xs text-success' : 'text-xs text-danger'}>
            {t(`emailSettings.testResults.${result.status}`)}
            {result.error && <span className="block break-all text-ink-3">{result.error}</span>}
          </p>
        )}
      </form>
    </Card>
  );
}

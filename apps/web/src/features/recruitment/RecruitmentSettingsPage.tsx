'use client';

import { MESSAGE_PLACEHOLDERS, type MessageTemplateDto } from '@hrms/shared';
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
  Table,
  TextAreaField,
  TextField,
  useToast,
  type Column,
} from '@/components/ui';
import { useErrorText } from '@/lib/errors';
import { useI18n } from '@/lib/i18n/provider';
import { careersLinks, useMessageTemplates, useRecruitmentSetup, useSaveTemplate } from './api';

/** Where jobs are posted (careers page, embed, feed, LinkedIn) and the messages candidates get. */
export function RecruitmentSettingsPage() {
  const { t } = useI18n();
  const setup = useRecruitmentSetup();
  const templates = useMessageTemplates();
  const [editing, setEditing] = useState<MessageTemplateDto | null>(null);

  const columns: Column<MessageTemplateDto>[] = [
    { key: 'key', header: t('recruitment.message'), cell: (m) => t(`recruitment.messageKeys.${m.key}`) },
    { key: 'channel', header: t('recruitment.channel'), cell: (m) => t(`recruitment.channels.${m.channel}`) },
    {
      key: 'text',
      header: t('recruitment.text'),
      cell: (m) => <span className="line-clamp-1 text-ink-2">{m.subject ?? m.body}</span>,
    },
    {
      key: 'enabled',
      header: t('recruitment.status'),
      cell: (m) => (
        <div className="flex gap-1">
          <Badge tone={m.enabled ? 'success' : 'neutral'}>{m.enabled ? t('recruitment.on') : t('recruitment.off')}</Badge>
          {m.version == null && <Badge tone="neutral">{t('recruitment.builtIn')}</Badge>}
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader title={t('recruitment.settings')} description={t('recruitment.settingsHint')} />
      {setup.data && <PostingCard slug={setup.data.slug} />}
      {setup.data && (!setup.data.emailReady || !setup.data.smsReady) && (
        <p className="mb-4 rounded-lg bg-warning-soft p-3 text-sm text-warning-on-soft">
          {[!setup.data.emailReady && t('recruitment.emailNotReady'), !setup.data.smsReady && t('recruitment.smsNotReady')]
            .filter(Boolean)
            .join(' ')}
        </p>
      )}
      <h2 className="mb-2 text-title font-semibold">{t('recruitment.candidateMessages')}</h2>
      <Table
        columns={columns}
        rows={templates.data}
        rowKey={(m) => `${m.key}-${m.channel}`}
        onRowClick={setEditing}
        loading={templates.isPending}
        error={templates.isError}
        onRetry={() => templates.refetch()}
      />
      <Drawer
        open={!!editing}
        onClose={() => setEditing(null)}
        title={editing ? `${t(`recruitment.messageKeys.${editing.key}`)} · ${t(`recruitment.channels.${editing.channel}`)}` : ''}
      >
        {editing && <TemplateForm key={`${editing.key}-${editing.channel}`} template={editing} onClose={() => setEditing(null)} />}
      </Drawer>
    </>
  );
}

function PostingCard({ slug }: { slug: string }) {
  const { t } = useI18n();
  const toast = useToast();
  const links = careersLinks(slug);
  const copy = async (text: string) => {
    await navigator.clipboard.writeText(text);
    toast(t('employees.copied'));
  };
  const row = (label: string, value: string, hint: string, open?: boolean) => (
    <div className="flex flex-col gap-1.5">
      <p className="text-label font-medium">{label}</p>
      <div className="flex gap-2">
        <code dir="ltr" className="min-w-0 flex-1 truncate rounded-xl border border-line bg-surface-low px-3 py-2 text-xs">
          {value}
        </code>
        <Button variant="secondary" onClick={() => copy(value)}>
          {t('employees.copy')}
        </Button>
        {open && (
          <a
            href={value}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-10 items-center rounded-full border border-line px-4 text-sm hover:bg-surface-low"
          >
            {t('recruitment.open')}
          </a>
        )}
      </div>
      <p className="text-xs text-ink-3">{hint}</p>
    </div>
  );
  return (
    <Card className="mb-6 flex flex-col gap-4 p-5">
      <h2 className="text-title font-semibold">{t('recruitment.posting')}</h2>
      {row(t('recruitment.careersPage'), links.page, t('recruitment.careersPageHint'), true)}
      {row(t('recruitment.embedCode'), links.embed, t('recruitment.embedHint'))}
      {row(t('recruitment.jobFeed'), links.feed, t('recruitment.jobFeedHint'), true)}
      <p className="text-sm text-ink-2">{t('recruitment.linkedInHint')}</p>
    </Card>
  );
}

function TemplateForm({ template, onClose }: { template: MessageTemplateDto; onClose: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const errorText = useErrorText();
  const save = useSaveTemplate();
  const [error, setError] = useState<string | null>(null);
  const [enabled, setEnabled] = useState(template.enabled);
  const [subject, setSubject] = useState(template.subject ?? '');
  const [body, setBody] = useState(template.body);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!body.trim()) {
      setError(t('common.required'));
      return;
    }
    try {
      await save.mutateAsync({
        key: template.key,
        channel: template.channel,
        input: { enabled, subject: template.channel === 'email' ? subject : '', body, version: template.version },
      });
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
            {t('common.save')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <ErrorNote error={error} />
        <Checkbox
          label={t('recruitment.sendThis')}
          description={t(`recruitment.messageWhen.${template.key}`)}
          checked={enabled}
          onChange={(e) => setEnabled(e.target.checked)}
        />
        {template.channel === 'email' && (
          <TextField label={t('recruitment.subject')} value={subject} onChange={(e) => setSubject(e.target.value)} />
        )}
        <TextAreaField
          label={t('recruitment.text')}
          rows={template.channel === 'email' ? 12 : 4}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          hint={template.channel === 'sms' ? t('recruitment.smsLength', { count: body.length }) : undefined}
        />
        <div>
          <p className="mb-1 text-xs font-medium text-ink-2">{t('recruitment.placeholders')}</p>
          <div dir="ltr" className="flex flex-wrap gap-1">
            {MESSAGE_PLACEHOLDERS.map((p) => (
              <code key={p} className="rounded bg-surface-2 px-1.5 py-0.5 text-xs">{`{{${p}}}`}</code>
            ))}
          </div>
        </div>
      </div>
    </DrawerForm>
  );
}

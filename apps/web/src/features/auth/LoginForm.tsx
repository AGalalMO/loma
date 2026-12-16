'use client';

import { signInSchema, workspaceSlug, type Me } from '@hrms/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useState, useSyncExternalStore } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Icon } from '@/components/icons';
import { Logo } from '@/components/Logo';
import { Button, Card, TextField } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { useErrorText } from '@/lib/errors';
import { useI18n } from '@/lib/i18n/provider';
import { setLocaleCookie, switchLocale } from '@/lib/session';
import { workspaceFromHost } from '@/lib/workspace';

/** Only same-site paths, so a crafted link can't send the user elsewhere after signing in. */
/** The form sends an empty workspace for a platform admin; the API wants it left out. */
const formSchema = signInSchema.extend({
  workspace: z.union([z.literal(''), workspaceSlug]).transform((value) => value || undefined),
});

const noSubscribe = () => () => {};

const safeNext = (value: string | null) =>
  value && value.startsWith('/') && !value.startsWith('//') ? value : '/';

export function LoginForm() {
  const { t, locale } = useI18n();
  const errorText = useErrorText();
  const [error, setError] = useState<string | null>(null);
  // The page is prerendered with no address (server: null); the browser reads it from the URL.
  const hostWorkspace = useSyncExternalStore(
    noSubscribe,
    () => workspaceFromHost(window.location.hostname),
    () => null,
  );

  const form = useForm<z.input<typeof formSchema>, unknown, z.output<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: { workspace: '', email: '', password: '' },
  });

  const onSubmit = form.handleSubmit(async (values) => {
    setError(null);
    try {
      const me = await api<Me>('/auth/sign-in', {
        method: 'POST',
        body: { ...values, workspace: hostWorkspace ?? values.workspace },
      });
      const next = safeNext(new URLSearchParams(window.location.search).get('next'));
      // The user's language decides which page tree the proxy serves from now on.
      if (me.locale !== locale) setLocaleCookie(me.locale);
      // A full load: the proxy now sees the session cookie, and the shell starts clean.
      window.location.assign(next);
    } catch (caught) {
      setError(caught instanceof ApiError && caught.status === 401 ? t('login.invalid') : errorText(caught));
    }
  });

  const { errors, isSubmitting } = form.formState;

  return (
    <div className="flex min-h-dvh flex-col justify-between p-6">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between">
        <div className="flex items-center gap-2.5">
          <Logo height={36} />
        </div>
        <button
          type="button"
          onClick={() => switchLocale(locale === 'ar' ? 'en' : 'ar')}
          className="flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1.5 text-label font-medium transition-colors duration-100 hover:bg-surface-low"
        >
          <Icon name="globe" size={18} className="text-ink-2" />
          {t('shell.language')}
        </button>
      </header>
      <main className="mx-auto my-8 w-full max-w-[440px]">
      <Card className="flex flex-col gap-6 p-8">
        <div className="flex flex-col gap-1.5">
          <h1 className="text-headline font-semibold">{t('login.title')}</h1>
          <p className="text-sm text-pretty text-ink-2">
            {hostWorkspace ? t('login.signingInto', { workspace: hostWorkspace }) : t('login.subtitle')}
          </p>
        </div>
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
          {!hostWorkspace && (
            <TextField
              label={t('login.workspace')}
              hint={t('login.workspaceHint')}
              autoComplete="organization"
              autoCapitalize="none"
              spellCheck={false}
              dir="ltr"
              error={errors.workspace?.message}
              {...form.register('workspace')}
            />
          )}
          <TextField
            label={t('login.email')}
            type="email"
            autoComplete="username"
            dir="ltr"
            required
            error={errors.email && t('common.required')}
            {...form.register('email')}
          />
          <TextField
            label={t('login.password')}
            type="password"
            autoComplete="current-password"
            required
            error={errors.password && t('common.required')}
            {...form.register('password')}
          />
          {error && (
            <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger-on-soft">
              {error}
            </p>
          )}
          <Button type="submit" loading={isSubmitting} className="w-full">
            {t('login.submit')}
            <Icon name="chevronEnd" size={18} />
          </Button>
        </form>
        <p className="border-t border-line pt-4 text-[13px] text-ink-2">{t('login.footerNote')}</p>
      </Card>
      </main>
      <footer className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-2 text-[13px] text-ink-2">
        <span>{t('login.copyright')}</span>
        <span>{t('login.help')}</span>
      </footer>
    </div>
  );
}

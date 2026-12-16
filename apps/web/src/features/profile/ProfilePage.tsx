'use client';

import { changePasswordSchema, type ChangePasswordInput, type Locale } from '@hrms/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Button, Card, PageHeader, SelectField, TextField, useToast } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { useErrorText } from '@/lib/errors';
import { useI18n } from '@/lib/i18n/provider';
import { switchLocale, useMe } from '@/lib/session';

export function ProfilePage() {
  const { t, locale } = useI18n();
  const toast = useToast();
  const errorText = useErrorText();
  const { data: me } = useMe();
  const [error, setError] = useState<string | null>(null);

  const form = useForm<ChangePasswordInput>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: { currentPassword: '', newPassword: '' },
  });

  const onLanguage = async (next: Locale) => {
    // Saved on the account, so it follows the user to other devices; then applied here.
    await api('/me/preferences', { method: 'PATCH', body: { locale: next } }).catch(() => undefined);
    switchLocale(next);
  };

  const onSubmit = form.handleSubmit(async (values) => {
    setError(null);
    try {
      await api('/me/password', { method: 'POST', body: values });
      form.reset();
      toast(t('profile.passwordChanged'));
    } catch (caught) {
      setError(
        caught instanceof ApiError && caught.errorCode === 'wrong_password'
          ? t('profile.wrongPassword')
          : errorText(caught),
      );
    }
  });

  const { errors, isSubmitting } = form.formState;

  return (
    <>
      <PageHeader title={t('profile.title')} description={me ? `${me.name} · ${me.email}` : undefined} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="h-fit p-6">
          <SelectField
            label={t('profile.language')}
            value={locale}
            onChange={(event) => onLanguage(event.target.value as Locale)}
            options={[
              { value: 'en', label: t('languages.en') },
              { value: 'ar', label: t('languages.ar') },
            ]}
          />
        </Card>
        <Card className="p-6">
          <h2 className="mb-4 font-semibold">{t('profile.changePassword')}</h2>
          <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
            {error && (
              <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
                {error}
              </p>
            )}
            <TextField
              label={t('profile.currentPassword')}
              type="password"
              autoComplete="current-password"
              required
              error={errors.currentPassword && t('common.required')}
              {...form.register('currentPassword')}
            />
            <TextField
              label={t('profile.newPassword')}
              type="password"
              autoComplete="new-password"
              required
              hint={t('users.passwordHint')}
              error={errors.newPassword?.message}
              {...form.register('newPassword')}
            />
            <div>
              <Button type="submit" loading={isSubmitting}>
                {t('profile.changePassword')}
              </Button>
            </div>
          </form>
        </Card>
      </div>
    </>
  );
}

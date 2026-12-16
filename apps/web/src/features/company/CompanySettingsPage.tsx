'use client';

import { updateCompanySchema, type CompanyDto, type UpdateCompanyInput } from '@hrms/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Badge, Button, Card, PageHeader, SelectField, TextField, useToast } from '@/components/ui';
import { Spinner } from '@/components/icons';
import { api, ApiError } from '@/lib/api';
import { useErrorText } from '@/lib/errors';
import { useI18n } from '@/lib/i18n/provider';
import { meKey, useMe } from '@/lib/session';

const companyKey = ['company'] as const;

/**
 * A page, not a drawer: it is one record that is always there, so there is no list to return to.
 */
export function CompanySettingsPage() {
  const { t } = useI18n();
  const toast = useToast();
  const errorText = useErrorText();
  const client = useQueryClient();
  const { data: me } = useMe();
  const company = useQuery({
    queryKey: companyKey,
    queryFn: ({ signal }) => api<CompanyDto>('/company', { signal }),
  });
  const [error, setError] = useState<string | null>(null);

  const timezones = useMemo(
    () => Intl.supportedValuesOf('timeZone').map((zone) => ({ value: zone, label: zone })),
    [],
  );
  const form = useForm<UpdateCompanyInput>({ resolver: zodResolver(updateCompanySchema) });

  useEffect(() => {
    if (company.data) {
      const { name, defaultLocale, timezone, version } = company.data;
      form.reset({ name, defaultLocale, timezone, version });
    }
  }, [company.data, form]);

  const save = useMutation({
    mutationFn: (input: UpdateCompanyInput) => api<CompanyDto>('/company', { method: 'PATCH', body: input }),
    onSuccess: (data) => client.setQueryData(companyKey, data),
    onSettled: () => client.invalidateQueries({ queryKey: meKey }), // the company name in the shell
  });

  const onSubmit = form.handleSubmit(async (values) => {
    setError(null);
    try {
      await save.mutateAsync(values);
      toast(t('common.saved'));
    } catch (caught) {
      setError(errorText(caught));
      if (caught instanceof ApiError && caught.isVersionConflict) await company.refetch();
    }
  });

  if (company.isPending) return <Spinner className="text-ink-3" />;
  if (!company.data) return <p className="text-sm text-ink-3">{t('common.loadFailed')}</p>;
  const { errors, isSubmitting } = form.formState;

  return (
    <>
      <PageHeader title={t('company.title')} />
      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <Card className="p-6">
          <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
            {error && (
              <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
                {error}
              </p>
            )}
            <TextField
              label={t('company.name')}
              required
              error={errors.name && t('common.required')}
              {...form.register('name')}
            />
            <SelectField
              label={t('company.defaultLanguage')}
              options={[
                { value: 'en', label: t('languages.en') },
                { value: 'ar', label: t('languages.ar') },
              ]}
              {...form.register('defaultLocale')}
            />
            <SelectField
              label={t('company.timezone')}
              options={timezones}
              dir="ltr"
              {...form.register('timezone')}
            />
            <div>
              <Button type="submit" loading={isSubmitting}>
                {t('common.save')}
              </Button>
            </div>
          </form>
        </Card>
        <Card className="h-fit p-6">
          <dl className="flex flex-col gap-4 text-sm">
            <div>
              <dt className="text-ink-3">{t('company.workspace')}</dt>
              <dd className="font-medium" dir="ltr">
                {company.data.slug}
              </dd>
            </div>
            <div>
              <dt className="mb-1.5 text-ink-3">{t('company.modules')}</dt>
              <dd className="flex flex-wrap gap-1.5">
                {(me?.company?.modules ?? []).map((key) => (
                  <Badge key={key} tone="brand">
                    {t(`modules.${key}`)}
                  </Badge>
                ))}
              </dd>
              <p className="mt-2 text-xs text-ink-3">{t('company.modulesHint')}</p>
            </div>
          </dl>
        </Card>
      </div>
    </>
  );
}

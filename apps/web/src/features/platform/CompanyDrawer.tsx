'use client';

import { MODULE_KEYS, MODULES, createCompanySchema, type CompanyDto, type ModuleKey } from '@hrms/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import {
  Badge,
  Button,
  Checkbox,
  Drawer,
  DrawerForm,
  ErrorNote,
  SelectField,
  TextField,
  useToast,
} from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { useErrorText } from '@/lib/errors';
import { useI18n } from '@/lib/i18n/provider';
import { companiesKey } from './CompaniesPage';

/** Adding asks for the first admin too; editing changes the subscription and status. */
const editSchema = z.object({
  name: createCompanySchema.shape.name,
  status: z.enum(['active', 'suspended']),
  modules: z.array(z.string()),
});

type CreateValues = z.input<typeof createCompanySchema>;
type EditValues = z.infer<typeof editSchema>;

const rootDomain = process.env.NEXT_PUBLIC_ROOT_DOMAIN ?? 'localhost';

export function CompanyDrawer({
  company,
  onClose,
}: {
  company: CompanyDto | null | undefined;
  onClose: () => void;
}) {
  const { t } = useI18n();
  return (
    <Drawer
      open={company !== undefined}
      onClose={onClose}
      title={company ? t('companies.editTitle') : t('companies.addTitle')}
      description={company?.slug}
      size="lg"
    >
      {company === null && <CreateForm onDone={onClose} />}
      {company && <EditForm key={company.id} company={company} onDone={onClose} />}
    </Drawer>
  );
}

function ModulePicker({ value, onChange }: { value: string[]; onChange: (modules: string[]) => void }) {
  const { t } = useI18n();
  const selected = new Set(value);
  return (
    <fieldset>
      <legend className="mb-1 text-sm font-medium">{t('companies.modules')}</legend>
      <div className="grid sm:grid-cols-2">
        {MODULE_KEYS.filter((key) => !MODULES[key].alwaysOn).map((key: ModuleKey) => (
          <Checkbox
            key={key}
            label={
              <span className="flex items-center gap-2">
                {t(`modules.${key}`)} {!MODULES[key].available && <Badge>{t('companies.comingSoon')}</Badge>}
              </span>
            }
            checked={selected.has(key)}
            onChange={(event) => {
              const next = new Set(selected);
              if (event.target.checked) next.add(key);
              else next.delete(key);
              onChange([...next]);
            }}
          />
        ))}
      </div>
    </fieldset>
  );
}

function Footer({
  onCancel,
  loading,
  submitLabel,
}: {
  onCancel: () => void;
  loading: boolean;
  submitLabel: string;
}) {
  const { t } = useI18n();
  return (
    <>
      <Button variant="secondary" onClick={onCancel}>
        {t('common.cancel')}
      </Button>
      <Button type="submit" loading={loading}>
        {submitLabel}
      </Button>
    </>
  );
}

function CreateForm({ onDone }: { onDone: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const errorText = useErrorText();
  const client = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const form = useForm<CreateValues, unknown, z.output<typeof createCompanySchema>>({
    resolver: zodResolver(createCompanySchema),
    defaultValues: {
      name: '',
      slug: '',
      modules: [],
      defaultLocale: 'en',
      admin: { name: '', email: '', password: '' },
    },
  });
  const create = useMutation({
    mutationFn: (input: z.output<typeof createCompanySchema>) =>
      api<CompanyDto>('/platform/companies', { method: 'POST', body: input }),
    onSettled: () => client.invalidateQueries({ queryKey: companiesKey }),
  });

  const onSubmit = form.handleSubmit(async (values) => {
    setError(null);
    try {
      await create.mutateAsync(values);
      toast(t('common.saved'));
      onDone();
    } catch (caught) {
      setError(errorText(caught));
    }
  });

  const { errors, isSubmitting } = form.formState;
  const slug = useWatch({ control: form.control, name: 'slug' });

  return (
    <DrawerForm
      onSubmit={onSubmit}
      footer={<Footer onCancel={onDone} loading={isSubmitting} submitLabel={t('common.create')} />}
    >
      <div className="flex flex-col gap-4">
        <ErrorNote error={error} />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label={t('companies.name')}
            required
            autoFocus
            error={errors.name && t('common.required')}
            {...form.register('name')}
          />
          <TextField
            label={t('companies.workspace')}
            required
            dir="ltr"
            autoCapitalize="none"
            spellCheck={false}
            hint={t('companies.workspaceHint', { example: `${slug || 'acme'}.${rootDomain}` })}
            error={errors.slug?.message}
            {...form.register('slug')}
          />
        </div>
        <SelectField
          label={t('companies.language')}
          options={[
            { value: 'en', label: t('languages.en') },
            { value: 'ar', label: t('languages.ar') },
          ]}
          {...form.register('defaultLocale')}
        />
        <Controller
          control={form.control}
          name="modules"
          render={({ field }) => <ModulePicker value={field.value ?? []} onChange={field.onChange} />}
        />
        <fieldset className="rounded-xl border border-line p-4">
          <legend className="px-1 text-sm font-semibold">{t('companies.admin')}</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              label={t('companies.adminName')}
              required
              error={errors.admin?.name && t('common.required')}
              {...form.register('admin.name')}
            />
            <TextField
              label={t('companies.adminEmail')}
              type="email"
              dir="ltr"
              required
              error={errors.admin?.email?.message}
              {...form.register('admin.email')}
            />
            <TextField
              label={t('companies.adminPassword')}
              type="password"
              autoComplete="new-password"
              required
              hint={t('users.passwordHint')}
              error={errors.admin?.password?.message}
              containerClassName="sm:col-span-2"
              {...form.register('admin.password')}
            />
          </div>
        </fieldset>
      </div>
    </DrawerForm>
  );
}

function EditForm({ company, onDone }: { company: CompanyDto; onDone: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const errorText = useErrorText();
  const client = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(company.version);
  const form = useForm<EditValues>({
    resolver: zodResolver(editSchema),
    defaultValues: { name: company.name, status: company.status, modules: company.modules },
  });

  const update = useMutation({
    mutationFn: (input: EditValues & { version: number }) =>
      api<CompanyDto>(`/platform/companies/${company.id}`, { method: 'PATCH', body: input }),
    onSettled: () => client.invalidateQueries({ queryKey: companiesKey }),
  });

  const onSubmit = form.handleSubmit(async (values) => {
    setError(null);
    try {
      await update.mutateAsync({ ...values, version });
      toast(t('common.saved'));
      onDone();
    } catch (caught) {
      setError(errorText(caught));
      if (caught instanceof ApiError && caught.isVersionConflict) {
        const fresh = await api<CompanyDto>(`/platform/companies/${company.id}`).catch(() => null);
        if (fresh) {
          setVersion(fresh.version);
          form.reset({ name: fresh.name, status: fresh.status, modules: fresh.modules });
        }
      }
    }
  });

  const { errors, isSubmitting } = form.formState;

  return (
    <DrawerForm
      onSubmit={onSubmit}
      footer={<Footer onCancel={onDone} loading={isSubmitting} submitLabel={t('common.save')} />}
    >
      <div className="flex flex-col gap-4">
        <ErrorNote error={error} />
        <TextField
          label={t('companies.name')}
          required
          autoFocus
          error={errors.name && t('common.required')}
          {...form.register('name')}
        />
        <SelectField
          label={t('companies.status')}
          hint={t('companies.suspendHint')}
          options={[
            { value: 'active', label: t('companies.statusActive') },
            { value: 'suspended', label: t('companies.statusSuspended') },
          ]}
          {...form.register('status')}
        />
        <Controller
          control={form.control}
          name="modules"
          render={({ field }) => <ModulePicker value={field.value ?? []} onChange={field.onChange} />}
        />
      </div>
    </DrawerForm>
  );
}

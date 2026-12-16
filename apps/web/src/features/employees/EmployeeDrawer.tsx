'use client';

import {
  CONTRACT_TYPES,
  EMPLOYEE_STATUSES,
  GENDERS,
  createEmployeeSchema,
  type EmployeeDto,
  type EmployeeWithLoginDto,
} from '@hrms/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useState, type ReactNode } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import type { z } from 'zod';
import {
  Button,
  Checkbox,
  Drawer,
  DrawerForm,
  ErrorNote,
  SelectField,
  TextAreaField,
  TextField,
  useToast,
} from '@/components/ui';
import { ApiError } from '@/lib/api';
import { useErrorText } from '@/lib/errors';
import { useI18n } from '@/lib/i18n/provider';
import { can, useMe } from '@/lib/session';
import { useOrgUnits } from '../organization/api';
import { useRoles } from '../roles/api';
import { useUsers } from '../users/api';
import { fetchEmployee, useCreateEmployeeAccount, useEmployees, useSaveEmployee } from './api';

type FormValues = z.input<typeof createEmployeeSchema>;

const today = () => new Date().toISOString().slice(0, 10);

const valuesOf = (e: EmployeeDto | null): FormValues => ({
  employeeNo: e?.employeeNo ?? '',
  firstName: e?.firstName ?? '',
  lastName: e?.lastName ?? '',
  workEmail: e?.workEmail ?? '',
  phone: e?.phone ?? '',
  gender: e?.gender ?? '',
  birthDate: e?.birthDate ?? '',
  nationalId: e?.nationalId ?? '',
  address: e?.address ?? '',
  departmentId: e?.department?.id ?? '',
  jobTitleId: e?.jobTitle?.id ?? '',
  managerId: e?.manager?.id ?? '',
  userId: e?.user?.id ?? '',
  hireDate: e?.hireDate ?? today(),
  contractType: e?.contractType ?? 'full_time',
  status: e?.status ?? 'active',
  terminationDate: e?.terminationDate ?? '',
  notes: e?.notes ?? '',
});

/** `employee`: undefined closed, null adding, an employee editing (or viewing, when read-only). */
export function EmployeeDrawer({
  employee,
  readOnly,
  onClose,
  onLogin,
}: {
  employee: EmployeeDto | null | undefined;
  readOnly: boolean;
  onClose: () => void;
  /** A login was made with a generated password: show it to HR once. */
  onLogin: (login: { email: string; password: string }) => void;
}) {
  const { t } = useI18n();
  return (
    <Drawer
      open={employee !== undefined}
      onClose={onClose}
      title={employee ? employee.fullName : t('employees.addTitle')}
      description={employee?.jobTitle?.name}
    >
      {employee !== undefined && (
        <EmployeeForm
          key={employee?.id ?? 'new'}
          employee={employee}
          readOnly={readOnly}
          onClose={onClose}
          onLogin={onLogin}
        />
      )}
    </Drawer>
  );
}

function EmployeeForm({
  employee,
  readOnly,
  onClose,
  onLogin,
}: {
  employee: EmployeeDto | null;
  readOnly: boolean;
  onClose: () => void;
  onLogin: (login: { email: string; password: string }) => void;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const errorText = useErrorText();
  const { data: me } = useMe();
  const save = useSaveEmployee();
  const departments = useOrgUnits('departments');
  const jobTitles = useOrgUnits('job-titles');
  // Pickers list the first 100; enough for a medium company's first screens, a search picker comes later.
  const managers = useEmployees({ page: 1, pageSize: 100 }, !readOnly);
  const canSeeUsers = can(me, 'core.users.view') || can(me, 'core.users.manage');
  const users = useUsers({ page: 1, pageSize: 100 }, canSeeUsers && !readOnly);

  const canGrantRoles = can(me, 'core.users.manage');
  const roles = useRoles(canGrantRoles && !readOnly);
  const createAccount = useCreateEmployeeAccount();

  const [loaded, setLoaded] = useState<EmployeeDto | null>(employee);
  const [error, setError] = useState<string | null>(null);
  // A new sign-in account, made with the file (or for an existing employee without one).
  // New employees get a login by default; the password is generated and shown to HR once.
  const [withAccount, setWithAccount] = useState(!employee);
  const [accountEmail, setAccountEmail] = useState('');
  const [accountRole, setAccountRole] = useState('');
  const [accountError, setAccountError] = useState<string | undefined>();
  const hasAccount = !!loaded?.user;

  const form = useForm({ resolver: zodResolver(createEmployeeSchema), defaultValues: valuesOf(employee) });
  const { errors, isSubmitting } = form.formState;
  const workEmail = useWatch({ control: form.control, name: 'workEmail' });

  const onSubmit = form.handleSubmit(async (values) => {
    setError(null);
    const email = (accountEmail || values.workEmail || '').trim();
    const account = withAccount && !hasAccount
      ? { email: email || undefined, roleIds: accountRole ? [accountRole] : [] }
      : undefined;
    if (account) {
      const problem = /^\S+@\S+\.\S+$/.test(email) ? undefined : t('employees.loginEmailRequired');
      setAccountError(problem);
      if (problem) return;
    }
    try {
      let login: EmployeeWithLoginDto['login'] = null;
      if (loaded) {
        await save.mutateAsync({ id: loaded.id, input: { ...values, version: loaded.version } });
        if (account) login = (await createAccount.mutateAsync({ id: loaded.id, input: account })).login;
      } else {
        const created = await save.mutateAsync({ input: { ...values, userId: account ? null : values.userId, account } });
        login = (created as EmployeeWithLoginDto).login;
      }
      toast(t('common.saved'));
      if (login) onLogin(login);
      onClose();
    } catch (caught) {
      setError(errorText(caught));
      if (caught instanceof ApiError && caught.isVersionConflict && loaded) {
        const fresh = await fetchEmployee(loaded.id).catch(() => null);
        if (fresh) {
          setLoaded(fresh);
          form.reset(valuesOf(fresh));
        }
      }
    }
  });

  const none = { value: '', label: '—' };
  const options = (items: { id: string; name: string }[] | undefined) => [
    none,
    ...(items ?? []).map((item) => ({ value: item.id, label: item.name })),
  ];
  const managerOptions = [
    none,
    ...(managers.data?.items ?? [])
      .filter((m) => m.id !== loaded?.id)
      .map((m) => ({ value: m.id, label: m.fullName })),
  ];
  // Keep the current manager selectable even when outside the first page.
  if (loaded?.manager && !managerOptions.some((o) => o.value === loaded.manager!.id)) {
    managerOptions.push({ value: loaded.manager.id, label: loaded.manager.name });
  }
  const userOptions = [none, ...(users.data?.items ?? []).map((u) => ({ value: u.id, label: `${u.name} (${u.email})` }))];
  if (loaded?.user && !userOptions.some((o) => o.value === loaded.user!.id)) {
    userOptions.push({ value: loaded.user.id, label: `${loaded.user.name} (${loaded.user.email})` });
  }

  return (
    <DrawerForm
      onSubmit={onSubmit}
      footer={
        readOnly ? (
          <Button variant="secondary" onClick={onClose}>
            {t('common.close')}
          </Button>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" loading={isSubmitting}>
              {loaded ? t('common.save') : t('common.create')}
            </Button>
          </>
        )
      }
    >
      <fieldset disabled={readOnly} className="flex flex-col gap-6">
        <ErrorNote error={error} />

        <Section title={t('employees.personal')}>
          <TextField
            label={t('employees.employeeNo')}
            required
            dir="ltr"
            autoFocus={!loaded}
            error={errors.employeeNo && t('common.required')}
            {...form.register('employeeNo')}
          />
          <SelectField
            label={t('employees.gender')}
            options={[none, ...GENDERS.map((g) => ({ value: g, label: t(`employees.genders.${g}`) }))]}
            {...form.register('gender')}
          />
          <TextField
            label={t('employees.firstName')}
            required
            error={errors.firstName && t('common.required')}
            {...form.register('firstName')}
          />
          <TextField
            label={t('employees.lastName')}
            required
            error={errors.lastName && t('common.required')}
            {...form.register('lastName')}
          />
          <TextField label={t('employees.birthDate')} type="date" {...form.register('birthDate')} />
          <TextField label={t('employees.nationalId')} dir="ltr" {...form.register('nationalId')} />
          <TextField
            label={t('employees.workEmail')}
            type="email"
            dir="ltr"
            error={errors.workEmail?.message}
            {...form.register('workEmail')}
          />
          <TextField label={t('employees.phone')} type="tel" dir="ltr" {...form.register('phone')} />
          <TextAreaField
            label={t('employees.address')}
            rows={2}
            containerClassName="sm:col-span-2"
            {...form.register('address')}
          />
        </Section>

        <Section title={t('employees.job')}>
          <SelectField
            label={t('employees.department')}
            options={options(departments.data)}
            {...form.register('departmentId')}
          />
          <SelectField
            label={t('employees.jobTitle')}
            options={options(jobTitles.data)}
            {...form.register('jobTitleId')}
          />
          <SelectField label={t('employees.manager')} options={managerOptions} {...form.register('managerId')} />
          <TextField
            label={t('employees.hireDate')}
            type="date"
            required
            error={errors.hireDate && t('common.required')}
            {...form.register('hireDate')}
          />
          <SelectField
            label={t('employees.contractType')}
            options={CONTRACT_TYPES.map((c) => ({ value: c, label: t(`employees.contractTypes.${c}`) }))}
            {...form.register('contractType')}
          />
          <SelectField
            label={t('employees.status')}
            options={EMPLOYEE_STATUSES.map((s) => ({ value: s, label: t(`employees.statuses.${s}`) }))}
            {...form.register('status')}
          />
          <TextField label={t('employees.terminationDate')} type="date" {...form.register('terminationDate')} />
        </Section>

        <Section title={t('employees.account')}>
          {hasAccount ? (
            <p className="text-sm text-ink-2 sm:col-span-2" dir="auto">
              {t('employees.hasAccount', { email: loaded!.user!.email })}
            </p>
          ) : (
            !readOnly && (
              <Checkbox
                className="sm:col-span-2"
                label={t('employees.createAccount')}
                description={t('employees.createAccountHint')}
                checked={withAccount}
                onChange={(e) => setWithAccount(e.target.checked)}
              />
            )
          )}
          {withAccount && !hasAccount && (
            <>
              <TextField
                label={t('employees.loginEmail')}
                type="email"
                dir="ltr"
                autoComplete="off"
                placeholder={workEmail ?? ''}
                hint={t('employees.loginEmailHint')}
                value={accountEmail}
                error={accountError}
                onChange={(e) => setAccountEmail(e.target.value)}
              />

              {canGrantRoles && (
                <SelectField
                  label={t('employees.loginRole')}
                  containerClassName="sm:col-span-2"
                  value={accountRole}
                  onChange={(e) => setAccountRole(e.target.value)}
                  options={[
                    { value: '', label: t('employees.defaultRole') },
                    ...(roles.data ?? []).filter((r) => r.key !== 'employee').map((r) => ({ value: r.id, label: r.name })),
                  ]}
                />
              )}
            </>
          )}
          {!withAccount && !hasAccount && canSeeUsers && (
            <SelectField
              label={t('employees.userAccount')}
              hint={t('employees.userAccountHint')}
              options={userOptions}
              containerClassName="sm:col-span-2"
              {...form.register('userId')}
            />
          )}
          {hasAccount && canSeeUsers && (
            <SelectField
              label={t('employees.userAccount')}
              hint={t('employees.userAccountHint')}
              options={userOptions}
              containerClassName="sm:col-span-2"
              {...form.register('userId')}
            />
          )}
        </Section>

        <TextAreaField label={t('employees.notes')} rows={3} {...form.register('notes')} />
      </fieldset>
    </DrawerForm>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-3 text-sm font-semibold text-ink-2">{title}</h3>
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </section>
  );
}

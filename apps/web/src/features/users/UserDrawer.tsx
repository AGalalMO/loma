'use client';

import { createUserSchema, setUserPasswordSchema, type UserDto } from '@hrms/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button, Checkbox, Drawer, DrawerForm, ErrorNote, TextField, useToast } from '@/components/ui';
import { ApiError } from '@/lib/api';
import { useErrorText } from '@/lib/errors';
import { useI18n } from '@/lib/i18n/provider';
import { useMe } from '@/lib/session';
import { useRoles } from '../roles/api';
import { fetchUser, useSaveUser, useSetUserPassword } from './api';

/** One form for both modes; the password is only asked for when adding. */
const formSchema = createUserSchema.extend({
  password: z.string(),
  isActive: z.boolean(),
});
type FormValues = z.input<typeof formSchema>;

const valuesOf = (user: UserDto | null): FormValues => ({
  name: user?.name ?? '',
  email: user?.email ?? '',
  password: '',
  isActive: user?.isActive ?? true,
  roleIds: user?.roles.map((role) => role.id) ?? [],
});

/** `user`: undefined closed, null adding, a user editing. */
export function UserDrawer({ user, onClose }: { user: UserDto | null | undefined; onClose: () => void }) {
  const { t } = useI18n();
  return (
    <Drawer
      open={user !== undefined}
      onClose={onClose}
      title={user ? t('users.editTitle') : t('users.addTitle')}
      description={user?.email}
    >
      {/* Keyed by the record, so opening another user starts a fresh form from that user's data. */}
      {user !== undefined && <UserForm key={user?.id ?? 'new'} user={user} onClose={onClose} />}
    </Drawer>
  );
}

function UserForm({ user, onClose }: { user: UserDto | null; onClose: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const errorText = useErrorText();
  const { data: me } = useMe();
  const roles = useRoles();
  const save = useSaveUser();

  const adding = user === null;
  // The version the form was loaded at; replaced when a conflict reloads the user.
  const [loaded, setLoaded] = useState<UserDto | null>(user);
  const [error, setError] = useState<string | null>(null);

  const form = useForm<FormValues>({
    resolver: zodResolver(
      adding ? formSchema.extend({ password: createUserSchema.shape.password }) : formSchema,
    ) as never,
    defaultValues: valuesOf(user),
  });

  const onSubmit = form.handleSubmit(async (values) => {
    setError(null);
    try {
      if (adding) {
        await save.mutateAsync({
          input: {
            name: values.name,
            email: values.email,
            password: values.password,
            roleIds: values.roleIds ?? [],
          },
        });
      } else {
        await save.mutateAsync({
          id: loaded!.id,
          input: {
            version: loaded!.version,
            name: values.name,
            isActive: values.isActive,
            roleIds: values.roleIds,
          },
        });
      }
      toast(t('common.saved'));
      onClose();
    } catch (caught) {
      setError(errorText(caught));
      // Someone saved first: show their version, so this edit is made on top of it.
      if (caught instanceof ApiError && caught.isVersionConflict && loaded) {
        const fresh = await fetchUser(loaded.id).catch(() => null);
        if (fresh) {
          setLoaded(fresh);
          form.reset(valuesOf(fresh));
        }
      }
    }
  });

  const { errors, isSubmitting } = form.formState;
  const isSelf = !!loaded && loaded.id === me?.id;

  return (
    <DrawerForm
      onSubmit={onSubmit}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" loading={isSubmitting}>
            {adding ? t('common.create') : t('common.save')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <ErrorNote error={error} />
        <TextField
          label={t('users.name')}
          required
          autoFocus
          error={errors.name && t('common.required')}
          {...form.register('name')}
        />
        {adding && (
          <>
            <TextField
              label={t('users.email')}
              type="email"
              dir="ltr"
              required
              error={errors.email?.message}
              {...form.register('email')}
            />
            <TextField
              label={t('users.password')}
              type="password"
              autoComplete="new-password"
              required
              hint={t('users.passwordHint')}
              error={errors.password?.message}
              {...form.register('password')}
            />
          </>
        )}
        {!adding && (
          <Controller
            control={form.control}
            name="isActive"
            render={({ field }) => (
              <Checkbox
                label={t('users.activeLabel')}
                checked={field.value}
                disabled={isSelf}
                onChange={(event) => field.onChange(event.target.checked)}
              />
            )}
          />
        )}

        <fieldset>
          <legend className="mb-1 text-sm font-medium">{t('users.roles')}</legend>
          <Controller
            control={form.control}
            name="roleIds"
            render={({ field }) => {
              const selected = new Set(field.value ?? []);
              return (
                <div className="flex flex-col">
                  {roles.data?.map((role) => (
                    <Checkbox
                      key={role.id}
                      label={role.name}
                      description={role.description ?? undefined}
                      checked={selected.has(role.id)}
                      onChange={(event) => {
                        const next = new Set(selected);
                        if (event.target.checked) next.add(role.id);
                        else next.delete(role.id);
                        field.onChange([...next]);
                      }}
                    />
                  ))}
                </div>
              );
            }}
          />
        </fieldset>

        {!adding && loaded && !isSelf && <SetPassword userId={loaded.id} />}
      </div>
    </DrawerForm>
  );
}

/** Its own small form inside the drawer: setting a password is a separate, immediate action. */
function SetPassword({ userId }: { userId: string }) {
  const { t } = useI18n();
  const toast = useToast();
  const errorText = useErrorText();
  const setPassword = useSetUserPassword();
  const [password, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    const parsed = setUserPasswordSchema.safeParse({ password });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? t('common.required'));
      return;
    }
    setError(null);
    try {
      await setPassword.mutateAsync({ id: userId, password });
      setValue('');
      toast(t('users.passwordSet'));
    } catch (caught) {
      setError(errorText(caught));
    }
  };

  return (
    <section className="mt-2 rounded-xl border border-line p-4">
      <h3 className="text-sm font-semibold">{t('users.setPassword')}</h3>
      <p className="mb-3 text-xs text-ink-3">{t('users.setPasswordHint')}</p>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
        <TextField
          label={t('users.password')}
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(event) => setValue(event.target.value)}
          error={error ?? undefined}
          containerClassName="flex-1"
        />
        <Button
          variant="secondary"
          icon="key"
          className="sm:mt-6.5"
          loading={setPassword.isPending}
          onClick={submit}
        >
          {t('users.setPassword')}
        </Button>
      </div>
    </section>
  );
}

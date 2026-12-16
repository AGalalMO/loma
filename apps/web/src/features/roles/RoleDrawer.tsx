'use client';

import {
  MODULE_KEYS,
  PERMISSIONS,
  upsertRoleSchema,
  type Permission,
  type RoleDto,
  type UpsertRoleInput,
} from '@hrms/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import {
  Badge,
  Button,
  Checkbox,
  ConfirmDialog,
  Drawer,
  DrawerForm,
  ErrorNote,
  TextAreaField,
  TextField,
  useToast,
} from '@/components/ui';
import { ApiError } from '@/lib/api';
import { useErrorText } from '@/lib/errors';
import { useI18n } from '@/lib/i18n/provider';
import { useMe } from '@/lib/session';
import { useDeleteRole, useRoles, useSaveRole } from './api';

const valuesOf = (role: RoleDto | null): UpsertRoleInput => ({
  name: role?.name ?? '',
  description: role?.description ?? '',
  permissions: role?.permissions ?? [],
});

export function RoleDrawer({ role, onClose }: { role: RoleDto | null | undefined; onClose: () => void }) {
  const { t } = useI18n();
  return (
    <Drawer
      open={role !== undefined}
      onClose={onClose}
      title={role ? t('roles.editTitle') : t('roles.addTitle')}
      size="lg"
    >
      {role !== undefined && <RoleForm key={role?.id ?? 'new'} role={role} onClose={onClose} />}
    </Drawer>
  );
}

function RoleForm({ role, onClose }: { role: RoleDto | null; onClose: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const errorText = useErrorText();
  const { data: me } = useMe();
  const roles = useRoles();
  const save = useSaveRole();
  const remove = useDeleteRole();

  const adding = role === null;
  const [loaded, setLoaded] = useState<RoleDto | null>(role);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  const form = useForm<UpsertRoleInput>({
    resolver: zodResolver(upsertRoleSchema),
    defaultValues: valuesOf(role),
  });

  // The company admin role always holds everything; its list isn't editable.
  const isAdminRole = !!loaded?.isSystem && loaded.key === 'company_admin';
  const subscribed = new Set(me?.company?.modules ?? []);

  const onSubmit = form.handleSubmit(async (values) => {
    setError(null);
    try {
      const input = { ...values, description: values.description || undefined };
      await save.mutateAsync(
        adding ? { input } : { id: loaded!.id, input: { ...input, version: loaded!.version } },
      );
      toast(t('common.saved'));
      onClose();
    } catch (caught) {
      setError(errorText(caught));
      if (caught instanceof ApiError && caught.isVersionConflict && loaded) {
        const { data } = await roles.refetch();
        const fresh = data?.find((r) => r.id === loaded.id);
        if (fresh) {
          setLoaded(fresh);
          form.reset(valuesOf(fresh));
        }
      }
    }
  });

  const onDelete = async () => {
    try {
      await remove.mutateAsync(loaded!.id);
      toast(t('common.deleted'));
      setConfirming(false);
      onClose();
    } catch (caught) {
      setConfirming(false);
      setError(errorText(caught));
    }
  };

  const { errors, isSubmitting } = form.formState;

  return (
    <DrawerForm
      onSubmit={onSubmit}
      footer={
        <>
          {loaded && !loaded.isSystem && (
            <Button
              variant="ghost"
              icon="trash"
              className="me-auto text-danger"
              onClick={() => setConfirming(true)}
            >
              {t('common.delete')}
            </Button>
          )}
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
          label={t('roles.name')}
          required
          autoFocus
          error={errors.name && t('common.required')}
          {...form.register('name')}
        />
        <TextAreaField label={t('roles.description')} {...form.register('description')} />

        <fieldset>
          <legend className="mb-2 text-sm font-medium">{t('roles.permissions')}</legend>
          {isAdminRole ? (
            <p className="rounded-lg bg-brand-soft px-3 py-2 text-sm text-brand">{t('roles.adminAll')}</p>
          ) : (
            <Controller
              control={form.control}
              name="permissions"
              render={({ field }) => {
                const selected = new Set<Permission>(field.value);
                const toggle = (permission: Permission, on: boolean) => {
                  const next = new Set(selected);
                  if (on) next.add(permission);
                  else next.delete(permission);
                  field.onChange([...next]);
                };
                return (
                  <div className="flex flex-col gap-3">
                    {MODULE_KEYS.filter((key) => PERMISSIONS[key].length > 0).map((key) => (
                      <div key={key} className="rounded-xl border border-line p-3">
                        <p className="mb-1 flex items-center gap-2 px-2 text-sm font-semibold">
                          {t(`modules.${key}`)}
                          {!subscribed.has(key) && <Badge tone="warning">{t('roles.moduleOff')}</Badge>}
                        </p>
                        <div className="grid sm:grid-cols-2">
                          {(PERMISSIONS[key] as readonly Permission[]).map((permission) => (
                            <Checkbox
                              key={permission}
                              label={t(`permissions.${permission}`)}
                              checked={selected.has(permission)}
                              onChange={(event) => toggle(permission, event.target.checked)}
                            />
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                );
              }}
            />
          )}
        </fieldset>
      </div>
      <ConfirmDialog
        open={confirming}
        danger
        title={t('roles.deleteTitle')}
        body={t('roles.deleteBody', { name: loaded?.name ?? '' })}
        confirmLabel={t('common.delete')}
        loading={remove.isPending}
        onConfirm={onDelete}
        onClose={() => setConfirming(false)}
      />
    </DrawerForm>
  );
}

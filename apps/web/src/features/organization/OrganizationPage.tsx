'use client';

import { orgUnitSchema, type OrgUnitDto } from '@hrms/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  Drawer,
  DrawerForm,
  ErrorNote,
  PageHeader,
  TextField,
  useToast,
} from '@/components/ui';
import { Spinner } from '@/components/icons';
import { useErrorText } from '@/lib/errors';
import { useI18n } from '@/lib/i18n/provider';
import { can, useMe } from '@/lib/session';
import { useDeleteOrgUnit, useOrgUnits, useSaveOrgUnit, type OrgKind } from './api';

export function OrganizationPage() {
  const { t } = useI18n();
  return (
    <>
      <PageHeader title={t('organization.title')} description={t('organization.description')} />
      <div className="grid gap-6 lg:grid-cols-2">
        <OrgList kind="departments" />
        <OrgList kind="job-titles" />
      </div>
    </>
  );
}

function OrgList({ kind }: { kind: OrgKind }) {
  const { t } = useI18n();
  const { data: me } = useMe();
  const canManage = can(me, 'core.org.manage');
  const units = useOrgUnits(kind);
  const labels = kind === 'departments' ? 'departments' : 'jobTitles';
  // undefined: closed; null: adding; a unit: editing.
  const [editing, setEditing] = useState<OrgUnitDto | null | undefined>(undefined);

  return (
    <Card>
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <h2 className="font-semibold">{t(`organization.${labels}`)}</h2>
        {canManage && (
          <Button size="sm" variant="secondary" icon="plus" onClick={() => setEditing(null)}>
            {t('common.create')}
          </Button>
        )}
      </div>
      {units.isPending ? (
        <div className="flex justify-center p-6">
          <Spinner />
        </div>
      ) : units.isError ? (
        <p className="p-4 text-sm text-danger">{t('common.loadFailed')}</p>
      ) : units.data.length === 0 ? (
        <p className="p-4 text-sm text-ink-3">{t('common.noResults')}</p>
      ) : (
        <ul className="divide-y divide-line">
          {units.data.map((unit) => (
            <li key={unit.id}>
              <button
                type="button"
                disabled={!canManage}
                onClick={() => setEditing(unit)}
                className="flex w-full items-center justify-between px-4 py-3 text-start enabled:hover:bg-surface-low"
              >
                <span>{unit.name}</span>
                <Badge>{t('organization.employeeCount', { count: unit.employeeCount })}</Badge>
              </button>
            </li>
          ))}
        </ul>
      )}

      {canManage && (
        <Drawer
          open={editing !== undefined}
          onClose={() => setEditing(undefined)}
          title={t(`organization.${labels}`)}
        >
          {editing !== undefined && (
            <OrgUnitForm key={editing?.id ?? 'new'} kind={kind} unit={editing} onClose={() => setEditing(undefined)} />
          )}
        </Drawer>
      )}
    </Card>
  );
}

function OrgUnitForm({ kind, unit, onClose }: { kind: OrgKind; unit: OrgUnitDto | null; onClose: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const errorText = useErrorText();
  const save = useSaveOrgUnit(kind);
  const remove = useDeleteOrgUnit(kind);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  const form = useForm({ resolver: zodResolver(orgUnitSchema), defaultValues: { name: unit?.name ?? '' } });

  const onSubmit = form.handleSubmit(async (values) => {
    setError(null);
    try {
      await save.mutateAsync({ id: unit?.id, input: unit ? { ...values, version: unit.version } : values });
      toast(t('common.saved'));
      onClose();
    } catch (caught) {
      setError(errorText(caught));
    }
  });

  const onDelete = async () => {
    try {
      await remove.mutateAsync(unit!.id);
      toast(t('common.deleted'));
      onClose();
    } catch (caught) {
      setConfirming(false);
      setError(errorText(caught));
    }
  };

  return (
    <DrawerForm
      onSubmit={onSubmit}
      footer={
        <>
          {unit && (
            <Button variant="danger" icon="trash" className="me-auto" onClick={() => setConfirming(true)}>
              {t('common.delete')}
            </Button>
          )}
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" loading={form.formState.isSubmitting}>
            {unit ? t('common.save') : t('common.create')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <ErrorNote error={error} />
        <TextField
          label={t('organization.name')}
          required
          autoFocus
          error={form.formState.errors.name && t('common.required')}
          {...form.register('name')}
        />
      </div>
      <ConfirmDialog
        open={confirming}
        danger
        title={t('organization.deleteTitle')}
        body={t('organization.deleteBody', { name: unit?.name ?? '' })}
        confirmLabel={t('common.delete')}
        loading={remove.isPending}
        onConfirm={onDelete}
        onClose={() => setConfirming(false)}
      />
    </DrawerForm>
  );
}

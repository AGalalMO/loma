'use client';

import type { TimesheetNamedDto } from '@hrms/shared';
import { useState, type FormEvent } from 'react';
import { Button, Card, Checkbox, Drawer, DrawerForm, ErrorNote, PageHeader, TextField, useToast } from '@/components/ui';
import { Spinner } from '@/components/icons';
import { useErrorText } from '@/lib/errors';
import { useI18n } from '@/lib/i18n/provider';
import { useNamed, useSaveNamed, type NamedKind } from './api';

export function TimesheetSettingsPage() {
  const { t } = useI18n();
  return (
    <>
      <PageHeader title={t('timesheet.settings')} />
      <div className="grid gap-6 lg:grid-cols-2">
        <NamedList kind="project-types" title={t('timesheet.projectTypes')} withColor />
        <NamedList kind="activities" title={t('timesheet.activities')} />
      </div>
    </>
  );
}

function NamedList({ kind, title, withColor }: { kind: NamedKind; title: string; withColor?: boolean }) {
  const { t } = useI18n();
  const items = useNamed(kind);
  const [editing, setEditing] = useState<TimesheetNamedDto | null | undefined>(undefined);

  return (
    <Card>
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <h2 className="font-semibold">{title}</h2>
        <Button size="sm" variant="secondary" icon="plus" onClick={() => setEditing(null)}>
          {t('common.create')}
        </Button>
      </div>
      {items.isPending ? (
        <div className="flex justify-center p-6">
          <Spinner />
        </div>
      ) : (
        <ul className="divide-y divide-line">
          {(items.data ?? []).map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => setEditing(item)}
                className="flex w-full items-center gap-2 px-4 py-3 text-start hover:bg-surface-low"
              >
                {withColor && (
                  <span className="size-3 rounded-full" style={{ background: item.color ?? 'var(--color-ink-3)' }} />
                )}
                <span className={item.isActive ? '' : 'text-ink-3 line-through'}>{item.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <Drawer open={editing !== undefined} onClose={() => setEditing(undefined)} title={title}>
        {editing !== undefined && (
          <NamedForm
            key={editing?.id ?? 'new'}
            kind={kind}
            item={editing}
            withColor={withColor}
            onClose={() => setEditing(undefined)}
          />
        )}
      </Drawer>
    </Card>
  );
}

function NamedForm({
  kind,
  item,
  withColor,
  onClose,
}: {
  kind: NamedKind;
  item: TimesheetNamedDto | null;
  withColor?: boolean;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const errorText = useErrorText();
  const save = useSaveNamed(kind);
  const [name, setName] = useState(item?.name ?? '');
  const [color, setColor] = useState(item?.color ?? '#4f46e5');
  const [isActive, setIsActive] = useState(item?.isActive ?? true);
  const [error, setError] = useState<string | null>(null);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) {
      setError(t('common.required'));
      return;
    }
    const input = { name, isActive, ...(withColor ? { color } : {}) };
    try {
      await save.mutateAsync({ id: item?.id, input: item ? { ...input, version: item.version } : input });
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
            {item ? t('common.save') : t('common.create')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <ErrorNote error={error} />
        <TextField label={t('organization.name')} required autoFocus value={name} onChange={(e) => setName(e.target.value)} />
        {withColor && (
          <TextField label={t('timesheet.color')} type="color" value={color} onChange={(e) => setColor(e.target.value)} />
        )}
        <Checkbox label={t('common.active')} checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
      </div>
    </DrawerForm>
  );
}

'use client';

import { Badge } from '@/components/ui';
import { useI18n } from '@/lib/i18n/provider';
import { daysUntil } from './api';

export function ExpiryBadge({ date }: { date: string | null }) {
  const { t } = useI18n();
  if (!date) return <span className="text-ink-3">—</span>;
  const days = daysUntil(date);
  return (
    <span className="flex items-center gap-2">
      <span className="tabular-nums">{date}</span>
      {days < 0 ? (
        <Badge tone="danger">{t('documents.expired')}</Badge>
      ) : days <= 60 ? (
        <Badge tone="warning">{t('documents.expiresIn', { count: days })}</Badge>
      ) : null}
    </span>
  );
}

'use client';

import { MODULE_KEYS } from '@hrms/shared';
import { Badge, Card, PageHeader } from '@/components/ui';
import { useI18n } from '@/lib/i18n/provider';
import { can, useMe } from '@/lib/session';

export function HomePage() {
  const { t } = useI18n();
  const { data: me } = useMe();
  if (!me) return null;

  return (
    <>
      <PageHeader
        title={t('home.greeting', { name: me.name.split(' ')[0] ?? me.name })}
        description={me.isPlatformAdmin ? t('home.platformIntro') : t('home.intro')}
      />
      {me.company && can(me, 'core.company.manage') && (
        <Card className="p-5">
          <h2 className="mb-3 text-sm font-semibold text-ink-2">{t('home.modules')}</h2>
          <div className="flex flex-wrap gap-2">
            {me.company.modules.map((key) => (
              <Badge key={key} tone="brand">
                {t(`modules.${key}`)}
              </Badge>
            ))}
            {MODULE_KEYS.filter((key) => !me.company!.modules.includes(key)).map((key) => (
              <Badge key={key}>{t(`modules.${key}`)}</Badge>
            ))}
          </div>
        </Card>
      )}
    </>
  );
}

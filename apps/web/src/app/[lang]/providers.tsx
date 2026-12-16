'use client';

import type { ReactNode } from 'react';
import { ToastProvider } from '@/components/ui';
import type { Locale } from '@/lib/i18n/config';
import { I18nProvider } from '@/lib/i18n/provider';
import { QueryProvider } from '@/lib/query';

export function Providers({ locale, children }: { locale: Locale; children: ReactNode }) {
  return (
    <I18nProvider locale={locale}>
      <QueryProvider>
        <ToastProvider>{children}</ToastProvider>
      </QueryProvider>
    </I18nProvider>
  );
}

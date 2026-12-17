'use client';

import type { ReactNode } from 'react';
import { Logo } from '@/components/Logo';
import { useI18n } from '@/lib/i18n/provider';

/** The frame of pages people outside the company see; `embedded` drops it for the company's own site. */
export function PublicShell({ title, embedded, children }: { title?: string; embedded?: boolean; children: ReactNode }) {
  const { t } = useI18n();
  if (embedded) return <main className="p-4">{children}</main>;
  return (
    <div className="flex min-h-screen flex-col bg-surface-low">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-4">
          <p className="text-title font-semibold">{title}</p>
        </div>
      </header>
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8">{children}</main>
      <footer className="flex items-center justify-center gap-2 py-6 text-xs text-ink-3">
        {t('careers.poweredBy')} <Logo height={16} />
      </footer>
    </div>
  );
}

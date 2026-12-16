'use client';

import type { Me } from '@hrms/shared';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { onUnauthorized } from '@/lib/api';
import { useI18n } from '@/lib/i18n/provider';
import { switchLocale, useMe, useSignOut } from '@/lib/session';
import { Icon, Spinner } from '../icons';
import { Button, IconButton, cn } from '../ui';
import { isActive, navFor } from './nav';

/** The frame around every signed-in page. Renders once the user is known. */
export function AppShell({ children }: { children: ReactNode }) {
  const me = useMe();
  const { t } = useI18n();

  // A 401 anywhere means the session is over: back to the login page, then here again.
  useEffect(
    () =>
      onUnauthorized(() => {
        // A full load, not a client navigation: nothing of the ended session should stay in memory.
        const next = window.location.pathname + window.location.search;
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination
        window.location.assign(`/login?next=${encodeURIComponent(next)}`);
      }),
    [],
  );

  if (me.isPending) {
    return (
      <div className="flex min-h-dvh items-center justify-center text-ink-3">
        <Spinner size={24} />
      </div>
    );
  }
  if (me.isError || !me.data) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-3 text-sm text-ink-3">
        {t('common.loadFailed')}
        <Button variant="secondary" onClick={() => me.refetch()}>
          {t('common.retry')}
        </Button>
      </div>
    );
  }
  return <Frame me={me.data}>{children}</Frame>;
}

function Frame({ me, children }: { me: Me; children: ReactNode }) {
  const { t } = useI18n();
  const [menuOpen, setMenuOpen] = useState(false);
  const pathname = usePathname();

  return (
    <div className="flex min-h-dvh">
      {/* Mobile: the menu slides over the page; the backdrop closes it. */}
      {menuOpen && (
        <button
          aria-label={t('common.close')}
          className="fixed inset-0 z-30 bg-ink/40 lg:hidden"
          onClick={() => setMenuOpen(false)}
        />
      )}
      <aside
        className={cn(
          'fixed inset-y-0 start-0 z-40 flex w-64 flex-col border-e border-line bg-surface transition-transform lg:sticky lg:top-0 lg:h-dvh lg:translate-x-0',
          menuOpen ? 'translate-x-0' : '-translate-x-full rtl:translate-x-full',
        )}
      >
        <div className="flex h-16 items-center gap-2 px-5">
          <span className="flex size-8 items-center justify-center rounded-lg bg-brand text-sm font-bold text-brand-ink">
            HR
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{me.company?.name ?? t('shell.platform')}</p>
            {me.company && (
              <p className="truncate text-xs text-ink-3" dir="ltr">
                {me.company.slug}
              </p>
            )}
          </div>
        </div>
        <Sidebar me={me} pathname={pathname} onNavigate={() => setMenuOpen(false)} />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar me={me} onMenu={() => setMenuOpen(true)} />
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-8">{children}</main>
      </div>
    </div>
  );
}

function Sidebar({ me, pathname, onNavigate }: { me: Me; pathname: string; onNavigate: () => void }) {
  const { t } = useI18n();
  return (
    <nav aria-label={t('shell.menu')} className="flex-1 overflow-y-auto px-3 pb-6">
      {navFor(me).map((section, index) => (
        <div key={section.title ?? index} className="mt-4 first:mt-2">
          {section.title && (
            <p className="px-3 pb-1.5 text-xs font-semibold uppercase tracking-wide text-ink-3">
              {t(section.title)}
            </p>
          )}
          <ul className="flex flex-col gap-0.5">
            {section.items.map((item) => {
              const active = isActive(item.href, pathname);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors',
                      active
                        ? 'bg-brand-soft font-medium text-brand'
                        : 'text-ink-2 hover:bg-canvas hover:text-ink',
                    )}
                  >
                    <Icon name={item.icon} />
                    {t(item.label)}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function Topbar({ me, onMenu }: { me: Me; onMenu: () => void }) {
  const { t, locale } = useI18n();
  const signOut = useSignOut();
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-line bg-surface/90 px-4 backdrop-blur sm:px-6">
      <IconButton icon="menu" label={t('shell.menu')} onClick={onMenu} className="lg:hidden" />
      <div className="flex-1" />
      <button
        type="button"
        onClick={() => switchLocale(locale === 'ar' ? 'en' : 'ar')}
        className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm text-ink-2 hover:bg-canvas hover:text-ink"
      >
        <Icon name="globe" size={16} />
        {t('shell.language')}
      </button>
      <div className="relative">
        <button
          type="button"
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
          className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-canvas"
        >
          <span className="flex size-8 items-center justify-center rounded-full bg-brand-soft text-sm font-semibold text-brand">
            {me.name.slice(0, 1).toUpperCase()}
          </span>
          <span className="hidden max-w-40 truncate text-sm font-medium sm:block">{me.name}</span>
          <Icon name="chevronDown" size={16} className="text-ink-3" />
        </button>
        {open && (
          <>
            <button
              aria-hidden
              tabIndex={-1}
              className="fixed inset-0 z-10 cursor-default"
              onClick={() => setOpen(false)}
            />
            <div
              role="menu"
              className="absolute end-0 z-20 mt-2 w-56 rounded-xl border border-line bg-surface p-1 shadow-lg"
            >
              <div className="border-b border-line px-3 py-2">
                <p className="truncate text-sm font-medium">{me.name}</p>
                <p className="truncate text-xs text-ink-3" dir="ltr">
                  {me.email}
                </p>
              </div>
              <Link
                role="menuitem"
                href="/profile"
                onClick={() => setOpen(false)}
                className="mt-1 flex items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-canvas"
              >
                <Icon name="user" size={16} /> {t('shell.profile')}
              </Link>
              <button
                role="menuitem"
                type="button"
                onClick={signOut}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-danger hover:bg-danger-soft"
              >
                <Icon name="logout" size={16} /> {t('shell.signOut')}
              </button>
            </div>
          </>
        )}
      </div>
    </header>
  );
}

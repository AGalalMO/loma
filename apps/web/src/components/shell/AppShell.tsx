'use client';

import type { Me } from '@hrms/shared';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { onUnauthorized } from '@/lib/api';
import { useI18n } from '@/lib/i18n/provider';
import { switchLocale, useMe, useSignOut } from '@/lib/session';
import { Icon, Spinner } from '../icons';
import { Logo } from '../Logo';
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
          className="fixed inset-0 z-30 bg-scrim/30 lg:hidden"
          onClick={() => setMenuOpen(false)}
        />
      )}
      <aside
        className={cn(
          'fixed inset-y-0 start-0 z-40 flex w-64 flex-col border-e border-line bg-surface transition-transform lg:sticky lg:top-0 lg:h-dvh lg:translate-x-0',
          menuOpen ? 'translate-x-0' : '-translate-x-full rtl:translate-x-full',
        )}
      >
        <div className="flex h-16 shrink-0 items-center gap-2.5 border-b border-line px-5">
          <div className="min-w-0">
            <Logo height={26} />
            <p className="mt-1 truncate font-mono text-label leading-tight text-ink-2" dir="ltr">
              {me.company?.slug ?? t('shell.platform')}
            </p>
          </div>
        </div>
        <Sidebar me={me} pathname={pathname} onNavigate={() => setMenuOpen(false)} />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar me={me} onMenu={() => setMenuOpen(true)} />
        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6">{children}</main>
      </div>
    </div>
  );
}

function Sidebar({ me, pathname, onNavigate }: { me: Me; pathname: string; onNavigate: () => void }) {
  const { t } = useI18n();
  const sections = navFor(me);
  // Only the most specific match is current: '/leave/requests', not '/leave' as well.
  const current = sections
    .flatMap((section) => section.items.map((item) => item.href))
    .filter((href) => isActive(href, pathname))
    .sort((a, b) => b.length - a.length)[0];
  return (
    <nav aria-label={t('shell.menu')} className="flex-1 overflow-y-auto p-3">
      {sections.map((section, index) => (
        <div key={section.title ?? index} className="mt-5 first:mt-0">
          {section.title && (
            <p className="px-3 py-1 text-label font-medium text-ink-2">
              {t(section.title)}
            </p>
          )}
          <ul className="mt-1 flex flex-col gap-1">
            {section.items.map((item) => {
              const active = item.href === current;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors duration-100',
                      active
                        ? 'bg-brand-soft text-brand-on-soft'
                        : 'text-ink-2 hover:bg-surface-low hover:text-ink',
                    )}
                  >
                    <Icon name={item.icon} size={18} />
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
    <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-line bg-surface px-4 sm:px-6">
      <IconButton
        icon="menu"
        label={t('shell.menu')}
        onClick={onMenu}
        className="border border-line text-ink lg:hidden"
      />
      <p className="min-w-0 flex-1 truncate font-display text-title font-semibold">
        {me.company?.name ?? t('shell.platform')}
      </p>
      <button
        type="button"
        onClick={() => switchLocale(locale === 'ar' ? 'en' : 'ar')}
        className="flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-label font-medium text-ink transition-colors duration-100 hover:bg-surface-low"
      >
        <Icon name="globe" size={18} className="text-ink-2" />
        {t('shell.language')}
      </button>
      <div className="relative">
        <button
          type="button"
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
          className="flex items-center gap-2.5 rounded-full py-1.5 ps-2 pe-3 transition-colors duration-100 hover:bg-surface-low"
        >
          <span className="flex size-8 items-center justify-center rounded-full bg-brand text-label font-medium text-brand-ink">
            {initials(me.name)}
          </span>
          <span className="hidden max-w-40 flex-col text-start sm:flex">
            <span className="truncate text-label leading-tight font-medium">{me.name}</span>
            <span className="truncate text-[13px] leading-tight text-ink-2" dir="ltr">
              {me.email}
            </span>
          </span>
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
              className="absolute end-0 z-20 mt-2 w-56 rounded-xl border border-line bg-surface p-1 shadow-xl"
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
                className="mt-1 flex items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-surface-low"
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

/** Up to two initials, as on the Stitch avatars ("Tarek Mansour" → "TM"). */
export function initials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

import type { Me, Permission } from '@hrms/shared';
import type { IconName } from '../icons';
import type { MessageKey } from '@/lib/i18n/provider';

export interface NavItem {
  href: string;
  label: MessageKey;
  icon: IconName;
  /** Shown when the user holds any of these. Omitted: everyone in a company. */
  anyOf?: Permission[];
}

export interface NavSection {
  title?: MessageKey;
  items: NavItem[];
}

/**
 * The menu. A module adds its section here, gated by its permissions, which only count while the
 * company subscribes to the module (the API computes that), so an unsubscribed module never shows.
 */
const COMPANY_NAV: NavSection[] = [
  { items: [{ href: '/', label: 'nav.home', icon: 'home' }] },
  {
    title: 'shell.administration',
    items: [
      { href: '/users', label: 'nav.users', icon: 'users', anyOf: ['core.users.view', 'core.users.manage'] },
      {
        href: '/roles',
        label: 'nav.roles',
        icon: 'shield',
        anyOf: ['core.roles.manage', 'core.users.manage'],
      },
      { href: '/settings/company', label: 'nav.company', icon: 'building', anyOf: ['core.company.manage'] },
      { href: '/audit', label: 'nav.audit', icon: 'scroll', anyOf: ['core.audit.view'] },
    ],
  },
];

const PLATFORM_NAV: NavSection[] = [
  { items: [{ href: '/', label: 'nav.home', icon: 'home' }] },
  {
    title: 'shell.platform',
    items: [{ href: '/platform/companies', label: 'nav.companies', icon: 'layers' }],
  },
];

export function navFor(me: Me): NavSection[] {
  if (me.isPlatformAdmin) return PLATFORM_NAV;
  return COMPANY_NAV.map((section) => ({
    ...section,
    items: section.items.filter((item) => !item.anyOf || item.anyOf.some((p) => me.permissions.includes(p))),
  })).filter((section) => section.items.length > 0);
}

/** The item a path belongs to: exact for '/', otherwise the longest matching prefix. */
export function isActive(href: string, pathname: string) {
  return href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`);
}

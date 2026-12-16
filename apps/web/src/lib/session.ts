'use client';

import type { Me, Permission } from '@hrms/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { api } from './api';
import { LOCALE_COOKIE, type Locale } from './i18n/config';

export const meKey = ['me'] as const;

export function useMe() {
  return useQuery({
    queryKey: meKey,
    queryFn: ({ signal }) => api<Me>('/me', { signal }),
    staleTime: 60_000,
  });
}

/** Whether the signed-in user holds a permission. */
export const can = (me: Me | undefined, permission: Permission) => !!me?.permissions.includes(permission);

/** Saves the language the proxy serves pages in. Takes effect on the next page load. */
export function setLocaleCookie(locale: Locale) {
  document.cookie = `${LOCALE_COOKIE}=${locale}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
}

/** Switches language now: the whole page reloads in it, including the direction (ltr/rtl). */
export function switchLocale(locale: Locale) {
  setLocaleCookie(locale);
  window.location.reload();
}

export function useSignOut() {
  const client = useQueryClient();
  return useCallback(async () => {
    await api('/auth/sign-out', { method: 'POST' }).catch(() => undefined);
    client.clear();
    // A full load, so nothing of the session stays in memory.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign('/login');
  }, [client]);
}

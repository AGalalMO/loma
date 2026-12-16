'use client';

import { createContext, useCallback, useContext, useMemo, type ReactNode } from 'react';
import ar from './ar';
import { dirOf, type Locale } from './config';
import en, { type Dictionary } from './en';

const dictionaries: Record<Locale, Dictionary> = { en, ar };

/** Every dotted path to a string in the dictionary: 'users.title', 'common.save', … */
type Paths<T, Prefix extends string = ''> = {
  [K in keyof T & string]: T[K] extends string ? `${Prefix}${K}` : Paths<T[K], `${Prefix}${K}.`>;
}[keyof T & string];
export type MessageKey = Paths<Dictionary>;

type Values = Record<string, string | number>;

interface I18n {
  locale: Locale;
  dir: 'ltr' | 'rtl';
  t: (key: MessageKey, values?: Values) => string;
  /** Dates and numbers in the user's language. */
  formatDateTime: (iso: string | null | undefined) => string;
}

const I18nContext = createContext<I18n | null>(null);

export function I18nProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  const dictionary = dictionaries[locale];

  const t = useCallback(
    (key: MessageKey, values?: Values): string => {
      // Sections are one level deep: 'users.title' is section 'users', key 'title'. A key may
      // hold dots itself ('permissions.core.users.view'), so everything after the section is the key.
      const dot = key.indexOf('.');
      // Nested groups ('employees.statuses.active') are walked when the flat key isn't found.
      const section = dictionary[key.slice(0, dot) as keyof Dictionary] as Record<string, unknown>;
      const rest = key.slice(dot + 1);
      const found =
        section?.[rest] ??
        rest.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown>)?.[part], section);
      if (typeof found !== 'string') return key;
      let text = found;
      if (values) text = text.replace(/\{(\w+)\}/g, (match, name: string) => String(values[name] ?? match));
      return text;
    },
    [dictionary],
  );

  const value = useMemo<I18n>(() => {
    const dateTime = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-GB', {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
    return {
      locale,
      dir: dirOf(locale),
      t,
      formatDateTime: (iso) => (iso ? dateTime.format(new Date(iso)) : ''),
    };
  }, [locale, t]);

  return <I18nContext value={value}>{children}</I18nContext>;
}

export function useI18n(): I18n {
  const value = useContext(I18nContext);
  if (!value) throw new Error('useI18n outside I18nProvider');
  return value;
}

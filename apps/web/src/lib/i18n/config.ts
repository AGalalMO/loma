import { LOCALES, type Locale } from '@hrms/shared';

export { LOCALES, type Locale };
export const DEFAULT_LOCALE: Locale = 'en';
/** The cookie the proxy reads to pick the language. Set on sign-in and when the user switches. */
export const LOCALE_COOKIE = 'locale';

export const isLocale = (value: unknown): value is Locale => LOCALES.includes(value as Locale);
export const dirOf = (locale: Locale) => (locale === 'ar' ? 'rtl' : 'ltr');

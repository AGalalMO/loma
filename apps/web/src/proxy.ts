import { NextResponse, type NextRequest } from 'next/server';
import { DEFAULT_LOCALE, LOCALE_COOKIE, LOCALES, isLocale } from './lib/i18n/config';

/** The API's session cookie: `__Host-sid` over HTTPS, `sid` when secure cookies are off. */
const SESSION_COOKIES = ['__Host-sid', 'sid'];
// The login page, and pages for people outside the company: careers pages and offer links.
const PUBLIC_PATHS = ['/login', '/careers', '/offer'];

/**
 * Two jobs, before any page renders:
 * - Language: URLs carry no language (`/users`); the page tree is `app/[lang]/…`. The `locale`
 *   cookie (or the browser's language) picks the tree, by an internal rewrite.
 * - A quick sign-in check: no session cookie means no session, so go to the login page.
 *   Whether the session is still valid is the API's call; the app handles a 401 too.
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  // A path that names a language (an old link, or a direct visit) is sent to the clean URL.
  const first = pathname.split('/')[1];
  if (isLocale(first)) {
    const url = request.nextUrl.clone();
    url.pathname = pathname.slice(first.length + 1) || '/';
    const response = NextResponse.redirect(url);
    response.cookies.set(LOCALE_COOKIE, first, { path: '/', maxAge: 60 * 60 * 24 * 365, sameSite: 'lax' });
    return response;
  }

  const signedIn = SESSION_COOKIES.some((name) => request.cookies.has(name));
  const isPublic = PUBLIC_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));
  if (!signedIn && !isPublic) {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    url.search = pathname === '/' ? '' : `?next=${encodeURIComponent(pathname + search)}`;
    return NextResponse.redirect(url);
  }

  const url = request.nextUrl.clone();
  url.pathname = `/${localeOf(request)}${pathname === '/' ? '' : pathname}`;
  return NextResponse.rewrite(url);
}

function localeOf(request: NextRequest) {
  const fromCookie = request.cookies.get(LOCALE_COOKIE)?.value;
  if (isLocale(fromCookie)) return fromCookie;
  const accepted = (request.headers.get('accept-language') ?? '').toLowerCase();
  return LOCALES.find((locale) => accepted.startsWith(locale)) ?? DEFAULT_LOCALE;
}

export const config = {
  // Not the API, Next's own files, or files with an extension (favicon, images).
  matcher: ['/((?!api/|_next/|.*\\..*).*)'],
};

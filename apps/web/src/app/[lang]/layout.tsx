import type { Metadata } from 'next';
import { lang } from 'next/root-params';
import { notFound } from 'next/navigation';
import { dirOf, isLocale, LOCALES } from '@/lib/i18n/config';
import { Providers } from './providers';
import '../globals.css';

export const metadata: Metadata = {
  title: { default: 'HRMS', template: '%s · HRMS' },
};

// Both languages are prerendered; the proxy picks one per request from the `locale` cookie.
export function generateStaticParams() {
  return LOCALES.map((locale) => ({ lang: locale }));
}

export default async function RootLayout({ children }: LayoutProps<'/[lang]'>) {
  const locale = await lang();
  if (!isLocale(locale)) notFound();

  return (
    <html lang={locale} dir={dirOf(locale)} className="h-full">
      <body className="min-h-full">
        <Providers locale={locale}>{children}</Providers>
      </body>
    </html>
  );
}

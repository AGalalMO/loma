import type { Metadata } from 'next';
import { lang } from 'next/root-params';
import { notFound } from 'next/navigation';
import { Cairo, DM_Mono, DM_Sans, Hanken_Grotesk } from 'next/font/google';
import { dirOf, isLocale, LOCALES } from '@/lib/i18n/config';
import { Providers } from './providers';
import '../globals.css';

// Stitch design fonts, self-hosted by next/font (no request to Google at runtime).
const heading = DM_Sans({ subsets: ['latin'], weight: ['500', '600', '700'], variable: '--font-heading' });
const body = Hanken_Grotesk({ subsets: ['latin'], weight: ['400', '500', '600'], variable: '--font-body' });
const code = DM_Mono({ subsets: ['latin'], weight: ['500'], variable: '--font-code' });
const arabic = Cairo({ subsets: ['arabic'], weight: ['400', '500', '600', '700'], variable: '--font-arabic' });

export const metadata: Metadata = {
  title: { default: 'Loma', template: '%s · Loma' },
  applicationName: 'Loma',
};

// Both languages are prerendered; the proxy picks one per request from the `locale` cookie.
export function generateStaticParams() {
  return LOCALES.map((locale) => ({ lang: locale }));
}

export default async function RootLayout({ children }: LayoutProps<'/[lang]'>) {
  const locale = await lang();
  if (!isLocale(locale)) notFound();

  return (
    <html lang={locale} dir={dirOf(locale)} className={`h-full ${heading.variable} ${body.variable} ${code.variable} ${arabic.variable}`}>
      <body className="min-h-full">
        <Providers locale={locale}>{children}</Providers>
      </body>
    </html>
  );
}

'use client';

import type { ApplicationDto } from '@hrms/shared';
import type { MessageKey } from '@/lib/i18n/provider';

type T = (key: MessageKey, values?: Record<string, string | number>) => string;

const escape = (text: string) =>
  text.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);

/** Opens the offer letter in a print-ready window (save as PDF from the print dialog). */
export function printOffer(app: ApplicationDto, t: T, locale: string, dir: 'ltr' | 'rtl') {
  const values = {
    name: app.candidate.fullName,
    job: app.job.title,
    salary: app.offerSalary != null ? new Intl.NumberFormat(locale).format(app.offerSalary) : '—',
    start: app.offerStartDate
      ? new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(`${app.offerStartDate}T00:00:00Z`))
      : '—',
  };
  const today = new Intl.DateTimeFormat(locale, { dateStyle: 'long' }).format(new Date());
  const paragraphs = [
    t('recruitment.offerLetter.greeting', values),
    t('recruitment.offerLetter.intro', values),
    t('recruitment.offerLetter.salary', values),
    t('recruitment.offerLetter.start', values),
    t('recruitment.offerLetter.closing'),
  ];
  const html = `<!doctype html><html lang="${locale}" dir="${dir}"><head><meta charset="utf-8">
<title>${escape(t('recruitment.offerLetter.title'))}</title>
<style>
  body { font-family: system-ui, sans-serif; max-width: 44rem; margin: 3rem auto; padding: 0 1.5rem; line-height: 1.8; color: #111; }
  header { display: flex; justify-content: flex-end; border-bottom: 1px solid #ccc; padding-bottom: 1rem; margin-bottom: 2rem; }
  h1 { font-size: 1.25rem; text-align: center; margin: 2rem 0; }
  footer { margin-top: 4rem; display: flex; justify-content: space-between; }
  @media print { body { margin: 0 auto; } }
</style></head><body>
<header><span>${escape(today)}</span></header>
<h1>${escape(t('recruitment.offerLetter.title'))}</h1>
${paragraphs.map((p) => `<p>${escape(p)}</p>`).join('\n')}
<footer><p>${escape(t('recruitment.offerLetter.signature'))}</p><p>${escape(t('recruitment.offerLetter.accepted'))}</p></footer>
</body></html>`;
  const win = window.open('', '_blank');
  if (!win) return false;
  win.document.write(html);
  win.document.close();
  win.focus();
  win.print();
  return true;
}

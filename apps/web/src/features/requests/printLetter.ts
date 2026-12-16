'use client';

import type { LetterDto } from '@hrms/shared';
import type { MessageKey } from '@/lib/i18n/provider';
import { fmtMoney } from '../payroll/api';

type T = (key: MessageKey, values?: Record<string, string | number>) => string;

const escape = (text: string) =>
  text.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);

/** Opens the letter in a print-ready window, in the user's language. */
export function printLetter(letter: LetterDto, t: T, locale: string, dir: 'ltr' | 'rtl') {
  const e = letter.employee;
  const values = {
    name: e.name,
    nationalId: e.nationalId ?? '—',
    company: letter.company.name,
    hireDate: e.hireDate,
    endDate: e.terminationDate ?? '',
    jobTitle: e.jobTitle ?? '—',
    department: e.department ?? '—',
  };
  const paragraphs = [
    t(e.status === 'terminated' ? 'requests.letter.employedFormer' : 'requests.letter.employed', values),
    letter.salary && t('requests.letter.salary', { salary: fmtMoney(letter.salary.gross, letter.salary.currency, locale) }),
    letter.letterType === 'embassy' && t('requests.letter.embassy'),
    t('requests.letter.closing'),
  ].filter((p): p is string => !!p);

  const html = `<!doctype html><html lang="${locale}" dir="${dir}"><head><meta charset="utf-8">
<title>${escape(t(`requests.letterTypes.${letter.letterType}`))}</title>
<style>
  body { font-family: system-ui, sans-serif; max-width: 44rem; margin: 3rem auto; padding: 0 1.5rem; line-height: 1.8; color: #111; }
  header { display: flex; justify-content: space-between; border-bottom: 1px solid #ccc; padding-bottom: 1rem; margin-bottom: 2rem; }
  h1 { font-size: 1.25rem; text-align: center; margin: 2rem 0; }
  footer { margin-top: 4rem; }
  @media print { body { margin: 0 auto; } }
</style></head><body>
<header><strong>${escape(letter.company.name)}</strong><span>${escape(letter.issuedOn)}</span></header>
<p>${escape(letter.addressedTo || t('requests.toWhom'))}</p>
<h1>${escape(t(`requests.letterTypes.${letter.letterType}`))}</h1>
${paragraphs.map((p) => `<p>${escape(p)}</p>`).join('\n')}
<footer><p>${escape(t('requests.letter.signature'))}</p><p>${escape(letter.company.name)}</p></footer>
</body></html>`;

  const win = window.open('', '_blank');
  if (!win) return false;
  win.document.write(html);
  win.document.close();
  win.focus();
  win.print();
  return true;
}

/** `YYYY-MM` plus some months. */
export function addMonths(month: string, count: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const total = y * 12 + (m - 1) + count;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`;
}

/** Equal monthly deductions from the start month; the last one absorbs the rounding. */
export function loanSchedule(amount: number, installments: number, startMonth: string) {
  const each = Math.floor((amount / installments) * 100) / 100;
  return Array.from({ length: installments }, (_, i) => ({
    month: addMonths(startMonth, i),
    amount: i === installments - 1 ? Math.round((amount - each * (installments - 1)) * 100) / 100 : each,
  }));
}

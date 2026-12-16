/**
 * Counts the leave days between two dates, both included: weekend days and public holidays don't count.
 * Dates are `YYYY-MM-DD`; weekend days are 0 (Sunday) to 6 (Saturday). Shared so the form can show
 * the same count the API charges.
 */
export function countLeaveDays(
  startDate: string,
  endDate: string,
  weekendDays: readonly number[],
  holidays: readonly string[],
): number {
  const off = new Set(holidays);
  let days = 0;
  const end = Date.parse(`${endDate}T00:00:00Z`);
  for (let t = Date.parse(`${startDate}T00:00:00Z`); t <= end; t += 86_400_000) {
    const date = new Date(t);
    if (weekendDays.includes(date.getUTCDay())) continue;
    if (off.has(date.toISOString().slice(0, 10))) continue;
    days++;
  }
  return days;
}

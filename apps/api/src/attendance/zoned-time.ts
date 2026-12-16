// Dates and times in a company's time zone. Records are stored as instants (timestamptz); shifts and
// the working day are local to the company, so these convert between the two.

const formatters = new Map<string, Intl.DateTimeFormat>();

function partsOf(at: Date, timeZone: string) {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    formatters.set(timeZone, formatter);
  }
  const parts = Object.fromEntries(formatter.formatToParts(at).map((p) => [p.type, p.value]));
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${parts.hour}:${parts.minute}`,
    utc: Date.UTC(+parts.year!, +parts.month! - 1, +parts.day!, +parts.hour!, +parts.minute!, +parts.second!),
  };
}

/** The local date, `YYYY-MM-DD`, of an instant. */
export const localDate = (at: Date, timeZone: string) => partsOf(at, timeZone).date;

/** The local time, `HH:MM`, of an instant. */
export const localTime = (at: Date, timeZone: string) => partsOf(at, timeZone).time;

/** The instant at a local date and time. */
export function zonedInstant(date: string, time: string, timeZone: string): Date {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const [h, min] = time.split(':').map(Number) as [number, number];
  const wanted = Date.UTC(y, m - 1, d, h, min);
  // The zone's offset at the guess, applied twice to settle around a daylight-saving change.
  let at = wanted;
  for (let i = 0; i < 2; i++) at = wanted - (partsOf(new Date(at), timeZone).utc - at);
  return new Date(at);
}

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

/** 0 (Sunday) to 6 (Saturday). */
export const weekdayOf = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();

/** Every date of a `YYYY-MM` month. */
export function datesOfMonth(month: string): string[] {
  const first = `${month}-01`;
  const dates: string[] = [];
  for (let date = first; date.startsWith(month); date = addDays(date, 1)) dates.push(date);
  return dates;
}

export const minutesBetween = (from: Date, to: Date) => Math.round((to.getTime() - from.getTime()) / 60_000);

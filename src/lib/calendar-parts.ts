// Reuse only the time-zone formatting rules. Always derive the calendar
// day from the caller's instant, even across midnight and DST changes.
const formatters = new Map<string, Intl.DateTimeFormat>();

export function calendarParts(now: Date, timeZone: string) {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone, year: "numeric", month: "2-digit", day: "2-digit",
    });
    if (formatters.size >= 16) formatters.clear();
    formatters.set(timeZone, formatter);
  }
  return formatter.formatToParts(now);
}

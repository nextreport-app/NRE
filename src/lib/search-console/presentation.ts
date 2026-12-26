export { countryPresentation as searchCountry } from "../country-presentation";
// Chart labels, tooltips and accessible names all use the same UTC dates.
const dateOptions = { month: "short", day: "numeric", timeZone: "UTC" } as const;
const shortDate = new Intl.DateTimeFormat("en-US", dateOptions);
const fullDate = new Intl.DateTimeFormat("en-US", { ...dateOptions, year: "numeric" });
export function searchDate(iso: string, year = false) {
  const date = new Date(iso + "T12:00:00Z");
  if (Number.isNaN(date.getTime())) return "Invalid Date";
  return (year ? fullDate : shortDate).format(date);
}
export function searchDateRange(period: { startIso: string; endIso: string }) {
  const crossesYear = period.startIso.slice(0, 4) !== period.endIso.slice(0, 4);
  return `${searchDate(period.startIso, crossesYear)} – ${searchDate(period.endIso, true)}`;
}
export function searchClickShare(clicks: number, total: number) {
  return total > 0
    ? `${new Intl.NumberFormat("en", { maximumFractionDigits: 1 }).format((clicks / total) * 100)}%`
    : "—";
}

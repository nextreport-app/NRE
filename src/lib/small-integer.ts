/**
 * English US and Indian digit grouping agree through 99,999. Keep the
 * landing page's fixed examples and prices off the cold Intl startup path.
 * Leave larger values, decimals and signed numbers to the caller's locale.
 */
export function groupSmallInteger(value: number): string | null {
  if (!Number.isInteger(value) || value < 0 || Object.is(value, -0) || value >= 100_000) return null;
  const digits = String(value);
  return digits.length <= 3 ? digits : `${digits.slice(0, -3)},${digits.slice(-3)}`;
}

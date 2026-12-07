import { expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { SocialChangeBadge } from "../social/shared";
const badge = (
  current: number | null | undefined,
  previous: number | null | undefined,
) =>
  renderToStaticMarkup(
    <SocialChangeBadge current={current} previous={previous} />,
  );
it("shows signed absolute and percentage gains/losses with direction classes", () => {
  expect(badge(1250, 1130)).toContain("+120 (+10.6%)");
  expect(badge(1250, 1130)).toContain("nre-social-change-positive");
  expect(badge(80, 100)).toContain("−20 (−20%)");
  expect(badge(80, 100)).toContain("nre-social-change-negative");
  expect(badge(0, 100)).toContain("−100 (−100%)");
});
it("does not divide by zero or invent gains when comparison data is missing", () => {
  expect(badge(20, 0)).toContain("+20 · previously 0");
  expect(badge(20, 0)).not.toContain("Infinity");
  expect(badge(0, 0)).toContain("No change");
  expect(badge(100, null)).toContain("No comparison");
  expect(badge(undefined, 100)).toContain("No comparison");
});
it("keeps a real small gain green even when percentage rounding would show zero", () => {
  const html = badge(100001, 100000);
  expect(html).toContain("+1 (+&lt;0.1%)");
  expect(html).toContain("nre-social-change-positive");
});

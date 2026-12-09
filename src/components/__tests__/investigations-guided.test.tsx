import { expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MetaInvestigationWorkspace } from "../meta-investigation-workspace";
import { mixedObjectiveFixture as mixed } from "@/lib/investigations/__tests__/fixture";
it("renders a compact, complete lead view for a mixed lead/traffic account without a false missing-count warning", () => {
  const html = renderToStaticMarkup(
    <MetaInvestigationWorkspace
      clientId="client"
      sourceKey="123"
      facts={mixed()}
      currency="USD"
      timezone="UTC"
      checkedAt="2026-12-10T12:00:00.000Z"
      fresh
    />,
  );
  expect(html).toContain("Meta form leads rose 56.7%");
  expect(html).toContain("$7.38");
  expect(html).not.toContain("100% of the increases");
  expect(html).not.toContain("Totals withheld");
  expect(html).not.toContain("Resolve missing source counts");
  expect(html).not.toContain("Why these campaigns?");
  expect(html).not.toContain("About these numbers");
  expect(html).not.toContain("Other goals are shown separately above");
  expect(html).not.toContain("Refresh saved changes");
  expect(html).toMatch(/text-emerald-400[^>]*>[^<]*<span[^>]*>↑ .*?<\/span>\+56\.7%/);
  const details = [...html.matchAll(/<details[^>]*>/g)].map(
    (match) => match[0],
  );
  expect(details.length).toBeGreaterThan(0);
  expect(details.every((tag) => tag.includes('open=""'))).toBe(true);
  expect(html).toContain("Amount spent");
  expect(html).toContain("nre-investigation-card-icon");
  expect(html).toContain("My changes");
  expect(html).toContain("Do more leads mean better leads?");
  const table = html.match(/<tbody>([\s\S]*?)<\/tbody>/)?.[1] ?? "";
  expect(table).toContain("Campaign lead");
  expect(table).not.toContain("Campaign traffic");
  const save =
    html.match(
      /<button[^>]*>Save a change to follow up[\s\S]*?<\/button>/,
    )?.[0] ?? "";
  expect(save).toContain("Save a change to follow up");
  expect(save).not.toContain("disabled");
});

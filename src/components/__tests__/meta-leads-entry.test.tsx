import { expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { OverviewNavigation } from "../overview-navigation";
import { MetaLeadsPanel } from "../meta-leads-panel";

it("keeps performance navigation focused on supported dashboards and the sales outcome workflow", () => {
  const html = renderToStaticMarkup(
    <OverviewNavigation current="meta" clientId="client-1" />,
  );
  expect(html).toContain("Meta Ads");
  expect(html).toContain("/performance/revenue?client=client-1");
  expect(html).toContain("Leads &amp; revenue");
});
it("checks availability without rendering contact data or a premature download", () => {
  const html = renderToStaticMarkup(
    <MetaLeadsPanel clientId="client-1" accountId="123" />,
  );
  expect(html).toContain("Download form leads");
  expect(html).toContain("Checking lead access");
  expect(html).not.toContain("Save theme");
  expect(html).not.toContain("Download leads CSV");
});

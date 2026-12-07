import { expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import {
  DashboardMetricHeading,
  metricDefinition,
} from "../dashboard-metric-heading";
import { MetricHighlights } from "../meta-comparison-metrics";
import { MetaLeadsPanel } from "../meta-leads-panel";

it("exposes a focusable definition with an associated tooltip and decorative icon", () => {
  const html = renderToStaticMarkup(
    <DashboardMetricHeading metric="sessions" label="Sessions" />,
  );
  expect(html).toContain('aria-label="About Sessions"');
  expect(html).toContain("aria-describedby=");
  expect(html).toContain('role="tooltip"');
  expect(html).toContain('aria-hidden="true"');
  expect(html).toContain("A person can have multiple sessions");
});
it("distinguishes search CTR from advertising CTR and explains ranking direction", () => {
  expect(metricDefinition("gsc:ctr", "CTR")).toContain("Google Web Search");
  expect(metricDefinition("ctr", "CTR")).toContain("ad impressions");
  expect(metricDefinition("gsc:position", "Position")).toContain(
    "lower number",
  );
  expect(metricDefinition("cpr:lead", "Cost per lead")).toContain(
    "same result type",
  );
  expect(metricDefinition("spend", "Spend")).toContain(
    "does not mean better performance",
  );
});
it("keeps real zero values and incomparable states in Meta cards", () => {
  const html = renderToStaticMarkup(
    <MetricHighlights
      metrics={[
        {
          key: "cpr",
          label: "Cost per lead",
          current: 0,
          previous: 4,
          unit: "money",
          comparable: false,
        },
      ]}
      currency="USD"
      fresh={false}
    />,
  );
  expect(html).toContain("$0.00");
  expect(html).toContain("About Cost per lead");
  expect(html).toContain("$4.00");
});
it("gives campaign-scoped lead sections unique anchors", () => {
  const html = renderToStaticMarkup(
    <>
      <MetaLeadsPanel
        clientId="1"
        accountId="123"
        campaign={{ id: "10", name: "Leads A" }}
      />
      <MetaLeadsPanel
        clientId="1"
        accountId="123"
        campaign={{ id: "20", name: "Leads B" }}
      />
    </>,
  );
  expect(html).toContain('id="instant-form-leads-10"');
  expect(html).toContain('id="instant-form-leads-20"');
  expect(html).toContain('aria-labelledby="meta-leads-heading-10"');
});

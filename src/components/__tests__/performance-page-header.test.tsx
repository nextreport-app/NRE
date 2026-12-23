import { escapeHtml } from "@/lib/html";
import { expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { PerformancePageHeader } from "../performance-page-header";
import { activePerformanceDestinations as performanceDestinations } from "@/lib/performance-navigation";
it.each(performanceDestinations)(
  "keeps the $label page heading and source navigation consistent",
  ({ key, label }) => {
    const html = renderToStaticMarkup(
      <PerformancePageHeader view={key} clientId="client-example" />,
    );
    expect(html).toContain(`>${escapeHtml(label)}</h1>`);
    expect(html).toContain("nre-performance-page-title");
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html.match(/class="nre-dashboard-entry"/g)).toHaveLength(performanceDestinations.length);
    expect(html).toContain('aria-current="page"');
    for (const destination of performanceDestinations)
      expect(html).toContain(`${destination.href}?client=client-example`);
    expect(html).toContain(key === "revenue" ? "by campaign." : "with the previous period.");
  },
);
it("retains source-specific release information without changing the heading style", () => {
  const html = renderToStaticMarkup(
    <PerformancePageHeader view="website" badge={<span>Beta</span>} />,
  );
  expect(html).toContain("Website Traffic (GA4)<span>Beta</span>");
});

import { expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { PerformanceReportAddress } from "../performance-report-builder";

it("gives a narrow report address its own row and allows wrapping", () => {
  const html = renderToStaticMarkup(<PerformanceReportAddress shareToken={"a".repeat(64)} />);
  expect(html).toContain("grid-cols-1");
  expect(html).toContain("sm:grid-cols-[minmax(0,1fr)_auto]");
  expect(html).toContain("min-w-0 break-all");
});

it("displays the same encoded address opened by the browser action", () => {
  const html = renderToStaticMarkup(<PerformanceReportAddress shareToken="sample/id" />);
  expect(html).toContain("nextreport.net/r/sample%2Fid");
  expect(html).toContain('href="/r/sample%2Fid"');
  expect(html).toContain('rel="noopener noreferrer"');
  expect(html).toContain("View browser report");
});

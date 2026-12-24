import { expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ReportLibraryActions } from "../report-library-actions";
const props = {
  clientId: "one",
  reportId: "report",
  shareToken: "public-token",
  pending: false,
  hasFile: true,
  back: "/reports?q=Example&page=2",
};
it("opens the published report for reading and keeps editing explicit", () => {
  const html = renderToStaticMarkup(<ReportLibraryActions {...props} />);
  expect(html).toContain('href="/r/public-token"');
  expect(html).toContain('target="_blank"');
  expect(html).toContain("Download PPTX");
  expect(html).toContain('aria-label="Manage report"');
  expect(html).toContain('aria-label="Copy report link"');
  expect(html).toContain("Disable public link");
  expect(html).not.toContain("Create public link");
  expect(html).toContain("Edit browser report");
  expect(html).not.toContain("Open report");
  expect(html).toContain("View report");
  expect(html).toContain("nre-report-split-action");
});
it("keeps private drafts on an authenticated preview path without public sharing", () => {
  const html = renderToStaticMarkup(
    <ReportLibraryActions {...props} pending shareToken="SECRET" />,
  );
  expect(html).toContain("/reports/report/view?back=");
  expect(html).toContain("Review draft");
  expect(html).not.toContain("/r/SECRET");
  expect(html).not.toContain('aria-label="Copy report link"');
  expect(html).not.toContain("Download PPTX");
  expect(html).not.toMatch(/(Create|Disable) public link/);
});
it("offers a new link for a private manual report without exposing a public URL", () => {
  const html = renderToStaticMarkup(<ReportLibraryActions {...props} shareToken={null} />);
  expect(html).toContain("Create public link");
  expect(html).not.toContain("Disable public link");
  expect(html).not.toContain('aria-label="Copy report link"');
  expect(html).toContain("/reports/report/view?back=");
});
it("does not offer unsupported comparison editing or unsafe Drive destinations", () => {
  const html = renderToStaticMarkup(
    <ReportLibraryActions
      {...props}
      editable={false}
      slidesUrl="https://docs.google.com.evil.test/file"
    />,
  );
  expect(html).not.toContain("Edit browser report");
  expect(html).not.toContain("Open in Drive");
});

it("keeps approved scheduled reports on their approval-aware send path",()=>{
 const html=renderToStaticMarkup(<ReportLibraryActions {...props} scheduled/>);
 expect(html).not.toMatch(/(Create|Disable) public link/);
 expect(html).toContain('href="/reports?tab=scheduled&amp;client=one"');expect(html).toContain("Review &amp; send");
});

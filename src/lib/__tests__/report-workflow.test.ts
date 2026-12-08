import { expect, it } from "vitest";
import { reportReturnHref, reportPreviewHref } from "../report-workflow";
it("preserves report search, pagination and scheduled queue state", () => {
  expect(reportReturnHref("/reports?q=Express&page=2", "one")).toBe(
    "/reports?q=Express&page=2",
  );
  expect(
    reportReturnHref(
      "/reports?tab=scheduled&view=ready&q=Express&page=2",
      "one",
    ),
  ).toBe("/reports?tab=scheduled&view=ready&q=Express&page=2");
});
it("rejects external links and another client’s history as return destinations", () => {
  for (const raw of [
    "https://evil.test",
    "//evil.test",
    "/account",
    "/clients/other/reports",
    "javascript:alert(1)",
  ])
    expect(reportReturnHref(raw, "one")).toBe("/reports");
});
it("retains the library return context when editing from filtered client history", () => {
  const parent = "/reports?q=Express&page=2",
    history =
      "/clients/one/reports?type=WEEKLY&back=" + encodeURIComponent(parent);
  expect(reportReturnHref(history, "one")).toBe(history);
  expect(reportPreviewHref("one", "report", parent)).toContain(
    "back=%2Freports%3Fq%3DExpress%26page%3D2",
  );
});

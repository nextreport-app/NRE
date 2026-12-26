import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { ReportSaveStatus } from "../report-share-review";

function render(editRevision: number, savedRevision: number | null, saveError: string | null = null) {
  return renderToStaticMarkup(
    <ReportSaveStatus editRevision={editRevision} savedRevision={savedRevision} saveError={saveError}
      publishedAt="2026-09-01T00:00:00Z" returnToGenerateHref="/generate" />,
  );
}

it("distinguishes opening an existing report from confirming a new save", () => {
  expect(render(0, null)).toContain("Previously saved");
  expect(render(0, null)).not.toContain("Saved successfully");
  expect(render(2, 2)).toContain("Saved successfully");
  expect(render(2, 2)).toContain('href="/generate"');
});

it("keeps changes made after submitting visible when an earlier save finishes", () => {
  for (const html of [render(1, null), render(3, 2)]) {
    expect(html).toContain("Unsaved changes");
    expect(html).not.toContain("Saved successfully");
    expect(html).not.toContain('href="/generate"');
  }
});

it("keeps a save failure visible in place of any previous success", () => {
  const html = render(2, 1, "Copy your edits before reloading the latest version.");
  expect(html).toContain('role="alert"');
  expect(html).toContain("Copy your edits");
  expect(html).not.toContain("Saved successfully");
  expect(html).not.toContain("Save to update");
});

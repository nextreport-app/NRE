import { expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { OverviewNavigation } from "../overview-navigation";
import { MetaLeadsPanel } from "../meta-leads-panel";

it("keeps performance navigation focused on the four supported dashboards", () => {
  const html = renderToStaticMarkup(
    <OverviewNavigation current="meta" clientId="client-1" />,
  );
  expect(html).toContain("Meta Ads");
  expect(html).not.toContain("/performance/revenue");
  expect(html).not.toContain("Campaign-to-revenue");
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
vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw Error(url);
  }),
}));
it("redirects retired revenue bookmarks to the same client's Meta dashboard", async () => {
  const { default: Page } =
    await import("@/app/(dashboard)/performance/revenue/page");
  await expect(
    Page({ searchParams: Promise.resolve({ client: "client/1" }) }),
  ).rejects.toThrow("/performance/meta-ads?client=client%2F1");
});

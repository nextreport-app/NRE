import { expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { searchMovement } from "../movement";
import { SearchMovement } from "@/components/search-movement";
import { search } from "../../performance-reports/__tests__/fixtures";
const row = (name: string, clicks: number, impressions = 10) => ({
  name,
  clicks,
  impressions,
  ctr: clicks / impressions,
  position: 3,
});
it("compares exact names, keeps genuine zeros and never turns omissions into losses", () => {
  const changes = searchMovement(
    [row("a", 3), row("b", 0), row("c", 2), row("d", 1, 50)],
    [row("a", 0), row("b", 4), row("C", 1), row("d", 1, 40)],
  );
  expect(changes.map((c) => [c.name, c.change, c.group])).toEqual([
    ["b", -4, "lost"],
    ["a", 3, "gained"],
    ["c", null, "unmatched"],
    ["C", null, "unmatched"],
    ["d", 0, "flat"],
  ]);
  expect(changes.find((c) => c.name === "a")?.lowVolume).toBe(true);
  expect(changes.find((c) => c.name === "d")?.lowVolume).toBe(false);
});
it("preserves cached snapshots and keeps query strings out of the initial pages view", () => {
  expect(renderToStaticMarkup(<SearchMovement data={search} />)).toContain(
    "Refresh this dashboard",
  );
  const html = renderToStaticMarkup(
    <SearchMovement
      data={{
        ...search,
        previousPages: [row("previous page", 2)],
        previousQueries: [row("private keyword", 3)],
      }}
    />,
  );
  expect(html).toContain("One period only");
  expect(html).not.toContain("private keyword");
});

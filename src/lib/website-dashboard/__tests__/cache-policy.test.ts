import { expect, it } from "vitest";
import { skipOpeningRefresh } from "../cache-policy";

it("avoids repeat work only during a valid cooldown or an active lease", () => {
  const saved = { data: {}, fresh: true, refreshing: false, retryAfter: 300_000 };
  expect(skipOpeningRefresh(saved, 299_999)).toBe(true);
  expect(skipOpeningRefresh(saved, 300_000)).toBe(false);
  expect(skipOpeningRefresh({ ...saved, fresh: false }, 1)).toBe(false);
  expect(skipOpeningRefresh({ ...saved, data: null }, 1)).toBe(false);
  expect(skipOpeningRefresh({ ...saved, refreshing: true }, 400_000)).toBe(true);
  expect(skipOpeningRefresh(undefined, 1)).toBe(false);
});

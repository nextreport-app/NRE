import { expect, it, vi } from "vitest";
import { observeHistoryExpansion } from "../report-history-expansion";

it("catches an open panel even when the browser fired toggle before hydration", () => {
  const panel = Object.assign(new EventTarget(), { open: true });
  panel.dispatchEvent(new Event("toggle"));
  const load = vi.fn();
  const unsubscribe = observeHistoryExpansion(panel, load);
  expect(load).toHaveBeenCalledTimes(1);
  unsubscribe();
  panel.dispatchEvent(new Event("toggle"));
  expect(load).toHaveBeenCalledTimes(1);
});

it("leaves a closed panel lazy and responds to a later open or retry", () => {
  const panel = Object.assign(new EventTarget(), { open: false });
  const load = vi.fn();
  const unsubscribe = observeHistoryExpansion(panel, load);
  expect(load).not.toHaveBeenCalled();
  for (const open of [true, false, true]) {
    panel.open = open;
    panel.dispatchEvent(new Event("toggle"));
  }
  expect(load).toHaveBeenCalledTimes(2);
  unsubscribe();
});

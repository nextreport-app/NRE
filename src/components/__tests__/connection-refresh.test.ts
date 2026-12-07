import { afterEach, expect, it, vi } from "vitest";
import {
  CONNECTIONS_CHANGED,
  refreshAfterConnection,
} from "../connection-workflow";
afterEach(() => vi.unstubAllGlobals());
it("lets a live wizard refresh connection state without replacing the route", () => {
  const target = new EventTarget();
  vi.stubGlobal("window", target);
  const route = vi.fn(),
    update = vi.fn();
  target.addEventListener(CONNECTIONS_CHANGED, (event) => {
    event.preventDefault();
    update();
  });
  refreshAfterConnection(route);
  expect(update).toHaveBeenCalledOnce();
  expect(route).not.toHaveBeenCalled();
});
it("keeps normal connection route refresh behavior outside a consuming screen", () => {
  vi.stubGlobal("window", new EventTarget());
  const route = vi.fn();
  refreshAfterConnection(route);
  expect(route).toHaveBeenCalledOnce();
});

import { expect, it, vi } from "vitest";
import { mapConcurrent, runConcurrent } from "../concurrent-work";

it("starts the next item when a slot frees up, preserves order and never exceeds the limit", async () => {
  const release: Array<(value: string) => void> = [], started: number[] = [];
  let active = 0, peak = 0;
  const result = mapConcurrent([0, 1, 2, 3], 2, async index => {
    started.push(index); active++; peak = Math.max(peak, active);
    try { return await new Promise<string>(resolve => { release[index] = resolve; }); }
    finally { active--; }
  });
  expect(started).toEqual([0, 1]);
  release[1]("one");
  await vi.waitFor(() => expect(started).toEqual([0, 1, 2]));
  release[2]("two");
  await vi.waitFor(() => expect(started).toEqual([0, 1, 2, 3]));
  release[3]("three"); release[0]("zero");
  expect(await result).toEqual(["zero", "one", "two", "three"]);
  expect(peak).toBe(2);
});

it("stops starting requests on error and drains active requests before allowing a retry", async () => {
  let fail!: (error: Error) => void, finish!: (value: number) => void;
  const calls: number[] = [];
  const result = mapConcurrent([0, 1, 2, 3], 2, index => {
    calls.push(index);
    return index === 0 ? new Promise<number>((_, reject) => { fail = reject; }) : new Promise<number>(resolve => { finish = resolve; });
  });
  const settled = vi.fn();
  const outcome = result.then(settled, error => { settled(error.message); });
  fail(new Error("provider unavailable"));
  await Promise.resolve(); await Promise.resolve();
  expect(settled).not.toHaveBeenCalled();
  finish(1); await outcome;
  expect(calls).toEqual([0, 1]);
  expect(settled).toHaveBeenCalledExactlyOnceWith("provider unavailable");
});

it("handles empty inputs, typed heterogeneous tasks and invalid limits", async () => {
  const worker = vi.fn();
  expect(await mapConcurrent([], 3, worker)).toEqual([]);
  expect(worker).not.toHaveBeenCalled();
  expect(await runConcurrent(2, [async () => 12, async () => "source"])).toEqual([12, "source"]);
  await expect(mapConcurrent([1], 0, worker)).rejects.toThrow("positive");
});

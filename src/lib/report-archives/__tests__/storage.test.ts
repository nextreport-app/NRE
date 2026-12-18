import { it, expect, vi } from "vitest";
const m = vi.hoisted(() => ({
  get: vi.fn(),
  put: vi.fn(async (...args: unknown[]) => ({ url: `private/${args[0]}` })),
}));
vi.mock("@vercel/blob", () => ({
  put: m.put,
  del: vi.fn(),
  get: m.get,
  issueSignedToken: vi.fn(),
  presignUrl: vi.fn(),
}));
import { saveReportFile, readReportFile } from "../../storage";
it("gives every generated/preserved write a private immutable key even for the same report ID", async () => {
  const a = await saveReportFile("report", Buffer.from("one")),
    b = await saveReportFile("report", Buffer.from("two"));
  expect(a).not.toBe(b);
  for (const call of m.put.mock.calls) {
    expect(call[0]).toMatch(/^reports\/report\/[a-f0-9-]+\.pptx$/);
    expect(call[2]).toMatchObject({
      access: "private",
      allowOverwrite: false,
      addRandomSuffix: false,
    });
  }
});

it("stops oversized archive reads before buffering the full private object", async () => {
  const cancelled = vi.fn();
  m.get.mockResolvedValue({
    statusCode: 200,
    stream: new ReadableStream({
      start(c) {
        c.enqueue(new Uint8Array(4));
        c.enqueue(new Uint8Array(4));
      },
      cancel: cancelled,
    }),
  });
  await expect(readReportFile("private/large", 6)).rejects.toThrow(
    "exceeds allowed size",
  );
  expect(cancelled).toHaveBeenCalledOnce();
});

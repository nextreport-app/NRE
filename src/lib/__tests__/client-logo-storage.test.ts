import { beforeEach, expect, it, vi } from "vitest";
vi.mock("@vercel/blob", () => ({ put: vi.fn(), del: vi.fn(), get: vi.fn(), issueSignedToken: vi.fn(), presignUrl: vi.fn() }));
import { put, del } from "@vercel/blob";
import { saveClientLogo } from "../storage";

beforeEach(() => {
  vi.clearAllMocks();
  const files = new Set<string>();
  vi.mocked(put).mockImplementation(async (path, _bytes, options) => {
    // Match the installed SDK: an existing pathname requires explicit overwrite permission.
    if (files.has(path) && options.allowOverwrite !== true) throw Error("BlobAlreadyExistsError");
    files.add(path);
    return { url: `https://private.example/${path}` } as never;
  });
  vi.mocked(del).mockResolvedValue(undefined);
});

it("allows replacing a client's logo twice in the same format", async () => {
  const first = await saveClientLogo("client", Buffer.from("first"), "png");
  const second = await saveClientLogo("client", Buffer.from("replacement"), "png");
  expect(second).toBe(first);
  expect(vi.mocked(put).mock.calls[1][1]).toEqual(Buffer.from("replacement"));
  expect(del).not.toHaveBeenCalledWith("logos/client-client.png");
});

it("keeps client revisions private and removes obsolete formats after saving", async () => {
  await saveClientLogo("client", Buffer.from("first"), "jpeg");
  await saveClientLogo("client", Buffer.from("replacement"), "svg");
  expect(put).toHaveBeenLastCalledWith("logos/client-client.svg", Buffer.from("replacement"), expect.objectContaining({ access: "private", contentType: "image/svg+xml" }));
  expect(del).toHaveBeenCalledWith("logos/client-client.jpg");
});

import { afterEach, expect, it, vi } from "vitest";
import { clientLogoPreview } from "../client-logo-preview";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it.each(["image/png", "image/svg+xml", "image/webp", "image/jpeg", ""])(
  "keeps the preview URL available for a decodable logo (%s)",
  async type => {
    const decode = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("Image", class { decode = decode; });
    const url = await clientLogoPreview(new File(["fixture"], "logo.png", { type }));
    expect(decode).toHaveBeenCalledOnce();
    expect(url).toMatch(/^blob:/);
    URL.revokeObjectURL(url);
  },
);

it("rejects an unreadable PNG and revokes its preview URL", async () => {
  const cleanup = vi.spyOn(URL, "revokeObjectURL");
  vi.stubGlobal("Image", class { async decode() { throw Error("bad image"); } });
  await expect(clientLogoPreview(new File(["broken"], "bad.png", { type: "image/png" })))
    .rejects.toThrow(/read this logo/);
  expect(cleanup).toHaveBeenCalledOnce();
});

it.each([
  new File(["csv"], "data.csv", { type: "text/csv" }),
  new File([], "empty.png", { type: "image/png" }),
  new File([new Uint8Array(2 * 1024 * 1024 + 1)], "big.png", { type: "image/png" }),
])("rejects $name before creating a preview", async file => {
  const make = vi.spyOn(URL, "createObjectURL");
  await expect(clientLogoPreview(file)).rejects.toThrow(/logo/i);
  expect(make).not.toHaveBeenCalled();
});

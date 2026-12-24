import { afterEach, expect, it, vi } from "vitest";
import { submitRecovery } from "../password-recovery-request";

afterEach(() => vi.unstubAllGlobals());

const address = { email: "studio@example.test" };
const update = { token: "local-fixture", password: "test-only" };

it.each([
  [address, "/api/auth/forgot-password", "Check your inbox"],
  [update, "/api/auth/reset-password", "Try logging in"],
] as const)("bounds the first request and leaves retries to the user for %j", async (input, path, advice) => {
  const post = vi.fn()
    .mockRejectedValueOnce(new TypeError("Network interrupted"))
    .mockRejectedValueOnce(new DOMException("Deadline exceeded", "TimeoutError"))
    .mockResolvedValueOnce(new Response("<html>Unexpected page</html>"))
    .mockResolvedValueOnce(Response.json({}))
    .mockResolvedValueOnce(Response.json({ error: "Invalid request." }, { status: 400 }))
    .mockResolvedValueOnce(Response.json({ message: "Complete" }));
  vi.stubGlobal("fetch", post);

  for (let count = 1; count <= 4; count++) {
    expect(await submitRecovery(input)).toEqual({ ok: false, error: expect.stringContaining(advice) });
    expect(post).toHaveBeenCalledTimes(count);
  }
  expect(post).toHaveBeenCalledWith(path, expect.objectContaining({
    method: "POST", body: JSON.stringify(input), signal: expect.any(AbortSignal),
  }));
  expect(await submitRecovery(input)).toEqual({ ok: false, error: "Invalid request." });
  expect(await submitRecovery(input)).toMatchObject({ ok: true });
  expect(post).toHaveBeenCalledTimes(6);
});

it("preserves the account hint after a confirmed update", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ message: "Updated", email: " studio@example.test " })));
  expect(await submitRecovery(update)).toEqual({ ok: true, email: address.email });
});

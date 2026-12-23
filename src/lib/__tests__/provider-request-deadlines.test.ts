import { afterEach, expect, it, vi } from "vitest";
vi.mock("../pptx/google-slides-compatibility", () => ({ preparePptxForGoogleSlides: async (bytes: Buffer) => bytes }));
import { exchangeGoogleAuthCode, fetchGoogleAccountEmail, getFreshGoogleAccessToken, shareFilePublicly, uploadPptxAsGoogleSlides } from "../google-drive";
import { exchangeGa4AuthCode, fetchGa4AccountEmail, listGa4Properties } from "../ga4-api";
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
it.each([
  ["Drive token refresh", () => getFreshGoogleAccessToken("audit-token")],
  ["Drive consent callback", () => exchangeGoogleAuthCode("audit-code", "https://audit.test/callback")],
  ["Drive identity", () => fetchGoogleAccountEmail("audit-token")],
  ["Drive upload", () => uploadPptxAsGoogleSlides("audit-token", Buffer.from("test deck"), "Audit report")],
  ["Drive sharing", () => shareFilePublicly("audit-token", "audit-file")],
  ["GA4 consent callback", () => exchangeGa4AuthCode("audit-code", "https://audit.test/callback")],
  ["GA4 identity", () => fetchGa4AccountEmail("audit-token")],
  ["GA4 property discovery", () => listGa4Properties("audit-token")],
] as const)("recovers from a stalled %s without retrying the operation", async (_label, run) => {
  const deadline = new AbortController();
  vi.stubEnv("GA4_CLIENT_ID", "audit-client");
  vi.stubEnv("GA4_CLIENT_SECRET", "audit-secret");
  vi.spyOn(AbortSignal, "timeout").mockReturnValue(deadline.signal);
  const fetchMock = vi.fn((_url: unknown, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
    init?.signal?.addEventListener("abort", () => reject(init.signal!.reason), { once: true });
  }));
  vi.stubGlobal("fetch", fetchMock);
  const outcome = run().catch(error => error);
  await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
  deadline.abort(new DOMException("Synthetic provider deadline", "TimeoutError"));
  expect(await outcome).toMatchObject({ name: "TimeoutError" });
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

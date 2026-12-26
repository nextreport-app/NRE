import { expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import LoginPage from "@/app/login/page";
import SignupPage from "@/app/signup/page";

const session = vi.hoisted(() => vi.fn());
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers({ cookie: "session=fixture" })) }));
vi.mock("@/lib/auth", () => ({ auth: session }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => { throw new Error("redirect:" + to); },
}));
vi.mock("../auth/login-form", () => ({ LoginForm: () => <form>Login</form> }));
vi.mock("../auth/signup-form", () => ({ SignupForm: () => <form>Signup</form> }));

for (const [label, page] of [["Login", LoginPage], ["Signup", SignupPage]] as const) {
  it(label + " renders instead of bouncing a revoked session back to private content", async () => {
    session.mockResolvedValueOnce(null);
    const content = await page({ searchParams: Promise.resolve({ callbackUrl: "/clients" }) });
    expect(renderToStaticMarkup(content)).toContain("<form>" + label + "</form>");
  });

  it.each([
    [undefined, "/clients"],
    ["/performance/google-analytics?client=express", "/performance/google-analytics?client=express"],
    ["https://untrusted.example/", "/clients"],
    ["/login", "/clients"],
    [["/reports?tab=library", "/login"], "/reports?tab=library"],
  ] as const)(label + " redirects a current session to a safe same-site destination %j", async (raw, path) => {
    session.mockResolvedValueOnce({ user: { id: "owner" } });
    const callbackUrl = typeof raw === "object" ? [...raw] : raw;
    await expect(page({ searchParams: Promise.resolve({ callbackUrl }) }))
      .rejects.toThrow("redirect:" + path);
  });
}

it.each([{ from: "welcome" }, { from: "verification" }, { reset: "1" }])(
  "requires a deliberate account choice for a link from an inbox %j",
  async (params) => {
    session.mockResolvedValueOnce({ user: { id: "owner", email: "current@example.test" } });
    const html = renderToStaticMarkup(await LoginPage({
      searchParams: Promise.resolve({ ...params, callbackUrl: "/reports" }),
    }));
    expect(html).toContain("current@example.test");
    expect(html).toContain("Sign out and use another account");
    expect(html).not.toContain('href="/reports"');
    if ("reset" in params) {
      expect(html).toContain("Password updated");
      expect(html).not.toContain('href="/clients"');
    } else {
      expect(html).toContain("Continue with the signed-in account");
    }
  },
);

it.each([{ from: "welcome" }, { from: "verification" }, { reset: "1" }])(
  "keeps the login form usable with no current session %j",
  async (params) => {
    session.mockResolvedValueOnce(null);
    const html = renderToStaticMarkup(await LoginPage({ searchParams: Promise.resolve(params) }));
    expect(html).toContain("<form>Login</form>");
    expect(html).not.toContain("Sign out");
  },
);

it("skips the session endpoint only for a cookie-free public entry", async () => {
  const { headers } = await import("next/headers");
  const before = session.mock.calls.length;
  vi.mocked(headers).mockResolvedValueOnce(new Headers());
  const page = await LoginPage({ searchParams: Promise.resolve({}) });
  expect(renderToStaticMarkup(page)).toContain("<form>Login</form>");
  expect(session.mock.calls).toHaveLength(before);
});

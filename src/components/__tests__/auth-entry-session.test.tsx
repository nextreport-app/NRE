import { expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import LoginPage from "@/app/login/page";
import SignupPage from "@/app/signup/page";

const session = vi.hoisted(() => vi.fn());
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

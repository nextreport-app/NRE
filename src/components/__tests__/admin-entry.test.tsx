import { beforeEach, expect, it, vi } from "vitest";
import { dashboardCopy } from "@/lib/dashboard-i18n";
import { Nav } from "../nav";
import { renderToStaticMarkup } from "react-dom/server";
const m = vi.hoisted(() => ({ auth: vi.fn(), user: vi.fn() }));
vi.mock("@/lib/auth", () => ({ auth: m.auth }));
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique: m.user } } }));
vi.mock("@/hooks/use-site-copy", () => ({
  useSiteCopy: () => ({ dashboard: dashboardCopy("en") }),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/admin",
  redirect: (path: string) => {
    throw Error(`REDIRECT:${path}`);
  },
}));
vi.mock("../auth/login-form", () => ({
  LoginForm: ({ admin }: { admin: boolean }) => (
    <section>{admin ? "Admin login form" : "Customer login form"}</section>
  ),
}));
vi.mock("next-auth/react", () => ({
  signOut: vi.fn(),
  useSession: () => ({ data: { user: { email: "nextreport.net@gmail.com" } } }),
}));
import AdminLogin from "@/app/admin/login/page";
import AdminHome from "@/app/(dashboard)/admin/page";
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("ADMIN_EMAILS", "");
  m.auth.mockResolvedValue(null);
  m.user.mockResolvedValue({
    email: "nextreport.net@gmail.com",
    emailVerified: new Date(),
  });
});
it("offers a dedicated admin login to a logged-out owner", async () => {
  expect(
    renderToStaticMarkup(
      await AdminLogin({ searchParams: Promise.resolve({}) }),
    ),
  ).toContain("Admin login form");
});
it("takes a verified owner back to the requested private review", async () => {
  m.auth.mockResolvedValue({
    user: { id: "owner", email: "nextreport.net@gmail.com" },
  });
  await expect(
    AdminLogin({
      searchParams: Promise.resolve({
        callbackUrl: "/admin/templates?request=123",
      }),
    }),
  ).rejects.toThrow("REDIRECT:/admin/templates?request=123");
});
it("blocks external login callbacks", async () => {
  m.auth.mockResolvedValue({
    user: { id: "owner", email: "nextreport.net@gmail.com" },
  });
  await expect(
    AdminLogin({
      searchParams: Promise.resolve({ callbackUrl: "https://attacker.test" }),
    }),
  ).rejects.toThrow("REDIRECT:/admin");
});
it("gives the owner a dashboard to all request areas", async () => {
  m.auth.mockResolvedValue({
    user: { id: "owner", email: "nextreport.net@gmail.com" },
  });
  const html = renderToStaticMarkup(await AdminHome());
  expect(html).toContain('href="/admin/templates"');
  expect(html).toContain('href="/admin/support"');
  expect(html).toContain('href="/admin/metrics"');
});
it("does not expose private admin tools to an ordinary uploader", async () => {
  m.auth.mockResolvedValue({
    user: { id: "uploader", email: "msharma.dashclicks@gmail.com" },
  });
  const html = renderToStaticMarkup(await AdminHome());
  expect(html).toContain("Staff access required");
  expect(html).not.toContain("Open support requests");
});

it("shows the Admin navigation only when server-authorized", () => {
  expect(renderToStaticMarkup(<Nav />)).not.toContain('href="/admin"');
  expect(renderToStaticMarkup(<Nav admin />)).toContain('href="/admin"');
});

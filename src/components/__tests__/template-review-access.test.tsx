import { beforeEach, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
const m = vi.hoisted(() => ({
  auth: vi.fn(),
  workspace: vi.fn(),
  user: vi.fn(),
}));
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique: m.user } } }));
vi.mock("@/lib/auth", () => ({ auth: m.auth }));
vi.mock("@/lib/subscription", () => ({
  isAdminEmail: (email: string) => email === "staff@example.test",
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw Error(`REDIRECT:${url}`);
  },
}));
vi.mock("next-auth/react", () => ({ signOut: vi.fn() }));
vi.mock("../template-conversion-workspace", () => ({
  TemplateConversionWorkspace: (props: {
    admin: boolean;
    focusRequestId?: string;
  }) => {
    m.workspace(props);
    return <section>Private review workspace</section>;
  },
}));
import ReviewPage from "@/app/(dashboard)/admin/templates/page";
const props = { searchParams: Promise.resolve({ request: "request-1" }) };
beforeEach(() => {
  vi.clearAllMocks();
  m.user.mockResolvedValue({
    email: "staff@example.test",
    emailVerified: new Date(),
  });
});
it("redirects logged-out users to login and keeps the intended review request", async () => {
  m.auth.mockResolvedValue(null);
  await expect(ReviewPage(props)).rejects.toThrow(
    "REDIRECT:/admin/login?callbackUrl=%2Fadmin%2Ftemplates%3Frequest%3Drequest-1",
  );
  expect(m.workspace).not.toHaveBeenCalled();
});
it("shows a usable staff-access explanation to an ordinary account without exposing the queue", async () => {
  m.auth.mockResolvedValue({ user: { email: "owner@example.test" } });
  const html = renderToStaticMarkup(await ReviewPage(props));
  expect(html).toContain("Staff access required");
  expect(html).toContain("owner@example.test");
  expect(html).toContain("Switch account");
  expect(html).not.toContain("Private review workspace");
  expect(m.workspace).not.toHaveBeenCalled();
});
it("loads the requested review only for an approved staff login", async () => {
  m.auth.mockResolvedValue({
    user: { id: "staff", email: "staff@example.test" },
  });
  const html = renderToStaticMarkup(await ReviewPage(props));
  expect(html).toContain("Private review workspace");
  expect(m.workspace).toHaveBeenCalledWith({
    admin: true,
    focusRequestId: "request-1",
  });
});

it("requires verification before an allowlisted staff identity can see the workspace", async () => {
  m.auth.mockResolvedValue({
    user: { id: "staff", email: "staff@example.test" },
  });
  m.user.mockResolvedValue({
    email: "staff@example.test",
    emailVerified: null,
  });
  const html = renderToStaticMarkup(await ReviewPage(props));
  expect(html).toContain("Verify your admin email");
  expect(m.workspace).not.toHaveBeenCalled();
});

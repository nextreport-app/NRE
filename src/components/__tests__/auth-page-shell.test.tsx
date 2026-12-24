import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { AuthPageLoading, AuthPageShell } from "../auth/auth-page-shell";
import { LoginForm } from "../auth/login-form";

const params = vi.hoisted(() => new URLSearchParams("reset=1"));
vi.mock("next/navigation", () => ({
  useRouter: () => ({}),
  useSearchParams: () => params,
}));

it("places the heading, form and recovery links in one main landmark", () => {
  const html = renderToStaticMarkup(
    <AuthPageShell title="Sign in" subtitle="Test" footer={<a href="/forgot-password">Reset</a>}>
      <form><button>Continue</button></form>
    </AuthPageShell>,
  );

  expect(html.match(/<main\b|role="main"/g)).toHaveLength(1);
  expect(html).toMatch(/<main\b[^>]*>.*<h1\b[^>]*>Sign in<\/h1>.*<form>.*Reset.*<\/main>/);
});

it("keeps the loading announcement inside a main landmark while the form loads", () => {
  const html = renderToStaticMarkup(<AuthPageLoading />);
  expect(html).toMatch(/<main\b[^>]*>.*role="status".*Loading.*<\/main>/);
});

it("announces the password reset with theme-aware success text", () => {
  const html = renderToStaticMarkup(<LoginForm />);
  expect(html).toMatch(/<p role="status"[^>]*text-dash-success[^>]*>Password updated\./);
});

it("pairs the autofill surface and text with the active theme on both login inputs", () => {
  const fields = renderToStaticMarkup(<LoginForm />).match(/<input\b[^>]*>/g) ?? [];
  expect(fields).toHaveLength(2);
  for (const field of fields) {
    expect(field).toContain("autofill:shadow-[inset_0_0_0_1000px_var(--nre-site-canvas)]");
    expect(field).toContain("autofill:[-webkit-text-fill-color:var(--nre-site-ink)]");
  }
});

it("requires an explicit switch before using a different saved email after a reset", () => {
  params.set("email", "trial@example.test");
  try {
    const html = renderToStaticMarkup(<LoginForm />);
    const email = html.match(/<input\b[^>]*id="email"[^>]*>/)?.[0] ?? "";
    expect(email).toContain("trial@example.test");
    expect(email.toLowerCase()).toContain("readonly");
    expect(html).toContain("Use a different account");
    expect(html).not.toContain("Continue with Google");
  } finally {
    params.delete("email");
  }
});

it("keeps ordinary login editable when there is no reset target", () => {
  const html = renderToStaticMarkup(<LoginForm />);
  expect(html.toLowerCase()).not.toContain("readonly");
  expect(html).not.toContain("Use a different account");
});

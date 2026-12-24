import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { AuthPageLoading, AuthPageShell } from "../auth/auth-page-shell";
import { LoginForm } from "../auth/login-form";

vi.mock("next/navigation", () => ({
  useRouter: () => ({}),
  useSearchParams: () => new URLSearchParams("reset=1"),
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

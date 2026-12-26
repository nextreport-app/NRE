import { beforeEach, expect, it, vi } from "vitest";
import { buildTemplateSubmissionEmail } from "../email";
const input = {
  id: "b6abadb2-4bfb-49d9-8aea-2084abfe4b7e",
  email: "owner@example.test",
  name: "Test template",
  requirements: "Keep charts",
  clientId: null,
};
beforeEach(() => {
  vi.stubEnv("NEXTAUTH_URL", "https://app.test");
});
it("gives the customer readable details and next steps without a raw tracking-ID field", () => {
  const mail = buildTemplateSubmissionEmail(input, "owner");
  expect(mail.text).not.toContain("Request:");
  expect(mail.html.replace(/<a[^>]*>/g, "")).not.toContain(input.id);
  expect(mail.html).toContain("What happens next");
  expect(mail.text).toContain("3 business days");
  expect(mail.html).toContain(
    `https://app.test/account?templateRequest=${input.id}#report-designs`,
  );
  expect(mail.html).toContain("View your submission");
  expect(mail.html).not.toContain("/admin/templates");
});
it("links staff directly to the submitted request and explains the access requirement", () => {
  const mail = buildTemplateSubmissionEmail(input, "team");
  expect(mail.text).not.toContain("Request:");
  expect(mail.html).toContain(
    `https://app.test/admin/templates?request=${input.id}`,
  );
  expect(mail.html).toContain("Review this template");
  expect(mail.html).toContain("approved staff account");
  expect(mail.html).toContain("owner@example.test");
});
it("escapes uploaded names and notes in HTML and names the selected client", () => {
  const mail = buildTemplateSubmissionEmail(
    {
      ...input,
      name: '<script>alert("x")</script>',
      requirements: "<img src=x>\nMore notes",
      clientId: "client",
      clientName: "Express Text",
    },
    "owner",
  );
  expect(mail.html).not.toContain("<script>");
  expect(mail.html).not.toContain("<img src=x>");
  expect(mail.html).toContain("&lt;script&gt;");
  expect(mail.html).toContain("Express Text");
  expect(mail.text).toContain("For: Express Text");
});

it.each(["owner", "team"] as const)(
  "uses the website logo in %s template emails",
  (audience) => {
    const mail = buildTemplateSubmissionEmail(input, audience);
    expect(mail.html).toContain('src="https://app.test/brand/nextreport-wordmark.png?v=balanced-v3"');
    expect(mail.html).toContain('alt="NextReport"');
  },
);

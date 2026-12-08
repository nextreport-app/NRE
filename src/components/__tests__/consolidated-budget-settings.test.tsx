import { expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ClientMonitoringSettings } from "../client-monitoring-settings";
import { ClientForm } from "../client-form";
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/components/toast", () => ({
  useToast: () => ({ showToast: vi.fn() }),
}));
it("keeps client details free of duplicate budget and template fields", () => {
  const html = renderToStaticMarkup(
    <ClientForm
      clientId="client"
      initial={{ accountName: "Example", monthlyBudget: "500" }}
      showBudgetField={false}
      showTemplatePicker={false}
    />,
  );
  expect(html).not.toContain('id="monthly-budget"');
  expect(html).not.toContain("Approved monthly");
  expect(html).toContain("Branding &amp; notes");
  expect(html).not.toContain("Report template");
});
it("retains an optional budget field when creating a new client", () => {
  const html = renderToStaticMarkup(<ClientForm />);
  expect(html).toContain('id="monthly-budget"');
  expect(html).toContain("Approved monthly ad spend");
});

it("keeps campaign warnings outside the budget section", () => {
  const html = renderToStaticMarkup(
    <ClientMonitoringSettings
      clientId="client"
      performanceEnabled
      emailEnabled
    />,
  );
  const budget = html.slice(
    html.indexOf('id="monthly-budget"'),
    html.indexOf('aria-labelledby="campaign-warning-settings"'),
  );
  expect(budget).toContain("Manage budget &amp; pacing in Meta Ads");
  expect(budget).not.toContain("Email campaign performance warnings");
  expect(html).toContain('aria-labelledby="campaign-warning-settings"');
  expect(html).toContain("Email campaign performance warnings");
});

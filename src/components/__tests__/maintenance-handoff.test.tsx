import { expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { AddMaintenanceTask } from "../add-maintenance-task";
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }) }));
vi.mock("../report-reminder-settings", () => ({ ReportReminderSettings: ({ clientId }: { clientId: string }) => <div data-editor-for={clientId}>Task editor</div> }));
const clients = [{ id: "one", name: "First", timezone: "UTC", initial: null, lastSentAt: null }, { id: "two", name: "Second", timezone: "UTC", initial: null, lastSentAt: null }];
it("opens task setup with the selected owned client instead of an empty filtered list", () => {
  const html = renderToStaticMarkup(<AddMaintenanceTask clients={clients} now="2026-12-23T12:00:00Z" initialClientId="two" />);
  expect(html).toContain('aria-expanded="true"');
  expect(html).toContain('value="two" selected=""');
  expect(html).toContain('data-editor-for="two"');
  expect(html).not.toContain('data-editor-for="one"');
});
it.each([undefined, "foreign"])("does not open a task for an absent client: %s", (initialClientId) => {
  const html = renderToStaticMarkup(<AddMaintenanceTask clients={clients} now="2026-12-23T12:00:00Z" initialClientId={initialClientId} />);
  expect(html).toContain('aria-expanded="false"');
  expect(html).not.toContain('data-editor-for=');
});

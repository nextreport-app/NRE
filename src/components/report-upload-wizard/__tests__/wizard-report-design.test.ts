import { describe, expect, it } from "vitest";
import { resolveWizardDesign } from "../use-wizard-report-design";

describe("report design when opening or refreshing the wizard", () => {
  it.each(["LIGHT", "DARK"] as const)("starts with the client's %s template", template => {
    expect(resolveWizardDesign(null, { template, agencyTemplateId: null }))
      .toEqual({ kind: "builtin", variant: template });
  });

  it("respects an assigned agency design over its base variant", () => {
    expect(resolveWizardDesign(null, { template: "LIGHT", agencyTemplateId: "approved" }))
      .toEqual({ kind: "agency", id: "approved" });
  });

  it("preserves a report or automation override when the client design loads", () => {
    const override = { kind: "builtin", variant: "DARK" } as const;
    expect(resolveWizardDesign(override, { template: "LIGHT", agencyTemplateId: "approved" }))
      .toEqual(override);
  });

  it("retains unavailable custom choices for validation instead of changing the report", () => {
    const saved = { kind: "agency", id: "archived" } as const;
    expect(resolveWizardDesign(saved, { template: "DARK", agencyTemplateId: null }))
      .toEqual(saved);
  });
});

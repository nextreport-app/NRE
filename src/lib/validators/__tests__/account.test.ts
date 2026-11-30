import { describe, expect, it } from "vitest";
import { accountSettingsSchema, integrationSettingsSchema } from "../account";

describe("accountSettingsSchema", () => {
  it("leaves agencyName undefined when the field is absent from the request", () => {
    const parsed = accountSettingsSchema.parse({});
    expect(parsed.agencyName).toBeUndefined();
  });

  it("explicitly clears agencyName to null when sent as an empty string, distinct from leaving it out entirely", () => {
    const cleared = accountSettingsSchema.parse({ agencyName: "" });
    expect(cleared.agencyName).toBeNull();
  });

  it("accepts JSON null for agencyName (wizard clears cover name)", () => {
    const cleared = accountSettingsSchema.parse({ agencyName: null });
    expect(cleared.agencyName).toBeNull();
  });

  it("trims agencyName", () => {
    const parsed = accountSettingsSchema.parse({ agencyName: "  Acme  " });
    expect(parsed.agencyName).toBe("Acme");
  });

  it("accepts an empty body — agencyName is optional, matching the PATCH route's partial-update contract", () => {
    const parsed = accountSettingsSchema.parse({});
    expect(parsed).toEqual({});
  });

  it("accepts report branding mode values", () => {
    expect(accountSettingsSchema.parse({ reportBrandingMode: "hidden" }).reportBrandingMode).toBe("hidden");
  });

  it("rejects agency branding without an agency name", () => {
    const result = accountSettingsSchema.safeParse({ reportBrandingMode: "agency", agencyName: "" });
    expect(result.success).toBe(false);
  });
});


describe("notification destination clearing", () => {
  it.each([null, ""])("accepts an explicitly cleared destination (%s)", value => {
    expect(integrationSettingsSchema.parse({slackWebhookUrl:value,automationWebhookUrl:value})).toEqual({slackWebhookUrl:null,automationWebhookUrl:null});
  });
  it("keeps an omitted destination absent for partial Account updates", () => {
    expect(integrationSettingsSchema.parse({})).toEqual({});
  });
});

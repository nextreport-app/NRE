import { describe, expect, it } from "vitest";
import { contactSchema } from "../contact";

function validInput(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    name: "Priya",
    email: "priya@example.com",
    whatsapp: "+91 9876543210",
    subject: "General Enquiry",
    message: "I have a question about billing.",
    ...overrides,
  };
}

describe("contactSchema", () => {
  it("accepts a fully valid submission", () => {
    const parsed = contactSchema.parse(validInput());
    expect(parsed.name).toBe("Priya");
    expect(parsed.email).toBe("priya@example.com");
    expect(parsed.subject).toBe("General Enquiry");
    expect(parsed.message).toBe("I have a question about billing.");
  });

  it("trims name and message", () => {
    const parsed = contactSchema.parse(validInput({ name: "  Priya  ", message: "  Hello there!  " }));
    expect(parsed.name).toBe("Priya");
    expect(parsed.message).toBe("Hello there!");
  });

  it("trims and lowercases the email", () => {
    const parsed = contactSchema.parse(validInput({ email: "  Priya@Example.COM  " }));
    expect(parsed.email).toBe("priya@example.com");
  });

  it("rejects an invalid email", () => {
    expect(contactSchema.safeParse(validInput({ email: "not-an-email" })).success).toBe(false);
  });

  it("rejects an empty name", () => {
    expect(contactSchema.safeParse(validInput({ name: "" })).success).toBe(false);
  });

  it("accepts a short message", () => {
    expect(contactSchema.safeParse(validInput({ message: "Hi" })).success).toBe(true);
  });

  it("rejects an empty message", () => {
    expect(contactSchema.safeParse(validInput({ message: "" })).success).toBe(false);
  });

  it("rejects an unrecognized subject", () => {
    expect(contactSchema.safeParse(validInput({ subject: "Not A Real Subject" })).success).toBe(false);
  });

  it.each([
    "General Enquiry",
    "Technical Support",
    "Billing Question",
    "Feature Request",
    "Report an Issue",
    "Partnership",
    "Other",
  ])("accepts the subject option %s", (subject) => {
    expect(contactSchema.safeParse(validInput({ subject })).success).toBe(true);
  });

  it("rejects a missing required field", () => {
    expect(contactSchema.safeParse({}).success).toBe(false);
  });

  it("rejects WhatsApp without a country code when provided", () => {
    const result = contactSchema.safeParse(validInput({ whatsapp: "8130833792" }));
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((i) => i.path[0] === "whatsapp")).toBe(true);
    }
  });

  it.each([undefined, null, "", "   "])("keeps empty optional WhatsApp valid across JSON/client-server validation (%s)", (whatsapp) => {
    const clientPayload = contactSchema.parse(validInput({ whatsapp }));
    expect(clientPayload.whatsapp).toBeNull();
    expect(contactSchema.parse(JSON.parse(JSON.stringify(clientPayload)))).toEqual(clientPayload);
  });

  it("accepts omitted WhatsApp as null", () => {
    const parsed = contactSchema.parse(validInput({ whatsapp: "" }));
    expect(parsed.whatsapp).toBeNull();
  });
});

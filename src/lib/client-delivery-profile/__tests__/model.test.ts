import { it, expect } from "vitest";
import {
  clientDeliverySettingsSchema,
  clientDeliveryWriteSchema,
} from "../model";
import { deliveryProfileView } from "../service";
it("normalizes and deduplicates across groups while preserving BCC separation", () => {
  const parsed = clientDeliverySettingsSchema.parse({
    to: [" Client@Example.test "],
    cc: ["client@example.test", "copy@example.test"],
    bcc: ["hidden@example.test", "copy@example.test"],
    message: " Hello ",
  });
  expect(parsed).toEqual({
    to: ["client@example.test"],
    cc: ["copy@example.test"],
    bcc: ["hidden@example.test"],
    message: "Hello",
    attachPptx: true,
  });
});
it("allows an intentional empty profile to stop old recipient suggestions", () => {
  expect(clientDeliverySettingsSchema.parse({ to: [] })).toEqual({
    to: [],
    cc: [],
    bcc: [],
    message: "",
    attachPptx: true,
  });
  expect(
    clientDeliverySettingsSchema.safeParse({
      to: [],
      bcc: ["hidden@example.test"],
    }).success,
  ).toBe(false);
});
it("bounds addresses, total recipients, personal notes and unexpected settings", () => {
  for (const value of [
    { to: ["bad"] },
    { to: ["a@example.test\r\nBcc: hidden@example.test"] },
    {
      to: ["a@example.test"],
      cc: Array.from({ length: 5 }, (_, i) => `copy${i}@example.test`),
    },
    { to: [], message: "x".repeat(2001) },
    { to: [], autoSend: true },
  ])
    expect(clientDeliverySettingsSchema.safeParse(value).success).toBe(false);
});
it("requires the explicit saved version when changing defaults", () => {
  expect(
    clientDeliveryWriteSchema.safeParse({ settings: { to: [] } }).success,
  ).toBe(false);
  expect(
    clientDeliveryWriteSchema.safeParse({
      expectedVersion: "not-a-version",
      settings: { to: [] },
    }).success,
  ).toBe(false);
  expect(
    clientDeliveryWriteSchema.safeParse({
      expectedVersion: null,
      settings: { to: [] },
    }).success,
  ).toBe(true);
});
it("rejects corrupt persisted settings without exposing raw data", () => {
  expect(deliveryProfileView(null)).toBeNull();
  expect(() =>
    deliveryProfileView({
      settingsJson: '{"to":["private-invalid-address"]}',
      version: "test",
      updatedAt: new Date(),
    }),
  ).toThrow("Saved delivery settings need review");
  expect(() =>
    deliveryProfileView({
      settingsJson: "invalid-json",
      version: "test",
      updatedAt: new Date(),
    }),
  ).toThrow("Saved delivery settings need review");
});

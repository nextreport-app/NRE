import { beforeEach, afterEach, it, expect, vi } from "vitest";
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
import { protectCredentials, openCredentials, sourceDto } from "../service";
import type { CrmSource } from "@/generated/prisma/client";
import { config, fields, record } from "./fixture";
import { buildRevenueReport } from "../report";
const credentials = {
  provider: "hubspot" as const,
  token: "PRIVATE_CUSTOMER_TOKEN",
};
beforeEach(() =>
  vi.stubEnv(
    "AUTH_SECRET",
    "test-auth-secret-which-is-longer-than-thirty-two-characters",
  ),
);
afterEach(() => vi.unstubAllEnvs());
it("encrypts credentials with a random nonce and binds ciphertext to owner/client/provider", () => {
  const protectedValue = protectCredentials(credentials, "c", "u");
  expect(protectedValue).not.toContain("PRIVATE_CUSTOMER_TOKEN");
  expect(protectedValue).not.toBe(protectCredentials(credentials, "c", "u"));
  const source = {
    credentials: protectedValue,
    clientId: "c",
    provider: "hubspot",
  } as CrmSource;
  expect(openCredentials(source, "u")).toEqual(credentials);
  expect(() => openCredentials(source, "other")).toThrow("Reconnect");
  expect(() => openCredentials({ ...source, clientId: "other" }, "u")).toThrow(
    "Reconnect",
  );
  expect(() => openCredentials({ ...source, provider: "ghl" }, "u")).toThrow(
    "Reconnect",
  );
});
it("rejects plaintext, tampered and credential-less records without echoing secrets", () => {
  expect(() =>
    openCredentials(
      {
        credentials: "PRIVATE_CUSTOMER_TOKEN",
        clientId: "c",
        provider: "hubspot",
      } as CrmSource,
      "u",
    ),
  ).toThrow("Reconnect");
  const value = protectCredentials(credentials, "c", "u");
  expect(() =>
    openCredentials(
      {
        credentials: value + "bad",
        clientId: "c",
        provider: "hubspot",
      } as CrmSource,
      "u",
    ),
  ).toThrow("Reconnect");
});
it("sanitizes DTOs and hides snapshots when the client currency/account/calendar binding changed", () => {
  const checkedAt = new Date().toISOString(),
    snapshot = {
      ...buildRevenueReport(
        [record],
        config,
        fields,
        {
          provider: "hubspot",
          version: 1,
          currency: "USD",
          timezone: "UTC",
          accountId: "1",
        },
        new Date("2026-12-05"),
      ),
      checkedAt,
    };
  const source = {
    id: "s",
    clientId: "c",
    provider: "hubspot",
    credentials: "ENCRYPTED_NOT_FOR_BROWSER",
    catalogJson: JSON.stringify(fields),
    configJson: JSON.stringify(config),
    version: 1,
    autoSync: false,
    snapshotJson: JSON.stringify(snapshot),
    lastSyncedAt: new Date(),
    lastAttemptAt: new Date(),
    lastError: null,
    leaseUntil: null,
  } as CrmSource;
  const dto = sourceDto(source, {
    currency: "USD",
    timezone: "UTC",
    metaAdAccountId: "act_1",
  });
  expect(dto?.fresh).toBe(true);
  expect(JSON.stringify(dto)).not.toContain("ENCRYPTED_NOT_FOR_BROWSER");
  expect(
    sourceDto(source, {
      currency: "INR",
      timezone: "UTC",
      metaAdAccountId: "act_1",
    })?.snapshot,
  ).toBeNull();
  expect(
    sourceDto(
      { ...source, lastError: "failed" },
      { currency: "USD", timezone: "UTC", metaAdAccountId: "act_1" },
    )?.fresh,
  ).toBe(false);
});

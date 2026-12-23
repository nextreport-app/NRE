import { createRequire } from "node:module";
import { expect, it } from "vitest";
// The Blob SDK pins this transitive package. Exercise its actual parsers after
// the scoped, same-major Zod security override; never read machine credentials.
const config = createRequire(import.meta.url)("@vercel/cli-config");
it("preserves Blob OIDC configuration parsing with the patched Zod dependency", () => {
  expect(config.parseAuthConfig({ token: "audit-only-token" })).toEqual({ token: "audit-only-token" });
  expect(config.parseGlobalConfig({ collectMetrics: false, credStorage: "file" })).toMatchObject({ collectMetrics: false, credStorage: "file" });
});
it("continues rejecting invalid credential-storage settings", () => {
  expect(() => config.parseGlobalConfig({ credStorage: "unsupported" })).toThrow("Invalid value");
  expect(() => config.parseAuthConfig({ token: 123 })).toThrow();
});

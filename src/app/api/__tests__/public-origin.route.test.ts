import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as crm } from "../clients/[id]/crm/route";
import { POST as leads } from "../clients/[id]/meta-leads/route";
import { POST as report } from "../clients/[id]/performance-report/route";
import { POST as investigate, PATCH as review } from "../clients/[id]/investigations/route";
import { POST as experiment, PATCH as editExperiment } from "../performance-experiments/route";
import { POST as share } from "../reports/[id]/share-link/route";
import { POST as plan } from "../social/properties/[id]/content-plan/route";
import { POST as coach, PATCH as editCoach } from "../social/properties/[id]/coach-experiments/route";

vi.mock("@/lib/auth", () => ({ auth: async () => ({ user: { id: "tester" } }) }));
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/subscription-guard", () => ({ requireActiveSubscription: async () => null }));
vi.mock("@/lib/usage-rate-limit", () => ({ enforceWizardLimits: async () => null }));

const site = "https://app.example.test";
const listener = "http://127.0.0.1:3001";
const routes = [
  ["CRM", "POST", crm],
  ["Meta leads", "POST", leads],
  ["performance report", "POST", report],
  ["new investigation", "POST", investigate],
  ["review investigation", "PATCH", review],
  ["new experiment", "POST", experiment],
  ["edit experiment", "PATCH", editExperiment],
  ["report sharing", "POST", share],
  ["social plan", "POST", plan],
  ["new Coach experiment", "POST", coach],
  ["edit Coach experiment", "PATCH", editCoach],
] as const;

beforeEach(() => {
  vi.stubEnv("NEXTAUTH_URL", site);
  vi.stubEnv("AUTH_URL", undefined);
});
afterEach(() => vi.unstubAllEnvs());

describe.each(routes)("%s with a reverse proxy", (_name, method, handle) => {
  function send(origin: string) {
    // Invalid input should reach normal validation only for the public app origin.
    const request = new Request(listener + "/api/test", {
      method,
      headers: { origin, "content-type": "application/json" },
      body: "{}",
    });
    return handle(request, { params: Promise.resolve({ id: "test" }) });
  }

  it("recognizes a browser using the configured public URL", async () => {
    expect((await send(site)).status).toBe(400);
  });

  it("rejects an unrelated site and the internal listener", async () => {
    expect((await send("https://other.example.test")).status).toBe(403);
    expect((await send(listener)).status).toBe(403);
  });
});

import { beforeEach, it, expect, vi } from "vitest";
const m = vi.hoisted(() => ({
  auth: vi.fn(),
  save: vi.fn(),
  done: vi.fn(),
  undo: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ auth: m.auth }));
vi.mock("@/lib/reporting-routines/service", async () => ({
  ...(await vi.importActual<typeof import("@/lib/reporting-routines/service")>(
    "@/lib/reporting-routines/service",
  )),
  saveNamedRoutine: m.save,
  completeNamedRoutine: m.done,
  undoNamedRoutine: m.undo,
}));
import { POST } from "../clients/[id]/reporting-routines/route";
import { ServiceError } from "@/lib/service-error";
const params = { params: Promise.resolve({ id: "client" }) };
const req = (body: unknown, origin?: string) =>
  new Request("https://nextreport.net/api/clients/client/reporting-routines", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(origin ? { origin } : {}),
    },
    body: JSON.stringify(body),
  });
const save = {
  action: "save",
  input: {
    name: "Monthly review",
    settings: {
      expectedCycleToken: null,
      reportPlatform: "META",
      reportType: "MONTHLY",
      cadence: "MONTHLY_FIXED",
      monthDay: 15,
      firstDate: "2026-12-20",
      time: "09:00",
      timezone: "Asia/Kolkata",
    },
  },
};
beforeEach(() => {
  vi.clearAllMocks();
  m.auth.mockResolvedValue({ user: { id: "owner" } });
  m.save.mockResolvedValue({ id: "routine" });
  m.done.mockResolvedValue({ completionId: "event" });
  m.undo.mockResolvedValue({ alreadyUndone: false });
});
it("requires authentication and rejects cross-origin writes before invoking a mutation", async () => {
  m.auth.mockResolvedValue(null);
  expect((await POST(req(save), params)).status).toBe(401);
  m.auth.mockResolvedValue({ user: { id: "owner" } });
  expect((await POST(req(save, "https://foreign.test"), params)).status).toBe(
    403,
  );
  expect(m.save).not.toHaveBeenCalled();
});
it("validates names, workflow availability, date integrity, and unavailable extra email reminders", async () => {
  for (const body of [
    { ...save, input: { ...save.input, name: "  " } },
    {
      ...save,
      input: {
        ...save.input,
        settings: { ...save.input.settings, firstDate: "2026-02-30" },
      },
    },
    {
      ...save,
      input: {
        ...save.input,
        settings: { ...save.input.settings, reportPlatform: "TIKTOK" },
      },
    },
    {
      ...save,
      input: {
        ...save.input,
        settings: { ...save.input.settings, emailEnabled: true },
      },
    },
  ])
    expect((await POST(req(body), params)).status).toBe(400);
  expect(m.save).not.toHaveBeenCalled();
});
it("passes authenticated client ownership and a single target routine to each action", async () => {
  expect((await POST(req(save), params)).status).toBe(200);
  expect(m.save).toHaveBeenCalledWith(
    "client",
    "owner",
    expect.objectContaining({ name: "Monthly review" }),
    undefined,
    undefined,
  );
  expect(
    (
      await POST(
        req({
          action: "done",
          routineId: "routine",
          cycleToken: "cycle",
          sentOn: "2026-12-20",
        }),
        params,
      )
    ).status,
  ).toBe(200);
  expect(m.done).toHaveBeenCalledWith(
    "client",
    "owner",
    "routine",
    "cycle",
    "2026-12-20",
  );
  expect(
    (
      await POST(
        req({ action: "undo", routineId: "routine", completionId: "event" }),
        params,
      )
    ).status,
  ).toBe(200);
  expect(m.undo).toHaveBeenCalledWith("client", "owner", "routine", "event");
  m.done.mockRejectedValue(new ServiceError("Not found", 404));
  expect(
    (
      await POST(
        req({ action: "done", routineId: "foreign", cycleToken: "cycle" }),
        params,
      )
    ).status,
  ).toBe(404);
});

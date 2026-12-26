import { it, expect, beforeAll, afterAll, describe } from "vitest";
import { randomUUID } from "node:crypto";
import { prisma } from "../../prisma";
import { applyReceipt, receiptSchema } from "../../report-delivery/receipts";
import {
  libraryPeriodFilter,
  LIBRARY_REPORT_SELECT,
  libraryReportDto,
} from "../../report-library/model";
import { monthlyOptions, monthlySnapshot } from "../monthly-sources";
import { buildPerformanceReport } from "../model";
import { website, search } from "./fixtures";
import { metaMonthlyShare } from "./monthly-fixture";

const url = process.env.REPORTING_DESK_TEST_DATABASE_URL;
const owner = "test_" + randomUUID(),
  clientId = "client_" + randomUUID(),
  key = "test_" + randomUUID();
const month = "2024-02",
  currentPeriod = { startIso: "2024-02-01", endIso: "2024-02-29" };
let created = false;
describe.skipIf(!url)(
  "private reports and email receipts on isolated PostgreSQL",
  () => {
    beforeAll(async () => {
      if (
        !["localhost", "127.0.0.1"].includes(new URL(url!).hostname) ||
        process.env.DATABASE_URL !== url
      )
        throw Error("Disposable local database required");
      await prisma.user.create({
        data: {
          id: owner,
          email: owner + "@example.test",
          clients: { create: { id: clientId, accountName: "Example" } },
        },
      });
      created = true;
    });
    afterAll(async () => {
      if (created) {
        await prisma.emailDelivery.deleteMany({
          where: { key, userId: owner },
        });
        await prisma.user.delete({ where: { id: owner } });
      }
      await prisma.$disconnect();
    });
    it("groups on the saved reporting month independently of generation time and verifies source changes", async () => {
      for (const platform of ["GA4", "SEARCH_CONSOLE"] as const) {
        const ga = platform === "GA4";
        const data = buildPerformanceReport(
          { ...(ga ? website : search), currentPeriod },
          ga ? "ga4" : "search-console",
          "Example",
          ["overview"],
        );
        await prisma.report.create({
          data: {
            clientId,
            platform,
            reportType: "WEBSITE",
            status: "COMPLETE",
            filePath: "synthetic",
            weekStart: ga ? "02/01/2024" : currentPeriod.startIso,
            weekEnd: ga ? "02/29/2024" : currentPeriod.endIso,
            summaryJson: JSON.stringify(data),
          },
        });
      }
      await prisma.report.create({
        data: {
          clientId,
          platform: "META",
          reportType: "MONTHLY",
          status: "COMPLETE",
          filePath: "synthetic",
          weekStart: currentPeriod.startIso,
          weekEnd: currentPeriod.endIso,
          summaryJson: JSON.stringify(metaMonthlyShare()),
        },
      });
      const result = await monthlyOptions(owner, clientId, month);
      expect(result.options.map((s) => s.platform)).toEqual([
        "META", "GA4", "SEARCH_CONSOLE",
      ]);
      const input = {
        action: "monthly" as const,
        month,
        versions: result.options.map((o) => o.version),
        reviewed: true as const,
        finding: "",
        recommendation: "",
        nextStep: "",
      };
      const { data } = await monthlySnapshot(owner, clientId, input);
      expect(data.sections[0].rows).toContainEqual(["Spend", "$264.82"]);
      await prisma.report.create({
        data: {
          clientId,
          platform: "UNIFIED",
          reportType: "MONTHLY",
          status: "COMPLETE",
          weekStart: currentPeriod.startIso,
          weekEnd: currentPeriod.endIso,
          summaryJson: JSON.stringify(data),
        },
      });
      const rows = await prisma.report.findMany({
        where: { clientId, AND: libraryPeriodFilter(month) },
        select: LIBRARY_REPORT_SELECT,
      });
      expect(rows).toHaveLength(4);
      expect(
        rows.map(libraryReportDto).every((r) => r.shareToken === null),
      ).toBe(true);
      expect(
        await prisma.report.count({
          where: { clientId, AND: libraryPeriodFilter("2024-03") },
        }),
      ).toBe(0);
      await expect(
        monthlySnapshot("wrong", clientId, input),
      ).rejects.toMatchObject({ status: 404 });
      await expect(
        monthlySnapshot(owner, clientId, {
          ...input,
          evidence: ["f".repeat(64)],
        }),
      ).rejects.toMatchObject({ status: 409 });
      await prisma.client.update({
        where: { id: clientId },
        data: { accountName: "Changed owner label" },
      });
      await expect(
        monthlySnapshot(owner, clientId, input),
      ).rejects.toMatchObject({ status: 409 });
      await prisma.client.update({
        where: { id: clientId },
        data: { accountName: "Example" },
      });
      await prisma.report.updateMany({
        where: { clientId, platform: "GA4" },
        data: { filePath: "replaced" },
      });
      await expect(
        monthlySnapshot(owner, clientId, input),
      ).rejects.toMatchObject({ status: 409 });
    });
    it("preserves failure evidence against duplicate, older and late receipts without re-sending", async () => {
      const now = new Date(),
        providerId = randomUUID();
      const archive = await prisma.reportArchive.create({
        data: {
          id: key,
          versionKey: key,
          publicToken: key,
          clientId,
          originalReportId: key,
          reportDigest: "synthetic",
          sourceFilePath: key,
          fileName: "test.pptx",
          reportPlatform: "UNIFIED",
          reportType: "MONTHLY",
          clientName: "Example",
          currency: "USD",
          timezone: "UTC",
          periodLabel: month,
          retentionDays: 7,
          expiresAt: now,
          protectedUntil: now,
        },
      });
      await prisma.emailDelivery.create({
        data: {
          key,
          userId: owner,
          kind: "REPORT_MANUAL",
          providerId,
          status: "ACCEPTED",
          archiveId: archive.id,
          payloadJson: JSON.stringify({
            to: ["first@example.test", "second@example.test"],
          }),
          acceptedAt: now,
        },
      });
      const send = (type: string, recipient = "first") =>
        applyReceipt(
          receiptSchema.parse({
            type,
            created_at: now.toISOString(),
            data: { email_id: providerId, to: [recipient + "@example.test"] },
          }),
        );
      await Promise.all([
        send("email.bounced"),
        send("email.delivered"),
        send("email.bounced"),
        send("email.delivered", "second"),
      ]);
      await send("email.delivery_delayed");
      await send("email.delivered");
      const rows = await prisma.reportDeliveryReceipt.findMany({
        where: { deliveryKey: key },
        orderBy: { recipientSlot: "asc" },
      });
      expect(rows.map((r) => r.state)).toEqual(["Bounced", "Delivered"]);
      expect(
        await prisma.emailDelivery.count({
          where: { userId: owner, status: "ACCEPTED" },
        }),
      ).toBe(1);
    });
  },
);

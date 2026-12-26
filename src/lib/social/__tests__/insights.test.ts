import { describe, it, expect, vi, beforeEach } from "vitest";
import { parseSocialInsight, fetchSocialMetric } from "../insights";
import { socialMetricCatalog } from "../catalog";
import { reportingMidnight } from "../model";
import { ServiceError } from "@/lib/service-error";
import { SocialGraphError } from "../graph";
vi.mock("../graph", async (original) => ({
  ...(await original<typeof import("../graph")>()),
  socialGraph: vi.fn(),
}));
import { socialGraph } from "../graph";
const day = socialMetricCatalog("facebook").find((m) => m.key === "views")!,
  unique = socialMetricCatalog("facebook").find((m) => m.key === "viewers")!,
  period = { start: "2026-11-01", end: "2026-11-02" };
const daily = (values: unknown[]) => ({
  data: [
    {
      name: day.apiMetric,
      period: "day",
      values: values.map((value, i) => ({
        value,
        end_time: new Date(
          reportingMidnight(i === 0 ? "2026-11-02" : "2026-11-03") * 1000,
        ).toISOString(),
      })),
    },
  ],
});
beforeEach(() => {
  vi.mocked(socialGraph).mockReset();
});
describe("native social insights", () => {
  it("uses reporting-day end boundaries including DST and preserves zero", () => {
    const result = parseSocialInsight(daily([0, 20]), day, period);
    expect(result.all).toEqual({
      value: 20,
      series: [
        { date: "2026-11-01", value: 0 },
        { date: "2026-11-02", value: 20 },
      ],
    });
  });
  it("keeps missing days unknown instead of undercounting a range", () => {
    const result = parseSocialInsight(daily([10]), day, period);
    expect(result.all?.value).toBeNull();
    expect(result.all?.series[1].value).toBeNull();
  });
  it("rejects duplicate dates", () => {
    const raw = daily([10]);
    raw.data[0].values.push(raw.data[0].values[0]);
    expect(parseSocialInsight(raw, day, period).all?.reason).toContain(
      "duplicate",
    );
  });
  it("never sums daily unique counts", () => {
    expect(
      parseSocialInsight(
        {
          data: [
            {
              name: unique.apiMetric,
              period: "day",
              values: [{ value: 100 }, { value: 200 }],
            },
          ],
        },
        unique,
        period,
      ).all?.value,
    ).toBeNull();
  });
  it("accepts a native exact-range unique total", () => {
    expect(
      parseSocialInsight(
        {
          data: [
            {
              name: unique.apiMetric,
              period: "total_over_range",
              values: [{ value: 145 }],
            },
          ],
        },
        unique,
        period,
      ).all?.value,
    ).toBe(145);
    expect(
      parseSocialInsight(
        { data: [{ name: "reach", total_value: { value: 80 } }] },
        { ...unique, apiMetric: "reach" },
        period,
      ).all?.value,
    ).toBe(80);
  });
  it("exposes only explicit paid and organic splits", () => {
    const result = parseSocialInsight(
      daily([
        { paid: 10, organic: 20 },
        { paid: 0, organic: 4 },
      ]),
      day,
      period,
    );
    expect(result.paid?.value).toBe(10);
    expect(result.organic?.value).toBe(24);
    expect(result.all?.value).toBe(34);
    expect(
      parseSocialInsight(daily([{ total: 50, paid: 10 }, 100]), day, period)
        .organic,
    ).toBeUndefined();
  });
  it("does not add paid and organic unique viewers to invent combined viewers", () => {
    const result = parseSocialInsight(
      {
        data: [
          {
            name: unique.apiMetric,
            period: "total_over_range",
            values: [{ value: { paid: 10, organic: 20 } }],
          },
        ],
      },
      unique,
      period,
    );
    expect(result.all).toBeUndefined();
    expect(result.organic?.value).toBe(20);
  });
  it("keeps unsupported metrics unavailable but propagates setup, expiry and rate errors", async () => {
    vi.mocked(socialGraph).mockRejectedValueOnce(
      new SocialGraphError("unsupported"),
    );
    expect(
      (await fetchSocialMetric("123", "secret", "facebook", day, period)).all
        ?.value,
    ).toBeNull();
    for (const error of [
      new SocialGraphError("expired"),
      new SocialGraphError("rate"),
      new ServiceError("setup", 503),
    ]) {
      vi.mocked(socialGraph).mockRejectedValueOnce(error);
      await expect(
        fetchSocialMetric("123", "secret", "facebook", day, period),
      ).rejects.toBe(error);
    }
  });
  it("requests exact native range boundaries", async () => {
    vi.mocked(socialGraph).mockResolvedValue({ data: [] });
    await fetchSocialMetric("123", "secret", "facebook", unique, period);
    expect(socialGraph).toHaveBeenCalledWith(
      "123/insights",
      expect.objectContaining({
        period: "total_over_range",
        since: String(reportingMidnight(period.start)),
        until: String(reportingMidnight("2026-11-03")),
      }),
      "secret",
    );
  });
});

it("reads native Instagram likes/comments totals without substituting missing values with zero", async () => {
  for (const key of ["likes", "comments"]) {
    const spec = socialMetricCatalog("instagram").find(
      (metric) => metric.key === key,
    )!;
    vi.mocked(socialGraph).mockResolvedValueOnce({
      data: [{ name: key, total_value: { value: 0 } }],
    });
    expect(
      (
        await fetchSocialMetric(
          "instagram-id",
          "test-token",
          "instagram",
          spec,
          period,
        )
      ).all?.value,
    ).toBe(0);
    vi.mocked(socialGraph).mockResolvedValueOnce({ data: [] });
    expect(
      (
        await fetchSocialMetric(
          "instagram-id",
          "test-token",
          "instagram",
          spec,
          period,
        )
      ).all?.value,
    ).toBeNull();
  }
});

it("keeps the 31st day across DST and only sums complete additive periods", async () => {
  const month = { start: "2026-03-01", end: "2026-03-31" };
  const views = socialMetricCatalog("instagram").find(
    (m) => m.key === "views",
  )!;
  const total = (value: number) => ({
    data: [{ name: views.apiMetric, total_value: { value } }],
  });
  const graph = vi.mocked(socialGraph);
  graph
    .mockReset()
    .mockResolvedValueOnce(total(41))
    .mockResolvedValueOnce(total(3));
  const result = await fetchSocialMetric(
    "123",
    "private",
    "instagram",
    views,
    month,
  );
  expect(result.all?.value).toBe(44);
  expect(
    graph.mock.calls.map((call) => [call[1].since, call[1].until]),
  ).toEqual([
    [reportingMidnight("2026-03-01"), reportingMidnight("2026-03-31")].map(
      String,
    ),
    [reportingMidnight("2026-03-31"), reportingMidnight("2026-04-01")].map(
      String,
    ),
  ]);
  graph
    .mockReset()
    .mockResolvedValueOnce(total(41))
    .mockResolvedValueOnce({ data: [] });
  expect(
    (await fetchSocialMetric("123", "private", "instagram", views, month)).all
      ?.value,
  ).toBeNull();
  graph
    .mockReset()
    .mockResolvedValueOnce({
      data: [
        {
          name: unique.apiMetric,
          period: "total_over_range",
          values: [{ value: 55 }],
        },
      ],
    });
  expect(
    (await fetchSocialMetric("123", "private", "facebook", unique, month)).all
      ?.value,
  ).toBe(55);
  expect(graph).toHaveBeenCalledTimes(1);
});

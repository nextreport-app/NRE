import { describe, it, expect } from "vitest";
import {
  entityStories,
  creativeStories,
  trendStory,
  metricStory,
  type StoryEntity,
} from "../insight-stories";
import { visiblePlatform, visiblePlacement } from "../platforms";
import { buildDrilldownEntity } from "../drilldown";
const entity = (
  id: string,
  results: number | null,
  spend = 100,
  goal = "PURCHASES",
): StoryEntity => ({
  id,
  name: id,
  goal,
  metrics: { spend, results, cpr: results ? spend / results : null },
});
describe("confirmed performance stories", () => {
  it("separates volume, efficiency and return leaders without averaging ratios", () => {
    const a = entity("Volume", 100, 1000),
      b = entity("Efficiency", 20, 100);
    a.metrics.roas = 2;
    a.metrics.purchaseValue = 2000;
    b.metrics.roas = 8;
    b.metrics.purchaseValue = 800;
    const text = entityStories([a, b], "Ad", "USD")[0].text;
    expect(text).toContain(
      "“Volume” has the highest reported count with 100 purchases",
    );
    expect(text).toContain(
      "“Efficiency” has the lowest cost per result at $5.00",
    );
    expect(text).toContain("8× for “Efficiency”");
    expect(text).toContain("$2,000.00");
  });
  it("does not compare different goals or result event definitions", () => {
    expect(
      entityStories(
        [entity("Purchases", 10), entity("Leads", 300, 100, "WEBSITE LEADS")],
        "Campaign",
        "USD",
      ),
    ).toHaveLength(2);
    expect(
      entityStories(
        [
          { ...entity("Web", 10), definition: "pixel_purchase" },
          { ...entity("Omni", 30), definition: "omni_purchase" },
        ],
        "Campaign",
        "USD",
      ),
    ).toHaveLength(2);
  });
  it("reports ties and missing results rather than guessing a winner or turning missing into zero", () => {
    const text = entityStories(
      [entity("A", 20), entity("B", 20), entity("Missing", null)],
      "Ad",
      "USD",
    )[0].text;
    expect(text).toContain("share the highest reported count");
    expect(text).toContain("unavailable for 1 other ad");
    expect(
      entityStories([entity("Missing", null)], "Ad", "USD")[0].text,
    ).toContain("not enough confirmed");
    expect(entityStories([entity("Zero", 0)], "Ad", "USD")[0].text).toContain(
      "No purchases were recorded",
    );
  });
  it("does not crown low-volume cost winners", () => {
    const text = entityStories(
      [entity("One purchase", 1, 1), entity("Established", 50, 1000)],
      "Ad",
      "USD",
    )[0].text;
    expect(text).not.toContain("lowest cost");
  });
  it("keeps only the ad-level creative narrative without duplicate parent summaries", () => {
    const make = (
      id: string,
      count: number,
      spend: number,
      campaignId = "1",
    ) => ({
      campaignId,
      campaignName: "Same campaign name",
      entity: buildDrilldownEntity(
        id,
        "ad",
        {
          ad_id: id,
          adset_id: campaignId + "0",
          ad_name: "Ad " + id,
          adset_name: "Set " + campaignId,
          spend: String(spend),
          impressions: "1000",
          actions: [
            {
              action_type: "offsite_conversion.fb_pixel_purchase",
              value: String(count),
            },
          ],
          action_values: [
            {
              action_type: "offsite_conversion.fb_pixel_purchase",
              value: String(count * 100),
            },
          ],
        },
        undefined,
        {
          id: campaignId + "0",
          optimization_goal: "OFFSITE_CONVERSIONS",
          promoted_object: { pixel_id: "1", custom_event_type: "PURCHASE" },
        },
      ),
    });
    const stories = creativeStories(
      [make("1", 10, 100), make("2", 30, 900), make("3", 20, 100, "2")],
      "USD",
    );
    expect(stories).toHaveLength(1);
    expect(stories[0].title).toBe("Ad · purchases");
    expect(stories[0].text).toContain("30 purchases");
    expect(stories[0].text).toContain("$30.00");
    expect(stories[0].text).not.toContain("40 purchases");
    expect(
      stories.every(
        (story) =>
          !story.title.startsWith("Ad set") &&
          !story.title.startsWith("Campaign"),
      ),
    ).toBe(true);
  });
  it("describes the selected daily metric, handles gaps and does not label high spend as better performance", () => {
    const points = [
      { date: "2026-11-01", values: { spend: 10, cpr: 5 } },
      { date: "2026-11-02", values: { spend: null, cpr: null } },
      { date: "2026-11-03", values: { spend: 100, cpr: 20 } },
    ];
    expect(
      trendStory(
        points,
        { key: "spend", family: "spend", label: "Amount spent", unit: "money" },
        "USD",
      ).text,
    ).toContain("highest reported amount spent: $100.00");
    expect(
      trendStory(
        points,
        {
          key: "cpr",
          family: "cpr",
          label: "Cost per purchase",
          unit: "money",
        },
        "USD",
      ).text,
    ).toContain("lowest positive reported cost per purchase: $5.00");
    expect(
      trendStory(
        points,
        { key: "spend", family: "spend", label: "Amount spent" },
        "USD",
      ).text,
    ).not.toContain("Data is available");
  });
  it("only allows requested platforms and placements", () => {
    expect(
      [
        "facebook",
        "instagram",
        "threads",
        "audience_network",
        "unknown",
        "whatsapp",
      ].filter(visiblePlatform),
    ).toEqual(["facebook", "instagram", "threads", "audience_network"]);
    expect(
      visiblePlacement({
        platform: "facebook",
        placement: "facebook_reels_overlay",
      } as never),
    ).toBe(false);
  });
});

it("describes spend and cost selections without calling high spend better performance", () => {
  const rows = [
    { name: "Facebook", value: 200 },
    { name: "Instagram", value: 100 },
  ];
  expect(
    metricStory(
      rows,
      { key: "spend", family: "spend", label: "Amount spent", unit: "money" },
      "USD",
      "Platform",
    )[0].text,
  ).toContain("highest reported amount spent: $200.00");
  expect(
    metricStory(
      rows,
      { key: "cpc_link", family: "cpc_link", label: "CPC", unit: "money" },
      "USD",
      "Platform",
    )[0].text,
  ).toContain("“Instagram” recorded the lowest positive reported cpc: $100.00");
});

it("ranks reported purchase value even when that item has an unavailable result count", () => {
  const volume = entity("Volume", 100);
  volume.metrics.purchaseValue = 1000;
  const unknown = entity("Value leader", null);
  unknown.metrics.purchaseValue = 9999;
  const text = entityStories([volume, unknown], "Ad", "USD")[0].text;
  expect(text).toContain(
    "“Value leader” has the highest reported purchase conversion value at $9,999.00",
  );
  expect(text).toContain("unavailable for 1 other ad");
});

it("adds only the peak day purchase cost, ROAS and conversion value", () => {
  const metric = {
    key: "results:PURCHASES",
    family: "results",
    label: "Purchases",
    goal: "PURCHASES",
  };
  const points = [
    {
      date: "2026-11-26",
      values: {
        "results:PURCHASES": 20,
        "cpr:PURCHASES": 99,
        "roas:PURCHASES": 1,
        purchase_value: 1980,
      },
    },
    {
      date: "2026-11-27",
      values: {
        "results:PURCHASES": 277,
        "cpr:PURCHASES": 3.41,
        "roas:PURCHASES": 30.77,
        purchase_value: 45296.54,
      },
    },
  ];
  const text = trendStory(points, metric, "USD").text;
  expect(text).toContain(
    "277 purchases at $3.41 cost per purchase, with 30.77× purchase ROAS and $45,296.54 purchase conversion value",
  );
  expect(text).not.toContain("$99");
  expect(text).not.toContain("Data is available");
});
it("omits missing peak day metrics and labels tie context for one day only", () => {
  const metric = {
    key: "results:PURCHASES",
    family: "results",
    label: "Purchases",
    goal: "PURCHASES",
  };
  const points = [
    {
      date: "2026-11-26",
      values: {
        "results:PURCHASES": 20,
        "cpr:PURCHASES": 5,
        "roas:PURCHASES": null,
        purchase_value: null,
      },
    },
    {
      date: "2026-11-27",
      values: {
        "results:PURCHASES": 20,
        "cpr:PURCHASES": 99,
        "roas:PURCHASES": 1,
        purchase_value: 1980,
      },
    },
  ];
  const text = trendStory(points, metric, "USD").text;
  expect(text).toContain(
    "20 purchases each. For Nov 26: $5.00 cost per purchase.",
  );
  expect(text).not.toContain("ROAS");
  expect(text).not.toContain("conversion value");
  expect(text).not.toContain("$99");
});

it('adds campaign spend, impressions and objective-specific cost context for each objective',async()=>{
 const {campaignStories}=await import('../insight-stories');
 const make=(id:string,objective:string,results:number,spend:number,cost:number,impressions:number,costLabel:string)=>{
  const current={spend,results,cpr:cost,impressions,clicks:null,ctr:null,cpc:null};
  return {id,name:id,objective,costLabel,current,previous:current,comparableResults:false,signals:[]};
 };
 const stories=campaignStories([make('Forms','META FORM LEADS',165,1493.25,9.05,20000,'Cost per meta form lead'),make('Traffic','LINK CLICKS',1748,541.88,.31,30000,'Cost per link click')],'USD');
 expect(stories).toHaveLength(2);
 expect(stories[0].text).toContain('Cost per meta form lead was $9.05');
 expect(stories[0].text).toContain('spent $1,493.25 and delivered 20,000 ad impressions');
 expect(stories[1].text).toContain('Cost per link click was $0.31');
 expect(stories[1].text).toContain('spent $541.88 and delivered 30,000 ad impressions');
});

import type { SocialPlatform } from "./model";
export interface SocialMetricSpec {
  key: string;
  label: string;
  definition: string;
  apiMetric: string;
  additive: boolean;
  period: "day" | "total_over_range";
  metricType?: "total_value";
}
export function socialMetricCatalog(
  platform: SocialPlatform,
): SocialMetricSpec[] {
  return platform === "facebook"
    ? [
        {
          key: "views",
          label: "Views",
          definition:
            "Views of Page media reported by Meta. Repeat views may be included.",
          apiMetric: "page_media_view",
          additive: true,
          period: "day",
        },
        {
          key: "viewers",
          label: "Viewers",
          definition:
            "People who viewed Page media across this exact range, if Meta provides a unique range total.",
          apiMetric: "page_total_media_view_unique",
          additive: false,
          period: "total_over_range",
        },
        {
          key: "interactions",
          label: "Post engagements",
          definition:
            "The Page post engagements metric reported by Meta, including supported engagement actions.",
          apiMetric: "page_post_engagements",
          additive: true,
          period: "day",
        },
        {
          key: "actions",
          label: "Page actions",
          definition:
            "Actions on the Page reported by Meta. This is not a lead count.",
          apiMetric: "page_total_actions",
          additive: true,
          period: "day",
        },
        {
          key: "newLikes",
          label: "New Page likes",
          definition:
            "New Page likes across the range. This is separate from follower growth.",
          apiMetric: "page_fan_adds_by_paid_non_paid_unique",
          additive: false,
          period: "total_over_range",
        },
      ]
    : [
        {
          key: "views",
          label: "Views",
          definition:
            "Views reported by Instagram; repeat views may be included.",
          apiMetric: "views",
          additive: true,
          period: "day",
          metricType: "total_value",
        },
        {
          key: "reach",
          label: "Accounts reached",
          definition:
            "Unique accounts reached across this exact range; daily reach is never summed.",
          apiMetric: "reach",
          additive: false,
          period: "day",
          metricType: "total_value",
        },
        {
          key: "interactions",
          label: "Content interactions",
          definition: "Total interactions reported by Instagram.",
          apiMetric: "total_interactions",
          additive: true,
          period: "day",
          metricType: "total_value",
        },
        {
          key: "visits",
          label: "Profile visits",
          definition:
            "Profile views reported by Instagram, when available for this account.",
          apiMetric: "profile_views",
          additive: true,
          period: "day",
          metricType: "total_value",
        },
        {
          key: "linkClicks",
          label: "Profile link taps",
          definition:
            "Taps on links in the Instagram profile reported by Meta; not clicks on caption URLs.",
          apiMetric: "profile_links_taps",
          additive: true,
          period: "day",
          metricType: "total_value",
        },
        ...["likes", "comments"].map((key) => ({
          key,
          label: key === "likes" ? "Likes" : "Comments",
          definition: `${key === "likes" ? "Likes" : "Comments"} reported by Instagram across the selected range.`,
          apiMetric: key,
          additive: true,
          period: "day" as const,
          metricType: "total_value" as const,
        })),
        {
          key: "shares",
          label: "Shares",
          definition: "Shares reported by Instagram across the selected range.",
          apiMetric: "shares",
          additive: true,
          period: "day",
          metricType: "total_value",
        },
        {
          key: "saves",
          label: "Saves",
          definition: "Saves reported by Instagram across the selected range.",
          apiMetric: "saves",
          additive: true,
          period: "day",
          metricType: "total_value",
        },
      ];
}

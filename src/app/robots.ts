import { isPreviewDeployment } from "@/lib/deployment-runtime";
import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/seo";

export default function robots(): MetadataRoute.Robots {
  if (isPreviewDeployment()) return { rules: { userAgent: "*", disallow: "/" } };
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/clients",
        "/compass",
        "/performance",
        "/overview",
        "/websites",
        "/reports",
        "/account",
        "/billing",
        "/support",
        "/admin",
        "/dashboard",
        "/api/",
        "/login",
        "/signup",
        "/r/",
        "/light-preview",
      ],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}

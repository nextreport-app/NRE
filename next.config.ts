import { isPreviewDeployment } from "./src/lib/deployment-runtime";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  trailingSlash: false,
  async redirects() {
    return [
      ...["nextreport.in", "www.nextreport.in", "www.nextreport.net"].map((host) => ({
        source: "/:path*",
        has: [{ type: "host" as const, value: host.replaceAll(".", "\\.") }],
        destination: "https://nextreport.net/:path*",
        permanent: true as const,
      })),
      { source: "/overview", destination: "/performance/meta-ads", permanent: true },
      { source: "/websites", destination: "/performance/google-analytics", permanent: true },
    ];
  },
  async headers() {
    const noIndexPaths = isPreviewDeployment() ? ["/:path*"] : [
      "/compass/:path*", "/login", "/signup", "/forgot-password", "/reset-password",
      "/performance/:path*", "/overview", "/websites", "/reports/:path*", "/api/:path*",
      "/clients/:path*", "/account", "/billing", "/support", "/admin/:path*", "/dashboard",
      "/r/:path*", "/verify-email",
    ];
    return [
      {
        source: "/:path*",
        headers: [
          // Block framing of NextReport while allowing it to embed checkout and videos.
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
      {
        source: "/:path*",
        has: [{ type: "host", value: "nextreport\\.net" }],
        headers: [{ key: "Strict-Transport-Security", value: "max-age=31536000" }],
      },
      ...noIndexPaths.map(source => ({
        source,
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      })),
    ];
  },
  serverExternalPackages: ["@resvg/resvg-wasm"],
  outputFileTracingExcludes: {
    "*": [
      // Hostinger Ubuntu runs glibc; musl sharp libraries are not used.
      "./node_modules/@img/sharp-libvips-linuxmusl-x64/**",
    ],
    // Daily cron only re-dispatches jobs — no PPTX render (saves ~20MB per deployment).
    "/app/api/cron/purge-reports": ["templates/**"],
  },
};

export default nextConfig;

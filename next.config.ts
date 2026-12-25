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
    const privateHeaders = ["/compass/:path*", "/login", "/signup", "/forgot-password", "/reset-password", "/performance/:path*", "/overview", "/websites", "/reports/:path*", "/api/:path*", "/clients/:path*", "/account", "/billing", "/support", "/admin/:path*", "/dashboard", "/r/:path*", "/verify-email"].map(source => ({ source, headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] }));
    return isPreviewDeployment() ? [{ source: "/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] }, ...privateHeaders] : privateHeaders;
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

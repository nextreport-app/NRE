import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ImageResponse } from "next/og";

export const alt = "NextReport — Meta Ads reporting for agencies";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const wordmark = readFileSync(join(process.cwd(), "public/brand/nextreport-wordmark-inverse.png"), "base64");

/** Default Open Graph / Twitter card image for all public pages. */
export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: "64px",
          background: "linear-gradient(135deg, #101217 0%, #1d2028 100%)",
          color: "#ffffff",
          fontFamily: "system-ui, sans-serif",
        }}
      >
        {/* ImageResponse needs an embedded image at build time. */}
        <img src={`data:image/png;base64,${wordmark}`} width={252} height={46} alt="NextReport" />
        <div
          style={{
            marginTop: 24,
            fontSize: 52,
            fontWeight: 800,
            lineHeight: 1.15,
            maxWidth: 900,
          }}
        >
          Branded Meta Ads reports for agencies
        </div>
        <div
          style={{
            marginTop: 28,
            fontSize: 26,
            lineHeight: 1.4,
            color: "#94a3b8",
            maxWidth: 880,
          }}
        >
          Share a PowerPoint, Google Slides presentation or report link.
        </div>
      </div>
    ),
    { ...size },
  );
}

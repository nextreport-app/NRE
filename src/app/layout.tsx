import { CLARITY_BOOT_SCRIPT } from "@/lib/clarity";
import { GTM_CONSENT_BOOT_SCRIPT } from "@/lib/analytics";
import { Geist_Mono, Inter } from "next/font/google";
import "./globals.css";
import "./workspace-report-polish.css";
import "./wizard-blue-studio.css";
import { Providers } from "@/components/providers";
import { SITE_THEME_BOOT_SCRIPT } from "@/lib/site-theme";
import { SiteChromeFooter } from "@/components/site-chrome-footer";
import { GoogleAnalytics } from "@/components/google-analytics";
import { rootMetadataWithVerification } from "@/lib/seo";
import { getVisitorCountryCode } from "@/lib/visitor-geo";

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

export const metadata = rootMetadataWithVerification();

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const initialVisitorCountryCode = await getVisitorCountryCode();

  return (
    <html lang="en" data-site-theme="light" className={`${geistMono.variable} ${inter.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <meta name="theme-color" content="#f8fbff" />
        <script id="nre-clarity-bootstrap" dangerouslySetInnerHTML={{ __html: CLARITY_BOOT_SCRIPT }} />
        <script id="nre-gtm-consent" dangerouslySetInnerHTML={{ __html: GTM_CONSENT_BOOT_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: SITE_THEME_BOOT_SCRIPT }} />
      </head>
      <body className="nre-brand-theme min-h-full flex flex-col bg-navy text-ink-secondary">
        <GoogleAnalytics />
        <Providers initialVisitorCountryCode={initialVisitorCountryCode}>
          {children}
          <SiteChromeFooter />
        </Providers>
      </body>
    </html>
  );
}

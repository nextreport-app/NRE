import type { Metadata } from "next";
import { DeferredReportingNotice } from "@/components/deferred-reporting-notice";
export const metadata: Metadata = { title: "Google reporting — coming soon | NextReport", robots: { index: false, follow: false } };
export default function DeferredGoogleReportingPage() { return <DeferredReportingNotice />; }

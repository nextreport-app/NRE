import { redirect } from "next/navigation";
export const metadata = { robots: { index: false, follow: false } };
/** The main website now supports light mode; retire the fixed-palette mockup. */
export default function LightPreviewPage() { redirect("/"); }

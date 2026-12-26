import { z } from "zod";

// Only public source identifiers belong in a schedule or its immutable run snapshot.
export const monthlySourcesSchema = z
  .object({
    metaAdAccountId: z.string().min(1).max(100).optional(),
    ga4PropertyId: z.string().regex(/^\d+$/).max(80).optional(),
    gscSiteUrl: z.string().trim().min(1).max(2048).optional(),
  })
  .strict()
  .refine(
    (s) => !!(s.ga4PropertyId || s.gscSiteUrl),
    "Select a Google source.",
  );
export type MonthlySources = z.infer<typeof monthlySourcesSchema>;
export type SourceChoices = {
  [K in keyof Required<MonthlySources>]: string | null;
};
export function monthlySourceLabels(s: MonthlySources) {
  return [
    ...(s.metaAdAccountId ? ["Meta Ads"] : []),
    ...(s.ga4PropertyId ? ["Google Analytics 4"] : []),
    ...(s.gscSiteUrl ? ["Search Console"] : []),
  ];
}
export function monthlyKind(s: MonthlySources) {
  if (s.metaAdAccountId || (s.ga4PropertyId && s.gscSiteUrl)) return "unified";
  return s.ga4PropertyId ? "ga4PropertyId" : "gscSiteUrl";
}
export function monthlyTitle(s: MonthlySources) {
  const labels = monthlySourceLabels(s);
  return labels.length > 1 ? "Unified monthly client" : labels[0] + " monthly";
}

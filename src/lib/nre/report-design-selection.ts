import { z } from "zod";
import { ServiceError } from "@/lib/service-error";
export const reportDesignSelectionSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("builtin"), variant: z.enum(["DARK", "LIGHT"]) }).strict(),
  z.object({ kind: z.literal("agency"), id: z.string().min(1).max(120) }).strict(),
]);
export type ReportDesignSelection = z.infer<typeof reportDesignSelectionSchema>;
export function readReportDesignSelection(form: FormData | null): ReportDesignSelection | undefined {
  if (!form?.has("reportDesign")) return undefined;
  try { return reportDesignSelectionSchema.parse(JSON.parse(String(form.get("reportDesign")))); }
  catch { throw new ServiceError("Choose a valid report template in Review & generate.", 400); }
}

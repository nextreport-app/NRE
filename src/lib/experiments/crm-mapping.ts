import { z } from "zod";
const column = z.string().trim().min(1).max(200);
export const crmMappingSchema = z
  .object({
    version: z.literal(1),
    provider: z.enum(["generic", "zoho", "ghl", "hubspot"]),
    unit: z.enum(["lead", "purchase"]),
    columns: z
      .object({
        id: column,
        acquired: column,
        campaign: column,
        stage: column,
        qualified: column.nullable(),
        won: column,
        revenue: column.nullable(),
        currency: column.nullable(),
      })
      .strict(),
    campaignId: z
      .string()
      .regex(
        /^[A-Za-z0-9][A-Za-z0-9:_-]{0,199}$/,
        "Use a stable campaign/source ID, not a name or email.",
      ),
    currency: z.string().regex(/^[A-Z]{3}$/),
    dateFormat: z.enum(["iso", "utc", "dmy", "mdy"]),
    stages: z.record(
      z.string().trim().min(1).max(100),
      z.enum(["other", "qualified", "won"]),
    ),
    revenueAtWon: z.boolean(),
  })
  .strict()
  .superRefine((m, ctx) => {
    const sensitive = new Set([
      "email",
      "emailaddress",
      "firstname",
      "lastname",
      "fullname",
      "leadname",
      "contactname",
      "phone",
      "phonenumber",
      "mobile",
      "mobilenumber",
      "address",
    ]);
    if (
      Object.values(m.columns).some(
        (c) => c && sensitive.has(c.toLowerCase().replace(/[^a-z0-9]/g, "")),
      )
    )
      ctx.addIssue({
        code: "custom",
        message: "Map IDs and lifecycle fields, not contact-detail columns.",
      });
    const selected = Object.values(m.columns).filter((v) => v !== null);
    if (new Set(selected).size !== selected.length)
      ctx.addIssue({
        code: "custom",
        message: "Map each selected column to one field only.",
      });
    if (m.unit === "lead" && !m.columns.qualified)
      ctx.addIssue({
        code: "custom",
        message: "Lead funnels need a first-qualified timestamp column.",
      });
    if (m.columns.revenue && (!m.revenueAtWon || !m.columns.currency))
      ctx.addIssue({
        code: "custom",
        message:
          "Revenue needs a currency column and confirmation that values were recorded at the won milestone.",
      });
    if (!Object.keys(m.stages).length || Object.keys(m.stages).length > 100)
      ctx.addIssue({
        code: "custom",
        message: "Define from 1 to 100 current stage labels.",
      });
  });
export type CrmMapping = z.infer<typeof crmMappingSchema>;
export function sameCrmMapping(a: CrmMapping, b: CrmMapping) {
  const canonical = (m: CrmMapping) =>
    JSON.stringify({
      ...crmMappingSchema.parse(m),
      stages: Object.fromEntries(
        Object.entries(m.stages).sort(([a], [b]) => a.localeCompare(b)),
      ),
    });
  return canonical(a) === canonical(b);
}

export function crmCountUnitMatches(
  mapping: CrmMapping,
  totals: { leads: number | null; qualified: number | null },
) {
  return mapping.unit === "purchase"
    ? totals.leads === null && totals.qualified === null
    : totals.leads !== null && totals.qualified !== null;
}

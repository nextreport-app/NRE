import { z } from "zod";
export const deliveryAddress = z.string().trim().toLowerCase().email().max(254);
type Groups = { to: string[]; cc: string[]; bcc: string[] };
/** Preserve To > CC > BCC precedence without exposing BCC in a visible recipient group. */
export function normalizeRecipientGroups<T extends Groups>(groups: T): T {
  const seen = new Set<string>();
  const unique = (values: string[]) =>
    values.filter((v) => {
      if (seen.has(v)) return false;
      seen.add(v);
      return true;
    });
  return {
    ...groups,
    to: unique(groups.to),
    cc: unique(groups.cc),
    bcc: unique(groups.bcc),
  };
}
export const clientDeliverySettingsSchema = z
  .object({
    to: z.array(deliveryAddress).max(5),
    cc: z.array(deliveryAddress).max(5).default([]),
    bcc: z.array(deliveryAddress).max(5).default([]),
    message: z.string().trim().max(2000).default(""),
    attachPptx: z.boolean().default(true),
  })
  .strict()
  .transform(normalizeRecipientGroups)
  .refine(
    (v) => v.to.length + v.cc.length + v.bcc.length <= 5,
    "Choose up to five recipients across To, CC and BCC.",
  )
  .refine(
    (v) => v.to.length > 0 || v.cc.length + v.bcc.length === 0,
    "Add a To recipient, or clear all recipient fields.",
  );
export type ClientDeliverySettings = z.infer<
  typeof clientDeliverySettingsSchema
>;
export const clientDeliveryWriteSchema = z
  .object({
    expectedVersion: z.string().uuid().nullable(),
    settings: clientDeliverySettingsSchema,
  })
  .strict();
export const emptyDeliverySettings: ClientDeliverySettings = {
  to: [],
  cc: [],
  bcc: [],
  message: "",
  attachPptx: true,
};

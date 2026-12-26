import { z } from "zod";
const id = z.string().trim().min(1).max(160);
const social = { propertyId: id, platform: z.enum(["facebook", "instagram"]) };
export const evidenceInput = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("SOCIAL"),
      ...social,
      mode: z.enum(["all", "paid", "organic"]),
      start: z.iso.date(),
      end: z.iso.date(),
      checkedAt: z.iso.datetime(),
    })
    .strict(),
  z
    .object({
      kind: z.literal("COACH"),
      ...social,
      experimentId: id,
      version: z.number().int().positive(),
    })
    .strict(),
  z
    .object({
      kind: z.literal("COMPASS"),
      days: z.union([z.literal(7), z.literal(30)]),
      finding: id,
      checkedAt: z.iso.datetime(),
    })
    .strict(),
  z.object({ kind: z.literal("CRM"), checkedAt: z.iso.datetime() }).strict(),
]);
export type EvidenceInput = z.infer<typeof evidenceInput>;
export const evidenceNote = z.object({
  title: z.string().min(1).max(80),
  start: z.iso.date(),
  end: z.iso.date(),
  zone: z.string().max(80),
  checkedAt: z.iso.datetime(),
  rows: z
    .array(z.tuple([z.string().max(420), z.string().max(80)]))
    .min(1)
    .max(70),
  recommendation: z
    .string()
    .trim()
    .max(160)
    .refine((value) => !/[\p{Cc}]/u.test(value) && !/\S{55}/.test(value)),
});
export type EvidenceNote = z.infer<typeof evidenceNote>;
export type SavedNote = {
  id: string;
  note: EvidenceNote;
  dueDate: string | null;
  stale: boolean;
};
export function evidenceSections(items: SavedNote[]) {
  return items.map(({ note }, index) => ({
    key: "note" + index,
    title: note.title,
    columns: ["Evidence and observation window", "Measurement"],
    rows: [
      [note.start + " – " + note.end + " · " + note.zone, "Source dates"],
      [note.checkedAt.slice(0, 10) + " UTC", "Checked"],
      ...note.rows,
      ...(note.recommendation ? [[note.recommendation, "Next step"]] : []),
    ],
  }));
}

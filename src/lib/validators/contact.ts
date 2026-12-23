import { z } from "zod";
import { optionalWhatsappNumberSchema } from "@/lib/validators/whatsapp-number";
import { CONTACT_SUBJECTS } from "@/lib/contact-subjects";
export { CONTACT_SUBJECTS } from "@/lib/contact-subjects";

export const contactSchema = z.object({
  name: z.string().trim().min(1, "Enter your name").max(150),
  email: z.string().trim().toLowerCase().email("Enter a valid email").max(254),
  whatsapp: optionalWhatsappNumberSchema,
  subject: z.enum(CONTACT_SUBJECTS, { message: "Choose a subject" }),
  message: z.string().trim().min(1, "Enter a message").max(5000),
});

export type ContactInput = z.infer<typeof contactSchema>;

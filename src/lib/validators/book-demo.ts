import { z } from "zod";
import { optionalWhatsappNumberSchema } from "@/lib/validators/whatsapp-number";

export const BOOK_DEMO_TEAM_SIZES = [
  "Just me",
  "2–5 people",
  "6–15 people",
  "16+ people",
] as const;

export const bookDemoSchema = z.object({
  name: z.string().trim().min(1, "Enter your name").max(150),
  email: z.string().trim().toLowerCase().email("Enter a valid email").max(254),
  whatsapp: optionalWhatsappNumberSchema,
  company: z.string().trim().min(1, "Enter your agency or company name").max(200),
  teamSize: z.enum(BOOK_DEMO_TEAM_SIZES, { message: "Choose a team size" }),
  message: z.string().trim().min(1, "Enter a message").max(5000),
});

export type BookDemoInput = z.infer<typeof bookDemoSchema>;

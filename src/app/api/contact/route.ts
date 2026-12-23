import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { contactSchema } from "@/lib/validators/contact";
import { apiErrorResponse } from "@/lib/api-error";
import { autoReplyFireAndForget, sendInboundEmail } from "@/lib/inbound-notifications";
import { whatsappNotifyLines } from "@/lib/inbound-form-notify";
import { limitPublicForm } from "@/lib/public-form";
import { escapeHtml } from "@/lib/html";

/**
 * /contact form submissions. Deliberately public, same reasoning as
 * api/waitlist/route.ts: most visitors filling this out are anonymous
 * marketing-page traffic, not logged-in accounts, so there's no auth()
 * check here.
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const parsed = contactSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid input" },
      { status: 400 },
    );
  }

  const { name, email, whatsapp, subject, message } = parsed.data;
  const limited = await limitPublicForm(req, email);
  if (limited) return limited;
  const wa = whatsappNotifyLines(whatsapp);

  let dbSaved = false;
  try {
    await prisma.contactMessage.create({ data: { name, email, whatsapp, subject, message } });
    dbSaved = true;
  } catch (err) {
    console.error("[api:contact:submit] DB save failed:", err);
  }

  const teamSubject = `[Contact] ${subject} — ${name}`;
  const teamText = [
    "New message from the NextReport website.",
    "",
    `Name: ${name}`,
    `Email: ${email}`,
    ...wa.textLines,
    `Subject: ${subject}`,
    "",
    message,
  ].join("\n");
  const teamHtml = `<p>New message from the NextReport website.</p>
<ul>
<li><strong>Name:</strong> ${escapeHtml(name)}</li>
<li><strong>Email:</strong> ${escapeHtml(email)}</li>
${wa.htmlItems}
<li><strong>Subject:</strong> ${subject}</li>
</ul>
<p style="white-space:pre-wrap">${escapeHtml(message)}</p>`;

  const emailResult = await sendInboundEmail({
    channel: "contact",
    subject: teamSubject,
    text: teamText,
    html: teamHtml,
    replyTo: email,
  });

  if (!dbSaved && !emailResult.success) {
    return apiErrorResponse(new Error("Could not save or deliver your message."), "contact:submit");
  }

  autoReplyFireAndForget({
    to: email,
    subject: "We received your message — NextReport",
    text: [
      `Hi ${name},`,
      "",
      "Thanks for contacting NextReport. We received your message and will reply within one business day.",
      "",
      `Your message (${subject}):`,
      message,
      "",
      "— NextReport team",
      "hello@nextreport.net",
    ].join("\n"),
    html: `<p>Hi ${escapeHtml(name)},</p>
<p>Thanks for contacting NextReport. We received your message and will reply within one business day.</p>
<p><strong>Your message (${subject}):</strong></p>
<p style="white-space:pre-wrap">${escapeHtml(message)}</p>
<p>— NextReport team<br/>hello@nextreport.net</p>`,
  });

  return NextResponse.json({ ok: true });
}

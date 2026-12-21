import { prisma } from "../prisma";
import { queueEmail } from "../email-delivery";
import { coachEmailIntent } from "./coach-reminders";

export async function queueCoachReminders(now = new Date()) {
  const jobs = await prisma.coachCapture.findMany({
    where: {
      emailEnabled: true,
      dueAt: { lte: now },
      reminderAt: { lte: now },
      experiment: { provider: "social", status: "running" },
    },
    orderBy: [{ reminderAt: "asc" }, { experimentId: "asc" }],
    take: 20,
  });
  let queued = 0;
  for (const job of jobs) {
    const intent = await coachEmailIntent(job.experimentId, now);
    if (intent) {
      const url = `https://nextreport.net${intent.notice.href}`;
      const text = `${intent.notice.title}\n\n${intent.notice.detail}\n\n${url}\n\nManage email reminders in your Content Coach experiment. Nothing is published or reviewed automatically.`;
      await queueEmail({
        key: intent.key,
        kind: "COACH_REMINDER",
        userId: intent.userId,
        payload: {
          to: [intent.to],
          subject: intent.notice.title,
          text,
          html: `<p>${intent.notice.title}</p><p>${intent.notice.detail}</p><p><a href="${url.replaceAll("&", "&amp;")}">Open Content Coach</a></p><p>Manage email reminders in your experiment. Nothing is published or reviewed automatically.</p>`,
        },
      });
      queued++;
    }
    await prisma.coachCapture.updateMany({
      where: { experimentId: job.experimentId, reminderAt: job.reminderAt },
      data: { reminderAt: new Date(now.getTime() + 3600000) },
    });
  }
  return { checked: jobs.length, queued };
}

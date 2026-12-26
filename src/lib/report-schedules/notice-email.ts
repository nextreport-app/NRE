import { scheduleReportLabel } from "./cadence";
import { emailBrandWordmark } from "../brand-email";
import { formatSchedulePeriod, periodForOccurrence, scheduleSettingsSchema } from "./calendar";

export const NO_META_DELIVERY =
  "Meta returned no delivery rows for this report window. Prepare a manual report or review the account/date selection.";

type Notice = {
  clientId: string;
  clientName: string;
  ready: boolean;
  error: string | null;
  settingsJson: string;
  dueAt: Date;
};

function reportPeriod({ settingsJson, dueAt }: Notice) {
  try {
    const settings = scheduleSettingsSchema.parse(JSON.parse(settingsJson).settings);
    const range = formatSchedulePeriod(periodForOccurrence(settings, dueAt));
    return { range, label: settings.monthly ? scheduleReportLabel(settings)+" report" : "" };
  } catch {
    // A malformed schedule can itself be the reason for a failure notice.
    return null;
  }
}

const escapeText = (s: string) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

export function buildScheduleNotice(input: Notice) {
  const { ready, error } = input;
  const client = input.clientName.replace(/[\r\n]+/g, " ").trim();
  const url = `https://nextreport.net/clients/${encodeURIComponent(input.clientId)}/schedules`;
  const details = reportPeriod(input);
  const period = details ? [details.label,details.range].filter(Boolean).join(" · ") : null;
  const noData = error === NO_META_DELIVERY;
  const status = ready ? "Ready for review" : "Needs attention";
  const title = ready ? "Your draft is ready" : noData
    ? "No data for this period" : "We couldn’t prepare your draft";
  const message = ready
    ? "Review the draft and check the recipients. Once you approve it, choose Send to share the report."
    : noData
      ? "Meta returned no results for the selected campaigns. Check the ad account and dates, or create a manual report for a different period."
      : "Open the schedule to see what went wrong and what to check before trying again.";
  const action = ready ? "Review draft" : "Review schedule";
  const note = "No report has been sent to your client.";
  const subject = `${status} — ${details?.label ? details.label+" · " : ""}${client} · NextReport`.slice(0, 160);
  const text = [title, client, period, message, note, action, url].filter(Boolean).join("\n\n");
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;background:#f2f6fc;font-family:Arial,Helvetica,sans-serif;color:#152e50">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all">${title}. ${note}</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#f2f6fc">
<tr><td align="center" style="padding:28px 12px">
<!--[if mso]><table role="presentation" width="560"><tr><td><![endif]-->
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#ffffff" style="max-width:560px;border:1px solid #dbe4f1;border-top:4px solid #2265de;border-radius:16px">
<tr><td style="padding:28px 6% 24px;border-bottom:1px solid #e4ebf6">${emailBrandWordmark()}</td></tr>
<tr><td style="padding:30px 6% 32px;font:16px/24px Arial,Helvetica,sans-serif;color:#425775">
<span style="display:inline-block;border-radius:20px;font:bold 13px/20px Arial,sans-serif;padding:4px 12px;${ready ? "background:#def7ed;color:#07634b" : "background:#fff1d6;color:#874407"}">${status}</span>
<h1 style="margin:15px 0 20px;color:#142c4e;font:bold 27px/34px Arial,sans-serif">${title}</h1>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#f3f7fe" style="border-radius:10px;table-layout:fixed">
<tr><td style="padding:16px 18px;font:15px/23px Arial,sans-serif;color:#486080;overflow-wrap:anywhere;word-break:break-word">
<strong style="font-size:17px;color:#173961">${escapeText(client)}</strong>${period ? `<br>${period}` : ""}
</td></tr></table>
<p style="margin:20px 0 24px">${message}</p>
<table role="presentation" cellspacing="0" cellpadding="0"><tr>
<td bgcolor="#1f5ed4" style="border-radius:8px;mso-padding-alt:14px 22px">
<a href="${url}" style="display:inline-block;padding:14px 22px;font:bold 16px/20px Arial,sans-serif;color:#ffffff;text-decoration:none">${action} &nbsp;→</a>
</td></tr></table>
<p style="margin:18px 0 0;font-size:14px;line-height:21px;color:#536885">${note}</p>
</td></tr></table>
<!--[if mso]></td></tr></table><![endif]-->
<p style="margin:18px 0 0;font:13px/20px Arial,sans-serif;color:#596e89">NextReport &nbsp;·&nbsp; Scheduled reports</p>
</td></tr></table></body></html>`;
  return { subject, text, html };
}

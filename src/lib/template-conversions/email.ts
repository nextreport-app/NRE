import { CONVERSION_ESTIMATE } from "./policy";
export type TemplateSubmissionEmail = {
  id: string;
  email: string;
  name: string;
  requirements: string;
  clientId: string | null;
  clientName?: string | null;
};
const escape = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
export function buildTemplateSubmissionEmail(
  input: TemplateSubmissionEmail,
  audience: "owner" | "team",
) {
  const base = (process.env.NEXTAUTH_URL ?? "https://nextreport.in").replace(
    /\/$/,
    "",
  );
  const owner = audience === "owner";
  const url = owner
    ? `${base}/account?templateRequest=${encodeURIComponent(input.id)}#report-designs`
    : `${base}/admin/templates?request=${encodeURIComponent(input.id)}`;
  const title = owner ? "We received your template" : "New template submission";
  const intro = owner
    ? "Your PowerPoint is with our team. A copy of your uploaded file is attached."
    : "A customer submitted a PowerPoint for conversion. The original file is attached.";
  const action = owner ? "View your submission" : "Review this template";
  const scope = input.clientId
    ? input.clientName?.trim() || "Selected client"
    : "Any of your clients";
  const fields = [
    ...(owner ? [] : [["Submitted by", input.email]]),
    ["Template", input.name],
    ["For", scope],
    ...(input.requirements
      ? [[owner ? "Your notes" : "Customer notes", input.requirements]]
      : []),
  ];
  const next = owner
    ? `What happens next\nWe’ll review your requirements, prepare a working template and check sample reports. We’ll email you when it’s ready to use.\n\n${CONVERSION_ESTIMATE}`
    : "Review the requirements, confirm the turnaround and update the customer’s request. Staff access is required to open the review page.";
  const text = `${title}\n\n${intro}\n\n${fields.map(([label, value]) => `${label}: ${value}`).join("\n")}\n\n${next}\n\n${action}: ${url}`;
  const html = `<!doctype html><html><body style="margin:0;background:#f2f6fc;font-family:Arial,Helvetica,sans-serif;color:#172b46"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:24px 12px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#fff;border:1px solid #cad9eb;border-radius:14px"><tr><td style="padding:28px"><table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 0 24px"><tr><td style="padding-right:10px"><img src="${escape(base)}/logo.png" alt="NextReport logo" width="36" height="40" style="display:block;border:0;width:36px;height:40px"></td><td style="font-size:21px;font-weight:700;color:#172b46">NextReport</td></tr></table><h1 style="margin:0 0 12px;font-size:25px;line-height:1.3;color:#092960">${escape(title)}</h1><p style="margin:0 0 24px;font-size:15px;line-height:1.6">${escape(intro)}</p><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="table-layout:fixed;background:#f5f8fd;border:1px solid #d9e4f1;border-radius:8px">${fields.map(([label, value]) => `<tr><td style="padding:12px 16px;font-size:14px;line-height:1.6;overflow-wrap:anywhere;word-break:break-word"><strong style="display:block;color:#52657d;font-size:12px">${escape(label)}</strong>${escape(value).replace(/\n/g, "<br>")}</td></tr>`).join("")}</table>${owner ? `<h2 style="margin:24px 0 8px;font-size:17px">What happens next</h2><p style="margin:0 0 16px;font-size:15px;line-height:1.6">We’ll review your requirements, prepare a working template and check sample reports. We’ll email you when it’s ready to use.</p><p style="margin:0 0 24px;font-size:14px;line-height:1.6;color:#52657d">${escape(CONVERSION_ESTIMATE)}</p>` : `<p style="margin:20px 0 24px;font-size:15px;line-height:1.6">Review the requirements, confirm the turnaround and update the customer’s request.</p>`}<a href="${escape(url)}" style="display:inline-block;padding:13px 20px;background:#1769d2;border-radius:8px;color:#fff;text-decoration:none;font-size:15px;font-weight:700">${action}</a>${owner ? "" : '<p style="margin:12px 0 0;font-size:12px;color:#52657d">Sign in with your approved staff account.</p>'}<p style="margin:28px 0 0;padding-top:18px;border-top:1px solid #e0e8f2;font-size:12px;color:#52657d">NextReport · Template conversion</p></td></tr></table></td></tr></table></body></html>`;
  return {
    subject: owner
      ? "We received your report template"
      : "New report template for review",
    text,
    html,
  };
}

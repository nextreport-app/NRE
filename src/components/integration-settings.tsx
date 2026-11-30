"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/toast";

export function IntegrationSettings({
  clientId,
  initialUseCustom = true,
  initialSlackWebhookUrl,
  initialAutomationWebhookUrl,
}: {
  clientId?: string;
  initialUseCustom?: boolean;
  initialSlackWebhookUrl: string | null;
  initialAutomationWebhookUrl: string | null;
}) {
  const router = useRouter();
  const [useCustom, setUseCustom] = useState(initialUseCustom);
  const { showToast } = useToast();
  const [slackWebhookUrl, setSlackWebhookUrl] = useState(initialSlackWebhookUrl ?? "");
  const [automationWebhookUrl, setAutomationWebhookUrl] = useState(initialAutomationWebhookUrl ?? "");
  const [savedUrls, setSavedUrls] = useState({ slack: initialSlackWebhookUrl ?? "", automation: initialAutomationWebhookUrl ?? "" });
  const [showUrls, setShowUrls] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
    const res = await fetch(clientId ? `/api/clients/${clientId}/integrations` : "/api/account/integrations", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...(clientId ? {useCustom} : {}),
        slackWebhookUrl: slackWebhookUrl.trim() || null,
        automationWebhookUrl: automationWebhookUrl.trim() || null,
      }),
    });
    const data = await res.json().catch(() => ({}));
    setLoading(false);

    if (!res.ok) {
      const message = data.error || "Something went wrong.";
      setError(message);
      showToast(message, "error");
      return;
    }

    showToast("Integration settings saved.");
    if (clientId && !useCustom) {
      setSlackWebhookUrl("");
      setAutomationWebhookUrl("");
      setSavedUrls({slack:"",automation:""});
    } else {
      setSavedUrls({ slack: slackWebhookUrl.trim(), automation: automationWebhookUrl.trim() });
    }
    router.refresh();
    } catch {
      const message = "Could not save integrations. Check your connection and try again.";
      setError(message);
      showToast(message, "error");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="nre-integration-settings space-y-5 rounded-lg border border-dash-border bg-dash-card p-5">
      <p className="text-[13px] text-dash-ink-secondary">
        When a report is ready, send its summary and link to the Slack channel for this webhook. Send a report.generated event to Zapier/Make; your Zap or scenario controls the next action. Files are not attached.
      </p>

      <p className="text-xs leading-relaxed text-dash-ink-secondary">{clientId ? "These destinations apply only to this client." : "Default destinations for all clients. Set different destinations in each client’s settings."} Drafts awaiting approval do not send notifications. Delivery depends on an active webhook.</p>
      {clientId && <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={useCustom} onChange={event => setUseCustom(event.target.checked)}/>Use separate destinations for this client</label>}
      {clientId && !useCustom && <p className="text-sm text-dash-ink-secondary">Using Account defaults. Enable separate destinations to send elsewhere or turn notifications off for this client.</p>}
      <fieldset disabled={loading || (!!clientId && !useCustom)} hidden={!!clientId && !useCustom} className="min-w-0 space-y-5">
      <button type="button" onClick={() => setShowUrls(value => !value)} aria-pressed={showUrls} className="text-sm font-semibold text-dash-accent underline">{showUrls ? "Hide webhook URLs" : "Show webhook URLs"}</button>
      <div className="nre-integration-channel rounded-xl border border-dash-border p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">Slack notifications</h3><span className={savedUrls.slack && savedUrls.slack === slackWebhookUrl.trim() ? "nre-account-connected" : "text-xs text-dash-ink-secondary"}>{savedUrls.slack !== slackWebhookUrl.trim() ? "Unsaved changes" : savedUrls.slack ? "Configured" : "Not configured"}</span></div>
        <label htmlFor="slack-webhook-url" className="mb-1 block text-sm text-dash-ink-secondary">Slack incoming webhook URL</label>
        <input
          id="slack-webhook-url"
          type={showUrls ? "url" : "password"}
          autoComplete="off"
          aria-describedby="slack-webhook-help"
          value={slackWebhookUrl}
          onChange={(e) => setSlackWebhookUrl(e.target.value)}
          placeholder="https://hooks.slack.com/services/..."
          className="w-full rounded-md border border-dash-border bg-dash-bg px-3 py-2 text-sm text-dash-ink outline-none focus:border-dash-accent"
        />
        <details id="slack-webhook-help" className="mt-2 text-[13px] leading-relaxed text-dash-ink-secondary">
          <summary className="cursor-pointer font-medium text-dash-ink">How to get a Slack webhook</summary>
          <ol className="mt-2 list-decimal space-y-1 pl-5">
            <li>Create an app for your workspace at <a href="https://api.slack.com/apps" target="_blank" rel="noopener noreferrer" className="text-dash-accent hover:underline">Slack Apps ↗</a>, or ask your workspace admin to help.</li>
            <li>Open <strong>Incoming Webhooks</strong>, enable it, then select <strong>Add New Webhook to Workspace</strong>. Choose the channel and allow access.</li>
            <li>Copy the webhook URL, paste it above, and click <strong>Save integrations</strong>. Future report summaries will appear in that channel.</li>
          </ol>
          <a href="https://docs.slack.dev/messaging/sending-messages-using-incoming-webhooks/" target="_blank" rel="noopener noreferrer" className="mt-2 inline-block text-dash-accent hover:underline">Slack setup guide ↗</a>
        </details>
      </div>

      <div className="nre-integration-channel rounded-xl border border-dash-border p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">Zapier / Make automation</h3><span className={savedUrls.automation && savedUrls.automation === automationWebhookUrl.trim() ? "nre-account-connected" : "text-xs text-dash-ink-secondary"}>{savedUrls.automation !== automationWebhookUrl.trim() ? "Unsaved changes" : savedUrls.automation ? "Configured" : "Not configured"}</span></div>
        <label htmlFor="automation-webhook-url" className="mb-1 block text-sm text-dash-ink-secondary">Automation webhook URL (Zapier / Make)</label>
        <input
          id="automation-webhook-url"
          type={showUrls ? "url" : "password"}
          autoComplete="off"
          aria-describedby="automation-webhook-help"
          value={automationWebhookUrl}
          onChange={(e) => setAutomationWebhookUrl(e.target.value)}
          placeholder="https://hooks.zapier.com/hooks/catch/..."
          className="w-full rounded-md border border-dash-border bg-dash-bg px-3 py-2 text-sm text-dash-ink outline-none focus:border-dash-accent"
        />
        <details id="automation-webhook-help" className="mt-2 text-[13px] leading-relaxed text-dash-ink-secondary">
          <summary className="cursor-pointer font-medium text-dash-ink">How to set up Zapier or Make</summary>
          <p className="mt-2 font-semibold text-dash-ink">Zapier</p>
          <ol className="mt-1 list-decimal space-y-1 pl-5">
            <li>Create a Zap. Choose <strong>Webhooks by Zapier</strong> as the trigger app and <strong>Catch Hook</strong> as the event.</li>
            <li>Copy the webhook URL, paste it above, and click <strong>Save integrations</strong>.</li>
            <li>Generate a report in NextReport, then test the trigger in Zapier. Add your action and turn on the Zap.</li>
          </ol>
          <p className="mt-3 font-semibold text-dash-ink">Make</p>
          <ol className="mt-1 list-decimal space-y-1 pl-5">
            <li>Create a scenario. Add <strong>Webhooks → Custom webhook</strong>, create a webhook, and copy its URL.</li>
            <li>Paste it above and click <strong>Save integrations</strong>. In Make, select <strong>Run once</strong>, then generate a report in NextReport to capture a sample.</li>
            <li>Add the next action, save the scenario, and activate it.</li>
          </ol>
          <p className="mt-2">The event includes the client name and report link. Webhook availability may depend on your Zapier or Make plan.</p>
          <a href="https://help.zapier.com/hc/en-us/articles/8496288690317-Trigger-Zaps-from-webhooks" target="_blank" rel="noopener noreferrer" className="mt-2 mr-4 inline-block text-dash-accent hover:underline">Zapier webhook guide ↗</a>
          <a href="https://help.make.com/webhooks" target="_blank" rel="noopener noreferrer" className="mt-2 inline-block text-dash-accent hover:underline">Make webhook guide ↗</a>
        </details>
      </div>

      <p className="text-xs text-dash-ink-secondary">Leave either URL blank to turn that destination off.</p>
      </fieldset>
      {error && <p className="text-sm text-dash-error">{error}</p>}

      <button
        type="submit"
        disabled={loading}
        className="rounded-md nre-account-primary bg-dash-accent px-4 py-2 text-sm font-medium hover:bg-dash-accent-hover disabled:opacity-60"
      >
        {loading ? "Saving…" : "Save integrations"}
      </button>
    </form>
  );
}

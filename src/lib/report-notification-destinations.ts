export type NotificationDestinations = { slackWebhookUrl: string | null; automationWebhookUrl: string | null };
/** Client overrides replace both destinations: blank means off, never another client's fallback. */
export function resolveNotificationDestinations(defaults: NotificationDestinations | null, client?: {
  reportNotificationsOverride?: boolean;
  slackWebhookUrl?: string | null;
  automationWebhookUrl?: string | null;
}): NotificationDestinations | null {
  // Null also suppresses notifications for private drafts awaiting approval.
  if (!defaults) return null;
  return client?.reportNotificationsOverride ? {
    slackWebhookUrl: client.slackWebhookUrl ?? null,
    automationWebhookUrl: client.automationWebhookUrl ?? null,
  } : defaults;
}


import { canonicalTimezone } from "./timezone-equivalence";
import type { CURRENCIES } from "./validators/client";
type Defaults = { currency: (typeof CURRENCIES)[number]; timezone: string; timezones: string[] };
const choices: Record<string, [Defaults["currency"], ...string[]]> = {
  IN: ["INR", "Asia/Kolkata"], US: ["USD", "America/New_York", "America/Chicago", "America/Denver", "America/Los_Angeles", "America/Phoenix", "America/Anchorage", "Pacific/Honolulu", "America/Detroit"],
  CA: ["CAD", "America/Toronto", "America/Edmonton", "America/Vancouver", "America/Halifax", "America/Winnipeg", "America/St_Johns"],
  GB: ["GBP", "Europe/London"], AU: ["AUD", "Australia/Sydney", "Australia/Melbourne", "Australia/Perth", "Australia/Brisbane", "Australia/Adelaide", "Australia/Darwin", "Australia/Hobart"],
  NZ: ["NZD", "Pacific/Auckland"], AE: ["AED", "Asia/Dubai"], SG: ["SGD", "Asia/Singapore"], MY: ["MYR", "Asia/Kuala_Lumpur"], PH: ["PHP", "Asia/Manila"],
  DE: ["EUR", "Europe/Berlin"], FR: ["EUR", "Europe/Paris"], ES: ["EUR", "Europe/Madrid", "Atlantic/Canary"], IT: ["EUR", "Europe/Rome"], IE: ["EUR", "Europe/Dublin"], PT: ["EUR", "Europe/Lisbon", "Atlantic/Azores"], NL: ["EUR", "Europe/Amsterdam"], BE: ["EUR", "Europe/Brussels"], AT: ["EUR", "Europe/Vienna"], FI: ["EUR", "Europe/Helsinki"], GR: ["EUR", "Europe/Athens"], EE: ["EUR", "Europe/Tallinn"], LV: ["EUR", "Europe/Riga"], LT: ["EUR", "Europe/Vilnius"], SK: ["EUR", "Europe/Bratislava"], SI: ["EUR", "Europe/Ljubljana"], HR: ["EUR", "Europe/Zagreb"], CY: ["EUR", "Asia/Nicosia"], MT: ["EUR", "Europe/Malta"], LU: ["EUR", "Europe/Luxembourg"],
};
/** Location is a convenience default, never a change to an existing client's account settings. */
export function clientLocaleDefaults(country?: string | null, browserTimezone?: string): Defaults {
  const [currency, ...timezones] = choices[country?.trim().toUpperCase() ?? ""] ?? ["USD", "UTC"];
  const canonical = browserTimezone ? canonicalTimezone(browserTimezone) : null;
  const timezone = (canonical && timezones.find(zone => canonicalTimezone(zone) === canonical)) || timezones[0];
  return { currency, timezone, timezones };
}

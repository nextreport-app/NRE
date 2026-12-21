import { z } from "zod";
import { localDate, localTimeToUtc } from "../report-schedules/calendar";
export const compassScheduleSchema = z.object({
  enabled: z.boolean(), days: z.union([z.literal(7),z.literal(30)]),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  timezone: z.string().min(1).max(100).refine(value => {try {new Intl.DateTimeFormat("en",{timeZone:value});return true;}catch{return false;}},"Choose a valid timezone."),
}).strict();
export type CompassScheduleSettings = z.infer<typeof compassScheduleSchema>;
export function nextCompassAt(settings: Pick<CompassScheduleSettings,"time"|"timezone">, now: Date) {
  const day = localDate(now,settings.timezone);
  const today = localTimeToUtc(day,settings.time,settings.timezone);
  if(today > now) return today;
  const tomorrow = new Date(Date.parse(day+"T12:00Z")+86400000).toISOString().slice(0,10);
  return localTimeToUtc(tomorrow,settings.time,settings.timezone);
}
export function compassDeliveryKey(clientId:string,day:string){return `compass:${clientId}:${day}`;}

import { expect, it } from "vitest";
import { clientLocaleDefaults } from "../client-locale-defaults";
import { clientSchema, SELECTABLE_CURRENCIES } from "../validators/client";
it.each([["US","USD","America/New_York"],["IN","INR","Asia/Kolkata"],["CA","CAD","America/Toronto"],["GB","GBP","Europe/London"],["AU","AUD","Australia/Sydney"],["DE","EUR","Europe/Berlin"],["AE","AED","Asia/Dubai"],["MY","MYR","Asia/Kuala_Lumpur"],["SG","SGD","Asia/Singapore"],["PH","PHP","Asia/Manila"],["NZ","NZD","Pacific/Auckland"]])("suggests valid defaults for %s", (country,currency,timezone) => {
 const value=clientLocaleDefaults(country);
 expect(value).toMatchObject({currency,timezone});expect(SELECTABLE_CURRENCIES).toContain(value.currency);
 expect(clientSchema.safeParse({accountName:"Client",currency:value.currency,timezone:value.timezone,template:"DARK"}).success).toBe(true);
});
it("uses a matching browser zone in multi-zone countries, without letting an unrelated zone override IP country",()=>{
 expect(clientLocaleDefaults("US","America/Los_Angeles").timezone).toBe("America/Los_Angeles");
 expect(clientLocaleDefaults("US","Asia/Kolkata").timezone).toBe("America/New_York");
 expect(clientLocaleDefaults("IN","America/New_York").currency).toBe("INR");
});
it("uses neutral defaults when location is unknown instead of assuming India",()=>{
 expect(clientLocaleDefaults(null)).toMatchObject({currency:"USD",timezone:"UTC"});
});

it("recognizes browser IANA aliases without accepting an unrelated country timezone",()=>{expect(clientLocaleDefaults(" US ","US/Pacific").timezone).toBe("America/Los_Angeles");expect(clientLocaleDefaults("CA","Canada/Pacific").timezone).toBe("America/Vancouver");expect(clientLocaleDefaults("US","Europe/London").timezone).toBe("America/New_York");});

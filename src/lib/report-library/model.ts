import type { ReportType } from "@/generated/prisma/client";

export const LIBRARY_REPORT_TYPES = [
  "WEEKLY",
  "MONTHLY",
  "DAILY",
  "COMPARISON",
  "DAY_BREAKDOWN",
  "HISTORICAL",
  "CREATIVE",
  "BREAKDOWN",
  "WEBSITE",
  "QUARTER",
  "YTD",
] as const satisfies readonly ReportType[];

export const LIBRARY_SOURCES = ["META","GA4","SEARCH_CONSOLE","UNIFIED","GOOGLE","TIKTOK"] as const;
export const sourceNames = {META:"Meta Ads",GA4:"GA4",SEARCH_CONSOLE:"Search Console",UNIFIED:"Unified monthly report",GOOGLE:"Google Ads",TIKTOK:"TikTok Ads"};
/** End month is distinct from creation time. Match both legacy US and ISO dates
 * in the database before grouping clients or advancing the cursor. */
export function libraryPeriodFilter(month?:string) {
  if (!month || !/^20\d\d-(0[1-9]|1[0-2])$/.test(month)) return [];
  const [year,mm] = month.split("-");
  return [{OR:[
    {weekEnd:{startsWith:month+"-"}},
    {weekEnd:{startsWith:mm+"/",endsWith:"/"+year}},
    ...(mm.startsWith("0") ? [{weekEnd:{startsWith:mm.slice(1)+"/",endsWith:"/"+year}}] : []),
  ]}];
}
export const LIBRARY_REPORT_SELECT = {preservedCopies:{where:{sentAt:{not:null}},orderBy:{sentAt:"desc"},take:1,select:{sentAt:true,revokedAt:true,expiresAt:true}},id:true,displayName:true,reportType:true,createdAt:true,weekStart:true,weekEnd:true,requiresApproval:true,approvedAt:true,filePath:true,shareToken:true,slidesUrl:true,platform:true,client:{select:{id:true,accountName:true,timezone:true}}} as const;
export type StoredLibraryReport={preservedCopies?:{sentAt:Date|null;revokedAt:Date|null;expiresAt:Date}[];id:string;displayName:string|null;reportType:ReportType;createdAt:Date;weekStart:string|null;weekEnd:string|null;requiresApproval:boolean;approvedAt:Date|null;filePath:string|null;shareToken:string|null;slidesUrl:string|null;platform?:string;client:{id:string;accountName:string;timezone:string}};
export type LibraryReport=Omit<StoredLibraryReport,"createdAt"|"approvedAt"|"filePath"|"preservedCopies">&{lastSent?:string;lastLink?:"revoked"|"expired"|"active";createdAt:string;approvedAt:string|null;hasFile:boolean};
export type LibraryFilters={period?:string;source?:string;q?:string;type?:string;from?:string;to?:string};
export function libraryReportDto(row:StoredLibraryReport):LibraryReport{
 const last=row.preservedCopies?.[0];
 return {...(last?.sentAt?{lastSent:last.sentAt.toISOString(),lastLink:last.revokedAt?"revoked" as const:last.expiresAt<=new Date()?"expired" as const:"active" as const}:{}),id:row.id,displayName:row.displayName,reportType:row.reportType,createdAt:row.createdAt.toISOString(),weekStart:row.weekStart,weekEnd:row.weekEnd,requiresApproval:row.requiresApproval,approvedAt:row.approvedAt?.toISOString()??null,hasFile:!!row.filePath,shareToken:row.requiresApproval&&!row.approvedAt?null:row.shareToken,slidesUrl:row.slidesUrl,platform:row.platform,client:{id:row.client.id,accountName:row.client.accountName,timezone:row.client.timezone}};
}

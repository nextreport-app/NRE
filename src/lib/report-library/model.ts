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

export const LIBRARY_REPORT_SELECT = {id:true,displayName:true,reportType:true,createdAt:true,weekStart:true,weekEnd:true,requiresApproval:true,approvedAt:true,filePath:true,shareToken:true,slidesUrl:true,platform:true,client:{select:{id:true,accountName:true,timezone:true}}} as const;
export type StoredLibraryReport={id:string;displayName:string|null;reportType:ReportType;createdAt:Date;weekStart:string|null;weekEnd:string|null;requiresApproval:boolean;approvedAt:Date|null;filePath:string|null;shareToken:string|null;slidesUrl:string|null;platform?:string;client:{id:string;accountName:string;timezone:string}};
export type LibraryReport=Omit<StoredLibraryReport,"createdAt"|"approvedAt"|"filePath">&{createdAt:string;approvedAt:string|null;hasFile:boolean};
export type LibraryFilters={q?:string;type?:string;from?:string;to?:string};
export function libraryReportDto(row:StoredLibraryReport):LibraryReport{
 return {id:row.id,displayName:row.displayName,reportType:row.reportType,createdAt:row.createdAt.toISOString(),weekStart:row.weekStart,weekEnd:row.weekEnd,requiresApproval:row.requiresApproval,approvedAt:row.approvedAt?.toISOString()??null,hasFile:!!row.filePath,shareToken:row.requiresApproval&&!row.approvedAt?null:row.shareToken,slidesUrl:row.slidesUrl,platform:row.platform,client:{id:row.client.id,accountName:row.client.accountName,timezone:row.client.timezone}};
}

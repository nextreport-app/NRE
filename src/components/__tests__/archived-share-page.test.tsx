import { beforeEach, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
const m=vi.hoisted(()=>({archive:vi.fn(),view:vi.fn()}));
vi.mock("@/lib/report-archives/service",()=>({activeArchiveByToken:m.archive}));
vi.mock("next/navigation",()=>({notFound:()=>{throw Error("NOT_FOUND")}}));
vi.mock("../archived-report-view",()=>({ArchivedReportView:(props:unknown)=>{m.view(props);return <div>Client report</div>}}));
import Page from "@/app/r/a/[token]/page";
beforeEach(()=>{vi.clearAllMocks();m.archive.mockResolvedValue({summaryJson:"{}",currency:"USD",timezone:"UTC",expiresAt:new Date("2026-12-28")});});
it("opens the frozen report without an internal preservation banner or duplicate download",async()=>{
 const html=renderToStaticMarkup(await Page({params:Promise.resolve({token:"frozen-token"})}));
 expect(html).toContain("Client report");expect(html).not.toContain("preserved");expect(html).not.toContain("2026-12-28");
 expect(m.view).toHaveBeenCalledWith(expect.objectContaining({shareToken:"a/frozen-token"}));
});
it("still rejects expired or unavailable copies",async()=>{m.archive.mockResolvedValue(null);await expect(Page({params:Promise.resolve({token:"expired"})})).rejects.toThrow("NOT_FOUND");expect(m.view).not.toHaveBeenCalled();});

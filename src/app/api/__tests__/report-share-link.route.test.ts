import { beforeEach, describe, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({
  auth: vi.fn(), report: {findFirst:vi.fn(), update:vi.fn()},
  reportArchive: {findMany:vi.fn(),updateMany:vi.fn()},
  scheduledReportRun:{update:vi.fn()}, $queryRaw:vi.fn(),
}));
vi.mock("@/lib/auth", () => ({auth:m.auth}));
vi.mock("@/lib/prisma", () => ({prisma:{...m,$transaction:(fn:(tx:typeof m)=>unknown)=>fn(m)}}));
import { GET, POST } from "../reports/[id]/share-link/route";
const params = {params:Promise.resolve({id:"report"})};
const request = (action:string, origin="https://nextreport.net") => new Request("https://nextreport.net/api/reports/report/share-link",{
  method:"POST", headers:{"Content-Type":"application/json",origin}, body:JSON.stringify({action}),
});
const owner = {clientId:"mine", shareToken:"original", requiresApproval:false};
beforeEach(() => {
  vi.clearAllMocks();
  m.auth.mockResolvedValue({user:{id:"owner"}});
  m.report.findFirst.mockResolvedValue(owner);
  m.reportArchive.findMany.mockResolvedValue([]);
});
describe("report link access", () => {
  it("requires authentication on both actions", async () => {
    m.auth.mockResolvedValue(null);
    expect((await POST(request("reset"),params)).status).toBe(401);
    expect((await GET(request("read"),params)).status).toBe(401);
  });
  it("rejects foreign origins and unknown actions",async()=>{
    expect((await POST(request("disable","https://other.test"),params)).status).toBe(403);
    expect((await POST(request("delete"),params)).status).toBe(400);
    expect(m.report.update).not.toHaveBeenCalled();
  });
  it("disables just the selected original under an owner lock",async()=>{
    expect((await POST(request("disable"),params)).status).toBe(200);
    expect(m.report.findFirst).toHaveBeenCalledWith(expect.objectContaining({where:{id:"report",status:"COMPLETE",client:{userId:"owner"}}}));
    expect(m.report.update).toHaveBeenCalledWith({where:{id:"report"},data:{shareToken:null}});
    expect(m.reportArchive.updateMany).not.toHaveBeenCalled();
  });
  it("disables saved and reserved copies of only this client report", async()=>{
    expect((await POST(request("disableAll"),params)).status).toBe(200);
    expect(m.reportArchive.updateMany).toHaveBeenCalledWith({where:{originalReportId:"report",clientId:"mine",revokedAt:null},data:{revokedAt:expect.any(Date)}});
  });
  it("explicitly creates a fresh link",async()=>{
    expect((await (await POST(request("reset"),params)).json()).shareToken).toMatch(/^[a-zA-Z0-9]{12}$/);
  });
  it("does not read or change another user's report",async()=>{
    m.report.findFirst.mockResolvedValue(null);
    expect((await POST(request("disableAll"),params)).status).toBe(404);
    expect((await GET(request("read"),params)).status).toBe(404);
    expect(m.reportArchive.findMany).not.toHaveBeenCalled();
    expect(m.reportArchive.updateMany).not.toHaveBeenCalled();
    expect(m.report.update).not.toHaveBeenCalled();
  });
  it("keeps an unapproved scheduled token hidden and prevents enabling it",async()=>{
    m.report.findFirst.mockResolvedValue({...owner,requiresApproval:true,approvedAt:null});
    const result=await GET(request("read"),params);
    expect(result.headers.get("cache-control")).toContain("no-store");
    expect(await result.json()).toEqual({pending:true,shareToken:null,copies:[]});
    expect((await POST(request("reset"),params)).status).toBe(409);
  });
  it("requires another approval when changing a reviewed link",async()=>{
    m.report.findFirst.mockResolvedValue({...owner,requiresApproval:true,approvedAt:new Date(),scheduleRun:{id:"run",status:"APPROVED"}});
    expect((await POST(request("disableAll"),params)).status).toBe(200);
    expect(m.scheduledReportRun.update).toHaveBeenCalledWith({where:{id:"run"},data:{status:"READY",approvedAt:null,approvalDigest:null}});
  });
});

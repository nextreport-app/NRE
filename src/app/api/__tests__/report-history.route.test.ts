import{beforeEach,expect,it,vi}from"vitest";
const m=vi.hoisted(()=>({auth:vi.fn(),client:vi.fn(),reports:vi.fn(),limit:vi.fn()}));
vi.mock("@/lib/auth",()=>({auth:m.auth}));vi.mock("@/lib/prisma",()=>({prisma:{client:{findFirst:m.client},report:{findMany:m.reports}}}));vi.mock("@/lib/usage-rate-limit",()=>({enforceRateLimit:m.limit}));
import{GET}from"../clients/[id]/report-history/route";
const params={params:Promise.resolve({id:"client"})};
const request=(query="")=>new Request(`https://nextreport.net/api/clients/client/report-history?before=2026-12-22T12%3A00%3A00.000Z&beforeId=latest${query}`);
const record=(i:number)=>({id:`report-${i}`,displayName:"Weekly",reportType:"WEEKLY",createdAt:new Date("2026-12-21T12:00Z"),weekStart:null,weekEnd:null,requiresApproval:false,approvedAt:null,filePath:"PRIVATE_STORAGE_PATH",shareToken:`token-${i}`,slidesUrl:null,platform:"META",client:{id:"client",accountName:"Business",timezone:"UTC",userId:"PRIVATE_OWNER"}});
beforeEach(()=>{vi.clearAllMocks();m.auth.mockResolvedValue({user:{id:"owner"}});m.client.mockResolvedValue({id:"client"});m.reports.mockResolvedValue([record(1)]);m.limit.mockResolvedValue(null);});
it("checks authentication and ownership before report reads",async()=>{
 m.auth.mockResolvedValue(null);expect((await GET(request(),params)).status).toBe(401);expect(m.client).not.toHaveBeenCalled();
 m.auth.mockResolvedValue({user:{id:"owner"}});m.client.mockResolvedValue(null);expect((await GET(request(),params)).status).toBe(404);expect(m.reports).not.toHaveBeenCalled();expect(m.client).toHaveBeenCalledWith({where:{id:"client",userId:"owner"},select:{id:true}});
});
it("returns bounded history pages, stable cursor ordering and no private storage paths",async()=>{
 m.reports.mockResolvedValue(Array.from({length:21},(_,i)=>record(i)));
 const response=await GET(request(),params),body=await response.json();expect(body.reports).toHaveLength(20);expect(body.nextCursor).toEqual({id:"report-19",createdAt:"2026-12-21T12:00:00.000Z"});expect(body.reports[0].hasFile).toBe(true);expect(JSON.stringify(body)).not.toContain("PRIVATE_");expect(response.headers.get("cache-control")).toBe("private, no-store");
 const query=m.reports.mock.calls[0][0];expect(query.take).toBe(21);expect(query.orderBy).toEqual([{createdAt:"desc"},{id:"desc"}]);expect(query.where.clientId).toBe("client");expect(query.where.client).toEqual({userId:"owner"});expect(query.where.AND[0]).toEqual({OR:[{requiresApproval:false},{approvedAt:{not:null}}]});expect(query.where.AND[1]).toEqual({OR:[{createdAt:{lt:new Date("2026-12-22T12:00Z")}},{createdAt:new Date("2026-12-22T12:00Z"),id:{lt:"latest"}}]});
});
it("retains search/type/date filters and ends history cleanly",async()=>{
 const response=await GET(request("&q=Business&type=DAILY&from=2026-12-01&to=2026-12-22"),params),body=await response.json();expect(body.nextCursor).toBeNull();expect(m.reports.mock.calls[0][0].where).toMatchObject({reportType:{in:["DAILY","DAY_BREAKDOWN"]},createdAt:{gte:new Date("2026-12-01T00:00Z"),lte:new Date("2026-12-22T23:59:59.999Z")},OR:[{displayName:{contains:"Business",mode:"insensitive"}},{client:{accountName:{contains:"Business",mode:"insensitive"}}}]});
});
it("rejects malformed cursors/filters and rate-limits repeated reads",async()=>{
 for(const req of[new Request("https://nextreport.net/api/clients/client/report-history"),request("&type=UNKNOWN"),request("&q="+"x".repeat(101))])expect((await GET(req,params)).status).toBe(400);
 expect(m.reports).not.toHaveBeenCalled();m.limit.mockResolvedValue(new Response(null,{status:429}));expect((await GET(request(),params)).status).toBe(429);expect(m.reports).not.toHaveBeenCalled();
});
it("redacts any unexpectedly unapproved share token",async()=>{m.reports.mockResolvedValue([{...record(1),requiresApproval:true,approvedAt:null,shareToken:"PRIVATE_DRAFT_TOKEN"}]);const body=await(await GET(request(),params)).json();expect(body.reports[0].shareToken).toBeNull();});

it("keeps the Website & search type when expanding a filtered Library group", async () => {
  m.reports.mockResolvedValue([{ ...record(1), reportType: "WEBSITE", platform: "GA4" }]);
  const response = await GET(request("&type=WEBSITE"), params);
  expect(response.status).toBe(200);
  expect(m.reports.mock.calls[0][0].where).toMatchObject({
    clientId: "client", client: { userId: "owner" }, status: "COMPLETE", reportType: "WEBSITE",
  });
  expect((await response.json()).reports).toMatchObject([{ reportType: "WEBSITE" }]);
});

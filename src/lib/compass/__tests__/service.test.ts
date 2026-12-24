import{beforeEach,expect,it,vi}from"vitest";
const m=vi.hoisted(()=>({client:vi.fn(),user:vi.fn(),resolve:vi.fn(),web:vi.fn(),search:vi.fn(),memory:vi.fn(),meta:vi.fn(),metaFresh:vi.fn(),webParse:vi.fn(),webFresh:vi.fn(),gscParse:vi.fn(),crm:vi.fn()}));
vi.mock("../../prisma",()=>({prisma:{client:{findFirst:m.client},user:{findUnique:m.user},websiteDashboardSnapshot:{findMany:m.web},searchConsoleSnapshot:{findMany:m.search},performanceInvestigation:{findMany:m.memory},crmSource:{findUnique:m.crm}}}));
vi.mock("../../client-provider-connections",()=>({resolveClientUser:m.resolve}));
vi.mock("../../performance-monitor/facts",()=>({readPerformanceSnapshot:m.meta,isPerformanceFresh:m.metaFresh}));
vi.mock("../../website-dashboard/model", async (importOriginal) => ({ ...await importOriginal<typeof import("../../website-dashboard/model")>(), parseWebsiteSnapshot:m.webParse, websiteSnapshotFresh:m.webFresh }));
vi.mock("../../website-dashboard/service",()=>({websiteConnectionKey:(v:string)=>`web-key:${v}`}));
vi.mock("../../search-console/service",()=>({gscConnectionKey:(v:string)=>`gsc-key:${v}`}));
vi.mock("../../search-console/model", async (importOriginal) => ({ ...await importOriginal<typeof import("../../search-console/model")>(), parseGscSnapshot:m.gscParse }));
import{loadCompassContext}from"../service";
const now=new Date("2026-12-21T12:00Z");
const client={id:"client",userId:"owner",accountName:"Business",currency:"USD",timezone:"UTC",metaAdAccountId:"act_123",performanceMonitorEnabled:true,performanceWindowDays:7,performanceCustomStart:null,performanceMonitorSnapshot:"PRIVATE_SNAPSHOT",ga4PropertyId:"property",gscSiteUrl:"sc-domain:example.test"};
beforeEach(()=>{vi.clearAllMocks();m.client.mockResolvedValue(client);m.crm.mockResolvedValue(null);m.user.mockResolvedValue({});m.resolve.mockResolvedValue({metaAdsEnabled:true,metaAccessToken:"META_SECRET",ga4Enabled:true,ga4RefreshToken:"GA4_SECRET",gscEnabled:true,gscRefreshToken:"GSC_SECRET"});m.meta.mockReturnValue(null);m.web.mockResolvedValue([]);m.search.mockResolvedValue([]);m.memory.mockResolvedValue([]);m.webFresh.mockReturnValue(true);m.metaFresh.mockReturnValue(true);});
it("checks ownership before loading grants or source data",async()=>{
 m.client.mockResolvedValue(null);await expect(loadCompassContext("other","client",7,now)).rejects.toThrow("Client not found");
 expect(m.client).toHaveBeenCalledWith({where:{id:"client",userId:"other"}});expect(m.user).not.toHaveBeenCalled();expect(m.resolve).not.toHaveBeenCalled();expect(m.crm).not.toHaveBeenCalled();expect(m.web).not.toHaveBeenCalled();
});
it("binds analytics reads to current grants and source IDs and exposes no credentials",async()=>{
 const data=await loadCompassContext("owner","client",7,now);
 expect(m.web).toHaveBeenCalledWith(expect.objectContaining({where:{clientId:"client",days:{in:[7,0]},propertyId:"property",connectionKey:"web-key:GA4_SECRET"}}));
 expect(m.search).toHaveBeenCalledWith(expect.objectContaining({where:{clientId:"client",siteUrl:"sc-domain:example.test",connectionKey:"gsc-key:GSC_SECRET",OR:[{days:7,rangeKey:"7"},{days:0,rangeKey:"2026-12-12:2026-12-18"}]}}));
 expect(JSON.stringify(data)).not.toMatch(/SECRET|PRIVATE_SNAPSHOT|RefreshToken|AccessToken/);
 expect(m.crm).toHaveBeenCalledWith({where:{clientId:"client"},select:{provider:true,version:true,configJson:true,snapshotJson:true,lastError:true}});
});
it("does not load disconnected snapshots and withholds mismatched or partial Meta data",async()=>{
 m.resolve.mockResolvedValue({});let data=await loadCompassContext("owner","client",7,now);expect(data.sources.every(s=>s.status==="missing")).toBe(true);expect(m.web).not.toHaveBeenCalled();expect(m.search).not.toHaveBeenCalled();
 m.resolve.mockResolvedValue({metaAdsEnabled:true,metaAccessToken:"secret"});m.meta.mockReturnValue({checkedAt:now.toISOString(),facts:{periodA:{startIso:"2026-12-14",endIso:"2026-12-20"},periodB:{startIso:"2026-12-07",endIso:"2026-12-13"},current:{spend:100},previous:{spend:80},metricsWarning:true}});
 data=await loadCompassContext("owner","client",7,now);expect(data.sources[0]).toMatchObject({status:"partial",metrics:[]});
 data=await loadCompassContext("owner","client",30,now);expect(data.sources[0]).toMatchObject({status:"stale",metrics:[]});
});
it("rejects future-dated Search snapshots and preserves unknown counts",async()=>{
 m.search.mockResolvedValue([{days:7,rangeKey:"7",dataJson:"snapshot",error:null}]);m.gscParse.mockReturnValue({checkedAt:"2026-12-22T00:00Z",days:7,rangeKey:"7",currentPeriod:{startIso:"2026-12-12",endIso:"2026-12-18"},previousPeriod:{},current:{clicks:1,impressions:2},previous:{clicks:null,impressions:null}});
 const data=await loadCompassContext("owner","client",7,now);expect(data.sources[2]).toMatchObject({status:"stale",metrics:[]});
});
it("reads only current-account decision memory and rejects incompatible stored evidence",async()=>{
 const baseline={currency:"USD",timezone:"UTC",decision:{change:"Try a shorter form",hypothesis:"A shorter form may improve completion",success:"more-outcomes",targetPercent:10}};
 m.memory.mockResolvedValue([{id:"journal",status:"reviewed",createdAt:now,baselineJson:JSON.stringify(baseline),reviewJson:JSON.stringify({assessment:{state:"target-met"}})},{id:"foreign-currency",createdAt:now,baselineJson:JSON.stringify({...baseline,currency:"INR"})}]);
 const data=await loadCompassContext("owner","client",7,now);
 expect(m.memory.mock.calls[0][0].where).toEqual({userId:"owner",clientId:"client",sourceKey:"123"});
 expect(data.decisions).toHaveLength(1);expect(data.decisions[0].assessment).toBe("target-met");
});

it("includes only comparable campaigns and leaves mixed or changed targets out",async()=>{
 const metrics={spend:100,results:40};
 m.meta.mockReturnValue({checkedAt:now.toISOString(),facts:{periodA:{startIso:"2026-12-14",endIso:"2026-12-20"},periodB:{startIso:"2026-12-07",endIso:"2026-12-13"},current:metrics,previous:metrics,campaigns:[{name:"Comparable campaign",objective:"WEBSITE LEADS",current:metrics,previous:metrics,comparableResults:true},{name:"Mixed goal",objective:"OTHER",current:metrics,previous:metrics,comparableResults:false},{name:"Changed target",objective:"OTHER",current:metrics,previous:metrics,comparableResults:true,targetMismatch:true}]}});
 const data=await loadCompassContext("owner","client",7,now);
 expect(data.sources[0].metrics.some(v=>v.label.includes("Comparable campaign"))).toBe(true);
 expect(JSON.stringify(data)).not.toContain("Mixed goal");expect(JSON.stringify(data)).not.toContain("Changed target");
});

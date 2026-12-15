import { afterEach, beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ user: vi.fn(), fresh: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique: mocks.user } } }));
vi.mock("@/lib/meta-api", () => ({ ensureFreshMetaAccessToken: mocks.fresh }));
import type { Client } from "@/generated/prisma/client";
import { encryptMetaToken } from "@/lib/meta-token-storage";
import { parseCsvText } from "../parse-csv";
import { buildStandardReportForWizard, resolveStandardReportForGenerate } from "../report-engine/build-standard-from-wizard";

const client = { id:"client", userId:"user", accountName:"Example", timezone:"UTC", currency:"USD", monthlyBudget:null, previousMonthDataUrl:null, campaignObjectiveCache:null } as Client;
const parsed = parseCsvText('Campaign name,Day,Amount spent (USD),Results,Result type,Impressions,Reach,Link clicks\n' + Array.from({length:7},(_,i)=>`Example,2026-11-${String(i+1).padStart(2,'0')},10,2,Website leads,100,80,5`).join('\n'));
function input(account = true) {
 const formData = new FormData();
 formData.set('reportType',JSON.stringify('WEEKLY'));
 formData.set('dateSelection',JSON.stringify({mode:'custom',customStart:'2026-11-01',customEnd:'2026-11-07'}));
 if(account) formData.set('metaAdAccountId',JSON.stringify('act_123'));
 return {client,platform:'META' as const,mtdParsed:parsed,formData,now:new Date('2026-11-08T12:00:00Z')};
}
beforeEach(()=>{
 vi.clearAllMocks();
 vi.stubEnv('AUTH_SECRET',''); vi.stubEnv('NEXTAUTH_SECRET','');
 vi.stubEnv('META_TOKEN_ENCRYPTION_KEY','old-key-'.repeat(8));
 const token = encryptMetaToken('private-provider-token');
 vi.stubEnv('META_TOKEN_ENCRYPTION_KEY','new-key-'.repeat(8));
 mocks.user.mockResolvedValue({metaAdsEnabled:true,metaAccessToken:token,metaTokenExpiresAt:null});
});
afterEach(()=>vi.unstubAllEnvs());
it('preview and generation preserve CSV totals when an existing grant cannot decrypt',async()=>{
 const preview=await buildStandardReportForWizard(input());
 const generated=await resolveStandardReportForGenerate({...input(),userId:'user'});
 mocks.user.mockResolvedValue(null);
 const disconnected=await buildStandardReportForWizard(input());
 for(const result of [preview,generated,disconnected]) {
  expect(result).toHaveProperty('data');
  if('data'in result) expect(result.data.chart?.totalAllSpend).toBe(70);
 }
 expect('data'in preview && 'data'in disconnected && preview.data).toEqual('data'in disconnected && disconnected.data);
 expect(mocks.fresh).not.toHaveBeenCalled();
});
it('a CSV without an ad account does not look up or decrypt provider credentials',async()=>{
 const result=await buildStandardReportForWizard(input(false));
 expect(result).toHaveProperty('data');
 expect(mocks.user).not.toHaveBeenCalled(); expect(mocks.fresh).not.toHaveBeenCalled();
});
it('unconfigured token protection also allows source reporting',async()=>{
 vi.stubEnv('META_TOKEN_ENCRYPTION_KEY','');
 expect(await buildStandardReportForWizard(input())).toHaveProperty('data');
 expect(mocks.fresh).not.toHaveBeenCalled();
});
it('database errors are not swallowed by the optional enrichment fallback',async()=>{
 mocks.user.mockRejectedValue(new Error('database unavailable'));
 await expect(buildStandardReportForWizard(input())).rejects.toThrow('database unavailable');
});

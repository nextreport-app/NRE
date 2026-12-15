import {expect,it,vi} from 'vitest';
vi.mock('@/lib/meta-api',()=>({fetchMetaAdAccountCampaignPeriodInsights:vi.fn()}));
import {fetchMetaAdAccountCampaignPeriodInsights} from '@/lib/meta-api';
import {fetchMetaCampaignPeriodReachMaps} from '../meta-api-sync/fetch-campaign-period-reach';
it('overlaps at most two unique windows while preserving period reach',async()=>{
 let active=0,peak=0;
 vi.mocked(fetchMetaAdAccountCampaignPeriodInsights).mockImplementation(async input=>{
  peak=Math.max(peak,++active);await new Promise(resolve=>setTimeout(resolve,5));active--;
  return [{campaign_name:'Campaign',reach:String(Number(input.sinceIso.slice(-2))*100)}];
 });
 const ranges=[1,2,3,4].map(day=>({startIso:`2026-10-0${day}`,endIso:`2026-10-0${day}`}));
 const result=await fetchMetaCampaignPeriodReachMaps({accessToken:'test',adAccountId:'test',ranges:[...ranges,ranges[0]]});
 expect(peak).toBe(2);expect(fetchMetaAdAccountCampaignPeriodInsights).toHaveBeenCalledTimes(4);
 expect(Object.values(result.byRangeKey).map(value=>value.campaign).sort()).toEqual([100,200,300,400]);
});

import {it,expect,vi,afterEach} from 'vitest';
import {fetchMetaBudgetSettings} from '../meta-api';
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();});
it('uses account-scoped pagination and bearer credentials without following next URLs',async()=>{
 vi.stubEnv('META_APP_SECRET','test-secret');
 const fetcher=vi.fn().mockImplementation(async(input:URL,init:RequestInit)=>{
  const url=new URL(input);expect(url.host).toBe('graph.facebook.com');expect(url.searchParams.has('access_token')).toBe(false);expect(new Headers(init.headers).get('authorization')).toBe('Bearer test-token');
  const campaign=url.pathname.endsWith('/campaigns');return Response.json({data:campaign?[{id:url.searchParams.has('after')?'2':'1',account_id:'123',name:'C',effective_status:'ACTIVE',daily_budget:'2000'}]:[],...(!url.searchParams.has('after')&&campaign?{paging:{next:'https://evil.test/?access_token=secret',cursors:{after:'next'}}}:{})});
 });vi.stubGlobal('fetch',fetcher);
 const result=await fetchMetaBudgetSettings('test-token','123');expect(result.campaigns).toHaveLength(2);expect(fetcher).toHaveBeenCalledTimes(3);
});
it('rejects missing rows and cross-account budget data instead of estimating an empty plan',async()=>{
 vi.stubGlobal('fetch',vi.fn().mockImplementation(async()=>Response.json({data:[{id:'1',name:'C',account_id:'other',effective_status:'ACTIVE'}]})));
 await expect(fetchMetaBudgetSettings('token','123')).rejects.toThrow('incomplete');
});

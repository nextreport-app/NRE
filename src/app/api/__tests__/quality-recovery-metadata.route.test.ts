import {afterEach,expect,it,vi} from 'vitest';
vi.mock('@/lib/prisma',()=>({prisma:{}}));
import {GET} from '../internal/quality-recovery/route';
afterEach(()=>vi.unstubAllEnvs());
it('protects deployed revision metadata behind the worker credential',async()=>{
 vi.stubEnv('QUALITY_AGENT_WORKER_TOKEN','x'.repeat(32));
 expect((await GET(new Request('https://nextreport.net/api/internal/quality-recovery'))).status).toBe(401);
});
it('reports a self-hosted deployment identity without Vercel settings',async()=>{
 vi.stubEnv('QUALITY_AGENT_WORKER_TOKEN','x'.repeat(32));vi.stubEnv('NEXTREPORT_DEPLOYMENT_SHA','a'.repeat(40));vi.stubEnv('VERCEL_ENV',undefined);vi.stubEnv('NODE_ENV','production');
 const response=await GET(new Request('https://nextreport.net/api/internal/quality-recovery',{headers:{Authorization:'Bearer '+'x'.repeat(32)}}));
 expect(response.headers.get('cache-control')).toContain('no-store');
 expect(await response.json()).toEqual({revision:'a'.repeat(40),production:true});
});

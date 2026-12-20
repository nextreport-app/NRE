import {afterEach,expect,it,vi} from 'vitest';
vi.mock('@/lib/prisma',()=>({prisma:{}}));
vi.mock('@/lib/subscription',()=>({getSubscriptionStatus:vi.fn()}));
import {requestAddress} from '../usage-rate-limit';
afterEach(()=>vi.unstubAllEnvs());
function request(headers:Record<string,string>){return new Request('https://nextreport.net/login',{headers});}
it('uses only the overwritten Nginx header when the operator explicitly trusts that proxy',()=>{
 vi.stubEnv('VERCEL',undefined);vi.stubEnv('NEXTREPORT_TRUST_NGINX','true');
 expect(requestAddress(request({'x-real-ip':'203.0.113.3','x-forwarded-for':'attacker-controlled','cf-connecting-ip':'also-ignored'}))).toBe('203.0.113.3');
 expect(requestAddress(request({'x-real-ip':'2001:DB8::1'}))).toBe('2001:db8::1');
 expect(requestAddress(request({'x-real-ip':'203.0.113.3, 203.0.113.4'}))).toBe('unknown');
 expect(requestAddress(request({'x-forwarded-for':'203.0.113.3'}))).toBe('unknown');
});
it('does not trust forwarding headers by default',()=>{
 vi.stubEnv('VERCEL',undefined);vi.stubEnv('NEXTREPORT_TRUST_NGINX',undefined);
 expect(requestAddress(request({'x-real-ip':'203.0.113.3'}))).toBe('local');
});
it('preserves Vercel header handling and rejects missing or invalid addresses',()=>{
 vi.stubEnv('VERCEL','1');vi.stubEnv('NEXTREPORT_TRUST_NGINX',undefined);
 expect(requestAddress(request({'x-vercel-forwarded-for':'203.0.113.3, 203.0.113.4','x-real-ip':'203.0.113.8'}))).toBe('203.0.113.3');
 expect(requestAddress(request({'x-vercel-forwarded-for':'garbage'}))).toBe('unknown');
});

it('prefers explicitly trusted Nginx even when an old Vercel flag remains',()=>{
 vi.stubEnv('VERCEL','1');vi.stubEnv('NEXTREPORT_TRUST_NGINX','true');
 expect(requestAddress(request({'x-real-ip':'203.0.113.8','x-vercel-forwarded-for':'203.0.113.3'}))).toBe('203.0.113.8');
 expect(requestAddress(request({'x-vercel-forwarded-for':'203.0.113.3'}))).toBe('unknown');
});

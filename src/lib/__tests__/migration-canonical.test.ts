import { afterEach, expect, it, vi } from 'vitest';
import { unstable_getResponseFromNextConfig } from 'next/experimental/testing/server';
import config from '../../../next.config';
import { isPreviewDeployment } from '../deployment-runtime';
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });
it('canonicalizes the former domain and both www hosts directly to .net while preserving route aliases', async () => {
 const redirects = await config.redirects!();
 for (const host of ['nextreport.in','www.nextreport.in','www.nextreport.net']) {
  expect(redirects).toContainEqual(expect.objectContaining({source:'/:path*',has:[{type:'host',value:host.replaceAll('.', '\\.')}],destination:'https://nextreport.net/:path*',permanent:true}));
 }
 expect(redirects.some(r=>r.destination.includes('nextreport.in'))).toBe(false);
 expect(redirects).toContainEqual({source:'/overview',destination:'/performance/meta-ads',permanent:true});
});
it('keeps genuine previews unindexed without allowing stale Vercel flags to hide Hostinger production', async () => {
 const pricingHeaders = async () => (await unstable_getResponseFromNextConfig({nextConfig:config,url:'https://nextreport.net/pricing'})).headers;
 vi.stubEnv('VERCEL_ENV','preview');vi.spyOn(process,'cwd').mockReturnValue('/workspace/NRE');
 expect(isPreviewDeployment()).toBe(true);
 expect((await pricingHeaders()).get('x-robots-tag')).toBe('noindex, nofollow');
 vi.mocked(process.cwd).mockReturnValue('/opt/nextreport/releases/'+'a'.repeat(40));
 expect(isPreviewDeployment()).toBe(false);
 expect((await pricingHeaders()).has('x-robots-tag')).toBe(false);
});

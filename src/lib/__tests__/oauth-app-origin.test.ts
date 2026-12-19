import { afterEach, expect, it, vi } from 'vitest';
import { oauthAppOrigin } from '../app-base-url';
afterEach(()=>vi.unstubAllEnvs());
it('uses the configured HTTPS public origin despite a loopback request URL',()=>{
 vi.stubEnv('NEXTAUTH_URL','https://nextreport.net');
 expect(new URL('/api/meta/callback',oauthAppOrigin('https://localhost:3001/api/meta/connect')).href).toBe('https://nextreport.net/api/meta/callback');
 expect(new URL('/account?meta_ads_connected=1',oauthAppOrigin('http://127.0.0.1:3001/api/meta/callback')).href).toBe('https://nextreport.net/account?meta_ads_connected=1');
});
it('supports AUTH_URL and preserves local development without canonical configuration',()=>{
 vi.stubEnv('NEXTAUTH_URL',''); vi.stubEnv('AUTH_URL','https://nextreport.net/');
 expect(oauthAppOrigin('http://localhost:3001/connect')).toBe('https://nextreport.net');
 vi.stubEnv('AUTH_URL','');
 expect(oauthAppOrigin('http://localhost:3000/connect?state=private')).toBe('http://localhost:3000');
});
it('rejects non-web configured origins',()=>{
 vi.stubEnv('NEXTAUTH_URL','file:///private');
 expect(()=>oauthAppOrigin('https://nextreport.net/connect')).toThrow('HTTP or HTTPS');
});
it('uses the runtime origin ahead of stale build-time public and legacy hosting values',async()=>{
 const {appBaseUrl}=await import('../app-base-url');
 vi.stubEnv('NEXTAUTH_URL','https://nextreport.net/');
 vi.stubEnv('NEXT_PUBLIC_APP_URL','https://nextreport.in');
 vi.stubEnv('VERCEL_ENV','production');
 expect(appBaseUrl()).toBe('https://nextreport.net');
});

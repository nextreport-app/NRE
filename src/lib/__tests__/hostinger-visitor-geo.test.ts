import {afterEach,expect,it,vi} from 'vitest';
vi.mock('next/headers',()=>({headers:vi.fn()}));
import {headers} from 'next/headers';
import {getVisitorCountryCode} from '../visitor-geo';
afterEach(()=>vi.clearAllMocks());
it.each([['IN','US','IN'],[null,'US','US'],['XX',null,null],['T1',null,null]])('reads edge country headers (%s,%s)',async(cf,vercel,expected)=>{
 const h=new Headers();if(cf)h.set('cf-ipcountry',cf);if(vercel)h.set('x-vercel-ip-country',vercel);
 vi.mocked(headers).mockResolvedValue(h as Awaited<ReturnType<typeof headers>>);
 expect(await getVisitorCountryCode()).toBe(expected);
});

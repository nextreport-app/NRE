import {expect,it,vi,beforeEach} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import {Nav} from '../nav';
import {dashboardCopy} from '@/lib/dashboard-i18n';
const route=vi.hoisted(()=>({pathname:'/clients'}));
vi.mock('next/navigation',()=>({usePathname:()=>route.pathname}));
beforeEach(()=>{route.pathname='/clients'});
vi.mock('next-auth/react',()=>({useSession:()=>({data:{user:{id:'user-1',name:'Jamie Davis',email:'jamie@example.com'}}}),signOut:vi.fn()}));
vi.mock('@/hooks/use-site-copy',()=>({useSiteCopy:()=>({dashboard:dashboardCopy('en')})}));
it('shows primary work in the main navigation and identity/account tools separately',()=>{
 const html=renderToStaticMarkup(<Nav/>);
 const main=html.slice(html.indexOf('aria-label="Main navigation"'),html.indexOf('class="nre-header-account-area"'));
 for(const href of ['href="/clients"','href="/compass"','href="/reports"','href="/performance/meta-ads"'])expect(main).toContain(href);
 for(const href of ['href="/billing"','href="/account"','href="/support"','href="/pricing"','href="/help/download"']){expect(main).not.toContain(href);expect(html).toContain(href)}
 expect(html).toContain('Account menu for Jamie Davis');expect(html).toContain('jamie@example.com');
 expect(html).not.toContain('href="/admin"');
});
it('keeps all disclosures closed and does not invent a notification count before loading',()=>{
 const html=renderToStaticMarkup(<Nav/>);
 expect(html.match(/aria-expanded="false"/g)).toHaveLength(3);
 expect(html.match(/data-header-panel="true" hidden=""/g)).toHaveLength(3);
 expect(html).not.toContain('class="nre-header-count"');
 expect(html).toContain('Loading updates');
});

it.each(['/reports/automation/Example','/clients/one/reports','/clients/one/reports/report/view','/clients/one/reports/report/copy','/clients/one/schedules'])('keeps Reports active throughout its client workflow: %s',pathname=>{route.pathname=pathname;const html=renderToStaticMarkup(<Nav/>);const link=html.match(/<a[^>]*href="\/reports"[^>]*>/)?.[0];expect(link).toContain('aria-current="page"')});

it('marks Compass active on its workspace page',()=>{route.pathname='/compass';const html=renderToStaticMarkup(<Nav/>);expect(html.match(/<a[^>]*href="\/compass"[^>]*>/)?.[0]).toContain('aria-current="page"')});

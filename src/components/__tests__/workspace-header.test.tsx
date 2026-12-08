import {expect,it,vi} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import {Nav} from '../nav';
import {dashboardCopy} from '@/lib/dashboard-i18n';
vi.mock('next/navigation',()=>({usePathname:()=>'/clients'}));
vi.mock('next-auth/react',()=>({useSession:()=>({data:{user:{id:'user-1',name:'Jamie Davis',email:'jamie@example.com'}}}),signOut:vi.fn()}));
vi.mock('@/hooks/use-site-copy',()=>({useSiteCopy:()=>({dashboard:dashboardCopy('en')})}));
it('shows primary work in the main navigation and identity/account tools separately',()=>{
 const html=renderToStaticMarkup(<Nav/>);
 const main=html.slice(html.indexOf('aria-label="Main navigation"'),html.indexOf('class="nre-header-account-area"'));
 for(const href of ['href="/clients"','href="/reports"','href="/performance/meta-ads"'])expect(main).toContain(href);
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

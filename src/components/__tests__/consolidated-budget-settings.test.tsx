import { expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ClientForm } from "../client-form";
vi.mock("next/navigation",()=>({useRouter:()=>({refresh:vi.fn()})}));
vi.mock("@/components/toast",()=>({useToast:()=>({showToast:vi.fn()})}));
it('keeps client details free of duplicate budget and template fields',()=>{
 const html=renderToStaticMarkup(<ClientForm clientId="client" initial={{accountName:'Example',monthlyBudget:'500'}} showBudgetField={false} showTemplatePicker={false}/>);
 expect(html).not.toContain('id="monthly-budget"');expect(html).not.toContain('Approved monthly');expect(html).toContain('Branding &amp; notes');expect(html).not.toContain('Report template');
});
it('retains an optional budget field when creating a new client',()=>{
 const html=renderToStaticMarkup(<ClientForm/>);expect(html).toContain('id="monthly-budget"');expect(html).toContain('Approved monthly ad spend');
});

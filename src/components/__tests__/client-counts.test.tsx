import { it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ClientsPageHeader } from "../clients-page-chrome";
import { ReportClientChooser } from "../report-client-chooser";

vi.mock("@/hooks/use-site-copy", () => ({ useSiteCopy: () => ({
  dashboard: { clientsTitle: "Clients", clientsEmptySubtitle: "Get started" },
}) }));

it.each([0,1,2])("uses singular wording only for one client or schedule (%i)", count => {
  const clients = Array.from({length:count},(_,id)=>({id:String(id),accountName:"Demo "+id,activeSchedules:1}));
  const header = renderToStaticMarkup(<ClientsPageHeader clientCount={count} isEmpty={!count}/>);
  const text = renderToStaticMarkup(<ReportClientChooser clients={clients} automation/>).replace(/<[^>]*>/g,"");
  const noun = count === 1 ? "client" : "clients";
  expect(header).toContain(count ? `${count} ${noun} ·` : "Get started");
  expect(text).toContain(`${count} ${noun} with active schedules`);
  expect(text).toContain(`${count} active schedule${count===1 ? "" : "s"}`);
  expect(text).toContain(`${count} of ${count} ${noun}`);
});

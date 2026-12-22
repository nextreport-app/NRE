import { socialApp, socialGraph, SocialGraphError, text } from "./graph";
import type { SocialPageGrant } from "./oauth";
import { forEachConcurrent } from "../for-each-concurrent";
/** Only inspect assets explicitly granted to this app and this Facebook user. */
export async function discoverTargetPages(token: string, userId: string): Promise<SocialPageGrant[]> {
  const app = socialApp();
  let raw;
  try {
    raw = await socialGraph("debug_token", {input_token:token}, `${app.id}|${app.secret}`);
  } catch (error) {
    if (error instanceof SocialGraphError && ["permission","unsupported"].includes(error.kind)) return [];
    throw error;
  }
  const data = raw.data as {is_valid?:boolean; app_id?:string; user_id?:string; granular_scopes?:{scope?:string;target_ids?:unknown[]}[]} | undefined;
  if (!data?.is_valid || data.app_id !== app.id || data.user_id !== userId) return [];
  const ids = [...new Set((data.granular_scopes ?? []).filter(s=>["pages_show_list","pages_read_engagement"].includes(s.scope ?? "")).flatMap(s=>s.target_ids ?? []).filter((id): id is string=>typeof id === "string" && /^\d+$/.test(id)))];
  if (ids.length > 200) throw new Error("Choose fewer Pages and reconnect.");
  const pages:SocialPageGrant[]=[];
  await forEachConcurrent(ids,3,async id=>{
    try {
      const page=await socialGraph(id,{fields:"id,name,access_token,category"},token);
      if (page.id !== id || typeof page.access_token !== "string" || !page.access_token) return;
      pages.push({id,name:text(page.name,300)||"Facebook Page",category:text(page.category,200)||null,token:page.access_token,instagramId:null,instagramUsername:null});
    } catch(error) {
      if (!(error instanceof SocialGraphError && ["permission","unsupported"].includes(error.kind))) throw error;
    }
  });
  return pages.sort((a,b)=>a.id.localeCompare(b.id));
}

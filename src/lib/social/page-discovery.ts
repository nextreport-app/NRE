import { socialApp, socialGraph, SocialGraphError, text } from "./graph";
import type { SocialPageGrant } from "./oauth";
import { forEachConcurrent } from "../for-each-concurrent";
import { ServiceError } from "../service-error";
export function createPageAccessCheck(scopes:string[], directPages:number) {
  return {
    loginConfigurationPresent:!!process.env.SOCIAL_META_LOGIN_CONFIG_ID?.trim(),
    permissionsGranted:scopes.filter(s=>/^[a-z_]{1,80}$/.test(s)).slice(0,50),
    tokenType:"unknown", tokenPermissions:[] as string[], tokenAppMatches:null as boolean|null, canonicalProfileMatches:null as boolean|null,
    directPages, targetedPages:0, assignedPages:null as number|null, businessPortfolios:null as number|null,
    ownedPages:0, clientPages:0, usablePages:0, unavailablePageTokens:0, errors:[] as {source:string;kind:string}[],
  };
}
export type PageAccessCheck=ReturnType<typeof createPageAccessCheck>;
const accessFailure = (error:unknown) => error instanceof SocialGraphError && ["permission","unsupported"].includes(error.kind);

/** Read complete, bounded asset edges; never follow provider-supplied next URLs. */
async function assetList(path:string,token:string,fields:string) {
  const rows:Record<string,unknown>[]=[];
  const cursors=new Set<string>();
  let after:string|undefined;
  do {
    const raw=await socialGraph(path,{fields,limit:"100",...(after?{after}:{})},token);
    if (!Array.isArray(raw.data)) throw new ServiceError("Facebook returned an incomplete asset list. Retry the connection check.",502);
    for (const item of raw.data) {
      if (!item || typeof item !== "object" || typeof item.id !== "string" || !/^\d+$/.test(item.id)) throw new ServiceError("Facebook returned an incomplete asset list. Retry the connection check.",502);
      rows.push(item);
    }
    if (rows.length>200) throw new ServiceError("Connect fewer than 200 assets at a time.",422);
    const paging=raw.paging as {next?:unknown;cursors?:{after?:unknown}}|undefined;
    if (!paging?.next) break;
    if (typeof paging.cursors?.after !== "string" || cursors.has(paging.cursors.after)) throw new ServiceError("Facebook returned an incomplete asset list. Retry the connection check.",502);
    after=paging.cursors.after;
    cursors.add(after);
  }while(after);
  return rows;
}
/** Discover business-assigned Pages as well as explicitly selected Page grants. */
export async function discoverTargetPages(token:string,userId:string,scopes:string[]=[],report?:PageAccessCheck):Promise<SocialPageGrant[]> {
  const check=report??createPageAccessCheck(scopes,0);
  const app=socialApp();
  const pages=new Map<string,SocialPageGrant>();
  async function addPage(candidate:Record<string,unknown>) {
    const id=candidate.id;
    if (typeof id!=="string" || !/^\d+$/.test(id) || pages.has(id)) return;
    try {
      const page=typeof candidate.access_token==="string" && candidate.access_token ? candidate : await socialGraph(id,{fields:"id,name,access_token,category"},token);
      if (page.id!==id || typeof page.access_token!=="string" || !page.access_token) {check.unavailablePageTokens++;return;}
      if (pages.size>=200) throw new ServiceError("Connect fewer than 200 Pages at a time.",422);
      pages.set(id,{id,name:text(page.name,300)||"Facebook Page",category:text(page.category,200)||null,token:page.access_token,instagramId:null,instagramUsername:null});
    } catch(error) {if(!accessFailure(error))throw error;check.unavailablePageTokens++;}
  }
  let raw:Record<string,unknown>|undefined;
  try {raw=await socialGraph("debug_token",{input_token:token},`${app.id}|${app.secret}`);}
  catch(error){check.errors.push({source:"token-check",kind:error instanceof SocialGraphError?error.kind:"network"});if(!accessFailure(error))throw error;}
  if(raw){
    const data=raw.data as {is_valid?:boolean;app_id?:string;user_id?:string;type?:string;scopes?:unknown[];granular_scopes?:{scope?:string;target_ids?:unknown[]}[]}|undefined;
    check.tokenType=["USER","SYSTEM_USER","PAGE","APP"].includes(data?.type??"")?data!.type!:"unknown";
    check.tokenPermissions=(Array.isArray(data?.scopes)?data.scopes:[]).filter((s):s is string=>typeof s==="string" && /^[a-z_]{1,80}$/.test(s)).slice(0,50);
    check.tokenAppMatches=data?.app_id===app.id;
    if(!data?.is_valid || !check.tokenAppMatches)return [];
    // Business Login may use a business-scoped ID. Confirm the owner through
    // the same token's canonical /me identity instead of comparing unlike IDs.
    check.canonicalProfileMatches=data.user_id===userId;
    if(data.user_id!==userId){
      const identity=await socialGraph("me",{fields:"id"},token);
      check.canonicalProfileMatches=identity.id===userId;
      if(!check.canonicalProfileMatches)return [];
    }
    const ids=[...new Set((Array.isArray(data.granular_scopes)?data.granular_scopes:[]).filter(s=>["pages_show_list","pages_read_engagement"].includes(s.scope??"")).flatMap(s=>Array.isArray(s.target_ids)?s.target_ids:[]).filter((id):id is string=>typeof id==="string"&&/^\d+$/.test(id)))];
    check.targetedPages=ids.length;
    if(ids.length>200)throw new ServiceError("Connect fewer than 200 Pages at a time.",422);
    await forEachConcurrent(ids,3,id=>addPage({id}));
  }
  if(!pages.size){
    try {
      const assigned=await assetList("me/assigned_pages",token,"id,name,access_token,category");
      check.assignedPages=assigned.length;
      await forEachConcurrent(assigned,3,addPage);
    }catch(error){check.errors.push({source:"assigned-pages",kind:error instanceof SocialGraphError?error.kind:"network"});if(!accessFailure(error))throw error;}
  }
  // Business edges are queried only when this token already has that permission.
  if(scopes.includes("business_management")){
    let businesses:Record<string,unknown>[];
    try{businesses=await assetList("me/businesses",token,"id");}
    catch(error){check.errors.push({source:"business-portfolios",kind:error instanceof SocialGraphError?error.kind:"network"});if(!accessFailure(error))throw error;return [...pages.values()].sort((a,b)=>a.id.localeCompare(b.id));}
    check.businessPortfolios=businesses.length;
    if(businesses.length>20)throw new ServiceError("Choose fewer business portfolios for this connection.",422);
    await forEachConcurrent(businesses,2,async business=>{
      for(const edge of ["owned_pages","client_pages"]){
        try{
          const assets=await assetList(`${business.id}/${edge}`,token,"id,name,access_token,category");
          if(edge==="owned_pages")check.ownedPages+=assets.length;else check.clientPages+=assets.length;
          await forEachConcurrent(assets,3,addPage);
        }
        catch(error){check.errors.push({source:edge,kind:error instanceof SocialGraphError?error.kind:"network"});if(!accessFailure(error))throw error;}
      }
    });
  }
  check.usablePages=pages.size;
  return [...pages.values()].sort((a,b)=>a.id.localeCompare(b.id));
}

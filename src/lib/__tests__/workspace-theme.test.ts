import { expect, it, vi } from "vitest";
import { runInNewContext } from "node:vm";
import { readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { readSiteThemePreference, readThemePreferences, themeAreaForPath, SITE_THEME_STORAGE_KEY, LEGACY_SITE_THEME_STORAGE_KEY, WORKSPACE_THEME_STORAGE_KEY, SITE_THEME_BOOT_SCRIPT } from "../site-theme";
const store = (values: Record<string,string> = {}) => ({ getItem: (key:string) => values[key] ?? null, setItem: (key:string,value:string) => { values[key]=value; } });
function pages(dir:string):string[] { return readdirSync(dir,{withFileTypes:true}).flatMap(entry=>entry.isDirectory()?pages(join(dir,entry.name)):entry.name==='page.tsx'?[join(dir,entry.name)]:[]); }
const routes=[...new Set(pages(join(process.cwd(),'src/app')).map(file=>'/'+relative(join(process.cwd(),'src/app'),file).replace(/\/page\.tsx$/,'').replace(/^page\.tsx$/,'').split('/').filter(part=>!/^\(.+\)$/.test(part)).map(part=>part.replace(/\[(.+?)\]/g,'example')).join('/')))];
const boot=(path:string,storage:ReturnType<typeof store>,systemLight=false)=>{
 const element={dataset:{} as Record<string,string>,style:{} as Record<string,string>, themeColor: ""};
 runInNewContext(SITE_THEME_BOOT_SCRIPT,{localStorage:storage,document:{documentElement:element,querySelector:()=>({setAttribute:(_key:string,value:string)=>{element.themeColor=value;}})},window:{location:{pathname:path},matchMedia:()=>({matches:systemLight})}});
 return element;
};
it("uses light everywhere for a fresh browser",()=>{expect(readThemePreferences(store())).toEqual({site:'light',workspace:'light'});});
it.each([
 [{[WORKSPACE_THEME_STORAGE_KEY]:'light',[LEGACY_SITE_THEME_STORAGE_KEY]:'dark'},'light'],
 [{[WORKSPACE_THEME_STORAGE_KEY]:'dark',[LEGACY_SITE_THEME_STORAGE_KEY]:'light'},'dark'],
 [{[LEGACY_SITE_THEME_STORAGE_KEY]:'system'},'system'],
 [{[SITE_THEME_STORAGE_KEY]:'dark',[WORKSPACE_THEME_STORAGE_KEY]:'light'},'dark'],
 [{[SITE_THEME_STORAGE_KEY]:'invalid'},'light'],
] as const)("migrates one shared preference without route-dependent color switches",(values,expected)=>{
 const storage=store({...values});expect(readSiteThemePreference(storage)).toBe(expected);expect(readThemePreferences(storage)).toEqual({site:expected,workspace:expected});expect(storage.getItem(SITE_THEME_STORAGE_KEY)).toBe(expected);
});
it("handles blocked storage and does not discard a readable choice on write failure",()=>{
 expect(readSiteThemePreference({getItem(){throw Error('blocked');},setItem:vi.fn()})).toBe('light');
 expect(readSiteThemePreference({getItem:key=>key===WORKSPACE_THEME_STORAGE_KEY?'dark':null,setItem(){throw Error('blocked');}})).toBe('dark');
});
it.each(routes)("boot uses one preference before paint on %s",path=>{
 for(const [mode,systemLight,expected] of [['light',false,'light'],['dark',true,'dark'],['system',true,'light'],['system',false,'dark']] as const){
  const storage=store({[SITE_THEME_STORAGE_KEY]:mode});const element=boot(path,storage,systemLight);
  expect(element.dataset.siteTheme).toBe(expected);expect(element.style.colorScheme).toBe(expected);expect(element.themeColor).toBe(expected === "light" ? "#f8fbff" : "#101217");expect(element.dataset.siteArea).toBe(themeAreaForPath(path));expect(readSiteThemePreference(storage)).toBe(mode);
 }
 expect(boot(path,store()).dataset.siteTheme).toBe('light');
});
it("keeps the boot fallback light when storage or system APIs are blocked",()=>{
 const root={dataset:{} as Record<string,string>,style:{} as Record<string,string>};
 runInNewContext(SITE_THEME_BOOT_SCRIPT,{localStorage:{getItem(){throw Error('blocked');}},document:{documentElement:root},window:{location:{pathname:'/pricing'}}});
 expect(root.dataset.siteTheme).toBe('light');expect(root.style.colorScheme).toBe('light');
});

it("honours announcement dismissal before first paint, independently of theme", () => {
  expect(boot("/", store()).dataset.announcementDismissed).toBeUndefined();
  expect(boot("/pricing", store({ "nre-beta-banner-dismissed": "1" })).dataset.announcementDismissed).toBe("true");
});

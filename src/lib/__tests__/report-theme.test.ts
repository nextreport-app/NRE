import { expect, it } from "vitest";
import { reportThemeFromData } from "../report-theme";
it.each([[{},"dark"],[null,"dark"],[{reportTheme:"LIGHT"},"light"],[{reportTheme:"DARK",_renderArchive:{isLightTemplate:true}},"dark"],[{_renderArchive:{isLightTemplate:true}},"light"],[{reportTheme:"invalid"},"dark"]])("reads the saved report appearance for %j",(data,theme)=>{expect(reportThemeFromData(data)).toBe(theme);});

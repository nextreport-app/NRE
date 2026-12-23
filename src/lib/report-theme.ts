/** Report appearance is snapshotted, independently of the viewer's app preference. */
export function reportThemeFromData(data: unknown): "light" | "dark" {
  if (!data || typeof data !== "object") return "dark";
  const value = data as { reportTheme?: unknown; _renderArchive?: { isLightTemplate?: unknown } };
  if (value.reportTheme === "LIGHT") return "light";
  if (value.reportTheme === "DARK") return "dark";
  return value._renderArchive?.isLightTemplate === true ? "light" : "dark";
}

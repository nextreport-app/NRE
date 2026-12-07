/** Resolve the template's solid master fill before importers can lose theme inheritance. */
export function resolveMasterBackgroundColor(
  masterXml: string,
  themeXml: string,
): string | null {
  const background = masterXml.match(/<p:bg\b[\s\S]*?<\/p:bg>/)?.[0];
  const fill = background?.match(/<a:solidFill>[\s\S]*?<\/a:solidFill>/)?.[0];
  if (!fill || /<a:alpha\b/.test(fill)) return null;
  const direct = fill.match(/<a:srgbClr val="([0-9a-f]{6})"/i)?.[1];
  if (direct) return direct;
  const scheme = fill.match(/<a:schemeClr val="([a-z0-9]+)"/i)?.[1];
  if (!scheme) return null;
  const entry = themeXml.match(
    new RegExp(`<a:${scheme}>[\\s\\S]*?</a:${scheme}>`),
  )?.[0];
  return entry?.match(/<a:srgbClr val="([0-9a-f]{6})"/i)?.[1] ?? null;
}
export function explicitSlideBackground(
  xml: string,
  color: string | null | undefined,
): string {
  if (!color || !/^[0-9a-f]{6}$/i.test(color) || /<p:bg\b/.test(xml))
    return xml;
  return xml.replace(
    /<p:cSld\b[^>]*>/,
    (match) =>
      `${match}<p:bg><p:bgPr><a:solidFill><a:srgbClr val="${color}"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>`,
  );
}

/**
 * Agency logo on client reports — live share link header only (not embedded on PPT slides).
 * Display caps match share-report-branding-header.tsx (sm breakpoint).
 */

export const AGENCY_LOGO_DISPLAY_MAX_PX = {
  width: 160,
  height: 36,
} as const;

/** 2× display cap — recommended upload size for sharp rendering on retina screens. */
export const AGENCY_LOGO_RECOMMENDED_PX = {
  width: 320,
  height: 72,
} as const;

export function agencyLogoUploadGuidance(): string {
  const { width, height } = AGENCY_LOGO_RECOMMENDED_PX;
  return `PNG, JPG, WebP or SVG · up to 2 MB. Recommended: ${width} × ${height} px with a transparent background. Displayed up to ${AGENCY_LOGO_DISPLAY_MAX_PX.width} × ${AGENCY_LOGO_DISPLAY_MAX_PX.height} px.`;
}

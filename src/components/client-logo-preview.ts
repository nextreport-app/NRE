export const CLIENT_LOGO_TYPES = ["image/png", "image/jpeg", "image/webp", "image/svg+xml"];

// Check the preview before saving the client. The upload route still validates
// and sanitizes the original bytes independently of any browser checks.
export async function clientLogoPreview(file: File): Promise<string> {
  if (file.size > 2 * 1024 * 1024) throw Error("Logo file must be 2MB or smaller.");
  if (!file.size || (file.type && !CLIENT_LOGO_TYPES.includes(file.type))) {
    throw Error("Choose a non-empty PNG, JPEG, WebP or SVG logo.");
  }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return url;
  } catch {
    URL.revokeObjectURL(url);
    throw Error("We couldn't read this logo. Choose a different PNG, JPEG, WebP or SVG file.");
  }
}

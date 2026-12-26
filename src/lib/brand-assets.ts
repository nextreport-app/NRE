/** Give browser, mail and social preview caches a fresh URL when the artwork changes. */
export function brandAsset(path: `/${string}`) {
  return `${path}?v=balanced-v3`;
}

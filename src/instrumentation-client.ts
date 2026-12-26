// The listener exists only while performance analytics are allowed. Discard
// the destination URL here, before any analytics code runs.
export function onRouterTransitionStart() {
  window.dispatchEvent(new Event("nre:route-start"));
}

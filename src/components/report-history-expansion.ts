/** A native details panel can open before React attaches its event listeners. */
export function observeHistoryExpansion(panel: EventTarget & { readonly open: boolean }, onOpen: () => void) {
  const check = () => {
    if (panel.open) onOpen();
  };
  panel.addEventListener("toggle", check);
  check();
  return () => panel.removeEventListener("toggle", check);
}

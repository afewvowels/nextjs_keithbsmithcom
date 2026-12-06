/**
 * Room view or list view. On desktop the museum can be read as plain lists instead of the 3D
 * room (the same flat layout phones get): for screen readers, keyboards, reduced motion, slow
 * machines, or anyone who'd rather read. The choice lives on <html data-view="list"> (CSS shows
 * and hides the two layouts from it) and is remembered in localStorage.
 */

export type View = "room" | "list";

const KEY = "museum:view";
const EVENT = "museum:view";

export const getView = (): View =>
  typeof document !== "undefined" && document.documentElement.dataset.view === "list" ? "list" : "room";

export function setView(v: View) {
  if (v === "list") document.documentElement.dataset.view = "list";
  else delete document.documentElement.dataset.view;
  try {
    if (v === "list") localStorage.setItem(KEY, "list");
    else localStorage.removeItem(KEY);
  } catch {
    /* storage blocked: the choice lasts for this page only */
  }
  window.dispatchEvent(new Event(EVENT));
}

export function onViewChange(cb: () => void) {
  window.addEventListener(EVENT, cb);
  return () => window.removeEventListener(EVENT, cb);
}

/** Runs in <head> before the page paints, so a remembered list view never flashes the room */
export const VIEW_SCRIPT = `try{if(localStorage.getItem("${KEY}")==="list")document.documentElement.dataset.view="list"}catch(e){}`;

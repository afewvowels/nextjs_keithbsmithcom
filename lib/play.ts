/**
 * The screening room's state: which playable work is showing, if any. One screening room
 * (components/Theatre.tsx) sits over the whole page, above both the 3D room and the flat
 * list, so a game keeps playing when the window crosses the phone breakpoint, and Play on a
 * phone opens it too (full screen, with its Close bar).
 */
import type { Work } from "./museum";

export type Play = NonNullable<Work["play"]>;

const EVENT = "museum:play";
let current: Play | null = null;
let returnFocus: HTMLElement | null = null;

export const getPlay = () => current;

export function openPlay(p: Play) {
  const active = document.activeElement;
  returnFocus = active instanceof HTMLElement && active !== document.body ? active : null;
  current = p;
  window.dispatchEvent(new Event(EVENT));
}

export function closePlay() {
  if (!current) return;
  current = null;
  window.dispatchEvent(new Event(EVENT));
  /* back to whatever opened it (the Play button), if it's still on screen */
  const el = returnFocus;
  returnFocus = null;
  if (el?.isConnected && el.getClientRects().length) el.focus({ preventScroll: true });
}

export function onPlayChange(cb: () => void) {
  window.addEventListener(EVENT, cb);
  return () => window.removeEventListener(EVENT, cb);
}

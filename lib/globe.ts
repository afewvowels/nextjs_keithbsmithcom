/**
 * Snowglobes: what stands on the plinths. A line-drawn glass dome on a little base, with
 * snow that falls inside it, and the work (its line-art plate) sealed in the middle.
 * An empty plinth gets an empty globe with "Reserved" floating in the snow.
 *
 * The drawing is an <svg viewBox="0 0 100 116">: the glass fills the top 100 x 100 square
 * (the plinth's object space, see objectSpace in lib/room.ts) and the base fills the 16
 * units below it, down to the plinth top. The snow, the shake and the wobble are CSS
 * (.globe-svg in app/globals.css), so prefers-reduced-motion stills them.
 *
 * Snow falls only in snow season (November through February, by the visitor's own date).
 * The rest of the year it lies settled in the globe, and a shake still throws it up to
 * drift back down, the way a real snowglobe on a shelf in July would.
 */

import { ART } from "./art";

const INK = "#2a2825";
const FLAKES = 16;

/** Seeded, so each globe's snow comes out the same on every visit */
function rng(seed: number) {
  let s = ((seed + 1) * 7919) % 2147483647;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

const n1 = (v: number) => v.toFixed(1);

/** Snow season: November through February. `?snow=1` or `?snow=0` in the URL overrides it */
export function snowSeason(now = new Date()): boolean {
  if (typeof window !== "undefined") {
    const q = new URLSearchParams(window.location.search).get("snow");
    if (q === "1" || q === "0") return q === "1";
  }
  return [10, 11, 0, 1].includes(now.getMonth());
}

export type GlobeOptions = {
  /** Unique within the page (used for clip-path ids) */
  id: string;
  /** Seeds the snow */
  seed: number;
  /** Key into ART: the work sealed inside. Leave out for an empty globe */
  art?: string;
  /** Floating word for an empty globe */
  label?: string;
};

export function globeSvg({ id, seed, art, label }: GlobeOptions): string {
  const r = rng(seed);
  const flakes = Array.from({ length: FLAKES }, () => {
    const x = 6 + r() * 88;
    const size = 0.7 + r() * 1.1;
    const fall = 5 + r() * 5;
    /* --y: where it hangs when motion is reduced in season; --dx: drift on the way down;
       --bx/--by: where a shake throws it; --bt: how long that takes */
    const v = {
      "--y": n1(8 + r() * 66) + "px",
      "--dx": n1((r() - 0.5) * 12) + "px",
      "--d": n1(fall) + "s",
      "--dl": n1(-r() * fall) + "s",
      "--bx": n1((r() - 0.5) * 40) + "px",
      "--by": n1(6 + r() * 50) + "px",
      "--bt": n1(1.6 + r() * 1.6) + "s",
    };
    const style = Object.entries(v).map(([k, val]) => `${k}:${val}`).join(";");
    return `<circle class="flake" cx="${n1(x)}" cy="0" r="${n1(size)}" style="${style}"/>`;
  }).join("");

  const inside = art
    ? `<clipPath id="ga-${id}"><circle cx="50" cy="46" r="30"/></clipPath>
       <g clip-path="url(#ga-${id})"><svg x="20" y="16" width="60" height="60" viewBox="0 0 100 100">${ART[art] ?? ""}</svg></g>
       <circle cx="50" cy="46" r="30" fill="none" stroke="${INK}" stroke-width=".8"/>`
    : label
      ? `<text x="50" y="50" text-anchor="middle" font-size="8.5" letter-spacing="1" fill="#6e6a62">${label}</text>`
      : "";

  return `<svg class="globe-svg${snowSeason() ? " snowing" : ""}" viewBox="0 0 100 116" aria-hidden="true"><g class="gl">
    <clipPath id="gc-${id}"><circle cx="50" cy="50" r="47.5"/></clipPath>
    <circle class="glass" cx="50" cy="50" r="47.5"/>
    <g clip-path="url(#gc-${id})">
      ${inside}
      <path d="M0 82 Q14 76 28 80 Q42 73 56 79 Q72 72 86 78 Q94 76 100 79 V100 H0 Z" fill="#fdfcf9" stroke="${INK}" stroke-width=".6"/>
      <g fill="#b4c0c6">${flakes}</g>
    </g>
    <circle cx="50" cy="50" r="47.5" fill="none" stroke="${INK}" stroke-width=".9"/>
    <path d="M19 30 Q27 15 42 9" fill="none" stroke="${INK}" stroke-width=".6" stroke-linecap="round" opacity=".35"/>
    <path d="M21 93 H79 L86 114.5 H14 Z" fill="#e8e1d4" stroke="${INK}" stroke-width=".9" stroke-linejoin="round"/>
    <path d="M17.5 104 H82.5" stroke="${INK}" stroke-width=".5"/>
  </g></svg>`;
}

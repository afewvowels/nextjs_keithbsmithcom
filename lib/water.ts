/**
 * The block of sea: what stands on a plinth instead of a snowglobe when a work's `vessel` is
 * "water". A line-drawn cube of ocean on the same little base as the globes, drawn in
 * isometric: a rippling top, and two cut faces that darken with depth under a wavy waterline.
 *
 * Same drawing space as the snowglobe (lib/globe.ts): an <svg viewBox="0 0 100 116"> whose
 * top 100 x 100 square is the plinth's object space and whose base fills the 16 units below.
 *
 * The swell is procedural but baked at build time: the top is a small height field of sines,
 * each running a whole number of times per loop, sampled into FRAMES keyframes and played with
 * SVG <animate>. With `still` (prefers-reduced-motion) only the first frame is drawn. The
 * svg also carries .globe-svg and a .gl group, so walking up to it plays the globes' wobble
 * (.shake .globe-svg .gl in app/globals.css): the block rocks on its base, like a slosh.
 */

const INK = "#2a2825";
const FRAMES = 12;
const STEPS = 10;
const DEPTH = 36;
const TAU = Math.PI * 2;
const n1 = (v: number) => v.toFixed(1);

/** Top square (u, v in 0..1) to the drawing: (0,0) back, (1,0) right, (0,1) left, (1,1) front */
const iso = (u: number, v: number, lift = 0): [number, number] => [50 + (u - v) * 30, 27 + (u + v) * 15 - lift];

/** Height of the sea at (u, v) at loop phase ph; every wave loops seamlessly */
function height(u: number, v: number, ph: number, seed: number) {
  const a = TAU * ph, o = seed * 1.3;
  return (
    1.9 * Math.sin(TAU * (u * 1.2 + v * 0.3) - a + o) +
    1.0 * Math.sin(TAU * (v * 1.7 - u * 0.6) - 2 * a + o * 2) +
    0.4 * Math.sin(TAU * (u * 3 + v * 2.2) - 3 * a + o * 0.5)
  );
}

const line = (pts: [number, number][]) => pts.map((p, i) => `${i ? "L" : "M"}${n1(p[0])} ${n1(p[1])}`).join(" ");

/** Points along the surface from (u0, v0) to (u1, v1) */
function edge(u0: number, v0: number, u1: number, v1: number, ph: number, seed: number): [number, number][] {
  return Array.from({ length: STEPS + 1 }, (_, i) => {
    const t = i / STEPS, u = u0 + (u1 - u0) * t, v = v0 + (v1 - v0) * t;
    return iso(u, v, height(u, v, ph, seed));
  });
}

/** One frame: the top, the two cut faces, the waterlines and a couple of crest lines */
function frame(ph: number, seed: number) {
  const back = edge(0, 0, 1, 0, ph, seed), right = edge(1, 0, 1, 1, ph, seed);
  const front = edge(1, 1, 0, 1, ph, seed), left = edge(0, 1, 0, 0, ph, seed);
  const top = line([...back, ...right.slice(1), ...front.slice(1), ...left.slice(1)]) + " Z";
  /* the left face hangs below the front-left edge, the right face below the front-right edge */
  const down = (p: [number, number]): [number, number] => [p[0], p[1] + DEPTH];
  const fl = edge(0, 1, 1, 1, ph, seed), fr = edge(1, 1, 1, 0, ph, seed);
  const lFace = line([...fl, down(iso(1, 1)), down(iso(0, 1))]) + " Z";
  const rFace = line([...fr, down(iso(1, 0)), down(iso(1, 1))]) + " Z";
  const crests = [0.3, 0.62].map((v) => line(edge(0, v, 1, v, ph, seed))).join(" ");
  return { top, lFace, rFace, water: line(fl) + " " + line(fr), crests };
}

export type WaterOptions = {
  /** Unique within the page (used for gradient ids) */
  id: string;
  /** Seeds the swell */
  seed: number;
  /** Draw one still frame (prefers-reduced-motion) */
  still?: boolean;
};

export function waterSvg({ id, seed, still = false }: WaterOptions): string {
  const fr = Array.from({ length: FRAMES + 1 }, (_, i) => frame(i / FRAMES, seed));
  const anim = (k: keyof ReturnType<typeof frame>) =>
    still ? "" : `<animate attributeName="d" dur="3.6s" repeatCount="indefinite" values="${fr.map((f) => f[k]).join(";")}"/>`;
  const p = (k: keyof ReturnType<typeof frame>, attrs: string) => `<path d="${fr[0][k]}" ${attrs}>${anim(k)}</path>`;
  const deep = (gid: string, a: string, b: string) =>
    `<linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;

  return `<svg class="globe-svg water-svg" viewBox="0 0 100 116" aria-hidden="true"><g class="gl">
    <defs>${deep(`wl-${id}`, "#bcd8dc", "#4f7a84")}${deep(`wr-${id}`, "#a4c6cc", "#3d6670")}</defs>
    <path d="M21 93 H79 L86 114.5 H14 Z" fill="#e8e1d4" stroke="${INK}" stroke-width=".9" stroke-linejoin="round"/>
    <path d="M17.5 104 H82.5" stroke="${INK}" stroke-width=".5"/>
    <ellipse cx="50" cy="93.5" rx="27" ry="2.2" fill="${INK}" opacity=".12"/>
    ${p("lFace", `fill="url(#wl-${id})" stroke="${INK}" stroke-width=".9" stroke-linejoin="round"`)}
    ${p("rFace", `fill="url(#wr-${id})" stroke="${INK}" stroke-width=".9" stroke-linejoin="round"`)}
    ${p("top", `fill="#e6f0f0" stroke="${INK}" stroke-width=".9" stroke-linejoin="round"`)}
    ${p("crests", `fill="none" stroke="#5f8790" stroke-width=".6" stroke-linecap="round" opacity=".7"`)}
    ${p("water", `fill="none" stroke="#fdfcf9" stroke-width="1.1" stroke-linecap="round" opacity=".85"`)}
  </g></svg>`;
}

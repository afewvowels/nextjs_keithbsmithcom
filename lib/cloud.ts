/**
 * The cloud: what floats over a plinth instead of a snowglobe when a work's `vessel` is
 * "cloud". A line-drawn cumulus hanging above the same little base as the globes: a heap of
 * round billows with a flat bottom, shaded from a bright top to a grey belly, and its shadow
 * on the base below.
 *
 * Same drawing space as the snowglobe (lib/globe.ts): an <svg viewBox="0 0 100 116"> whose
 * top 100 x 100 square is the plinth's object space and whose base fills the 16 units below.
 *
 * The billows are circles drawn twice: once with a heavy ink stroke, then filled on top with
 * no stroke, so only the outline of their union shows. A clip cuts them off flat at the base,
 * and a separate line inks that base. Each billow breathes (its radius and height loop a whole
 * number of times per cycle), baked into FRAMES keyframes and played with SVG <animate>; the
 * cloud also bobs gently. With `still` (prefers-reduced-motion) only the first frame is drawn.
 * The svg carries .globe-svg and a .gl group, so walking up to it plays the globes' wobble
 * (.shake .globe-svg .gl in app/globals.css).
 */

const INK = "#2a2825";
const FRAMES = 12;
const BASE = 70;
const TAU = Math.PI * 2;
const n1 = (v: number) => v.toFixed(1);

/** A small seeded random, so every plinth's cloud keeps its shape between renders */
function rng(seed: number) {
  let a = (seed * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Billow = { x: number; y: number; r: number; ph: number; k: number };

/** The heap: a wide row along the base, a body on top, and a crown */
function billows(seed: number): Billow[] {
  const R = rng(seed), out: Billow[] = [];
  const add = (x: number, y: number, r: number) => out.push({ x, y, r, ph: R(), k: 1 + Math.floor(R() * 2) });
  for (let i = 0; i < 5; i++) add(24 + i * 13 + (R() - 0.5) * 4, BASE - 5 - R() * 3, 9 + R() * 3);
  for (let i = 0; i < 3; i++) add(35 + i * 15 + (R() - 0.5) * 5, BASE - 17 - R() * 4, 11 + R() * 3);
  add(46 + (R() - 0.5) * 8, BASE - 30 - R() * 3, 11 + R() * 2);
  add(56 + (R() - 0.5) * 6, BASE - 26 - R() * 3, 8 + R() * 2);
  return out;
}

/** Each billow at loop phase ph: it swells and rises a little, and settles back */
const at = (b: Billow, ph: number) => {
  const s = Math.sin(TAU * (b.k * ph + b.ph));
  return { x: b.x, y: b.y - 0.9 * s, r: b.r * (1 + 0.06 * s) };
};

/** The flat base line: where the union of billows crosses y = BASE */
function baseLine(bs: Billow[], ph: number) {
  let lo = 1e9, hi = -1e9;
  for (const b of bs) {
    const c = at(b, ph), dy = BASE - c.y;
    if (Math.abs(dy) < c.r) {
      const h = Math.sqrt(c.r * c.r - dy * dy);
      lo = Math.min(lo, c.x - h);
      hi = Math.max(hi, c.x + h);
    }
  }
  return `M${n1(lo)} ${BASE} H${n1(hi)}`;
}

export type CloudOptions = {
  /** Unique within the page (used for clip and gradient ids) */
  id: string;
  /** Seeds the cloud's shape */
  seed: number;
  /** Draw one still frame (prefers-reduced-motion) */
  still?: boolean;
};

export function cloudSvg({ id, seed, still = false }: CloudOptions): string {
  const bs = billows(seed);
  const phases = Array.from({ length: FRAMES + 1 }, (_, i) => i / FRAMES);
  const dur = "5.4s";
  const anim = (attr: string, values: string[]) =>
    still ? "" : `<animate attributeName="${attr}" dur="${dur}" repeatCount="indefinite" values="${values.join(";")}"/>`;
  const circles = (attrs: string) =>
    bs
      .map((b) => {
        const f = phases.map((p) => at(b, p)), c = f[0];
        return `<circle cx="${n1(c.x)}" cy="${n1(c.y)}" r="${n1(c.r)}" ${attrs}>${anim("cy", f.map((v) => n1(v.y)))}${anim("r", f.map((v) => n1(v.r)))}</circle>`;
      })
      .join("");
  /* a few inner billow lines on the shadowed side, for the cauliflower */
  const curls = bs
    .slice(5)
    .map((b) => {
      const f = phases.map((p) => at(b, p));
      const arc = (c: { x: number; y: number; r: number }) => {
        const a0 = -0.05 * Math.PI, a1 = 0.32 * Math.PI, rr = c.r * 0.8;
        return `M${n1(c.x + rr * Math.cos(a0))} ${n1(c.y + rr * Math.sin(a0))} A${n1(rr)} ${n1(rr)} 0 0 1 ${n1(c.x + rr * Math.cos(a1))} ${n1(c.y + rr * Math.sin(a1))}`;
      };
      return `<path d="${arc(f[0])}">${anim("d", f.map(arc))}</path>`;
    })
    .join("");
  const bob = still
    ? ""
    : `<animateTransform attributeName="transform" type="translate" dur="${dur}" repeatCount="indefinite" values="0 0;0 -1.6;0 0"/>`;

  return `<svg class="globe-svg cloud-svg" viewBox="0 0 100 116" aria-hidden="true"><g class="gl">
    <defs>
      <clipPath id="cc-${id}"><rect x="0" y="0" width="100" height="${BASE}"/></clipPath>
      <linearGradient id="cg-${id}" x1="0" y1="${BASE - 44}" x2="0" y2="${BASE}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fdfcf9"/><stop offset=".55" stop-color="#eeeae2"/><stop offset="1" stop-color="#b9c0c6"/></linearGradient>
    </defs>
    <path d="M21 93 H79 L86 114.5 H14 Z" fill="#e8e1d4" stroke="${INK}" stroke-width=".9" stroke-linejoin="round"/>
    <path d="M17.5 104 H82.5" stroke="${INK}" stroke-width=".5"/>
    <ellipse cx="50" cy="93.5" rx="26" ry="2.2" fill="${INK}" opacity=".16"/>
    <g>${bob}
      <g clip-path="url(#cc-${id})">
        ${circles(`fill="${INK}" stroke="${INK}" stroke-width="1.8"`)}
        ${circles(`fill="url(#cg-${id})"`)}
        <g fill="none" stroke="#8d969d" stroke-width=".7" stroke-linecap="round" opacity=".8">${curls}</g>
      </g>
      <path d="${baseLine(bs, 0)}" stroke="${INK}" stroke-width=".9" stroke-linecap="round">${anim("d", phases.map((p) => baseLine(bs, p)))}</path>
    </g>
  </g></svg>`;
}

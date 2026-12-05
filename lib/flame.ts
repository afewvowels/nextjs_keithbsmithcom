/**
 * The burning orb: what stands on a plinth instead of a snowglobe when a work's
 * `vessel` is "flame". A line-drawn ember ball on the same little base as the globes,
 * with nested flame outlines licking up from it and a curl of smoke above.
 *
 * Same drawing space as the snowglobe (lib/globe.ts): an <svg viewBox="0 0 100 116"> whose
 * top 100 x 100 square is the plinth's object space and whose base fills the 16 units below.
 *
 * The flicker is procedural but baked at build time: each outline is a smooth path whose
 * points sway on looping sine noise, sampled into FRAMES keyframes and played with SVG
 * <animate> (it loops seamlessly because every wave runs a whole number of times per loop).
 * With `still` (prefers-reduced-motion) only the first frame is drawn. Walking up to it plays
 * the flare in app/globals.css (.shake .flame-svg .fl), the flame's version of a shake.
 */

const INK = "#2a2825";
const FRAMES = 12;
/** The orb: centre and radius */
const OX = 50, OY = 72, OR = 19;

/** Seeded, so each orb's cracks come out the same on every visit */
function rng(seed: number) {
  let s = ((seed + 1) * 7919) % 2147483647;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

const n1 = (v: number) => v.toFixed(1);
const TAU = Math.PI * 2;

/** Smooth closed-ish path through points (Catmull-Rom as cubic Béziers); same commands every
    time for the same number of points, so <animate> can morph between frames */
function smooth(pts: [number, number][], close: boolean) {
  let d = `M${n1(pts[0][0])} ${n1(pts[0][1])}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${n1(c1[0])} ${n1(c1[1])} ${n1(c2[0])} ${n1(c2[1])} ${n1(p2[0])} ${n1(p2[1])}`;
  }
  return close ? d + " Z" : d;
}

/** One flame outline at loop phase ph (0..1). k picks the size (0 = outermost); a side
    tongue (dx != 0) rises off the orb's shoulder instead of its crown. */
function tongue(k: number, ph: number, seed: number, dx = 0, orb = true) {
  const s = dx ? 0.5 : [1, 0.8, 0.6, 0.42][k];
  const a = TAU * ph, o = seed * 1.7 + k * 2.3 + dx;
  const height = (dx ? 34 : 56) * s * (1 + 0.08 * Math.sin(a + o) + 0.05 * Math.sin(2 * a + o * 0.5)) / (dx ? 0.5 : 1);
  const bx = OX + dx, by = dx ? OY - 8 : OY;
  const base = dx ? 9 : (OR + 5) * s;
  const N = 9;
  const left: [number, number][] = [], right: [number, number][] = [];
  for (let j = 0; j <= N; j++) {
    const u = j / N;
    let hw = base * Math.pow(1 - u, 0.85);
    hw *= 1 + 0.12 * Math.sin(2 * a + u * 7 + o) + 0.06 * Math.sin(3 * a - u * 11 + o);
    const sway =
      (0.6 * Math.sin(a - u * 3.2 + o) + 0.4 * Math.sin(2 * a - u * 5.5 + o * 1.3)) * Math.pow(u, 1.3) * (7 + k * 1.5) +
      Math.sign(dx) * u * u * 6;
    const y = by - u * height;
    left.push([bx + sway - hw, y]);
    right.push([bx + sway + hw, y]);
  }
  /* start and end inside the orb, below the equator, so the outline wraps round it (the orb
     is drawn over the closing line) */
  const tuck = (side: number): [number, number] => [bx + side * base * 0.55, by + (dx ? 6 : OR * 0.55)];
  if (!orb) {
    /* no orb to hide the join: round the bottom off like a candle flame's */
    const drop = dx ? 5 : 14 * s;
    const bottom: [number, number][] = [[bx - base * 0.45, by + drop * 0.75], [bx, by + drop], [bx + base * 0.45, by + drop * 0.75]];
    return smooth([bottom[1], bottom[0], ...left, ...right.slice(0, -1).reverse(), bottom[2], bottom[1]], true);
  }
  return smooth([tuck(-1), ...left, ...right.slice(0, -1).reverse(), tuck(1)], true);
}

/** A curl of smoke rising off the tip */
function smoke(k: number, ph: number) {
  const a = TAU * ph + k * 2.1;
  const pts: [number, number][] = [];
  for (let j = 0; j <= 5; j++) {
    const u = j / 5;
    pts.push([OX + (k ? 3 : -2) + Math.sin(a - u * 4) * (2 + u * 5), 20 - k * 2 - u * 17]);
  }
  return smooth(pts, false);
}

/** Ember cracks: short random walks across the orb, clipped to it */
function cracks(r: () => number) {
  const out: string[] = [];
  for (let c = 0; c < 6; c++) {
    let ang = r() * TAU, rad = r() * OR * 0.8;
    let x = OX + Math.cos(ang) * rad, y = OY + Math.sin(ang) * rad;
    let dir = r() * TAU;
    let d = `M${n1(x)} ${n1(y)}`;
    const steps = 3 + Math.floor(r() * 4);
    for (let i = 0; i < steps; i++) {
      dir += (r() - 0.5) * 1.6;
      x += Math.cos(dir) * 4.5;
      y += Math.sin(dir) * 4.5;
      d += ` L${n1(x)} ${n1(y)}`;
      if (r() < 0.3) {
        const b = dir + (r() < 0.5 ? 1 : -1) * (0.8 + r() * 0.6);
        d += ` M${n1(x)} ${n1(y)} L${n1(x + Math.cos(b) * 3.5)} ${n1(y + Math.sin(b) * 3.5)} M${n1(x)} ${n1(y)}`;
      }
    }
    out.push(d);
  }
  return out;
}

export type FlameOptions = {
  /** Unique within the page (used for clip-path ids) */
  id: string;
  /** Seeds the cracks and the flicker */
  seed: number;
  /** Draw one still frame (prefers-reduced-motion) */
  still?: boolean;
  /** Leave out the orb: a bare flame standing on the base */
  orb?: boolean;
};

const STROKES = ["#a2382a", "#c8642c", "#c9a24a", "#e0b23a"];
const FILLS = ["#fbeee0", "none", "none", "#fff4cf"];
const DURS = [2.4, 2.1, 1.8, 1.5];

export function flameSvg({ id, seed, still = false, orb = true }: FlameOptions): string {
  const r = rng(seed);
  const anim = (attr: string, values: string[], dur: number) =>
    still ? "" : `<animate attributeName="${attr}" dur="${dur}s" repeatCount="indefinite" values="${values.join(";")}"/>`;
  const frames = (f: (ph: number) => string) => Array.from({ length: FRAMES + 1 }, (_, i) => f(i / FRAMES));

  const sides = [-11, 11]
    .map((dx, k) => {
      const fr = frames((ph) => tongue(1, (ph + k * 0.5) % 1, seed + 3, dx, orb));
      return `<path d="${fr[0]}" fill="${FILLS[0]}" stroke="${STROKES[0]}" stroke-width=".9" stroke-linejoin="round">${anim("d", fr, 1.9 + k * 0.4)}</path>`;
    })
    .join("");

  const flames = [0, 1, 2, 3]
    .map((k) => {
      const fr = frames((ph) => tongue(k, ph, seed, 0, orb));
      return `<path d="${fr[0]}" fill="${FILLS[k]}" stroke="${STROKES[k]}" stroke-width="${k ? 0.8 : 1}" stroke-linejoin="round">${anim("d", fr, DURS[k])}</path>`;
    })
    .join("");

  const smokes = [0, 1]
    .map((k) => {
      const fr = frames((ph) => smoke(k, ph));
      return `<path d="${fr[0]}" fill="none" stroke="#8a857b" stroke-width=".7" stroke-linecap="round" opacity="${still ? 0.45 : 0}">${anim("d", fr, 3.2 + k)}${anim("opacity", ["0", ".55", ".35", "0"], 3.2 + k)}</path>`;
    })
    .join("");

  /* two loose tongues that break off the tip, rise and fade */
  const sparks = still
    ? ""
    : [0, 1]
        .map((k) => {
          const x = OX + (k ? 4 : -5), y = 26 + k * 3, dur = 1.7 + k * 0.6;
          return `<path d="M${x} ${y - 4} Q${x + 2.4} ${y + 1} ${x} ${y + 2} Q${x - 2.4} ${y + 1} ${x} ${y - 4} Z" fill="#fff4cf" stroke="${STROKES[1]}" stroke-width=".6" opacity="0">
            <animateTransform attributeName="transform" type="translate" dur="${dur}s" repeatCount="indefinite" values="0 0;${k ? 3 : -2} -14"/>
            <animate attributeName="opacity" dur="${dur}s" repeatCount="indefinite" values="0;1;0" keyTimes="0;.25;1"/></path>`;
        })
        .join("");

  const glow = cracks(r)
    .map((d, i) => `<path d="${d}">${anim("opacity", ["1", ".45", ".9", ".6", "1"], 1.3 + i * 0.37)}</path>`)
    .join("");

  return `<svg class="globe-svg flame-svg" viewBox="0 0 100 116" aria-hidden="true">
    <clipPath id="fo-${id}"><circle cx="${OX}" cy="${OY}" r="${OR}"/></clipPath>
    ${smokes}
    <g class="fl">${sides}${flames}${sparks}</g>
    ${orb ? `
    <circle cx="${OX}" cy="${OY}" r="${OR}" fill="#e9e2d6"/>
    <g clip-path="url(#fo-${id})">
      <circle cx="${OX + 3.5}" cy="${OY - 3.5}" r="${OR}" fill="#fdfcf9"/>
      <g fill="none" stroke="#d0632b" stroke-width=".9" stroke-linecap="round" stroke-linejoin="round">${glow}</g>
    </g>
    <circle cx="${OX}" cy="${OY}" r="${OR}" fill="none" stroke="${INK}" stroke-width=".9"/>
    <path d="M${OX - 15} ${OY - 11} Q${OX} ${OY - 23} ${OX + 15} ${OY - 11}" fill="none" stroke="#e0b23a" stroke-width="1.2" stroke-linecap="round" opacity=".8"/>
    ` : ""}
    <path d="M38 90.5 Q50 96 62 90.5" fill="none" stroke="${INK}" stroke-width=".8"/>
    <path d="M21 93 H79 L86 114.5 H14 Z" fill="#e8e1d4" stroke="${INK}" stroke-width=".9" stroke-linejoin="round"/>
    <path d="M17.5 104 H82.5" stroke="${INK}" stroke-width=".5"/>
  </svg>`;
}

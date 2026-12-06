// Line Follower: the world the trained rover drives in, for the web page and for test.js.
// The rover, its camera and the generated loops are LineFollowerAgent.cs + LineTrack.cs, copied line for
// line (the same as sim/line_follower/line_core.js in unity_ml-agents_exhibits). The web page adds tape
// you draw yourself and preset shapes; the brain only ever sees its 64 x 48 camera picture.
// Metres. x is east, y is north. Heading 0 faces north, positive turns right: forward = (sin h, cos h).
"use strict";

const LF = {
  wheelBase: 0.3, maxSpeed: 1.0, dt: 0.02, decisionPeriod: 2,
  camAhead: 0.12, camHeight: 0.22, camPitch: 50, vFov: 60, width: 64, height: 48,
  samples: 1024, lostDistance: 0.25, spacing: 0.02,
};

function lfRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const lfWrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const lfClamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// ---------------------------------------------------------------- generated loops (LineTrack.cs)
function lessonSettings(d) {
  d = lfClamp(d, 0, 1);
  return {
    radius: 3.2 + 0.6 * d, wobble: 0.08 + 0.42 * d, harmonics: Math.round(2 + 6 * d),
    lineWidth: 0.08 - 0.04 * d, minBend: 0.9 - 0.6 * d, startJitter: 0.03 + 0.07 * d, startAngle: 5 + 20 * d,
  };
}

function minBendRadius(xs, ys) {
  const n = xs.length; let best = Infinity;
  for (let i = 0; i < n; i += 2) {
    const a = (i - 4 + n) % n, c = (i + 4) % n;
    const ax = xs[a], ay = ys[a], bx = xs[i], by = ys[i], cx = xs[c], cy = ys[c];
    const area2 = Math.abs((bx - ax) * (cy - ay) - (by - ay) * (cx - ax));
    const r = Math.hypot(bx - ax, by - ay) * Math.hypot(cx - bx, cy - by) * Math.hypot(cx - ax, cy - ay) / Math.max(2 * area2, 1e-12);
    best = Math.min(best, r);
  }
  return best;
}

/** A random loop for lesson `difficulty` (0..1), as in training. Returns { stroke, settings }. */
function generatedLoop(difficulty, rand) {
  const s = lessonSettings(difficulty);
  let wobble = s.wobble, xs, ys;
  const n = LF.samples;
  for (let attempt = 0; ; attempt++) {
    const amps = [], phases = [];
    let sum = 0;
    for (let k = 2; k <= s.harmonics; k++) {
      const a = (rand() * 2 - 1) / Math.pow(k, 0.7);
      amps.push(a); phases.push(rand() * Math.PI * 2); sum += Math.abs(a);
    }
    const scale = sum > 0 ? wobble / sum : 0;
    xs = new Float64Array(n); ys = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const th = i / n * Math.PI * 2;
      let r = 1;
      for (let j = 0; j < amps.length; j++) r += amps[j] * scale * Math.sin((j + 2) * th + phases[j]);
      r *= s.radius;
      xs[i] = Math.sin(th) * r; ys[i] = Math.cos(th) * r;
    }
    if (minBendRadius(xs, ys) >= s.minBend || attempt >= 30) break;
    if (attempt % 10 === 9) wobble *= 0.8;
  }
  return { stroke: makeStroke(xs, ys, true), settings: s };
}

// ---------------------------------------------------------------- strokes of tape
/** A polyline of tape. closed = it joins back to its start. */
function makeStroke(xs, ys, closed) {
  const n = xs.length, segs = closed ? n : n - 1;
  const cum = new Float64Array(segs + 1);
  for (let i = 0; i < segs; i++) {
    const j = (i + 1) % n;
    cum[i + 1] = cum[i] + Math.hypot(xs[j] - xs[i], ys[j] - ys[i]);
  }
  return { xs: Float64Array.from(xs), ys: Float64Array.from(ys), closed, n, segs, cum, length: cum[segs] };
}

/** Points (array of [x, y]) -> evenly spaced stroke, with corners rounded off over about `soften` metres
 *  (a moving average along the line; hand drawing gets a little, sharp preset corners more). */
function strokeFromPoints(pts, closed, soften = 0.06) {
  let p = resample(pts, closed);
  const w = Math.round(soften / LF.spacing);
  if (w > 0 && p.length > 2 * w + 2) {
    const n = p.length, q = [];
    for (let i = 0; i < n; i++) {
      let sx = 0, sy = 0, sw = 0;
      for (let k = -w; k <= w; k++) {
        let j = i + k;
        if (closed) j = ((j % n) + n) % n; else if (j < 0 || j >= n) continue;
        const wt = w + 1 - Math.abs(k);
        sx += p[j][0] * wt; sy += p[j][1] * wt; sw += wt;
      }
      q.push([sx / sw, sy / sw]);
    }
    if (!closed) { q[0] = p[0]; q[n - 1] = p[n - 1]; }
    p = resample(q, closed);
  }
  return makeStroke(p.map((v) => v[0]), p.map((v) => v[1]), closed);
}
function resample(pts, closed) {
  const p = pts.map((v) => [v[0], v[1]]);
  if (closed && p.length > 2) { const a = p[0], b = p[p.length - 1]; if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6) p.pop(); }
  const out = [p[0]];
  const loop = closed ? p.concat([p[0]]) : p;
  let carry = 0;
  for (let i = 0; i + 1 < loop.length; i++) {
    const a = loop[i], b = loop[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 1e-9) continue;
    let t = LF.spacing - carry;
    while (t <= L) { out.push([a[0] + (b[0] - a[0]) * t / L, a[1] + (b[1] - a[1]) * t / L]); t += LF.spacing; }
    carry = L - (t - LF.spacing);
  }
  if (closed) { const a = out[0], b = out[out.length - 1]; if (Math.hypot(a[0] - b[0], a[1] - b[1]) < LF.spacing * 0.5) out.pop(); }
  else { const e = p[p.length - 1], b = out[out.length - 1]; if (Math.hypot(e[0] - b[0], e[1] - b[1]) > 1e-4) out.push(e); }
  return out;
}

/** Preset shapes, roughly 7 m across. */
const SHAPES = {
  "Figure 8": () => strokeFromPoints(param(400, (t) => [3.4 * Math.sin(t), 2.6 * Math.sin(t) * Math.cos(t)]), true, 0),
  "Clover": () => strokeFromPoints(param(600, (t) => {
    const r = 2.5 + 1.1 * Math.cos(3 * t);
    return [Math.sin(t) * r, Math.cos(t) * r];
  }), true, 0),
  "Star": () => strokeFromPoints([...Array(10)].map((_, i) => {
    const a = i * Math.PI / 5, r = i % 2 ? 1.5 : 3.6;
    return [Math.sin(a) * r, Math.cos(a) * r];
  }), true, 0.4),
  "Circuit": () => strokeFromPoints([[-3, -2], [2.6, -2], [3.4, -1.2], [3.4, 0.4], [2.2, 0.8], [1.2, 0.2], [0, 0.4], [-0.4, 1.6],
    [0.6, 2.4], [0.2, 3], [-2.6, 3], [-3.4, 2.2], [-3.4, -1.2]], true, 0.4),
  "Spiral": () => strokeFromPoints(param(500, (t) => {
    const a = t * 3.2, r = 0.35 + a * 0.16;
    return [Math.sin(a) * r, Math.cos(a) * r];
  }, false), false, 0),
};
function param(count, f, closed = true) {
  const out = [];
  const m = closed ? count : count + 1;
  for (let i = 0; i < m; i++) out.push(f(i / count * Math.PI * 2));
  return out;
}

// ---------------------------------------------------------------- the floor: all the tape there is
const CELL = 0.25;
const key = (gx, gy) => gx * 100003 + gy;

function makeFloor(strokes, lineWidth) {
  const floor = { strokes, half: lineWidth / 2, lineWidth, grid: new Map() };
  strokes.forEach((s, si) => {
    for (let i = 0; i < s.segs; i++) {
      const j = (i + 1) % s.n, pad = floor.half + 0.01;
      const x0 = Math.min(s.xs[i], s.xs[j]) - pad, x1 = Math.max(s.xs[i], s.xs[j]) + pad;
      const y0 = Math.min(s.ys[i], s.ys[j]) - pad, y1 = Math.max(s.ys[i], s.ys[j]) + pad;
      for (let gx = Math.floor(x0 / CELL); gx <= Math.floor(x1 / CELL); gx++)
        for (let gy = Math.floor(y0 / CELL); gy <= Math.floor(y1 / CELL); gy++) {
          const k = key(gx, gy);
          let list = floor.grid.get(k);
          if (!list) floor.grid.set(k, (list = []));
          list.push(si, i);
        }
    }
  });
  return floor;
}

function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1e-12;
  const t = lfClamp(((px - ax) * dx + (py - ay) * dy) / l2, 0, 1);
  return [Math.hypot(px - ax - t * dx, py - ay - t * dy), t];
}

function onTape(floor, x, y) {
  const list = floor.grid.get(key(Math.floor(x / CELL), Math.floor(y / CELL)));
  if (!list) return false;
  for (let k = 0; k < list.length; k += 2) {
    const s = floor.strokes[list[k]], i = list[k + 1], j = (i + 1) % s.n;
    if (segDist(x, y, s.xs[i], s.ys[i], s.xs[j], s.ys[j])[0] <= floor.half) return true;
  }
  return false;
}

/** Closest point on any tape: { stroke, index, t, offset, x, y, tx, ty } or null if there's no tape. */
function nearestTape(floor, x, y, reach = 1.0) {
  let best = null;
  const test = (si, i) => {
    const s = floor.strokes[si], j = (i + 1) % s.n;
    const [d, t] = segDist(x, y, s.xs[i], s.ys[i], s.xs[j], s.ys[j]);
    if (!best || d < best.offset) {
      const L = Math.hypot(s.xs[j] - s.xs[i], s.ys[j] - s.ys[i]) || 1e-9;
      best = { stroke: si, index: i, t, offset: d, x: s.xs[i] + (s.xs[j] - s.xs[i]) * t, y: s.ys[i] + (s.ys[j] - s.ys[i]) * t,
               tx: (s.xs[j] - s.xs[i]) / L, ty: (s.ys[j] - s.ys[i]) / L };
    }
  };
  const r = Math.ceil(reach / CELL), gx0 = Math.floor(x / CELL), gy0 = Math.floor(y / CELL);
  for (let gx = gx0 - r; gx <= gx0 + r; gx++)
    for (let gy = gy0 - r; gy <= gy0 + r; gy++) {
      const list = floor.grid.get(key(gx, gy));
      if (list) for (let k = 0; k < list.length; k += 2) test(list[k], list[k + 1]);
    }
  if (!best) floor.strokes.forEach((s, si) => { for (let i = 0; i < s.segs; i++) test(si, i); });
  return best;
}

/** Closest point on one stroke near segment `hint` (how training measures progress). */
function nearestOn(s, x, y, hint, window = 40) {
  let best = null;
  for (let k = -window; k <= window; k++) {
    let i = hint + k;
    if (s.closed) i = ((i % s.segs) + s.segs) % s.segs;
    else if (i < 0 || i >= s.segs) continue;
    const j = (i + 1) % s.n;
    const [d, t] = segDist(x, y, s.xs[i], s.ys[i], s.xs[j], s.ys[j]);
    if (!best || d < best.offset) {
      const L = Math.hypot(s.xs[j] - s.xs[i], s.ys[j] - s.ys[i]);
      best = { index: i, s: s.cum[i] + t * L, offset: d };
    }
  }
  return best;
}

/** Where the page puts the rover back when it has lost the line: on the nearest tape, facing the way it was
 *  going (turned round at the end of an open strip). Returns { x, y, h } or null with no tape. */
function rescuePose(floor, r) {
  const nt = nearestTape(floor, r.x, r.y);
  if (!nt) return null;
  let fwd = Math.sin(r.h) * nt.tx + Math.cos(r.h) * nt.ty >= 0 ? 1 : -1;
  const s = floor.strokes[nt.stroke];
  if (!s.closed) {
    const ahead = Math.round(0.3 / LF.spacing);
    if (fwd > 0 && nt.index >= s.segs - ahead) fwd = -1;
    else if (fwd < 0 && nt.index < ahead) fwd = 1;
  }
  return { x: nt.x, y: nt.y, h: Math.atan2(nt.tx * fwd, nt.ty * fwd) };
}

// ---------------------------------------------------------------- the rover (LineFollowerAgent.cs)
function makeRover(x = 0, y = 0, h = 0) { return { x, y, h, vl: 0, vr: 0 }; }

function roverStep(r, left, right, dt = LF.dt) {
  r.vl = lfClamp(left, -1, 1) * LF.maxSpeed;
  r.vr = lfClamp(right, -1, 1) * LF.maxSpeed;
  const v = (r.vl + r.vr) / 2, w = (r.vl - r.vr) / LF.wheelBase; // left faster turns right
  r.h = lfWrap(r.h + w * dt);
  r.x += Math.sin(r.h) * v * dt;
  r.y += Math.cos(r.h) * v * dt;
}

/** Ground point seen by image pixel (u, v) (fractions 0..1 from the top left), or null above the horizon. */
function viewRay(r, u, v) {
  const tv = Math.tan(LF.vFov * Math.PI / 360), th = tv * LF.width / LF.height;
  const pitch = LF.camPitch * Math.PI / 180, cp = Math.cos(pitch), sp = Math.sin(pitch);
  const px = th * (2 * u - 1), py = tv * (1 - 2 * v);
  const f = cp + sp * py, up = py * cp - sp;
  if (up >= -1e-6) return null;
  const t = LF.camHeight / -up, rr = px * t, ff = f * t;
  const sh = Math.sin(r.h), ch = Math.cos(r.h);
  const cx = r.x + sh * LF.camAhead, cy = r.y + ch * LF.camAhead;
  return [cx + ff * sh + rr * ch, cy + ff * ch - rr * sh];
}

/** The camera picture: 64 x 48 grey levels, row 0 at the top (far away). 1 = floor, 0 = tape. */
function renderView(floor, r, out = new Float32Array(LF.width * LF.height)) {
  const W = LF.width, H = LF.height;
  const tv = Math.tan(LF.vFov * Math.PI / 360), th = tv * W / H;
  const pitch = LF.camPitch * Math.PI / 180, cp = Math.cos(pitch), sp = Math.sin(pitch);
  const sh = Math.sin(r.h), ch = Math.cos(r.h);
  const cx = r.x + sh * LF.camAhead, cy = r.y + ch * LF.camAhead;
  for (let v = 0; v < H; v++) {
    const py = tv * (1 - 2 * (v + 0.5) / H);
    const f = cp + sp * py, up = py * cp - sp;
    for (let u = 0; u < W; u++) {
      let val = 1;
      if (up < -1e-6) {
        const px = th * (2 * (u + 0.5) / W - 1);
        const t = LF.camHeight / -up, rr = px * t, ff = f * t;
        if (onTape(floor, cx + ff * sh + rr * ch, cy + ff * ch - rr * sh)) val = 0;
      }
      out[v * W + u] = val;
    }
  }
  return out;
}

// ---------------------------------------------------------------- the brain
/** Weights baked as int8 rows with one float32 scale per row (see build.py). Returns a flat Float32Array. */
const BRAIN_BLOCKS = [[16, 64], [1, 16], [32, 256], [1, 32], [256, 768], [1, 256], [256, 258], [1, 256], [256, 256], [1, 256], [2, 256], [1, 2]];
function dequantize(q, scales) {
  const out = new Float32Array(q.length);
  let o = 0, r = 0;
  for (const [rows, len] of BRAIN_BLOCKS)
    for (let k = 0; k < rows; k++, r++) {
      const s = scales[r];
      for (let i = 0; i < len; i++, o++) out[o] = q[o] * s;
    }
  if (o !== q.length) throw new Error("brain size");
  return out;
}

/** ML-Agents "simple" visual encoder + 2 x 256 swish body + mean action, as in the trained .onnx. */
function makeBrain(w) {
  let o = 0;
  const take = (n) => { const a = w.subarray(o, o + n); o += n; return a; };
  const c1w = take(1024), c1b = take(16), c2w = take(8192), c2b = take(32);
  const d0w = take(256 * 768), d0b = take(256), s0w = take(256 * 258), s0b = take(256);
  const s2w = take(256 * 256), s2b = take(256), muw = take(512), mub = take(2);
  if (o !== w.length) throw new Error(`brain: expected ${o} weights, got ${w.length}`);
  const W = 64, H1 = 11, W1 = 15, H2 = 4, W2 = 6;
  const a1 = new Float32Array(16 * H1 * W1), a2 = new Float32Array(768);
  const x = new Float32Array(258), h1 = new Float32Array(256), h2 = new Float32Array(256);
  const lrelu = (v) => (v > 0 ? v : 0.01 * v), swish = (v) => v / (1 + Math.exp(-v));
  const dense = (wt, b, inp, nIn, nOut, out, f) => {
    for (let j = 0; j < nOut; j++) {
      let s = b[j];
      for (let i = 0, row = j * nIn; i < nIn; i++) s += wt[row + i] * inp[i];
      out[j] = f(s);
    }
  };
  /** img: 64 x 48 grey, wheels: [left, right] -1..1 -> out [left, right] -1..1 */
  return function decide(img, wheels, out) {
    for (let c = 0; c < 16; c++)
      for (let y = 0; y < H1; y++)
        for (let xx = 0; xx < W1; xx++) {
          let s = c1b[c];
          for (let ky = 0; ky < 8; ky++) {
            const row = (y * 4 + ky) * W + xx * 4, kr = c * 64 + ky * 8;
            for (let kx = 0; kx < 8; kx++) s += c1w[kr + kx] * img[row + kx];
          }
          a1[(c * H1 + y) * W1 + xx] = lrelu(s);
        }
    for (let c = 0; c < 32; c++)
      for (let y = 0; y < H2; y++)
        for (let xx = 0; xx < W2; xx++) {
          let s = c2b[c];
          for (let ci = 0; ci < 16; ci++) {
            const kb = (c * 16 + ci) * 16, ab = ci * H1 * W1;
            for (let ky = 0; ky < 4; ky++) {
              const ar = ab + (y * 2 + ky) * W1 + xx * 2, kr = kb + ky * 4;
              for (let kx = 0; kx < 4; kx++) s += c2w[kr + kx] * a1[ar + kx];
            }
          }
          a2[(c * H2 + y) * W2 + xx] = lrelu(s);
        }
    dense(d0w, d0b, a2, 768, 256, x, lrelu);
    x[256] = wheels[0]; x[257] = wheels[1];
    dense(s0w, s0b, x, 258, 256, h1, swish);
    dense(s2w, s2b, h1, 256, 256, h2, swish);
    for (let j = 0; j < 2; j++) {
      let s = mub[j];
      for (let i = 0; i < 256; i++) s += muw[j * 256 + i] * h2[i];
      out[j] = lfClamp(s, -3, 3) / 3;
    }
    return out;
  };
}

if (typeof module !== "undefined") module.exports = {
  LF, lfRng, lfWrap, lessonSettings, generatedLoop, makeStroke, strokeFromPoints, SHAPES, makeFloor, onTape,
  nearestTape, nearestOn, rescuePose, makeRover, roverStep, viewRay, renderView, dequantize, makeBrain, BRAIN_BLOCKS,
};

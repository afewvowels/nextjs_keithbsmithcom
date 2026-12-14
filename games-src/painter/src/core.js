/* Painter: the rules from torch_painter_agent's painter/rules.py (the same as the Unity scene's PainterScenes.cs
   and PainterAgent.cs) in JavaScript, plus both trained brains: torch-02 (plain PyTorch) and painter-05
   (Unity ML-Agents). The brains see exactly what they saw in training: the 17 x 64 x 36 picture and the 813
   numbers, and they choose from the same masked branches, so they paint here as they painted there.

   Canvas: 36 x 64 pixels (9:16). Everything is in palette slots (0..7), never colours; -1 is unpainted.
   u runs across (0 left .. 1 right), v down (0 top .. 1 bottom); a pixel is painted when its centre is inside
   the shape. A stroke is two decisions: a dip (pick a paint), then a paint (pick a shape and a box on the brush
   grid). The grid is 2 pixels (18 columns x 32 rows) for torch-02 and painter-05, and 1 pixel (36 x 64) for
   torch-03 on: setGrid() switches it. Each brain paints in its own worker (or, in test.js, a Painting switches
   to its brain's grid as it goes), so the grid is just a setting here, as in rules.set_grid. */
"use strict";

const W = 36, H = 64, PIX = W * H, K = 8;
const UNPAINTED = -1, MIN_BUDGET = 3, MAX_BUDGET = 96, IDLE_COST = 0.01;
const RECT = 0, ELLIPSE = 1, TRIANGLE = 2;
const SKY = 0, GLOW = 1, SUN = 2, PEAKS = 3, HILLS = 4, GROUND = 5, LEAVES = 6, DARK = 7;
const PIC_C = 2 * K + 1, VEC_SIZE = 5 + K + K * (H + W);
let CELL, GX, GY, BRANCHES, BRANCH_AT, MASK_SIZE;
/** The brush grid in pixels: 2 (18 x 32 cells, 111 mask entries) or 1 (36 x 64, 211). */
function setGrid(cell) {
  if (cell === CELL) return;
  CELL = cell; GX = W / cell; GY = H / cell;
  BRANCHES = [3, K, GX, GX, GY, GY];
  BRANCH_AT = [0, 3, 3 + K, 3 + K + GX, 3 + K + 2 * GX, 3 + K + 2 * GX + GY];
  MASK_SIZE = 3 + K + 2 * GX + 2 * GY;
}
setGrid(2);
const ASPECT = W / H;
const LESSONS = [["Blocks", 0], ["Glow", 0.25], ["Peaks", 0.5], ["Hills", 0.75], ["Village", 1]];
const SLOT_NAMES = ["sky", "glow", "sun", "peaks", "hills", "ground", "leaves", "dark"];

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const uni = (rng, a, b) => a + (b - a) * rng();
const int = (rng, lo, hi) => lo + Math.floor(rng() * (hi - lo)); // [lo, hi)

/* pixel centres, exactly as numpy computes them */
const CU = new Float64Array(W), CV = new Float64Array(H);
for (let x = 0; x < W; x++) CU[x] = (x + 0.5) / W;
for (let y = 0; y < H; y++) CV[y] = (y + 0.5) / H;

/** Pixels a shape covers in the box (u0, v0)-(u1, v1): Uint8Array(PIX). Triangles point up. */
function cover(shape, u0, v0, u1, v1, out = new Uint8Array(PIX)) {
  const mx = (u0 + u1) * 0.5, my = (v0 + v1) * 0.5;
  const rx = Math.max(1e-6, (u1 - u0) * 0.5), ry = Math.max(1e-6, (v1 - v0) * 0.5);
  const hgt = Math.max(1e-6, v1 - v0);
  for (let y = 0; y < H; y++) {
    const cv = CV[y], t = (cv - v0) / hgt, dy = (cv - my) / ry;
    for (let x = 0; x < W; x++) {
      const cu = CU[x];
      let inside;
      if (shape === RECT) inside = cu >= u0 && cu < u1 && cv >= v0 && cv < v1;
      else if (shape === ELLIPSE) { const dx = (cu - mx) / rx; inside = dx * dx + dy * dy <= 1.0; }
      else inside = t >= 0 && t < 1 && Math.abs(cu - mx) <= rx * t;
      out[y * W + x] = inside ? 1 : 0;
    }
  }
  return out;
}

/** Grid picks (two columns, two rows, any order) to a box. */
function boxFromAction(l, r, t, b) {
  return [Math.min(l, r) / GX, Math.min(t, b) / GY, (Math.max(l, r) + 1) / GX, (Math.max(t, b) + 1) / GY];
}

/* ---------------- scenes ---------------- */

/** A landscape as strokes {shape, slot, u0, v0, u1, v1}, back to front; c (0..1) adds layers (rules.scene). */
function scene(c, rng) {
  const s = [], S = (shape, slot, u0, v0, u1, v1) => s.push({ shape, slot, u0, v0, u1, v1 });
  const hz = uni(rng, 0.5, 0.72);
  S(RECT, SKY, 0, 0, 1, 1);
  if (c >= 0.2) S(RECT, GLOW, 0, hz - uni(rng, 0.06, 0.16), 1, hz);
  if (rng() < (c < 0.2 ? 0.35 : 1)) {
    const r = uni(rng, 0.07, 0.16), cx = uni(rng, 0.15, 0.85), cy = uni(rng, 0.12, hz - 0.1);
    S(ELLIPSE, SUN, cx - r, cy - r * ASPECT, cx + r, cy + r * ASPECT);
  }
  if (c >= 0.2) for (let i = int(rng, 1, 2 + Math.floor(c * 3)); i > 0; i--) {
    const cw = uni(rng, 0.18, 0.4), ch = uni(rng, 0.025, 0.05), cx = uni(rng, 0, 1), cy = uni(rng, 0.06, hz - 0.2);
    S(ELLIPSE, GLOW, cx - cw / 2, cy - ch / 2, cx + cw / 2, cy + ch / 2);
  }
  if (c >= 0.45) for (let i = int(rng, 1, 2 + Math.floor((c - 0.45) * 5)); i > 0; i--) {
    const w = uni(rng, 0.35, 0.9), h = uni(rng, 0.1, 0.24), cx = uni(rng, 0, 1);
    S(TRIANGLE, PEAKS, cx - w / 2, hz - h, cx + w / 2, hz + 0.002);
  }
  if (c >= 0.7) for (let i = int(rng, 1, 3); i > 0; i--) {
    const w = uni(rng, 0.6, 1.4), h = uni(rng, 0.06, 0.12), cx = uni(rng, 0, 1);
    S(ELLIPSE, HILLS, cx - w / 2, hz - h, cx + w / 2, hz + h);
  }
  S(RECT, GROUND, 0, hz, 1, 1);
  if (c >= 0.7 && rng() < 0.6) {
    const lw = uni(rng, 0.4, 0.9), lh = uni(rng, 0.05, 0.1), lx = uni(rng, 0.2, 0.8), ly = uni(rng, hz + 0.08, 0.9);
    S(ELLIPSE, GLOW, lx - lw / 2, ly - lh / 2, lx + lw / 2, ly + lh / 2);
  }
  if (c >= 0.9) for (let i = int(rng, 2, 6); i > 0; i--) {
    const base = uni(rng, hz + 0.04, 0.97), k = 0.6 + (base - hz) / (1 - hz) * 1.2, x = uni(rng, 0.08, 0.92);
    if (rng() < 0.3) {
      const w = 0.13 * k, h = 0.05 * k;
      S(RECT, DARK, x - w / 2, base - h, x + w / 2, base);
      S(TRIANGLE, PEAKS, x - w * 0.62, base - h - 0.05 * k, x + w * 0.62, base - h);
    } else if (rng() < 0.5) {
      const w = 0.1 * k, h = 0.11 * k;
      S(RECT, DARK, x - 0.012 * k, base - 0.03 * k, x + 0.012 * k, base);
      S(TRIANGLE, LEAVES, x - w / 2, base - 0.03 * k - h, x + w / 2, base - 0.02 * k);
    } else {
      const r = 0.06 * k;
      S(RECT, DARK, x - 0.013 * k, base - 0.05 * k, x + 0.013 * k, base);
      S(ELLIPSE, LEAVES, x - r, base - 0.05 * k - r * ASPECT * 1.6, x + r, base - 0.04 * k);
    }
  }
  return s;
}

function render(strokes) {
  const img = new Int8Array(PIX).fill(UNPAINTED), m = new Uint8Array(PIX);
  for (const st of strokes) {
    cover(st.shape, st.u0, st.v0, st.u1, st.v1, m);
    for (let i = 0; i < PIX; i++) if (m[i]) img[i] = st.slot;
  }
  return img;
}

/** Half the worth over the pixels, half over the slots in the picture. Sums to 1. */
function weights(target) {
  const count = new Float64Array(K);
  for (let i = 0; i < PIX; i++) count[target[i]]++;
  let distinct = 0;
  for (let k = 0; k < K; k++) if (count[k]) distinct++;
  const w = new Float64Array(PIX);
  for (let i = 0; i < PIX; i++) w[i] = 0.5 / PIX + 0.5 / (distinct * count[target[i]]);
  return w;
}
function score(canvas, target, w) {
  let s = 0;
  for (let i = 0; i < PIX; i++) if (canvas[i] === target[i]) s += w[i];
  return s;
}
function match(canvas, target) {
  let n = 0;
  for (let i = 0; i < PIX; i++) if (canvas[i] === target[i]) n++;
  return n / PIX;
}

/* ---------------- what the brain sees ---------------- */

function picture(canvas, target, out = new Float32Array(PIC_C * PIX)) {
  out.fill(0);
  for (let i = 0; i < PIX; i++) {
    const t = target[i], c = canvas[i];
    out[t * PIX + i] = 1;
    if (c >= 0) out[(K + c) * PIX + i] = 1;
    if (c !== t) out[2 * K * PIX + i] = 1;
  }
  return out;
}
/** For each slot: does some pixel still need it (target has it there, canvas doesn't)? */
function needed(canvas, target) {
  const need = new Uint8Array(K);
  for (let i = 0; i < PIX; i++) if (canvas[i] !== target[i]) need[target[i]] = 1;
  return need;
}
function vector(canvas, target, left, budget, c, painting, brush, out = new Float32Array(VEC_SIZE)) {
  out.fill(0);
  out[0] = left / budget; out[1] = left / MAX_BUDGET; out[2] = budget / MAX_BUDGET; out[3] = c; out[4] = painting ? 1 : 0;
  if (brush >= 0) out[5 + brush] = 1;
  const base = 5 + K;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, t = target[i];
    if (canvas[i] !== t) {
      const o = base + t * (H + W);
      out[o + y] += 1 / W;
      out[o + H + x] += 1 / H;
    }
  }
  return out;
}
function actionMask(canvas, target, painting, brush, out = new Float32Array(MASK_SIZE)) {
  out.fill(0);
  if (painting) {
    for (let i = 0; i < 3; i++) out[i] = 1;
    out[3 + brush] = 1;
    for (let i = BRANCH_AT[2]; i < MASK_SIZE; i++) out[i] = 1;
    return out;
  }
  const need = needed(canvas, target);
  let any = 0;
  for (let k = 0; k < K; k++) any |= need[k];
  if (!any) for (let i = 0; i < PIX; i++) need[target[i]] = 1;
  for (let k = 0; k < K; k++) out[3 + k] = need[k];
  for (const b of [0, 2, 3, 4, 5]) out[BRANCH_AT[b]] = 1;
  return out;
}
/** Paints a stroke into canvas in place; returns {stroke, reward, changed}. */
function applyStroke(canvas, target, w, a, brush) {
  let workLeft = false;
  for (let i = 0; i < PIX; i++) if (canvas[i] !== target[i]) { workLeft = true; break; }
  const [u0, v0, u1, v1] = boxFromAction(a[2], a[3], a[4], a[5]);
  const m = cover(a[0], u0, v0, u1, v1);
  let delta = 0, changed = false;
  for (let i = 0; i < PIX; i++) {
    if (!m[i]) continue;
    if (canvas[i] !== brush) changed = true;
    const was = canvas[i] === target[i];
    canvas[i] = brush;
    const now = brush === target[i];
    if (was !== now) delta += now ? w[i] : -w[i];
  }
  const reward = delta - (!changed && workLeft ? IDLE_COST : 0);
  return { stroke: { shape: a[0], slot: brush, u0, v0, u1, v1 }, reward, changed };
}

/* ---------------- palettes (display only) ---------------- */

function hsv(h, s, v) {
  h = (h - Math.floor(h)) * 6; const i = Math.floor(h), f = h - i;
  const p = v * (1 - s), q = v * (1 - s * f), t = v * (1 - s * (1 - f));
  return [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][i % 6];
}
/** 8 colours in a loose illustrated-landscape harmony (rules.palette). */
function palette(rng) {
  const h = rng(), dusk = rng() < 0.35;
  return [hsv(h, dusk ? 0.55 : 0.35, dusk ? 0.55 : 0.9), hsv(h + 0.08, 0.3, dusk ? 0.8 : 0.97),
    hsv(h + 0.45 + uni(rng, -0.1, 0.1), 0.55, 1), hsv(h + 0.6, 0.25, dusk ? 0.45 : 0.62),
    hsv(h + 0.75, 0.4, dusk ? 0.42 : 0.58), hsv(h + 0.85, 0.45, dusk ? 0.32 : 0.5),
    hsv(h + 0.9, 0.55, dusk ? 0.22 : 0.33), hsv(h + 0.55, 0.3, 0.14)];
}

/* ---------------- the brains ---------------- */

/** x: (C, Hh, Ww) Float32Array. w: (O, C, kh, kw). Returns (O, Ho, Wo). padW defaults to pad.
    Pads the input once, then runs branch-free inner loops. */
function conv2d(x, C, Hh, Ww, w, b, O, kh, kw, stride, pad, padW = pad) {
  const Ho = Math.floor((Hh + 2 * pad - kh) / stride) + 1, Wo = Math.floor((Ww + 2 * padW - kw) / stride) + 1;
  const Hp = Hh + 2 * pad, Wp = Ww + 2 * padW;
  let xp = x;
  if (pad || padW) {
    xp = new Float32Array(C * Hp * Wp);
    for (let c = 0; c < C; c++) for (let y = 0; y < Hh; y++)
      xp.set(x.subarray((c * Hh + y) * Ww, (c * Hh + y + 1) * Ww), (c * Hp + y + pad) * Wp + padW);
  }
  const out = new Float32Array(O * Ho * Wo), plane = Ho * Wo;
  for (let o = 0; o < O; o++) {
    const ob = o * plane;
    out.fill(b[o], ob, ob + plane);
    for (let c = 0; c < C; c++) {
      const xb = c * Hp * Wp;
      for (let i = 0; i < kh; i++) for (let j = 0; j < kw; j++) {
        const wv = w[((o * C + c) * kh + i) * kw + j];
        if (wv === 0) continue;
        for (let oy = 0; oy < Ho; oy++) {
          const xr = xb + (oy * stride + i) * Wp + j, orow = ob + oy * Wo;
          if (stride === 1) for (let ox = 0; ox < Wo; ox++) out[orow + ox] += wv * xp[xr + ox];
          else for (let ox = 0, ix = xr; ox < Wo; ox++, ix += stride) out[orow + ox] += wv * xp[ix];
        }
      }
    }
  }
  return { d: out, C: O, H: Ho, W: Wo };
}
function maxpool3s2(t) {
  const Ho = Math.floor((t.H - 3) / 2) + 1, Wo = Math.floor((t.W - 3) / 2) + 1, out = new Float32Array(t.C * Ho * Wo);
  for (let c = 0; c < t.C; c++) for (let oy = 0; oy < Ho; oy++) for (let ox = 0; ox < Wo; ox++) {
    let m = -Infinity;
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
      const v = t.d[(c * t.H + oy * 2 + i) * t.W + ox * 2 + j];
      if (v > m) m = v;
    }
    out[(c * Ho + oy) * Wo + ox] = m;
  }
  return { d: out, C: t.C, H: Ho, W: Wo };
}
const reluIn = (a) => { for (let i = 0; i < a.length; i++) if (a[i] < 0) a[i] = 0; return a; };
const relu = (a) => reluIn(Float32Array.from(a));
const swish = (a) => { const o = new Float32Array(a.length); for (let i = 0; i < a.length; i++) o[i] = a[i] / (1 + Math.exp(-a[i])); return o; };
function gemv(w, b, x, O, I) {
  const out = new Float32Array(O);
  for (let o = 0; o < O; o++) {
    let s = b[o];
    const r = o * I;
    for (let i = 0; i < I; i++) s += w[r + i] * x[i];
    out[o] = s;
  }
  return out;
}
const addIn = (a, b) => { for (let i = 0; i < a.length; i++) a[i] += b[i]; return a; };
const cat = (...xs) => { const o = new Float32Array(xs.reduce((n, x) => n + x.length, 0)); let p = 0; for (const x of xs) { o.set(x, p); p += x.length; } return o; };
/** The top allowed choice, or with rng a roll from the brain's odds (softmax over the allowed choices). */
function argmaxMasked(l, mask, at, n, extra, rng) {
  let best = -1, bv = -Infinity;
  const ok = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    ok[i] = mask[at + i] > 0.5 && (!extra || extra(i)) ? 1 : 0;
    const v = ok[i] ? l[i] : -1e8;
    if (v > bv) { bv = v; best = i; }
  }
  if (!rng) return best;
  let z = 0;
  const p = new Float64Array(n);
  for (let i = 0; i < n; i++) if (ok[i]) z += (p[i] = Math.exp(l[i] - bv));
  let r = rng() * z;
  for (let i = 0; i < n; i++) if (ok[i] && (r -= p[i]) <= 0) return i;
  return best;
}

/** torch_painter_agent's PainterNet (painter/model.py): box heads lined up with the grid, edges in order. With a
    `fine` layer (torch-03 on) it paints on the 1-pixel grid: a 1 x 1 conv over [the first layer's output, the grid
    features scaled up 2x] gives full-size features for the edge heads. */
function makeTorchBrain(L) {
  const ch = 64, cell = L["fine.weight"] ? 1 : 2;
  let fx, fg;
  if (cell === 1) {             // split the fine conv's weights: the first 32 inputs see x, the rest the grid
    const wf = L["fine.weight"], n = 32 + ch;
    fx = new Float32Array(ch * 32); fg = new Float32Array(ch * ch);
    for (let o = 0; o < ch; o++) { fx.set(wf.subarray(o * n, o * n + 32), o * 32); fg.set(wf.subarray(o * n + 32, (o + 1) * n), o * ch); }
  }
  const conv1d = (x, Cin, len, w, b, O, k) => conv2d(x, Cin, 1, len, w, b, O, 1, k, 1, 0, (k - 1) / 2).d;
  return {
    kind: "torch", cell,
    trunk(pic) {
      let x = conv2d(pic, PIC_C, H, W, L["stem.weight"], L["stem.bias"], 32, 3, 3, 1, 1);
      reluIn(x.d);
      let g = conv2d(x.d, 32, H, W, L["down.weight"], L["down.bias"], ch, 4, 4, 2, 1);
      for (const r of ["res.0", "res.1"]) {
        const a = conv2d(relu(g.d), ch, g.H, g.W, L[r + ".a.weight"], L[r + ".a.bias"], ch, 3, 3, 1, 1);
        const b2 = conv2d(reluIn(a.d), ch, g.H, g.W, L[r + ".b.weight"], L[r + ".b.bias"], ch, 3, 3, 1, 1);
        addIn(g.d, b2.d);
      }
      let grid = reluIn(g.d), GH = g.H, GW = g.W; // (64, 32, 18)
      const s = conv2d(grid, ch, GH, GW, L["squeeze.weight"], L["squeeze.bias"], 32, 3, 3, 2, 1);
      const img = reluIn(gemv(L["img.weight"], L["img.bias"], reluIn(s.d), 512, 32 * 16 * 9));
      if (cell === 1) {         // (64, 64, 36): x's part at full size + the grid's part, scaled up
        const half = conv2d(grid, ch, GH, GW, fg, L["fine.bias"], ch, 1, 1, 1, 0).d;
        const full = conv2d(x.d, 32, H, W, fx, new Float32Array(ch), ch, 1, 1, 1, 0).d;
        for (let o = 0; o < ch; o++) for (let y = 0; y < H; y++) for (let xx = 0; xx < W; xx++) {
          const i = (o * H + y) * W + xx, v = full[i] + half[(o * GH + (y >> 1)) * GW + (xx >> 1)];
          full[i] = v > 0 ? v : 0;
        }
        grid = full; GH = H; GW = W;
      }
      // mean+max lines: columns (128, 18) pool over rows; rows (128, 32) pool over columns
      const colLine = new Float32Array(2 * ch * GW), rowLine = new Float32Array(2 * ch * GH);
      // GW / GH are the brush grid's columns / rows: 18 x 32, or 36 x 64 with the fine layer
      for (let c = 0; c < ch; c++) {
        for (let xx = 0; xx < GW; xx++) {
          let sum = 0, mx = -Infinity;
          for (let yy = 0; yy < GH; yy++) { const v = grid[(c * GH + yy) * GW + xx]; sum += v; if (v > mx) mx = v; }
          colLine[c * GW + xx] = sum / GH; colLine[(ch + c) * GW + xx] = mx;
        }
        for (let yy = 0; yy < GH; yy++) {
          let sum = 0, mx = -Infinity;
          for (let xx = 0; xx < GW; xx++) { const v = grid[(c * GH + yy) * GW + xx]; sum += v; if (v > mx) mx = v; }
          rowLine[c * GH + yy] = sum / GW; rowLine[(ch + c) * GH + yy] = mx;
        }
      }
      return { img, colLine, rowLine, GW, GH };
    },
    act(tr, vec, mask, rng) {
      const v = reluIn(gemv(L["vec.weight"], L["vec.bias"], vec, 512, VEC_SIZE));
      let h = reluIn(gemv(L["mix.0.weight"], L["mix.0.bias"], cat(tr.img, v), 512, 1024));
      h = reluIn(gemv(L["mix.2.weight"], L["mix.2.bias"], h, 512, 512));
      const a = [argmaxMasked(gemv(L["shape.weight"], L["shape.bias"], h, 3, 512), mask, 0, 3, null, rng),
        argmaxMasked(gemv(L["slot.weight"], L["slot.bias"], h, K, 512), mask, 3, K, null, rng)];
      for (const [n, line, len, at] of [["cols", tr.colLine, tr.GW, BRANCH_AT[2]], ["rows", tr.rowLine, tr.GH, BRANCH_AT[4]]]) {
        const g = gemv(L[n + ".g.weight"], L[n + ".g.bias"], h, 2 * ch, 512);
        const x = new Float32Array(2 * ch * len);
        for (let c = 0; c < 2 * ch; c++) for (let i = 0; i < len; i++) x[c * len + i] = Math.max(0, line[c * len + i] + g[c]);
        const hh = reluIn(conv1d(x, 2 * ch, len, L[n + ".c1.weight"], L[n + ".c1.bias"], ch, 3));
        const first = conv1d(hh, ch, len, L[n + ".first.weight"], L[n + ".first.bias"], 1, 1);
        const a1 = argmaxMasked(first, mask, at, len, null, rng);
        const x2 = new Float32Array((ch + 2) * len);
        x2.set(hh);
        for (let i = 0; i < len; i++) { x2[ch * len + i] = (i - a1) / len; x2[(ch + 1) * len + i] = i === a1 ? 1 : 0; }
        const h2 = reluIn(conv1d(x2, ch + 2, len, L[n + ".c2.weight"], L[n + ".c2.bias"], ch, 3));
        const second = conv1d(h2, ch, len, L[n + ".second.weight"], L[n + ".second.bias"], 1, 1);
        a.push(a1, argmaxMasked(second, mask, at + len, len, (i) => i >= a1, rng));
      }
      return a;
    },
  };
}

/** ML-Agents' ResNet encoder (16 / 32 / 32 channels) + two dense layers of 512 + one head per branch (painter-05). */
function makeUnityBrain(L) {
  return {
    kind: "unity", cell: 2,
    trunk(pic) {
      let t = { d: pic, C: PIC_C, H, W }, ci = 0;
      const nextConv = (x, O) => { const w = L[`conv${ci}.weight`], b = L[`conv${ci}.bias`]; ci++; return conv2d(x.d, x.C, x.H, x.W, w, b, O, 3, 3, 1, 1); };
      for (const O of [16, 32, 32]) {
        t = maxpool3s2(nextConv(t, O));
        for (let blk = 0; blk < 2; blk++) {
          const a = nextConv({ d: swish(t.d), C: t.C, H: t.H, W: t.W }, O);
          const b = nextConv({ d: swish(a.d), C: O, H: t.H, W: t.W }, O);
          t = { d: addIn(Float32Array.from(t.d), b.d), C: O, H: t.H, W: t.W };
        }
      }
      return { enc: reluIn(gemv(L["gemm0.weight"], L["gemm0.bias"], swish(t.d), 512, t.d.length)) };
    },
    act(tr, vec, mask, rng) {
      let h = swish(gemv(L["gemm1.weight"], L["gemm1.bias"], cat(tr.enc, vec), 512, 512 + VEC_SIZE));
      h = swish(gemv(L["gemm2.weight"], L["gemm2.bias"], h, 512, 512));
      return BRANCHES.map((n, i) => argmaxMasked(gemv(L[`gemm${3 + i}.weight`], L[`gemm${3 + i}.bias`], h, n, 512), mask, BRANCH_AT[i], n, null, rng));
    },
  };
}

function f16(u) {
  const s = (u & 0x8000) ? -1 : 1, e = (u >> 10) & 0x1f, f = u & 0x3ff;
  if (e === 0) return s * f * 5.960464477539063e-8;
  if (e === 31) return f ? NaN : s * Infinity;
  return s * (1 + f / 1024) * Math.pow(2, e - 15);
}
/** Unpacks a brain file (ArrayBuffer) by its manifest: int8 rows with float32 scales, float16, or float32. */
function unpackBrain(buf, manifest) {
  const L = {};
  for (const t of manifest.tensors) {
    const n = t.shape.reduce((a, b) => a * b, 1), out = new Float32Array(n);
    if (t.dtype === "f32") out.set(new Float32Array(buf, t.offset, n));
    else if (t.dtype === "f16") { const u = new Uint16Array(buf, t.offset, n); for (let i = 0; i < n; i++) out[i] = f16(u[i]); }
    else if (t.dtype === "i8") {
      const q = new Int8Array(buf, t.offset, n), rows = t.shape[0], per = n / rows, sc = new Float32Array(buf, t.scales, rows);
      for (let r = 0; r < rows; r++) for (let i = 0; i < per; i++) out[r * per + i] = q[r * per + i] * sc[r];
    }
    L[t.name] = out;
  }
  const brain = manifest.kind === "torch" ? makeTorchBrain(L) : makeUnityBrain(L);
  setGrid(brain.cell);
  return brain;
}

/* ---------------- a painting ---------------- */

function hashCanvas(c) {
  let h = 2166136261;
  for (let i = 0; i < c.length; i++) h = Math.imul(h ^ (c[i] & 0xff), 16777619);
  return h >>> 0;
}

/** A painting in progress: one brain copying one target with a budget of strokes. */
class Painting {
  constructor(target, c, budget, cell = 2) {
    setGrid(cell);
    this.cell = cell; this.target = target; this.c = c; this.budget = budget; this.left = budget;
    this.canvas = new Int8Array(PIX).fill(UNPAINTED); this.w = weights(target);
    this.brush = -1; this.strokes = []; this.score = 0;
    this.seen = new Set([hashCanvas(this.canvas)]); this.rolled = 0; this.stopped = false;
    this._pic = new Float32Array(PIC_C * PIX); this._vec = new Float32Array(VEC_SIZE);
  }
  get done() { return this.left <= 0; }
  /** The dip: returns the paint it picked. Runs the brain's trunk once for this stroke (the paint reuses it). */
  dip(brain, rng) {
    setGrid(this.cell);
    this._mask = new Float32Array(MASK_SIZE);
    if (!this._trunk) this._trunk = brain.trunk(picture(this.canvas, this.target, this._pic));
    const a = brain.act(this._trunk, vector(this.canvas, this.target, this.left, this.budget, this.c, false, this.brush, this._vec),
      actionMask(this.canvas, this.target, false, this.brush, this._mask), rng);
    this.brush = a[1];
    return this.brush;
  }
  /** The paint, choosing only: returns the action. */
  choose(brain, rng) {
    setGrid(this.cell);
    return brain.act(this._trunk, vector(this.canvas, this.target, this.left, this.budget, this.c, true, this.brush, this._vec),
      actionMask(this.canvas, this.target, true, this.brush, this._mask), rng);
  }
  /** The paint: applies the action (or the brain's top choice); returns {stroke, reward, action}. */
  paint(brain, a = this.choose(brain)) {
    setGrid(this.cell);
    const r = applyStroke(this.canvas, this.target, this.w, a, this.brush);
    this.strokes.push(r.stroke);
    this.left--;
    this.score = score(this.canvas, this.target, this.w);
    this.seen.add(hashCanvas(this.canvas));
    this._trunk = null;
    return { ...r, action: a };
  }
  /** A whole stroke the way the page paints. The brain's top choice, unless that stroke would make the copy worse
      (on the 1-pixel grid: unless it raises the score and fixes more pixels than it breaks), change nothing, or
      bring the canvas back to one it has already painted (a top choice can't change, so it would
      go round in circles). Then it rolls from its own odds, as in training, up to 16 times, for a stroke that leads
      somewhere new without making the copy worse; if none does, it puts the brush down and the painting is
      finished, whatever strokes are left. Late in a long painting the brains have nothing left they know how to
      improve, but they were trained to spend every stroke, so they'd fill the rest with tiny marks that undo each
      other. Returns {slot, rolled, stopped, ...paint}; stopped strokes have stroke null. */
  stroke(brain, rng) {
    const brush0 = this.brush, here = hashCanvas(this.canvas);
    const bad = (a) => {
      const h = this.peek(a);
      if (h === here || this.seen.has(h)) return true;
      const g = this.gain(a, true);
      // on the 1-pixel grid a stroke has to fix more pixels than it breaks: the score weighs colours equally, so a
      // stroke can raise it by fixing a few pixels of a rare colour while scribbling over a lot of a common one. On
      // the 2-pixel grid that's how a coarse brush gets thin trunks and roofs in at all, so there it only has to
      // help the score (holding the 2-pixel brains to the strict rule cost torch-02 0.927 -> 0.811 at 32 strokes)
      return this.cell === 1 ? !(g.score > 0 && g.fixed > g.broke) : g.score < 0;
    };
    let slot = this.dip(brain), a = this.choose(brain), rolled = false;
    if (bad(a)) {
      let ok = false;
      for (let k = 0; k < 16 && !ok; k++) {
        this.brush = brush0;
        slot = this.dip(brain, rng); a = this.choose(brain, rng); rolled = true;
        ok = !bad(a);
      }
      if (!ok) {
        this.brush = brush0; this.left = 0; this._trunk = null; this.stopped = true;
        return { slot, rolled, stopped: true, stroke: null, reward: 0, changed: false, action: a };
      }
      this.rolled++;
    }
    return { slot, rolled, stopped: false, ...this.paint(brain, a) };
  }
  /** How much the score would change if action a were painted with the current brush; with counts, also how many
      pixels it would fix and break: {score, fixed, broke}. */
  gain(a, counts = false) {
    const [u0, v0, u1, v1] = boxFromAction(a[2], a[3], a[4], a[5]), m = cover(a[0], u0, v0, u1, v1);
    let d = 0, fixed = 0, broke = 0;
    for (let i = 0; i < PIX; i++) if (m[i]) {
      const was = this.canvas[i] === this.target[i], now = this.brush === this.target[i];
      if (was !== now) { if (now) { d += this.w[i]; fixed++; } else { d -= this.w[i]; broke++; } }
    }
    return counts ? { score: d, fixed, broke } : d;
  }
  /** The canvas's hash if action a were painted with the current brush. */
  peek(a) {
    setGrid(this.cell);
    const c = Int8Array.from(this.canvas), [u0, v0, u1, v1] = boxFromAction(a[2], a[3], a[4], a[5]), m = cover(a[0], u0, v0, u1, v1);
    for (let i = 0; i < PIX; i++) if (m[i]) c[i] = this.brush;
    return hashCanvas(c);
  }
}

const api = { W, H, PIX, K, UNPAINTED, MIN_BUDGET, MAX_BUDGET, RECT, ELLIPSE, TRIANGLE, PIC_C, VEC_SIZE, setGrid,
  grid: () => ({ CELL, GX, GY, BRANCHES, BRANCH_AT, MASK_SIZE }), LESSONS, SLOT_NAMES, mulberry32, cover, boxFromAction, scene, render, weights, score, match, picture, needed,
  vector, actionMask, applyStroke, palette, hsv, makeTorchBrain, makeUnityBrain, unpackBrain, f16, Painting };
if (typeof module !== "undefined") module.exports = api;

// Board Builders: the game and the trained pair, in plain JavaScript.
// A copy of python_board_builders (board_builders/rules.py, puzzle.py v2 rules, generator.py,
// scoring.py, obs.py, brain.py "step" heads, play.py order protocol), checked against a fixture
// the Python wrote (test.js). Runs in the page and in Node.
"use strict";

// ---------- rules ----------
// Elements: 0 rock, 1 paper, 2 scissors, 3 spock, 4 lizard. a beats b when (a - b) % 5 is 1 or 3.
const N_EL = 5, N_POS = 6, COLS = 3;
const ELEMENTS = ["rock", "paper", "scissors", "spock", "lizard"];
const VERBS = { "2,1": "cuts", "1,0": "covers", "0,4": "crushes", "4,3": "poisons", "3,2": "smashes",
  "2,4": "decapitates", "4,1": "eats", "1,3": "disproves", "3,0": "vaporizes", "0,2": "crushes" };
const beats = (a, b) => { const d = (((a - b) % N_EL) + N_EL) % N_EL; return d === 1 || d === 3; };
// A socket keyed to element k accepts the two elements that beat it.
const accepts = (k) => [(k + 1) % N_EL, (k + 3) % N_EL];
const fits = (k, e) => accepts(k).includes(e);
const EDGES = [[0, 1], [1, 2], [3, 4], [4, 5], [0, 3], [1, 4], [2, 5]];
const LABELS = "ABCDEF";

// The v2 rules (the pair trained on these)
const RULES = { perf: [4, 8], power: [1, 6], heat: [1, 6], limitPerSocket: [2.0, 3.5],
  win: 2.0, loss: 0.25, traceBonus: 0.5, stockElements: 2, traceProb: 0.6, shelf: [12, 15] };
const MAX_SHELF = 15, LIMIT_SCALE = 30, PART_POWER_MAX = 6, PART_HEAT_MAX = 6, PART_PERF_MAX = 10;

function multipliers(p) {
  const w = p.workload;
  return [0, 1, 2, 3, 4].map((e) => (beats(e, w) ? p.win_mult : beats(w, e) ? p.loss_mult : 1.0));
}

// ---------- scoring ----------
// assignment: 6 shelf indices (-1 = empty). Mirrors scoring.score_batch / breakdown.
function breakdown(p, a) {
  const mult = multipliers(p);
  const base = new Array(N_POS).fill(0), bonus = new Array(N_POS).fill(0), m = new Array(N_POS).fill(0);
  for (let q = 0; q < N_POS; q++) if (a[q] >= 0) { m[q] = mult[p.shelf[a[q]].element]; base[q] = p.shelf[a[q]].perf * m[q]; }
  const wins = [];
  EDGES.forEach(([u, v], e) => {
    if (!p.traces[e] || a[u] < 0 || a[v] < 0) return;
    const eu = p.shelf[a[u]].element, ev = p.shelf[a[v]].element;
    if (beats(eu, ev)) { bonus[u] += p.trace_bonus * base[u]; wins.push([u, v]); }
    else if (beats(ev, eu)) { bonus[v] += p.trace_bonus * base[v]; wins.push([v, u]); }
  });
  let raw = 0, power = 0, heat = 0;
  for (let q = 0; q < N_POS; q++) {
    raw += base[q] + bonus[q];
    if (a[q] >= 0) { power += p.shelf[a[q]].power; heat += p.shelf[a[q]].heat; }
  }
  const brownout = p.power_budget > 0 && power > p.power_budget;
  const throttle = p.heat_limit > 0 && heat > p.heat_limit ? p.heat_limit / heat : 1.0;
  const score = brownout ? 0 : raw * throttle;
  return { assignment: a.slice(), base, bonus, multiplier: m, wins, power, heat, brownout, throttle, score };
}
const score = (p, a) => breakdown(p, a).score;

// The best build using the whole shelf: brute force, in the same order as the Python solver.
function optimal(p, parts) {
  const allowed = parts || p.shelf.map((_, i) => i);
  const positions = [];
  for (let q = 0; q < N_POS; q++) if (p.sockets[q] >= 0) positions.push(q);
  const cands = positions.map((q) => [-1, ...allowed.filter((i) => fits(p.sockets[q], p.shelf[i].element))]);
  let best = { assignment: new Array(N_POS).fill(-1), score: 0 };
  const a = new Array(N_POS).fill(-1), used = new Set();
  (function dfs(k) {
    if (k === positions.length) {
      const s = score(p, a);
      if (s > best.score + 1e-9) best = { assignment: a.slice(), score: s };
      return;
    }
    for (const c of cands[k]) {
      if (c >= 0 && used.has(c)) continue;
      a[positions[k]] = c;
      if (c >= 0) used.add(c);
      dfs(k + 1);
      if (c >= 0) used.delete(c);
    }
    a[positions[k]] = -1;
  })(0);
  return best;
}

// ---------- puzzles ----------
function mulberry32(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const randint = (rnd, lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1));

// A random full-board puzzle (the "traces" stage, v2 rules), like generator.draw. The page's own
// random numbers, so not the Python's puzzles, but drawn the same way. Redrawn if nothing scores.
function generate(rnd) {
  for (;;) {
    const n = randint(rnd, 1, 6);
    const order = [0, 1, 2, 3, 4, 5];
    for (let i = 5; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    const positions = order.slice(0, n).sort((x, y) => x - y);
    const sockets = new Array(N_POS).fill(-1);
    for (const q of positions) sockets[q] = randint(rnd, 0, 4);
    const traces = EDGES.map(([u, v]) => sockets[u] >= 0 && sockets[v] >= 0 && rnd() < RULES.traceProb);
    const m = Math.max(n, randint(rnd, RULES.shelf[0], RULES.shelf[1]));
    const els = positions.map((q) => accepts(sockets[q])[randint(rnd, 0, 1)]);
    const kinds = [0, 1, 2, 3, 4];
    for (let i = 4; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [kinds[i], kinds[j]] = [kinds[j], kinds[i]]; }
    const stocked = kinds.slice(0, RULES.stockElements);
    while (els.length < m) els.push(stocked[randint(rnd, 0, stocked.length - 1)]);
    for (let i = els.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [els[i], els[j]] = [els[j], els[i]]; }
    const limit = () => Math.round(n * (RULES.limitPerSocket[0] + rnd() * (RULES.limitPerSocket[1] - RULES.limitPerSocket[0])));
    const p = {
      sockets, traces, workload: randint(rnd, 0, 4), power_budget: limit(), heat_limit: limit(),
      shelf: els.map((e) => ({ element: e, power: randint(rnd, ...RULES.power), heat: randint(rnd, ...RULES.heat),
        perf: randint(rnd, ...RULES.perf) })),
      win_mult: RULES.win, loss_mult: RULES.loss, trace_bonus: RULES.traceBonus,
    };
    const best = optimal(p);
    if (best.score > 0) return { puzzle: p, best };
  }
}

// ---------- observations (obs.py) ----------
const CFG = { vocab: 8, tokens: 3, turns: 4 };
const MSG_SIZE = CFG.turns * CFG.tokens * CFG.vocab + CFG.turns + 1;
const SHELF_F = 1 + N_EL + 3, ORDER_F = 1 + N_EL;
const BUILDER_IN = N_POS * (1 + N_EL) + EDGES.length + N_EL + 4 + MSG_SIZE;           // 153
const PARTS_IN = MAX_SHELF * SHELF_F + N_POS + MSG_SIZE + N_POS * ORDER_F;            // 278
const ORDER_CTX = N_POS + N_EL + N_POS * (1 + N_EL);                                   // 47
const FILL_CTX = N_POS + N_EL + 3;                                                     // 14

function encodeMessages(x, o, messages, turn) {
  for (let t = 0; t < CFG.turns; t++) for (let k = 0; k < CFG.tokens; k++) {
    const tok = messages[t] ? messages[t][k] : -1;
    if (tok >= 0) x[o + (t * CFG.tokens + k) * CFG.vocab + tok] = 1;
  }
  x[o + CFG.turns * CFG.tokens * CFG.vocab + turn] = 1;
}
function builderObs(p, messages, turn) {
  const x = new Float32Array(BUILDER_IN);
  for (let q = 0; q < N_POS; q++) if (p.sockets[q] >= 0) { x[q * 6] = 1; x[q * 6 + 1 + p.sockets[q]] = 1; }
  let o = 36;
  for (let e = 0; e < EDGES.length; e++) x[o + e] = p.traces[e] ? 1 : 0;
  o += EDGES.length;
  x[o + p.workload] = 1; o += N_EL;
  x[o] = p.power_budget > 0 ? 1 : 0; x[o + 1] = p.power_budget / LIMIT_SCALE;
  x[o + 2] = p.heat_limit > 0 ? 1 : 0; x[o + 3] = p.heat_limit / LIMIT_SCALE; o += 4;
  encodeMessages(x, o, messages, turn);
  return x;
}
function partsObs(p, messages, turn, order) {
  const x = new Float32Array(PARTS_IN);
  p.shelf.forEach((s, i) => {
    const b = i * SHELF_F;
    x[b] = 1; x[b + 1 + s.element] = 1;
    x[b + 6] = s.power / PART_POWER_MAX; x[b + 7] = s.heat / PART_HEAT_MAX; x[b + 8] = s.perf / PART_PERF_MAX;
  });
  let o = MAX_SHELF * SHELF_F;
  const nSockets = p.sockets.filter((k) => k >= 0).length;
  x[o + nSockets - 1] = 1; o += N_POS;
  encodeMessages(x, o, messages, turn); o += MSG_SIZE;
  if (order) for (let q = 0; q < N_POS; q++) if (order[q] >= 0) { x[o + q * ORDER_F] = 1; x[o + q * ORDER_F + 1 + order[q]] = 1; }
  return x;
}

// ---------- the brains (brain.py, step heads) ----------
// Weight layout, as build.py packs it: each layer is weight (out x in, row-major) then bias.
const LAYOUT = [
  ["builder.trunk.0", 256, BUILDER_IN], ["builder.trunk.2", 256, 256], ["builder.msg", CFG.tokens * CFG.vocab, 256],
  ["builder.order_step.0", 128, 256 + ORDER_CTX], ["builder.order_step.2", 3, 128],
  ["parts.trunk.0", 256, PARTS_IN], ["parts.trunk.2", 256, 256], ["parts.msg", CFG.tokens * CFG.vocab, 256],
  ["parts.fill_item.0", 128, 256 + SHELF_F + FILL_CTX], ["parts.fill_item.2", 1, 128],
  ["parts.fill_none.0", 64, 256 + FILL_CTX], ["parts.fill_none.2", 1, 64],
];
const N_WEIGHTS = LAYOUT.reduce((s, [, o, i]) => s + o * i + o, 0);

function layersFrom(flat) {
  if (flat.length !== N_WEIGHTS) throw new Error(`brain has ${flat.length} numbers, expected ${N_WEIGHTS}`);
  const L = {};
  let at = 0;
  for (const [name, out, inp] of LAYOUT) {
    L[name] = { W: flat.subarray(at, at + out * inp), b: flat.subarray(at + out * inp, at + out * inp + out), out, inp };
    at += out * inp + out;
  }
  return L;
}
function halfToFloat(h) {
  const s = h >> 15, e = (h >> 10) & 31, f = h & 1023;
  const v = e === 0 ? f * 5.960464477539063e-8 : e === 31 ? (f ? NaN : Infinity) : (1 + f / 1024) * Math.pow(2, e - 15);
  return s ? -v : v;
}
// base64 of little-endian float16 -> Float32Array
function decodeHalf(b64, atob) {
  const bin = atob(b64), n = bin.length >> 1, out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = halfToFloat(bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8));
  return out;
}

function dense(L, x, relu) {
  const y = new Float32Array(L.out);
  for (let o = 0; o < L.out; o++) {
    let s = L.b[o];
    const row = o * L.inp;
    for (let i = 0; i < L.inp; i++) s += L.W[row + i] * x[i];
    y[o] = relu && s < 0 ? 0 : s;
  }
  return y;
}
const cat = (...xs) => { const n = xs.reduce((s, x) => s + x.length, 0), y = new Float32Array(n); let o = 0; for (const x of xs) { y.set(x, o); o += x.length; } return y; };
const argmax = (xs) => { let b = 0; for (let i = 1; i < xs.length; i++) if (xs[i] > xs[b]) b = i; return b; };
const softmax = (xs) => { const m = Math.max(...xs), e = xs.map((v) => Math.exp(v - m)), s = e.reduce((a, b) => a + b, 0); return e.map((v) => v / s); };

function makePair(flat) {
  const L = layersFrom(flat);
  const trunk = (who, x) => dense(L[who + ".trunk.2"], dense(L[who + ".trunk.0"], x, true), true);
  const msgLogits = (who, h) => {
    const z = dense(L[who + ".msg"], h, false), out = [];
    for (let k = 0; k < CFG.tokens; k++) out.push(Array.from(z.subarray(k * CFG.vocab, (k + 1) * CFG.vocab)));
    return out;
  };
  return {
    builderTalk(p, messages, turn) { return msgLogits("builder", trunk("builder", builderObs(p, messages, turn))); },
    partsTalk(p, messages, turn) { return msgLogits("parts", trunk("parts", partsObs(p, messages, turn, null))); },
    trunk,
    orderLogits(h, ctx) { return Array.from(dense(L["builder.order_step.2"], dense(L["builder.order_step.0"], cat(h, ctx), true), false)); },
    fillLogits(h, items, ctx) {
      const out = [];
      for (let i = 0; i < MAX_SHELF; i++) {
        const z = dense(L["parts.fill_item.2"], dense(L["parts.fill_item.0"], cat(h, items.subarray(i * SHELF_F, (i + 1) * SHELF_F), ctx), true), false);
        out.push(z[0]);
      }
      out.push(dense(L["parts.fill_none.2"], dense(L["parts.fill_none.0"], cat(h, ctx), true), false)[0]);
      return out;
    },
  };
}

// One whole round, played greedily (play.py with greedy=True). Returns every step for the page.
// scramble: a function giving a random token; each sent token is swapped for one before it's heard.
function playRound(pair, p, scramble) {
  const messages = [], heard = [], talkOdds = [];
  for (let t = 0; t < CFG.turns; t++) {
    const logits = t % 2 === 0 ? pair.builderTalk(p, heard, t) : pair.partsTalk(p, heard, t);
    const said = logits.map(argmax);
    messages.push(said);
    talkOdds.push(logits.map(softmax));
    heard.push(scramble ? said.map(() => scramble()) : said);
  }
  // The Builder orders, socket by socket (play._finish_order, step 1)
  const hB = pair.trunk("builder", builderObs(p, heard, CFG.turns));
  const soFar = new Float32Array(N_POS * (1 + N_EL));
  const order = new Array(N_POS).fill(-1);
  for (let q = 0; q < N_POS; q++) {
    if (p.sockets[q] < 0) continue;
    const ctx = new Float32Array(ORDER_CTX);
    ctx[q] = 1;
    ctx[N_POS + p.sockets[q]] = 1;
    ctx.set(soFar, N_POS + N_EL);
    const c = argmax(pair.orderLogits(hB, ctx));
    if (c > 0) { order[q] = accepts(p.sockets[q])[c - 1]; soFar[q * 6 + 1 + order[q]] = 1; } else soFar[q * 6] = 1;
  }
  // The Parts Room fills each line, seeing what it has already sent (step 2)
  const obsP = partsObs(p, heard, CFG.turns, order);
  const hP = pair.trunk("parts", obsP);
  const items = obsP.subarray(0, MAX_SHELF * SHELF_F);
  const used = new Set(), assignment = new Array(N_POS).fill(-1);
  let powerSent = 0, heatSent = 0;
  for (let q = 0; q < N_POS; q++) {
    const want = order[q];
    if (want < 0) continue;
    let left = 0;
    for (let r = q; r < N_POS; r++) if (order[r] >= 0) left++;
    const ctx = new Float32Array(FILL_CTX);
    ctx[q] = 1; ctx[N_POS + want] = 1;
    ctx[N_POS + N_EL] = powerSent / LIMIT_SCALE; ctx[N_POS + N_EL + 1] = heatSent / LIMIT_SCALE; ctx[N_POS + N_EL + 2] = left / N_POS;
    const z = pair.fillLogits(hP, items, ctx);
    for (let i = 0; i < MAX_SHELF; i++) if (!(i < p.shelf.length && p.shelf[i].element === want && !used.has(i))) z[i] = -1e9;
    const pick = argmax(z);
    if (pick < MAX_SHELF) { assignment[q] = pick; used.add(pick); powerSent += p.shelf[pick].power; heatSent += p.shelf[pick].heat; }
  }
  return { messages, heard, talkOdds, order, assignment, build: breakdown(p, assignment) };
}

const api = { N_EL, N_POS, COLS, ELEMENTS, VERBS, EDGES, LABELS, RULES, CFG, MAX_SHELF, N_WEIGHTS, LAYOUT,
  beats, accepts, fits, multipliers, breakdown, score, optimal, generate, mulberry32,
  builderObs, partsObs, decodeHalf, makePair, playRound, softmax, argmax };
if (typeof module !== "undefined") module.exports = api;
else if (typeof window !== "undefined") window.BB = api;

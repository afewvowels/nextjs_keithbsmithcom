// Fingerspell: the hand, the spelling timeline and the brain, in plain JavaScript.
// The same math as FingerspellHand.cs, FingerspellShapes.cs and FingerspellAgent.cs in
// unity_ml-agents_exhibits (and sim/fingerspell/hand.py there): change them together, or the brain will be
// signing with a different hand from the one it learned.
//
// Units are metres and degrees in Unity's frame: elbow at the origin, forearm up +Y, +X the viewer's
// right, the camera looking along +Z, so this right hand shows its palm to the camera (palm normal −Z).
"use strict";

// Observations: 195 for brains up to fingerspell-05; 270 from fingerspell-06, which also sees the target joint
// angles (now, +0.25 s, +0.5 s). makeBrain works out which from the weights; observe() fills either.
const JOINTS = 25, KEYPOINTS = 10, OBS_SIZE = 195, OBS_SIZE_ANGLES = 270, DT = 0.02, DECISION_PERIOD = 2;
const JOINT_NAMES = [
  "armTilt", "armPitch", "armTwist", "wristFlex", "wristSide",
  "thumbSweep", "thumbLift", "thumbMcp", "thumbIp",
  "indexSpread", "indexMcp", "indexPip", "indexDip", "middleSpread", "middleMcp", "middlePip", "middleDip",
  "ringSpread", "ringMcp", "ringPip", "ringDip", "pinkySpread", "pinkyMcp", "pinkyPip", "pinkyDip",
];
const LOW = [-30, -20, -100, -60, -25, -30, -10, -10, -20, -20, -20, 0, 0, -20, -20, 0, 0, -20, -20, 0, 0, -20, -20, 0, 0];
const HIGH = [90, 90, 100, 70, 30, 70, 90, 70, 90, 25, 100, 115, 85, 25, 100, 115, 85, 25, 100, 115, 85, 25, 100, 115, 85];
const MAX_SPEED = [160, 160, 240, 300, 240, 400, 400, 500, 500, 300, 500, 600, 600, 300, 500, 600, 600, 300, 500, 600, 600, 300, 500, 600, 600];
const GAIN = 14, SPIN_UP = 0.06;

const FOREARM = 0.26;
const KNUCKLE = [[0.027, 0.093, 0], [0.008, 0.097, 0], [-0.011, 0.093, 0], [-0.028, 0.083, 0]];
const SPLAY = [4, 0, -4, -9];
const LENGTHS = [[0.042, 0.025, 0.019], [0.046, 0.029, 0.020], [0.043, 0.027, 0.019], [0.034, 0.020, 0.018]];
const RADII = [0.0095, 0.0088, 0.0080];
const THUMB_BASE = [0.022, 0.020, -0.008];
const THUMB_LENGTHS = [0.042, 0.031, 0.026];
const THUMB_RADII = [0.0125, 0.0105, 0.0095];
const THUMB_SPLAY = 40, THUMB_ROLL = 60, ARM_RADIUS = 0.024;

/* ---------- 3 x 3 rotations, row-major (the same as hand.py's numpy matrices) ---------- */
const D2R = Math.PI / 180;
function rx(a) { a *= D2R; const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, c, -s, 0, s, c]; }
function ry(a) { a *= D2R; const c = Math.cos(a), s = Math.sin(a); return [c, 0, s, 0, 1, 0, -s, 0, c]; }
function rz(a) { a *= D2R; const c = Math.cos(a), s = Math.sin(a); return [c, -s, 0, s, c, 0, 0, 0, 1]; }
function mm(a, b) {
  const o = new Array(9);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++)
    o[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c];
  return o;
}
function mv(m, v) {
  return [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
}
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const up = (len) => [0, len, 0];

/**
 * Forward kinematics. Returns { wrist, forearm (R), palm (R), segA, segB, segR (15 digit segments: thumb 0–2,
 * index 3–5, middle 6–8, ring 9–11, pinky 12–14), keypoints (5 tips, thumb first, then 5 middle joints),
 * palmNormal, palmUp }.
 */
function solve(q) {
  const arm = mm(mm(rz(-q[0]), rx(-q[1])), ry(q[2]));
  const wrist = mv(arm, up(FOREARM));
  const R = mm(mm(arm, rx(-q[3])), rz(-q[4]));
  const segA = [], segB = [], segR = [], kp = new Array(KEYPOINTS);

  const lift = q[6];
  let Rt = mm(mm(mm(mm(R, rz(-THUMB_SPLAY)), rz(q[5])), rx(-lift)), ry(THUMB_ROLL - 0.3 * lift));
  const p0 = add(wrist, mv(R, THUMB_BASE));
  const p1 = add(p0, mv(Rt, up(THUMB_LENGTHS[0])));
  Rt = mm(Rt, rx(-q[7]));
  const p2 = add(p1, mv(Rt, up(THUMB_LENGTHS[1])));
  Rt = mm(Rt, rx(-q[8]));
  const p3 = add(p2, mv(Rt, up(THUMB_LENGTHS[2])));
  segA.push(p0, p1, p2); segB.push(p1, p2, p3); segR.push(...THUMB_RADII);
  kp[0] = p3; kp[5] = p2;

  for (let f = 0; f < 4; f++) {
    const j = 9 + f * 4;
    let Rf = mm(mm(R, rz(-(SPLAY[f] + q[j]))), rx(-q[j + 1]));
    const a = add(wrist, mv(R, KNUCKLE[f]));
    const b = add(a, mv(Rf, up(LENGTHS[f][0])));
    Rf = mm(Rf, rx(-q[j + 2]));
    const c = add(b, mv(Rf, up(LENGTHS[f][1])));
    Rf = mm(Rf, rx(-q[j + 3]));
    const d = add(c, mv(Rf, up(LENGTHS[f][2])));
    segA.push(a, b, c); segB.push(b, c, d); segR.push(...RADII);
    kp[1 + f] = d; kp[6 + f] = b;
  }
  return { wrist, forearm: arm, palm: R, segA, segB, segR, keypoints: kp, palmNormal: mv(R, [0, 0, -1]), palmUp: mv(R, [0, 1, 0]) };
}

function segDist(p1, q1, p2, q2) {
  const d1 = [q1[0] - p1[0], q1[1] - p1[1], q1[2] - p1[2]], d2 = [q2[0] - p2[0], q2[1] - p2[1], q2[2] - p2[2]];
  const r = [p1[0] - p2[0], p1[1] - p2[1], p1[2] - p2[2]];
  const dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  const a = dot(d1, d1), e = dot(d2, d2), f = dot(d2, r), c = dot(d1, r), b = dot(d1, d2);
  const cl = (x) => Math.min(1, Math.max(0, x));
  const den = a * e - b * b;
  let s = den > 1e-12 ? cl((b * f - c * e) / den) : 0, t = (b * s + f) / e;
  if (t < 0) { t = 0; s = cl(-c / a); } else if (t > 1) { t = 1; s = cl((b - c) / a); }
  return Math.hypot(p1[0] + d1[0] * s - p2[0] - d2[0] * t, p1[1] + d1[1] * s - p2[1] - d2[1] * t, p1[2] + d1[2] * s - p2[2] - d2[2] * t);
}

/** Deepest overlap (m) between capsules of different digits. */
function overlap(p) {
  let worst = 0;
  for (let i = 0; i < 15; i++) for (let j = i + 1; j < 15; j++) {
    if (((i / 3) | 0) === ((j / 3) | 0)) continue;
    worst = Math.max(worst, p.segR[i] + p.segR[j] - segDist(p.segA[i], p.segB[i], p.segA[j], p.segB[j]));
  }
  return worst;
}

/* ---------- The hand's joints: position targets, speed limits, a little inertia ---------- */
class Hand {
  constructor() { this.angle = new Float64Array(JOINTS); this.speed = new Float64Array(JOINTS); this.target = new Float64Array(JOINTS); }
  setPose(q) { for (let i = 0; i < JOINTS; i++) { this.angle[i] = this.target[i] = clamp(q[i], LOW[i], HIGH[i]); this.speed[i] = 0; } }
  setTargets(a) { for (let i = 0; i < JOINTS; i++) this.target[i] = LOW[i] + (HIGH[i] - LOW[i]) * (clamp(a[i], -1, 1) + 1) * 0.5; }
  step(dt) {
    for (let i = 0; i < JOINTS; i++) {
      const want = clamp((this.target[i] - this.angle[i]) * GAIN, -MAX_SPEED[i], MAX_SPEED[i]);
      const maxChange = MAX_SPEED[i] / SPIN_UP * dt;
      this.speed[i] += clamp(want - this.speed[i], -maxChange, maxChange);
      this.angle[i] += this.speed[i] * dt;
      if (this.angle[i] < LOW[i]) { this.angle[i] = LOW[i]; this.speed[i] = 0; }
      else if (this.angle[i] > HIGH[i]) { this.angle[i] = HIGH[i]; this.speed[i] = 0; }
    }
  }
}
const normalize = (i, deg) => (deg - LOW[i]) / (HIGH[i] - LOW[i]) * 2 - 1;
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

/* ---------- Handshapes.json ---------- */
function prepareShapes(json) {
  const shapes = json.shapes.map((s) => {
    const q = [s.armTilt, s.armPitch, s.armTwist, s.wristFlex, s.wristSide, s.thumbSweep, s.thumbLift, s.thumbMcp, s.thumbIp];
    for (const f of [s.index, s.middle, s.ring, s.pinky]) q.push(f.spread, f.mcp, f.pip, f.dip);
    return { letter: s.letter, angles: q, overlap: overlap(solve(q)) };
  });
  shapes.indexOf = (letter) => shapes.findIndex((s) => s.letter.toUpperCase() === letter.toUpperCase());
  return shapes;
}

/* ---------- The timeline: what to sign, when ---------- */
const smooth = (x) => x * x * (3 - 2 * x);
const invLerp = (a, b, v) => clamp((v - a) / (b - a), 0, 1);

class Timeline {
  constructor() { this.entries = []; }
  get end() { const e = this.entries[this.entries.length - 1]; return e ? e.start + e.duration : 0; }
  clear() { this.entries = []; }
  add(shape, letter, duration, motion = null) { this.entries.push({ shape, letter, start: this.end, duration, motion }); }
  indexAt(t) {
    if (!this.entries.length) return -1;
    for (let i = this.entries.length - 1; i >= 0; i--) if (t >= this.entries[i].start) return i;
    return 0;
  }
  targetAt(shapes, t, q) {
    const i = this.indexAt(t);
    if (i < 0) return q;
    const e = this.entries[i];
    const base = shapes[e.shape].angles;
    for (let j = 0; j < JOINTS; j++) q[j] = base[j];
    const u = clamp((t - e.start) / Math.max(e.duration, 1e-3), 0, 1);
    if (e.motion === "J") {
      const s = smooth(invLerp(0.1, 0.75, u));
      q[2] += -90 * s; q[4] += -15 * s; q[1] += 12 * Math.sin(Math.PI * s);
    } else if (e.motion === "Z") {
      const s = invLerp(0.05, 0.85, u) * 3;
      let x, y;
      if (s < 1) { x = -1 + 2 * smooth(s); y = 1; }
      else if (s < 2) { const k = smooth(s - 1); x = 1 - 2 * k; y = 1 - 2 * k; }
      else { x = -1 + 2 * smooth(Math.min(s - 2, 1)); y = -1; }
      q[0] += -9 * x; q[1] += 9 * (1 - y); q[3] += -6 * (1 - y);
    } else if (e.motion === "B") {
      q[1] += 10 * Math.sin(Math.PI * invLerp(0.15, 0.55, u));
    }
    for (let j = 0; j < JOINTS; j++) q[j] = clamp(q[j], LOW[j], HIGH[j]);
    return q;
  }
  /** Letters A–Z are signed, spaces become a short Rest, anything else is skipped. As FingerspellTimeline.Spell. */
  spell(shapes, message, hold, leadIn = true) {
    this.clear();
    const rest = shapes.indexOf("Rest");
    if (leadIn && rest >= 0) this.add(rest, " ", 0.4);
    let prev = "";
    for (const raw of message.toUpperCase()) {
      if (raw === " " || raw === "\n") { if (prev !== " " && rest >= 0) this.add(rest, " ", hold * 0.8); prev = " "; continue; }
      if (raw < "A" || raw > "Z") continue;
      const s = shapes.indexOf(raw);
      if (s < 0) continue;
      const m = raw === "J" ? "J" : raw === "Z" ? "Z" : raw === prev ? "B" : null;
      this.add(s, raw, m === "J" || m === "Z" ? hold * 1.8 : hold, m);
      prev = raw;
    }
    if (rest >= 0) this.add(rest, " ", 1);
  }
}

/* ---------- The agent: observations exactly as FingerspellAgent.CollectObservations ---------- */
const LOOKAHEAD = [0, 0.25, 0.5], CENTRE = [0, 0.33, 0], UNIT = 0.15, GRACE = 0.3;

class Signer {
  constructor(shapes) {
    this.shapes = shapes; this.hand = new Hand(); this.timeline = new Timeline(); this.clock = 0;
    this.q = new Array(JOINTS).fill(0);
    this.pose = solve(this.hand.angle); this.targets = [this.pose, this.pose, this.pose];
    this.action = new Float64Array(JOINTS); this.steps = 0; this.lastMatch = 0;
  }
  refresh() {
    this.pose = solve(this.hand.angle);
    this.targetAngles = LOOKAHEAD.map((dt) => this.timeline.targetAt(this.shapes, this.clock + dt, this.q.slice()));
    this.targets = this.targetAngles.map((q) => solve(q));
  }
  settled() {
    const i = this.timeline.indexAt(this.clock);
    return i < 0 ? 0 : clamp((this.clock - this.timeline.entries[i].start) / GRACE, 0, 1);
  }
  observe(size = OBS_SIZE, out = new Float32Array(size)) {
    let k = 0;
    for (let i = 0; i < JOINTS; i++) out[k++] = normalize(i, this.hand.angle[i]);
    for (let i = 0; i < JOINTS; i++) out[k++] = this.hand.speed[i] / MAX_SPEED[i];
    for (const p of [this.pose, ...this.targets]) {
      for (const v of p.keypoints) for (let c = 0; c < 3; c++) out[k++] = (v[c] - CENTRE[c]) / UNIT;
      for (let c = 0; c < 3; c++) out[k++] = p.palmNormal[c];
      for (let c = 0; c < 3; c++) out[k++] = p.palmUp[c];
    }
    if (size === OBS_SIZE_ANGLES)
      for (const q of this.targetAngles) for (let i = 0; i < JOINTS; i++) out[k++] = normalize(i, q[i]);
    out[k++] = this.settled();
    return out;
  }
  /** One 50 Hz step. decide(obs) → 25 actions, asked every DECISION_PERIOD steps, held in between. */
  step(decide) {
    if (this.steps % DECISION_PERIOD === 0) this.action.set(decide(this.observe(decide.obsSize || OBS_SIZE)));
    this.steps++;
    this.hand.setTargets(this.action);
    this.hand.step(DT);
    this.clock += DT;
    this.refresh();
    // How well the current letter is formed, as the training reward measures it (0..1)
    const t = this.targets[0];
    let err = 0;
    for (let i = 0; i < KEYPOINTS; i++) {
      const a = this.pose.keypoints[i], b = t.keypoints[i];
      err += Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    }
    err /= KEYPOINTS;
    const dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
    const match = 0.2 * Math.exp(-err / 0.15) + 0.4 * Math.exp(-err / 0.05) + 0.4 * Math.exp(-err / 0.01);
    const facing = ((dot(this.pose.palmNormal, t.palmNormal) + 1) / 2) ** 2 * (dot(this.pose.palmUp, t.palmUp) + 1) / 2;
    this.lastMatch = match * facing;
    this.lastError = err;
    return this.lastMatch;
  }
  spell(message, hold) { this.timeline.spell(this.shapes, message, hold); this.clock = 0; this.refresh(); }
  /** The "perfect signer": asks for the target 0.1 s ahead (FingerspellAgent.Heuristic). */
  teacher() {
    const q = this.timeline.targetAt(this.shapes, this.clock + 0.1, this.q.slice());
    return q.map((v, i) => normalize(i, v));
  }
}

/* ---------- The brain: ML-Agents PPO, 195 → 256 → 256 → 256 (swish) → 25 means ---------- */
// Weights in order: normalizer mean (obs), normalizer divisor (obs), then each layer's weight and bias.
// Deterministic: the mean, clipped to ±3 and divided by 3, as the exported model's deterministic output.
function makeBrain(w, hidden = 256) {
  // the number of observations, from the number of weights (2n for the normalizer + hidden × n for layer 1)
  const fixed = hidden + 2 * (hidden * hidden + hidden) + JOINTS * hidden + JOINTS;
  const OBS = (w.length - fixed) / (2 + hidden);
  if (OBS !== OBS_SIZE && OBS !== OBS_SIZE_ANGLES) throw new Error(`brain has ${w.length} numbers: not a Fingerspell brain`);
  let o = 0;
  const take = (n) => { const a = w.subarray(o, o + n); o += n; return a; };
  const mean = take(OBS), div = take(OBS);
  const W1 = take(hidden * OBS), b1 = take(hidden), W2 = take(hidden * hidden), b2 = take(hidden);
  const W3 = take(hidden * hidden), b3 = take(hidden), Wm = take(JOINTS * hidden), bm = take(JOINTS);
  if (o !== w.length) throw new Error(`brain has ${w.length} numbers, expected ${o}`);
  const x = new Float32Array(OBS), h1 = new Float32Array(hidden), h2 = new Float32Array(hidden), h3 = new Float32Array(hidden);
  const out = new Float64Array(JOINTS);
  const swish = (v) => v / (1 + Math.exp(-v));
  function layer(W, b, inp, n, m, dst) {
    for (let j = 0; j < n; j++) {
      let s = b[j]; const r = j * m;
      for (let i = 0; i < m; i++) s += W[r + i] * inp[i];
      dst[j] = swish(s);
    }
  }
  function decide(obs) {
    for (let i = 0; i < OBS; i++) x[i] = clamp((obs[i] - mean[i]) / div[i], -5, 5);
    layer(W1, b1, x, hidden, OBS, h1);
    layer(W2, b2, h1, hidden, hidden, h2);
    layer(W3, b3, h2, hidden, hidden, h3);
    for (let j = 0; j < JOINTS; j++) {
      let s = bm[j]; const r = j * hidden;
      for (let i = 0; i < hidden; i++) s += Wm[r + i] * h3[i];
      out[j] = clamp(s, -3, 3) / 3;
    }
    return out;
  }
  decide.obsSize = OBS;
  return decide;
}

function f16ToF32(u) {
  const out = new Float32Array(u.length);
  for (let i = 0; i < u.length; i++) {
    const h = u[i], s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 31, f = h & 1023;
    out[i] = e === 0 ? s * f * 2 ** -24 : e === 31 ? (f ? NaN : s * Infinity) : s * (1 + f / 1024) * 2 ** (e - 15);
  }
  return out;
}

if (typeof module !== "undefined")
  module.exports = { JOINTS, JOINT_NAMES, LOW, HIGH, MAX_SPEED, OBS_SIZE, OBS_SIZE_ANGLES, DT, KEYPOINTS, ARM_RADIUS, solve, overlap, Hand,
    prepareShapes, Timeline, Signer, makeBrain, f16ToF32, normalize };

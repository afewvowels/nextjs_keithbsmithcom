/* Infinite Road's world (RoadBuilder.cs + CarAgent.cs, line for line) and its trained brain.
   Shared by the page and by the Node test. Unity's frame: x right, y up, z forward. */
"use strict";
const R = {
  Dt: 0.02, DecisionPeriod: 5, MaxStep: 3000,
  // RoadBuilder
  LeadIn: 12, SegMin: 18, SegMax: 30, MinSegments: 3, MaxSegments: 12,
  MaxTurnPerNode: 50, MaxHeading: 80, MaxHillStep: 2.5,
  WidthEasy: [9, 11], WidthHard: [5.5, 7], RunOut: 15, Spacing: 0.5, Window: 40,
  // CarAgent
  MaxSpeed: 20, Acceleration: 10, BrakeDecel: 25, ReverseMaxSpeed: 4, Drag: 0.3,
  MaxSteerAngle: 30, SteerRate: 3, WheelBase: 2.6, MaxLateralAccel: 11,
  StartLateralJitter: 0.3, StartHeadingJitter: 10,
  LookAhead: [4, 8, 14, 22, 32, 45],
  StuckCheckInterval: 150, StuckMinProgress: 3,
};
R.ObservationSize = 5 + 2 * R.LookAhead.length;
const DEG = Math.PI / 180;
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const range = (rnd, a, b) => a + (b - a) * rnd();
const deltaAngle = (a, b) => { let d = (b - a) % 360; if (d > 180) d -= 360; if (d < -180) d += 360; return d; };   // Mathf.DeltaAngle

/* ---------------- RoadBuilder ---------------- */
function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t, o = [0, 0, 0];
  for (let k = 0; k < 3; k++)
    o[k] = 0.5 * (2 * p1[k] + (p2[k] - p0[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * t3);
  return o;
}
const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

function generateRoad(rnd, difficulty) {
  difficulty = clamp(difficulty, 0, 1);
  // control points
  const ctrl = [[0, 0, 0], [0, 0, R.LeadIn]];
  let p = [0, 0, R.LeadIn], heading = 0;
  const segments = Math.round(lerp(R.MinSegments, R.MaxSegments, difficulty));
  const turn = R.MaxTurnPerNode * difficulty, hill = R.MaxHillStep * difficulty;
  for (let i = 0; i < segments; i++) {
    heading = clamp(heading + range(rnd, -turn, turn), -R.MaxHeading, R.MaxHeading);
    const len = range(rnd, R.SegMin, R.SegMax);
    p = [p[0] + Math.sin(heading * DEG) * len, p[1] + range(rnd, -hill, hill), p[2] + Math.cos(heading * DEG) * len];
    ctrl.push(p);
  }
  p = [p[0] + Math.sin(heading * DEG) * R.RunOut, p[1], p[2] + Math.cos(heading * DEG) * R.RunOut];
  ctrl.push(p);

  // dense Catmull-Rom
  const n = ctrl.length, dense = [];
  for (let i = 0; i < n - 1; i++) {
    const p0 = i === 0 ? ctrl[0].map((v, k) => 2 * v - ctrl[1][k]) : ctrl[i - 1];
    const p1 = ctrl[i], p2 = ctrl[i + 1];
    const p3 = i + 2 < n ? ctrl[i + 2] : ctrl[n - 1].map((v, k) => 2 * v - ctrl[n - 2][k]);
    const steps = Math.max(4, Math.ceil(dist3(p1, p2) / (R.Spacing * 0.25)));
    for (let s = 0; s < steps; s++) dense.push(catmullRom(p0, p1, p2, p3, s / steps));
  }
  dense.push(ctrl[n - 1]);

  // even resample
  const pts = [dense[0]];
  let travelled = 0, next = R.Spacing;
  for (let i = 1; i < dense.length; i++) {
    const d = dist3(dense[i - 1], dense[i]);
    if (d <= 0) continue;
    while (travelled + d >= next) {
      const t = (next - travelled) / d, a = dense[i - 1], b = dense[i];
      pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
      next += R.Spacing;
    }
    travelled += d;
  }
  const tans = pts.map((_, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const v = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], m = Math.hypot(v[0], v[1], v[2]);
    return [v[0] / m, v[1] / m, v[2] / m];
  });
  const length = (pts.length - 1) * R.Spacing;
  const w = [lerp(R.WidthEasy[0], R.WidthHard[0], difficulty), lerp(R.WidthEasy[1], R.WidthHard[1], difficulty)];
  const halfWidth = range(rnd, w[0], w[1]) * 0.5;
  return { pts, tans, length, halfWidth, finish: Math.max(R.Spacing, length - R.RunOut * 0.6) };
}

function rightOf(t) { const m = Math.hypot(t[0], t[2]); return [t[2] / m, 0, -t[0] / m]; }
const pointIdx = (road, i) => road.pts[clamp(i, 0, road.pts.length - 1)];
const tangentIdx = (road, i) => road.tans[clamp(i, 0, road.tans.length - 1)];
function pointAt(road, d) {
  const f = clamp(d / R.Spacing, 0, road.pts.length - 1), i = Math.min(Math.floor(f), road.pts.length - 2), t = f - i;
  const a = road.pts[i], b = road.pts[i + 1];
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}
function tangentAt(road, d) { return road.tans[Math.round(clamp(d / R.Spacing, 0, road.pts.length - 1))]; }
function closestIndex(road, pos, hint) {
  const lo = Math.max(0, hint - R.Window), hi = Math.min(road.pts.length - 1, hint + R.Window);
  let best = hint, bestSqr = Infinity;
  for (let i = lo; i <= hi; i++) {
    const dx = road.pts[i][0] - pos[0], dz = road.pts[i][2] - pos[2], s = dx * dx + dz * dz;
    if (s < bestSqr) { bestSqr = s; best = i; }
  }
  return best;
}
const headingOf = (t) => Math.atan2(t[0], t[2]) / DEG;

/* ---------------- CarAgent ---------------- */
function makeCar() {
  return { road: null, pos: [0, 0, 0], heading: 0, speed: 0, steer: 0, index: 0, progress: 0, lateral: 0,
    steps: 0, checkStep: 0, checkProgress: 0, finished: false, offRoad: false, stuck: false };
}

function updateTrack(c) {
  const road = c.road;
  c.index = closestIndex(road, c.pos, c.index);
  const p = pointIdx(road, c.index), t = tangentIdx(road, c.index);
  const fm = Math.hypot(t[0], t[2]), fx = t[0] / fm, fz = t[2] / fm;
  const dx = c.pos[0] - p[0], dz = c.pos[2] - p[2], r = rightOf(t);
  c.lateral = dx * r[0] + dz * r[2];
  c.progress = c.index * R.Spacing + dx * fx + dz * fz;
  c.pos[1] = p[1];
}

function beginEpisode(c, rnd, difficulty) {
  c.road = generateRoad(rnd, difficulty);
  c.index = Math.round(3 / R.Spacing);
  const p = pointIdx(c.road, c.index), t = tangentIdx(c.road, c.index), r = rightOf(t);
  const off = range(rnd, -R.StartLateralJitter, R.StartLateralJitter) * c.road.halfWidth;
  c.pos = [p[0] + r[0] * off, p[1], p[2] + r[2] * off];
  c.heading = headingOf(t) + range(rnd, -R.StartHeadingJitter, R.StartHeadingJitter);
  c.speed = 0; c.steer = 0; c.steps = 0;
  c.finished = c.offRoad = c.stuck = false;
  updateTrack(c);
  c.checkStep = 0; c.checkProgress = c.progress;
}

function observe(c, out) {
  const road = c.road;
  out[0] = c.speed / R.MaxSpeed;
  out[1] = c.steer;
  out[2] = clamp(c.lateral / road.halfWidth, -1.5, 1.5);
  out[3] = deltaAngle(c.heading, headingOf(tangentIdx(road, c.index))) / 180;
  out[4] = road.halfWidth / 5;
  const ch = Math.cos(-c.heading * DEG), sh = Math.sin(-c.heading * DEG);   // Quaternion.Euler(0, -heading, 0)
  for (let k = 0; k < R.LookAhead.length; k++) {
    const q = pointAt(road, c.progress + R.LookAhead[k]);
    const x = q[0] - c.pos[0], z = q[2] - c.pos[2];
    out[5 + 2 * k] = (x * ch + z * sh) / 50;
    out[6 + 2 * k] = (-x * sh + z * ch) / 50;
  }
  return out;
}

/** One Academy step: OnActionReceived(steer, throttle). Returns true when the episode ended. */
function step(c, steerIn, throttle) {
  steerIn = clamp(steerIn, -1, 1); throttle = clamp(throttle, -1, 1);
  const dt = R.Dt;
  // Drive
  const ds = steerIn - c.steer, lim = R.SteerRate * dt;
  c.steer += Math.abs(ds) <= lim ? ds : Math.sign(ds) * lim;   // Mathf.MoveTowards
  if (throttle >= 0) c.speed += throttle * (c.speed < 0 ? R.BrakeDecel : R.Acceleration) * dt;
  else c.speed += throttle * (c.speed > 0 ? R.BrakeDecel : R.Acceleration * 0.5) * dt;
  c.speed -= c.speed * R.Drag * dt;
  c.speed = clamp(c.speed, -R.ReverseMaxSpeed, R.MaxSpeed);
  let yawRate = c.speed * Math.tan(c.steer * R.MaxSteerAngle * DEG) / R.WheelBase;
  const grip = R.MaxLateralAccel / Math.max(Math.abs(c.speed), 1);
  yawRate = clamp(yawRate, -grip, grip);
  c.heading += yawRate / DEG * dt;
  c.pos[0] += Math.sin(c.heading * DEG) * c.speed * dt;
  c.pos[2] += Math.cos(c.heading * DEG) * c.speed * dt;

  updateTrack(c);
  c.steps++;
  if (Math.abs(c.lateral) > c.road.halfWidth) { c.offRoad = true; return true; }
  if (c.progress >= c.road.finish) { c.finished = true; return true; }
  if (c.steps - c.checkStep >= R.StuckCheckInterval) {
    if (c.progress - c.checkProgress < R.StuckMinProgress) { c.stuck = true; return true; }
    c.checkStep = c.steps; c.checkProgress = c.progress;
  }
  return c.steps >= R.MaxStep;
}

/* ---------------- The brain ----------------
   ML-Agents PPO policy: 17 observations -> 256 -> 256 swish -> 2 means (steer, throttle).
   Deterministic action = clip(mean, -3, 3) / 3, exactly as the exported .onnx does it. */
function f16ToF32(u16) {
  const out = new Float32Array(u16.length);
  for (let i = 0; i < u16.length; i++) {
    const h = u16[i], s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 0x1f, m = h & 0x3ff;
    out[i] = e === 0 ? s * m * 5.960464477539063e-8 : e === 31 ? (m ? NaN : s * Infinity) : s * (1 + m / 1024) * Math.pow(2, e - 15);
  }
  return out;
}
function makeBrain(weights, meta) {
  const { obs: O, hidden: H, actions: A } = meta;
  let off = 0;
  const take = (n) => { const a = weights.subarray(off, off + n); off += n; return a; };
  const W0 = take(H * O), B0 = take(H), W2 = take(H * H), B2 = take(H), WM = take(A * H), BM = take(A);
  const h1 = new Float32Array(H), h2 = new Float32Array(H);
  const swish = (x) => x / (1 + Math.exp(-x));
  return function decide(x, out) {
    for (let i = 0; i < H; i++) { let s = B0[i]; const r = i * O; for (let j = 0; j < O; j++) s += W0[r + j] * x[j]; h1[i] = swish(s); }
    for (let i = 0; i < H; i++) { let s = B2[i]; const r = i * H; for (let j = 0; j < H; j++) s += W2[r + j] * h1[j]; h2[i] = swish(s); }
    for (let a = 0; a < A; a++) { let s = BM[a]; const r = a * H; for (let j = 0; j < H; j++) s += WM[r + j] * h2[j]; out[a] = clamp(s, -3, 3) / 3; }
    return out;
  };
}

if (typeof module !== "undefined") {
  module.exports = { R, generateRoad, rightOf, pointAt, tangentAt, makeCar, beginEpisode, observe, step, makeBrain, f16ToF32 };
}

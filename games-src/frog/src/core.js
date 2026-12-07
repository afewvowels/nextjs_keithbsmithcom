// Frog: the pond, the flies, the frog and its tongue, the frog's-eye camera picture, and the brain.
// A copy of FrogAgent.cs + FrogPond.cs + FrogSetup.cs (the scene) from unity_ml-agents_exhibits, and the
// same rules as sim/frog/frog_core.js there. No DOM: the page and test.js both use it.
// Units: metres, seconds. Unity's frame: x right, y up, z forward; yaw 0 faces +z; pitch up is positive.
"use strict";

const FROG = {
  dt: 0.02, decisionPeriod: 2, maxStep: 1500,
  headHeight: 0.12, mouthAhead: 0.09,
  maxYawRate: 200, maxPitchRate: 150, minPitch: -10, maxPitch: 60,      // degrees
  windup: 0.08, reach: 1, extendSpeed: 9, retractSpeed: 6,
  catchRadiusEasy: 0.09, catchRadiusHard: 0.055,
  catchReward: 1, flickPenalty: [0, -0.02, -0.05], nearMissReward: 0.25, nearMissRange: 0.3, actionChangePenalty: 0.001,
  // the Eye (FrogSetup.cs): in the head, 3 cm up and 11 cm ahead of the pivot
  eyeUp: 0.03, eyeAhead: 0.11, vFov: 60, near: 0.02, far: 4, view: 84,
};
const POND = {
  minR: 0.35, maxREasy: 0.95, maxRHard: 1.3, minY: 0.12, maxY: 0.85, coneEasy: 25, coneHard: 180,
  maxFlySpeed: 1, lifeMin: 4, lifeMax: 8, leaveSpeed: 1.2, goneR: 2.6, gapMin: 0.3, gapMax: 1.2, maxFlies: 3,
  reedsEasy: 5, reedsHard: 16, reedMinR: 1.5, reedMaxR: 3.2, pads: 6, water: 9.5,
};
const LESSONS = [["Hover", 0], ["Drift", 0.25], ["Buzz", 0.5], ["Zippy", 0.75], ["Pro", 1]];

// Unlit colours of everything the Eye can see (FrogSetup.cs), and the frog's own (lit) colours.
const COL = {
  sky: [0.68, 0.84, 0.95], water: [0.24, 0.44, 0.40], pad: [0.33, 0.62, 0.24], homePad: [0.38, 0.66, 0.27],
  reed: [0.20, 0.40, 0.17], cattail: [0.38, 0.23, 0.12], flyBody: [0.07, 0.07, 0.09], flyEye: [0.65, 0.08, 0.06],
  flyWing: [0.86, 0.91, 0.96], tongue: [0.95, 0.46, 0.55], tip: [0.88, 0.33, 0.45],
  skin: [0.35, 0.68, 0.24], belly: [0.86, 0.88, 0.62], eyeWhite: [0.97, 0.95, 0.85], pupil: [0.04, 0.04, 0.04],
};
/** What the Camera Sensor makes of a colour: 8 bits a channel, then (R + G + B) / 3. */
const grey = (c) => (Math.round(c[0] * 255) + Math.round(c[1] * 255) + Math.round(c[2] * 255)) / 765;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
function wrap(a) { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; }
function frogRng(seed) {
  let s = seed >>> 0 || 1;
  return () => { s += 0x6d2b79f5; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const flyCount = (d) => 1 + Math.floor(d * 2 + 1e-4);
const catchRadius = (d) => lerp(FROG.catchRadiusEasy, FROG.catchRadiusHard, Math.min(1, d * 2));
const flickPenalty = (d) => (d < 0.125 ? FROG.flickPenalty[0] : d < 0.375 ? FROG.flickPenalty[1] : FROG.flickPenalty[2]);

// ---------------------------------------------------------------- affine matrices (3 x 4, row-major)
const D2R = Math.PI / 180;
function mat(r00, r01, r02, tx, r10, r11, r12, ty, r20, r21, r22, tz) { return [r00, r01, r02, tx, r10, r11, r12, ty, r20, r21, r22, tz]; }
function mmul(a, b) {
  const o = new Array(12);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) o[r * 4 + c] = a[r * 4] * b[c] + a[r * 4 + 1] * b[4 + c] + a[r * 4 + 2] * b[8 + c];
    o[r * 4 + 3] = a[r * 4] * b[3] + a[r * 4 + 1] * b[7] + a[r * 4 + 2] * b[11] + a[r * 4 + 3];
  }
  return o;
}
/** Unity's Quaternion.Euler(x, y, z): Z first, then X, then Y. */
function euler(x, y, z) {
  const cx = Math.cos(x * D2R), sx = Math.sin(x * D2R), cy = Math.cos(y * D2R), sy = Math.sin(y * D2R), cz = Math.cos(z * D2R), sz = Math.sin(z * D2R);
  // Ry * Rx * Rz
  return mat(
    cy * cz + sy * sx * sz, -cy * sz + sy * sx * cz, sy * cx, 0,
    cx * sz, cx * cz, -sx, 0,
    -sy * cz + cy * sx * sz, sy * sz + cy * sx * cz, cy * cx, 0);
}
/** Unity's local transform: T * R * S */
function trs(p, e, s) {
  const r = e ? euler(e[0], e[1], e[2]) : mat(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0);
  const sx = s ? s[0] : 1, sy = s ? s[1] : 1, sz = s ? s[2] : 1;
  return mat(r[0] * sx, r[1] * sy, r[2] * sz, p[0], r[4] * sx, r[5] * sy, r[6] * sz, p[1], r[8] * sx, r[9] * sy, r[10] * sz, p[2]);
}
function minv(m) {
  const [a, b, c, tx, d, e, f, ty, g, h, i, tz] = m;
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const det = a * A + b * B + c * C, k = 1 / det;
  const r = [A * k, -(b * i - c * h) * k, (b * f - c * e) * k, B * k, (a * i - c * g) * k, -(a * f - c * d) * k, C * k, -(a * h - b * g) * k, (a * e - b * d) * k];
  return mat(r[0], r[1], r[2], -(r[0] * tx + r[1] * ty + r[2] * tz),
    r[3], r[4], r[5], -(r[3] * tx + r[4] * ty + r[5] * tz),
    r[6], r[7], r[8], -(r[6] * tx + r[7] * ty + r[8] * tz));
}
const apply = (m, p) => [m[0] * p[0] + m[1] * p[1] + m[2] * p[2] + m[3], m[4] * p[0] + m[5] * p[1] + m[6] * p[2] + m[7], m[8] * p[0] + m[9] * p[1] + m[10] * p[2] + m[11]];

// ---------------------------------------------------------------- the pond (FrogPond.cs)
function makePond(rand) {
  return { rand, d: 0, clock: 0, flies: [], reeds: [], pads: [] };
}
const R = (p) => p.rand();
const Rng = (p, a, b) => lerp(a, b, p.rand());

function resetPond(p, difficulty) {
  p.d = clamp(difficulty, 0, 1);
  p.clock = 0;
  const n = Math.min(POND.maxFlies, flyCount(p.d));
  p.flies = [];
  for (let i = 0; i < POND.maxFlies; i++)
    p.flies.push({ state: "away", pos: [0, 0, 0], vel: [0, 0, 0], want: [0, 0, 0], timer: i < n ? (i === 0 ? 0.2 : Rng(p, 0.5, 2)) : Infinity,
      turn: 0, life: 0, speed: 1, phase: Rng(p, 0, 10), yaw: 0, flap: 0 });
  const nReeds = Math.round(lerp(POND.reedsEasy, POND.reedsHard, p.d));
  p.reeds = [];
  for (let i = 0; i < nReeds; i++) {
    const a = Rng(p, 0, 2 * Math.PI), rr = Rng(p, POND.reedMinR, POND.reedMaxR);
    p.reeds.push({ pos: [Math.sin(a) * rr, 0, Math.cos(a) * rr], h: Rng(p, 0.6, 1.3), rot: [Rng(p, -6, 6), Rng(p, 0, 360), Rng(p, -6, 6)] });
  }
  p.pads = [];
  for (let i = 0; i < POND.pads; i++) {
    const a = Rng(p, 0, 2 * Math.PI), rr = Rng(p, 0.6, 3);
    p.pads.push({ pos: [Math.sin(a) * rr, 0, Math.cos(a) * rr], s: Rng(p, 0.7, 1.3), yaw: Rng(p, 0, 360) });
  }
}

function spawnFly(p, f, frogYaw, at) {
  const d = p.d;
  if (at) f.pos = at.slice();
  else {
    const cone = lerp(POND.coneEasy, POND.coneHard, d) * D2R;
    const a = frogYaw + Rng(p, -cone, cone), rad = Rng(p, POND.minR, lerp(POND.maxREasy, POND.maxRHard, d));
    f.pos = [Math.sin(a) * rad, Rng(p, POND.minY, POND.maxY), Math.cos(a) * rad];
  }
  f.vel = [0, 0, 0]; f.want = [0, 0, 0]; f.turn = 0;
  f.life = Rng(p, POND.lifeMin, POND.lifeMax); f.speed = Rng(p, 0.7, 1.2);
  f.state = "buzz";
  f.yaw = Rng(p, 0, 360) * D2R;
}

function flyGone(p, f) { f.state = "away"; f.timer = Rng(p, POND.gapMin, POND.gapMax); }

function pondStep(p, dt, frogYaw) {
  const d = p.d;
  p.clock += dt;
  for (const f of p.flies) {
    if (f.state === "away") { if ((f.timer -= dt) <= 0) spawnFly(p, f, frogYaw); continue; }
    if (f.state === "caught") continue;
    if (f.state === "buzz") {
      f.life -= dt;
      if (f.life <= 0) {
        f.state = "leave";
        let ox = f.pos[0], oz = f.pos[2], ol = Math.hypot(ox, oz);
        if (ol < 1e-3) { ox = 0; oz = 1; ol = 1; }
        f.want = [ox / ol, 0.6, oz / ol];
      } else {
        if ((f.turn -= dt) <= 0) {
          const th = Rng(p, 0, 2 * Math.PI);
          f.want = [Math.cos(th), Rng(p, -0.5, 0.5), Math.sin(th)];
          f.turn = Rng(p, 0.5, 1.5) * lerp(1.6, 0.5, d);
        }
        const hr = Math.max(1e-4, Math.hypot(f.pos[0], f.pos[2])), ux = f.pos[0] / hr, uz = f.pos[2] / hr;
        const maxR = lerp(POND.maxREasy, POND.maxRHard, d);
        const w = f.want.slice();
        if (hr < POND.minR) { w[0] += ux * 2; w[2] += uz * 2; }
        if (hr > maxR) { w[0] -= ux * 2; w[2] -= uz * 2; }
        if (f.pos[1] < POND.minY) w[1] += 2;
        if (f.pos[1] > POND.maxY) w[1] -= 2;
        f.want = w;
      }
    }
    const speed = f.state === "leave" ? POND.leaveSpeed : POND.maxFlySpeed * d * f.speed;
    const wl = Math.hypot(f.want[0], f.want[1], f.want[2]);
    const step = (3 + 6 * d) * dt;
    for (let k = 0; k < 3; k++) {
      const target = wl > 1e-6 ? f.want[k] / wl * speed : 0;
      f.vel[k] += clamp(target - f.vel[k], -step, step);
      f.pos[k] += f.vel[k] * dt;
    }
    if (f.pos[1] < 0.06) f.pos[1] = 0.06;
    if (f.state === "leave" && (Math.hypot(f.pos[0], f.pos[2]) > POND.goneR || f.pos[1] > 2)) flyGone(p, f);
  }
  pondSync(p);
}

/** FrogPond.Sync: turn each fly toward where it's going and flap its wings (it runs twice a step in Unity). */
function pondSync(p) {
  for (const f of p.flies) {
    if (f.state === "away") continue;
    if (f.vel[0] * f.vel[0] + f.vel[2] * f.vel[2] > 1e-4) f.yaw += wrap(Math.atan2(f.vel[0], f.vel[2]) - f.yaw) * 0.3;
    f.flap = f.state === "caught" ? 5 : 35 * Math.sin((p.clock + f.phase) * 140);
  }
}

/** The first catchable fly within radius of segment a..b, and how close any came. */
function touch(p, a, b, radius) {
  let closest = Infinity;
  for (const f of p.flies) {
    if (f.state !== "buzz" && f.state !== "leave") continue;
    const dist = segDist(f.pos, a, b);
    if (dist < closest) closest = dist;
    if (dist < radius) return { fly: f, closest };
  }
  return { fly: null, closest };
}
function segDist(P, A, B) {
  const ab = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], ap = [P[0] - A[0], P[1] - A[1], P[2] - A[2]];
  const L = ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2];
  const s = L > 0 ? clamp((ap[0] * ab[0] + ap[1] * ab[1] + ap[2] * ab[2]) / L, 0, 1) : 0;
  return Math.hypot(ap[0] - ab[0] * s, ap[1] - ab[1] * s, ap[2] - ab[2] * s);
}

// ---------------------------------------------------------------- the frog (FrogAgent.cs)
function makeFrog(seed) {
  const rand = frogRng(seed);
  return { rand, pond: makePond(rand), yaw: 0, pitch: 15 * D2R, phase: "ready", phaseTime: 0, length: 0,
    shotDir: [0, 0, 1], held: null, closest: Infinity, d: 0, step: 0, lastAction: [0, 0],
    catches: 0, flicks: 0, reward: 0, lastCatch: null };
}
function resetFrog(fr, difficulty) {
  fr.d = clamp(difficulty, 0, 1);
  fr.yaw = (fr.rand() * 2 - 1) * Math.PI;
  fr.pitch = 15 * D2R;
  fr.phase = "ready"; fr.length = 0; fr.held = null;
  fr.step = 0; fr.catches = 0; fr.flicks = 0; fr.reward = 0; fr.lastAction = [0, 0];
  resetPond(fr.pond, fr.d);
}
const dirOf = (h, p) => [Math.sin(h) * Math.cos(p), Math.sin(p), Math.cos(h) * Math.cos(p)];
function mouthOf(fr) {
  const d = dirOf(fr.yaw, fr.pitch);
  return [d[0] * FROG.mouthAhead, FROG.headHeight + d[1] * FROG.mouthAhead, d[2] * FROG.mouthAhead];
}

/** The 3 numbers it gets besides the picture. */
function frogVector(fr, out = new Float32Array(3)) {
  const mid = (FROG.minPitch + FROG.maxPitch) / 2, half = (FROG.maxPitch - FROG.minPitch) / 2;
  out[0] = (fr.pitch / D2R - mid) / half;
  out[1] = fr.phase === "ready" ? 0 : 1;
  out[2] = fr.length / FROG.reach;
  return out;
}

/** One step (OnActionReceived). turn, tilt in -1..1; flick 0/1. Returns this step's reward. */
function frogStep(fr, turn, tilt, flick) {
  const dt = FROG.dt;
  let reward = 0;
  turn = clamp(turn, -1, 1); tilt = clamp(tilt, -1, 1);
  reward -= FROG.actionChangePenalty * (Math.abs(turn - fr.lastAction[0]) + Math.abs(tilt - fr.lastAction[1]));
  fr.lastAction[0] = turn; fr.lastAction[1] = tilt;
  fr.lastCatch = null;

  if (flick && fr.phase === "ready") {
    fr.phase = "windup"; fr.phaseTime = 0; fr.length = 0;
    fr.shotDir = dirOf(fr.yaw, fr.pitch);
    fr.closest = Infinity;
    fr.flicks++;
    reward += flickPenalty(fr.d);
  }
  if (fr.phase === "ready") {
    fr.yaw = wrap(fr.yaw + turn * FROG.maxYawRate * D2R * dt);
    fr.pitch = clamp(fr.pitch + tilt * FROG.maxPitchRate * D2R * dt, FROG.minPitch * D2R, FROG.maxPitch * D2R);
  }
  pondStep(fr.pond, dt, fr.yaw);

  const m = mouthOf(fr), s = fr.shotDir;
  if (fr.phase === "windup") {
    if ((fr.phaseTime += dt) >= FROG.windup) fr.phase = "extend";
  } else if (fr.phase === "extend") {
    const prev = fr.length;
    fr.length = Math.min(FROG.reach, fr.length + FROG.extendSpeed * dt);
    const t = touch(fr.pond, [m[0] + s[0] * prev, m[1] + s[1] * prev, m[2] + s[2] * prev],
      [m[0] + s[0] * fr.length, m[1] + s[1] * fr.length, m[2] + s[2] * fr.length], catchRadius(fr.d));
    fr.closest = Math.min(fr.closest, t.closest);
    if (t.fly) {
      t.fly.state = "caught"; fr.held = t.fly; fr.catches++; reward += FROG.catchReward;
      fr.lastCatch = t.fly.pos.slice();
    }
    if (fr.held || fr.length >= FROG.reach) {
      fr.phase = "retract";
      if (!fr.held) reward += FROG.nearMissReward * Math.max(0, 1 - fr.closest / FROG.nearMissRange);
    }
  } else if (fr.phase === "retract") {
    fr.length = Math.max(0, fr.length - FROG.retractSpeed * dt);
    if (fr.held) fr.held.pos = [m[0] + s[0] * fr.length, m[1] + s[1] * fr.length, m[2] + s[2] * fr.length];
    if (fr.length <= 0) {
      if (fr.held) { flyGone(fr.pond, fr.held); fr.held = null; }
      fr.phase = "ready";
    }
  }
  pondSync(fr.pond);
  fr.step++;
  fr.reward += reward;
  return reward;
}

// ---------------------------------------------------------------- the scene, as Unity builds it (FrogSetup.cs)
// Shapes are Unity's primitives: sphere (radius 0.5), cylinder (radius 0.5, y -1..1), capsule (radius 0.5,
// height 2), cube (±0.5). Each part: { kind, m (world matrix), col, lit, eye (seen by the Eye) }.
const SPHERE = 0, CYL = 1, CAPSULE = 2, BOX = 3;

function headMatrix(fr) { return mmul(trs([0, 0, 0], [0, fr.yaw / D2R, 0]), trs([0, FROG.headHeight, 0], [-fr.pitch / D2R, 0, 0])); }
function eyeMatrix(fr) { return mmul(headMatrix(fr), trs([0, FROG.eyeUp, FROG.eyeAhead])); }

/**
 * Everything in the pond. withFrog adds the frog's own (lit) body, which the Eye never sees; gulp (0..1) puffs
 * its throat (the page's touch, not Unity's).
 */
function sceneParts(fr, withFrog, gulp = 0) {
  const parts = [];
  const add = (kind, m, col, eye = true, lit = false) => parts.push({ kind, m, col, eye, lit });
  const p = fr.pond;
  add(CYL, trs([0, 0.006, 0], null, [0.46, 0.006, 0.46]), COL.homePad);
  for (const r of p.reeds) {
    const root = trs(r.pos, r.rot, [1, r.h, 1]);
    add(CYL, mmul(root, trs([0, 0.5, 0], null, [0.018, 0.5, 0.018])), COL.reed);
    add(CAPSULE, mmul(root, trs([0, 0.86, 0], null, [0.045, 0.075, 0.045])), COL.cattail);
    add(BOX, mmul(root, trs([0.05, 0.35, 0], [0, 0, -12], [0.025, 0.7, 0.004])), COL.reed);
  }
  for (const pd of p.pads)
    add(CYL, mmul(trs(pd.pos, [0, pd.yaw, 0], [pd.s, 1, pd.s]), trs([0, 0.004, 0], null, [0.36, 0.004, 0.36])), COL.pad);
  for (const f of p.flies) {
    if (f.state === "away") continue;
    const root = trs(f.pos, [0, f.yaw / D2R, 0]);
    add(SPHERE, mmul(root, trs([0, 0, -0.006], null, [0.034, 0.028, 0.048])), COL.flyBody);
    add(SPHERE, mmul(root, trs([0, 0.002, 0.022], null, [0.024, 0.022, 0.02])), COL.flyBody);
    add(SPHERE, mmul(root, trs([-0.009, 0.005, 0.027], null, [0.013, 0.013, 0.013])), COL.flyEye);
    add(SPHERE, mmul(root, trs([0.009, 0.005, 0.027], null, [0.013, 0.013, 0.013])), COL.flyEye);
    for (const side of [-1, 1]) {
      const pivot = mmul(root, trs([0.008 * side, 0.012, -0.002], side < 0 ? [0, -20, 10 + f.flap] : [0, 20, -10 - f.flap]));
      add(BOX, mmul(pivot, trs([0.022 * side, 0, -0.008], null, [0.044, 0.002, 0.024])), COL.flyWing);
    }
  }
  const head = headMatrix(fr);
  if (fr.phase !== "ready") {
    const mouth = mmul(head, trs([0, 0, FROG.mouthAhead]));
    if (fr.length > 0.005)
      add(CYL, mmul(mouth, mmul(trs([0, 0, 0], null, [1, 1, fr.length]), trs([0, 0, 0.5], [90, 0, 0], [0.022, 0.5, 0.022]))), COL.tongue);
    add(SPHERE, mmul(mouth, trs([0, 0, fr.length], null, [0.042, 0.042, 0.042])), COL.tip);
  }
  if (withFrog) {
    const body = trs([0, 0, 0], [0, fr.yaw / D2R, 0]);
    const b = (pos, s, col, e) => add(SPHERE, mmul(body, trs(pos, e || null, s)), col, false, true);
    b([0, 0.07, -0.03], [0.2, 0.12, 0.24], COL.skin);
    b([0, 0.05, 0], [0.16, 0.08, 0.17], COL.belly);
    for (const sx of [-1, 1]) {
      b([0.095 * sx, 0.045, -0.08], [0.08, 0.065, 0.14], COL.skin, [0, 18 * sx, 0]);
      b([0.12 * sx, 0.015, 0.01], [0.06, 0.02, 0.09], COL.skin);
      b([0.06 * sx, 0.015, 0.09], [0.04, 0.02, 0.05], COL.skin);
    }
    const h = (pos, s, col) => add(SPHERE, mmul(head, trs(pos, null, s)), col, false, true);
    h([0, -0.005, 0.025], [0.17, 0.09, 0.15], COL.skin);
    h([0, -0.03 - 0.012 * gulp, 0.03], [0.14, 0.05 * (1 + 0.7 * gulp), 0.12 * (1 + 0.15 * gulp)], COL.belly);
    for (const sx of [-1, 1]) {
      const eye = mmul(head, trs([0.055 * sx, 0.045, 0.035], null, [0.058, 0.058, 0.058]));
      add(SPHERE, eye, COL.eyeWhite, false, true);
      add(SPHERE, mmul(eye, trs([0.18 * sx, 0.1, 0.35], null, [0.5, 0.55, 0.4])), COL.pupil, false, true);
    }
  }
  return parts;
}

// ---------------------------------------------------------------- the Eye: 84 x 84 grey, as the Camera Sensor sees it
function prepare(parts) {
  const out = [];
  for (const q of parts) {
    if (!q.eye) continue;
    const m = q.m, inv = minv(m);
    const hy = q.kind === CYL || q.kind === CAPSULE ? 1 : 0.5;
    const c0 = Math.hypot(m[0], m[4], m[8]), c1 = Math.hypot(m[1], m[5], m[9]), c2 = Math.hypot(m[2], m[6], m[10]);
    out.push({ kind: q.kind, inv, g: grey(q.col), cx: m[3], cy: m[7], cz: m[11], r: 0.5 * c0 + hy * c1 + 0.5 * c2 });
  }
  return out;
}

/** Nearest hit t (> tmin) of a ray o + t d against a unit Unity primitive in its own space, or Infinity. */
function hitLocal(kind, ox, oy, oz, dx, dy, dz, tmin) {
  let best = Infinity;
  const sphere = (cy) => {
    const py = oy - cy;
    const a = dx * dx + dy * dy + dz * dz, b = ox * dx + py * dy + oz * dz, c = ox * ox + py * py + oz * oz - 0.25;
    const disc = b * b - a * c;
    if (disc < 0) return;
    const sq = Math.sqrt(disc);
    let t = (-b - sq) / a;
    if (t <= tmin) t = (-b + sq) / a;
    if (t > tmin && t < best) best = t;
  };
  const tube = (h) => {
    const a = dx * dx + dz * dz;
    if (a < 1e-12) return;
    const b = ox * dx + oz * dz, c = ox * ox + oz * oz - 0.25, disc = b * b - a * c;
    if (disc < 0) return;
    const sq = Math.sqrt(disc);
    for (const t of [(-b - sq) / a, (-b + sq) / a]) {
      if (t <= tmin || t >= best) continue;
      const y = oy + t * dy;
      if (y >= -h && y <= h) { best = t; return; }
    }
  };
  if (kind === SPHERE) sphere(0);
  else if (kind === CYL) {
    tube(1);
    if (Math.abs(dy) > 1e-12)
      for (const cy of [-1, 1]) {
        const t = (cy - oy) / dy;
        if (t > tmin && t < best) { const x = ox + t * dx, z = oz + t * dz; if (x * x + z * z <= 0.25) best = t; }
      }
  } else if (kind === CAPSULE) { tube(0.5); sphere(-0.5); sphere(0.5); }
  else {
    let t0 = -Infinity, t1 = Infinity;
    for (const [o, d] of [[ox, dx], [oy, dy], [oz, dz]]) {
      if (Math.abs(d) < 1e-12) { if (o < -0.5 || o > 0.5) return Infinity; continue; }
      let a = (-0.5 - o) / d, b = (0.5 - o) / d;
      if (a > b) { const t = a; a = b; b = t; }
      if (a > t0) t0 = a;
      if (b < t1) t1 = b;
    }
    if (t0 <= t1) { const t = t0 > tmin ? t0 : t1 > tmin ? t1 : Infinity; if (t < best) best = t; }
  }
  return best;
}

/**
 * The frog's-eye picture: 84 x 84 grey levels 0..1, row 0 at the top, as ML-Agents hands it to the brain.
 * Rays through pixel centres (no anti-aliasing); t is depth along the view, clipped at 2 cm and 4 m.
 */
function renderEye(fr, out = new Float32Array(FROG.view * FROG.view), parts) {
  const N = FROG.view, tv = Math.tan(FROG.vFov * D2R / 2);
  const cam = eyeMatrix(fr), ex = cam[3], ey = cam[7], ez = cam[11];
  const prims = prepare(parts || sceneParts(fr, false));
  const sky = grey(COL.sky), water = grey(COL.water), half = POND.water / 2;
  for (let v = 0; v < N; v++) {
    const py = tv * (1 - 2 * (v + 0.5) / N);
    for (let u = 0; u < N; u++) {
      const px = tv * (2 * (u + 0.5) / N - 1);
      // camera-space (px, py, 1) to world; t is then the view depth
      const dx = cam[0] * px + cam[1] * py + cam[2], dy = cam[4] * px + cam[5] * py + cam[6], dz = cam[8] * px + cam[9] * py + cam[10];
      let best = FROG.far, g = sky;
      if (dy < 0) {
        const t = -ey / dy;
        if (t >= FROG.near && t < best) {
          const x = ex + t * dx, z = ez + t * dz;
          if (Math.abs(x) <= half && Math.abs(z) <= half) { best = t; g = water; }
        }
      }
      const dd = dx * dx + dy * dy + dz * dz;
      for (const q of prims) {
        // bounding sphere: skip unless the ray passes within r of the part's centre, nearer than best
        const lx = q.cx - ex, ly = q.cy - ey, lz = q.cz - ez;
        const tc = (lx * dx + ly * dy + lz * dz) / dd;
        if (tc + q.r * 2 < FROG.near) continue;
        const px2 = lx - tc * dx, py2 = ly - tc * dy, pz2 = lz - tc * dz;
        if (px2 * px2 + py2 * py2 + pz2 * pz2 > q.r * q.r) continue;
        if (tc - q.r * Math.sqrt(1 / dd) * 2 > best) continue;
        const m = q.inv;
        const t = hitLocal(q.kind,
          m[0] * ex + m[1] * ey + m[2] * ez + m[3], m[4] * ex + m[5] * ey + m[6] * ez + m[7], m[8] * ex + m[9] * ey + m[10] * ez + m[11],
          m[0] * dx + m[1] * dy + m[2] * dz, m[4] * dx + m[5] * dy + m[6] * dz, m[8] * dx + m[9] * dy + m[10] * dz, FROG.near);
        if (t < best) { best = t; g = q.g; }
      }
      out[v * N + u] = g;
    }
  }
  return out;
}

// ---------------------------------------------------------------- the brain
// ML-Agents "simple" visual encoder on 2 stacked frames (16 @ 8x8 stride 4, 32 @ 4x4 stride 2, dense 256, leaky
// ReLU), joined by the 3 numbers, then 2 x 256 swish; out: turn and tilt (mean, clipped to ±3, / 3) and the
// flick branch's two logits. Weights are int8 rows with a float32 scale each (see build.py).
const BRAIN_BLOCKS = [[16, 128], [1, 16], [32, 256], [1, 32], [256, 2592], [1, 256], [256, 259], [1, 256], [256, 256], [1, 256],
  [2, 256], [1, 2], [2, 256], [1, 2]];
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
function makeBrain(w) {
  let o = 0;
  const take = (n) => { const a = w.subarray(o, o + n); o += n; return a; };
  const c1w = take(2048), c1b = take(16), c2w = take(8192), c2b = take(32);
  const d0w = take(256 * 2592), d0b = take(256), s0w = take(256 * 259), s0b = take(256);
  const s2w = take(256 * 256), s2b = take(256), muw = take(512), mub = take(2), bw = take(512), bb = take(2);
  if (o !== w.length) throw new Error(`brain: expected ${o} weights, got ${w.length}`);
  const N = 84, H1 = 20, H2 = 9;
  const a1 = new Float32Array(16 * H1 * H1), a2 = new Float32Array(2592);
  const x = new Float32Array(259), h1 = new Float32Array(256), h2 = new Float32Array(256);
  const lrelu = (v) => (v > 0 ? v : 0.01 * v), swish = (v) => v / (1 + Math.exp(-v));
  const dense = (wt, b, inp, nIn, nOut, out, f) => {
    for (let j = 0; j < nOut; j++) {
      let s = b[j];
      for (let i = 0, row = j * nIn; i < nIn; i++) s += wt[row + i] * inp[i];
      out[j] = f(s);
    }
  };
  /** frames: [older, newer] 84 x 84 grey; vec: 3 numbers -> out { turn, tilt, flick (probability) } */
  return function decide(frames, vec, out = {}) {
    for (let c = 0; c < 16; c++)
      for (let y = 0; y < H1; y++)
        for (let xx = 0; xx < H1; xx++) {
          let s = c1b[c];
          for (let ci = 0; ci < 2; ci++) {
            const img = frames[ci], kb = (c * 2 + ci) * 64;
            for (let ky = 0; ky < 8; ky++) {
              const row = (y * 4 + ky) * N + xx * 4, kr = kb + ky * 8;
              for (let kx = 0; kx < 8; kx++) s += c1w[kr + kx] * img[row + kx];
            }
          }
          a1[(c * H1 + y) * H1 + xx] = lrelu(s);
        }
    for (let c = 0; c < 32; c++)
      for (let y = 0; y < H2; y++)
        for (let xx = 0; xx < H2; xx++) {
          let s = c2b[c];
          for (let ci = 0; ci < 16; ci++) {
            const kb = (c * 16 + ci) * 16, ab = ci * H1 * H1;
            for (let ky = 0; ky < 4; ky++) {
              const ar = ab + (y * 2 + ky) * H1 + xx * 2, kr = kb + ky * 4;
              for (let kx = 0; kx < 4; kx++) s += c2w[kr + kx] * a1[ar + kx];
            }
          }
          a2[(c * H2 + y) * H2 + xx] = lrelu(s);
        }
    dense(d0w, d0b, a2, 2592, 256, x, lrelu);
    x[256] = vec[0]; x[257] = vec[1]; x[258] = vec[2];
    dense(s0w, s0b, x, 259, 256, h1, swish);
    dense(s2w, s2b, h1, 256, 256, h2, swish);
    const head = (wt, b, j) => { let s = b[j]; for (let i = 0; i < 256; i++) s += wt[j * 256 + i] * h2[i]; return s; };
    out.turn = clamp(head(muw, mub, 0), -3, 3) / 3;
    out.tilt = clamp(head(muw, mub, 1), -3, 3) / 3;
    const l0 = head(bw, bb, 0), l1 = head(bw, bb, 1);
    out.flick = 1 / (1 + Math.exp(l0 - l1));
    return out;
  };
}

if (typeof module !== "undefined") module.exports = {
  FROG, POND, LESSONS, COL, grey, frogRng, wrap, flyCount, catchRadius, makeFrog, resetFrog, frogStep, frogVector, mouthOf, dirOf,
  spawnFly, flyGone, sceneParts, eyeMatrix, headMatrix, renderEye, trs, mmul, euler, minv, apply, SPHERE, CYL, CAPSULE, BOX,
  BRAIN_BLOCKS, dequantize, makeBrain,
};

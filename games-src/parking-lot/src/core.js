/* Parking Lot's world (ParkingWorld.cs + ParkingAgent.cs, line for line) and its trained brains.
   Shared by the page and by the Node test. Lot space: x along the aisles, z across them (Unity's x/z);
   headings in degrees, 0 = +z, positive = turned right. The car's reference point is its rear axle. */
"use strict";
const P = {
  Dt: 0.02, DecisionPeriod: 5, MaxStep: 3000,
  // ParkingWorld
  CarLength: 4, CarWidth: 1.8, SpotDepth: 6, SpotWidth: [3.4, 2.7], AisleWidth: [9, 8],
  ColsEasy: [4, 6], ColsHard: [6, 12], MaxBays: 3, FillHard: 0.85, WallThickness: 0.5,
  TightChance: 0.3, ReverseInChance: 0.4, TurnaroundMetres: 12, AxleToCentre: 1.3,
  // ParkingAgent: handling
  MaxSpeed: 10, Acceleration: 6, BrakeDecel: 14, ReverseMaxSpeed: 5, ReverseAcceleration: 6, Drag: 0.3,
  MaxSteerAngle: 35, SteerRate: 2.5, WheelBase: 2.6, MaxLateralAccel: 7,
  // senses
  Rays: 16, RayRange: 12,
  // episode
  ParkMargin: [0.5, 0.25], ParkAngle: [25, 12], ParkSpeed: 0.4,
  StopHoldSteps: 25, PartialUntil: 0.35, StopSpeed: 0.3, MovedSpeed: 1, MaxBumps: 3,
  StuckSteps: 1000, RoutePerMetre: 0.015, RouteCap: 60,
  // maniac wedge
  LaunchUp: 3, LaunchUpPerSpeed: 1, LaunchCarry: 1.2, PlowKeep: 0.8,
};
P.ObservationSize = 15 + P.Rays;
const DEG = Math.PI / 180;
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const clamp01 = (x) => clamp(x, 0, 1);
/** Mathf.RoundToInt: rounds halves to even, like C#'s Math.Round */
const roundToInt = (x) => { const f = Math.floor(x), r = x - f; return r > 0.5 ? f + 1 : r < 0.5 ? f : (f % 2 === 0 ? f : f + 1); };
const headingOf = (x, z) => Math.atan2(x, z) / DEG;
const fwdOf = (deg) => [Math.sin(deg * DEG), Math.cos(deg * DEG)];

/* ---------------- Box2: a rotated rectangle ---------------- */
function box(cx, cz, hx, hz, deg) {
  const a = deg * DEG, f = [Math.sin(a), Math.cos(a)], r = [Math.cos(a), -Math.sin(a)];
  return { c: [cx, cz], hx, hz, angle: deg, f, r, radius: Math.hypot(hx, hz) };
}
function corner(b, i) {
  const sx = (i & 1) ? 1 : -1, sz = (i & 2) ? 1 : -1;
  return [b.c[0] + b.r[0] * b.hx * sx + b.f[0] * b.hz * sz, b.c[1] + b.r[1] * b.hx * sx + b.f[1] * b.hz * sz];
}
function contains(b, p) {
  const dx = p[0] - b.c[0], dz = p[1] - b.c[1];
  return Math.abs(dx * b.r[0] + dz * b.r[1]) <= b.hx && Math.abs(dx * b.f[0] + dz * b.f[1]) <= b.hz;
}
function separated(a, b, ax, az) {
  const c1 = a.c[0] * ax + a.c[1] * az, e1 = a.hx * Math.abs(a.r[0] * ax + a.r[1] * az) + a.hz * Math.abs(a.f[0] * ax + a.f[1] * az);
  const c2 = b.c[0] * ax + b.c[1] * az, e2 = b.hx * Math.abs(b.r[0] * ax + b.r[1] * az) + b.hz * Math.abs(b.f[0] * ax + b.f[1] * az);
  return Math.abs(c1 - c2) > e1 + e2;
}
function overlap(a, b) {
  const rr = a.radius + b.radius, dx = a.c[0] - b.c[0], dz = a.c[1] - b.c[1];
  if (dx * dx + dz * dz > rr * rr) return false;
  return !separated(a, b, a.r[0], a.r[1]) && !separated(a, b, a.f[0], a.f[1]) && !separated(a, b, b.r[0], b.r[1]) && !separated(a, b, b.f[0], b.f[1]);
}
function rayBox(b, o, d, range) {
  const reach = range + b.radius, px = o[0] - b.c[0], pz = o[1] - b.c[1];
  if (px * px + pz * pz > reach * reach) return range;
  let lo = 0, hi = range;
  for (const [oo, dd, h] of [[px * b.r[0] + pz * b.r[1], d[0] * b.r[0] + d[1] * b.r[1], b.hx], [px * b.f[0] + pz * b.f[1], d[0] * b.f[0] + d[1] * b.f[1], b.hz]]) {
    if (Math.abs(dd) < 1e-6) { if (Math.abs(oo) > h) return range; continue; }
    let t1 = (-h - oo) / dd, t2 = (h - oo) / dd;
    if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
    lo = Math.max(lo, t1); hi = Math.min(hi, t2);
    if (lo > hi) return range;
  }
  return lo;
}
/** Area of the convex polygon (corners in order) that lies inside box b (Sutherland-Hodgman + shoelace) */
function clipArea(b, polygon) {
  let poly = polygon;
  for (let side = 0; side < 4; side++) {
    if (!poly.length) return 0;
    const ax = side === 0 ? b.r : side === 1 ? [-b.r[0], -b.r[1]] : side === 2 ? b.f : [-b.f[0], -b.f[1]];
    const h = side < 2 ? b.hx : b.hz, next = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], c = poly[(i + 1) % poly.length];
      const da = (a[0] - b.c[0]) * ax[0] + (a[1] - b.c[1]) * ax[1] - h, dc = (c[0] - b.c[0]) * ax[0] + (c[1] - b.c[1]) * ax[1] - h;
      if (da <= 0) next.push(a);
      if ((da <= 0) !== (dc <= 0)) { const t = da / (da - dc); next.push([a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t]); }
    }
    poly = next;
  }
  let area = 0;
  for (let i = 0; i < poly.length; i++) { const a = poly[i], c = poly[(i + 1) % poly.length]; area += a[0] * c[1] - c[0] * a[1]; }
  return Math.abs(area) * 0.5;
}

/* ---------------- ParkingWorld ---------------- */
function makeWorld() {
  return { spots: [], parked: [], walls: [], gone: [], target: 0, width: 0, height: 0, aisle: 0, spotWidth: 0, bays: 0, cols: 0, lastStart: "", onLaunch: null };
}
const aisleZ = (w, i) => i * (w.aisle + 2 * P.SpotDepth) + w.aisle * 0.5;
const nearestAisle = (w, z) => clamp(roundToInt((z - w.aisle * 0.5) / (w.aisle + 2 * P.SpotDepth)), 0, w.bays);
const carBox = (axle, heading) => { const f = fwdOf(heading); return box(axle[0] + f[0] * P.AxleToCentre, axle[1] + f[1] * P.AxleToCentre, P.CarWidth * 0.5, P.CarLength * 0.5, heading); };
const targetSpot = (w) => w.spots[w.target];
const targetBox = (w, margin) => { const s = targetSpot(w); return box(s.center[0], s.center[1], w.spotWidth * 0.5 + margin, P.SpotDepth * 0.5 + margin, headingOf(s.into[0], s.into[1])); };
/** Random.Range(int a, int b): b exclusive */
const rangeInt = (rnd, a, b) => a + Math.min(b - a - 1, Math.floor(rnd() * (b - a)));
const range = (rnd, a, b) => a + (b - a) * rnd();

function generate(w, rnd, difficulty) {
  const d = clamp01(difficulty), L = P.SpotDepth;
  w.aisle = lerp(P.AisleWidth[0], P.AisleWidth[1], d);
  w.spotWidth = lerp(P.SpotWidth[0], P.SpotWidth[1], d);
  w.bays = d < 0.25 ? 1 : rangeInt(rnd, 1, roundToInt(lerp(1, P.MaxBays, d)) + 1);
  const cmin = roundToInt(lerp(P.ColsEasy[0], P.ColsHard[0], d)), cmax = roundToInt(lerp(P.ColsEasy[1], P.ColsHard[1], d));
  w.cols = rangeInt(rnd, cmin, cmax + 1);
  w.width = 2 * w.aisle + w.cols * w.spotWidth;
  w.height = (w.bays + 1) * w.aisle + 2 * L * w.bays;

  w.spots = [];
  for (let b = 0; b < w.bays; b++) {
    const baseZ = w.aisle + b * (w.aisle + 2 * L);
    for (let row = 0; row < 2; row++)
      for (let c = 0; c < w.cols; c++) {
        const cx = w.aisle + (c + 0.5) * w.spotWidth;
        w.spots.push(row === 0 ? { center: [cx, baseZ + L * 0.5], into: [0, 1], aisle: b, occupied: false }
          : { center: [cx, baseZ + L * 1.5], into: [0, -1], aisle: b + 1, occupied: false });
      }
  }
  w.target = rangeInt(rnd, 0, w.spots.length);

  const fill = P.FillHard * d;
  w.parked = [];
  w.parkedSpot = [];
  for (let i = 0; i < w.spots.length; i++) {
    if (i === w.target || rnd() >= fill) continue;
    const s = w.spots[i];
    s.occupied = true;
    const ang = range(rnd, -1, 1) * lerp(1, 5, d), ar = Math.abs(ang) * DEG;
    const rotExtra = P.CarLength * 0.5 * Math.sin(ar) + P.CarWidth * 0.5 * (1 - Math.cos(ar));
    const latMax = Math.max(0, (w.spotWidth - P.CarWidth) * 0.5 - 0.08 - rotExtra) * lerp(0.3, 1, d);
    const lat = range(rnd, -latMax, latMax), dep = range(rnd, -0.4, 0.4);
    const baseHeading = headingOf(s.into[0], s.into[1]) + (rnd() < 0.5 ? 180 : 0);   // nose in or tail in
    w.parked.push(box(s.center[0] + lat + s.into[0] * dep, s.center[1] + s.into[1] * dep, P.CarWidth * 0.5, P.CarLength * 0.5, baseHeading + ang));
    w.parkedSpot.push(i);
  }
  const t = P.WallThickness, W = w.width, H = w.height;
  w.walls = [box(-t * 0.5, H * 0.5, t * 0.5, H * 0.5 + t, 0), box(W + t * 0.5, H * 0.5, t * 0.5, H * 0.5 + t, 0),
    box(W * 0.5, -t * 0.5, W * 0.5 + t, t * 0.5, 0), box(W * 0.5, H + t * 0.5, W * 0.5 + t, t * 0.5, 0)];
  w.gone = w.parked.map(() => false);
}

function blocked(w, b) {
  for (let i = 0; i < w.parked.length; i++) if (!w.gone[i] && overlap(b, w.parked[i])) return true;
  for (const wall of w.walls) if (overlap(b, wall)) return true;
  return false;
}
const hitsWall = (w, b) => w.walls.some((wall) => overlap(b, wall));
function overlappingParked(w, b) { const out = []; for (let i = 0; i < w.parked.length; i++) if (!w.gone[i] && overlap(b, w.parked[i])) out.push(i); return out; }
function launch(w, i, velocity, spin) { if (w.gone[i]) return; w.gone[i] = true; if (w.onLaunch) w.onLaunch(i, velocity, spin); }
function ray(w, o, d, rng) {
  let best = rng;
  for (let i = 0; i < w.parked.length; i++) { if (w.gone[i]) continue; const t = rayBox(w.parked[i], o, d, best); if (t < best) best = t; }
  for (const wall of w.walls) { const t = rayBox(wall, o, d, best); if (t < best) best = t; }
  return best;
}

/** Driving distance from p (the car's middle) to the target's middle, and the next two points on the way. */
function route(w, p, heading) {
  const s = targetSpot(w), zt = aisleZ(w, s.aisle), entry = [s.center[0], zt];
  if (Math.abs(p[1] - zt) < w.aisle * 0.5 + P.SpotDepth) {
    const lat = Math.abs(p[0] - s.center[0]);
    const dep = Math.abs((s.center[0] - p[0]) * s.into[0] + (s.center[1] - p[1]) * s.into[1]);
    const w1 = ((p[0] - entry[0]) * s.into[0] + (p[1] - entry[1]) * s.into[1]) <= 0 ? entry : s.center;
    return { dist: lat + dep, w1, w2: s.center };
  }
  const tail = w.aisle * 0.5 + P.SpotDepth * 0.5, ca = nearestAisle(w, p[1]);
  let best = Infinity, w1 = entry, w2 = entry;
  for (let side = 0; side < 2; side++) {
    const lx = side === 0 ? w.aisle * 0.5 : w.width - w.aisle * 0.5;
    const inLane = side === 0 ? p[0] < w.aisle : p[0] > w.width - w.aisle;
    const a = inLane ? p : [lx, aisleZ(w, ca)], b = [lx, zt];
    let dist = Math.hypot(p[0] - a[0], p[1] - a[1]) + Math.hypot(a[0] - b[0], a[1] - b[1]) + Math.hypot(b[0] - entry[0], b[1] - entry[1]) + tail;
    const first = inLane ? b : a;
    if (heading !== undefined) {
      const to = [first[0] - p[0], first[1] - p[1]], len = Math.hypot(to[0], to[1]), f = fwdOf(heading);
      if (len > 3 && (to[0] / len * f[0] + to[1] / len * f[1]) < -0.3) dist += P.TurnaroundMetres;
    }
    if (dist < best) { best = dist; w1 = first; w2 = inLane ? entry : b; }
  }
  return { dist: best, w1, w2 };
}

/** A start for the car: rear axle and heading */
function spawn(w, rnd, difficulty) {
  const d = clamp01(difficulty), s = targetSpot(w), A = w.aisle;
  let axle = [0, 0], heading = 0;
  const fromCentre = (c, h) => { const f = fwdOf(h); return [c[0] - f[0] * P.AxleToCentre, c[1] - f[1] * P.AxleToCentre]; };
  if (rnd() < 1 - d / 0.3) {
    const t = clamp01(d / 0.3);
    for (let tries = 0; tries < 50; tries++) {
      const back = range(rnd, 1, lerp(3, 6, t)) + P.SpotDepth * 0.5;
      const lat = range(rnd, -1, 1) * lerp(0.4, 1.5, t);
      heading = headingOf(s.into[0], s.into[1]) + range(rnd, -1, 1) * lerp(10, 45, t);
      const away = rnd() < P.ReverseInChance;
      if (away) heading += 180;
      w.lastStart = away ? "Lined up facing away" : "Lined up";
      axle = fromCentre([s.center[0] + lat - s.into[0] * back, s.center[1] - s.into[1] * back], heading);
      if (!blocked(w, carBox(axle, heading))) return { axle, heading };
    }
  }
  if (d >= 0.35 && rnd() < P.TightChance * lerp(0.25, 1, clamp01((d - 0.35) / 0.65))) {
    w.lastStart = "Tight";
    for (let tries = 0; tries < 50; tries++) {
      heading = (rnd() < 0.5 ? 90 : -90) + range(rnd, -5, 5);
      const along = heading > 0 ? 1 : -1, tt = clamp01((d - 0.35) / 0.65);
      const x = s.center[0] + along * range(rnd, lerp(2, -1, tt), lerp(7, 4, tt));
      const z = aisleZ(w, s.aisle) + s.into[1] * (A * 0.5 - 1.3);
      axle = fromCentre([x, z], heading);
      if (x > A * 0.5 && x < w.width - A * 0.5 && !blocked(w, carBox(axle, heading))) return { axle, heading };
    }
  }
  for (let tries = 0; tries < 50; tries++) {
    let x, z;
    const far = d >= 0.35 && rnd() < (d - 0.35) / 0.65;
    w.lastStart = far ? "Anywhere" : "Same aisle";
    if (!far) {
      const win = lerp(6, 18, clamp01(d / 0.35));
      x = clamp(s.center[0] + range(rnd, -win, win), A * 0.5, w.width - A * 0.5);
      z = aisleZ(w, s.aisle) + range(rnd, -0.15, 0.15) * A;
      heading = (rnd() < 0.5 ? 90 : -90) + range(rnd, -15, 15);
    } else if (rnd() < 0.7) {
      x = range(rnd, A * 0.5, w.width - A * 0.5);
      z = aisleZ(w, rangeInt(rnd, 0, w.bays + 1)) + range(rnd, -0.15, 0.15) * A;
      heading = (rnd() < 0.5 ? 90 : -90) + range(rnd, -15, 15);
    } else {
      x = (rnd() < 0.5 ? A * 0.5 : w.width - A * 0.5) + range(rnd, -0.15, 0.15) * A;
      z = range(rnd, A * 0.5 + 1, w.height - A * 0.5 - 1);
      heading = (rnd() < 0.5 ? 0 : 180) + range(rnd, -15, 15);
    }
    if (far) {
      const first = route(w, [x, z], heading).w1, to = [first[0] - x, first[1] - z], len = Math.hypot(to[0], to[1]), f = fwdOf(heading);
      if (len > 3 && (to[0] / len * f[0] + to[1] / len * f[1]) < -0.3 && rnd() >= lerp(0.1, 0.3, clamp01((d - 0.35) / 0.65))) heading += 180;
    }
    const f = fwdOf(heading);
    axle = fromCentre([x, z], heading);
    if (!blocked(w, carBox(axle, heading)) && ray(w, [x, z], f, 30) - P.CarLength * 0.5 >= 6) return { axle, heading };
  }
  return { axle, heading };
}

/* ---------------- ParkingAgent ---------------- */
function makeCar() {
  return { world: makeWorld(), pos: [0, 0], heading: 0, speed: 0, steer: 0, contact: false, bumps: 0, steps: 0,
    difficulty: 1, reckless: false, margin: 0, angleTol: 0, phi: 0, bestPhi: 0, bestStep: 0, hasMoved: false, stoppedSteps: 0,
    outcome: null, coverage: 0, launched: 0, reward: 0 };
}
const centreOf = (car) => { const f = fwdOf(car.heading); return [car.pos[0] + f[0] * P.AxleToCentre, car.pos[1] + f[1] * P.AxleToCentre]; };

function beginEpisode(car, rnd, difficulty, reckless) {
  car.difficulty = difficulty; car.reckless = !!reckless;
  generate(car.world, rnd, difficulty);
  const st = spawn(car.world, rnd, difficulty);
  car.pos = st.axle; car.heading = st.heading;
  car.speed = 0; car.steer = 0; car.contact = false; car.bumps = 0; car.steps = 0;
  car.hasMoved = false; car.stoppedSteps = 0; car.outcome = null; car.coverage = 0; car.launched = 0; car.reward = 0;
  car.margin = lerp(P.ParkMargin[0], P.ParkMargin[1], difficulty);
  car.angleTol = lerp(P.ParkAngle[0], P.ParkAngle[1], difficulty);
  car.phi = potential(car); car.bestPhi = car.phi; car.bestStep = 0;
}
function toCar(car, v) { const h = car.heading * DEG, c = Math.cos(h), s = Math.sin(h); return [v[0] * c - v[1] * s, v[0] * s + v[1] * c]; }
function fromCar(car, v) { const h = car.heading * DEG, c = Math.cos(h), s = Math.sin(h); return [v[0] * c + v[1] * s, -v[0] * s + v[1] * c]; }
const alignment = (car) => { const s = targetSpot(car.world); return Math.abs(Math.cos((car.heading - headingOf(s.into[0], s.into[1])) * DEG)); };
function cornersInside(car) {
  const spot = targetBox(car.world, car.margin), b = carBox(car.pos, car.heading);
  let n = 0; for (let i = 0; i < 4; i++) if (contains(spot, corner(b, i))) n++;
  return n;
}
function coverage(car) {
  const b = carBox(car.pos, car.heading);
  return clipArea(targetBox(car.world, 0), [corner(b, 0), corner(b, 1), corner(b, 3), corner(b, 2)]) / (P.CarLength * P.CarWidth);
}
const potential = (car) => -P.RoutePerMetre * Math.min(route(car.world, centreOf(car), car.heading).dist, P.RouteCap);

/** The 31 observations, in the order CollectObservations adds them. Also returns the ray hits for drawing. */
function observe(car, out, rayHits) {
  const w = car.world, c = centreOf(car), r = route(w, c, car.heading), s = targetSpot(w);
  let k = 0;
  const pt = (p) => { const l = toCar(car, [p[0] - c[0], p[1] - c[1]]); out[k++] = clamp(l[0] / 25, -2, 2); out[k++] = clamp(l[1] / 25, -2, 2); };
  out[k++] = car.speed / P.MaxSpeed; out[k++] = car.steer;
  pt(r.w1); pt(r.w2); pt(s.center);
  const into = toCar(car, s.into); out[k++] = into[0]; out[k++] = into[1];
  out[k++] = Math.min(r.dist / 50, 2);
  out[k++] = cornersInside(car) / 4;
  out[k++] = alignment(car);
  out[k++] = Math.min(car.bumps / P.MaxBumps, 1);
  out[k++] = car.contact ? 1 : 0;
  const hw = P.CarWidth * 0.5, hl = P.CarLength * 0.5;
  for (let i = 0; i < P.Rays; i++) {
    const a = 2 * Math.PI * i / P.Rays, lx = Math.sin(a), lz = Math.cos(a);
    const edge = Math.min(Math.abs(lx) > 1e-6 ? hw / Math.abs(lx) : 1e9, Math.abs(lz) > 1e-6 ? hl / Math.abs(lz) : 1e9);
    const dir = fromCar(car, [lx, lz]);
    const t = ray(w, c, dir, P.RayRange + edge) - edge;
    out[k++] = clamp(t, 0, P.RayRange) / P.RayRange;
    if (rayHits) { const reach = edge + clamp(t, 0, P.RayRange); rayHits[i] = [c[0] + dir[0] * reach, c[1] + dir[1] * reach, t < P.RayRange]; }
  }
  return out;
}

/** The wedge: launch every car hit, up the ramp and over (or flung sideways if clipped off-centre) */
function plow(car, me, h, hits, rnd) {
  const f = fwdOf(h), right = [f[1], -f[0]], dir = car.speed >= 0 ? 1 : -1, a = Math.abs(car.speed);
  for (const i of hits) {
    const rel = [car.world.parked[i].c[0] - me.c[0], car.world.parked[i].c[1] - me.c[1]];
    const upTheRamp = (rel[0] * f[0] + rel[1] * f[1]) * dir > 0;
    const side = clamp((rel[0] * right[0] + rel[1] * right[1]) / 2, -1, 1);
    const horiz = [f[0] * car.speed * P.LaunchCarry + right[0] * side * (2 + a * 0.5), f[1] * car.speed * P.LaunchCarry + right[1] * side * (2 + a * 0.5)];
    const up = P.LaunchUp + a * P.LaunchUpPerSpeed * (upTheRamp ? 1 : 0.4);
    const pitch = (180 + a * 60) * range(rnd, 0.7, 1.3) * dir, roll = side * (200 + a * 40), yaw = range(rnd, -90, 90);
    // spin as a lot-space axis x deg/s: pitch about the car's right axis, roll about its forward axis
    const spin = [right[0] * pitch - f[0] * roll, yaw, right[1] * pitch - f[1] * roll];
    launch(car.world, i, [horiz[0], up, horiz[1]], spin);
    car.launched++;
  }
}

/** Moves the car one step. Returns true on a new bump. */
function drive(car, steerInput, throttle, rnd) {
  const dt = P.Dt;
  const ds = steerInput - car.steer, maxd = P.SteerRate * dt;
  car.steer = Math.abs(ds) <= maxd ? steerInput : car.steer + Math.sign(ds) * maxd;
  if (throttle >= 0) car.speed += throttle * (car.speed < 0 ? P.BrakeDecel : P.Acceleration) * dt;
  else car.speed += throttle * (car.speed > 0 ? P.BrakeDecel : P.ReverseAcceleration) * dt;
  car.speed -= car.speed * P.Drag * dt;
  car.speed = clamp(car.speed, -P.ReverseMaxSpeed, P.MaxSpeed);
  let yaw = car.speed * Math.tan(car.steer * P.MaxSteerAngle * DEG) / P.WheelBase;
  const grip = P.MaxLateralAccel / Math.max(Math.abs(car.speed), 1);
  yaw = clamp(yaw, -grip, grip);
  const nh = car.heading + yaw / DEG * dt, f = fwdOf(nh);
  const np = [car.pos[0] + f[0] * car.speed * dt, car.pos[1] + f[1] * car.speed * dt];
  const moved = carBox(np, nh);
  if (blocked(car.world, moved)) {
    if (car.reckless && !hitsWall(car.world, moved)) {
      const hits = overlappingParked(car.world, moved);
      if (hits.length) {
        plow(car, moved, nh, hits, rnd);
        car.speed *= Math.pow(P.PlowKeep, hits.length);
        car.pos = np; car.heading = nh; car.contact = false;
        return true;
      }
    }
    car.speed = 0;
    const was = car.contact; car.contact = true;
    return !was;
  }
  car.pos = np; car.heading = nh; car.contact = false;
  return false;
}

/** One physics step (OnActionReceived). Returns true when the episode ends; car.outcome says how. */
function step(car, steerIn, throttle, rnd = Math.random) {
  car.steps++;
  const bumped = drive(car, clamp(steerIn, -1, 1), clamp(throttle, -1, 1), rnd);
  const now = potential(car);
  car.phi = now;
  if (bumped) {
    car.bumps++;
    if (!car.reckless && car.bumps >= P.MaxBumps) { car.outcome = "Crash"; return true; }
  }
  if (Math.abs(car.speed) > P.MovedSpeed) car.hasMoved = true;
  const clean = cornersInside(car) === 4 && Math.abs(car.speed) < P.ParkSpeed && alignment(car) >= Math.cos(car.angleTol * DEG);
  let cov = 0;
  if (!clean && car.difficulty < P.PartialUntil && car.hasMoved && Math.abs(car.speed) < P.StopSpeed) {
    cov = coverage(car);
    car.stoppedSteps = cov > 0 ? car.stoppedSteps + 1 : 0;
  } else car.stoppedSteps = 0;
  if (clean || car.stoppedSteps >= P.StopHoldSteps) { car.outcome = clean ? "Clean park" : "Partial park"; car.coverage = clean ? 1 : cov; return true; }
  if (now > car.bestPhi + 0.01) { car.bestPhi = now; car.bestStep = car.steps; }
  else if (car.steps - car.bestStep > P.StuckSteps) { car.outcome = "Stuck"; return true; }
  if (car.steps >= P.MaxStep) { car.outcome = "Timeout"; return true; }
  return false;
}

/* ---------------- The brains ----------------
   Each is the ML-Agents policy: 31 observations -> three layers of 256 (swish) -> two means.
   Weights are int8 with one float32 scale per row; biases float32. With noise on, actions are drawn
   around the mean with the policy's own spread, as during training. */
function makeBrain(q, scales, biases, meta) {
  const sizes = meta.layers;            // [[out, in], ...] including the action head
  const mats = [];
  let qo = 0, so = 0, bo = 0;
  for (const [o, i] of sizes) { mats.push({ o, i, W: q.subarray(qo, qo + o * i), S: scales.subarray(so, so + o), B: biases.subarray(bo, bo + o) }); qo += o * i; so += o; bo += o; }
  const buf = sizes.map(([o]) => new Float32Array(o));
  const sigma = meta.logSigma.map(Math.exp);
  let spare = null;
  const gauss = (rnd) => {
    if (spare !== null) { const s = spare; spare = null; return s; }
    let u = 0, v = 0; while (u === 0) u = rnd(); v = rnd();
    const m = Math.sqrt(-2 * Math.log(u)); spare = m * Math.sin(2 * Math.PI * v); return m * Math.cos(2 * Math.PI * v);
  };
  return function decide(x, out, noise = 0, rnd = Math.random) {
    let inp = x;
    for (let L = 0; L < mats.length; L++) {
      const { o, i, W, S, B } = mats[L], y = buf[L], last = L === mats.length - 1;
      for (let r = 0; r < o; r++) {
        let s = 0; const off = r * i;
        for (let j = 0; j < i; j++) s += W[off + j] * inp[j];
        s = s * S[r] + B[r];
        y[r] = last ? s : s / (1 + Math.exp(-s));
      }
      inp = y;
    }
    for (let a = 0; a < out.length; a++) out[a] = clamp(inp[a] + (noise ? noise * sigma[a] * gauss(rnd) : 0), -3, 3) / 3;
    return out;
  };
}

if (typeof module !== "undefined") {
  module.exports = { P, makeCar, beginEpisode, observe, step, makeBrain, centreOf, route, targetSpot, aisleZ, corner, carBox, cornersInside, coverage, alignment };
}

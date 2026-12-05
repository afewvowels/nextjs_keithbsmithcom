/* The doom clone's world (DoomWorld.cs, line for line) and its trained brain.
   Shared by the page and by the Node test. Unity's 2D frame: x right, y = Unity z. */
"use strict";
const D = {
  Dt: 0.02, SquareSize: 8,
  AgentRadius: 0.35, EnemyRadius: 0.4, PickupRadius: 0.3, ExitRadius: 0.6,
  Accel: 18, BackAccel: 10, StrafeAccel: 14, TurnRate: 3, Drag: 4,
  EnemyAccel: 12, EnemyDrag: 4, SightRange: 10,
  ContactDamage: 20, HitCooldown: 0.6, EnemyHealth: 2,
  FireCooldown: 0.35, FireRange: 14, PickupHeal: 30, MaxHealth: 100,
  Rays: 15, RayFov: 120 * Math.PI / 180, RayLength: 16, MaxEnemies: 3,
  ObservationSize: 90, DecisionPeriod: 5, Stack: 3, MaxStep: 3000,
};
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const len = (x, y) => Math.hypot(x, y);

function makeWorld() {
  return {
    squares: [], walls: [], openings: [], exit: [0, 0], pathAfter: [],
    ap: [0, 0], av: [0, 0], h: 0, health: D.MaxHealth, fireCd: 0,
    enemies: [], pickups: [],
    damageTaken: 0, kills: 0, reachedExit: false, died: false, fired: false, shotEnd: [0, 0],
  };
}

const overlap = (a, b) => Math.abs(a[0] - b[0]) < D.SquareSize - 1e-3 && Math.abs(a[1] - b[1]) < D.SquareSize - 1e-3;
const randInt = (rnd, n) => Math.floor(rnd() * n);

function generate(w, rnd, squareCount, enemyCount, pickupCount, stagger) {
  const S = D.SquareSize;
  squareCount = Math.max(1, Math.min(3, squareCount));
  for (let attempt = 0; attempt < 30; attempt++) {
    w.squares = [[0, 0]];
    let d = DIRS[randInt(rnd, 4)];
    for (let i = 1; i < squareCount; i++) {
      if (i === 2 && rnd() < 0.5) { const k = rnd() < 0.5 ? 1 : -1; d = [d[1] * k, d[0] * k]; }
      const slide = attempt < 25 ? (rnd() - 0.5) * S * stagger : 0;
      const perp = [Math.abs(d[1]), Math.abs(d[0])];
      const p = w.squares[i - 1];
      w.squares.push([p[0] + d[0] * S + perp[0] * slide, p[1] + d[1] * S + perp[1] * slide]);
    }
    if (squareCount < 3 || !overlap(w.squares[0], w.squares[2])) break;
  }
  buildWalls(w);

  const c = S / 3;
  const spots = [];
  w.squares.forEach((q, s) => {
    spots.push({ sq: s, p: [q[0], q[1]] });
    for (const [dx, dy] of [[-c, -c], [c, -c], [-c, c], [c, c]]) spots.push({ sq: s, p: [q[0] + dx, q[1] + dy] });
  });
  let free = spots.slice();
  const take = (pred) => {
    let options = free.filter((x) => pred(x.sq));
    if (options.length === 0) options = free;
    const pick = options[randInt(rnd, options.length)];
    free = free.filter((x) => x !== pick);
    return pick;
  };
  const last = w.squares.length - 1;
  const start = take((s) => s === 0);
  w.ap = start.p.slice(); w.av = [0, 0];
  w.h = (rnd() * 2 - 1) * Math.PI;
  w.health = D.MaxHealth; w.fireCd = 0;
  w.exit = take((s) => s === last).p.slice();
  buildPath(w);
  free = free.filter((x) => len(x.p[0] - w.ap[0], x.p[1] - w.ap[1]) >= c * 1.5);

  w.enemies = [];
  for (let i = 0; i < enemyCount && free.length > 0; i++) {
    const e = take((s) => last === 0 || s > 0);
    w.enemies.push({ p: e.p.slice(), v: [0, 0], hp: D.EnemyHealth, hitCd: 0, alive: true, chasing: false });
  }
  w.pickups = [];
  for (let i = 0; i < pickupCount && free.length > 0; i++) w.pickups.push({ p: take(() => true).p.slice(), taken: false });
  w.damageTaken = 0; w.kills = 0; w.reachedExit = false; w.died = false; w.fired = false;
}

function buildWalls(w) {
  const S = D.SquareSize, h = S / 2;
  w.walls = []; w.openings = [];
  for (let i = 0; i < w.squares.length; i++) {
    const c = w.squares[i];
    for (const n of DIRS) {
      const alongY = n[0] !== 0;
      const fixed = alongY ? c[0] + n[0] * h : c[1] + n[1] * h;
      const lo = (alongY ? c[1] : c[0]) - h, hi = (alongY ? c[1] : c[0]) + h;
      let holeLo = 0, holeHi = 0, hole = false;
      for (const j of [i - 1, i + 1]) {
        if (j < 0 || j >= w.squares.length) continue;
        const o = w.squares[j];
        const rel = [o[0] - c[0], o[1] - c[1]];
        const across = alongY ? Math.abs(rel[0] - n[0] * S) < 1e-3 : Math.abs(rel[1] - n[1] * S) < 1e-3;
        if (!across) continue;
        const olo = (alongY ? o[1] : o[0]) - h, ohi = (alongY ? o[1] : o[0]) + h;
        holeLo = Math.max(lo, olo); holeHi = Math.min(hi, ohi);
        hole = holeHi > holeLo;
        if (hole && j === i + 1) {
          const mid = (holeLo + holeHi) / 2;
          w.openings.push(alongY ? [fixed, mid] : [mid, fixed]);
        }
      }
      const seg = (a, b) => {
        if (b - a < 1e-3) return;
        w.walls.push(alongY ? [fixed, a, fixed, b] : [a, fixed, b, fixed]);
      };
      if (hole) { seg(lo, holeLo); seg(holeHi, hi); } else seg(lo, hi);
    }
  }
}

function buildPath(w) {
  const n = w.openings.length;
  w.pathAfter = new Array(n);
  let acc = 0;
  for (let k = n - 1; k >= 0; k--) {
    const next = k === n - 1 ? w.exit : w.openings[k + 1];
    acc += len(next[0] - w.openings[k][0], next[1] - w.openings[k][1]);
    w.pathAfter[k] = acc;
  }
}

function squareOf(w, p) {
  const h = D.SquareSize / 2 + 1e-3;
  let best = 0, bestD = Infinity;
  for (let i = w.squares.length - 1; i >= 0; i--) {
    const dx = p[0] - w.squares[i][0], dy = p[1] - w.squares[i][1];
    if (Math.abs(dx) <= h && Math.abs(dy) <= h) return i;
    const m = Math.max(Math.abs(dx), Math.abs(dy));
    if (m < bestD) { bestD = m; best = i; }
  }
  return best;
}
function nextWaypoint(w, p) { const k = squareOf(w, p); return k < w.openings.length ? w.openings[k] : w.exit; }
function pathDistance(w, p) {
  const k = squareOf(w, p);
  if (k >= w.openings.length) return len(w.exit[0] - p[0], w.exit[1] - p[1]);
  return len(w.openings[k][0] - p[0], w.openings[k][1] - p[1]) + w.pathAfter[k];
}
function pathBetween(w, a, b) {
  const ka = squareOf(w, a), kb = squareOf(w, b);
  if (ka === kb) return len(b[0] - a[0], b[1] - a[1]);
  const step = kb > ka ? 1 : -1;
  let total = 0, at = a;
  for (let k = ka; k !== kb; k += step) {
    const door = w.openings[step > 0 ? k : k - 1];
    total += len(door[0] - at[0], door[1] - at[1]); at = door;
  }
  return total + len(b[0] - at[0], b[1] - at[1]);
}
const enemiesLeft = (w) => w.enemies.reduce((n, e) => n + (e.alive ? 1 : 0), 0);
const exitOpen = (w) => enemiesLeft(w) === 0;
function nearestEnemy(w) {
  let best = null, walk = Infinity;
  for (const e of w.enemies) {
    if (!e.alive) continue;
    const d = pathBetween(w, w.ap, e.p);
    if (d < walk) { walk = d; best = e; }
  }
  return { enemy: best, walk };
}
function nextStepToward(w, target) {
  const ka = squareOf(w, w.ap), kb = squareOf(w, target);
  if (ka === kb) return target;
  return w.openings[kb > ka ? ka : ka - 1];
}

function collideWalls(w, p, v, r) {
  for (const s of w.walls) {
    const abx = s[2] - s[0], aby = s[3] - s[1];
    let t = ((p[0] - s[0]) * abx + (p[1] - s[1]) * aby) / (abx * abx + aby * aby);
    t = Math.max(0, Math.min(1, t));
    const dx = p[0] - (s[0] + abx * t), dy = p[1] - (s[1] + aby * t);
    const m = len(dx, dy);
    if (m < r && m > 1e-6) {
      const nx = dx / m, ny = dy / m;
      p[0] += nx * (r - m); p[1] += ny * (r - m);
      const into = v[0] * nx + v[1] * ny;
      if (into < 0) { v[0] -= nx * into; v[1] -= ny * into; }
    }
  }
}
function castWalls(w, ox, oy, dx, dy, maxT) {
  let best = maxT;
  for (const s of w.walls) {
    const ex = s[2] - s[0], ey = s[3] - s[1];
    const den = dx * ey - dy * ex;
    if (Math.abs(den) < 1e-8) continue;
    const aox = s[0] - ox, aoy = s[1] - oy;
    const t = (aox * ey - aoy * ex) / den, u = (aox * dy - aoy * dx) / den;
    if (t >= 0 && u >= 0 && u <= 1 && t < best) best = t;
  }
  return best;
}
function castCircle(ox, oy, dx, dy, cx, cy, r) {
  const ocx = ox - cx, ocy = oy - cy;
  const b = ocx * dx + ocy * dy, cc = ocx * ocx + ocy * ocy - r * r;
  const disc = b * b - cc;
  if (disc < 0) return -1;
  const s = Math.sqrt(disc);
  let t = -b - s;
  if (t < 0) t = -b + s < 0 ? -1 : 0;
  return t;
}
function lineOfSight(w, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], m = len(dx, dy);
  if (m < 1e-4) return true;
  return castWalls(w, a[0], a[1], dx / m, dy / m, m) >= m - 1e-3;
}

function step(w, move, turn, strafe, fire, enemySpeed) {
  w.damageTaken = 0; w.kills = 0; w.fired = false;
  if (turn === 1) w.h -= D.TurnRate * D.Dt; else if (turn === 2) w.h += D.TurnRate * D.Dt;
  if (w.h > Math.PI) w.h -= 2 * Math.PI; else if (w.h < -Math.PI) w.h += 2 * Math.PI;
  const fx = Math.sin(w.h), fy = Math.cos(w.h), rx = Math.cos(w.h), ry = -Math.sin(w.h);
  const thrust = move === 1 ? D.Accel : move === 2 ? -D.BackAccel : 0;
  const slide = strafe === 1 ? -D.StrafeAccel : strafe === 2 ? D.StrafeAccel : 0;
  w.av[0] += (fx * thrust + rx * slide) * D.Dt; w.av[1] += (fy * thrust + ry * slide) * D.Dt;
  const k = Math.exp(-D.Drag * D.Dt); w.av[0] *= k; w.av[1] *= k;
  w.ap[0] += w.av[0] * D.Dt; w.ap[1] += w.av[1] * D.Dt;
  collideWalls(w, w.ap, w.av, D.AgentRadius);

  w.fireCd = Math.max(0, w.fireCd - D.Dt);
  if (fire === 1 && w.fireCd <= 0) {
    w.fireCd = D.FireCooldown; w.fired = true;
    const tWall = castWalls(w, w.ap[0], w.ap[1], fx, fy, D.FireRange);
    let hit = null, tHit = tWall;
    for (const e of w.enemies) {
      if (!e.alive) continue;
      const t = castCircle(w.ap[0], w.ap[1], fx, fy, e.p[0], e.p[1], D.EnemyRadius);
      if (t >= 0 && t < tHit) { tHit = t; hit = e; }
    }
    w.shotEnd = [w.ap[0] + fx * tHit, w.ap[1] + fy * tHit];
    w.shotHit = hit;
    if (hit && --hit.hp <= 0) { hit.alive = false; w.kills++; }
  }

  const ek = Math.exp(-D.EnemyDrag * D.Dt);
  for (const e of w.enemies) {
    if (!e.alive) continue;
    e.hitCd = Math.max(0, e.hitCd - D.Dt);
    let tx = w.ap[0] - e.p[0], ty = w.ap[1] - e.p[1], dist = len(tx, ty);
    e.chasing = dist < D.SightRange && lineOfSight(w, e.p, w.ap);
    if (e.chasing && dist > 1e-4) { const a = D.EnemyAccel * enemySpeed * D.Dt / dist; e.v[0] += tx * a; e.v[1] += ty * a; }
    e.v[0] *= ek; e.v[1] *= ek;
    e.p[0] += e.v[0] * D.Dt; e.p[1] += e.v[1] * D.Dt;
    collideWalls(w, e.p, e.v, D.EnemyRadius);
    tx = w.ap[0] - e.p[0]; ty = w.ap[1] - e.p[1]; dist = len(tx, ty);
    const minD = D.AgentRadius + D.EnemyRadius;
    if (dist < minD && dist > 1e-4) {
      const nx = tx / dist, ny = ty / dist, ov = minD - dist;
      w.ap[0] += nx * ov * 0.5; w.ap[1] += ny * ov * 0.5;
      e.p[0] -= nx * ov * 0.5; e.p[1] -= ny * ov * 0.5;
      if (e.hitCd <= 0) {
        e.hitCd = D.HitCooldown;
        w.health -= D.ContactDamage; w.damageTaken += D.ContactDamage;
        w.av[0] += nx * 3; w.av[1] += ny * 3;
      }
    }
  }
  for (let i = 0; i < w.enemies.length; i++) for (let j = i + 1; j < w.enemies.length; j++) {
    const a = w.enemies[i], b = w.enemies[j];
    if (!a.alive || !b.alive) continue;
    const dx = b.p[0] - a.p[0], dy = b.p[1] - a.p[1], m = len(dx, dy), minD = D.EnemyRadius * 2;
    if (m < minD && m > 1e-4) {
      const f = (minD - m) * 0.5 / m;
      a.p[0] -= dx * f; a.p[1] -= dy * f; b.p[0] += dx * f; b.p[1] += dy * f;
    }
  }
  collideWalls(w, w.ap, w.av, D.AgentRadius);
  for (const p of w.pickups) {
    if (!p.taken && len(p.p[0] - w.ap[0], p.p[1] - w.ap[1]) < D.AgentRadius + D.PickupRadius) {
      p.taken = true; w.health = Math.min(D.MaxHealth, w.health + D.PickupHeal);
    }
  }
  if (exitOpen(w) && len(w.exit[0] - w.ap[0], w.exit[1] - w.ap[1]) < D.AgentRadius + D.ExitRadius) w.reachedExit = true;
  if (w.health <= 0) w.died = true;
}

/* 90 numbers, as DoomWorld.Observe. Also returns what each ray hit, for drawing. */
function observe(w, o, rayHits) {
  const fx = Math.sin(w.h), fy = Math.cos(w.h), rx = Math.cos(w.h), ry = -Math.sin(w.h);
  const local = (x, y) => [x * rx + y * ry, x * fx + y * fy];
  let i = 0;
  for (let r = 0; r < D.Rays; r++) {
    const a = w.h + (r / (D.Rays - 1) - 0.5) * D.RayFov;
    const dx = Math.sin(a), dy = Math.cos(a);
    let best = castWalls(w, w.ap[0], w.ap[1], dx, dy, D.RayLength);
    let kind = best < D.RayLength ? 0 : -1;
    for (const e of w.enemies) {
      if (!e.alive) continue;
      const t = castCircle(w.ap[0], w.ap[1], dx, dy, e.p[0], e.p[1], D.EnemyRadius);
      if (t >= 0 && t < best) { best = t; kind = 1; }
    }
    for (const p of w.pickups) {
      if (p.taken) continue;
      const t = castCircle(w.ap[0], w.ap[1], dx, dy, p.p[0], p.p[1], D.PickupRadius);
      if (t >= 0 && t < best) { best = t; kind = 2; }
    }
    const te = castCircle(w.ap[0], w.ap[1], dx, dy, w.exit[0], w.exit[1], D.ExitRadius);
    if (te >= 0 && te < best) { best = te; kind = 3; }
    if (rayHits) { rayHits[r * 2] = best; rayHits[r * 2 + 1] = kind; }
    o[i++] = best / D.RayLength;
    for (let k = 0; k < 4; k++) o[i++] = kind === k ? 1 : 0;
  }
  o[i++] = w.health / D.MaxHealth;
  o[i++] = w.fireCd <= 0 ? 1 : 0;
  const v = local(w.av[0], w.av[1]); o[i++] = v[0] / 4.5; o[i++] = v[1] / 4.5;
  const wpP = nextWaypoint(w, w.ap), wp = local(wpP[0] - w.ap[0], wpP[1] - w.ap[1]), wpd = len(wp[0], wp[1]);
  o[i++] = wpd > 1e-4 ? wp[0] / wpd : 0; o[i++] = wpd > 1e-4 ? wp[1] / wpd : 0; o[i++] = Math.min(1, wpd / (D.SquareSize * 1.5));
  const ex = local(w.exit[0] - w.ap[0], w.exit[1] - w.ap[1]), exd = len(ex[0], ex[1]);
  o[i++] = exd > 1e-4 ? ex[0] / exd : 0; o[i++] = exd > 1e-4 ? ex[1] / exd : 0; o[i++] = Math.min(1, exd / (D.SquareSize * 3));
  o[i++] = exitOpen(w) ? 1 : 0;
  o[i++] = enemiesLeft(w) / D.MaxEnemies;
  const { enemy, walk } = nearestEnemy(w);
  if (enemy) {
    const t = nextStepToward(w, enemy.p), to = local(t[0] - w.ap[0], t[1] - w.ap[1]), m = len(to[0], to[1]);
    o[i++] = m > 1e-4 ? to[0] / m : 0; o[i++] = m > 1e-4 ? to[1] / m : 0; o[i++] = Math.min(1, walk / (D.SquareSize * 3));
  } else { o[i++] = 0; o[i++] = 0; o[i++] = 0; }
  return i;
}

/* ---- The brain: ML-Agents PPO policy, 270 inputs (3 stacked frames, oldest first) ---- */
function f16ToF32(u16) {
  const out = new Float32Array(u16.length);
  for (let i = 0; i < u16.length; i++) {
    const h = u16[i], s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 0x1f, m = h & 0x3ff;
    out[i] = e === 0 ? s * m * 5.960464477539063e-8 : e === 31 ? (m ? NaN : s * Infinity) : s * (1 + m / 1024) * Math.pow(2, e - 15);
  }
  return out;
}
function makeBrain(weights, meta) {
  const { obs: O, hidden: H, sizes } = meta;
  let off = 0;
  const take = (n) => { const a = weights.subarray(off, off + n); off += n; return a; };
  const W0 = take(H * O), B0 = take(H), W2 = take(H * H), B2 = take(H);
  const BW = sizes.map((s) => take(s * H)), BB = sizes.map((s) => take(s));
  const h1 = new Float32Array(H), h2 = new Float32Array(H), lg = new Float32Array(8);
  const swish = (x) => x / (1 + Math.exp(-x));
  return function decide(x, actions, rnd, deterministic) {
    for (let i = 0; i < H; i++) { let s = B0[i]; const r = i * O; for (let j = 0; j < O; j++) s += W0[r + j] * x[j]; h1[i] = swish(s); }
    for (let i = 0; i < H; i++) { let s = B2[i]; const r = i * H; for (let j = 0; j < H; j++) s += W2[r + j] * h1[j]; h2[i] = swish(s); }
    for (let k = 0; k < sizes.length; k++) {
      const S = sizes[k], W = BW[k], Bk = BB[k];
      let max = -Infinity, arg = 0;
      for (let a = 0; a < S; a++) {
        let s = Bk[a]; const r = a * H;
        for (let j = 0; j < H; j++) s += W[r + j] * h2[j];
        lg[a] = s; if (s > max) { max = s; arg = a; }
      }
      if (deterministic) { actions[k] = arg; continue; }
      let sum = 0;
      for (let a = 0; a < S; a++) { lg[a] = Math.exp(lg[a] - max); sum += lg[a]; }
      let u = rnd() * sum, pick = S - 1;
      for (let a = 0; a < S; a++) { u -= lg[a]; if (u <= 0) { pick = a; break; } }
      actions[k] = pick;
    }
  };
}

/* Observation stacking as ML-Agents' StackingSensor: newest frame last, zeros after a reset. */
function makeStack() {
  const N = D.ObservationSize, buf = new Float32Array(N * D.Stack), frame = new Float32Array(N);
  return {
    reset() { buf.fill(0); },
    push(w, rayHits) {
      observe(w, frame, rayHits);
      buf.copyWithin(0, N);         // drop the oldest
      buf.set(frame, N * (D.Stack - 1));
      return buf;
    },
  };
}

if (typeof module !== "undefined") {
  module.exports = { D, makeWorld, generate, step, observe, makeBrain, makeStack, f16ToF32, enemiesLeft, exitOpen, pathDistance, castWalls, castCircle, squareOf };
}

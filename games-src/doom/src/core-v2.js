/* Doom Clone, level 2: the world (DoomV2World.cs, line for line).
   Shared by the page and by the Node tests. Unity's 2D frame: x right, y = Unity z.

   What's new since level 1 (core.js):
   - Levels are 1-6 squares that grow as a tree: a corridor of rooms, plus dead ends.
   - Two kinds of enemy: chasers (melee, 4 pistol shots) and imps (keep their distance, strafe,
     and throw fireballs; 3 pistol shots).
   - Three guns, chosen by the fire action itself: pistol (endless ammo), shotgun (5 pellets),
     rocket launcher (a projectile with splash damage, which can hurt him too).
     Shotgun and rocket ammo is capped at 10; their pickups give 10, a health pack gives 5 to each.
   - A power-up: 10 seconds of invulnerability, endless ammo and 1.5x speed.
   The exit stays locked until every enemy is dead. One step() = 1/50 s. */
"use strict";
const D = {
  Dt: 0.02, SquareSize: 8,
  AgentRadius: 0.35, EnemyRadius: 0.4, PickupRadius: 0.3, ExitRadius: 0.6,
  FireballRadius: 0.25, FireballSeeRadius: 0.5, RocketRadius: 0.15,
  // The agent (top speed 4.5; 6.75 when powered up)
  Accel: 18, BackAccel: 10, StrafeAccel: 14, TurnRate: 3, Drag: 4, PowerSpeed: 1.5,
  MaxHealth: 100, PickupHeal: 30,
  // Enemies
  EnemyDrag: 4, SightRange: 10, ContactDamage: 20, HitCooldown: 0.6,
  ChaserAccel: 12, ChaserHealth: 4,
  ImpAccel: 8, ImpHealth: 3, ImpNear: 4.5, ImpFar: 8, ImpStrafeTime: 1.5,
  ImpFireCooldown: 1.8, ImpFirstShot: 1.0, ImpFireRange: 12,
  FireballSpeed: 6, FireballDamage: 15, FireballLife: 3,
  // Guns: 0 pistol, 1 shotgun, 2 rocket launcher
  PistolCooldown: 0.35, PistolRange: 14,
  ShotgunCooldown: 0.8, ShotgunPellets: 5, ShotgunSpread: 0.25, ShotgunRange: 9,
  RocketCooldown: 1.0, RocketSpeed: 14, RocketLife: 1.2, Splash: 2.5, RocketDamage: 8, RocketSelfDamage: 60,
  AmmoCap: 10, WeaponPickupAmmo: 10, HealthPickupAmmo: 5,
  PowerTime: 10,
  // Senses
  Rays: 15, RayFov: 120 * Math.PI / 180, RayLength: 16, RayKinds: 8,
  MaxEnemies: 6, WalkNorm: 40, VelNorm: 6.75,
  ObservationSize: 165, DecisionPeriod: 5, Stack: 3, MaxStep: 6000,
};
// Pickup kinds
const HEALTH = 0, SHOTGUN = 1, ROCKET = 2, POWER = 3;
// Ray kinds: 0 wall, 1 chaser, 2 imp, 3 fireball, 4 health, 5 gun, 6 power-up, 7 exit
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const len = (x, y) => Math.hypot(x, y);
const randInt = (rnd, n) => Math.floor(rnd() * n);

function makeWorld() {
  return {
    squares: [], parent: [], depth: [], door: [], walls: [], exit: [0, 0], exitSquare: 0,
    ap: [0, 0], av: [0, 0], h: 0, health: D.MaxHealth, fireCd: 0,
    hasGun: [true, false, false], ammo: [-1, 0, 0], power: 0,
    enemies: [], pickups: [], fireballs: [], rockets: [],
    // Events from the last step (for rewards and drawing)
    damageTaken: 0, kills: 0, fired: -1, pickedUp: 0, reachedExit: false, died: false,
    shots: [], explosions: [],
  };
}

/* ================================================================ level generation */

const overlap = (a, b) => Math.abs(a[0] - b[0]) < D.SquareSize - 1e-3 && Math.abs(a[1] - b[1]) < D.SquareSize - 1e-3;

/* cfg: { minSquares, maxSquares, branching (0 = one corridor, 1 = bushy), chasers, imps,
          health, shotguns, rockets, powerups, stagger (0..1, slides squares by up to half) } */
function generate(w, rnd, cfg) {
  const S = D.SquareSize;
  const lo = Math.max(1, Math.min(6, cfg.minSquares)), hi = Math.max(lo, Math.min(6, cfg.maxSquares));
  const n = lo + randInt(rnd, hi - lo + 1);
  w.squares = [[0, 0]]; w.parent = [-1]; w.depth = [0];
  for (let i = 1; i < n; i++) {
    let placed = false;
    for (let attempt = 0; attempt < 40 && !placed; attempt++) {
      const base = i >= 2 && rnd() < cfg.branching ? randInt(rnd, i) : i - 1;
      const d = DIRS[randInt(rnd, 4)];
      const slide = (rnd() - 0.5) * S * cfg.stagger;
      const b = w.squares[base];
      const p = [b[0] + d[0] * S + Math.abs(d[1]) * slide, b[1] + d[1] * S + Math.abs(d[0]) * slide];
      if (w.squares.some((q) => overlap(p, q))) continue;
      w.squares.push(p); w.parent.push(base); w.depth.push(w.depth[base] + 1);
      placed = true;
    }
    if (!placed) break;   // boxed in: a smaller level
  }
  buildWalls(w);

  // The exit goes in the square with the longest walk from the start
  let far = 0, farD = -1;
  for (let k = 0; k < w.squares.length; k++) {
    const d = pathBetween(w, w.squares[0], w.squares[k]);
    if (d > farD + 1e-3) { farD = d; far = k; }
  }
  w.exitSquare = far;

  // Spawn spots: the centre and four corner cells of each square's 3 x 3 grid
  const c = S / 3;
  let free = [];
  for (let s = 0; s < w.squares.length; s++) {
    const q = w.squares[s];
    free.push({ sq: s, p: [q[0], q[1]] });
    for (const [ox, oy] of [[-c, -c], [c, -c], [-c, c], [c, c]]) free.push({ sq: s, p: [q[0] + ox, q[1] + oy] });
  }
  let reserve = [];
  const take = (inSquare) => {
    let options = free.filter((x) => inSquare(x.sq));
    if (options.length === 0) options = free;
    if (options.length === 0) options = reserve;     // a crowded level: next to the agent after all
    const pick = options[randInt(rnd, options.length)];
    free = free.filter((x) => x !== pick); reserve = reserve.filter((x) => x !== pick);
    return pick;
  };

  const last = w.squares.length - 1;
  const start = take((s) => s === 0);
  w.ap = [start.p[0], start.p[1]]; w.av = [0, 0];
  w.h = (rnd() * 2 - 1) * Math.PI;
  w.health = D.MaxHealth; w.fireCd = 0; w.power = 0;
  w.hasGun = [true, false, false]; w.ammo = [-1, 0, 0];
  w.exit = take((s) => s === far).p;
  // Spots right next to the agent are kept back, so he isn't jumped on spawn
  reserve = free.filter((x) => len(x.p[0] - w.ap[0], x.p[1] - w.ap[1]) < c * 1.5);
  free = free.filter((x) => !reserve.includes(x));

  w.enemies = [];
  const enemyAt = (imp) => {
    const s = take((sq) => last === 0 || sq > 0);   // in the way: past the first square when there is one
    w.enemies.push({
      p: s.p, v: [0, 0], imp, hp: imp ? D.ImpHealth : D.ChaserHealth, alive: true, hitCd: 0, sees: false,
      fireCd: D.ImpFirstShot, strafe: rnd() < 0.5 ? 1 : -1, strafeT: D.ImpStrafeTime * rnd(),
    });
  };
  for (let i = 0; i < cfg.chasers && (free.length || reserve.length); i++) enemyAt(false);
  for (let i = 0; i < cfg.imps && (free.length || reserve.length); i++) enemyAt(true);

  w.pickups = [];
  const leaves = [];
  for (let k = 1; k < w.squares.length; k++) if (k !== far && !w.parent.includes(k)) leaves.push(k);
  const pickupAt = (kind, inSquare) => { if (free.length || reserve.length) w.pickups.push({ p: take(inSquare).p, kind, taken: false }); };
  // The power-up sits off the way: in a dead end when there is one
  for (let i = 0; i < cfg.powerups; i++) pickupAt(POWER, (s) => leaves.length ? leaves.includes(s) : s > 0 || last === 0);
  for (let i = 0; i < cfg.shotguns; i++) pickupAt(SHOTGUN, () => true);
  for (let i = 0; i < cfg.rockets; i++) pickupAt(ROCKET, () => true);
  for (let i = 0; i < cfg.health; i++) pickupAt(HEALTH, () => true);

  w.fireballs = []; w.rockets = [];
  clearEvents(w);
}

function buildWalls(w) {
  const h = D.SquareSize / 2;
  w.walls = []; w.door = w.squares.map(() => null);
  for (let i = 0; i < w.squares.length; i++) {
    const c = w.squares[i];
    for (let side = 0; side < 4; side++) {
      const n = DIRS[side], alongY = n[0] !== 0;   // the side's edge runs along y
      const fixed = alongY ? c[0] + n[0] * h : c[1] + n[1] * h;
      const lo = (alongY ? c[1] : c[0]) - h, hi = (alongY ? c[1] : c[0]) + h;
      let holeLo = 0, holeHi = 0, hole = false;
      // Rooms open only into their neighbours in the tree: the parent and the children
      for (let j = 0; j < w.squares.length; j++) {
        if (j === i || (w.parent[i] !== j && w.parent[j] !== i)) continue;
        const o = w.squares[j];
        const across = alongY ? Math.abs(o[0] - c[0] - n[0] * D.SquareSize) < 1e-3 : Math.abs(o[1] - c[1] - n[1] * D.SquareSize) < 1e-3;
        if (!across) continue;
        const olo = (alongY ? o[1] : o[0]) - h, ohi = (alongY ? o[1] : o[0]) + h;
        holeLo = Math.max(lo, olo); holeHi = Math.min(hi, ohi);
        hole = holeHi > holeLo;
        if (hole && w.parent[i] === j) {   // the door between i and its parent
          const mid = (holeLo + holeHi) / 2;
          w.door[i] = alongY ? [fixed, mid] : [mid, fixed];
        }
        break;
      }
      const seg = (a, b) => { if (b - a >= 1e-3) w.walls.push(alongY ? [fixed, a, fixed, b] : [a, fixed, b, fixed]); };
      if (hole) { seg(lo, holeLo); seg(holeHi, hi); } else seg(lo, hi);
    }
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

/* The doors to walk through, in order, from square a to square b (up the tree, then down). */
function doorsBetween(w, a, b) {
  const up = [], down = [];
  while (w.depth[a] > w.depth[b]) { up.push(w.door[a]); a = w.parent[a]; }
  while (w.depth[b] > w.depth[a]) { down.push(w.door[b]); b = w.parent[b]; }
  while (a !== b) { up.push(w.door[a]); a = w.parent[a]; down.push(w.door[b]); b = w.parent[b]; }
  for (let i = down.length - 1; i >= 0; i--) up.push(down[i]);
  return up;
}
/* Walking distance between two points, through the doors between their squares. */
function pathBetween(w, a, b) {
  let total = 0, at = a;
  for (const d of doorsBetween(w, squareOf(w, a), squareOf(w, b))) { total += len(d[0] - at[0], d[1] - at[1]); at = d; }
  return total + len(b[0] - at[0], b[1] - at[1]);
}
/* Where the agent should walk next toward a point: the first door on the way, or the point. */
function nextStepToward(w, target) {
  const doors = doorsBetween(w, squareOf(w, w.ap), squareOf(w, target));
  return doors.length ? doors[0] : target;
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
/* The nearest pickup still lying around whose kind passes the test, by walking distance. */
function nearestPickup(w, test) {
  let best = null, walk = Infinity;
  for (const p of w.pickups) {
    if (p.taken || !test(p.kind)) continue;
    const d = pathBetween(w, w.ap, p.p);
    if (d < walk) { walk = d; best = p; }
  }
  return { pickup: best, walk };
}

/* Fire choices: 0 hold, 1 pistol, 2 shotgun, 3 rocket launcher. Guns he doesn't have or is out of
   ammo for are masked off for the brain (ML-Agents action masking). */
function canFire(w, choice) {
  if (choice <= 1) return true;
  const g = choice - 1;
  return w.hasGun[g] && (w.ammo[g] > 0 || w.power > 0);
}

/* ================================================================ simulation */

function clearEvents(w) {
  w.damageTaken = 0; w.kills = 0; w.fired = -1; w.pickedUp = 0;
  w.reachedExit = false; w.died = false; w.shots = []; w.explosions = [];
}
function hurtAgent(w, amount) {
  if (w.power > 0 || amount <= 0) return;
  w.health -= amount; w.damageTaken += amount;
}
function hurtEnemy(w, e, amount) {
  if (!e.alive) return;
  e.hp -= amount;
  if (e.hp <= 1e-4) { e.alive = false; w.kills++; }
}
/* A hitscan from the agent: the first enemy along the ray before a wall, or null. Returns the hit and the end. */
function hitscan(w, dx, dy, range) {
  let tHit = castWalls(w, w.ap[0], w.ap[1], dx, dy, range), hit = null;
  for (const e of w.enemies) {
    if (!e.alive) continue;
    const t = castCircle(w.ap[0], w.ap[1], dx, dy, e.p[0], e.p[1], D.EnemyRadius);
    if (t >= 0 && t < tHit) { tHit = t; hit = e; }
  }
  w.shots.push([w.ap[0] + dx * tHit, w.ap[1] + dy * tHit]);
  return hit;
}
function explode(w, x, y) {
  w.explosions.push([x, y]);
  for (const e of w.enemies) {
    if (!e.alive) continue;
    const d = len(e.p[0] - x, e.p[1] - y);
    if (d < D.Splash) hurtEnemy(w, e, D.RocketDamage * (1 - d / D.Splash));
  }
  const d = len(w.ap[0] - x, w.ap[1] - y);
  if (d < D.Splash) hurtAgent(w, D.RocketSelfDamage * (1 - d / D.Splash));
}

/* move, turn, strafe: 0 none, 1 forward/left/left, 2 back/right/right.  fire: 0 hold, 1-3 a gun. */
function step(w, move, turn, strafe, fire, enemySpeed) {
  clearEvents(w);
  const boost = w.power > 0 ? D.PowerSpeed : 1;

  // ---- Agent ----
  if (turn === 1) w.h -= D.TurnRate * D.Dt; else if (turn === 2) w.h += D.TurnRate * D.Dt;
  if (w.h > Math.PI) w.h -= 2 * Math.PI; else if (w.h < -Math.PI) w.h += 2 * Math.PI;
  const fx = Math.sin(w.h), fy = Math.cos(w.h), rx = Math.cos(w.h), ry = -Math.sin(w.h);
  const thrust = (move === 1 ? D.Accel : move === 2 ? -D.BackAccel : 0) * boost;
  const slide = (strafe === 1 ? -D.StrafeAccel : strafe === 2 ? D.StrafeAccel : 0) * boost;
  w.av[0] += (fx * thrust + rx * slide) * D.Dt; w.av[1] += (fy * thrust + ry * slide) * D.Dt;
  const k = Math.exp(-D.Drag * D.Dt); w.av[0] *= k; w.av[1] *= k;
  w.ap[0] += w.av[0] * D.Dt; w.ap[1] += w.av[1] * D.Dt;
  collideWalls(w, w.ap, w.av, D.AgentRadius);

  // ---- Guns ----
  w.fireCd = Math.max(0, w.fireCd - D.Dt);
  if (fire >= 1 && fire <= 3 && w.fireCd <= 0 && canFire(w, fire)) {
    const g = fire - 1;
    w.fired = g;
    if (g > 0 && w.power <= 0) w.ammo[g]--;
    if (g === 0) {
      w.fireCd = D.PistolCooldown;
      const hit = hitscan(w, fx, fy, D.PistolRange);
      if (hit) hurtEnemy(w, hit, 1);
    } else if (g === 1) {
      w.fireCd = D.ShotgunCooldown;
      for (let p = 0; p < D.ShotgunPellets; p++) {
        const a = w.h + (p / (D.ShotgunPellets - 1) - 0.5) * D.ShotgunSpread;
        const hit = hitscan(w, Math.sin(a), Math.cos(a), D.ShotgunRange);
        if (hit) hurtEnemy(w, hit, 1);
      }
    } else {
      w.fireCd = D.RocketCooldown;
      // Launched from his centre, so a wall in his face stops it right there (and he feels it)
      w.rockets.push({ p: [w.ap[0], w.ap[1]], v: [fx * D.RocketSpeed, fy * D.RocketSpeed], life: D.RocketLife });
    }
  }

  // ---- Rockets: fly until they meet a wall or an enemy, or burn out ----
  for (let i = w.rockets.length - 1; i >= 0; i--) {
    const r = w.rockets[i];
    const sp = len(r.v[0], r.v[1]), dx = r.v[0] / sp, dy = r.v[1] / sp, travel = sp * D.Dt;
    let t = castWalls(w, r.p[0], r.p[1], dx, dy, travel + D.RocketRadius);
    let boom = t < travel + D.RocketRadius;
    if (boom) t = Math.max(0, t - D.RocketRadius); else t = travel;
    for (const e of w.enemies) {
      if (!e.alive) continue;
      const te = castCircle(r.p[0], r.p[1], dx, dy, e.p[0], e.p[1], D.EnemyRadius + D.RocketRadius);
      if (te >= 0 && te <= t) { t = te; boom = true; }
    }
    r.p[0] += dx * t; r.p[1] += dy * t;
    r.life -= D.Dt;
    if (boom || r.life <= 0) { explode(w, r.p[0], r.p[1]); w.rockets.splice(i, 1); }
  }

  // ---- Enemies ----
  const ek = Math.exp(-D.EnemyDrag * D.Dt);
  for (const e of w.enemies) {
    if (!e.alive) continue;
    e.hitCd = Math.max(0, e.hitCd - D.Dt);
    let tx = w.ap[0] - e.p[0], ty = w.ap[1] - e.p[1], dist = len(tx, ty);
    e.sees = dist < D.SightRange && lineOfSight(w, e.p, w.ap);
    if (e.sees && dist > 1e-4) {
      const ux = tx / dist, uy = ty / dist;
      if (!e.imp) {
        const a = D.ChaserAccel * enemySpeed * D.Dt; e.v[0] += ux * a; e.v[1] += uy * a;
      } else {
        // Keep between ImpNear and ImpFar, and strafe side to side
        e.strafeT -= D.Dt;
        if (e.strafeT <= 0) { e.strafe = -e.strafe; e.strafeT = D.ImpStrafeTime; }
        const radial = dist < D.ImpNear ? -1 : dist > D.ImpFar ? 1 : 0;
        let mx = ux * radial + uy * e.strafe, my = uy * radial - ux * e.strafe;
        const m = len(mx, my), a = D.ImpAccel * enemySpeed * D.Dt / m;
        e.v[0] += mx * a; e.v[1] += my * a;
        e.fireCd -= D.Dt;
        if (e.fireCd <= 0 && dist < D.ImpFireRange) {
          e.fireCd = D.ImpFireCooldown;
          const o = Math.min(D.EnemyRadius + D.FireballRadius + 0.05, dist);   // never past him
          w.fireballs.push({ p: [e.p[0] + ux * o, e.p[1] + uy * o], v: [ux * D.FireballSpeed, uy * D.FireballSpeed], life: D.FireballLife });
        }
      }
    }
    e.v[0] *= ek; e.v[1] *= ek;
    e.p[0] += e.v[0] * D.Dt; e.p[1] += e.v[1] * D.Dt;
    collideWalls(w, e.p, e.v, D.EnemyRadius);

    // Contact: push apart, and hurt the agent
    tx = w.ap[0] - e.p[0]; ty = w.ap[1] - e.p[1]; dist = len(tx, ty);
    const minD = D.AgentRadius + D.EnemyRadius;
    if (dist < minD && dist > 1e-4) {
      const nx = tx / dist, ny = ty / dist, ov = minD - dist;
      w.ap[0] += nx * ov * 0.5; w.ap[1] += ny * ov * 0.5;
      e.p[0] -= nx * ov * 0.5; e.p[1] -= ny * ov * 0.5;
      if (e.hitCd <= 0) {
        e.hitCd = D.HitCooldown;
        hurtAgent(w, D.ContactDamage);
        w.av[0] += nx * 3; w.av[1] += ny * 3;   // knockback
      }
    }
  }
  // Enemies don't stack on top of each other
  for (let i = 0; i < w.enemies.length; i++) for (let j = i + 1; j < w.enemies.length; j++) {
    const a = w.enemies[i], b = w.enemies[j];
    if (!a.alive || !b.alive) continue;
    const dx = b.p[0] - a.p[0], dy = b.p[1] - a.p[1], m = len(dx, dy), minD = D.EnemyRadius * 2;
    if (m < minD && m > 1e-4) {
      const f = (minD - m) * 0.5 / m;
      a.p[0] -= dx * f; a.p[1] -= dy * f; b.p[0] += dx * f; b.p[1] += dy * f;
    }
  }
  // Pushing may have nudged someone into a wall
  for (const e of w.enemies) if (e.alive) collideWalls(w, e.p, e.v, D.EnemyRadius);
  collideWalls(w, w.ap, w.av, D.AgentRadius);

  // ---- Fireballs: fly until they meet a wall or the agent, or burn out ----
  for (let i = w.fireballs.length - 1; i >= 0; i--) {
    const f = w.fireballs[i];
    const sp = len(f.v[0], f.v[1]), dx = f.v[0] / sp, dy = f.v[1] / sp, travel = sp * D.Dt;
    const tWall = castWalls(w, f.p[0], f.p[1], dx, dy, travel + D.FireballRadius);
    const tHit = castCircle(f.p[0], f.p[1], dx, dy, w.ap[0], w.ap[1], D.AgentRadius + D.FireballRadius);
    f.life -= D.Dt;
    if (tHit >= 0 && tHit <= travel && tHit <= tWall) { hurtAgent(w, D.FireballDamage); w.fireballs.splice(i, 1); continue; }
    if (tWall < travel + D.FireballRadius || f.life <= 0) { w.fireballs.splice(i, 1); continue; }
    f.p[0] += dx * travel; f.p[1] += dy * travel;
  }

  // ---- Pickups ----
  for (const p of w.pickups) {
    if (p.taken || len(p.p[0] - w.ap[0], p.p[1] - w.ap[1]) >= D.AgentRadius + D.PickupRadius) continue;
    p.taken = true; w.pickedUp++;
    if (p.kind === HEALTH) {
      w.health = Math.min(D.MaxHealth, w.health + D.PickupHeal);
      for (let g = 1; g < 3; g++) if (w.hasGun[g]) w.ammo[g] = Math.min(D.AmmoCap, w.ammo[g] + D.HealthPickupAmmo);
    } else if (p.kind === POWER) {
      w.power = D.PowerTime;
    } else {
      const g = p.kind;   // SHOTGUN = 1, ROCKET = 2: the same as the gun numbers
      w.hasGun[g] = true;
      w.ammo[g] = Math.min(D.AmmoCap, w.ammo[g] + D.WeaponPickupAmmo);
    }
  }
  w.power = Math.max(0, w.power - D.Dt);

  if (exitOpen(w) && len(w.exit[0] - w.ap[0], w.exit[1] - w.ap[1]) < D.AgentRadius + D.ExitRadius) w.reachedExit = true;
  if (w.health <= 0) w.died = true;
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
/* Distance along a unit ray to the first wall, or maxT. */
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
/* Distance along a unit ray to a circle, or -1. */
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

/* ================================================================ senses */

/* 165 numbers, as DoomV2World.Observe.
   15 rays across 120 degrees, left to right, each: distance (0..1), then what it hit as one-hot
   (wall, chaser, imp, fireball, health, gun, power-up, exit; all zero if nothing)            135
   health, gun ready, has shotgun, shotgun ammo, has rockets, rocket ammo, power-up time left    7
   velocity (his frame)                                                                          2
   next step toward the exit (his frame: unit direction + walking distance), the exit itself     6
   exit open, enemies left                                                                       2
   next step toward the nearest enemy (direction + walk) and whether it's an imp                 4
   next step toward the nearest gun pickup, health pickup and power-up (direction + walk each)   9
   Also fills rayHits (distance, kind) for drawing, when given. */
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
      if (t >= 0 && t < best) { best = t; kind = e.imp ? 2 : 1; }
    }
    for (const f of w.fireballs) {
      const t = castCircle(w.ap[0], w.ap[1], dx, dy, f.p[0], f.p[1], D.FireballSeeRadius);
      if (t >= 0 && t < best) { best = t; kind = 3; }
    }
    for (const p of w.pickups) {
      if (p.taken) continue;
      const t = castCircle(w.ap[0], w.ap[1], dx, dy, p.p[0], p.p[1], D.PickupRadius);
      if (t >= 0 && t < best) { best = t; kind = p.kind === HEALTH ? 4 : p.kind === POWER ? 6 : 5; }
    }
    const te = castCircle(w.ap[0], w.ap[1], dx, dy, w.exit[0], w.exit[1], D.ExitRadius);
    if (te >= 0 && te < best) { best = te; kind = 7; }
    if (rayHits) { rayHits[r * 2] = best; rayHits[r * 2 + 1] = kind; }
    o[i++] = best / D.RayLength;
    for (let k2 = 0; k2 < D.RayKinds; k2++) o[i++] = kind === k2 ? 1 : 0;
  }
  o[i++] = Math.max(0, w.health) / D.MaxHealth;
  o[i++] = w.fireCd <= 0 ? 1 : 0;
  o[i++] = w.hasGun[1] ? 1 : 0; o[i++] = Math.max(0, w.ammo[1]) / D.AmmoCap;
  o[i++] = w.hasGun[2] ? 1 : 0; o[i++] = Math.max(0, w.ammo[2]) / D.AmmoCap;
  o[i++] = w.power / D.PowerTime;
  const v = local(w.av[0], w.av[1]), clamp1 = (x) => Math.max(-1, Math.min(1, x));
  o[i++] = clamp1(v[0] / D.VelNorm); o[i++] = clamp1(v[1] / D.VelNorm);

  // A target as: unit direction to the next step on the way (his frame), walking distance (0..1)
  const toward = (target, walk) => {
    const t = nextStepToward(w, target), to = local(t[0] - w.ap[0], t[1] - w.ap[1]), m = len(to[0], to[1]);
    o[i++] = m > 1e-4 ? to[0] / m : 0; o[i++] = m > 1e-4 ? to[1] / m : 0; o[i++] = Math.min(1, walk / D.WalkNorm);
  };
  const none = () => { o[i++] = 0; o[i++] = 0; o[i++] = 0; };

  toward(w.exit, pathBetween(w, w.ap, w.exit));
  const ex = local(w.exit[0] - w.ap[0], w.exit[1] - w.ap[1]), exd = len(ex[0], ex[1]);
  o[i++] = exd > 1e-4 ? ex[0] / exd : 0; o[i++] = exd > 1e-4 ? ex[1] / exd : 0; o[i++] = Math.min(1, exd / D.WalkNorm);
  o[i++] = exitOpen(w) ? 1 : 0;
  o[i++] = enemiesLeft(w) / D.MaxEnemies;

  const { enemy, walk } = nearestEnemy(w);
  if (enemy) { toward(enemy.p, walk); o[i++] = enemy.imp ? 1 : 0; } else { none(); o[i++] = 0; }

  for (const test of [(k) => k === SHOTGUN || k === ROCKET, (k) => k === HEALTH, (k) => k === POWER]) {
    const { pickup, walk: pw } = nearestPickup(w, test);
    if (pickup) toward(pickup.p, pw); else none();
  }
  return i;
}

/* ---- The brain: ML-Agents PPO policy, 495 inputs (3 stacked frames, oldest first) ---- */
function f16ToF32(u16) {
  const out = new Float32Array(u16.length);
  for (let i = 0; i < u16.length; i++) {
    const h = u16[i], s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 0x1f, m = h & 0x3ff;
    out[i] = e === 0 ? s * m * 5.960464477539063e-8 : e === 31 ? (m ? NaN : s * Infinity) : s * (1 + m / 1024) * Math.pow(2, e - 15);
  }
  return out;
}
/* masks[k] (optional): a function (choice) => allowed, for branch k. Masked choices are never picked,
   as ML-Agents does with WriteDiscreteActionMask. */
function makeBrain(weights, meta) {
  const { obs: O, hidden: H, sizes } = meta;
  let off = 0;
  const take = (n) => { const a = weights.subarray(off, off + n); off += n; return a; };
  const W0 = take(H * O), B0 = take(H), W2 = take(H * H), B2 = take(H);
  const BW = sizes.map((s) => take(s * H)), BB = sizes.map((s) => take(s));
  const h1 = new Float32Array(H), h2 = new Float32Array(H), lg = new Float32Array(8), ok = new Uint8Array(8);
  const swish = (x) => x / (1 + Math.exp(-x));
  return function decide(x, actions, rnd, deterministic, masks) {
    for (let i = 0; i < H; i++) { let s = B0[i]; const r = i * O; for (let j = 0; j < O; j++) s += W0[r + j] * x[j]; h1[i] = swish(s); }
    for (let i = 0; i < H; i++) { let s = B2[i]; const r = i * H; for (let j = 0; j < H; j++) s += W2[r + j] * h1[j]; h2[i] = swish(s); }
    for (let k = 0; k < sizes.length; k++) {
      const S = sizes[k], W = BW[k], Bk = BB[k], mask = masks && masks[k];
      let max = -Infinity, arg = 0;
      for (let a = 0; a < S; a++) {
        ok[a] = !mask || mask(a) ? 1 : 0;
        let s = Bk[a]; const r = a * H;
        for (let j = 0; j < H; j++) s += W[r + j] * h2[j];
        lg[a] = s; if (ok[a] && s > max) { max = s; arg = a; }
      }
      if (deterministic) { actions[k] = arg; continue; }
      let sum = 0;
      for (let a = 0; a < S; a++) { lg[a] = ok[a] ? Math.exp(lg[a] - max) : 0; sum += lg[a]; }
      let u = rnd() * sum, pick = arg;
      for (let a = 0; a < S; a++) { if (!ok[a]) continue; u -= lg[a]; if (u <= 0) { pick = a; break; } }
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
      buf.copyWithin(0, N);
      buf.set(frame, N * (D.Stack - 1));
      return buf;
    },
  };
}

/* The full game, as DoomV2Agent plays it without a trainer (and as the page shows it). */
const FULL_GAME = { minSquares: 4, maxSquares: 6, branching: 0.5, chasers: 3, imps: 2, health: 2, shotguns: 1, rockets: 1, powerups: 1, stagger: 1 };

if (typeof module !== "undefined") {
  module.exports = {
    D, HEALTH, SHOTGUN, ROCKET, POWER, FULL_GAME, makeWorld, generate, step, observe, canFire, makeBrain, makeStack, f16ToF32,
    enemiesLeft, exitOpen, pathBetween, nearestEnemy, nearestPickup, nextStepToward, doorsBetween, squareOf, castWalls, castCircle, lineOfSight,
  };
}

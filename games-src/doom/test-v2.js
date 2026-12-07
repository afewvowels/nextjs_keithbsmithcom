// Doom Clone level 2: checks on the world in core-v2.js, with no brain needed.
//  1. Level generation for every curriculum lesson: room counts, doors on shared edges, every room
//     reachable, exit in the farthest room, enemies and pickups placed.
//  2. Random walks: nobody leaves the level, nothing turns into NaN.
//  3. A scripted bot (it reads the world directly) plays every lesson, to show each lesson is winnable
//     and the guns, splash, fireballs and power-up all do what they should.
// Usage: node games-src/doom/test-v2.js [levels per lesson]
"use strict";
const path = require("path");
const M = require(path.join(__dirname, "src/core-v2.js"));
const { D } = M;

function mulberry32(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// The lessons in config/DoomV2.yaml (keep in step)
const LESSONS = {
  OneOnOne: { minSquares: 1, maxSquares: 1, branching: 0, chasers: 1, imps: 0, health: 0, shotguns: 0, rockets: 0, powerups: 0, stagger: 1, speed: 0.5 },
  Rooms:    { minSquares: 2, maxSquares: 3, branching: 0, chasers: 2, imps: 0, health: 1, shotguns: 0, rockets: 0, powerups: 0, stagger: 1, speed: 0.75 },
  Imps:     { minSquares: 2, maxSquares: 3, branching: 0, chasers: 1, imps: 1, health: 1, shotguns: 1, rockets: 0, powerups: 0, stagger: 1, speed: 0.85 },
  Arsenal:  { minSquares: 3, maxSquares: 4, branching: 0.3, chasers: 2, imps: 1, health: 1, shotguns: 1, rockets: 1, powerups: 0, stagger: 1, speed: 1 },
  FullGame: { ...M.FULL_GAME, speed: 1 },
};
const runs = +(process.argv[2] || 200);
let failures = 0;
const fail = (msg) => { failures++; if (failures < 20) console.log("  FAIL", msg); };
const inLevel = (w, p, r) => w.squares.some((q) => Math.abs(p[0] - q[0]) <= D.SquareSize / 2 - r + 1e-2 && Math.abs(p[1] - q[1]) <= D.SquareSize / 2 - r + 1e-2)
  || w.door.some((d) => d && Math.hypot(p[0] - d[0], p[1] - d[1]) < D.SquareSize / 2);   // walking through a door

// ---------------------------------------------------------------- 1. generation
console.log("1. Level generation");
for (const [name, cfg] of Object.entries(LESSONS)) {
  const rnd = mulberry32(11), w = M.makeWorld();
  const sizes = {}; let leaves = 0, enemies = 0, pickups = 0;
  for (let n = 0; n < runs * 5; n++) {
    M.generate(w, rnd, cfg);
    const S = w.squares.length; sizes[S] = (sizes[S] || 0) + 1;
    for (let a = 0; a < S; a++) for (let b = a + 1; b < S; b++)
      if (Math.abs(w.squares[a][0] - w.squares[b][0]) < D.SquareSize - 1e-3 && Math.abs(w.squares[a][1] - w.squares[b][1]) < D.SquareSize - 1e-3) fail(`${name}: rooms ${a} and ${b} overlap`);
    for (let k = 1; k < S; k++) {
      const d = w.door[k];
      if (!d) { fail(`${name}: room ${k} has no door`); continue; }
      const q = w.squares[k], pq = w.squares[w.parent[k]];
      const onK = Math.abs(Math.max(Math.abs(d[0] - q[0]), Math.abs(d[1] - q[1])) - D.SquareSize / 2) < 1e-3;
      const onP = Math.abs(Math.max(Math.abs(d[0] - pq[0]), Math.abs(d[1] - pq[1])) - D.SquareSize / 2) < 1e-3;
      if (!onK || !onP) fail(`${name}: door ${k} is not on the shared edge`);
      // The door is really open: walk straight through it, the walls let us
      const c = M.castWalls(w, q[0], q[1], (d[0] - q[0]) / Math.hypot(d[0] - q[0], d[1] - q[1]), (d[1] - q[1]) / Math.hypot(d[0] - q[0], d[1] - q[1]), 99);
      if (c < Math.hypot(d[0] - q[0], d[1] - q[1]) + 0.5) fail(`${name}: door ${k} is walled up`);
    }
    if (M.squareOf(w, w.ap) !== 0) fail(`${name}: agent not in room 0`);
    if (M.squareOf(w, w.exit) !== w.exitSquare) fail(`${name}: exit not in its room`);
    for (let k = 0; k < S; k++) if (M.pathBetween(w, w.squares[0], w.squares[k]) > M.pathBetween(w, w.squares[0], w.squares[w.exitSquare]) + 1e-3) fail(`${name}: exit not in the farthest room`);
    for (let k = 1; k < S; k++) if (k !== w.exitSquare && !w.parent.includes(k)) leaves++;
    enemies += w.enemies.length; pickups += w.pickups.length;
    if (w.enemies.length !== cfg.chasers + cfg.imps) fail(`${name}: ${w.enemies.length} enemies of ${cfg.chasers + cfg.imps}`);
    for (const e of w.enemies) if (Math.hypot(e.p[0] - w.ap[0], e.p[1] - w.ap[1]) < 1.2) fail(`${name}: enemy on top of the agent`);
  }
  const N = runs * 5;
  console.log(`  ${name.padEnd(9)} rooms ${JSON.stringify(sizes)}  dead ends/level ${(leaves / N).toFixed(2)}  enemies ${(enemies / N).toFixed(2)}  pickups ${(pickups / N).toFixed(2)}`);
}

// ---------------------------------------------------------------- 2. random walks
console.log("2. Random walks (everyone stays inside, no NaN)");
{
  const rnd = mulberry32(5), w = M.makeWorld();
  let steps = 0;
  for (let n = 0; n < runs; n++) {
    M.generate(w, rnd, M.FULL_GAME);
    let a = [0, 0, 0, 0];
    for (let t = 0; t < 3000 && !w.died; t++) {
      if (t % 5 === 0) a = [Math.floor(rnd() * 3), Math.floor(rnd() * 3), Math.floor(rnd() * 3), Math.floor(rnd() * 4)];
      if (!M.canFire(w, a[3])) a[3] = 0;
      M.step(w, a[0], a[1], a[2], a[3], 1); steps++;
      if (!inLevel(w, w.ap, D.AgentRadius)) { fail(`agent left the level at ${w.ap}`); break; }
      for (const e of w.enemies) if (e.alive && !inLevel(w, e.p, D.EnemyRadius)) { fail(`enemy left the level at ${e.p}`); break; }
      if (!Number.isFinite(w.ap[0] + w.ap[1] + w.health)) { fail("NaN"); break; }
    }
    const o = new Float32Array(D.ObservationSize);
    const used = M.observe(w, o);
    if (used !== D.ObservationSize) fail(`observe wrote ${used} numbers, not ${D.ObservationSize}`);
    if (!o.every(Number.isFinite)) fail("observation has NaN");
    if (o.some((v) => v < -1.0001 || v > 1.0001)) fail(`observation out of -1..1: ${o.filter((v) => v < -1 || v > 1)}`);
  }
  console.log(`  ${steps.toLocaleString()} steps`);
}

// ---------------------------------------------------------------- 3. the scripted bot
console.log("3. A scripted bot that can see everything, per lesson");
const angleTo = (w, p) => { const a = Math.atan2(p[0] - w.ap[0], p[1] - w.ap[1]) - w.h; return Math.atan2(Math.sin(a), Math.cos(a)); };
function bot(w, t) {
  const { enemy, walk } = M.nearestEnemy(w);
  // Detours: a gun he hasn't got, health when hurt, the power-up, if they're close
  const want = M.nearestPickup(w, (k) => (k === M.SHOTGUN && !w.hasGun[1]) || (k === M.ROCKET && !w.hasGun[2]) || (k === M.HEALTH && w.health < 60) || k === M.POWER);
  let goal = enemy ? enemy.p : w.exit;
  if (want.pickup && want.walk < (enemy ? Math.min(walk, 10) : 6)) goal = want.pickup.p;
  const way = M.nextStepToward(w, goal);
  const visible = enemy && M.lineOfSight(w, w.ap, enemy.p);
  const dist = enemy ? Math.hypot(enemy.p[0] - w.ap[0], enemy.p[1] - w.ap[1]) : 99;
  const aim = visible && dist < 13 ? angleTo(w, enemy.p) : angleTo(w, way);
  const turn = aim < -0.05 ? 1 : aim > 0.05 ? 2 : 0;
  const wayA = angleTo(w, way);
  let move = Math.abs(wayA) < 1.2 ? 1 : Math.abs(wayA) > 2.2 ? 2 : 0;
  let strafe = wayA < -0.3 ? 1 : wayA > 0.3 ? 2 : 0;
  if (visible && !enemy.imp && dist < 2.5 && w.power <= 0) move = 2;            // back off a chaser
  if (visible && enemy.imp) strafe = Math.floor(t / 60) % 2 ? 1 : 2;            // dodge
  let fire = 0;
  if (visible && Math.abs(angleTo(w, enemy.p)) < 0.08) {
    if (M.canFire(w, 3) && (dist > 3.5 || w.power > 0)) fire = 3;
    else if (M.canFire(w, 2) && dist < 7) fire = 2;
    else fire = 1;
  }
  return [move, turn, strafe, fire];
}
for (const [name, cfg] of Object.entries(LESSONS)) {
  const rnd = mulberry32(99), w = M.makeWorld();
  const st = { wins: 0, deaths: 0, time: 0, fired: [0, 0, 0], selfHits: 0, fireballHits: 0, powerUps: 0, kills: 0 };
  for (let n = 0; n < runs; n++) {
    M.generate(w, rnd, cfg);
    let a = [0, 0, 0, 0], t = 0;
    for (; t < D.MaxStep; t++) {
      if (t % D.DecisionPeriod === 0) a = bot(w, t);
      const hp = w.health, fb = w.fireballs.length, power = w.power;
      M.step(w, a[0], a[1], a[2], a[3], cfg.speed);
      if (w.fired >= 0) st.fired[w.fired]++;
      st.kills += w.kills;
      if (w.explosions.some((x) => Math.hypot(x[0] - w.ap[0], x[1] - w.ap[1]) < D.Splash) && w.damageTaken > 0) st.selfHits++;
      if (w.fireballs.length < fb && w.health < hp) st.fireballHits++;
      if (w.power > power + 1) st.powerUps++;
      if (w.reachedExit || w.died) break;
    }
    if (w.reachedExit) { st.wins++; st.time += t * D.Dt; }
    if (w.died) st.deaths++;
  }
  console.log(`  ${name.padEnd(9)} won ${String(st.wins).padStart(3)}/${runs}  died ${String(st.deaths).padStart(3)}  avg ${(st.time / Math.max(1, st.wins)).toFixed(1).padStart(5)} s` +
    `  shots p/s/r ${st.fired.join("/")}  kills ${st.kills}  rocket self-hits ${st.selfHits}  fireball hits ${st.fireballHits}  power-ups ${st.powerUps}`);
}

// ---------------------------------------------------------------- 4. small rule checks
console.log("4. Rules");
{
  const w = M.makeWorld();
  M.generate(w, mulberry32(3), { ...LESSONS.OneOnOne, chasers: 0 });
  w.enemies = [];
  const check = (cond, msg) => { if (!cond) fail(msg); };
  check(M.canFire(w, 1) && !M.canFire(w, 2) && !M.canFire(w, 3), "only the pistol at the start");
  w.pickups = [{ p: [w.ap[0], w.ap[1]], kind: M.SHOTGUN, taken: false }];
  M.step(w, 0, 0, 0, 0, 1);
  check(w.hasGun[1] && w.ammo[1] === 10, `shotgun pickup gives 10 (got ${w.ammo[1]})`);
  w.ammo[1] = 7;
  w.pickups = [{ p: [w.ap[0], w.ap[1]], kind: M.HEALTH, taken: false }];
  w.health = 50; M.step(w, 0, 0, 0, 0, 1);
  check(w.health === 80 && w.ammo[1] === 10 && w.ammo[2] === 0, `health pack: +30 health, +5 ammo capped at 10, nothing for guns he hasn't got (${w.health}, ${w.ammo})`);
  w.fireCd = 0; M.step(w, 0, 0, 0, 2, 1);
  check(w.fired === 1 && w.ammo[1] === 9, "a shotgun blast uses one shell");
  w.ammo[1] = 0; check(!M.canFire(w, 2), "no shells, no shotgun");
  w.pickups = [{ p: [w.ap[0], w.ap[1]], kind: M.POWER, taken: false }];
  M.step(w, 0, 0, 0, 0, 1);
  check(w.power > 9.9 && M.canFire(w, 2), "power-up: endless ammo");
  w.fireCd = 0; M.step(w, 0, 0, 0, 2, 1);
  check(w.ammo[1] === 0 && w.fired === 1, "power-up: firing uses no ammo");
  // Point-blank rocket into a wall: hurts normally, not when powered up
  w.hasGun[2] = true; w.ammo[2] = 5;
  const wallAhead = () => { const q = w.squares[0]; w.ap = [q[0], q[1] + D.SquareSize / 2 - 0.5]; w.h = 0; w.av = [0, 0]; };
  wallAhead(); w.fireCd = 0; w.power = 3; w.health = 100;
  for (let i = 0; i < 10; i++) M.step(w, 0, 0, 0, i === 0 ? 3 : 0, 1);
  check(w.health === 100, `no self-splash when powered up (health ${w.health})`);
  wallAhead(); w.fireCd = 0; w.power = 0; w.health = 100;
  let hurt = 0;
  for (let i = 0; i < 10; i++) { M.step(w, 0, 0, 0, i === 0 ? 3 : 0, 1); hurt += w.damageTaken; }
  check(hurt > 30, `point-blank rocket hurts (${hurt.toFixed(1)})`);
  console.log(`  point-blank rocket into a wall: ${hurt.toFixed(1)} damage`);
  // Kill counts with each gun from 3 m
  for (const [gun, label] of [[1, "pistol"], [2, "shotgun"], [3, "rocket"]]) for (const imp of [false, true]) {
    const q = w.squares[0];
    w.ap = [q[0], q[1] - 2]; w.h = 0; w.av = [0, 0]; w.power = 5; w.hasGun = [true, true, true];
    w.enemies = [{ p: [q[0], q[1] + 1], v: [0, 0], imp, hp: imp ? D.ImpHealth : D.ChaserHealth, alive: true, hitCd: 0, sees: false, fireCd: 99, strafe: 1, strafeT: 99 }];
    w.rockets = []; w.fireballs = [];
    let shots = 0;
    for (let i = 0; i < 2000 && w.enemies[0].alive; i++) {
      w.enemies[0].p = [q[0], q[1] + 1]; w.enemies[0].v = [0, 0]; w.ap = [q[0], q[1] - 2]; w.h = 0;
      M.step(w, 0, 0, 0, gun, 0); if (w.fired >= 0) shots++;
    }
    console.log(`  ${label.padEnd(7)} vs ${imp ? "imp   " : "chaser"}: ${shots} shot${shots === 1 ? "" : "s"}`);
  }
}

console.log(failures ? `\n${failures} FAILURES` : "\nAll checks passed");
process.exit(failures ? 1 : 0);

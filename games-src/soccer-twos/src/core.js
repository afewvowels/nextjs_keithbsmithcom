// Soccer Twos for the web: game version 4, a port of python_soccer_league's soccer/game.py (one game
// instead of many side by side), plus the brain at the bottom (soccer/brain.py's entity network). Keep it
// in step with game.py: games-src/soccer-twos/parity.py checks the two against each other step for step.
//
// Version 4 (Dec 15, 2026) is a from-scratch redesign: running into the ball dribbles it, kicking is an
// explicit choice of eight (none, forward, chip, 45 degrees left/right, 90 degrees left/right, rear), a
// dribbled ball is won only from the front or side, turnovers cost the team that lost the ball, and each
// player sees an entity list (itself, the ball, the pitch and every other player) instead of rays.
// new SoccerWorld(seed, k) plays k a side, 1 to 5, on a pitch scaled to fit.
//
// Units are metres. x runs along the pitch (goal to goal), y across it. Heading 0 faces +y, positive turns
// right: forward = (sin h, cos h), right = (cos h, -sin h). Team 0 (blue) defends the -x goal.

const P = {
  dt: 0.02, substeps: 5,    // 50 physics steps a second, a decision every 5 (10 a second)
  halfL: 16, halfW: 10,     // 2v2's pitch inside the walls: 32 x 20 (every length scales by sqrt(k / 2))
  corner: 2, goalHalf: 3, goalDepth: 2,
  agentR: 0.5, ballR: 0.45,
  speed: 4, backSpeed: 2, latSpeed: 2.5, turnRate: 3, accel: 10,
  ballDrag: 0.55, ballMax: 18, wallBounce: 0.75, bodyBounce: 0.5,
  gravity: 9.81, headH: 0.9, crossbar: 2.5, groundBounce: 0.45, airDrag: 0.15,
  sprintTime: 1, sprintCooldown: 4, sprintMult: 1.5,
  trapSpeed: 7.5,           // a slow ball (under this) is trapped; a faster one bounces off or flies through
  passMin: 3,               // a pass counts if the ball travelled this far from the passer
  possLoose: 75,            // 1.5 s untouched: nobody's ball
  maxSteps: 5000,           // 100 s at 2v2
  // kicking: relative to facing (+ = right), m/s along the ground
  kickDeg: [0, 0, 0, -45, 45, -90, 90, 180],
  kickSpeeds: [0, 14, 8.5, 10, 10, 6, 6, 6],
  chipUp: 5.5,
  kickReach: 0.4,           // a kick works with the ball this close to touching the player, on any side
  kickCooldown: 0.4,
  kickGhost: 0.3,           // the kicker is see-through to the ball this long (side and rear kicks)
  // dribbling, control and challenges
  controlSteps: 15, controlReach: 0.4, nearGap: 0.1,
  dribbleSpeed: 0.8,        // a dribbler moves at this share of their speed (sprint still applies)
  dribbleNudge: 0.4,        // a dribbled ball leaves the body this much faster than the player
  challengeDeg: 110,        // an opponent wins a controlled ball within this of the dribbler's facing
  stealGrace: 25,           // 0.5 s after a steal nobody can win it back
  shotWide: 2, passShotSteps: 150,
  // the scripted players
  hardShoot: 16, hardPressK: 3,
};
const KICK_NAMES = ["none", "forward", "chip", "left 45", "right 45", "left 90", "right 90", "rear"];
const CHALLENGE_COS = Math.cos(P.challengeDeg * Math.PI / 180);
const T_TOUCH = 0, T_KICK = 1, T_CHIP = 2;
const GOAL_KINDS = ["dribbled in", "a shot", "a shot after a pass", "a chip", "an own goal"];
// the observation: one frame is self (8), ball (14), pitch (16), then 9 other-player slots of 10
const MATE_SLOTS = 4, SLOTS = 9, SELF_F = 8, BALL_F = 14, PITCH_F = 16, ENT_F = 10;
const GLOBAL_F = SELF_F + BALL_F + PITCH_F, FRAME = GLOBAL_F + SLOTS * ENT_F, STACK = 2, OBS = STACK * FRAME;
const POS_SCALE = 30, DIST_SCALE = 40;
const BRANCHES = [3, 3, 3, 8, 2];
const SIZES = [1, 2, 3, 4, 5];

// Each game's random stream: game.py's game_seed (splitmix64 of the seed and game 0, folded to 32 bits),
// then xorshift32, so a seed gives the same kick-offs as an Arena with that seed.
function gameSeed(seed, e = 0) {
  const M = (1n << 64n) - 1n;
  let x = (BigInt(seed) * 0x9E3779B97F4A7C15n + BigInt(e) * 0xBF58476D1CE4E5B9n + 0x94D049BB133111EBn) & M;
  x = ((x ^ (x >> 30n)) * 0xBF58476D1CE4E5B9n) & M;
  x = ((x ^ (x >> 27n)) * 0x94D049BB133111EBn) & M;
  x ^= x >> 31n;
  return Number(x & 0xFFFFFFFFn) || 0x9E3779B9;
}
function mulberry32(seed) {   // for dice and tests (not the world)
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Wall segments. goal: -1 none, 0 the goal team 0 defends (-x), 1 the goal team 1 defends (+x).
function buildWalls(sc = 1) {
  const L = P.halfL * sc, W = P.halfW * sc, c = P.corner * sc, g = P.goalHalf * sc, D = P.goalDepth;
  const pts = [
    [-L, g], [-L, W - c], [-L + c, W], [L - c, W], [L, W - c], [L, g],
    [L + D, g], [L + D, -g], [L, -g],
    [L, -W + c], [L - c, -W], [-L + c, -W], [-L, -W + c], [-L, -g],
    [-L - D, -g], [-L - D, g], [-L, g],
  ];
  const segs = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
    let goal = -1;
    if (Math.min(ax, bx) >= L - 1e-6 && (ax > L + 1e-6 || bx > L + 1e-6)) goal = 1;
    if (Math.max(ax, bx) <= -L + 1e-6 && (ax < -L - 1e-6 || bx < -L - 1e-6)) goal = 0;
    segs.push({ ax, ay, bx, by, goal });
  }
  return segs;
}
// The goal lines, a wall for the players only: the net is for the ball. A goalie can stand on the line.
const goalLines = (L, g) => [-1, 1].map(s => ({ ax: s * L, ay: -g, bx: s * L, by: g, goal: -1 }));
const pitchScale = (k) => Math.sqrt(k / 2);

function collideSegs(o, r, bounce, segs) {
  for (const s of segs) {
    const ex = s.bx - s.ax, ey = s.by - s.ay, l2 = ex * ex + ey * ey;
    let u = ((o.x - s.ax) * ex + (o.y - s.ay) * ey) / l2; u = Math.min(1, Math.max(0, u));
    const cx = s.ax + ex * u, cy = s.ay + ey * u;
    let nx = o.x - cx, ny = o.y - cy; const d2 = nx * nx + ny * ny;
    if (d2 >= r * r || d2 < 1e-12) continue;
    const d = Math.sqrt(d2); nx /= d; ny /= d;
    o.x = cx + nx * r; o.y = cy + ny * r;
    const vn = o.vx * nx + o.vy * ny;
    if (vn < 0) { o.vx -= (1 + bounce) * vn * nx; o.vy -= (1 + bounce) * vn * ny; }
  }
}
// distance from (x, y) along (ux, uy) to the first wall (1e9 if none)
function ray(x, y, ux, uy, segs) {
  let best = 1e9;
  for (const s of segs) {
    const ex = s.bx - s.ax, ey = s.by - s.ay, den = ux * ey - uy * ex;
    if (Math.abs(den) < 1e-9) continue;
    const wx = s.ax - x, wy = s.ay - y;
    const t = (wx * ey - wy * ex) / den, u = (wx * uy - wy * ux) / den;
    if (t >= 0 && u >= 0 && u <= 1 && t < best) best = t;
  }
  return best;
}
// how far along (ux, uy) the ball's centre can be put, up to want, without its edge going past a wall
const reach = (x, y, ux, uy, want, segs) => Math.min(want, Math.max(0, ray(x, y, ux, uy, segs) - P.ballR - 0.01));
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// Where a kick is going: [a shot at all, on target]. On target: its straight path crosses the other
// team's goal line between the posts and under the bar, and it gets there (grass drag; a chip flies, then rolls).
function shotCheck(bx, by, bvx, bvy, bvz, chip, team, L, gh, wide) {
  const atk = team === 0 ? 1 : -1;
  if (bvx * atk <= 1e-6) return [false, false];
  const gx = atk * L, tLine = (gx - bx) / bvx, h = Math.sqrt(bvx * bvx + bvy * bvy);
  const dist = h * tLine, yAt = by + bvy * tLine;
  let under = true, rch;
  if (chip) {
    const tAir = 2 * bvz / P.gravity, air = h * tAir;
    if (dist <= air) {
      const t = dist / h, z = bvz * t - 0.5 * P.gravity * t * t;
      under = z + 2 * P.ballR <= P.crossbar;
      rch = air;
    } else rch = air + h * P.groundBounce / P.ballDrag;
  } else rch = h / P.ballDrag;
  if (dist > rch) return [false, false];
  return [Math.abs(yAt) < gh + wide, under && Math.abs(yAt) < gh];
}

class SoccerWorld {
  constructor(seed = 1, k = 2) {
    if (!(k >= 1 && k <= 5)) throw new Error("team size must be 1 to 5");
    this.k = k;
    this.sc = pitchScale(k);
    this.L = P.halfL * this.sc; this.W = P.halfW * this.sc; this.gh = P.goalHalf * this.sc;
    this.maxSteps = Math.round(P.maxSteps * this.sc);
    this.walls = buildWalls(this.sc);
    this.goalLines = goalLines(this.L, this.gh);
    this.rng = gameSeed(seed, 0);
    // players 0..k-1 = team 0 (blue), k..2k-1 = team 1 (purple)
    this.agents = Array.from({ length: 2 * k }, (_, i) => ({
      team: i < k ? 0 : 1, x: 0, y: 0, h: 0, vx: 0, vy: 0, act: [0, 0, 0, 0, 0], cool: 0, sprint: 0, sprintCd: 0, touched: false,
    }));
    this.ball = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 };   // z = height of the bottom of the ball
    this.passes = [0, 0];                                    // running totals, for the tests and the page
    this.stats = { kicks: 0, chips: 0, shots: 0, onTarget: 0, steals: 0, interceptions: 0, turnovers: 0, sprints: 0, dribbleSteps: 0, blocks: 0 };
    this.goalKind = -1;
    this.reset();
  }

  rand() {
    let x = this.rng;
    x = (x ^ (x << 13)) >>> 0; x = (x ^ (x >>> 17)) >>> 0; x = (x ^ (x << 5)) >>> 0;
    this.rng = x;
    return x / 4294967296;
  }

  // Kick-off: ball near the centre spot, each team spread across its own half, facing upfield.
  reset() {
    const k = this.k, s = this.sc, W = this.W, b = this.ball;
    b.x = (this.rand() - 0.5) * 4 * Math.min(1, s);
    b.y = (this.rand() - 0.5) * 4 * Math.min(1, s);
    b.z = b.vx = b.vy = b.vz = 0;
    for (let i = 0; i < 2 * k; i++) {
      const a = this.agents[i], side = a.team === 0 ? -1 : 1, j = i % k;
      a.x = side * (7 * s + (this.rand() - 0.5) * 3 * s);
      if (k === 1) a.y = (this.rand() - 0.5) * 3;
      else if (k === 2) a.y = (j === 1 ? 1 : -1) * (3.5 + (this.rand() - 0.5) * 3);
      else a.y = (j - (k - 1) / 2) * (1.4 * W / (k - 1)) + (this.rand() - 0.5) * 2;
      a.h = (a.team === 0 ? Math.PI / 2 : -Math.PI / 2) + (this.rand() - 0.5);
      a.vx = a.vy = 0; a.cool = a.sprint = a.sprintCd = 0; a.touched = false; a.act = [0, 0, 0, 0, 0];
    }
    this.steps = 0; this.idle = 0;
    this.last = -1;          // last toucher
    this.ctl = -1;           // who controls (dribbles) the ball
    this.tball = -1;         // whose ball it is (team), -1 nobody's
    this.ttype = T_TOUCH;    // what the last touch was
    this.shot = 0;           // the last kick was on target
    this.ghost = -1; this.ghostT = 0;
    this.tstep = this.near = -1000000;
    this.recv = -1; this.recvStep = -1000000; this.kpass = 0;
    this.stealStep = -1000000;
    this.tStep = [-1000000, -1000000]; this.tType = [T_TOUCH, T_TOUCH]; this.tKpass = [0, 0];
    this.pfx = b.x; this.pfy = b.y;   // where the last toucher had it (passes)
    this.goalKind = -1;
  }

  // fwd: none/forward/back, lat: none/right/left, turn: none/left/right,
  // kick: none/forward/chip/left 45/right 45/left 90/right 90/rear, sprint: no/go
  setAction(i, fwd, lat, turn, kick = 0, sprint = 0) { this.agents[i].act = [fwd, lat, turn, kick, sprint]; }
  team(i) { return i < this.k ? 0 : 1; }
  timeUp() { return this.steps >= this.maxSteps; }

  // Is player i in front of or beside dribbler c (within challengeDeg of c's facing)?
  arcOk(c, i) {
    const A = this.agents, dx = A[i].x - A[c].x, dy = A[i].y - A[c].y, d = Math.sqrt(dx * dx + dy * dy);
    if (d < 1e-9) return true;
    return (dx * Math.sin(A[c].h) + dy * Math.cos(A[c].h)) / d >= CHALLENGE_COS;
  }

  // Player i has the ball now. Settles a turnover and a completed pass, then makes i the last toucher.
  take(i) {
    const ti = this.team(i), a = this.tball, b = this.ball;
    if (a >= 0 && a !== ti && this.shot === 0 && this.idle <= P.possLoose) {
      this.stats.turnovers++;
      const c = this.ctl;
      if (c >= 0 && this.team(c) === a) { this.stats.steals++; this.stealStep = this.steps; }
      else if (this.ttype !== T_TOUCH) this.stats.interceptions++;
    }
    const q = this.last;
    if (q >= 0 && q !== i && this.team(q) === ti) {
      const dx = b.x - this.pfx, dy = b.y - this.pfy;
      if (dx * dx + dy * dy >= P.passMin * P.passMin) { this.passes[ti]++; this.recv = i; this.recvStep = this.steps; }
    }
    this.agents[i].touched = true;
    this.last = i; this.ctl = i; this.tball = ti; this.shot = 0; this.ttype = T_TOUCH;
    this.tstep = this.steps; this.near = this.steps;
    this.tStep[ti] = this.steps; this.tType[ti] = T_TOUCH; this.tKpass[ti] = 0;
    this.pfx = b.x; this.pfy = b.y;
  }

  // 0: the ball hits player i; 1: it flies through (the kicker, or a teammate of whoever touched it last
  // when it's fast); 2: a teammate traps it.
  seeThrough(i, bvx, bvy) {
    if (this.ghost === i && this.ghostT > 0) return 1;
    const q = this.last;
    if (q >= 0 && q !== i && this.team(q) === this.team(i)) return bvx * bvx + bvy * bvy >= P.trapSpeed * P.trapSpeed ? 1 : 2;
    return 0;
  }

  // One 0.02 s step. Returns -1 while play goes on, or the team (0/1) that just scored.
  step() {
    const scorer = this.physics();
    if (this.idle > P.possLoose) this.tball = -1;
    if (scorer >= 0) {
      // how it was scored: the scoring team's own last touch, unless the other team touched it last and the
      // scorers hadn't touched it for 3 s (an own goal)
      const q = this.last, tt = this.tType[scorer];
      if (q < 0 || (this.team(q) !== scorer && this.steps - this.tStep[scorer] > P.passShotSteps)) this.goalKind = 4;
      else if (tt === T_CHIP) this.goalKind = 3;
      else if (tt === T_KICK) this.goalKind = this.tKpass[scorer] === 1 ? 2 : 1;
      else this.goalKind = 0;
    }
    return scorer;
  }

  physics() {
    const n = 2 * this.k, dt = P.dt, kk = 1 - Math.exp(-P.accel * dt), A = this.agents, L = this.L, gh = this.gh;
    for (let i = 0; i < n; i++) {
      const a = A[i], f = a.act[0], l = a.act[1], t = a.act[2];
      if (a.act[4] === 1 && a.sprint <= 0 && a.sprintCd <= 0) { a.sprint = P.sprintTime; this.stats.sprints++; }
      let mult = a.sprint > 0 ? P.sprintMult : 1;
      if (this.ctl === i) mult *= P.dribbleSpeed;
      let h = a.h + (t === 1 ? -1 : (t === 2 ? 1 : 0)) * P.turnRate * dt;
      h = Math.atan2(Math.sin(h), Math.cos(h));
      a.h = h;
      let fs = f === 1 ? P.speed : (f === 2 ? -P.backSpeed : 0);
      let ls = l === 1 ? P.latSpeed : (l === 2 ? -P.latSpeed : 0);
      // a diagonal is no faster than the faster of its two parts
      const top = Math.max(Math.abs(fs), Math.abs(ls)), mag = Math.sqrt(fs * fs + ls * ls);
      if (mag > top) { fs *= top / mag; ls *= top / mag; }
      fs *= mult; ls *= mult;
      const sh = Math.sin(h), ch = Math.cos(h);
      const dvx = sh * fs + ch * ls, dvy = ch * fs - sh * ls;
      a.vx += (dvx - a.vx) * kk; a.vy += (dvy - a.vy) * kk;
      a.x += a.vx * dt; a.y += a.vy * dt;
      a.cool = Math.max(0, a.cool - dt);
      if (a.sprint > 0) {
        a.sprint -= dt;
        if (a.sprint <= 1e-9) { a.sprint = 0; a.sprintCd = P.sprintCooldown; }
      } else a.sprintCd = Math.max(0, a.sprintCd - dt);
      a.touched = false;
    }
    this.ghostT = Math.max(0, this.ghostT - dt);
    const b = this.ball;
    let bx = b.x, by = b.y, bz = b.z, bvx = b.vx, bvy = b.vy, bvz = b.vz;
    bx += bvx * dt; by += bvy * dt;
    if (bz > 0 || bvz > 0) {
      bvz -= P.gravity * dt;
      bz += bvz * dt;
      if (bz <= 0) { bz = 0; bvz = -bvz > 1 ? -bvz * P.groundBounce : 0; }
    }
    const bd = Math.exp(-(bz > 0 ? P.airDrag : P.ballDrag) * dt);
    bvx *= bd; bvy *= bd;
    const R2 = 2 * P.agentR, RB = P.agentR + P.ballR;

    // kicks: the player nearest the ball (ties: player order) who asks for one with it in reach
    if (bz < P.headH) {
      let best = -1, bd2 = 1e18;
      const c = this.ctl;
      for (let i = 0; i < n; i++) {
        const kc = A[i].act[3];
        if (kc === 0 || A[i].cool > 0) continue;
        const dx = bx - A[i].x, dy = by - A[i].y, d2 = dx * dx + dy * dy;
        if (d2 >= (RB + P.kickReach) * (RB + P.kickReach)) continue;
        // an opponent's dribble can't be kicked away from behind (or just after a steal)
        if (c >= 0 && c !== i && this.team(c) !== this.team(i) && !(this.arcOk(c, i) && this.steps - this.stealStep > P.stealGrace)) continue;
        if (d2 < bd2) { best = i; bd2 = d2; }
      }
      if (best >= 0) {
        const i = best, a = A[i], kc = a.act[3];
        b.x = bx; b.y = by;
        this.take(i);
        const ang = a.h + P.kickDeg[kc] * (Math.PI / 180);
        const ux = Math.sin(ang), uy = Math.cos(ang), r = reach(a.x, a.y, ux, uy, RB + 0.02, this.walls);
        bx = a.x + ux * r; by = a.y + uy * r;
        const sp = P.kickSpeeds[kc];
        bvx = ux * sp; bvy = uy * sp;
        const chip = kc === 2;
        if (chip) { bvz = P.chipUp; bz = Math.max(bz, 1e-3); this.ttype = T_CHIP; this.stats.chips++; }
        else this.ttype = T_KICK;
        this.stats.kicks++;
        this.ctl = -1;
        a.cool = P.kickCooldown;
        this.ghost = i; this.ghostT = P.kickGhost;
        const [shot, on] = shotCheck(bx, by, bvx, bvy, bvz, chip, a.team, L, gh, P.shotWide * this.sc);
        if (shot) this.stats.shots++;
        if (on) { this.stats.onTarget++; this.shot = 1; }
        this.kpass = this.recv === i && this.steps - this.recvStep <= P.passShotSteps ? 1 : 0;
        this.tType[a.team] = this.ttype; this.tKpass[a.team] = this.kpass;
        b.x = bx; b.y = by;
      }
    }
    const bo = { x: 0, y: 0, vx: 0, vy: 0 };
    for (let pass = 0; pass < 3; pass++) {
      // player vs player: equal masses, inelastic
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
        const a = A[i], c = A[j];
        let dx = c.x - a.x, dy = c.y - a.y; const d2 = dx * dx + dy * dy;
        if (d2 >= R2 * R2) continue;
        let d = Math.sqrt(d2);
        if (d < 1e-6) { dx = 1; dy = 0; d = 1; } else { dx /= d; dy /= d; }
        const push = (R2 - d) / 2;
        a.x -= dx * push; a.y -= dy * push; c.x += dx * push; c.y += dy * push;
        const vn = (c.vx - a.vx) * dx + (c.vy - a.vy) * dy;
        if (vn < 0) { a.vx += dx * vn / 2; a.vy += dy * vn / 2; c.vx -= dx * vn / 2; c.vy -= dy * vn / 2; }
      }
      // players vs ball: a high ball flies over
      for (let i = 0; i < n; i++) {
        if (bz >= P.headH) break;
        const a = A[i];
        let nx = bx - a.x, ny = by - a.y; const d2 = nx * nx + ny * ny;
        if (d2 >= RB * RB) continue;
        const how = this.seeThrough(i, bvx, bvy);
        if (how === 1) continue;
        if (how === 2) {   // a teammate's slow ball: through the legs, to the feet in front, moving with the player
          const ux = Math.sin(a.h), uy = Math.cos(a.h), r = reach(a.x, a.y, ux, uy, RB, this.walls);
          bx = a.x + ux * r; by = a.y + uy * r;
          bvx = a.vx; bvy = a.vy;
          b.x = bx; b.y = by;
          this.take(i);
          continue;
        }
        const d = Math.sqrt(d2);
        if (d < 1e-6) { nx = Math.sin(a.h); ny = Math.cos(a.h); } else { nx /= d; ny /= d; }
        const c = this.ctl;
        if (c >= 0 && c !== i && this.team(c) !== this.team(i)) {
          // a challenge on an opponent's dribble: won from the front or side while closing on the ball
          const closing = (a.vx - bvx) * nx + (a.vy - bvy) * ny > 0;
          if (closing && this.arcOk(c, i) && this.steps - this.stealStep > P.stealGrace) {
            const ux = Math.sin(a.h), uy = Math.cos(a.h), r = reach(a.x, a.y, ux, uy, RB, this.walls);
            bx = a.x + ux * r; by = a.y + uy * r;
            bvx = a.vx; bvy = a.vy;
            b.x = bx; b.y = by;
            this.take(i);
          } else {   // from behind (or just after a steal): blocked, and pushed off the ball
            a.x = bx - nx * (RB + 0.01); a.y = by - ny * (RB + 0.01);
            const vn = a.vx * nx + a.vy * ny;
            if (vn > 0) { a.vx -= vn * nx; a.vy -= vn * ny; }
            this.stats.blocks++;
          }
          continue;
        }
        bx = a.x + nx * RB; by = a.y + ny * RB;
        const q = this.last, slow = bvx * bvx + bvy * bvy < P.trapSpeed * P.trapSpeed;
        const vn = (bvx - a.vx) * nx + (bvy - a.vy) * ny;
        if (q !== i && slow) { bvx = a.vx; bvy = a.vy; }          // someone else's slow ball, or a loose one: killed dead
        else if (q === i && slow) {                                // my own ball: dribble it, a little ahead of me
          if (vn < P.dribbleNudge) { bvx += (P.dribbleNudge - vn) * nx; bvy += (P.dribbleNudge - vn) * ny; }
        } else if (vn < 0) {                                       // a fast ball bounces off
          bvx -= (1 + P.bodyBounce) * vn * nx; bvy -= (1 + P.bodyBounce) * vn * ny;
        }
        b.x = bx; b.y = by;
        this.take(i);
      }
      // the walls hold the ball at any height (glass); the goal mouth is open under the bar
      bo.x = bx; bo.y = by; bo.vx = bvx; bo.vy = bvy;
      collideSegs(bo, P.ballR, P.wallBounce, this.walls);
      bx = bo.x; by = bo.y; bvx = bo.vx; bvy = bo.vy;
      if (Math.abs(by) < gh && bz + 2 * P.ballR > P.crossbar) {
        const sg = bx > 0 ? 1 : -1, axb = Math.abs(bx);
        if (axb > L - P.ballR && axb < L + P.ballR) {
          bx = sg * (L - P.ballR);
          if (bvx * sg > 0) bvx = -bvx * 0.5;
        }
      }
      // if the walls leave the ball inside a player, the player gives way (not one it passes through)
      for (let i = 0; i < n; i++) {
        if (bz >= P.headH) break;
        const a = A[i];
        let nx = a.x - bx, ny = a.y - by; const d2 = nx * nx + ny * ny;
        if (d2 >= RB * RB || d2 < 1e-12) continue;
        if (this.seeThrough(i, bvx, bvy) !== 0) continue;
        const d = Math.sqrt(d2); nx /= d; ny /= d;
        a.x = bx + nx * RB; a.y = by + ny * RB;
        const vn = a.vx * nx + a.vy * ny;
        if (vn < 0) { a.vx -= vn * nx; a.vy -= vn * ny; }
      }
      for (const a of A) { collideSegs(a, P.agentR, 0, this.walls); collideSegs(a, P.agentR, 0, this.goalLines); }
    }
    this.idle = A.some((a) => a.touched) ? 0 : this.idle + 1;
    const sp = Math.sqrt(bvx * bvx + bvy * bvy);
    if (sp > P.ballMax) { bvx *= P.ballMax / sp; bvy *= P.ballMax / sp; }
    b.x = bx; b.y = by; b.z = bz; b.vx = bvx; b.vy = bvy; b.vz = bvz;
    // control: the last toucher touched it (or had it at their feet) within controlSteps, it's within reach,
    // on the grass, and it wasn't kicked
    const c = this.last;
    let ctl = -1;
    if (c >= 0 && this.ttype === T_TOUCH && bz < 0.1) {
      const dx = bx - A[c].x, dy = by - A[c].y, d2 = dx * dx + dy * dy;
      if (d2 < (RB + P.nearGap) * (RB + P.nearGap)) this.near = this.steps;
      if (d2 < (RB + P.controlReach) * (RB + P.controlReach) && this.steps - this.near <= P.controlSteps) ctl = c;
    }
    this.ctl = ctl;
    if (ctl >= 0) this.stats.dribbleSteps++;
    this.steps++;
    if (bx > L + P.ballR && Math.abs(by) < gh) return 0;
    if (bx < -L - P.ballR && Math.abs(by) < gh) return 1;
    return -1;
  }

  // One frame (FRAME = 128 numbers) for player i, all in its own frame (right, forward):
  // self (8), ball (14), pitch (16), then teammates in slots 0..3 and opponents in 4..8 (10 each).
  observe(i, out) {
    const A = this.agents, a = A[i], b = this.ball, k = this.k, L = this.L, gh = this.gh;
    const team = this.team(i), h0 = a.h, sh = Math.sin(h0), ch = Math.cos(h0), px = a.x, py = a.y;
    const lim = P.sprintMult;
    out[0] = clamp((a.vx * ch - a.vy * sh) / P.speed, -lim, lim);
    out[1] = clamp((a.vx * sh + a.vy * ch) / P.speed, -lim, lim);
    out[2] = a.sprint / P.sprintTime;
    out[3] = a.sprintCd / P.sprintCooldown;
    out[4] = a.cool / P.kickCooldown;
    const c = this.ctl;
    out[5] = c === i ? 1 : 0;
    out[6] = (k - 2) / 3;
    out[7] = Math.max(0, 1 - this.steps / this.maxSteps);
    let o = SELF_F;
    let dx = b.x - px, dy = b.y - py;
    out[o] = clamp((dx * ch - dy * sh) / POS_SCALE, -2, 2);
    out[o + 1] = clamp((dx * sh + dy * ch) / POS_SCALE, -2, 2);
    out[o + 2] = Math.min(2, Math.sqrt(dx * dx + dy * dy) / DIST_SCALE);
    out[o + 3] = clamp((b.vx * ch - b.vy * sh) / P.ballMax, -1, 1);
    out[o + 4] = clamp((b.vx * sh + b.vy * ch) / P.ballMax, -1, 1);
    out[o + 5] = Math.min(1, b.z / 3);
    out[o + 6] = clamp(b.vz / 8, -1, 1);
    out[o + 7] = c === i ? 1 : 0;
    out[o + 8] = c >= 0 && c !== i && this.team(c) === team ? 1 : 0;
    out[o + 9] = c >= 0 && this.team(c) !== team ? 1 : 0;
    out[o + 10] = c < 0 ? 1 : 0;
    const tb = this.tball;
    out[o + 11] = tb === team ? 1 : 0;
    out[o + 12] = tb >= 0 && tb !== team ? 1 : 0;
    out[o + 13] = Math.min(1, this.idle / P.possLoose);
    // the pitch: their goal (centre, left post, right post as seen attacking it), then ours, then the walls
    o += BALL_F;
    const atk = team === 0 ? 1 : -1;
    for (let g = 0; g < 2; g++) {
      const gx = g === 0 ? atk * L : -atk * L;
      for (let m = 0; m < 3; m++) {
        const gy = m === 0 ? 0 : (m === 1 ? atk * gh : -atk * gh);
        dx = gx - px; dy = gy - py;
        out[o] = clamp((dx * ch - dy * sh) / POS_SCALE, -2, 2);
        out[o + 1] = clamp((dx * sh + dy * ch) / POS_SCALE, -2, 2);
        o += 2;
      }
    }
    for (let m = 0; m < 4; m++) {   // ahead, behind, right, left
      const [ux, uy] = m === 0 ? [sh, ch] : m === 1 ? [-sh, -ch] : m === 2 ? [ch, -sh] : [-ch, sh];
      out[o++] = Math.min(1, ray(px, py, ux, uy, this.walls) / DIST_SCALE);
    }
    // the other players, in player order: teammates then opponents (empty slots all 0)
    for (let m = GLOBAL_F; m < FRAME; m++) out[m] = 0;
    let nm = 0, no = 0;
    for (let j = 0; j < 2 * k; j++) {
      if (j === i) continue;
      const slot = this.team(j) === team ? nm++ : MATE_SLOTS + no++;
      const p = A[j];
      o = GLOBAL_F + slot * ENT_F;
      dx = p.x - px; dy = p.y - py;
      out[o] = clamp((dx * ch - dy * sh) / POS_SCALE, -2, 2);
      out[o + 1] = clamp((dx * sh + dy * ch) / POS_SCALE, -2, 2);
      out[o + 2] = Math.min(2, Math.sqrt(dx * dx + dy * dy) / DIST_SCALE);
      const rvx = p.vx - a.vx, rvy = p.vy - a.vy;
      out[o + 3] = clamp((rvx * ch - rvy * sh) / P.speed, -2, 2);
      out[o + 4] = clamp((rvx * sh + rvy * ch) / P.speed, -2, 2);
      const dh = p.h - h0;
      out[o + 5] = Math.sin(dh);
      out[o + 6] = Math.cos(dh);
      out[o + 7] = p.sprint <= 0 && p.sprintCd <= 0 ? 1 : 0;
      out[o + 8] = c === j ? 1 : 0;
      out[o + 9] = 1;
    }
    return out;
  }

  // Scripted players (checks and baselines; not the brain), the same as game.py's Arena.autopilot:
  // level 1 (medium, the league's Elo anchor): whoever on a team is nearest the ball gets behind it on the line
  // to the goal and kicks it forward (chipping over an opponent in the lane); the rest guard the space between
  // the ball and their own goal. Level 0 (easy): no sprint, slow turns. Level 2 (hard): dribbles while it's
  // safe, shoots from 16 m, passes to an open teammate under pressure, presses with two from 3v3.
  // Returns [fwd, lat, turn, kick, sprint] for every player.
  autopilotAll(level = 1) {
    const k = this.k, s = this.sc, L = this.L, W = this.W, A = this.agents, bx = this.ball.x, by = this.ball.y;
    const out = A.map(() => [0, 0, 0, 0, 0]);
    const slowTurn = level === 0 && Math.floor(this.steps / P.substeps) % 2 === 1;
    const RB = P.agentR + P.ballR;
    for (const team of [0, 1]) {
      const ids = Array.from({ length: k }, (_, j) => j + team * k)
        .map((i) => [i, Math.hypot(bx - A[i].x, by - A[i].y)]).sort((p, q) => p[1] - q[1]).map((p) => p[0]);
      const opp = A.map((_, j) => j).filter((j) => this.team(j) !== team);
      const atk = team === 0 ? 1 : -1, theirs = this.tball === 1 - team;
      ids.forEach((i, rank) => {
        const x = A[i].x, y = A[i].y, h = A[i].h;
        let fwdKick = 0, charge = false, dribble = false, tx, ty;
        if (rank === 0) {
          let ux = atk * (L + 1) - bx, uy = -by; const ul = Math.hypot(ux, uy); ux /= ul; uy /= ul;
          const behind = RB + 0.4, vx = bx - x, vy = by - y, vl = Math.hypot(vx, vy) || 1;
          if ((vx * ux + vy * uy) / vl > 0.85 && vl < 3) {
            tx = bx + ux; ty = by + uy; charge = true;
            const inReach = vl < RB + P.kickReach - 0.05;
            const lane = opp.some((j) => {
              const al = (A[j].x - bx) * ux + (A[j].y - by) * uy;
              return al > 2.5 && al < 7.5 && Math.abs((A[j].x - bx) * -uy + (A[j].y - by) * ux) < 1.3;
            });
            if (level < 2) { if (inReach) fwdKick = lane ? 2 : 1; }
            else {
              dribble = true;
              const goalD = Math.hypot(atk * L - bx, by);
              const close = opp.some((j) => {
                const f = (A[j].x - x) * Math.sin(h) + (A[j].y - y) * Math.cos(h);
                return f > 0 && f < 3.5 && Math.hypot(A[j].x - x, A[j].y - y) < 3.5;
              });
              if (inReach && goalD < P.hardShoot * s) fwdKick = lane ? 2 : 1;
              else if (inReach && close) { fwdKick = this.passChoice(i, team, opp); if (fwdKick < 0) fwdKick = lane ? 2 : 1; }
            }
          } else if ((x - bx) * ux + (y - by) * uy > -0.3) {
            // on the wrong side: swing round the ball, not through it
            const sx = -uy, sy = ux, side = (x - bx) * sx + (y - by) * sy >= 0 ? 1 : -1;
            tx = bx - ux * 1.5 + sx * side * 1.8; ty = by - uy * 1.5 + sy * side * 1.8;
          } else { tx = bx - ux * behind; ty = by - uy * behind; }
        } else if (level === 2 && theirs && rank === 1 && k >= P.hardPressK) {
          tx = bx - atk * 0.8; ty = by; charge = Math.hypot(bx - x, by - y) < 2;
        } else {
          const ox = -atk * L, depth = rank === 1 ? 0.35 : 0.6;
          const spread = k <= 2 ? 0 : (rank - 1 - (k - 2) / 2) * (W / Math.max(k - 1, 1));
          tx = ox + (bx - ox) * depth; ty = by * 0.35 + spread;
        }
        tx = Math.max(-L + 0.6, Math.min(L - 0.6, tx));
        ty = Math.max(-W + 0.6, Math.min(W - 0.6, ty));
        const want = Math.atan2(tx - x, ty - y), err = Math.atan2(Math.sin(want - h), Math.cos(want - h));
        const dist = Math.hypot(tx - x, ty - y);
        let turn = err > 0.08 ? 2 : (err < -0.08 ? 1 : 0);
        if (slowTurn) turn = 0;
        const fwd = charge || (dist > 0.35 && Math.abs(err) < 0.9) ? 1 : 0;
        const lat = dist > 0.35 && Math.abs(err) > 0.25 && Math.abs(err) < 2.4 ? (err > 0 ? 1 : 2) : 0;
        const sprint = level >= 1 && rank === 0 && !dribble && Math.hypot(bx - x, by - y) > 6 && Math.abs(err) < 0.5 ? 1 : 0;
        out[i] = [fwd, lat, turn, fwdKick, sprint];
      });
    }
    return out;
  }
  autopilot(i, level = 1) {
    if (!this._ap || this._ap.steps !== this.steps || this._ap.level !== level || this._ap.world !== this.rng)
      this._ap = { steps: this.steps, level, world: this.rng, acts: this.autopilotAll(level) };
    return this._ap.acts[i];
  }
  // Hard scripted players: the ground kick (of the six) pointing nearest an open teammate who isn't behind
  // the passer, or -1 if nobody's open.
  passChoice(i, team, opp) {
    const A = this.agents, k = this.k, x = A[i].x, y = A[i].y, h = A[i].h, atk = team === 0 ? 1 : -1;
    let best = -1, bestErr = 1e9;
    for (let j = team * k; j < team * k + k; j++) {
      if (j === i) continue;
      const mx = A[j].x, my = A[j].y;
      if ((mx - x) * atk < -2) continue;
      if (Math.min(99, ...opp.map((o) => Math.hypot(A[o].x - mx, A[o].y - my))) < 2.5) continue;
      const want = Math.atan2(mx - x, my - y);
      const rel = Math.atan2(Math.sin(want - h), Math.cos(want - h)) * (180 / Math.PI);
      for (const kc of [1, 3, 4, 5, 6, 7]) {
        const e = Math.abs((((rel - P.kickDeg[kc] + 180) % 360) + 360) % 360 - 180);
        if (e < bestErr && e < 25) { best = kc; bestErr = e; }
      }
    }
    return best;
  }
}

// The brain (python_soccer_league, game version 4): soccer/model.py's actor, the same numbers as brain.py.
// Teammates and opponents each go through their own small network (20 -> 64 -> 64, SiLU), are pooled (mean
// and max, so any number of them), joined with the self, ball and pitch numbers of both frames (76), then
// 2 x 256 (SiLU) -> five branches of logits: forward 3, sideways 3, turn 3, kick 8, sprint 2.
// The weights come as one array and the biases as another, each in the order the layers run (build.py
// stores the weights as float16 and the biases as float32).
const ENT_IN = STACK * ENT_F, GIN = STACK * GLOBAL_F;

function makeBrain(weights, biases, dims = { hid: 256, eh: 64 }) {
  const { hid: HID, eh: EH } = dims, BODY_IN = GIN + 4 * EH;
  let o = 0, so = 0;
  const layer = (rows, cols) => {
    const W = weights.subarray(o, o + rows * cols), b = biases.subarray(so, so + rows);
    o += rows * cols; so += rows;
    return { W, b, rows, cols };
  };
  const mate = [layer(EH, ENT_IN), layer(EH, EH)], opp = [layer(EH, ENT_IN), layer(EH, EH)];
  const body = [layer(HID, BODY_IN), layer(HID, HID)];
  const heads = BRANCHES.map((nb) => layer(nb, HID));
  if (o !== weights.length || so !== biases.length) throw new Error(`brain: sizes don't match (${o}/${weights.length}, ${so}/${biases.length})`);
  const silu = (v) => v / (1 + Math.exp(-v));
  const dense = (L, x, out, act) => {
    for (let r = 0; r < L.rows; r++) {
      let s = L.b[r]; const row = r * L.cols;
      for (let c = 0; c < L.cols; c++) s += L.W[row + c] * x[c];
      out[r] = act ? silu(s) : s;
    }
    return out;
  };
  const ent = new Float32Array(ENT_IN), e1 = new Float64Array(EH), e2 = new Float64Array(EH);
  const x = new Float64Array(BODY_IN), h1 = new Float64Array(HID), h2 = new Float64Array(HID);
  const probs = BRANCHES.map((nb) => new Float64Array(nb)), logits = BRANCHES.map((nb) => new Float64Array(nb));
  // pool slots [from, to) through enc into x at offset off (mean then max); an empty set gives zeros
  const pool = (obs, enc, from, to, off) => {
    let cnt = 0;
    for (let m = 0; m < 2 * EH; m++) x[off + m] = 0;
    for (let s = from; s < to; s++) {
      if (!(obs[FRAME + GLOBAL_F + s * ENT_F + ENT_F - 1] > 0.5)) continue;   // present (newest frame)
      for (let f = 0; f < STACK; f++) for (let c = 0; c < ENT_F; c++) ent[f * ENT_F + c] = obs[f * FRAME + GLOBAL_F + s * ENT_F + c];
      dense(enc[1], dense(enc[0], ent, e1, true), e2, true);
      for (let m = 0; m < EH; m++) {
        x[off + m] += e2[m];
        x[off + EH + m] = cnt === 0 ? e2[m] : Math.max(x[off + EH + m], e2[m]);
      }
      cnt++;
    }
    if (cnt > 1) for (let m = 0; m < EH; m++) x[off + m] /= cnt;
  };
  /** obs: 256 numbers (2 frames, older first) -> [fwd, lat, turn, kick, sprint]; rand() in [0, 1) samples, null takes the top choice. */
  function decide(obs, rand) {
    for (let f = 0; f < STACK; f++) for (let c = 0; c < GLOBAL_F; c++) x[f * GLOBAL_F + c] = obs[f * FRAME + c];
    pool(obs, mate, 0, MATE_SLOTS, GIN);
    pool(obs, opp, MATE_SLOTS, SLOTS, GIN + 2 * EH);
    dense(body[1], dense(body[0], x, h1, true), h2, true);
    return heads.map((L, kb) => {
      const z = dense(L, h2, logits[kb], false), p = probs[kb], nb = L.rows;
      let m = -Infinity;
      for (let a = 0; a < nb; a++) if (z[a] > m) m = z[a];
      let sum = 0;
      for (let a = 0; a < nb; a++) { p[a] = Math.exp(z[a] - m); sum += p[a]; }
      let best = 0;
      for (let a = 0; a < nb; a++) { p[a] /= sum; if (z[a] > z[best]) best = a; }
      if (!rand) return best;
      let r = rand();
      for (let a = 0; a < nb - 1; a++) { r -= p[a]; if (r < 0) return a; }
      return nb - 1;
    });
  }
  decide.probs = probs;
  decide.logits = logits;
  return decide;
}

// One player's memory of its last two looks: older first, zeros after a kick-off.
class Stack {
  constructor() { this.frames = [0, 1].map(() => new Float32Array(FRAME)); this.out = new Float32Array(OBS); }
  reset() { for (const f of this.frames) f.fill(0); }
  push(w, i) {
    const f = this.frames.shift(); w.observe(i, f); this.frames.push(f);
    for (let k = 0; k < STACK; k++) this.out.set(this.frames[k], k * FRAME);
    return this.out;
  }
}

// A whole game the way training plays one: every player decides every 5 steps (10 a second), a goal or the
// clock ends it. policy(world, i, stackedObs) -> [fwd, lat, turn, kick, sprint].
function playGame(w, policy, stacks) {
  w.reset();
  for (const s of stacks) s.reset();
  for (;;) {
    if (w.steps % P.substeps === 0) {
      const obs = stacks.map((s, i) => s.push(w, i));   // everyone looks first, then everyone decides
      for (let i = 0; i < w.agents.length; i++) w.setAction(i, ...policy(w, i, obs[i]));
    }
    const s = w.step();
    if (s >= 0) return { scorer: s, t: w.steps * P.dt, kind: w.goalKind };
    if (w.timeUp()) return { scorer: -1, t: w.steps * P.dt, kind: -1 };
  }
}

// float16 bits -> number
function half(h) {
  const e = (h >> 10) & 31, m = h & 1023, s = h & 32768 ? -1 : 1;
  if (e === 0) return s * m * 2 ** -24;
  if (e === 31) return m ? NaN : s * Infinity;
  return s * (1 + m / 1024) * 2 ** (e - 15);
}
function decodeBrain(wB64, bB64, atobFn, dims) {
  const bin = (b) => { const s = atobFn(b), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u.buffer; };
  const h = new Uint16Array(bin(wB64)), w = new Float32Array(h.length);
  for (let i = 0; i < h.length; i++) w[i] = half(h[i]);
  return makeBrain(w, new Float32Array(bin(bB64)), dims);
}

if (typeof module !== "undefined")
  module.exports = { P, KICK_NAMES, GOAL_KINDS, FRAME, OBS, STACK, GLOBAL_F, ENT_F, SLOTS, MATE_SLOTS, BRANCHES, SIZES,
    SoccerWorld, mulberry32, gameSeed, makeBrain, Stack, playGame, decodeBrain, buildWalls, pitchScale, ray };

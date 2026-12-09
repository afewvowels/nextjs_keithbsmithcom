// Soccer Twos for the web: game version 2, python_soccer_league's tests/reference/soccer_core.js (which
// python_soccer_league's tests check against its engine, soccer/game.py, step for step, at 2v2, 3v3 and
// 5v5), plus the brain at the bottom. Keep the world in step with it. Version 2 adds the sprint, the aimed
// heel pass and the team passing rules to SoccerWorld.cs / SoccerTwosAgent.cs (the ML-Agents "SoccerTwos"
// rebuild it started as); new SoccerWorld(seed, k) plays k a side, 2 to 5, on a pitch scaled to fit.

const P = {
  dt: 0.02,                 // Unity fixed step (50 Hz)
  halfL: 16, halfW: 10,     // pitch inside the walls: 32 x 20
  corner: 2,                // 45-degree bevels so the ball never wedges in a corner
  goalHalf: 3, goalDepth: 2,
  agentR: 0.5, ballR: 0.45,
  speed: 4.0,               // forward, m/s
  backSpeed: 3.0,
  latSpeed: 3.0,
  turnRate: 3.0,            // rad/s (~170 deg/s)
  accel: 10,                // how fast an agent reaches the speed it asks for (1/s)
  ballDrag: 0.55,           // 1/s
  ballMax: 18,
  wallBounce: 0.75, bodyBounce: 0.5,
  kickSpeed: 7.0,           // added along agent->ball when it runs into the ball moving forward
  kickCone: Math.cos(55 * Math.PI / 180),
  kickCooldown: 0.4,
  // height: the players stay on the ground, the ball can fly
  gravity: 9.81,
  headH: 0.9,               // a ball whose bottom is this high passes over the players
  crossbar: 2.5,            // a ball whose top is above this can't go in (it hits the bar or the net above)
  groundBounce: 0.45,       // vertical bounce on the grass
  airDrag: 0.15,            // 1/s in the air (rolling drag is ballDrag)
  chipUp: 5.5,              // chip: up, m/s
  chipFwd: 3.0,             // chip: added along agent->ball instead of kickSpeed
  chipMin: 2.5, chipMax: 7.5,   // scripted player only: chips over an opponent this far ahead of the ball
  // game version 2
  heelSpeed: 6.0, heelReach: 0.4, heelGhost: 0.3, heelAims: 7,
  sprintTime: 1.0, sprintCooldown: 4.0, sprintMult: 1.5,
  trapSpeed: 7.5,           // a teammate traps a ball slower than this; a faster one flies through
  passMin: 3.0,             // a pass counts if the ball travelled this far from the passer
  mates: 4,                 // teammate slots in the observation
  maxSteps: 5000,           // physics steps per game (100 s), like SoccerEnvController.MaxEnvironmentSteps
  // Stalling costs both teams this much over a full game (environment parameter stall_penalty). It's
  // not paid in the last stallQuiet steps, so a game that times out ends on a zero reward and
  // self-play's ELO still reads it as a draw (it calls the game from the sign of the final reward).
  stallPenalty: 0.5,
  stallQuiet: 10,
  // The idle-ball tax (environment parameter idle_penalty): once nobody has touched the ball for
  // idleAfter steps (3 s), both teams pay this much more per 100 s until someone does. soccer-05 would
  // leave a loose ball far from everyone for 20-40 s, each side holding its shape rather than risk the
  // race. Whoever goes for it stops the bill for both; touching itself pays nothing, so it can't be farmed.
  idlePenalty: 1.0,
  idleAfter: 150,
  // ray sensors, laid out like two RayPerceptionSensorComponent3Ds
  rayLength: 20, castRadius: 0.5,
  fwdRays: 5, fwdDeg: 60,   // 11 rays over +-60 degrees
  backRays: 1, backDeg: 45, // 3 rays over +-45 degrees, looking backwards
};
// Detectable tags, relative to the agent's own team (the original uses absolute colours; relative ones
// let one shared brain play either side without having to work out which colour it is).
const TAGS = ['ball', 'ownGoal', 'opponentGoal', 'wall', 'teammate', 'opponent'];
const NT = TAGS.length;
const RAYS = (2 * P.fwdRays + 1) + (2 * P.backRays + 1);
const RAY_OBS = RAYS * (NT + 2);   // 14 rays x 8 = 112, laid out like the original's two ray sensors
// + ball height and vertical speed (2) + the ball compass (7) = 121 per frame (soccer-06), then version 2's:
// players per side (1), sprint (2), who has the ball (4), teammates (4 x 4) = 144
const OBS_SIZE = RAY_OBS + 2 + 7 + 1 + 2 + 4 + 4 * P.mates;

function mulberry32(seed) {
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
const WALLS = buildWalls();   // 2v2's (each world has its own: world.walls)
// The goal lines, a wall for the players only: the net is for the ball. A goalie can stand on the line.
const goalLines = (L, g) => [-1, 1].map(s => ({ ax: s * L, ay: -g, bx: s * L, by: g, goal: -1 }));
const GOAL_LINES = goalLines(P.halfL, P.goalHalf);

// Bigger teams get a bigger pitch (about the same room per player): lengths scale by sqrt(k / 2).
const pitchScale = (k) => Math.sqrt(k / 2);

class SoccerWorld {
  constructor(seed = 1, k = 2) {
    this.rand = mulberry32(seed);
    this.k = k;                                  // players a side
    this.sc = pitchScale(k);
    this.L = P.halfL * this.sc; this.W = P.halfW * this.sc; this.gh = P.goalHalf * this.sc;
    this.maxSteps = Math.round(P.maxSteps * this.sc);   // 100 s at 2v2, a bit longer on bigger pitches
    this.walls = buildWalls(this.sc);
    this.goalLines = goalLines(this.L, this.gh);
    // agents 0..k-1 = team 0 (blue), k..2k-1 = team 1 (purple)
    this.agents = Array.from({ length: 2 * k }, (_, i) => ({
      team: i < k ? 0 : 1, x: 0, y: 0, h: 0, vx: 0, vy: 0,
      act: [0, 0, 0, 0, 0], cool: 0, sprint: 0, sprintCd: 0,
      touched: false, wasTouching: false, newTouch: false, sincePaid: 0,
    }));
    this.ball = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 }; // z = height of the bottom of the ball
    this.steps = 0;
    this.lastTouch = -1;
    this.ghost = -1; this.ghostT = 0;       // the heel passer the ball ignores, and for how long
    this.passFrom = { x: 0, y: 0 };         // where the last toucher last had the ball
    this.passes = [0, 0];                   // completed passes per team (running totals)
    this.lastPaid = -1;
    this.idleSteps = 0;
    this.reset();
  }

  // Kick-off: ball near the centre spot, each team spread across its own half, facing upfield (for 2v2,
  // two players either side of the centre line, as in soccer-06).
  reset() {
    const r = this.rand, k = this.k, sc = this.sc;
    this.ball.x = (r() - 0.5) * 4; this.ball.y = (r() - 0.5) * 4;
    this.ball.vx = this.ball.vy = 0;
    this.ball.z = this.ball.vz = 0;
    for (let i = 0; i < 2 * k; i++) {
      const a = this.agents[i];
      const side = a.team === 0 ? -1 : 1, j = i % k;
      a.x = side * (7 * sc + (r() - 0.5) * 3 * sc);
      a.y = k === 2 ? (j === 1 ? 1 : -1) * (3.5 + (r() - 0.5) * 3)
                    : (j - (k - 1) / 2) * (1.4 * this.W / (k - 1)) + (r() - 0.5) * 2;
      a.h = (a.team === 0 ? Math.PI / 2 : -Math.PI / 2) + (r() - 0.5) * 1.0;
      a.vx = a.vy = 0; a.act = [0, 0, 0, 0, 0]; a.cool = 0; a.sprint = 0; a.sprintCd = 0;
      a.touched = a.wasTouching = a.newTouch = false; a.sincePaid = 99;
    }
    this.steps = 0;
    this.lastTouch = -1;
    this.ghost = -1; this.ghostT = 0;
    this.passFrom = { x: this.ball.x, y: this.ball.y };
    this.lastPaid = -1;
    this.idleSteps = 0;
  }

  // fwd: none/forward/back, lat: none/right/left, turn: none/left/right,
  // kick: ground/chip/heel 0..6 (2..8: left .. back .. right), sprint: no/go
  setAction(i, fwd, lat, turn, kick = 0, sprint = 0) { this.agents[i].act = [fwd, lat, turn, kick, sprint]; }

  // Player i has the ball now: a completed pass if a teammate had it last, far enough away.
  touch(i) {
    const a = this.agents[i], q = this.lastTouch, b = this.ball;
    a.touched = true;
    if (q >= 0 && q !== i && this.agents[q].team === a.team &&
        (b.x - this.passFrom.x) ** 2 + (b.y - this.passFrom.y) ** 2 >= P.passMin * P.passMin) this.passes[a.team]++;
    this.lastTouch = i;
    this.passFrom = { x: b.x, y: b.y };
  }

  // 0: the ball hits player i; 1: it flies through (the passer just after a heel pass, or a teammate of
  // whoever touched it last when it's fast); 2: a teammate traps it.
  seeThrough(i) {
    const b = this.ball, q = this.lastTouch;
    if (this.ghost === i && this.ghostT > 0) return 1;
    if (q >= 0 && q !== i && this.agents[q].team === this.agents[i].team)
      return b.vx * b.vx + b.vy * b.vy >= P.trapSpeed * P.trapSpeed ? 1 : 2;
    return 0;
  }

  // One physics step. Returns -1 while play goes on, or the team (0/1) that just scored.
  step() {
    const dt = P.dt, k = 1 - Math.exp(-P.accel * dt), n = this.agents.length;
    for (const a of this.agents) {
      const [f, l, t] = a.act;
      if (a.act[4] === 1 && a.sprint <= 0 && a.sprintCd <= 0) a.sprint = P.sprintTime;
      const mult = a.sprint > 0 ? P.sprintMult : 1;
      a.h += (t === 1 ? -1 : t === 2 ? 1 : 0) * P.turnRate * dt;
      a.h = Math.atan2(Math.sin(a.h), Math.cos(a.h));
      const fs = (f === 1 ? P.speed : f === 2 ? -P.backSpeed : 0) * mult;
      const ls = (l === 1 ? P.latSpeed : l === 2 ? -P.latSpeed : 0) * mult;
      const sh = Math.sin(a.h), ch = Math.cos(a.h);
      const dvx = sh * fs + ch * ls, dvy = ch * fs - sh * ls;
      a.vx += (dvx - a.vx) * k; a.vy += (dvy - a.vy) * k;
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
    b.x += b.vx * dt; b.y += b.vy * dt;
    if (b.z > 0 || b.vz > 0) {
      b.vz -= P.gravity * dt;
      b.z += b.vz * dt;
      if (b.z <= 0) {
        b.z = 0;
        b.vz = -b.vz > 1.0 ? -b.vz * P.groundBounce : 0;
      }
    }
    const bd = Math.exp(-(b.z > 0 ? P.airDrag : P.ballDrag) * dt);
    b.vx *= bd; b.vy *= bd;
    const low = () => b.z < P.headH;
    const RB = P.agentR + P.ballR;
    // the heel pass: the first player (in order) asking for one with the ball in reach
    if (low()) for (let i = 0; i < n; i++) {
      const a = this.agents[i], a3 = a.act[3];
      if (a3 < 2 || a.cool > 0) continue;
      const dx = b.x - a.x, dy = b.y - a.y;
      if (dx * dx + dy * dy >= (RB + P.heelReach) * (RB + P.heelReach)) continue;
      const ang = a.h + Math.PI + (Math.PI / 2 - (a3 - 2) * (Math.PI / 6));
      const ux = Math.sin(ang), uy = Math.cos(ang), r = reach(a.x, a.y, ux, uy, RB + 0.02, this.walls);
      b.x = a.x + ux * r; b.y = a.y + uy * r;
      b.vx = ux * P.heelSpeed; b.vy = uy * P.heelSpeed;
      a.cool = P.kickCooldown;
      this.ghost = i; this.ghostT = P.heelGhost;
      this.touch(i);
      break;
    }

    for (let pass = 0; pass < 3; pass++) {
      // agent vs agent: equal masses, inelastic
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
        const a = this.agents[i], c = this.agents[j];
        let dx = c.x - a.x, dy = c.y - a.y; const d2 = dx * dx + dy * dy, R = 2 * P.agentR;
        if (d2 >= R * R) continue;
        let d = Math.sqrt(d2); if (d < 1e-6) { dx = 1; dy = 0; d = 1; } else { dx /= d; dy /= d; }
        const push = (R - d) / 2;
        a.x -= dx * push; a.y -= dy * push; c.x += dx * push; c.y += dy * push;
        const vn = (c.vx - a.vx) * dx + (c.vy - a.vy) * dy;
        if (vn < 0) { a.vx += dx * vn / 2; a.vy += dy * vn / 2; c.vx -= dx * vn / 2; c.vy -= dy * vn / 2; }
      }
      // agents vs ball: the agent is much heavier, so only the ball gives way (a high ball flies over)
      for (let i = 0; i < n && low(); i++) {
        const a = this.agents[i];
        let nx = b.x - a.x, ny = b.y - a.y; const d2 = nx * nx + ny * ny, R = P.agentR + P.ballR;
        if (d2 >= R * R) continue;
        const how = this.seeThrough(i);
        if (how === 1) continue;
        if (how === 2) { // trapped: through the legs, to the feet in front, moving with the player
          const ux = Math.sin(a.h), uy = Math.cos(a.h), r = reach(a.x, a.y, ux, uy, R, this.walls);
          b.x = a.x + ux * r; b.y = a.y + uy * r;
          b.vx = a.vx; b.vy = a.vy;
          this.touch(i);
          continue;
        }
        let d = Math.sqrt(d2); if (d < 1e-6) { nx = Math.sin(a.h); ny = Math.cos(a.h); d = 0; } else { nx /= d; ny /= d; }
        b.x = a.x + nx * R; b.y = a.y + ny * R;
        const q = this.lastTouch;
        if (q >= 0 && this.agents[q].team !== a.team && b.vx * b.vx + b.vy * b.vy < P.trapSpeed * P.trapSpeed) {
          b.vx = a.vx; b.vy = a.vy;   // an opponent's slow ball: the first touch kills it
        } else {
          const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
          if (vn < 0) { b.vx -= (1 + P.bodyBounce) * vn * nx; b.vy -= (1 + P.bodyBounce) * vn * ny; }
        }
        // kick: running into the ball while moving forward, with the ball in front
        const facing = Math.sin(a.h) * nx + Math.cos(a.h) * ny;
        if (a.act[0] === 1 && a.act[3] < 2 && a.cool <= 0 && facing > P.kickCone) {
          if (a.act[3] === 1) { // chip
            b.vx += nx * P.chipFwd; b.vy += ny * P.chipFwd;
            b.vz = P.chipUp; b.z = Math.max(b.z, 1e-3);
          } else {
            b.vx += nx * P.kickSpeed; b.vy += ny * P.kickSpeed;
          }
          a.cool = P.kickCooldown;
        }
        this.touch(i);
      }
      // the walls hold the ball; if that leaves it inside an agent, the agent gives way instead
      collideSegs(b, P.ballR, P.wallBounce, this.walls);
      crossbar(b, this.L, this.gh);
      for (let i = 0; i < n; i++) {
        const a = this.agents[i];
        if (!low()) break;
        let nx = a.x - b.x, ny = a.y - b.y; const d2 = nx * nx + ny * ny, R = P.agentR + P.ballR;
        if (d2 >= R * R || d2 < 1e-12) continue;
        if (this.seeThrough(i) !== 0) continue;
        const d = Math.sqrt(d2); nx /= d; ny /= d;
        a.x = b.x + nx * R; a.y = b.y + ny * R;
        const vn = a.vx * nx + a.vy * ny;
        if (vn < 0) { a.vx -= vn * nx; a.vy -= vn * ny; }
      }
      for (const a of this.agents) { collideSegs(a, P.agentR, 0, this.walls); collideSegs(a, P.agentR, 0, this.goalLines); }
    }
    // Touches for the ball_touch bonus. Dribbling bumps the ball every few steps, so a touch only counts
    // when contact begins and either someone else had the ball since this player's last counted touch,
    // or it's been 3 s. That pays for finding the ball and winning it, not for nudging it along.
    this.idleSteps = this.agents.some((a) => a.touched) ? 0 : this.idleSteps + 1;
    for (let i = 0; i < n; i++) {
      const a = this.agents[i];
      a.sincePaid += dt;
      a.newTouch = a.touched && !a.wasTouching && (this.lastPaid !== i || a.sincePaid > 3);
      if (a.newTouch) { a.sincePaid = 0; this.lastPaid = i; }
      a.wasTouching = a.touched;
    }

    const sp = Math.hypot(b.vx, b.vy);
    if (sp > P.ballMax) { b.vx *= P.ballMax / sp; b.vy *= P.ballMax / sp; }

    this.steps++;
    // a goal counts once the whole ball is over the line
    if (b.x > this.L + P.ballR && Math.abs(b.y) < this.gh) return 0;
    if (b.x < -this.L - P.ballR && Math.abs(b.y) < this.gh) return 1;
    return -1;
  }

  // Rewards for a goal by team `scorer`: +1 and -1, even stakes. (The example pays the scorers
  // 1 - share of time used but always takes a full 1 off the others, which made soccer-04 timid: a
  // 50/50 scramble was a losing bet, worse as the clock ran down, so they parked in their nets for a
  // 0-0. The stall penalty below does the "score sooner" job instead.) Returns [team0, team1].
  goalRewards(scorer) {
    const r = [0, 0];
    r[scorer] = 1;
    r[1 - scorer] = -1;
    return r;
  }

  // What each team pays for this step of play, as a share of stall_penalty (0 in the quiet last steps).
  stallShare() { return this.steps <= this.maxSteps - P.stallQuiet ? 1 / this.maxSteps : 0; }

  // The idle-ball tax for this step, as a share of idle_penalty: 0 until the ball has sat untouched for
  // idleAfter steps, and 0 in the quiet last steps like the stall penalty.
  idleShare() { return this.idleSteps > P.idleAfter ? this.stallShare() : 0; }

  timeUp() { return this.steps >= this.maxSteps; }

  // Training wheels: how far the ball is toward team 1's goal, -1 (team 0's goal line) .. +1.
  // SoccerField pays team 0 ball_progress x (change in this) each step and team 1 the opposite, so it's
  // zero-sum and potential-based: a game's total is ball_progress x (where the ball ended - where it
  // started), and taking the ball back costs exactly what bringing it up paid. It can't be farmed.
  progress() { return this.ball.x / this.L; }

  // 112 floats for agent i: 11 forward rays then 3 backward rays, each [6 tag one-hot, miss, fraction],
  // in the same order and encoding as RayPerceptionSensor.
  observe(i, out) {
    const a = this.agents[i];
    let o = 0;
    const cast = (sensorH, n, deg) => {
      const delta = (deg / n) * Math.PI / 180;
      for (let r = 0; r <= 2 * n; r++) {
        const off = r === 0 ? 0 : (r % 2 ? 1 : -1) * Math.ceil(r / 2) * delta;
        const hit = this.raycast(i, sensorH + off);
        for (let t = 0; t < NT; t++) out[o + t] = 0;
        if (hit.tag >= 0) out[o + hit.tag] = 1;
        out[o + NT] = hit.tag >= 0 ? 0 : 1;
        out[o + NT + 1] = hit.frac;
        o += NT + 2;
      }
    };
    cast(a.h, P.fwdRays, P.fwdDeg);
    cast(a.h + Math.PI, P.backRays, P.backDeg);
    // the rays are flat, so say how high the ball is and where it's heading
    out[o++] = Math.min(1, this.ball.z / 3);
    out[o++] = Math.max(-1, Math.min(1, this.ball.vz / 8));
    // The ball compass: the rays are 12 degrees apart, so a far ball slips between them. These say where
    // the ball is wherever it is, all in the player's own frame (right, forward), so either team sees the
    // same thing in the mirrored spot.
    const b = this.ball, sh = Math.sin(a.h), ch = Math.cos(a.h);
    const right = (x, y) => x * ch - y * sh, fwd = (x, y) => x * sh + y * ch;
    const dx = b.x - a.x, dy = b.y - a.y, dist = Math.hypot(dx, dy);
    out[o++] = dist > 1e-6 ? right(dx, dy) / dist : 0;   // direction to the ball
    out[o++] = dist > 1e-6 ? fwd(dx, dy) / dist : 1;
    out[o++] = Math.min(1, dist / 40);                   // distance (the pitch diagonal is ~38 m)
    out[o++] = clamp1(right(b.vx, b.vy) / P.ballMax);    // where the ball is heading
    out[o++] = clamp1(fwd(b.vx, b.vy) / P.ballMax);
    const lim = P.sprintMult;                            // how the player itself is moving
    out[o++] = Math.max(-lim, Math.min(lim, right(a.vx, a.vy) / P.speed));
    out[o++] = Math.max(-lim, Math.min(lim, fwd(a.vx, a.vy) / P.speed));
    out[o++] = (this.k - 2) / 3;                         // players per side: 0 for 2v2, 1 for 5v5
    // version 2: the sprint, who has the ball, and the teammates (nearest first)
    out[o++] = a.sprint / P.sprintTime;
    out[o++] = a.sprintCd / P.sprintCooldown;
    const q = this.lastTouch;
    out[o++] = q === i ? 1 : 0;
    out[o++] = q >= 0 && q !== i && this.agents[q].team === a.team ? 1 : 0;
    out[o++] = q >= 0 && this.agents[q].team !== a.team ? 1 : 0;
    out[o++] = Math.min(1, this.idleSteps / P.idleAfter);
    const mates = [];
    for (let j = 0; j < this.agents.length; j++) {
      const c = this.agents[j];
      if (j === i || c.team !== a.team) continue;
      const mx = c.x - a.x, my = c.y - a.y, md = Math.sqrt(mx * mx + my * my);
      mates.push({ mx, my, md });
    }
    mates.sort((u, v) => u.md - v.md);
    for (let m = 0; m < P.mates; m++) {
      if (m < mates.length) {
        const { mx, my, md } = mates[m];
        out[o++] = md > 1e-6 ? right(mx, my) / md : 0;
        out[o++] = md > 1e-6 ? fwd(mx, my) / md : 1;
        out[o++] = Math.min(1, md / 40);
        out[o++] = 1;
      } else { out[o++] = 0; out[o++] = 0; out[o++] = 1; out[o++] = 0; }
    }
    return out;
  }

  raycast(i, h) {
    const a = this.agents[i], dx = Math.sin(h), dy = Math.cos(h), L = P.rayLength;
    let best = L, tag = -1;
    const circle = (cx, cy, R, tg) => {
      const fx = cx - a.x, fy = cy - a.y;
      const tc = fx * dx + fy * dy;
      const d2 = fx * fx + fy * fy - tc * tc;
      if (d2 > R * R) return;
      const t = tc - Math.sqrt(R * R - d2);
      const tt = t < 0 ? (tc + Math.sqrt(R * R - d2) > 0 ? 0 : -1) : t;
      if (tt >= 0 && tt < best) { best = tt; tag = tg; }
    };
    circle(this.ball.x, this.ball.y, P.ballR + P.castRadius, 0);
    for (let j = 0; j < this.agents.length; j++) {
      if (j === i) continue;
      const c = this.agents[j];
      circle(c.x, c.y, P.agentR + P.castRadius, c.team === a.team ? 4 : 5);
    }
    for (const s of this.walls) {
      const ex = s.bx - s.ax, ey = s.by - s.ay;
      const den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-9) continue;
      const wx = s.ax - a.x, wy = s.ay - a.y;
      const t = (wx * ey - wy * ex) / den;
      const u = (wx * dy - wy * dx) / den;
      if (t >= 0 && t < best && u >= 0 && u <= 1) {
        best = t;
        tag = s.goal < 0 ? 3 : s.goal === a.team ? 1 : 2;
      }
    }
    return { tag, frac: tag >= 0 ? best / L : 1 };
  }

  // Scripted player (checks and baselines; it isn't the agent), the same as soccer/game.py's autopilot:
  // whoever on a team is nearest the ball attacks it from behind on the line to the goal (chipping over
  // an opponent 2.5-7.5 m ahead in the lane, sprinting when the ball is over 6 m away); the rest guard
  // the space between the ball and their own goal, spread across it. It never heel-passes.
  // Returns [fwd, lat, turn, kick, sprint].
  autopilot(i) {
    const a = this.agents[i], b = this.ball, k = this.k, L = this.L, W = this.W;
    const team = this.agents.map((c, j) => j).filter((j) => this.agents[j].team === a.team)
      .sort((p, q) => Math.hypot(b.x - this.agents[p].x, b.y - this.agents[p].y) - Math.hypot(b.x - this.agents[q].x, b.y - this.agents[q].y));
    const rank = team.indexOf(i);
    const atk = a.team === 0 ? 1 : -1; // direction of attack along x
    let tx, ty, charge = false, chip = 0;
    if (rank === 0) {
      let ux = atk * (L + 1) - b.x, uy = -b.y; const ul = Math.hypot(ux, uy); ux /= ul; uy /= ul;
      const behind = P.agentR + P.ballR + 0.6;
      const vx = b.x - a.x, vy = b.y - a.y, vl = Math.hypot(vx, vy) || 1;
      if ((vx * ux + vy * uy) / vl > 0.85 && vl < 3) {
        tx = b.x + ux; ty = b.y + uy; charge = true;
        for (const o of this.agents) {   // chip it over an opponent in the shooting lane
          if (o.team === a.team) continue;
          const along = (o.x - b.x) * ux + (o.y - b.y) * uy, across = Math.abs((o.x - b.x) * -uy + (o.y - b.y) * ux);
          if (along > P.chipMin && along < P.chipMax && across < 1.3) chip = 1;
        }
      } else if ((a.x - b.x) * ux + (a.y - b.y) * uy > -0.3) {
        // on the wrong side: swing round the ball, not through it
        const sx = -uy, sy = ux, side = ((a.x - b.x) * sx + (a.y - b.y) * sy) >= 0 ? 1 : -1;
        tx = b.x - ux * 1.5 + sx * side * 1.8; ty = b.y - uy * 1.5 + sy * side * 1.8;
      } else { tx = b.x - ux * behind; ty = b.y - uy * behind; }
    } else {
      const ox = -atk * L, depth = rank === 1 ? 0.35 : 0.6;
      const spread = k <= 2 ? 0 : (rank - 1 - (k - 2) / 2) * (W / Math.max(k - 1, 1));
      tx = ox + (b.x - ox) * depth; ty = b.y * 0.35 + spread;
    }
    tx = Math.max(-L + 0.6, Math.min(L - 0.6, tx));
    ty = Math.max(-W + 0.6, Math.min(W - 0.6, ty));
    // drive: turn to face the target, walk forward when roughly facing it, strafe to correct
    const want = Math.atan2(tx - a.x, ty - a.y);
    const err = Math.atan2(Math.sin(want - a.h), Math.cos(want - a.h));
    const dist = Math.hypot(tx - a.x, ty - a.y);
    const turn = err > 0.08 ? 2 : err < -0.08 ? 1 : 0;
    const fwd = charge || (dist > 0.35 && Math.abs(err) < 0.9) ? 1 : 0;
    const lat = dist > 0.35 && Math.abs(err) > 0.25 && Math.abs(err) < 2.4 ? (err > 0 ? 1 : 2) : 0;
    const sprint = rank === 0 && Math.hypot(b.x - a.x, b.y - a.y) > 6 && Math.abs(err) < 0.5 ? 1 : 0;
    return [fwd, lat, turn, chip, sprint];
  }
}

// The walls are tall glass boards, so collideWalls holds the ball at any height. The goal mouth is only
// open below the crossbar: a ball too high to fit under it bounces back off the line.
function crossbar(b, L = P.halfL, gh = P.goalHalf) {
  if (Math.abs(b.y) >= gh || b.z + 2 * P.ballR <= P.crossbar) return;
  const s = b.x > 0 ? 1 : -1, ax = Math.abs(b.x);
  if (ax > L - P.ballR && ax < L + P.ballR) {
    b.x = s * (L - P.ballR);
    if (b.vx * s > 0) b.vx = -b.vx * 0.5;
  }
}

// How far from (x, y) along (ux, uy) the ball's centre can be put, up to want, without its edge going
// past a wall (a heel pass or a trap next to the boards).
function reach(x, y, ux, uy, want, segs = WALLS) {
  let best = want;
  for (const s of segs) {
    const ex = s.bx - s.ax, ey = s.by - s.ay, den = ux * ey - uy * ex;
    if (Math.abs(den) < 1e-9) continue;
    const wx = s.ax - x, wy = s.ay - y;
    const t = (wx * ey - wy * ex) / den, u = (wx * uy - wy * ux) / den;
    if (t >= 0 && u >= 0 && u <= 1) best = Math.min(best, Math.max(0, t - P.ballR - 0.01));
  }
  return best;
}

function clamp1(v) { return Math.max(-1, Math.min(1, v)); }

function collideWalls(o, r, bounce) { collideSegs(o, r, bounce, WALLS); }

function collideSegs(o, r, bounce, segs) {
  for (const s of segs) {
    const ex = s.bx - s.ax, ey = s.by - s.ay, l2 = ex * ex + ey * ey;
    let u = ((o.x - s.ax) * ex + (o.y - s.ay) * ey) / l2; u = Math.max(0, Math.min(1, u));
    const cx = s.ax + ex * u, cy = s.ay + ey * u;
    let nx = o.x - cx, ny = o.y - cy; const d2 = nx * nx + ny * ny;
    if (d2 >= r * r || d2 < 1e-12) continue;
    const d = Math.sqrt(d2); nx /= d; ny /= d;
    o.x = cx + nx * r; o.y = cy + ny * r;
    const vn = o.vx * nx + o.vy * ny;
    if (vn < 0) { o.vx -= (1 + bounce) * vn * nx; o.vy -= (1 + bounce) * vn * ny; }
  }
}

// The policy (python_soccer_league, game version 2): 3 stacked frames of 144 observations (oldest first)
// -> 512 -> 512 (swish) -> five branches of logits: forward (none/forward/back), sideways (none/right/left),
// turn (none/left/right), kick (ground/chip/heel pass 0..6: left .. back .. right), sprint (no/go).
// Weights come as int8 rows with one float32 scale per row (build.py), in the order the layers run.
const STACK = 3, IN = STACK * OBS_SIZE, HID = 512, BRANCHES = [3, 3, 3, 2 + P.heelAims, 2];

function makeBrain(q, scales) {
  // q: Int8Array of all weights, scales: Float32Array (one per output row, then the biases, float32)
  let o = 0, so = 0;
  const layer = (rows, cols) => {
    const W = new Float32Array(rows * cols);
    for (let r = 0; r < rows; r++) { const s = scales[so++]; for (let c = 0; c < cols; c++) W[r * cols + c] = q[o++] * s; }
    return W;
  };
  const bias = (n) => { const b = scales.subarray(so, so + n); so += n; return b; };
  const W0 = layer(HID, IN), b0 = bias(HID), W2 = layer(HID, HID), b2 = bias(HID);
  const heads = BRANCHES.map((n) => ({ n, W: layer(n, HID), b: bias(n) }));
  if (o !== q.length || so !== scales.length) throw new Error(`brain: sizes don't match (${o}/${q.length}, ${so}/${scales.length})`);
  const h1 = new Float32Array(HID), h2 = new Float32Array(HID);
  const swish = (v) => v / (1 + Math.exp(-v));
  const probs = BRANCHES.map((n) => new Float64Array(n));
  /** obs: 432 numbers (3 stacked frames) -> [fwd, lat, turn, kick, sprint]; rand() in [0, 1) samples, null takes the top choice. */
  function decide(obs, rand) {
    for (let j = 0; j < HID; j++) {
      let s = b0[j]; const row = j * IN;
      for (let i = 0; i < IN; i++) s += W0[row + i] * obs[i];
      h1[j] = swish(s);
    }
    for (let j = 0; j < HID; j++) {
      let s = b2[j]; const row = j * HID;
      for (let i = 0; i < HID; i++) s += W2[row + i] * h1[i];
      h2[j] = swish(s);
    }
    return heads.map(({ n, W, b }, k) => {
      const p = probs[k];
      let m = -Infinity;
      for (let a = 0; a < n; a++) { let s = b[a]; for (let i = 0; i < HID; i++) s += W[a * HID + i] * h2[i]; p[a] = s; if (s > m) m = s; }
      let sum = 0;
      for (let a = 0; a < n; a++) { p[a] = Math.exp(p[a] - m); sum += p[a]; }
      let best = 0;
      for (let a = 0; a < n; a++) { p[a] /= sum; if (p[a] > p[best]) best = a; }
      if (!rand) return best;
      let r = rand();
      for (let a = 0; a < n - 1; a++) { r -= p[a]; if (r < 0) return a; }
      return n - 1;
    });
  }
  decide.probs = probs;
  return decide;
}

// One player's memory of its last three looks, the way Unity stacks vector observations: oldest first,
// zeros after a kick-off.
class Stack {
  constructor() { this.frames = [0, 1, 2].map(() => new Float32Array(OBS_SIZE)); this.out = new Float32Array(IN); }
  reset() { for (const f of this.frames) f.fill(0); }
  push(w, i) {
    const f = this.frames.shift(); w.observe(i, f); this.frames.push(f);
    for (let k = 0; k < STACK; k++) this.out.set(this.frames[k], k * OBS_SIZE);
    return this.out;
  }
}

// A whole game the way training plays one: every player decides every 5 steps (10 a second), a goal or
// the clock (100 s at 2v2) ends it. policy(world, i, stackedObs) -> [fwd, lat, turn, kick, sprint].
function playGame(w, policy, stacks) {
  w.reset();
  for (const s of stacks) s.reset();
  for (;;) {
    if (w.steps % 5 === 0) for (let i = 0; i < w.agents.length; i++) w.setAction(i, ...policy(w, i, stacks[i].push(w, i)));
    const s = w.step();
    if (s >= 0) return { scorer: s, t: w.steps * P.dt };
    if (w.timeUp()) return { scorer: -1, t: w.steps * P.dt };
  }
}

function decodeBrain(qB64, sB64, atobFn) {
  const bin = (b) => { const s = atobFn(b), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u.buffer; };
  return makeBrain(new Int8Array(bin(qB64)), new Float32Array(bin(sB64)));
}

if (typeof module !== "undefined")
  module.exports = { P, TAGS, OBS_SIZE, RAY_OBS, RAYS, WALLS, GOAL_LINES, SoccerWorld, mulberry32, makeBrain, Stack, playGame, decodeBrain, STACK, IN, BRANCHES, buildWalls, pitchScale };

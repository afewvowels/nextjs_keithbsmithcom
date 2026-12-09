/* Capture the Flag: the game from python_ctf_league (ctf/game.py, game version 4) in JavaScript, plus the
   trained brain (ctf/model.py's CNN). One world is one game; the rules, the order things happen in a tick,
   the observation and the actions are the same as the numba kernels, so the brain plays the game it learned.

   Grid: w x h cells, x to the right, y down. Agents 0..n-1 are blue (team 0, home on the left), n..2n-1 are
   red (team 1, home on the right). Red sees the world and moves turned 180 degrees, so one brain plays both.
   1 tick = 0.25 s; a player walks one cell a tick, a sprint moves two. */
"use strict";

const VIEW = 15, HALF = 7, POOL = 4, C_OBS = 12, N_EXTRA = 12, N_ACTIONS = 17, TICKS_PER_SECOND = 4;
const GAME_VERSION = 4;
const DIRS = [[0, -1], [0, 1], [-1, 0], [1, 0]];
const DIAG = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
const MOVES = [[0, 0], ...DIRS, ...DIRS, ...DIAG, ...DIAG];
const SPRINTING = [0, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0, 1, 1, 1, 1];
const END_NONE = 0, END_TEAM0 = 1, END_TEAM1 = 2, END_TIMEOUT = 3;

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const randInt = (rng, lo, hi) => lo + Math.floor(rng() * (hi - lo)); // [lo, hi)

/** About 48x32 for 8v8, 112x72 for 30v30. */
function fieldSize(n) {
  let w = Math.floor(Math.round(24 + 3 * n) / POOL) * POOL;
  let h = Math.floor(Math.round(w * 2 / 3) / POOL) * POOL;
  return [Math.max(w, 32), Math.max(h, 24)];
}
/** keys[team] = [[flagX, flagY], [jailX, jailY]]; a team's jail is in its own half and holds enemies. */
function keyPoints(w, h) {
  const k0 = [[2, Math.floor(h / 2)], [5, 3]];
  const k1 = k0.map(([x, y]) => [w - 1 - x, h - 1 - y]);
  return [k0, k1];
}
/** Random blocks in the left half, turned 180 degrees into the right. Uint8Array, walls[y * w + x]. */
function makeMap(w, h, rng, density = 1) {
  const walls = new Uint8Array(w * h), half = w >> 1;
  const nBlocks = Math.floor(w * h / 90 * density);
  for (let b = 0; b < nBlocks; b++) {
    const bw = randInt(rng, 1, 5), bh = randInt(rng, 1, 5);
    const x = randInt(rng, 3, half - 2), y = randInt(rng, 1, h - 1);
    for (let yy = y; yy < Math.min(y + bh, h); yy++)
      for (let xx = x; xx < Math.min(x + bw, half); xx++) walls[yy * w + xx] = 1;
  }
  for (let y = 0; y < h; y++) for (let x = half; x < w; x++) walls[y * w + x] = walls[(h - 1 - y) * w + (w - 1 - x)];
  for (const team of keyPoints(w, h)) for (const [kx, ky] of team)
    for (let y = Math.max(ky - 2, 1); y < Math.min(ky + 3, h); y++)
      for (let x = Math.max(kx - 2, 1); x < Math.min(kx + 3, w); x++) walls[y * w + x] = 0;
  for (let x = 0; x < w; x++) { walls[x] = 1; walls[(h - 1) * w + x] = 1; }
  for (let y = 0; y < h; y++) { walls[y * w] = 1; walls[y * w + w - 1] = 1; }
  return walls;
}
/** Bresenham paths from the view's center to every cell of it (cells in between, not the ends). */
const LINES = (() => {
  const out = [];
  for (let i = 0; i < VIEW * VIEW; i++) {
    const tx = (i % VIEW) - HALF, ty = Math.floor(i / VIEW) - HALF;
    let x = 0, y = 0;
    const dx = Math.abs(tx), dy = -Math.abs(ty), sx = tx > 0 ? 1 : -1, sy = ty > 0 ? 1 : -1;
    let err = dx + dy;
    const path = [];
    while (!(x === tx && y === ty)) {
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x += sx; }
      if (e2 <= dx) { err += dx; y += sy; }
      if (!(x === tx && y === ty)) path.push([x, y]);
    }
    out.push(path);
  }
  return out;
})();

const R_TAG = 0.1, R_JAILBREAK = 0.05, R_PICKUP = 0.5, R_CAPTURE = 1.0;

class CTFWorld {
  constructor(teamSize = 8, seed = 1, opts = {}) {
    this.n = teamSize;
    [this.w, this.h] = fieldSize(teamSize);
    this.half = this.w >> 1;
    this.keys = keyPoints(this.w, this.h);
    this.rng = mulberry32(seed);
    this.maxSteps = opts.maxSteps || 6 * this.w;
    this.sprintTicks = Math.round((opts.sprintSeconds ?? 2) * TICKS_PER_SECOND);
    this.cooldownTicks = Math.round((opts.cooldownSeconds ?? 8) * TICKS_PER_SECOND);
    const na = 2 * teamSize;
    this.ax = new Int32Array(na); this.ay = new Int32Array(na);
    this.jailed = new Uint8Array(na); this.carrying = new Uint8Array(na);
    this.sprint = new Int32Array(na); this.cooldown = new Int32Array(na);
    this.holder = new Int32Array([-1, -1]);
    this.rewards = new Float64Array(na);
    this.tsteps = 0;
    this.newMap();
    this.reset();
  }
  newMap(walls) {
    const { w, h } = this;
    this.walls = walls || makeMap(w, h, this.rng);
    const pw = Math.floor(w / POOL), ph = Math.floor(h / POOL);
    this.pw = pw; this.ph = ph;
    this.wallPool = new Uint8Array(pw * ph);
    for (let by = 0; by < ph; by++) for (let bx = 0; bx < pw; bx++) {
      let s = 0;
      for (let y = 0; y < POOL; y++) for (let x = 0; x < POOL; x++) s += this.walls[(by * POOL + y) * w + bx * POOL + x];
      this.wallPool[by * pw + bx] = Math.floor(s * 255 / (POOL * POOL));
    }
  }
  wall(x, y) { return this.walls[y * this.w + x]; }
  /** Mirrored spawns: red's players stand where blue's would after a half turn (as eval.py starts games). */
  reset() {
    const { n, w, h, rng } = this;
    const free = [];
    for (let y = 0; y < h; y++) for (let x = 1; x < this.half; x++) if (!this.wall(x, y)) free.push([x, y]);
    for (let i = 0; i < n; i++) {
      const k = i + Math.floor(rng() * (free.length - i));
      [free[i], free[k]] = [free[k], free[i]];
      const [x, y] = free[i];
      this.ax[i] = x; this.ay[i] = y;
      this.ax[i + n] = w - 1 - x; this.ay[i + n] = h - 1 - y;
    }
    this.jailed.fill(0); this.carrying.fill(0); this.sprint.fill(0); this.cooldown.fill(0);
    this.holder[0] = this.holder[1] = -1;
    this.tsteps = 0;
    this.end = END_NONE;
  }
  team(i) { return i < this.n ? 0 : 1; }
  /** Where each team's flag is now: at home, or with whoever carries it. */
  flagPos(t) {
    const hdr = this.holder[t];
    return hdr >= 0 ? [this.ax[hdr], this.ay[hdr]] : this.keys[t][0];
  }
  /** One tick. actions: 2n numbers 0..16 in each player's own frame. Returns what happened, for the show. */
  step(actions) {
    const { n, w, h, half, keys, ax, ay, jailed, carrying, holder, sprint, cooldown, rewards } = this;
    const ev = { tags: [], breaks: [], pickups: [], drops: [], sprints: [], capture: -1, timeout: false };
    rewards.fill(0);
    // 1. movement; team 1's moves are turned 180 degrees. A sprint moves two cells, stopping at a wall or
    //    on reaching the enemy flag's pickup zone. Diagonals can't cut a wall corner.
    for (let i = 0; i < 2 * n; i++) {
      if (!jailed[i]) {
        const s = i < n ? 1 : -1, tj = i < n ? 1 : 0, a = actions[i];
        if (SPRINTING[a] && sprint[i] === 0 && cooldown[i] === 0) { sprint[i] = this.sprintTicks; ev.sprints.push(i); }
        const nSub = sprint[i] > 0 ? 2 : 1;
        for (let k = 0; k < nSub; k++) {
          const nx = ax[i] + s * MOVES[a][0], ny = ay[i] + s * MOVES[a][1];
          if (nx < 0 || nx >= w || ny < 0 || ny >= h || this.walls[ny * w + nx]) break;
          if (nx !== ax[i] && ny !== ay[i] && (this.walls[ay[i] * w + nx] || this.walls[ny * w + ax[i]])) break;
          ax[i] = nx; ay[i] = ny;
          if (holder[tj] === -1 && Math.abs(nx - keys[tj][0][0]) <= 1 && Math.abs(ny - keys[tj][0][1]) <= 1) break;
        }
      }
      if (sprint[i] > 0) { sprint[i]--; if (sprint[i] === 0) cooldown[i] = this.cooldownTicks; }
      else if (cooldown[i] > 0) cooldown[i]--;
    }
    // 2. tagging: an intruder next to a defender, on the defender's side, goes to the defender's jail
    for (let i = 0; i < 2 * n; i++) {
      if (jailed[i]) continue;
      const ti = i < n ? 0 : 1;
      if (!(ti === 0 ? ax[i] >= half : ax[i] < half)) continue;
      const j0 = ti === 0 ? n : 0;
      for (let j = j0; j < j0 + n; j++) {
        if (jailed[j]) continue;
        if (Math.abs(ax[j] - ax[i]) <= 1 && Math.abs(ay[j] - ay[i]) <= 1) {
          const tj = 1 - ti;
          ev.tags.push([j, i, ax[i], ay[i]]);
          jailed[i] = 1; ax[i] = keys[tj][1][0]; ay[i] = keys[tj][1][1];
          if (sprint[i] > 0) { sprint[i] = 0; cooldown[i] = this.cooldownTicks; }
          if (carrying[i]) { carrying[i] = 0; holder[tj] = -1; ev.drops.push(i); }
          rewards[i] -= R_TAG; rewards[j] += R_TAG;
          break;
        }
      }
    }
    // 3. jailbreak: touching the enemy jail frees every jailed teammate, who walk back from home
    for (let i = 0; i < 2 * n; i++) {
      if (jailed[i]) continue;
      const ti = i < n ? 0 : 1, tj = 1 - ti;
      if (Math.abs(ax[i] - keys[tj][1][0]) <= 1 && Math.abs(ay[i] - keys[tj][1][1]) <= 1) {
        const k0 = ti === 0 ? 0 : n;
        let freed = 0;
        for (let k = k0; k < k0 + n; k++) if (jailed[k]) {
          jailed[k] = 0; ax[k] = keys[ti][0][0]; ay[k] = keys[ti][0][1]; freed++;
        }
        if (freed) { rewards[i] += R_JAILBREAK; ev.breaks.push([i, freed]); }
      }
    }
    // 4. flag pickup and 5. capture: bring it back over the middle line
    for (let i = 0; i < 2 * n; i++) {
      if (jailed[i]) continue;
      const ti = i < n ? 0 : 1, tj = 1 - ti;
      if (!carrying[i] && holder[tj] === -1 && Math.abs(ax[i] - keys[tj][0][0]) <= 1 && Math.abs(ay[i] - keys[tj][0][1]) <= 1) {
        carrying[i] = 1; holder[tj] = i; rewards[i] += R_PICKUP; ev.pickups.push(i);
      }
      if (carrying[i] && (ti === 0 ? ax[i] < half : ax[i] >= half)) {
        for (let k = 0; k < 2 * n; k++) rewards[k] += (k < n ? 0 : 1) === ti ? R_CAPTURE : -R_CAPTURE;
        ev.capture = ti; ev.capturer = i;
        this.end = ti === 0 ? END_TEAM0 : END_TEAM1;
        break;
      }
    }
    this.tsteps++;
    if (this.end === END_NONE && this.tsteps >= this.maxSteps) { this.end = END_TIMEOUT; ev.timeout = true; }
    return ev;
  }
  /** The brain's view for player i, as ctf/game.py builds it: img [12][15][15] bytes, extra [12]. */
  observe(i, img, extra) {
    const { n, w, h, half, keys, ax, ay, jailed, pw, ph } = this;
    if (!this._occ || this._occStep !== this.tsteps || this._occMark !== this._mark()) this._buildOcc();
    const occ = this._occ, pocc = this._pocc;
    const ti = i < n ? 0 : 1, tj = 1 - ti, s = ti === 0 ? 1 : -1;
    const x0 = ax[i], y0 = ay[i];
    const [myfx, myfy] = this.flagPos(ti), [enfx, enfy] = this.flagPos(tj);
    img.fill(0);
    const bx0 = Math.floor(x0 / POOL), by0 = Math.floor(y0 / POOL);
    const P = VIEW * VIEW;
    for (let c = 0; c < P; c++) {
      const r = Math.floor(c / VIEW), q = c % VIEW, ox = q - HALF, oy = r - HALF;
      const px = x0 + s * ox, py = y0 + s * oy;
      if (px < 0 || px >= w || py < 0 || py >= h) { img[c] = 255; img[7 * P + c] = 255; }
      else {
        let visible = true;
        for (const [lx, ly] of LINES[c]) if (this.walls[(y0 + s * ly) * w + x0 + s * lx]) { visible = false; break; }
        if (this.walls[py * w + px]) img[c] = 255;
        if ((px < half) === (ti === 0)) img[P + c] = 255;
        if (!visible) img[7 * P + c] = 255;
        else {
          let mates = occ[ti][py * w + px];
          if (px === x0 && py === y0) mates--;
          img[2 * P + c] = Math.min(mates * 64, 255);
          img[3 * P + c] = Math.min(occ[tj][py * w + px] * 64, 255);
          if (px === myfx && py === myfy) img[4 * P + c] = 255;
          if (px === enfx && py === enfy) img[5 * P + c] = 255;
          if ((px === keys[0][1][0] && py === keys[0][1][1]) || (px === keys[1][1][0] && py === keys[1][1][1])) img[6 * P + c] = 255;
        }
      }
      const bx = bx0 + s * ox, by = by0 + s * oy;
      if (bx < 0 || bx >= pw || by < 0 || by >= ph) img[8 * P + c] = 255;
      else {
        img[8 * P + c] = this.wallPool[by * pw + bx];
        img[9 * P + c] = Math.min(pocc[ti][by * pw + bx] * 32, 255);
        img[10 * P + c] = Math.min(pocc[tj][by * pw + bx] * 32, 255);
        if ((bx * POOL < half) === (ti === 0)) img[11 * P + c] = 255;
      }
    }
    let jc = 0;
    for (let k = ti === 0 ? 0 : n, e = k + n; k < e; k++) jc += jailed[k];
    extra[0] = (x0 < half) === (ti === 0) ? 1 : 0;
    extra[1] = this.carrying[i] ? 1 : 0;
    extra[2] = s * (myfx - x0) / w; extra[3] = s * (myfy - y0) / h;
    extra[4] = s * (enfx - x0) / w; extra[5] = s * (enfy - y0) / h;
    extra[6] = s * (keys[tj][1][0] - x0) / w; extra[7] = s * (keys[tj][1][1] - y0) / h;
    extra[8] = jc / n;
    extra[9] = jailed[i] ? 1 : 0;
    extra[10] = this.sprint[i] / Math.max(this.sprintTicks, 1);
    extra[11] = this.cooldown[i] / Math.max(this.cooldownTicks, 1);
  }
  _mark() { let m = 0; for (let i = 0; i < 2 * this.n; i++) m = (m * 31 + this.ax[i] * 977 + this.ay[i]) | 0; return m; }
  _buildOcc() {
    const { n, w, h, pw, ph } = this;
    if (!this._occ) { this._occ = [new Int32Array(w * h), new Int32Array(w * h)]; this._pocc = [new Int32Array(pw * ph), new Int32Array(pw * ph)]; }
    for (const a of [...this._occ, ...this._pocc]) a.fill(0);
    for (let i = 0; i < 2 * n; i++) {
      const t = i < n ? 0 : 1, x = this.ax[i], y = this.ay[i];
      this._occ[t][y * w + x]++;
      const bx = Math.floor(x / POOL), by = Math.floor(y / POOL);
      if (bx < pw && by < ph) this._pocc[t][by * pw + bx]++;
    }
    this._occStep = this.tsteps; this._occMark = this._mark();
  }
  /** A move in player i's own frame -> the cell step it makes on the board. */
  worldMove(i, a) { const s = i < this.n ? 1 : -1; return [s * MOVES[a][0], s * MOVES[a][1]]; }
  /** The action (in player i's own frame) that moves by (dx, dy) on the board, optionally sprinting. */
  actionFor(i, dx, dy, sprint) {
    const s = i < this.n ? 1 : -1;
    for (let a = 0; a < N_ACTIONS; a++)
      if (MOVES[a][0] === s * dx && MOVES[a][1] === s * dy && (dx === 0 && dy === 0 ? true : !!SPRINTING[a] === !!sprint)) return a;
    return 0;
  }
}

/* ---------------- The brain ----------------
   conv 12->32 (3x3, stride 2, pad 1) relu: 15 -> 8; conv 32->32 the same: 8 -> 4; flatten 512 + 12 extras
   -> 128 relu -> 128 relu -> 17 action logits, and one value (how well it thinks its team is doing). */
const LAYERS = [[32, C_OBS * 9], [32, 32 * 9], [128, 512 + N_EXTRA], [128, 128], [N_ACTIONS, 128], [1, 128]];

/** weights: Float32Array of all rows (int8 already scaled back or float32), biases: Float32Array per layer. */
function makeBrain(W, B) {
  const conv1 = new Float32Array(32 * 64), conv2 = new Float32Array(32 * 16), feat = new Float32Array(524);
  const h1 = new Float32Array(128), h2 = new Float32Array(128), logits = new Float64Array(N_ACTIONS), probs = new Float64Array(N_ACTIONS);
  const conv = (inp, C, S, wt, bias, out, OS) => {
    for (let o = 0; o < 32; o++) {
      const wo = o * C * 9;
      for (let oy = 0; oy < OS; oy++) for (let ox = 0; ox < OS; ox++) {
        let acc = bias[o];
        for (let c = 0; c < C; c++) {
          const wc = wo + c * 9, ic = c * S * S;
          for (let ky = 0; ky < 3; ky++) {
            const iy = oy * 2 - 1 + ky;
            if (iy < 0 || iy >= S) continue;
            for (let kx = 0; kx < 3; kx++) {
              const ix = ox * 2 - 1 + kx;
              if (ix < 0 || ix >= S) continue;
              acc += wt[wc + ky * 3 + kx] * inp[ic + iy * S + ix];
            }
          }
        }
        out[o * OS * OS + oy * OS + ox] = acc > 0 ? acc : 0;
      }
    }
  };
  const dense = (inp, nIn, wt, bias, out, nOut, relu) => {
    for (let o = 0; o < nOut; o++) {
      let acc = bias[o];
      const r = o * nIn;
      for (let k = 0; k < nIn; k++) acc += wt[r + k] * inp[k];
      out[o] = relu && acc < 0 ? 0 : acc;
    }
  };
  const img01 = new Float32Array(C_OBS * 225);
  const off = []; { let o = 0; for (const [r, c] of LAYERS) { off.push(o); o += r * c; } }
  const Wl = LAYERS.map(([r, c], k) => W.subarray(off[k], off[k] + r * c));
  const value = new Float64Array(1);
  function decide(img, extra, rng) {
    for (let k = 0; k < img01.length; k++) img01[k] = img[k] / 255;
    conv(img01, C_OBS, 15, Wl[0], B[0], conv1, 8);
    conv(conv1, 32, 8, Wl[1], B[1], conv2, 4);
    feat.set(conv2, 0);
    for (let k = 0; k < N_EXTRA; k++) feat[512 + k] = extra[k];
    dense(feat, 524, Wl[2], B[2], h1, 128, true);
    dense(h1, 128, Wl[3], B[3], h2, 128, true);
    dense(h2, 128, Wl[4], B[4], logits, N_ACTIONS, false);
    dense(h2, 128, Wl[5], B[5], value, 1, false);
    let m = -Infinity, best = 0;
    for (let a = 0; a < N_ACTIONS; a++) if (logits[a] > m) { m = logits[a]; best = a; }
    let z = 0;
    for (let a = 0; a < N_ACTIONS; a++) { probs[a] = Math.exp(logits[a] - m); z += probs[a]; }
    for (let a = 0; a < N_ACTIONS; a++) probs[a] /= z;
    decide.value = value[0];
    if (!rng) return best;
    let u = rng();
    for (let a = 0; a < N_ACTIONS; a++) { u -= probs[a]; if (u <= 0) return a; }
    return N_ACTIONS - 1;
  }
  decide.probs = probs; decide.logits = logits;
  return decide;
}
/** All weights and biases, layer by layer (weights then biases), as float16 (base64). */
function decodeBrain(b64, atobFn) {
  const str = atobFn(b64), u = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) u[i] = str.charCodeAt(i);
  const h = new Uint16Array(u.buffer), f = new Float32Array(h.length);
  for (let i = 0; i < h.length; i++) {
    const v = h[i], sgn = v & 0x8000 ? -1 : 1, e = (v >> 10) & 31, m = v & 1023;
    f[i] = e === 0 ? sgn * m * 2 ** -24 : e === 31 ? (m ? NaN : sgn * Infinity) : sgn * (1 + m / 1024) * 2 ** (e - 15);
  }
  return brainFromFlat(f);
}
/** weights then biases for each layer in LAYERS, one flat Float32Array (also how build.py's --f32 copy is laid out) */
function brainFromFlat(f) {
  const total = LAYERS.reduce((t, [r, c]) => t + r * c, 0), W = new Float32Array(total), B = [];
  let o = 0, wo = 0;
  for (const [r, c] of LAYERS) { W.set(f.subarray(o, o + r * c), wo); o += r * c; wo += r * c; B.push(f.slice(o, o + r)); o += r; }
  return makeBrain(W, B);
}

/** Plays one game to its end; policy(world, i, img, extra) -> action. Returns { end, ticks, events }. */
function playGame(world, policy, opts = {}) {
  const na = 2 * world.n, img = new Uint8Array(C_OBS * 225), extra = new Float32Array(N_EXTRA), acts = new Int32Array(na);
  if (opts.newMap !== false) world.newMap();
  world.reset();
  const stats = { tags: 0, breaks: 0, pickups: 0, sprints: 0 };
  for (;;) {
    for (let i = 0; i < na; i++) { world.observe(i, img, extra); acts[i] = policy(world, i, img, extra); }
    const ev = world.step(acts);
    stats.tags += ev.tags.length; stats.breaks += ev.breaks.length; stats.pickups += ev.pickups.length; stats.sprints += ev.sprints.length;
    if (world.end !== END_NONE) return { end: world.end, ticks: world.tsteps, stats };
  }
}

const CTF = { VIEW, HALF, POOL, C_OBS, N_EXTRA, N_ACTIONS, TICKS_PER_SECOND, GAME_VERSION, MOVES, SPRINTING, LAYERS,
  END_NONE, END_TEAM0, END_TEAM1, END_TIMEOUT, mulberry32, fieldSize, keyPoints, makeMap, CTFWorld, makeBrain, decodeBrain, brainFromFlat, playGame };
if (typeof module !== "undefined") module.exports = CTF;

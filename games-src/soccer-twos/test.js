// Runs the baked brain in Node, with the same core.js as the page, the way training plays a game (decisions
// every 5 steps, two stacked frames, a goal or the clock ends it). Game version 4: dribbling, eight kicks,
// steals and turnovers, 1v1 to 5v5, against the scripted teams the league measures itself by.
// Usage: node games-src/soccer-twos/test.js public/games/soccer-twos/index.html [games]
"use strict";
const fs = require("fs"), path = require("path");
const S = require(path.join(__dirname, "src/core.js"));

const html = fs.readFileSync(process.argv[2], "utf8");
const grab = (k) => html.match(new RegExp(`const ${k} = "([A-Za-z0-9+/=]+)"`))[1];
const dims = JSON.parse(html.match(/const BRAIN_DIMS = (\{[^}]*\});/)[1]);
const atob = (b) => Buffer.from(b, "base64").toString("binary");
const brain = S.decodeBrain(grab("BRAIN_Q"), grab("BRAIN_S"), atob, dims);
const games = +(process.argv[3] || 8);
let fail = 0;
const check = (ok, msg) => { console.log((ok ? "ok   " : "FAIL ") + msg); if (!ok) fail++; };

// float16 against the float32 original, if build.py left one (--f32): all the weights, then all the biases
const f32path = path.join(__dirname, "brain-f32.bin");
let ref = null;
if (fs.existsSync(f32path)) {
  const f = new Float32Array(fs.readFileSync(f32path).buffer.slice(0));
  const nb = 4 * dims.eh + 2 * dims.hid + S.BRANCHES.reduce((a, b) => a + b, 0);
  ref = S.makeBrain(f.subarray(0, f.length - nb), f.subarray(f.length - nb), dims);
}

const rnd = S.mulberry32(5);
const BRAIN = (w, i, obs) => brain(obs, null);
const DICE = (w, i, obs) => brain(obs, rnd);
const LEVEL = (lv) => (w, i) => w.autopilot(i, lv);
const RANDOM = () => S.BRANCHES.map((n) => Math.floor(rnd() * n));
let agree = 0, asked = 0;
const CHECKED = (w, i, obs) => {
  const a = brain(obs, null);
  if (ref) { const b = ref(obs, null); asked++; if (a.every((v, k) => v === b[k])) agree++; }
  return a;
};

// n games with blue and purple swapping ends every game; returns the brain's wins, losses and draws
function series(name, brainPolicy, other, seed, k, n = games) {
  const w = new S.SoccerWorld(seed, k), stacks = w.agents.map(() => new S.Stack());
  let won = 0, lost = 0, drew = 0, t = 0, kinds = [0, 0, 0, 0, 0], kickAsks = new Array(8).fill(0), sprints = 0;
  const k0 = { ...w.stats }, p0 = w.passes[0] + w.passes[1];
  for (let g = 0; g < n; g++) {
    const brainTeam = g % 2;
    const r = S.playGame(w, (ww, i, obs) => {
      const mine = (i < k ? 0 : 1) === brainTeam, a = (mine ? brainPolicy : other)(ww, i, obs);
      if (mine) { kickAsks[a[3]]++; if (a[4] === 1) sprints++; }
      return a;
    }, stacks);
    if (r.scorer < 0) drew++; else if (r.scorer === brainTeam) { won++; kinds[r.kind]++; } else lost++;
    t += r.t;
  }
  const passes = w.passes[0] + w.passes[1] - p0, steals = w.stats.steals - k0.steals, kicks = w.stats.kicks - k0.kicks;
  console.log(`${name.padEnd(34)} won ${String(won).padStart(2)}  lost ${String(lost).padStart(2)}  drew ${String(drew).padStart(2)}  ` +
              `avg ${(t / n).toFixed(1).padStart(5)} s  kicks ${(kicks / n).toFixed(1)}  passes ${(passes / n).toFixed(1)}  steals ${(steals / n).toFixed(1)}`);
  return { won, lost, drew, t: t / n, kinds, kickAsks, sprints };
}

const t0 = Date.now();
const self = series("brain vs brain (2v2)", CHECKED, CHECKED, 1, 2);
const vsRandom = series("brain vs random (2v2)", BRAIN, RANDOM, 4, 2);
const ladder = [];
for (const k of S.SIZES) for (const [lv, nm] of [[1, "medium"], [2, "hard"]])
  ladder.push([k, nm, series(`${k}v${k}: brain vs scripted ${nm}`, BRAIN, LEVEL(lv), 10 * k + lv, k, games)]);
const easy = series("2v2: brain vs scripted easy", BRAIN, LEVEL(0), 7, 2);
const dice = series("3v3: dice brain vs dice brain", DICE, DICE, 6, 3);
console.log(`(${((Date.now() - t0) / 1000).toFixed(1)} s)`);
const kinds = [0, 0, 0, 0, 0], kicks = new Array(8).fill(0);
for (const [, , r] of ladder) { r.kinds.forEach((v, i) => kinds[i] += v); r.kickAsks.forEach((v, i) => kicks[i] += v); }
console.log("its goals against the scripted teams: " + S.GOAL_KINDS.map((g, i) => `${g} ${kinds[i]}`).join(", "));
console.log("kicks it asked for: " + S.KICK_NAMES.map((g, i) => `${g} ${kicks[i]}`).join(", "));
if (ref) check(agree / asked > 0.99, `float16 picks the same five choices as float32 in ${(agree / asked * 100).toFixed(2)}% of ${asked} decisions`);
check(vsRandom.won > games * 0.8, `beats random players (${vsRandom.won}/${games})`);
check(easy.won > games * 0.8, `beats the easy scripted team (${easy.won}/${games})`);
check(self.drew < games * 0.5, `brain vs itself mostly ends in goals (${games - self.drew}/${games})`);
for (const [k, nm, r] of ladder) check(r.won > r.lost, `${k}v${k}: beats the ${nm} scripted team (${r.won} - ${r.lost}, ${r.drew} drawn)`);
check(dice.sprints > 0, `rolling its dice it sprints (${dice.sprints} asks over ${games} games)`);
check(kicks.slice(3, 8).some((v) => v > 0), "it uses the angled, side or rear kicks");
console.log(fail ? `${fail} FAILED` : "all passed");
process.exit(fail ? 1 : 0);

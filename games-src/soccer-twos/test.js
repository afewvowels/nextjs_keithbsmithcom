// Runs the baked brain in Node, with the same core.js as the page, the way training plays a game
// (decisions every 5 steps, three stacked frames, a goal or 100 s ends it). Game version 2: five
// action branches, heel passes, sprints and team passing rules.
// Usage: node games-src/soccer-twos/test.js public/games/soccer-twos/index.html [games]
"use strict";
const fs = require("fs"), path = require("path");
const S = require(path.join(__dirname, "src/core.js"));

const html = fs.readFileSync(process.argv[2], "utf8");
const grab = (k) => html.match(new RegExp(`const ${k} = "([A-Za-z0-9+/=]+)"`))[1];
const atob = (b) => Buffer.from(b, "base64").toString("binary");
const brain = S.decodeBrain(grab("BRAIN_Q"), grab("BRAIN_S"), atob);
const games = +(process.argv[3] || 12);
let fail = 0;
const check = (ok, msg) => { console.log((ok ? "ok   " : "FAIL ") + msg); if (!ok) fail++; };

// int8 against the float32 original, if build.py left one (--f32)
const f32path = path.join(__dirname, "brain-f32.bin");
let ref = null;
if (fs.existsSync(f32path)) {
  const f = new Float32Array(fs.readFileSync(f32path).buffer.slice(0));
  const q = [], s = [];
  let o = 0;
  for (const [rows, cols] of [[512, S.IN], [512, 512], ...S.BRANCHES.map((n) => [n, 512])]) {
    q.push(f.subarray(o, o + rows * cols)); o += rows * cols;
    s.push(new Float32Array(rows).fill(1), f.subarray(o, o + rows)); o += rows;
  }
  const cat = (a) => { const n = a.reduce((t, x) => t + x.length, 0), r = new Float32Array(n); let k = 0; for (const x of a) { r.set(x, k); k += x.length; } return r; };
  ref = S.makeBrain(cat(q), cat(s));
}

const rnd = S.mulberry32(5);
const randomAct = () => S.BRANCHES.map((n) => Math.floor(rnd() * n));
const BRAIN = (w, i, obs) => brain(obs, null);
const DICE = (w, i, obs) => brain(obs, rnd);
const SCRIPT = (w, i) => w.autopilot(i);
const RANDOM = () => randomAct();
let agree = 0, asked = 0;
const CHECKED = (w, i, obs) => {
  const a = brain(obs, null);
  if (ref) { const b = ref(obs, null); asked++; if (a.every((v, k) => v === b[k])) agree++; }
  return a;
};

function series(name, blue, purple, seed, k = 2, n = games) {
  const w = new S.SoccerWorld(seed, k), stacks = w.agents.map(() => new S.Stack());
  let b = 0, p = 0, d = 0, t = 0, heels = 0, sprints = 0, passes = 0;
  for (let g = 0; g < n; g++) {
    const r = S.playGame(w, (ww, i, obs) => {
      const a = (i < k ? blue : purple)(ww, i, obs);
      if (a[3] >= 2) heels++;
      if (a[4] === 1) sprints++;
      return a;
    }, stacks);
    passes += w.passes[0] + w.passes[1];
    w.passes = [0, 0];
    if (r.scorer === 0) b++; else if (r.scorer === 1) p++; else d++;
    t += r.t;
  }
  console.log(`${name.padEnd(30)} blue ${String(b).padStart(3)}  purple ${String(p).padStart(3)}  draws ${String(d).padStart(3)}  avg game ${(t / n).toFixed(1)} s  ` +
              `passes ${(passes / n).toFixed(1)}  heel asks ${heels}  sprint asks ${sprints}`);
  return { b, p, d, t: t / n, heels, sprints, passes };
}

const t0 = Date.now();
const self = series("brain vs brain", CHECKED, CHECKED, 1);
const vsScriptB = series("brain (blue) vs scripted", BRAIN, SCRIPT, 2);
const vsScriptP = series("scripted vs brain (purple)", SCRIPT, BRAIN, 3);
const vsRandom = series("brain (blue) vs random", BRAIN, RANDOM, 4);
const dice = series("dice brain vs dice brain", DICE, DICE, 6);
const big = [3, 4, 5].map((k) => [k, series(`${k}v${k}: brain vs scripted`, BRAIN, SCRIPT, 10 + k, k, 4),
                                      series(`${k}v${k}: scripted vs brain`, SCRIPT, BRAIN, 20 + k, k, 4)]);
console.log(`(${((Date.now() - t0) / 1000).toFixed(1)} s)`);
if (ref) check(agree / asked > 0.97, `int8 picks the same five choices as float32 in ${(agree / asked * 100).toFixed(1)}% of ${asked} decisions`);
check(vsRandom.b > games * 0.8, `beats random players (${vsRandom.b}/${games})`);
check(self.d < games * 0.6, `brain vs itself mostly ends in goals (${games - self.d}/${games})`);
check(vsScriptB.b + vsScriptP.p > vsScriptB.p + vsScriptP.b, `beats the scripted players overall (${vsScriptB.b + vsScriptP.p} - ${vsScriptB.p + vsScriptP.b})`);
for (const [k, x, y] of big)
  check(x.b + y.p >= x.p + y.b, `${k}v${k}: holds its own against the scripted players (${x.b + y.p} - ${x.p + y.b})`);
check(dice.sprints > 0, `rolling its dice it sprints (${dice.sprints} asks over ${games} games)`);
console.log(fail ? `${fail} FAILED` : "all passed");
process.exit(fail ? 1 : 0);

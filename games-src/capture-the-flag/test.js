// Runs the baked brain in Node, with the same core.js as the page: every player decides every tick, a capture
// or the clock (6 x the field width in ticks) ends a game.
// Usage: node games-src/capture-the-flag/test.js public/games/capture-the-flag/index.html [games]
"use strict";
const fs = require("fs"), path = require("path");
const C = require(path.join(__dirname, "src/core.js"));

const html = fs.readFileSync(process.argv[2], "utf8");
const grab = (k) => html.match(new RegExp(`const ${k} = "([A-Za-z0-9+/=]+)"`))[1];
const atob = (b) => Buffer.from(b, "base64").toString("binary");
const brain = C.decodeBrain(grab("BRAIN"), atob);
const games = +(process.argv[3] || 8);
let fail = 0;
const check = (ok, msg) => { console.log((ok ? "ok   " : "FAIL ") + msg); if (!ok) fail++; };

// float16 against the float32 original, if build.py left one (--f32)
const f32path = path.join(__dirname, "brain-f32.bin");
let ref = null;
if (fs.existsSync(f32path)) ref = C.brainFromFlat(new Float32Array(fs.readFileSync(f32path).buffer.slice(0)));

const rnd = C.mulberry32(5);
const SURE = (w, i, img, ex) => brain(img, ex, null);
const DICE = (w, i, img, ex) => brain(img, ex, rnd);
const RANDOM = () => Math.floor(rnd() * C.N_ACTIONS);
let agree = 0, asked = 0;
const CHECKED = (w, i, img, ex) => {
  const a = brain(img, ex, null);
  if (ref) { asked++; if (ref(img, ex, null) === a) agree++; }
  return a;
};

function series(name, n, blue, red, seed, count = games) {
  const w = new C.CTFWorld(n, seed);
  const r = [0, 0, 0, 0];
  let t = 0, tags = 0, breaks = 0;
  for (let g = 0; g < count; g++) {
    const res = C.playGame(w, (ww, i, img, ex) => (i < n ? blue : red)(ww, i, img, ex));
    r[res.end]++; t += res.ticks; tags += res.stats.tags; breaks += res.stats.breaks;
  }
  console.log(`${name.padEnd(28)} blue ${String(r[1]).padStart(2)}  red ${String(r[2]).padStart(2)}  clock ${String(r[3]).padStart(2)}  ` +
    `avg ${(t / count / C.TICKS_PER_SECOND).toFixed(1)} s  tags ${(tags / count).toFixed(1)}  jailbreaks ${(breaks / count).toFixed(1)}`);
  return { blue: r[1], red: r[2], clock: r[3] };
}

const t0 = Date.now();
const self = series("8v8 brain vs brain", 8, CHECKED, CHECKED, 1);
const vsRandB = series("8v8 brain (blue) vs random", 8, SURE, RANDOM, 2);
const vsRandR = series("8v8 random vs brain (red)", 8, RANDOM, SURE, 3);
const dice = series("8v8 dice vs dice", 8, DICE, DICE, 4);
const small = series("4v4 brain vs brain", 4, SURE, SURE, 5);
const big = series("16v16 brain vs brain", 16, SURE, SURE, 6, Math.max(2, games >> 1));
console.log(`(${((Date.now() - t0) / 1000).toFixed(1)} s)`);
if (ref) check(agree / asked > 0.99, `float16 picks the same move as float32 in ${(agree / asked * 100).toFixed(1)}% of ${asked} decisions`);
check(vsRandB.blue === games && vsRandR.red === games, `beats random players from both ends (${vsRandB.blue + vsRandR.red}/${2 * games})`);
check(self.clock < games * 0.6, `brain vs itself mostly ends in a capture (${games - self.clock}/${games})`);
check(dice.clock < games * 0.7, `dice vs dice mostly ends in a capture (${games - dice.clock}/${games})`);
check(small.clock < games * 0.6 && big.clock <= big.blue + big.red, "it still plays at 4v4 and 16v16 (trained at 8v8)");
console.log(fail ? `${fail} FAILED` : "all passed");
process.exit(fail ? 1 : 0);

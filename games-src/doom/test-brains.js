// Plays both brains baked into the Doom page, in the same worlds the page uses, the way the agents
// run in Unity (decisions every 5 steps, sampled choices, level 2's guns masked), and reports.
// Usage: node games-src/doom/test-brains.js public/games/doom/index.html [games per level]
"use strict";
const fs = require("fs"), path = require("path");
const L1 = require(path.join(__dirname, "src/core.js"));
const L2 = require(path.join(__dirname, "src/core-v2.js"));

const html = fs.readFileSync(process.argv[2], "utf8");
const games = +(process.argv[3] || 300);
const META = JSON.parse(html.match(/const META = (\{.*\});/)[1]);
const brainB64 = (n) => html.match(new RegExp(`n: ${n}, C: L${n}, meta: META\\.l${n}, b64: "([A-Za-z0-9+/=]+)"`))[1];
function mulberry32(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

let failed = false;
for (const [n, C, gen, minWin] of [[1, L1, (w, r) => C1gen(w, r), 0.95], [2, L2, (w, r) => L2.generate(w, r, L2.FULL_GAME), 0.95]]) {
  const buf = Buffer.from(brainB64(n), "base64");
  const decide = C.makeBrain(C.f16ToF32(new Uint16Array(buf.buffer, buf.byteOffset, buf.length / 2)), META["l" + n]);
  const w = C.makeWorld(), stack = C.makeStack(), act = new Int32Array(4), rnd = mulberry32(100 + n), pol = mulberry32(7 + n);
  const masks = C.canFire ? [null, null, null, (a) => C.canFire(w, a)] : null;
  let wins = 0, deaths = 0, time = 0, shots = [0, 0, 0], kills = 0, enemies = 0;
  for (let g = 0; g < games; g++) {
    gen(w, rnd); stack.reset(); enemies += w.enemies.length;
    let t = 0;
    for (; t < C.D.MaxStep; t++) {
      if (t % C.D.DecisionPeriod === 0) decide(stack.push(w), act, pol, false, masks);
      C.step(w, act[0], act[1], act[2], act[3], 1);
      kills += w.kills;
      if (C.canFire ? w.fired >= 0 : w.fired) shots[C.canFire ? w.fired : 0]++;
      if (w.reachedExit || w.died) break;
    }
    if (w.reachedExit) { wins++; time += t * C.D.Dt; } else if (w.died) deaths++;
  }
  console.log(`Level ${n}: won ${wins}/${games}, died ${deaths}, ${(time / Math.max(1, wins)).toFixed(1)} s per win, kills ${kills}/${enemies}` +
    (n === 2 ? `, shots pistol ${shots[0]} / shotgun ${shots[1]} / rockets ${shots[2]}` : ""));
  if (wins / games < minWin) { console.log(`  FAIL: under ${minWin * 100}%`); failed = true; }
}
function C1gen(w, r) { L1.generate(w, r, 3, 3, 1, 1); }
process.exit(failed ? 1 : 0);

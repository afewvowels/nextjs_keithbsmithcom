// Runs the baked brain in Node, using the same core.js as the page, exactly the way FrogAgent.cs runs an
// episode: 30 s, a decision every 2 steps from the eye picture (this frame and the last decision's, stacked)
// plus 3 numbers. Prints catches, flicks and reward a run for each lesson; compare with TensorBoard's
// Frog/Catches and Cumulative Reward for the same lesson.
// Usage: node games-src/frog/test.js public/games/frog/index.html [runs] [--ascii] [--sample] [--swap]
//   --sample  flick by sampling the flick probability (as in training) instead of flicking when it's over 1/2
//   --swap    stack the frames newest first (to check the order matters)
"use strict";
const fs = require("fs"), path = require("path");
const C = require(path.join(__dirname, "src/core.js"));
const { FROG } = C;

const args = process.argv.slice(2);
const flag = (f) => args.includes(f);
const pos = args.filter((a) => !a.startsWith("--"));
const html = fs.readFileSync(pos[0], "utf8");
const blob = (name) => Buffer.from(html.match(new RegExp(`const ${name} = "([A-Za-z0-9+/=]+)"`))[1], "base64");
const qb = blob("BRAIN_Q"), sb = blob("BRAIN_SCALES");
const q = new Int8Array(qb.buffer, qb.byteOffset, qb.length);
const scales = new Float32Array(sb.buffer.slice(sb.byteOffset, sb.byteOffset + sb.length));
const decide = C.makeBrain(C.dequantize(q, scales));
const runs = +(pos[1] || 12);
const N = FROG.view;

function ascii(img) {
  const ramp = " .:-=+*#%@";
  for (let v = 0; v < N; v += 2) {
    let s = "";
    for (let u = 0; u < N; u++) s += ramp[Math.min(9, Math.floor((1 - img[v * N + u]) * 10))];
    console.log(s);
  }
}

function episode(d, seed, rand) {
  const fr = C.makeFrog(seed);
  C.resetFrog(fr, d);
  let older = C.renderEye(fr), newer = older.slice();
  const vec = new Float32Array(3), out = {};
  let turn = 0, tilt = 0, flick = 0, first = true;
  for (let step = 0; step < FROG.maxStep; step++) {
    if (step % FROG.decisionPeriod === 0) {
      const now = C.renderEye(fr);
      if (first) { older = now; first = false; } else older = newer;   // the stack starts empty (zeros) in Unity; close enough
      newer = now;
      decide(flag("--swap") ? [newer, older] : [older, newer], C.frogVector(fr, vec), out);
      turn = out.turn; tilt = out.tilt;
      flick = flag("--sample") ? (rand() < out.flick ? 1 : 0) : (out.flick > 0.5 ? 1 : 0);
    }
    C.frogStep(fr, turn, tilt, flick);
  }
  return fr;
}

if (flag("--ascii")) {
  const fr = C.makeFrog(7); C.resetFrog(fr, 0.25);
  for (let i = 0; i < 40; i++) C.frogStep(fr, 0, 0, 0);
  console.log("frog's eye, Drift, 0.8 s in:"); ascii(C.renderEye(fr));
  const t0 = Date.now(); for (let i = 0; i < 50; i++) C.renderEye(fr);
  console.log(`render ${(Date.now() - t0) / 50} ms a frame`);
}

const rand = C.frogRng(99);
for (const [name, d] of C.LESSONS) {
  let c = 0, f = 0, r = 0;
  for (let i = 0; i < runs; i++) { const fr = episode(d, 1000 + i * 7919, rand); c += fr.catches; f += fr.flicks; r += fr.reward; }
  console.log(`${name.padEnd(6)} ${runs} runs: ${(c / runs).toFixed(1)} flies, ${(f / runs).toFixed(1)} flicks (${(100 * c / Math.max(1, f)).toFixed(0)}% hit), reward ${(r / runs).toFixed(2)} a run`);
}

// Drives the baked brain in Node, using the same core.js as the page.
//   1. One-minute runs on random loops of a lesson, exactly the way LineFollowerAgent.cs runs an
//      episode (start a little off the line, decisions every 2 steps, ends 25 cm off the line).
//   2. A minute on each preset shape, the way the page runs it (lost -> put back on the nearest tape).
// Usage: node games-src/line-follower/test.js public/games/line-follower/index.html [runs] [difficulty]
"use strict";
const fs = require("fs"), path = require("path");
const C = require(path.join(__dirname, "src/core.js"));
const { LF } = C;

const html = fs.readFileSync(process.argv[2], "utf8");
const blob = (name) => Buffer.from(html.match(new RegExp(`const ${name} = "([A-Za-z0-9+/=]+)"`))[1], "base64");
const qb = blob("BRAIN_Q"), sb = blob("BRAIN_SCALES");
const q = new Int8Array(qb.buffer, qb.byteOffset, qb.length);
const scales = new Float32Array(sb.buffer.slice(sb.byteOffset, sb.byteOffset + sb.length));
const decide = C.makeBrain(C.dequantize(q, scales));
const runs = +(process.argv[3] || 20), difficulty = +(process.argv[4] ?? 1);

const view = new Float32Array(LF.width * LF.height), act = [0, 0];

// 1. lesson runs
let metres = 0, lost = 0, minutes = 0;
for (let n = 0; n < runs; n++) {
  const rand = C.lfRng(4242 + n * 7919);
  const { stroke, settings: s } = C.generatedLoop(difficulty, rand);
  const floor = C.makeFloor([stroke], s.lineWidth);
  const dir = rand() < 0.5 ? 1 : -1;
  const i = Math.floor(rand() * stroke.n), j = (i + 1) % stroke.n;
  let tx = stroke.xs[j] - stroke.xs[i], ty = stroke.ys[j] - stroke.ys[i];
  const tl = Math.hypot(tx, ty); tx /= tl; ty /= tl;
  if (dir < 0) { tx = -tx; ty = -ty; }
  const side = (rand() * 2 - 1) * s.startJitter;
  const r = C.makeRover(stroke.xs[i] + ty * side, stroke.ys[i] - tx * side,
    C.lfWrap(Math.atan2(tx, ty) + (rand() * 2 - 1) * s.startAngle * Math.PI / 180));
  let near = C.nearestOn(stroke, r.x, r.y, i), hint = near.index, lastS = near.s, m = 0, step = 0;
  for (; step < 3000; step++) {
    if (step % LF.decisionPeriod === 0) decide(C.renderView(floor, r, view), [r.vl, r.vr], act);
    C.roverStep(r, act[0], act[1]);
    near = C.nearestOn(stroke, r.x, r.y, hint); hint = near.index;
    let ds = near.s - lastS;
    if (ds > stroke.length / 2) ds -= stroke.length;
    if (ds < -stroke.length / 2) ds += stroke.length;
    m += ds * dir; lastS = near.s;
    if (near.offset > LF.lostDistance) { lost++; break; }
  }
  metres += m; minutes += Math.min(step + 1, 3000) * LF.dt / 60;
}
console.log(`lesson ${difficulty}: ${runs} runs, ${(metres / runs).toFixed(1)} m a run, ${(metres / minutes).toFixed(1)} m/min, lost the line ${lost} times`);

// 2. shapes, one minute each, as the page runs them
for (const name of Object.keys(C.SHAPES)) {
  const stroke = C.SHAPES[name]();
  const floor = C.makeFloor([stroke], 0.05);
  const j = 1;
  const r = C.makeRover(stroke.xs[0], stroke.ys[0], Math.atan2(stroke.xs[j] - stroke.xs[0], stroke.ys[j] - stroke.ys[0]));
  let onTapeM = 0, losses = 0, off = 0, px = r.x, py = r.y;
  for (let step = 0; step < 3000; step++) {
    if (step % LF.decisionPeriod === 0) decide(C.renderView(floor, r, view), [r.vl, r.vr], act);
    C.roverStep(r, act[0], act[1]);
    const nt = C.nearestTape(floor, r.x, r.y);
    if (nt.offset <= LF.lostDistance) { onTapeM += Math.hypot(r.x - px, r.y - py); off = 0; }
    else if ((off += LF.dt) > 1) { // the page's rescue: back on the nearest tape, facing the way it was going
      losses++; off = 0;
      const p = C.rescuePose(floor, r);
      r.x = p.x; r.y = p.y; r.h = p.h; r.vl = r.vr = 0;
    }
    px = r.x; py = r.y;
  }
  console.log(`${name.padEnd(9)} ${stroke.length.toFixed(1).padStart(5)} m of tape: drove ${onTapeM.toFixed(1)} m on it in a minute, lost it ${losses} times`);
}

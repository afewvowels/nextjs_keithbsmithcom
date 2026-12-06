// Flies the baked brain through many one-minute courses in Node, using the same core.js as the page,
// exactly the way BiplaneAgent.cs runs an episode (decisions every 5 steps, same rewards).
// Usage: node games-src/biplane/test.js public/games/biplane/index.html [flights] [difficulty] [noise]
//   noise = 1 samples actions like Unity's default inference; 0 (default) uses the clean mean, as the page does.
"use strict";
const fs = require("fs"), path = require("path");
const B = require(path.join(__dirname, "src/core.js"));
const { v3, quat } = B;

const html = fs.readFileSync(process.argv[2], "utf8");
const meta = JSON.parse(html.match(/const META = (\{[^\n]*\});/)[1]);
const b64 = html.match(/const raw = bytes\("([A-Za-z0-9+/=]+)"\)/)[1];
const buf = Buffer.from(b64, "base64");
const decide = B.makeBrain(B.f16ToF32(new Uint16Array(buf.buffer, buf.byteOffset, buf.length / 2)), meta);
const flights = +(process.argv[3] || 200), difficulty = +(process.argv[4] ?? 1), noise = +(process.argv[5] || 0);

const DT = 0.02, DECISION = 5, MAX_STEP = 3000;
let rings = 0, missed = 0, timeouts = 0, crashes = 0, full = 0, reward = 0, steps = 0, speed = 0, offs = [];
for (let n = 0; n < flights; n++) {
  const rng = B.makeRng(9001 + n * 7919);
  const S = B.courseSettings(difficulty);
  const rot = quat.mul(
    quat.mul(quat.angleAxis(rng.range(0, 360), [0, 1, 0]), quat.angleAxis(-rng.range(-S.startPitchJitter, S.startPitchJitter), [1, 0, 0])),
    quat.angleAxis(rng.range(-S.startRollJitter, S.startRollJitter), [0, 0, 1]));
  const plane = B.makePlane([0, 100, 0], rot, B.FLIGHT.cruiseSpeed + rng.range(-S.startSpeedJitter, S.startSpeedJitter), 0.55);
  const course = B.makeCourse(difficulty, rng);
  B.startCourse(course, plane);
  const act = new Float32Array(3), last = [0, 0, 0];
  let dist = v3.len(v3.sub(course.rings[0].pos, plane.pos)), end = "time", step = 0;
  for (; step < MAX_STEP; step++) {
    if (step % DECISION === 0) {
      decide(B.observe(plane, course), act, noise ? rng.next : null);
      reward -= 0.003 * (Math.abs(act[0] - last[0]) + Math.abs(act[1] - last[1]) + Math.abs(act[2] - last[2]));
      last[0] = act[0]; last[1] = act[1]; last[2] = act[2];
    }
    B.flightStep(plane, act[0], act[1], act[2], DT);
    course.ringTime += DT;
    reward -= 0.0005;
    speed += plane.speed;
    const d = v3.len(v3.sub(course.rings[0].pos, plane.pos));
    reward += 0.5 * (dist - d) / course.rings[0].spacing;
    dist = d;
    if (plane.pos[1] < 1) { reward -= 1; end = "crash"; break; }
    const hit = B.checkRing(course, plane);
    if (hit && hit.pass) {
      const r = course.rings[0];
      reward += 1 + 0.5 * (1 - Math.min(hit.offset / r.radius, 1));
      offs.push(hit.offset / r.radius);
      B.advanceCourse(course);
      dist = v3.len(v3.sub(course.rings[0].pos, plane.pos));
    } else if (hit || course.ringTime > B.ringTimeout(course)) {
      reward -= 1; end = hit ? "missed" : "timeout"; break;
    }
  }
  steps += Math.min(step + 1, MAX_STEP);
  rings += course.passed;
  if (end === "time") full++; else if (end === "missed") missed++; else if (end === "timeout") timeouts++; else crashes++;
}
const minutes = steps * DT / 60;
offs.sort((a, b) => a - b);
const pct = (q) => offs[Math.floor(q * (offs.length - 1))];
const outside = offs.filter((o) => o > 1).length / offs.length;
console.log(`difficulty ${difficulty}${noise ? ", sampled" : ", mean"}: ${full}/${flights} full minutes; missed ${missed}, timeout ${timeouts}, crash ${crashes}; ` +
  `${(rings / minutes).toFixed(1)} rings/min, ${missed + timeouts + crashes ? (rings / (missed + timeouts + crashes)).toFixed(0) + " rings per miss" : "no misses"}; ` +
  `${(speed / steps).toFixed(1)} m/s; reward ${(reward / flights).toFixed(1)}/flight; ` +
  `offset median ${pct(0.5).toFixed(2)}, p90 ${pct(0.9).toFixed(2)} of radius, ${(outside * 100).toFixed(1)}% by a wing`);
process.exit(0);

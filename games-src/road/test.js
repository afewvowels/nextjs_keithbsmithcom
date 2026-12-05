// Drives the baked brain through many roads in Node, using the same core.js as the page.
// Usage: node games-src/road/test.js public/games/road/index.html [roads] [difficulty]
"use strict";
const fs = require("fs"), path = require("path");
const { R, makeCar, beginEpisode, observe, step, makeBrain, f16ToF32 } = require(path.join(__dirname, "src/core.js"));

const html = fs.readFileSync(process.argv[2], "utf8");
const meta = JSON.parse(html.match(/const META = (\{[^\n]*\});/)[1]);
const b64 = html.match(/const raw = bytes\("([A-Za-z0-9+/=]+)"\)/)[1];
const buf = Buffer.from(b64, "base64");
const decide = makeBrain(f16ToF32(new Uint16Array(buf.buffer, buf.byteOffset, buf.length / 2)), meta);
const roads = +(process.argv[3] || 200), difficulty = +(process.argv[4] ?? 1);

let seed = 12345;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const car = makeCar(), obs = new Float32Array(R.ObservationSize), act = new Float32Array(2);
let finished = 0, offRoad = 0, stuck = 0, timeout = 0, time = 0, metres = 0;
for (let n = 0; n < roads; n++) {
  beginEpisode(car, rnd, difficulty);
  for (;;) {
    if (car.steps % R.DecisionPeriod === 0) decide(observe(car, obs), act);
    if (step(car, act[0], act[1])) break;
  }
  if (car.finished) { finished++; time += car.steps * R.Dt; metres += car.road.finish; }
  else if (car.offRoad) offRoad++; else if (car.stuck) stuck++; else timeout++;
}
console.log(`difficulty ${difficulty}: finished ${finished}/${roads}, off road ${offRoad}, stuck ${stuck}, timeout ${timeout}` +
  (finished ? `; ${(time / finished).toFixed(1)} s and ${(metres / time).toFixed(1)} m/s on average` : ""));
process.exit(finished === roads ? 0 : 1);

// Drives the baked brains through many lots in Node, using the same core.js as the page.
// Usage: node games-src/parking-lot/test.js public/games/parking-lot/index.html [lots] [difficulty] [noise]
//   noise 1 = actions drawn around the mean with the policy's own spread (as in training); 0 = the mean.
"use strict";
const fs = require("fs"), path = require("path");
const { P, makeCar, beginEpisode, observe, step, makeBrain } = require(path.join(__dirname, "src/core.js"));

const html = fs.readFileSync(process.argv[2], "utf8");
const BRAINS = JSON.parse(html.match(/const BRAINS = (\{[^\n]*\});/)[1]);
const lots = +(process.argv[3] || 300), difficulty = +(process.argv[4] ?? 1), noise = +(process.argv[5] ?? 1);
const buf = (s) => Buffer.from(s, "base64");
const f32 = (s) => { const b = buf(s); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
const i8 = (s) => { const b = buf(s); return new Int8Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };

let fail = false;
for (const [name, B] of Object.entries(BRAINS)) {
  const decide = makeBrain(i8(B.q), f32(B.s), f32(B.b), B.meta);
  let seed = 12345;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const car = makeCar(), obs = new Float32Array(P.ObservationSize), act = new Float32Array(2);
  const out = {}; let time = 0, parks = 0, bumps = 0, launched = 0;
  const reckless = name === "maniac";
  for (let n = 0; n < lots; n++) {
    beginEpisode(car, rnd, difficulty, reckless);
    for (;;) {
      if ((car.steps) % P.DecisionPeriod === 0) decide(observe(car, obs), act, noise, rnd);
      if (step(car, act[0], act[1], rnd)) break;
    }
    out[car.outcome] = (out[car.outcome] || 0) + 1;
    bumps += car.bumps; launched += car.launched;
    if (car.outcome === "Clean park") { parks++; time += car.steps * P.Dt; }
  }
  const pct = (k) => `${k} ${Math.round(100 * (out[k] || 0) / lots)}%`;
  console.log(`${name.padEnd(8)} difficulty ${difficulty}, noise ${noise}: ` +
    ["Clean park", "Partial park", "Crash", "Stuck", "Timeout"].filter((k) => out[k]).map(pct).join(", ") +
    `; ${(time / Math.max(1, parks)).toFixed(1)} s a park, ${(bumps / lots).toFixed(2)} bumps` + (reckless ? `, ${(launched / lots).toFixed(1)} cars launched` : "") + " per lot");
  if (name === "careful" && (out["Clean park"] || 0) / lots < 0.9) fail = true;
}
process.exit(fail ? 1 : 0);

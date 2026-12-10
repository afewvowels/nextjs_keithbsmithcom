// Checks the baked brains in Node, with the same core.js as the page.
//  1. fixture.json: painting states with the choices the trained networks make (float32 numpy references, with
//     the same int8 / float16 weights as the page): `states` for torch-02 and painter-05 on the 2-pixel grid,
//     `states3` for torch-03 on the 1-pixel grid. core.js has to make the same choices.
//  2. Paints scenes with each brain at several stroke budgets, reports scores and time per stroke.
// Usage: node games-src/painter/test.js public/games/painter [scenes per lesson]
"use strict";
const fs = require("fs"), path = require("path");
const C = require(path.join(__dirname, "src/core.js"));

const dir = process.argv[2];
const html = fs.readFileSync(path.join(dir, "index.html"), "utf8");
const BRAINS = JSON.parse(html.match(/const BRAINS = (\{.*?\});\n/s)[1]);
const load = (b) => { const f = fs.readFileSync(path.join(dir, b.file)); return C.unpackBrain(f.buffer.slice(f.byteOffset, f.byteOffset + f.length), b); };
const brains = {};
for (const k of Object.keys(BRAINS)) brains[k] = load(BRAINS[k]);
const n = +(process.argv[3] || 10);
let fail = 0;
const check = (ok, msg) => { console.log((ok ? "ok   " : "FAIL ") + msg); if (!ok) fail++; };

// 1. same choices as the reference networks
const fx = JSON.parse(fs.readFileSync(path.join(__dirname, "fixture.json"), "utf8"));
for (const [kind, states] of [["torch", fx.states], ["unity", fx.states], ["torch3", fx.states3]]) {
  const br = brains[kind];
  C.setGrid(br.cell);
  let same = 0;
  for (const s of states) {
    const t = new Int8Array(Buffer.from(s.target, "base64")), cv = new Int8Array(Buffer.from(s.canvas, "base64"));
    const tr = br.trunk(C.picture(cv, t));
    const a = br.act(tr, C.vector(cv, t, s.left, s.budget, s.c, s.painting, s.brush), C.actionMask(cv, t, s.painting, s.brush));
    if (a.every((v, i) => v === s[kind][i])) same++;
  }
  check(same / states.length >= 0.97, `${kind}: the same choices as the reference network in ${same}/${states.length} states`);
}

// 2. paintings: top choices except where they'd loop (Painting.stroke)
const BUDGETS = [4, 8, 16, 32];
const res = {}, repeats = {};
for (const [lesson, c] of [["Peaks", 0.5], ["Village", 1]]) {
  for (const kind of Object.keys(brains)) {
    const br = brains[kind], rng = C.mulberry32(17), sums = BUDGETS.map(() => 0);
    let ms = 0, strokes = 0;
    repeats[kind] = repeats[kind] || 0;
    for (let i = 0; i < n; i++) {
      const target = C.render(C.scene(c, rng));
      BUDGETS.forEach((b, j) => {
        const p = new C.Painting(target, c, b, br.cell), t0 = Date.now(), dice = C.mulberry32(i * 31 + j);
        while (!p.done) {
          const before = p.seen.size;
          p.stroke(br, dice);
          if (p.seen.size === before) repeats[kind]++;
        }
        ms += Date.now() - t0; strokes += b;
        sums[j] += p.score;
      });
    }
    res[lesson + kind] = sums.map((s) => s / n);
    console.log(`${lesson.padEnd(8)} ${kind.padEnd(7)} ` + BUDGETS.map((b, j) => `${b}: ${(sums[j] / n).toFixed(3)}`).join("  ") +
      `   (${(ms / strokes).toFixed(1)} ms a stroke)`);
  }
}
// In the Python twin (40 scenes, top choice): torch-02 Village 0.645 / 0.828 / 0.903 / 0.915, painter-05 0.646 / 0.778 / 0.824 / 0.827
check(res.Villagetorch[2] > 0.86, `torch-02 paints Village scenes well at 16 strokes (${res.Villagetorch[2].toFixed(3)})`);
check(res.Villageunity[2] > 0.78, `painter-05 paints Village scenes well at 16 strokes (${res.Villageunity[2].toFixed(3)})`);
check(res.Villagetorch3[2] > 0.88, `torch-03 paints Village scenes well at 16 strokes (${res.Villagetorch3[2].toFixed(3)})`);
check(res.Villagetorch[3] > res.Villageunity[3], "torch-02 beats painter-05 at 32 strokes");
check(res.Villagetorch3[3] > res.Villagetorch[3], "torch-03 beats torch-02 at 32 strokes");
// a top choice that would bring the canvas back to an earlier one loops forever; stroke() rolls from the odds instead
// (it can still happen now and then when every roll leads back, e.g. a simple scene with nothing new left to try)
const total = 2 * n * BUDGETS.reduce((a, b) => a + b, 0), rep = Object.values(repeats).reduce((a, b) => a + b, 0);
check(rep < 0.01 * total * Object.keys(brains).length,
  `paintings don't go round in circles (${Object.entries(repeats).map(([k, v]) => `${k} ${v}`).join(", ")} of ${total} strokes each back to an earlier canvas)`);
console.log(fail ? `${fail} FAILED` : "all passed");
process.exit(fail ? 1 : 0);

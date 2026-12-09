// Checks the baked brains in Node, with the same core.js as the page.
//  1. fixture.json: painting states with the choices the trained networks make (float32 numpy references of
//     both, with the same int8 / float16 weights as the page); core.js has to make the same choices.
//  2. Paints scenes with both brains at several stroke budgets, reports scores and time per stroke.
// Usage: node games-src/painter/test.js public/games/painter [scenes per lesson]
"use strict";
const fs = require("fs"), path = require("path");
const C = require(path.join(__dirname, "src/core.js"));

const dir = process.argv[2];
const html = fs.readFileSync(path.join(dir, "index.html"), "utf8");
const BRAINS = JSON.parse(html.match(/const BRAINS = (\{.*?\});\n/s)[1]);
const load = (b) => { const f = fs.readFileSync(path.join(dir, b.file)); return C.unpackBrain(f.buffer.slice(f.byteOffset, f.byteOffset + f.length), b); };
const brains = { torch: load(BRAINS.torch), unity: load(BRAINS.unity) };
const n = +(process.argv[3] || 10);
let fail = 0;
const check = (ok, msg) => { console.log((ok ? "ok   " : "FAIL ") + msg); if (!ok) fail++; };

// 1. same choices as the reference networks
const fx = JSON.parse(fs.readFileSync(path.join(__dirname, "fixture.json"), "utf8"));
for (const kind of ["torch", "unity"]) {
  let same = 0;
  for (const s of fx.states) {
    const t = new Int8Array(Buffer.from(s.target, "base64")), cv = new Int8Array(Buffer.from(s.canvas, "base64"));
    const br = brains[kind];
    const tr = br.trunk(C.picture(cv, t));
    const a = br.act(tr, C.vector(cv, t, s.left, s.budget, s.c, s.painting, s.brush), C.actionMask(cv, t, s.painting, s.brush));
    if (a.every((v, i) => v === s[kind][i])) same++;
  }
  check(same / fx.states.length >= 0.97, `${kind}: the same choices as the reference network in ${same}/${fx.states.length} states`);
}

// 2. paintings
const BUDGETS = [4, 8, 16, 32];
const res = {}, repeats = { torch: 0, unity: 0 };
for (const [lesson, c] of [["Peaks", 0.5], ["Village", 1]]) {
  for (const kind of ["torch", "unity"]) {
    const rng = C.mulberry32(17), sums = BUDGETS.map(() => 0);
    let ms = 0, strokes = 0;
    for (let i = 0; i < n; i++) {
      const target = C.render(C.scene(c, rng));
      BUDGETS.forEach((b, j) => {
        const p = new C.Painting(target, c, b), t0 = Date.now(), dice = C.mulberry32(i * 31 + j);
        while (!p.done) {
          const n = p.seen.size;
          p.stroke(brains[kind], dice);
          if (p.seen.size === n) repeats[kind]++;
        }
        ms += Date.now() - t0; strokes += b;
        sums[j] += p.score;
      });
    }
    res[lesson + kind] = sums.map((s) => s / n);
    console.log(`${lesson.padEnd(8)} ${kind.padEnd(6)} ` + BUDGETS.map((b, j) => `${b}: ${(sums[j] / n).toFixed(3)}`).join("  ") +
      `   (${(ms / strokes).toFixed(1)} ms a stroke)`);
  }
}
// Top choices except where they'd loop. In the Python twin (40 scenes): torch-02 Village 0.645 / 0.828 / 0.903 / 0.915, painter-05 0.646 / 0.778 / 0.824 / 0.827
check(res.Villagetorch[2] > 0.86, `torch-02 paints Village scenes well at 16 strokes (${res.Villagetorch[2].toFixed(3)})`);
check(res.Villageunity[2] > 0.78, `painter-05 paints Village scenes well at 16 strokes (${res.Villageunity[2].toFixed(3)})`);
check(res.Villagetorch[3] > res.Villageunity[3], "torch-02 beats painter-05 at 32 strokes");
// a top choice that would bring the canvas back to an earlier one loops forever; stroke() rolls from the odds instead
// (it can still happen now and then when every roll leads back, e.g. a simple scene with nothing new left to try)
const total = 2 * n * BUDGETS.reduce((a, b) => a + b, 0);
check(repeats.torch + repeats.unity < 0.01 * total, `paintings don't go round in circles (${repeats.torch} + ${repeats.unity} of ${total} strokes back to an earlier canvas)`);
console.log(fail ? `${fail} FAILED` : "all passed");
process.exit(fail ? 1 : 0);

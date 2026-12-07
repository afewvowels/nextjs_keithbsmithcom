// Runs the baked brains in Node with the same core.js as the page, works out every snapshot's scores exactly
// (Bob over all 256 messages and keys; Eve the same way, or for a held-key Eve over every message, key and last
// message on a reused key) and checks them against the trainer's, which the page shows "on paper".
// float16 weights can flip the odd near-zero lamp, so it allows a small difference.
// Usage: node games-src/cipher/test.js public/games/cipher/index.html
"use strict";
const fs = require("fs"), path = require("path");
const M = require(path.join(__dirname, "src/core.js"));
const html = fs.readFileSync(process.argv[2], "utf8");
const DATA = JSON.parse(html.match(/const DATA = (\{.*?\});\n/s)[1]);
const TOL = 0.02;
let ok = true;
for (const [mode, run] of Object.entries(DATA)) {
  console.log(`\n${run.run} (${mode} key, kept ${run.key_hold} round${run.key_hold > 1 ? "s" : ""})`);
  for (const s of run.snapshots) {
    const buf = Buffer.from(s.w, "base64");
    const t = M.makeTrio(M.f16ToF32(new Uint16Array(buf.buffer, buf.byteOffset, buf.length / 2)), s.eve_in);
    const got = M.exactScores(t);
    const parts = [];
    for (const [k, v] of Object.entries(got)) {
      const want = s[k], bad = Math.abs(v - want) > TOL;
      if (bad) ok = false;
      parts.push(`${k} ${(v * 100).toFixed(1)}%${bad ? ` (trainer: ${(want * 100).toFixed(1)}%) !!` : ""}`);
    }
    console.log(`  step ${String(s.step).padStart(6)}  ${parts.join("  ")}`);
  }
}
// the round's arithmetic: Eve's autopilot-style crack of a one-time pad, as a sanity check of the bit helpers
const pad = (m, k) => m ^ k;
for (let k = 0; k < 16; k++) for (let m = 0; m < 16; m++) {
  const c = pad(m, k), lastM = (m * 7 + 3) & 15, lastC = pad(lastM, k);
  if ((c ^ lastC ^ lastM) !== m) ok = false;
}
if (M.bitsRight(0b1010, 0b1010) !== 4 || M.bitsRight(0b1010, 0b0101) !== 0 || M.bitsRight(0, 0b0110) !== 2) ok = false;
console.log(ok ? "\nOK" : "\nFAILED");
process.exit(ok ? 0 : 1);

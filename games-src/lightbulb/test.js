// Runs the baked brains in Node with the same core.js as the page: the language each stage speaks,
// worked out exactly, and 3000 sampled rounds per stage (the way Unity's default inference plays).
// Usage: node games-src/lightbulb/test.js public/games/lightbulb/index.html
"use strict";
const fs = require("fs"), path = require("path");
const M = require(path.join(__dirname, "src/core.js"));
const html = fs.readFileSync(process.argv[2], "utf8");
const pat = (p) => [0, 1, 2].map((t) => ((p >> t) & 1 ? "●" : "○")).join("");
let ok = true;
for (const key of ["FLUENT", "LEARNING", "MUMBLING"]) {
  const b64 = html.match(new RegExp(`data: "([A-Za-z0-9+/=]+)"`, "g"))[["FLUENT", "LEARNING", "MUMBLING"].indexOf(key)].slice(7, -1);
  const buf = Buffer.from(b64, "base64");
  const pair = M.makePair(M.f16ToF32(new Uint16Array(buf.buffer, buf.byteOffset, buf.length / 2)));
  const L = M.language(pair), r = M.mulberry32(7);
  let hits = 0;
  for (let i = 0; i < 3000; i++) if (M.playRound(pair, r).hit) hits++;
  console.log(`\n${key}: ${(L.hit * 100).toFixed(2)}% on paper, ${(hits / 30).toFixed(1)}% in 3000 sampled rounds`);
  L.says.forEach((row, k) => console.log(`  ${M.ITEM_NAMES[k].padEnd(14)} ${row.map((p) => p.toFixed(2)).join(" ")}`));
  L.hears.forEach((d, p) => console.log(`  ${pat(p)}  ${d.map((v, k) => `${M.ITEM_NAMES[k]} ${v.toFixed(2)}`).join("  ")}`));
  if (Math.abs(hits / 3000 - L.hit) > 0.04) { ok = false; console.log("  !! sampled and exact rates disagree"); }
}
console.log(ok ? "\nOK" : "\nFAILED");
process.exit(ok ? 0 : 1);

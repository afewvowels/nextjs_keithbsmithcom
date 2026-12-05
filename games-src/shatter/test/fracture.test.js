// Fracture engine checks: every piece closed and consistently wound, volumes add up.
// Run after build.py:  node games-src/shatter/test/fracture.test.js
"use strict";
const F = require("../src/fracture.js");
const fs = require("fs");
const path = require("path");

let seed = 12345;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);

function closedness(m) {
  const D = new Map(); let bad = 0;
  const T = m.t;
  for (let k = 0; k < T.length; k += 4) for (let q = 0; q < 3; q++) {
    const a = T[k + q], b = T[k + (q + 1) % 3], key = a + "," + b;
    D.set(key, (D.get(key) || 0) + 1);
  }
  for (const [key, c] of D) { const [a, b] = key.split(","); if (c !== 1 || D.get(b + "," + a) !== 1) bad++; }
  return bad;
}
function seedsIn(mesh, n) {
  const { lo, hi } = F.bounds(mesh), s = [];
  let tries = 0;
  while (s.length < n && tries++ < 5000) {
    const p = [lo[0] + rnd() * (hi[0] - lo[0]), lo[1] + rnd() * (hi[1] - lo[1]), lo[2] + rnd() * (hi[2] - lo[2])];
    if (F.inside(mesh, p)) s.push(p);
  }
  return s;
}

// The watertight enemy, as build.py inlined it into the page.
const page = fs.readFileSync(path.join(__dirname, "../../../public/games/shatter/index.html"), "utf8");
const shells = JSON.parse(page.match(/const ENEMY = (\[.*?\]);/)[1]).map((s) => {
  const m = { p: s.v, t: [] };
  for (let k = 0; k < s.t.length; k += 3) m.t.push(s.t[k], s.t[k + 1], s.t[k + 2], 0);
  return m;
});
const enemy = shells[0];                      // the head; the eyes are their own solids

let fails = 0, runs = 0, worstRel = 0, maxMs = 0, totalPieces = 0, badEdges = 0;
const check = (name, mesh, nSeeds) => {
  const V0 = F.volume(mesh);
  if (closedness(mesh)) { console.log(name, "input not closed"); fails++; return; }
  const seeds = seedsIn(mesh, nSeeds);
  const t0 = performance.now();
  const pieces = F.voronoi(mesh, seeds);
  const ms = performance.now() - t0; maxMs = Math.max(maxMs, ms);
  let V = 0, bad = 0;
  for (const p of pieces) { const b = closedness(p); bad += b; V += F.volume(p); if (F.volume(p) <= 0) bad++; }
  const rel = Math.abs(V - V0) / V0; worstRel = Math.max(worstRel, rel);
  runs++; totalPieces += pieces.length; badEdges += bad;
  if (bad || rel > 1e-6) { fails++; console.log(name, "seeds", seeds.length, "pieces", pieces.length, "bad", bad, "rel", rel.toExponential(2)); }
};

for (let r = 0; r < 10; r++) shells.slice(1).forEach((eye, i) => check("eye" + i + "#" + r, eye, 2 + Math.floor(rnd() * 5)));
for (let r = 0; r < 40; r++) check("enemy#" + r, enemy, 6 + Math.floor(rnd() * 40));
for (let r = 0; r < 200; r++) {
  const faces = 5 + Math.floor(rnd() * 28);
  const poly = F.polyhedron(faces, rnd);
  check("poly" + faces + "#" + r, poly, 4 + Math.floor(rnd() * 40));
}
// a piece fractured again (re-shatter a shard)
for (let r = 0; r < 20; r++) {
  const pieces = F.voronoi(enemy, seedsIn(enemy, 8));
  const big = pieces.sort((a, b) => F.volume(b) - F.volume(a))[0];
  check("reshatter#" + r, big, 10);
}
console.log(`runs ${runs}, pieces ${totalPieces}, failing runs ${fails}, bad edges ${badEdges}, worst volume error ${worstRel.toExponential(2)}, slowest ${maxMs.toFixed(1)} ms`);
process.exit(fails ? 1 : 0);

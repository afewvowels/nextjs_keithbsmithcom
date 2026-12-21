// Checks core.js against game.py decision by decision (run it through parity.py): load Python's state, look,
// play the same 5 physics steps with the same actions, compare with where Python got to; and the brain's
// choices (float32 here) with numpy's.
// Usage: node parity.js <core.js> <parity.json> [brain float32 .bin: weights, then biases]
"use strict";
const fs = require("fs");
const S = require(process.argv[2]);
const data = JSON.parse(fs.readFileSync(process.argv[3], "utf8"));
const brain = process.argv[4] ? (() => {
  const f = new Float32Array(fs.readFileSync(process.argv[4]).buffer.slice(0));
  const nb = 4 * 64 + 2 * 256 + S.BRANCHES.reduce((a, b) => a + b, 0);
  return S.makeBrain(f.subarray(0, f.length - nb), f.subarray(f.length - nb));
})() : null;
function load(w, p) {
  w.agents.forEach((a, i) => { a.x = p.ax[i]; a.y = p.ay[i]; a.h = p.ah[i]; a.vx = p.avx[i]; a.vy = p.avy[i]; a.cool = p.acool[i]; a.sprint = p.asprint[i]; a.sprintCd = p.acd[i]; });
  [w.ball.x, w.ball.y, w.ball.z, w.ball.vx, w.ball.vy, w.ball.vz] = p.ball;
  w.steps = p.steps; w.idle = p.idle; w.rng = p.rng;
  const t = p.ist;
  [w.last, w.ghost, w.tstep, w.near, w.ttype, w.tball, w.shot, w.ctl, w.recv, w.recvStep, w.kpass] = t;
  w.tStep = [t[11], t[12]]; w.tType = [t[13], t[14]]; w.tKpass = [t[15], t[16]]; w.stealStep = t[17];
  [w.ghostT, w.pfx, w.pfy] = p.fst;
}
const FR = S.FRAME;
let n = 0, obsBad = 0, stateBad = 0, endBad = 0, worstObs = 0, brainAgree = 0, players = 0, apAgree = [0, 0, 0], notes = [];
let kicks = 0, goals = 0;
for (const g of data) {
  const w = new S.SoccerWorld(g.seed, g.k), np = 2 * g.k, f = new Float32Array(FR);
  for (const [d, r] of g.recs.entries()) {
    load(w, r.pre);
    let eo = 0;
    for (let i = 0; i < np; i++) {
      w.observe(i, f);
      for (let c = 0; c < FR; c++) eo = Math.max(eo, Math.abs(f[c] - r.obs[i][FR + c]));
      if (brain) {
        const ob = Float32Array.from(r.obs[i]);
        if (brain(ob, null).every((v, b) => v === r.brain[i][b])) brainAgree++;
      }
    }
    worstObs = Math.max(worstObs, eo);
    if (eo > 1e-5) { obsBad++; if (notes.length < 6) notes.push(`k${g.k}/${g.seed} d${d}: observation off by ${eo}`); }
    for (const lv of [0, 1, 2]) { const ap = w.autopilotAll(lv); for (let i = 0; i < np; i++) if (ap[i].every((v, b) => v === r.ap[lv][i][b])) apAgree[lv]++; }
    players += np; n++;
    r.act.forEach((a, i) => w.setAction(i, ...a));
    const k0 = w.stats.kicks;
    let ended = -2;
    for (let s = 0; s < 5; s++) { const sc = w.step(); if (sc >= 0) { ended = sc; break; } if (w.timeUp()) { ended = -1; break; } }
    kicks += w.stats.kicks - k0;
    const code = ended === 0 ? 1 : ended === 1 ? 2 : ended === -1 ? 3 : 0;
    if (code === 1 || code === 2) goals++;
    if (code !== r.code) { endBad++; if (notes.length < 6) notes.push(`k${g.k}/${g.seed} d${d}: ended ${code}, Python ${r.code}`); continue; }
    const want = r.done ? r.term_ball : r.ball;
    let se = Math.max(...[w.ball.x, w.ball.y, w.ball.z, w.ball.vx, w.ball.vy, w.ball.vz].map((v, c) => Math.abs(v - want[c])));
    if (!r.done) for (let i = 0; i < np; i++) se = Math.max(se, Math.abs(w.agents[i].x - r.ax[i]), Math.abs(w.agents[i].y - r.ay[i]), Math.abs(w.agents[i].h - r.ah[i]));
    if (se > 1e-6) { stateBad++; if (notes.length < 6) notes.push(`k${g.k}/${g.seed} d${d}: state off by ${se.toFixed(4)}`); }
  }
}
const pc = (a, b) => (100 * a / b).toFixed(2) + "%";
console.log(`${n} decisions (${goals} goals, ${kicks} kicks): observations match ${pc(n - obsBad, n)} (worst ${worstObs.toExponential(1)}), ` +
            `next state matches ${pc(n - stateBad - endBad, n)}, game ends match ${pc(n - endBad, n)}`);
console.log(`scripted easy/medium/hard choose the same in ${apAgree.map((a) => pc(a, players)).join(" / ")} of ${players} player-decisions`);
if (brain) console.log(`brain (JS, float32) makes the same five choices as numpy in ${pc(brainAgree, players)}`);
for (const s of notes) console.log("  " + s);
const ok = obsBad === 0 && stateBad + endBad <= n * 0.001 && apAgree.every((a) => a === players) && (!brain || brainAgree >= players * 0.995);
console.log(ok ? "parity ok" : "PARITY FAILED");
process.exit(ok ? 0 : 1);

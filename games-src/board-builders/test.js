// Checks the page's copy of the game and the pair against the Python that trained them.
// Usage: node games-src/board-builders/test.js public/games/board-builders/index.html
// fixture.json (beside this file) is from python_board_builders: tools/export_fixture.py runs/bb-05/latest.pt
"use strict";
const fs = require("fs"), path = require("path");
const B = require(path.join(__dirname, "src/core.js"));

const html = fs.readFileSync(process.argv[2], "utf8");
const grab = (k) => html.match(new RegExp(`const ${k} = "([^"]*)"`))[1];
const atob = (b) => Buffer.from(b, "base64").toString("binary");
const fixture = JSON.parse(fs.readFileSync(path.join(__dirname, "fixture.json"), "utf8"));
let fail = 0;
const check = (ok, msg) => { console.log((ok ? "ok   " : "FAIL ") + msg); if (!ok) fail++; };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const half = B.makePair(B.decodeHalf(grab("BRAIN"), atob));
const f32path = path.join(__dirname, "brain-f32.bin");
const full = fs.existsSync(f32path)
  ? B.makePair(new Float32Array(fs.readFileSync(f32path).buffer.slice(0))) : null;
console.log(`${fixture.rounds.length} rounds from ${fixture.checkpoint} (update ${fixture.update}, stage ${fixture.stage}); ` +
  `page brain: ${grab("BRAIN_LABEL")}`);

// 1. The rules: scores and the best possible build match exactly
let scoreOk = 0, optOk = 0;
for (const r of fixture.rounds) {
  if (Math.abs(B.score(r.puzzle, r.assignment) - r.score) < 1e-9) scoreOk++;
  if (Math.abs(B.optimal(r.puzzle).score - r.optimal.score) < 1e-9) optOk++;
}
check(scoreOk === fixture.rounds.length, `scores match the Python (${scoreOk}/${fixture.rounds.length})`);
check(optOk === fixture.rounds.length, `best possible builds match (${optOk}/${fixture.rounds.length})`);

// 2. Observations and raw outputs, number by number, for the detailed rounds
const pair = full || half;
let worstObs = 0, worstLogit = 0;
for (const r of fixture.rounds.filter((x) => x.detail)) {
  for (const d of r.detail) {
    const msgs = r.messages.slice(0, d.turn);
    const ob = B.builderObs(r.puzzle, msgs, d.turn), op = B.partsObs(r.puzzle, msgs, d.turn, null);
    d.builder_obs.forEach((v, i) => { worstObs = Math.max(worstObs, Math.abs(v - ob[i])); });
    d.parts_obs.forEach((v, i) => { worstObs = Math.max(worstObs, Math.abs(v - op[i])); });
    const lb = pair.builderTalk(r.puzzle, msgs, d.turn).flat(), lp = pair.partsTalk(r.puzzle, msgs, d.turn).flat();
    d.builder_msg_logits.flat().forEach((v, i) => { worstLogit = Math.max(worstLogit, Math.abs(v - lb[i])); });
    d.parts_msg_logits.flat().forEach((v, i) => { worstLogit = Math.max(worstLogit, Math.abs(v - lp[i])); });
  }
}
check(worstObs < 1e-5, `observations match (largest difference ${worstObs.toExponential(1)})`);
check(worstLogit < (full ? 1e-3 : 0.05), `message logits match with the ${full ? "float32" : "float16"} brain ` +
  `(largest difference ${worstLogit.toExponential(1)})`);

// 3. Whole rounds: every message, the order, the picks and the score
function compare(p, name, need) {
  let rounds = 0, msgs = 0, msgsTotal = 0, reward = 0;
  for (const r of fixture.rounds) {
    const g = B.playRound(p, r.puzzle, null);
    const ok = same(g.messages, r.messages) && same(g.order, r.order) && same(g.assignment, r.assignment);
    if (ok) rounds++;
    g.messages.forEach((m, t) => m.forEach((tok, k) => { msgsTotal++; if (tok === r.messages[t][k]) msgs++; }));
    reward += g.build.score / r.optimal.score;
  }
  const n = fixture.rounds.length;
  check(rounds >= need * n, `${name}: ${rounds}/${n} whole rounds play exactly as in Python ` +
    `(tokens ${(100 * msgs / msgsTotal).toFixed(1)}% the same; mean reward ${(reward / n).toFixed(3)}, Python ${fixture.mean_reward.toFixed(3)})`);
}
if (full) compare(full, "float32", 1.0);
compare(half, "float16 (the page's)", 0.9);

// 4. Scrambled messages hurt, and the page's own puzzles are played as well as the Python's
const rnd = B.mulberry32(7);
let mine = 0, scrambled = 0;
const N = 150;
for (let i = 0; i < N; i++) {
  const { puzzle, best } = B.generate(rnd);
  mine += B.playRound(half, puzzle, null).build.score / best.score;
  scrambled += B.playRound(half, puzzle, () => Math.floor(rnd() * B.CFG.vocab)).build.score / best.score;
}
check(mine / N > 0.7, `on the page's own puzzles: ${(100 * mine / N).toFixed(0)}% of the best build on average`);
check(mine / N - scrambled / N > 0.05, `scrambling their messages costs ${(100 * (mine - scrambled) / N).toFixed(0)} points`);

console.log(fail ? `${fail} FAILED` : "all passed");
process.exit(fail ? 1 : 0);

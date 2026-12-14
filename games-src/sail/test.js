// Sails the page's own skippers with the page's own physics, to check the copy works:
// node games-src/sail/test.js public/games/sail
// Each champion races 12 courses (wind, waves and gusts from the page's seeded weather, a mark 60 m
// away in a random direction, then another, for 3 minutes), the same way the page does: it decides
// 10 times a second and holds its controls in between. The newest generation must beat the first.
const path = require("path");
const fs = require("fs");
const dir = process.argv[2] || "public/games/sail";
const S = require(path.resolve(dir, "sailcore.js"));
const champs = JSON.parse(fs.readFileSync(path.join(dir, "champions.json"), "utf8")).champions;
if (!champs.length) throw new Error("champions.json has no skippers");

function race(net, k) {
  const r = S.rng(1000 + k);
  const env = S.makeEnv(4242 + k);
  Object.assign(env, { speed: 3 + 8 * r(), from: 360 * r(), shift: 40 * r(), gust: 0.3 * r(), waves: 1.5 * r() ** 0.6 });
  S.envDirs(env);
  const P = S.boatParams({ sail: 7, length: 4.2, board: 1, beam: 1.6 });
  const b = S.newBoat(env.dirTo + Math.PI / 2);
  const brain = S.makeNet(net);
  const place = () => { const a = 2 * Math.PI * r(); return { x: b.x + 60 * Math.cos(a), y: b.y + 60 * Math.sin(a) }; };
  let mark = place(), marks = 0, ctl = { rud: 0, sheet: 0.45, board: 1, crew: 0 };
  for (let i = 0; i < 180 / S.DT; i++) {
    if (i % S.DECIDE === 0) ctl = S.actToCtl(brain(S.observe(b, mark)));
    S.step(b, ctl, P, env, S.DT);
    if (!Number.isFinite(b.x + b.y + b.u + b.phi)) throw new Error("the boat left the world (NaN)");
    if (Math.hypot(mark.x - b.x, mark.y - b.y) < 8) { marks++; mark = place(); }
  }
  return { marks, caps: b.caps };
}

const results = champs.map((c) => {
  const runs = Array.from({ length: 12 }, (_, k) => race(c.net, k));
  const marks = runs.reduce((s, x) => s + x.marks, 0) / runs.length, caps = runs.reduce((s, x) => s + x.caps, 0);
  console.log(`gen ${String(c.generation).padStart(5)}: ${marks.toFixed(2)} marks per race, ${caps} capsizes in 12 races`);
  return marks;
});
const first = results[0], last = results[results.length - 1];
if (!(last > first + 1)) throw new Error(`the newest skipper (${last.toFixed(2)} marks) should clearly beat the first (${first.toFixed(2)})`);
console.log("ok: the newest skipper sails rings round the first");

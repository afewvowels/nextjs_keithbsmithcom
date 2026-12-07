// Runs the baked brain in Node with the same core.js as the page, spelling the training lessons' kind of
// stream (random letters slowly, then words at 1 s a letter, then with J/Z/doubles at 0.75 s), and scores it
// the way FingerspellAgent's reward does, next to the "perfect signer" (the agent's Heuristic).
// Usage: node games-src/fingerspell/test.js public/games/fingerspell/index.html [episodes]
"use strict";
const fs = require("fs"), path = require("path");
const F = require(path.join(__dirname, "src/core.js"));

const html = fs.readFileSync(process.argv[2], "utf8");
const grab = (name) => Buffer.from(html.match(new RegExp(`const ${name} = "([A-Za-z0-9+/=]+)"`))[1], "base64");
const norm = grab("NORM"), brain = grab("BRAIN");
const weights = new Float32Array(norm.length / 4 + brain.length / 2);
weights.set(new Float32Array(norm.buffer, norm.byteOffset, norm.length / 4));
weights.set(F.f16ToF32(new Uint16Array(brain.buffer, brain.byteOffset, brain.length / 2)), norm.length / 4);
const decide = F.makeBrain(weights);
const shapes = F.prepareShapes(JSON.parse(html.match(/const SHAPES = (\{.*?\});\n/s)[1]));
const episodes = +(process.argv[3] || 6);

let seed = 7;
const rand = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
const pick = (a) => a[Math.floor(rand() * a.length)];
const WORDS = "THE AND YOU THAT WITH HAVE THIS FROM WORD WHAT SOME HELLO THANKS PLEASE FRIEND HAPPY COFFEE MUSIC ROBOT HAND SIGN SPELL LEARN WOOD".split(" ");
const MOTION_WORDS = "JAZZ QUIZ JUMP BOOK BALL GOOD FOOD KEEP ZOO JOKE PIZZA".split(" ");

function stream(lesson) {
  if (lesson === 0) {
    let s = "";
    while (s.length < 16) { const c = String.fromCharCode(65 + Math.floor(rand() * 26)); if (c !== "J" && c !== "Z") s += c + " "; }
    return { text: s, hold: 2.0 };
  }
  const words = [];
  for (let i = 0; i < 8; i++) words.push(lesson === 2 && rand() < 0.4 ? pick(MOTION_WORDS) : pick(WORDS));
  return { text: words.join(" "), hold: lesson === 1 ? 1.0 : 0.85 };
}

function run(policy, lesson) {
  let total = 0, n = 0;
  const per = {};
  for (let ep = 0; ep < episodes; ep++) {
    const s = new F.Signer(shapes);
    s.hand.setPose(shapes[shapes.indexOf("Rest")].angles);
    const { text, hold } = stream(lesson);
    s.timeline.spell(shapes, text, hold);
    s.clock = 0; s.refresh();
    const steps = Math.min(1500, Math.ceil(s.timeline.end / F.DT));
    for (let k = 0; k < steps; k++) {
      const m = s.step(policy === "brain" ? decide : () => s.teacher());
      const settled = s.settled();
      total += 0.02 * settled * m;
      const e = s.timeline.entries[s.timeline.indexAt(s.clock)];
      if (settled >= 1 && e.letter !== " ") { (per[e.letter] ??= []).push(m); n++; }
      if (!Number.isFinite(m)) throw new Error("NaN");
    }
  }
  const letters = Object.entries(per).map(([k, v]) => [k, v.reduce((a, b) => a + b, 0) / v.length]).sort((a, b) => a[1] - b[1]);
  const mean = letters.reduce((a, [, v]) => a + v, 0) / Math.max(1, letters.length);
  return { reward30: total / episodes, mean, letters };
}

const names = ["slow letters (2 s)", "words (1 s)", "fluent: J, Z, doubles (0.85 s)"];
for (let lesson = 0; lesson < 3; lesson++) {
  const b = run("brain", lesson), t = run("teacher", lesson);
  console.log(`\n${names[lesson]}: mean match once settled  brain ${(b.mean * 100).toFixed(0)}%  perfect signer ${(t.mean * 100).toFixed(0)}%` +
    `   (match reward per 30 s: brain ${b.reward30.toFixed(1)}, perfect ${t.reward30.toFixed(1)})`);
  console.log("  weakest:", b.letters.slice(0, 6).map(([k, v]) => `${k} ${(v * 100).toFixed(0)}%`).join(", "));
  console.log("  best:   ", b.letters.slice(-6).map(([k, v]) => `${k} ${(v * 100).toFixed(0)}%`).join(", "));
}

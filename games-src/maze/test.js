// Runs the baked brain in Node, using the same core.js as the page, exactly the way MazeAgent.cs runs an
// episode (decisions every 5 steps, same rewards, same time limit), sampling its choices like Unity does.
// Then the same again with three times the time, the way the page lets it keep looking.
// Usage: node games-src/maze/test.js public/games/maze/index.html [mazes per size]
"use strict";
const fs = require("fs"), path = require("path");
const M = require(path.join(__dirname, "src/core.js"));

const html = fs.readFileSync(process.argv[2], "utf8");
const b64 = html.match(/const BRAIN = "([A-Za-z0-9+/=]+)"/)[1];
const buf = Buffer.from(b64, "base64");
const decide = M.makeBrain(M.f16ToF32(new Uint16Array(buf.buffer, buf.byteOffset, buf.length / 2)));
const runs = +(process.argv[3] || 100);

for (const [label, scale] of [["training time limit", 1], ["3 x the time (as the page)", 3]]) {
  console.log(`\n${label}:`);
  console.log("size  solved  reward  seconds per cell of the shortest route");
  const limit = M.MazeWorld.prototype.timeLimit;
  M.MazeWorld.prototype.timeLimit = function () { return scale * (8 + 0.6 * this.size * this.size); };
  for (const size of [4, 6, 8, 10, 12]) {
    const w = new M.MazeWorld(M.mulberry32(1000 + size)), r = M.mulberry32(77 + size);
    let wins = 0, reward = 0, spc = 0;
    for (let e = 0; e < runs; e++) {
      const res = M.runEpisode(w, size, (obs) => decide(obs, r), { braid: 0.25 });
      if (res.win) { wins++; spc += res.t / res.startD; }
      reward += res.reward;
    }
    console.log(`${String(size).padStart(4)}  ${(wins / runs * 100).toFixed(0).padStart(5)}%  ${(reward / runs).toFixed(2).padStart(6)}  ${(spc / Math.max(1, wins)).toFixed(2)}`);
  }
  M.MazeWorld.prototype.timeLimit = limit;
}

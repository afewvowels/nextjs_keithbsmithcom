#!/usr/bin/env node
// Pipeline test command: production build (compile + type check), then
// Playwright smoke tests. Always ends with one machine-readable line:
//   RESULT: PASSED   or   RESULT: FAILED (<step>)
//
// Set SKIP_BUILD=1 to reuse an existing .next build.
// Set BASE_URL=https://... to run the browser tests against a deployed preview.
//
// The build is pinned to the first day of the AI Playground's rotation, so the tests always see
// the same works on its walls (MUSEUM_DAY; set it yourself to build another day). A deployed site
// hangs today's rotation, so BASE_URL runs can differ there.

import { spawnSync } from "node:child_process";

const isWin = process.platform === "win32";
process.env.MUSEUM_DAY ||= "2026-12-07";

function run(step, cmd, args) {
  console.log(`\n=== ${step}: ${cmd} ${args.join(" ")} ===`);
  const r = spawnSync(cmd, args, { stdio: "inherit", shell: isWin });
  if (r.status !== 0) {
    console.log(`\nRESULT: FAILED (${step})`);
    process.exit(1);
  }
}

// every playable page needs a meta description and an <h1> for search engines
run("game pages", "node", ["scripts/game-pages.mjs", "--check"]);

if (!process.env.SKIP_BUILD && !process.env.BASE_URL) {
  run("build", "npx", ["next", "build"]);
}
run("e2e", "npx", ["playwright", "test"]);

console.log("\nRESULT: PASSED");

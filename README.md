# keithbsmith.com

A small museum of things I've made, at **[keithbsmith.com](https://keithbsmith.com)**.

The site is a line drawing of a gallery you can stand inside. Move the mouse and the room shifts around you. Click a frame or a snowglobe on a plinth and the camera walks up to the work while its label slides in beside it. Some works are playable right in the room: click one again once you're in front of it, or use its ▶ Play button. The doorway at the back of each gallery leads to its archive, a concrete storeroom where works that don't fit on the walls stand wrapped in brown paper in the racks. The Map button takes you between galleries and archives. On a phone, each gallery becomes a simple scrolling page, and each archive a pair of lists.

**Now showing in Gallery 01, Games & Mods:**
- **WePlay**: 40+ Factorio mods, with ten favourites on display
- **Tiny Planets**: a procedural planet generator from CS school (2019), finished as a terrarium of wandering slugs
- **Assignment 04**: a top-down arena game from CS school, rebuilt from Unity for the browser
- **Beam Library**: the beam effects behind the WePlay weapons, running live

**Now showing in Gallery 02, 3D & Animation:**
- **Shatter**: click a solid and it breaks into pieces that tumble onto the floor, then mends and does it again. A live Voronoi fracture: seeds crowd round the spot you hit, and the solid is cut into closed cells in a Web Worker, which then fall under a hand-written rigid-body step. One form in four is Suzanne, the enemy from Assignment 04. Source and build script in `games-src/shatter/`; `node test/fracture.test.js` there checks that every piece comes out closed and the volumes add up
- **Swell**: a block of sea cut out of the ocean. Six swells with sharpened crests plus a wave-equation ripple grid you can stir with the mouse, with sky reflections, light glowing through the crests, whitecaps and caustics on the floor. Sea state runs from Glassy to Storm
- **Cumulus**: a cloud floating over its plinth, raymarched live. A heap of soft blobs, eaten away by Perlin-Worley and Worley noise baked at load, lit by a march toward the sun with multiple scattering. Click it to make it puff up. Weather grows it from a fair-weather puff into a thunderstorm with an anvil top, rain and lightning (at most three flashes a second, and no automatic lightning with reduced motion)
- **Ember**: a burning ball of embers. A 2D stable-fluids fire (buoyancy, swirl and combustion that billows as the gas expands) drawn as glowing soot over smoke, with bloom, around a charred orb lit by its own flames

In the room, Shatter is sealed in a snowglobe, and the other three stand on their plinths as animated line drawings (`lib/water.ts`, `lib/cloud.ts`, `lib/flame.ts`). Swell, Cumulus and Ember are hand-written single files, so each `index.html` is its own source.

**In Gallery 04, AI Playground** (it rehangs itself daily, eight at a time, in the order they were made; see "The daily rotation" below):
- **Chameleon**: a small neural network, trained with Unity ML-Agents, that matches its colour to a swatch. `games-src/chameleon/build.py` bakes the trained `.onnx` and the mesh (`.glb`) from `unity_ml-agents_exhibits` into one page
- **Cube Guy**: a trained agent that pushes a ball into a goal, after a 2019 warehouse experiment. `games-src/cubeguy/build.py` bakes the trained `.onnx` and his face texture into one page; the physics is `CubeGuyWorld.cs`, copied into the page line for line
- **Doom Clone**: two trained agents that clear procedural rooms and walk out, drawn as a retro raycaster, with a Level 1 / Level 2 switch (`?level=2` opens level 2). `games-src/doom/build.py` bakes both `.onnx` brains (`doom-02` and `doomv2-02`) (as float16) into one page; `games-src/doom/src/core.js` is `DoomWorld.cs` and `core-v2.js` is `DoomV2World.cs` in JavaScript. `node games-src/doom/test-v2.js` checks the level 2 world; `node games-src/doom/test-brains.js public/games/doom/index.html` plays both baked brains
- **Infinite Road**: a trained driver on endless random country roads, with grass, dirt shoulders and trees around it. `games-src/road/build.py` bakes the trained `.onnx` (as float16) into one page; `games-src/road/src/core.js` is `RoadBuilder.cs` + `CarAgent.cs` in JavaScript, and `node games-src/road/test.js public/games/road/index.html` drives the baked brain through 200 roads to check the copy
- **Biplane**: a trained pilot flying an endless course of rings over patchwork farmland, with the scenery in soft focus. `games-src/biplane/build.py` bakes the trained `.onnx` (as float16) into one page; `games-src/biplane/src/core.js` is `BiplaneFlight.cs` + `RingCourse.cs` + the agent's observations in JavaScript (the same as `sim/biplane/biplane_core.js` in `unity_ml-agents_exhibits`), and `node games-src/biplane/test.js public/games/biplane/index.html` flies the baked brain through 200 one-minute courses to check the copy
- **Line Follower**: a trained rover that follows black tape on a white floor using only a 64 x 48 grey camera picture; you can draw your own tape or pick a shape. `games-src/line-follower/build.py` bakes the trained `.onnx` (as int8, one scale per row) into one page; `games-src/line-follower/src/core.js` is `LineTrack.cs` + `LineFollowerAgent.cs` + its camera in JavaScript (the same as `sim/line_follower/line_core.js` in `unity_ml-agents_exhibits`), and `node games-src/line-follower/test.js public/games/line-follower/index.html` drives the baked brain round 20 of the hardest loops and each shape to check the copy

- **Parking Lot**: a trained driver that finds its green space in a procedural car park and parks in it, nose in or tail in, reversing and three-point turning when it has to. Three drivers to pick from: Student (an early checkpoint that bumps things), Careful (the finished one) and Maniac (trained with bumps free; its front is a ramp that flings parked cars into the air). `games-src/parking-lot/build.py` bakes the three trained `.onnx` files (as int8, one scale per row) into one page; `games-src/parking-lot/src/core.js` is `ParkingWorld.cs` + `ParkingAgent.cs` in JavaScript, and `node games-src/parking-lot/test.js public/games/parking-lot/index.html` drives each baked brain through 300 of the fullest lots to check the copy (Careful parks ~96%, as in training)
- **Maze**: a trained agent that finds its way out of a new maze every time with no breadcrumbs (16 rays, a compass, its own memory of where it has been, and a frontier compass to the nearest opening it remembers but hasn't tried), after the 2019 `unity_00_10_ml-agents_maze_solver`. You can move walls and the gem, and Teacher shows the hidden distance it was paid against in training. `games-src/maze/build.py` bakes the trained `.onnx` (maze-03, as float16) into one page; `games-src/maze/src/core.js` is `MazeWorld.cs` + `MazeAgent.cs` in JavaScript (the same as `sim/maze/maze_core.js` in `unity_ml-agents_exhibits`, plus the brain), and `node games-src/maze/test.js public/games/maze/index.html` runs the baked brain through 100 mazes of each size to check the copy (maze-03: 500 of 500)
- **Lightbulb**: two trained agents in two rooms invent a language with one light bulb. The Speaker sees a secret (a red cube, a green ball or a blue cylinder) and blinks the bulb three times; the Listener, with all three on shuffled pedestals, walks to the one it thinks it means. They settled on dark for red, one blink in the middle for blue, and on all three times for green. A panel works out their whole language from the brains, Brain steps back to two earlier stages of the same training run (61% and 96% right, against 99.9% at the end), and You speak hands the visitor the bulb. `games-src/lightbulb/build.py` bakes the three pairs of `.onnx` files (as float16) from `results/lightbulb-01` into one page; `games-src/lightbulb/src/core.js` is `LightbulbArea.cs` and both agents in JavaScript, and `node games-src/lightbulb/test.js public/games/lightbulb/index.html` works out each pair's language and plays 3000 rounds with each to check the copy
- **Fingerspell**: a trained wooden mannequin hand (25 joints) spells whatever the visitor types in the ASL fingerspelling alphabet, one handshape a letter (fingerspelling only, not full ASL). Target shows the shape it's reaching for in blue, Teacher hands it to the perfect signer it was scored against. `games-src/fingerspell/build.py` bakes the trained `.onnx` (layers as float16, the observation normalizer as float32) and `Handshapes.json` from `unity_ml-agents_exhibits` into one page; `games-src/fingerspell/src/core.js` is `FingerspellHand.cs`, `FingerspellShapes.cs` and the agent's observations in JavaScript, and `node games-src/fingerspell/test.js public/games/fingerspell/index.html` spells the three training lessons with the brain and the perfect signer and scores each letter. Built from fingerspell-06, the first run that also sees the target joint angles (270 observations; runs up to 05 had 195, and `core.js` and `build.py` take either): 84 / 85 / 79% match on the three lessons against the perfect signer's 98 / 94 / 92%, with J and Z (traced in the air) still weak at about 26% and 47%. Rebuild with a later run's `.onnx` together with the current `Handshapes.json`.
- **Soccer Twos**: a rebuild of the ML-Agents SoccerTwos example, two blue cubes against two purple ones, all four running one brain trained with MA-POCA and self-play (14 rays, the ball's height, a compass to the ball; run, sidestep, turn, and a ground kick or a chip). Click a player to see its rays and choices; You play hands the visitor Blue A, and Sure/Dice switches between its top choice and rolling from its odds. `games-src/soccer-twos/build.py` bakes the trained `.onnx` (soccer-06, as int8 with a float32 scale per row, about 640 KB) into one page; `games-src/soccer-twos/src/core.js` is `SoccerWorld.cs` in JavaScript (the same as `sim/soccer/soccer_core.js` in `unity_ml-agents_exhibits`, plus the brain), and `node games-src/soccer-twos/test.js public/games/soccer-twos/index.html` plays the baked brain against itself, the scripted players and random ones (about 75 s for 12 games each); build with `--f32` as a fourth argument and the test also checks the int8 weights choose like the float32 ones (99.0% for soccer-06)
- **Frog**: a trained frog on a lily pad that catches flies by what it sees: two stacked 84 x 84 grey camera frames and 3 numbers (head pitch, tongue out, tongue length) in; turn, tilt and flick out. The tongue leaves 0.08 s after it decides, so moving flies have to be led. Click the pond to let a fly go; Lesson steps through the five lessons (it passed Hover and Drift and trained on Buzz; the page uses the 23M-step brain from `frog-02`), Camera switches between behind, orbit and its own eye, and Its eyes shows the picture it hunts by. `games-src/frog/build.py` bakes the trained `.onnx` (as int8, one scale per row) into one page, about 1.1 MB; `games-src/frog/src/core.js` is `FrogAgent.cs` + `FrogPond.cs` + the scene from `FrogSetup.cs` in JavaScript, with a ray caster that draws the frog's-eye picture the way Unity's camera does, and `node games-src/frog/test.js public/games/frog/index.html` runs the baked brain through 30-second runs of each lesson to check the copy (about 13.6 flies on Hover, 9.3 on Drift and 7.0 on Buzz a 30-second run)
- **Walker**: a 14-piece plaster mannequin on Unity's own physics (PhysX) that walks to a red marker at the speed it's asked for: 223 numbers in (how every piece moves, where the marker is), a target angle and strength for each of 13 joints out, 15 times a second. Click the floor to move the marker; Stroll, Walk and Run set the pace. Unlike the others it can't be copied into JavaScript, so `public/games/walker/` is a Unity WebGL 2 build (about 15 MB, loaded only when Play opens it), made in `unity_ml-agents_exhibits` with **Exhibits → Build Web → Walker** and copied over with `robocopy D:\github\unity_ml-agents_exhibits\Builds\Web\walker D:\github\nextjs_keithbsmithcom\public\games\walker /MIR` (copy `Builds\Web\walker`, not the Windows training build in `Builds\Walker`). The brain is walker-05 at 30M steps (walker-04's gait, then trained with the asked-for speed changing every few seconds); that repo's README tells how the training runs closed a loophole each (sideways shuffle, peg-leg drag, tiny hitches, one pace only). To swap in a newer brain, copy its `.onnx` over `Assets/Exhibits/Walker/Models/Walker.onnx` in File Explorer (renaming inside Unity moves the exhibit's reference with it), rebuild, and robocopy again
- **Cipher**: Alice, Bob & Eve, after Abadi & Andersen's 2016 Google Brain paper. Alice lights four lamps to send Bob a 4-bit message under a 4-bit key they share; Eve, in the hallway between, sees the lamps but not the key. Nobody told them how to encrypt. Trained in numpy in [`numpy_cipher_agents`](https://github.com/afewvowels/numpy_cipher_agents), not ML-Agents: rewards alone left them stuck in plain text or silence, so they learn the paper's way, with errors flowing back through the lamps. Finished: Bob reads 98.0% of bits, Eve 52.7% (a coin flip 50%). Key switches to a second trio that keeps each key for 8 rounds (Eve remembers last round: 74.6% on a reused key, where the one-time pad would give her 100%), Brain steps through six snapshots of each training run, You're Eve hides the message and key so the visitor can try, and Code book shows Alice's lamps for every message under the current key. `games-src/cipher/build.py` bakes six snapshots each of `cipher-01` and `keyhold-01` (from `numpy_cipher_agents/runs`, as float16) into one page, about 550 KB; `games-src/cipher/src/core.js` runs the three networks exactly as `CipherBrain.cs` does, and `node games-src/cipher/test.js public/games/cipher/index.html` works out every snapshot's scores from the baked weights and checks them against the trainer's

Gallery 03 (Web Projects) is being installed.

## Built with

- [Next.js](https://nextjs.org) (App Router) and TypeScript, hosted on [Vercel](https://vercel.com)
- The room is plain CSS 3D, with no 3D library: walls, plinths, track lights, parallax and camera moves come from `lib/room.ts`
- The playable works are self-contained WebGL pages with no dependencies
- Set in [TeX Gyre Heros](https://www.gust.org.pl/projects/e-foundry/tex-gyre/heros), an open-source Helvetica

## Running it locally

Needs [Node.js](https://nodejs.org) 20 or newer.

```bash
npm install
npx playwright install chromium   # first time only, for the tests
npm run dev                        # http://localhost:3000
```

## How it's put together

| Path | What it is |
| --- | --- |
| `lib/museum.ts` | **The collection**: galleries, their slots, and the works hung in them |
| `lib/art.ts` | The line-art plates (small SVG drawings) on the walls |
| `lib/room.ts` | The 3D room: walls, frames, plinths, lights, camera moves, parallax |
| `lib/archive.ts` | A gallery's archive: the storeroom, drop ceiling and racks of wrapped works |
| `lib/globe.ts` | The snowglobes that stand on the plinths |
| `lib/water.ts`, `lib/cloud.ts`, `lib/flame.ts` | The line-drawn sea, cloud and flame that stand on plinths in place of a globe |
| `components/Museum.tsx` | Mounts the room and adds the header, label panel, map and screening room |
| `components/Placard.tsx` | The flat phone view of a gallery (also what search engines read) |
| `components/Archive.tsx`, `components/ArchiveFlat.tsx` | An archive's room, list panel and framed preview, and its phone view |
| `components/FloorPlan.tsx` | The map: each gallery with its archive behind it |
| `app/not-found.tsx` | The 404: an empty plinth with the error standing on it |
| `public/games/` | Playable works, each one self-contained `index.html` |
| `games-src/` | Sources and build scripts for the playable works |
| `tests/` | Playwright tests |

## Adding to the collection

Everything is in `lib/museum.ts`:

1. **Add a work** to `WORKS`: title, catalogue line, medium, label paragraphs, a short `tag` for the wall label, and an `art` plate from `lib/art.ts` (or draw a new one there, on a 100 × 100 SVG canvas).
2. **Hang it** by putting its id in a gallery's `works` array. Each gallery has 6 wall slots, walking the room clockwise: left near, left far, back left, back right, right far, right near. `null` is a reserved spot.
3. **Plinths:** list a wall slot's index in `plinths` to show a plinth against the wall instead of a frame. `floorPlinths: true` adds two low plinths in the middle of the room (slots 7 and 8). Every plinth carries a snowglobe: a work on a plinth is sealed inside it (its `art` plate, in the middle of the snow), and an empty one says Reserved. Walking up to a globe, or clicking it again, gives it a shake. Snow falls only from November through February (by the visitor's date); the rest of the year it lies settled until a shake throws it up. `?snow=1` or `?snow=0` in the URL forces it either way. Set a work's `vessel` to `"water"`, `"cloud"` or `"flame"` to show it as a block of sea, a floating cloud or a flame instead.
4. **Playable works:** add `play: { src, title, needs }` and put the game in `public/games/<id>/`. Its panel gets a ▶ Play button that opens the screening room. A game can post `"museum:close"` to its parent window to close it on Escape.
5. **Catalogue works** (like WePlay) add `catalogueList` to list a whole body of work in a wider panel.
6. **Archive it:** put a work's id in a gallery's `archive` array to keep it in that gallery's archive (`/galleries/<slug>/archive`). The archive lists the gallery's works on view first, then these. Mark a work in progress `wrapped: true` and it shows as a brown-paper parcel with no picture.
7. **Add a gallery** to `HUNG` (the hand hanging; `GALLERIES` is what's on the walls today), with a `plan` rectangle for the map (600 × 330 canvas; its archive takes the top 40).
8. **Rotate it:** give a gallery `rotation: { from: "YYYY-MM-DD" }` and its works a `created` date, and it rehangs itself daily (see below).

### The daily rotation

The AI Playground has more works than slots, so it rotates. Its works and archive are pooled and put in the order they were made (each work's `created`). On the `from` day the walls show the oldest eight, clockwise from the left wall's near frame; each day after, the oldest on view goes into the archive and the next newer one comes out, wrapping round to the oldest after the newest. With fourteen works it comes round every fourteen days. Works in progress (`wrapped`) stay in the archive. `rotate()` in `lib/museum.ts` does it.

The site is static, so the day is fixed when it's built: `next.config.mjs` sets `MUSEUM_DAY` to the date in New York (or to `MUSEUM_DAY` from the environment, to build another day), and the server and the browser both hang by it. To move on each day, `.github/workflows/daily-rotation.yml` asks Vercel to rebuild just after midnight. It needs a deploy hook: in Vercel, the project's **Settings → Git → Deploy Hooks**, make one for `main`; in GitHub, the repo's **Settings → Secrets and variables → Actions**, add it as `VERCEL_DEPLOY_HOOK`. The Actions tab can run it by hand too. GitHub pauses scheduled workflows in a repo with no activity for 60 days, so if it stops, push something or re-enable it there.

To stop rotating, delete the gallery's `rotation` line: it goes back to its `works` and `archive` as written.

A link like `/galleries/games-and-mods#weplay` opens the room and walks straight up to that work, and `/galleries/ai-playground/archive#doom-clone` opens that work's framed preview in the archive (an archived work is pulled from the rack). The first gallery is also the home page.

## Tests

```bash
npm test
```

This runs `next build` and then the Playwright tests in `tests/`. It always ends with one line, `RESULT: PASSED` or `RESULT: FAILED (build|e2e)`, so it can be used as a pipeline check.

- `SKIP_BUILD=1 npm test` reuses an existing build.
- `BASE_URL=https://<preview>.vercel.app npm test` tests a Vercel preview deploy instead.
- The build is pinned to the AI Playground rotation's first day (`MUSEUM_DAY=2026-12-07`), so the tests always see the same walls. A deployed site hangs that day's rotation, so a few room tests can fail against `BASE_URL` on other days.

## Deploying

Every push to `main` deploys to production on Vercel, and other branches get preview links.
A scheduled GitHub Action rebuilds `main` daily for the rotation (see "The daily rotation").

## License

The code is released into the public domain under the [Unlicense](LICENSE).

These parts carry their own licenses:
- **TeX Gyre Heros** (`app/fonts/`): [GUST Font License](http://tug.org/fonts/licenses/GUST-FONT-LICENSE.txt). The files here are trimmed to Latin characters and renamed `…-latin.woff`, as that license asks for modified versions.
- **Bowlby One SC**, the title font in Assignment 04: SIL Open Font License.
- Tiny Planets follows Sebastian Lague's *Procedural Planets* tutorial series.

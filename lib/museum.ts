/**
 * The whole collection lives here.
 *
 * Museum → Galleries (one room each) → Slots → Works.
 *
 * - A gallery has 6 wall slots (two per wall), plus 2 floor-plinth slots when
 *   `floorPlinths` is on.
 * - Any wall slot listed in `plinths` shows a plinth against the wall instead of a frame.
 *   A work on a plinth is sealed in a snowglobe, burns on it if its `vessel` is "flame", or
 *   stands on it as a block of sea if its `vessel` is "water", or floats over it as a cloud if
 *   its `vessel` is "cloud".
 * - `works[i]` is the id of the work in slot i, or null for a reserved spot.
 * - `archive` lists works kept in the gallery's archive, the storeroom through its back door
 *   (/galleries/<slug>/archive). They stand wrapped in its racks; the archive's list shows the
 *   gallery's works on view first, then these.
 * - A gallery with `rotation` rehangs itself every day: its works and archive are pooled, put in
 *   the order they were made (`created`), and the walls show the next run of them, one further along
 *   each day. See `rotate`.
 */

export type Link = { label: string; href: string };

export type FeaturedMod = {
  title: string;
  catalogue: string;
  art: string;
  line: string;
  href: string;
};

export type Work = {
  id: string;
  title: string;
  /** Line under the title: internal name, maker, platform */
  catalogue: string;
  /** Year and medium */
  medium: string;
  /** Key into ART (lib/art.ts) */
  art: string;
  /** Short line on the small wall label */
  tag: string;
  /** Wall-label text, one string per paragraph */
  label: string[];
  notes?: string;
  links?: Link[];
  /** What a work on a plinth stands in: a snowglobe (the default), "flame", the burning
      orb from lib/flame.ts, "water", the block of sea from lib/water.ts, or "cloud", the
      floating cumulus from lib/cloud.ts */
  vessel?: "globe" | "flame" | "water" | "cloud";
  /** For a trained agent: its folder in the Unity repo's Assets/Exhibits (see sourceLinks) */
  unity?: string;
  /** A browser-playable piece, served from public/ and opened in the screening room */
  /** Opens in the screening room: a game here (/games/...), or with `site` a live preview of a
      website (an https address), with a link to open it in its own tab */
  play?: { src: string; title: string; needs?: string; site?: boolean };
  /** Still in brown paper (a work in progress): shown wrapped, with no plate */
  wrapped?: boolean;
  /** When the work was begun, "YYYY-MM-DDTHH:MM" (local time). Orders a rotating gallery */
  created?: string;
  /** A catalogue work (like WePlay) lists a whole body of work in its panel */
  catalogueList?: {
    featured: FeaturedMod[];
    also: string[];
    alsoNote?: string;
    more?: Link;
  };
};

export type Wall = "left" | "back" | "right" | "floor";
/** f: how far along a side wall (0 = front, 1 = back). x: -1 left / +1 right. */
export type Slot = { wall: Wall; f: number; x: number };

export type Gallery = {
  slug: string;
  number: string;
  name: string;
  summary: string;
  works: (string | null)[];
  plinths?: number[];
  floorPlinths?: boolean;
  /** Ids of works kept in the gallery's archive, in rack order */
  archive?: string[];
  /** Rehang daily in the order the works were made. `from` is the day ("YYYY-MM-DD", New York time)
      the walls show the oldest works; each day after, the run moves on by one. See `rotate` */
  rotation?: { from: string };
  /** Room rectangle on the map (600 x 330 canvas): the archive takes the top 40 units, behind
      the gallery's back door */
  plan: { x: number; y: number; w: number; h: number };
};

/* Slots walk the room clockwise: left wall near → far, back wall, right wall far → near,
   then the two floor plinths. */
export const SLOTS: Slot[] = [
  { wall: "left", f: 0.36, x: 0 },
  { wall: "left", f: 0.74, x: 0 },
  { wall: "back", f: 0, x: -1 },
  { wall: "back", f: 0, x: 1 },
  { wall: "right", f: 0.74, x: 0 },
  { wall: "right", f: 0.36, x: 0 },
  { wall: "floor", f: 0, x: -1 },
  { wall: "floor", f: 0, x: 1 },
];

const PORTAL = "https://mods.factorio.com/mod/";
export const PORTAL_USER = "https://mods.factorio.com/user/afewvowels";

const mod = (title: string, catalogue: string, art: string, line: string): FeaturedMod => ({
  title,
  catalogue,
  art,
  line,
  href: PORTAL + catalogue,
});

export const WORKS: Record<string, Work> = {
  weplay: {
    id: "weplay",
    title: "WePlay",
    catalogue: "afewvowels on the Factorio mod portal",
    medium: "2026– · 40+ Lua mods for Factorio 2.1",
    art: "weplay",
    tag: "40+ Factorio mods",
    label: [
      "A growing body of modifications for Factorio, the factory-building game, made over a few months of evenings in 2026.",
      "The works tend toward the personal and the playful: equipment the engineer wears, small vehicles, odd turrets, and quality-of-life fixes found during long Space Exploration and Krastorio 2 runs. Sources are released under the Unlicense.",
    ],
    catalogueList: {
      featured: [
        mod("Radar Probe Drone Launcher", "WePlayRadarProbeDroneLauncher", "radar", "One-way drones that land and become slow-scanning radar probes."),
        mod("Junk Cannon", "WePlayJunkCannon", "burst", "An early turret that fires any item as a shotgun spread."),
        mod("Lightning Rod Equipment", "WePlayLightningRodEquipment", "bolt", "Wear the lightning attractor on Fulgora; charge from the sky."),
        mod("Window Output Combinator", "WePlayWindowOutputCombinator", "cycle", "Cycles through its input signals at an adjustable rate."),
        mod("Everything Stacks", "WePlayEverythingStacks", "stack", "Every inserter and loader stacks items on belts."),
        mod("Cartographer Equipment", "WePlayCartographerEquipment", "map", "A backpack radar charting 256 tiles around you."),
        mod("Trains Get Radar", "WePlayTrainsGetRadar", "rails", "Every locomotive charts the map as it travels."),
        mod("Taken for a Ride", "WePlayTakenForARide", "loop", "Trains pick the engineer up instead of running them over."),
        mod("Taxi Train", "WePlayTaxiLocomotive", "taxi", "A half-size taxi locomotive, modelled in Blender."),
        mod("Factory Cart", "WePlayFactoryCart", "cart", "A nimble electric cart, in a pastel rainbow edition too."),
      ],
      also: [
        "Choo-Choo Taxi",
        "Observation Buggy",
        "Long Haul Logistics",
        "Tesla Equipment",
        "Rocket Launcher Equipment",
        "Burner Module",
        "Tornado Gun",
        "Robot Bodies",
        "Bubble Gun",
        "Smoke Bomb Belt",
        "Mr. Fusion",
        "Sink Last Slot",
        "Beam Library",
        "Flight Library",
      ],
      alsoNote: "Partial list.",
      more: { label: "Every mod on the Factorio mod portal", href: PORTAL_USER },
    },
  },
  "tiny-planets": {
    id: "tiny-planets",
    title: "Tiny Planets",
    catalogue: "unity_00_12_ml-agents_tiny_planets",
    medium: "2019 · Unity, C#, after Sebastian Lague's Procedural Planets · finished in WebGL in 2026",
    art: "planets",
    tag: "Playable, WebGL",
    label: [
      "A procedural planet generator from CS school: a sphere built from six cube faces, raised into continents, mountains and ridges by layered noise, and coloured by height and latitude. It was meant to grow a creature trained with Unity ML-Agents, but in 2019 only the planet got built.",
      "Finished in 2026 as a small terrarium. A little family of slugs wanders the land, keeps out of the water, shares the mushrooms and leaves shining trails. The first world is the 2019 planet as it rendered then; the others are new, and Randomize rolls another.",
    ],
    play: {
      src: "/games/tiny-planets/index.html",
      title: "Tiny Planets",
      needs: "Drag to spin, scroll to zoom. Follow a slug and steer it with A and D, if you like.",
    },
  },
  "assignment-04": {
    id: "assignment-04",
    title: "Assignment 04",
    catalogue: "unity_00_03_assignment_04 · YSU CSIS 5838",
    medium: "2019 · Unity, C#, Blender · rebuilt for WebGL in 2026",
    art: "arena",
    tag: "Playable, WebGL",
    label: [
      "A top-down arena game from CS school. Steer a red ship around a walled yard, scoop up gold rings that try to slip away from you, and shoot the purple monkeys before they catch you. Rolling boulders can collect rings too.",
      "First built in Unity in 2019, it now plays right here in the browser: the original Blender models and the original physics numbers, rebuilt in plain WebGL. There is no reverse.",
    ],
    play: {
      src: "/games/assignment-04/index.html",
      title: "Assignment 04",
      needs: "Needs a keyboard: W to move, A and D to turn, Space to fire.",
    },
  },
  "beam-library": {
    id: "beam-library",
    title: "Beam Library",
    catalogue: "WePlayBeamLib",
    medium: "2026 · Lua, Factorio 2.1 · shown here in WebGL",
    art: "beams",
    tag: "Interactive, WebGL",
    label: [
      "The beam effects shared by the WePlay weapons: a wandering proton stream, coiling helix strands, Tesla lightning that twitches and branches, and a void beam with a pitch-black core. In the game, every beam is a ribbon of small glowing sprites, bent and redrawn sixty times a second.",
      "Here the same maths runs in the browser, drawn with the mod's own glow sprites. The beam follows your pointer; click to fire it again.",
    ],
    links: [{ label: "WePlay: Beam Library on the mod portal", href: PORTAL + "WePlayBeamLib" }],
    play: {
      src: "/games/beam-library/index.html",
      title: "Beam Library",
      needs: "Point to aim, click to fire again. Keys 1 to 6 change the beam.",
    },
  },
  shatter: {
    id: "shatter",
    title: "Shatter",
    catalogue: "Voronoi fracture study",
    medium: "2026 · JavaScript, WebGL2 · worked out live in the browser",
    art: "shatter",
    tag: "Interactive, WebGL",
    label: [
      "A solid hangs in the air: an irregular polyhedron with a different number of faces every time, no two of them alike, or now and then the purple monkey from Assignment 04. Click it and it breaks where you hit it, into small chips near the blow and bigger slabs further off.",
      "Nothing is baked. Each break is a fresh Voronoi fracture: seeds crowd round the spot you clicked, the solid is carved into one closed cell per seed, and the pieces fall under a small hand-written physics step. Click a piece to break it again. Left alone, it mends itself and hangs up a new form.",
    ],
    play: {
      src: "/games/shatter/index.html",
      title: "Shatter",
      needs: "Click the form to break it, click a piece to break it again, drag to turn. N for a new form, M to mend.",
    },
  },
  ember: {
    id: "ember",
    title: "Ember",
    catalogue: "Pyro study",
    medium: "2026 · JavaScript, WebGL2 · a fire simulation running live in the browser",
    art: "ember",
    vessel: "flame",
    tag: "Interactive, WebGL",
    label: [
      "A ball of embers floats above its plinth and burns. On the plinth it is a drawing; press Play and it catches for real.",
      "The real fire is a small fluid simulation, worked out sixty times a second on the graphics card: fuel boils off the surface, burns into heat, swells and rises, curls into eddies, and cools into soot that glows white, then yellow, then orange, then drifts away as smoke. Nothing repeats. Drag through the flames to waft them, or stoke the fire and watch it roar.",
    ],
    play: {
      src: "/games/ember/index.html",
      title: "Ember",
      needs: "Drag through the fire to waft it, click to stoke it. The sliders set the fuel, the billow and the smoke.",
    },
  },
  swell: {
    id: "swell",
    title: "Swell",
    catalogue: "Ocean study",
    medium: "2026 · JavaScript, WebGL2 · an ocean simulation running live in the browser",
    art: "swell",
    vessel: "water",
    tag: "Interactive, WebGL",
    label: [
      "A block cut out of the open sea stands on its plinth, and the waves keep rolling through it. On the plinth it is a drawing; press Play and the water moves for real.",
      "Six swells from different directions add up to the surface, each moving at the speed real deep-water waves of its length would. On top of them runs a small wave-equation simulation for your own ripples, which fade out at the cut edges as if the sea carried on past them. The sides show the waves in cross-section, and the floor brightens wherever the surface above bends light like a lens. Raise the wind from glassy to storm and watch the whitecaps come.",
    ],
    play: {
      src: "/games/swell/index.html",
      title: "Swell",
      needs: "Drag across the water to stir it, drag beside it to turn. The sliders set the sea state, the chop, the foam and the sun.",
    },
  },
  cumulus: {
    id: "cumulus",
    title: "Cumulus",
    catalogue: "Cloud study",
    medium: "2026 · JavaScript, WebGL2 · a volumetric cloud rendered live in the browser",
    art: "cumulus",
    vessel: "cloud",
    tag: "Interactive, WebGL",
    label: [
      "A cloud floats above its plinth, its top slowly boiling. On the plinth it is a drawing; press Play and it becomes real vapour, lit by a low or a high sun, with its shadow across the plinth below.",
      "Nothing is modelled. The cloud is a loose heap of soft blobs, eaten away by two kinds of 3D noise that drift with the wind and rise on warm air, and it is drawn by marching rays through it: at every step the light is traced on toward the sun, scattered forward and back, and dimmed where the cloud is thick. Click it to make it puff up. Raise the weather from fair to thunderstorm and watch it tower into an anvil, darken, and rain.",
    ],
    play: {
      src: "/games/cumulus/index.html",
      title: "Cumulus",
      needs: "Click the cloud to puff it up, drag to turn. The sliders set the weather, the wind, the detail and the sun. The thunderstorm has lightning flashes (fewer than three a second, none with reduced motion).",
    },
  },
  bottle: {
    id: "bottle",
    title: "Bottle",
    catalogue: "Liquid study, after Half-Life: Alyx",
    medium: "2026 · JavaScript, WebGL2 · worked out live in the browser",
    art: "bottle",
    tag: "Interactive, WebGL",
    created: "2026-12-15T13:44",
    label: [
      "A corked bottle of wine turns to a new angle every few seconds, and the wine inside slops over, swings back and settles. Drag it to shake it yourself. It's a study of the bottles in Valve's Half-Life: Alyx, whose liquid looked so real in VR that people spent minutes just tipping them over.",
      "The trick is the same one games use: there's no fluid at all. The wine is a solid shape cut off by a flat surface, and the shader simply leaves out everything above it. The surface sits wherever it must to keep the same amount of wine at any angle, and a small spring tilts it when the bottle swings. On top of that the wine is see-through: each point traces the light through it, bending it on the way in and out, so the painting behind turns upside down in the bottle the way it would in a real glass of wine.",
    ],
    play: {
      src: "/games/bottle/index.html",
      title: "Bottle",
      needs: "Drag the bottle to shake it. IOR sets how sharply the liquid bends the light, Tint how dark it is; switch the liquid and the room behind. Space tumbles it, C changes the liquid, S the room.",
    },
  },
  chameleon: {
    id: "chameleon",
    unity: "Chameleon",
    title: "Chameleon",
    catalogue: "unity_ml-agents_exhibits · after unity_00_09_ml-agents_chameleon (2019)",
    medium: "2026 · Unity ML-Agents, C#, trained with PPO · the trained network runs here in JavaScript",
    created: "2026-12-05T08:20",
    art: "chameleon",
    tag: "Trained agent, WebGL",
    label: [
      "A chameleon on a branch, with a swatch of colour beside it. Each of its seven body parts starts out a different colour, and nudges its own red, green and blue up or down until the whole animal matches the swatch. Then it holds still.",
      "Nothing is scripted. The chameleon is a small neural network, trained at home with Unity ML-Agents over a few million steps, sixty-four chameleons at a time. It was rewarded for getting closer, for settling, and a little extra for settling all at once. The early versions shimmered constantly; this one learned to stop. It began in 2019 as a CS-school tutorial that learned from camera pixels.",
      "Here the network runs in plain JavaScript, with its weights copied unchanged out of the trained model: 24 numbers in, two layers of 128, and 21 small choices out, fifty times a second.",
    ],
    play: {
      src: "/games/chameleon/index.html",
      title: "Chameleon",
      needs: "Randomize picks a new colour, Scramble mixes up its body, or pick a colour yourself. Drag to turn. Every 500 decisions it starts over with a new colour.",
    },
  },
  "cube-guy": {
    id: "cube-guy",
    unity: "CubeGuy",
    title: "Cube Guy",
    catalogue: "unity_ml-agents_exhibits · after unity_00_07_ml-agents_warehouse (2019)",
    medium: "2026 · Unity ML-Agents, C#, trained with PPO · the trained network runs here in JavaScript",
    created: "2026-12-05T12:49",
    art: "cubeguy",
    tag: "Trained agent, WebGL",
    label: [
      "A green cube with a face, a red ball and an orange goal, each dropped somewhere on a four-by-four grid. Cube Guy drives, turns and slides sideways until he is behind the ball, then steers it home. In testing he scored in 400 games out of 400, usually in about two and a half seconds.",
      "He first learned this in 2019, in a warehouse built for a CS-school project: nine raycasts for eyes, a small reward for every bump, and Unity's physics. This Cube Guy knows exactly where everything is, is paid for moving the ball toward the goal, and plays by a small hand-written physics, so the same rules run here in the browser. Learning to strafe is what made him good.",
      "Here the network runs in plain JavaScript, with its weights copied unchanged out of the trained model: 14 numbers in, two layers of 128, and three small choices out, ten times a second.",
    ],
    links: [{ label: "The 2019 original, learning at 20× speed (YouTube)", href: "https://www.youtube.com/watch?v=DWS-o6cuJOk" }],
    play: {
      src: "/games/cubeguy/index.html",
      title: "Cube Guy",
      needs: "Click the floor to drop the ball somewhere new. Drag to turn the arena; Orbit stops the slow spin.",
    },
  },
  "doom-clone": {
    id: "doom-clone",
    unity: "Doom",
    title: "Doom Clone",
    catalogue: "unity_ml-agents_exhibits · after unity_00_11_ml-agents_doom_clone (2019)",
    medium: "2026 · Unity ML-Agents, C#, trained with PPO and a curriculum · the trained network runs here in JavaScript",
    created: "2026-12-05T14:39",
    art: "doom",
    tag: "Two trained agents, raycaster",
    label: [
      "Two levels, two agents, and every map is new. In Level 1, one to three rooms in a line or an L hold three red enemies, a health pack and an exit that stays locked until the last enemy falls; he has a pistol. Each agent sees through fifteen rays, drawn on the map, and a few numbers: his health, how many enemies are left, and which way to walk. A kill pays a little, the exit a lot, and the exit only opens once the room is clear.",
      "Level 2 is bigger and meaner: four to six rooms with dead ends, chasers plus imps that keep their distance and throw fireballs, a shotgun and a rocket launcher to find, health packs that carry ammo, and a power-up that makes him fast and invulnerable for ten seconds. His rockets can hurt him too, so he learned to keep the blasts away from himself, mostly: nearly half his rockets go off during the power-up's ten seconds, when they can't.",
      "Level 1 learned in three lessons and cleared 300 levels of 300 in testing, in about four and a half seconds each. Level 2 learned in five and reached the full game within a million steps, firing like Level 1 at first, about thirty pistol shots a level. A second round in which every shot cost a little halved that and sent him after the shotgun, the rockets and the power-up more often; he now clears 99 levels in 100 in about thirteen and a half seconds. The 2019 version had four weapons, a boss and pickups, and never learned anything: its health and ammo went into the network as raw numbers, one of them over two billion.",
      "The first-person view is drawn here the way Wolfenstein 3D drew its corridors, one column at a time, from the same walls his rays measure.",
    ],
    play: {
      src: "/games/doom/index.html",
      title: "Doom Clone",
      needs: "Watch them clear rooms. Level 1 and Level 2 switch agents (or keys 1 and 2); New level deals a fresh map. The map shows what his rays see.",
    },
  },
  "parking-lot": {
    id: "parking-lot",
    unity: "ParkingLot",
    title: "Parking Lot",
    catalogue: "unity_ml-agents_exhibits · after unity_00_16_ml-agents_parking_lot (2019)",
    medium: "2026 · Unity ML-Agents, C#, trained with PPO and a curriculum · the trained networks run here in JavaScript",
    created: "2026-12-05T18:59",
    art: "parking",
    tag: "Trained agent, WebGL",
    label: [
      "A small orange car in a car park it has never seen: up to three double rows of spaces, most of them taken, and one empty space painted green. It has to find that space and stop square inside it, nose in or tail in, without bumping the cars around it. It sees sixteen rays all round, the next two turns of the way there and its own speed; it was never told how to reverse, or when.",
      "The 2019 version felt for the space with four sensors under its corners and pushed a physics car about with forces. It never parked. This one took eight training runs to get right. It froze in tight spots until backing up stopped costing it reward, and it settled for half-parked until half-parked stopped paying. It learned to back straight in from the first lesson, and to three-point turn from starts too tight for one swing. In testing it parked in 96 of 100 of the fullest lots, in about seven seconds each.",
      "There are three drivers. Careful is the finished one. Student is the same driver a third of the way through training: it gets there two times in three, bumping things on the way. Maniac was trained with bumps free and hurrying worth four times as much, and its front is a ramp: cars it hits are flung into the air. It parks every time, in about five seconds, and launches a car every other lot. Each network runs here in plain JavaScript, with its weights copied out of the trained model: 31 numbers in, three layers of 256, and two out, steering and pedal, ten times a second.",
    ],
    play: {
      src: "/games/parking-lot/index.html",
      title: "Parking Lot",
      needs: "Watch it park; New lot draws a fresh one and Lot sets how full it is. Pick a driver: Student, Careful or Maniac. Camera switches between above, chase and orbit, and Its eyes shows the rays and the way it steers by.",
    },
  },
  "infinite-road": {
    id: "infinite-road",
    unity: "InfiniteRoad",
    title: "Infinite Road",
    catalogue: "unity_ml-agents_exhibits · after unity_00_15_ml-agents_infinite_road (2019)",
    medium: "2026 · Unity ML-Agents, C#, trained with PPO and a curriculum · the trained network runs here in JavaScript",
    created: "2026-12-05T18:10",
    art: "road",
    tag: "Trained agent, WebGL",
    label: [
      "A small orange car on a country road it has never seen. Every road is laid down at random: a dozen bends, hills, and a lane narrower than the one before, out to a chequered finish. The car sees six points on the road ahead, drawn as yellow markers, along with its speed and where it sits in the lane. Nobody told it to brake for bends; it found out that the grip runs out if it doesn't.",
      "The 2019 version pushed a physics car around with on-off forces, saw one ray and the straight-line distance to the goal, and never learned to drive. This one drives a simple hand-written car, is paid for every metre of road, and learned in five lessons, from short straight roads to long twisty ones. It reached the hardest within half a million steps, and in testing finished 500 roads out of 500, in about eighteen seconds each.",
      "Here the network runs in plain JavaScript, with its weights copied out of the trained model: 17 numbers in, two layers of 256, and two numbers out, steering and pedal, ten times a second. The grass, the trees and the dirt are scenery; it has never seen them.",
    ],
    play: {
      src: "/games/road/index.html",
      title: "Infinite Road",
      needs: "Watch it drive; New road lays a fresh one. Camera switches between chase, drone and orbit, and Its eyes shows the six points it steers by.",
    },
  },
  maze: {
    id: "maze",
    unity: "Maze",
    title: "Maze",
    catalogue: "unity_ml-agents_exhibits · after unity_00_10_ml-agents_maze_solver (2019)",
    medium: "2026 · Unity ML-Agents, C#, trained with PPO and a curriculum · the trained network runs here in JavaScript",
    created: "2026-12-06T12:06",
    art: "maze",
    tag: "Trained agent, Canvas",
    label: [
      "A small green cube in a maze it has never seen, with no breadcrumbs. Every maze is new, with a few loops knocked through. It sees sixteen rays, each telling it how far the nearest wall is and whether the gem is down that corridor, a compass pointing at the gem in a straight line, not the way through, and its own memory: how often it has stood in each of the five-by-five cells around it. The blue trail on the floor is that memory.",
      "The 2019 version followed a trail of breadcrumbs and never learned. This one was paid, during training only, for getting closer by maze distance, so a dead end pays back exactly what it costs; it never sees that distance. It took three tries. The first could lap a loop beside the gem forever, because its memory topped out at four visits. The second stopped dead in the corner of a maze it had nearly finished, because nothing it could see pointed anywhere new. The third keeps a frontier compass: from the cells it has walked, it remembers every opening it saw and never went through, and heads for the most promising one. Standing still now costs a little more than walking somewhere it has already been.",
      "Here the network runs in plain JavaScript, with its weights copied out of the trained model: 67 numbers in, two layers of 256, and two choices out, how to move and how to turn, ten times a second. It reached the twelve-by-twelve lesson in under a million steps, and in testing it found its way out of all 500 mazes it was given, from four-by-four to twelve-by-twelve. The blue dashes show where its frontier compass is pointing; Teacher shows the distance it was paid against; Edit lets you move the walls and the gem.",
    ],
    play: {
      src: "/games/maze/index.html",
      title: "Maze",
      needs: "Watch it explore; a new maze follows each finish. Size and Loops change the next maze, Edit lets you click walls open or shut and move the gem, Teacher shows the hidden distance, and Its eyes shows the rays, both compasses and its memory.",
    },
  },
  "line-follower": {
    id: "line-follower",
    unity: "LineFollower",
    title: "Line Follower",
    catalogue: "unity_ml-agents_exhibits · Line Follower",
    medium: "2026 · Unity ML-Agents, C#, trained with PPO and a curriculum on a camera · the trained network runs here in JavaScript",
    created: "2026-12-06T12:20",
    art: "linefollower",
    tag: "Trained agent, camera",
    label: [
      "A small orange rover on a white floor, with a camera on a mast looking down just ahead of its nose. That picture, 64 by 48 grey pixels, is all it sees of the world, along with how fast its own two wheels are turning. It drives each wheel on its own, like a real line-following robot: both forward to go straight, one faster than the other to turn.",
      "It was the first agent here to learn from pixels. It was paid for every metre along the tape and lost its pay for drifting off it, and learned in five lessons, from wide tape on a gentle loop to 4 cm tape with bends as tight as 30 cm. It reached the hardest lesson in about two million steps; in testing it drove twenty minutes of the hardest loops at 56 metres a minute without losing the line once.",
      "Here the network runs in plain JavaScript, with its weights copied out of the trained model: two layers that read the picture, then three of 256, and two numbers out, 25 times a second. It has never seen a crossing, a star or the end of a strip of tape, so try the shapes, or draw your own and see what it makes of them.",
    ],
    play: {
      src: "/games/line-follower/index.html",
      title: "Line Follower",
      needs: "Watch it drive, or press Draw and lay your own tape. Shapes has a figure eight, a clover, a star, a circuit and a spiral; drag the rover to put it somewhere else. Its eyes shows the picture it steers by.",
    },
  },
  biplane: {
    id: "biplane",
    unity: "Biplane",
    title: "Biplane",
    catalogue: "unity_ml-agents_exhibits · Biplane",
    medium: "2026 · Unity ML-Agents, C#, trained with PPO and a curriculum · the trained network runs here in JavaScript",
    created: "2026-12-06T10:30",
    art: "biplane",
    tag: "Trained agent, WebGL",
    label: [
      "A red and cream biplane on a course of rings that never ends. Each ring is laid down off the one before, turning up to seventy degrees and climbing or diving, and the plane sees only the next three: where they are and which way they face, along with its own speed and which way is up. It flies by pitch, roll and throttle alone; banking is what turns it. There are no colliders, so a wingtip through the hoop still counts.",
      "It learned in five lessons, from wide rings dead ahead to small ones round hard bends, and was paid for every ring, a little more for the middle. Nobody asked it to hurry, but more rings a minute meant more pay, so it found full throttle on its own and flies at about 140 km/h. In testing it flew 300 minutes of the hardest course, 11,451 rings, without missing one.",
      "Here the network runs in plain JavaScript, with its weights copied out of the trained model: 27 numbers in, two layers of 256, and three numbers out, ten times a second. The fields, trees and clouds are scenery, drawn a little soft as if the lens were on the plane; it has never seen them.",
    ],
    play: {
      src: "/games/biplane/index.html",
      title: "Biplane",
      needs: "Watch it fly; New sky starts over and Course steps through the five lessons. Camera switches between chase, wingman, ringside and orbit, and Its eyes shows the three rings it sees.",
    },
  },
  fingerspell: {
    id: "fingerspell",
    unity: "Fingerspell",
    title: "Fingerspell",
    catalogue: "unity_ml-agents_exhibits · Fingerspell",
    medium: "2026 · Unity ML-Agents, C#, trained with PPO and a curriculum · the trained network runs here in JavaScript",
    created: "2026-12-06T16:38",
    art: "fingerspell",
    tag: "Trained agent, WebGL",
    label: [
      "A wooden artist's mannequin hand on a stand, spelling whatever you type in the ASL fingerspelling alphabet, one handshape a letter. Fingerspelling is only a small part of American Sign Language, which also uses two hands, movement, place and the face; this hand knows only the alphabet. It has 25 joints, from the elbow to the last knuckle of the little finger, and each one can only turn so fast, so getting from one letter to the next takes a little planning.",
      "Like a student with a textbook, it is told what to aim for: for each letter it sees where its fingertips, knuckles and palm should be, and the angle every joint should reach, now, in a quarter of a second and in half a second, and it is paid for getting close. Getting there smoothly and in time is its own work. The first five versions were never shown the angles and had to work them out from where the fingertips should go. The best of them learned slow letters and then whole words, but it never found G and H, and when the lessons changed under it, it forgot P and Q. With the angles, this one learned slow single letters, then words at a letter a second, then the last lesson at 0.85 seconds a letter, with doubled letters bounced and J and Z traced in the air. Those two, the only letters drawn in the air, are still its weak spots.",
      "Here the network runs in plain JavaScript, with its weights copied out of the trained model: 270 numbers in, three layers of 256, and a target for each of the 25 joints out, 25 times a second. Target shows, in blue, the shape it is reaching for; Teacher hands the joints to the perfect signer it was scored against. The 26 handshapes were posed by hand from drawings, so they are an approximation too.",
    ],
    play: {
      src: "/games/fingerspell/index.html",
      title: "Fingerspell",
      needs: "Type a word or two and press Enter or Spell. Alphabet runs from A to Z, Speed changes the pace, Target shows the shape it's reaching for and Teacher shows the perfect signer. Drag to turn, scroll to zoom.",
    },
  },
  lightbulb: {
    id: "lightbulb",
    unity: "Lightbulb",
    title: "Lightbulb",
    catalogue: "unity_ml-agents_exhibits · Lightbulb",
    medium: "2026 · Unity ML-Agents, C#, two agents trained together with PPO · the trained networks run here in JavaScript",
    created: "2026-12-06T16:57",
    art: "lightbulb",
    tag: "Trained agents, Canvas",
    label: [
      "Two small cubes in two rooms, and one light bulb on the wall between them. The pink one, the Speaker, is shown a secret: a red cube, a green ball or a blue cylinder. The blue one, the Listener, has all three on pedestals in a shuffled order, and sees nothing of the other room but the bulb. The Speaker gets three blinks, each on or off; then the Listener walks to the pedestal it thinks holds the secret. Both are paid only when it gets it right.",
      "Nobody told them what a blink means. They settled it between them in under ten minutes of training, sixty-four pairs at a time: dark all three times for the red cube, on all three times for the green ball, one blink in the middle for the blue cylinder. Red and green came first; a third of the way through, blue still had no word of its own and the pair was right 61% of the time. The finished pair is right 99.9% of the time. Shown the five patterns the Speaker never uses, the Listener seems to count: no blinks is red, one is probably blue, two could be green or blue, three is green.",
      "Here both networks run in plain JavaScript, with their weights copied out of the trained models: the Speaker takes 6 numbers, the Listener 12, each through two layers of 64. Brain steps back through the same training run to watch the language form, and You speak hands you the bulb.",
    ],
    play: {
      src: "/games/lightbulb/index.html",
      title: "Lightbulb",
      needs: "Watch them play; Secret picks what the Speaker sees and Brain steps back through training. You speak hands you the bulb: set three blinks and Send. Their language shows what every pattern means to each of them.",
    },
  },
  "soccer-twos": {
    id: "soccer-twos",
    unity: "SoccerTwos",
    title: "Soccer Twos",
    catalogue: "unity_ml-agents_exhibits, then python_soccer_league · after the ML-Agents SoccerTwos example",
    medium: "2026 · Unity ML-Agents and C#, then Python and a farm of mini PCs, trained by self-play · the trained network runs here in JavaScript",
    created: "2026-12-06T13:09",
    art: "soccer",
    tag: "Trained agents, Canvas",
    label: [
      "A team of blue cubes against a team of purple ones, one to five a side, on a walled pitch with glass above the boards that grows with the teams. Every player runs the same brain. It no longer looks out along rays: it is handed a list of everything on the pitch as seen from where it stands, the ball, both goals' posts, how far away the walls are, and every other player, where they are, how they're moving and which way they face. Ten times a second each chooses how to run, sidestep and turn, whether to sprint for a second, and whether to kick: forward, hard enough for a shot; a chip over somebody's head; a pass angled forty-five degrees to either side; a short one square to the left or right; or a lay-off straight back. Running into the ball dribbles it. A dribbled ball can only be won from the front or the side; come at it from behind and you bounce off. Losing the ball to the other team costs a little, unless it was a shot on target.",
      "It is a rebuild of Unity's SoccerTwos example, trained the same way: each pair is paid as a team, and the brain learns by playing older copies of itself. It took six runs. Left to itself, it settled into a 0–0 truce. A fee for moving the ball toward the other goal, faded out over the first few million steps, broke that; then it kept losing the ball between its rays, so it got the compass. That version learned to play but was timid. A goal it scored was worth less the longer the game went on, a goal against always cost the full amount, so late in a game it would park in its own net and wait for the whistle. Then a goal was made worth the same either way, every second without one was made to cost both teams a little, and nobody could stand behind their own goal line. That made them braver, but a ball that stopped far from everyone could still sit for half a minute while both sides held their positions, so the last run added a toll that only runs while the ball sits untouched. Now someone usually goes for it within a few seconds; you may still catch them hesitating, waiting to see where the play will go.",
      "Then the training moved out of Unity, into Python, and onto a farm of small computers and a few machines with graphics cards, where trainers play every team size at once and leave copies of themselves for referees to rank. The first Python versions started from that sixth brain and added a sprint, a heel pass and a shove, but each kept its old habits, and getting rid of the ball was always the safe play. So the fourth version of the game started over from a blank brain, with dribbling, the eight kicks, the fee for losing the ball and the list in place of the rays. It began one-a-side and two-a-side and earned each bigger team by beating a scripted team in seven games out of ten. The brain here is the farm's highest rated, after 3.2 billion moves; in testing it beat all three scripted teams at every size. For all that, it hardly dribbles: it has worked out that the quickest way to a goal is to reach the ball first and kick it, and most of its goals are shots or chips, a good share of them straight off a pass.",
      "Here the network runs in plain JavaScript, with its weights copied out of the trained model and stored as 16-bit numbers. Its last two looks go in, 256 numbers; each other player passes through a small network of its own and the results are pooled, so the same brain plays any team size; then two layers of 256, and five choices come out. Sure takes its top choice each time; Dice rolls them from its odds, the way it played in training. You play hands you a blue player.",
    ],
    play: {
      src: "/games/soccer-twos/index.html",
      title: "Soccer Twos",
      needs: "Watch them play; New match resets the score and Size switches between one and five a side. You play takes Blue A: W/S run, A/D turn, Q/E sidestep, R sprints; run into the ball to dribble, and kick with I (forward), U/O (45° left or right), J/L (90° left or right), K (back) or Shift (chip). Click a player to see what it sees and how sure it is of each choice; Camera switches between the stand, overhead and following the ball.",
    },
  },
  frog: {
    id: "frog",
    unity: "Frog",
    title: "Frog",
    catalogue: "unity_ml-agents_exhibits · Frog",
    medium: "2026 · Unity ML-Agents, C#, trained with PPO and a curriculum on a camera · the trained network runs here in JavaScript",
    created: "2026-12-06T18:21",
    art: "frog",
    tag: "Trained agent, camera",
    label: [
      "A green frog on a lily pad, with a camera between its eyes. That picture, 84 by 84 grey pixels, this moment and the one just before, is all it knows of the flies; it also knows how far its head is tilted and whether its tongue is out. It turns, tilts its head and flicks its tongue. The tongue leaves a moment after it decides and flies straight where the frog was looking, a metre at most, so a fly that's moving has to be led.",
      "Its first try at learning gave up. A tongue flicked at random hits a fly about once in two hundred tries, and every flick cost a little, so it learned to stop flicking at all. The second try paid a little for a near miss and let it flick for free while the flies hung still. It spent a million and a half steps flicking at nothing, then found its aim, and passed the first lesson after three and a half million. When the flies began to drift it was landing almost half its flicks. When they began to buzz it stalled: about a fifth of its flicks land, about what you'd get aiming at where a fly is rather than where it's going. Twice there, one bad step of training left it spinning on its pad, staring at the sky, and it had to be rolled back to an earlier brain; this is the one from 23 million steps.",
      "Here the network runs in plain JavaScript, with its weights copied out of the trained model: two layers that read the picture, then three of 256, and out come a turn, a tilt and whether to flick, 25 times a second. The picture it sees is drawn again here, ray by ray, as the camera in Unity drew it. In testing it caught about thirteen flies in thirty seconds of hovering flies, nine once they drift and seven once they buzz; zippy and pro flies are lessons it hasn't had yet.",
    ],
    play: {
      src: "/games/frog/index.html",
      title: "Frog",
      needs: "Watch it hunt, or click the pond to let a fly go. Lesson steps through hovering, drifting, buzzing, zippy and pro flies; Speed has a slow motion for the tongue. Its eyes shows the grey picture it hunts by, and Camera switches to behind it, orbiting or its own eye.",
    },
  },
  cipher: {
    id: "cipher",
    title: "Cipher",
    catalogue: "numpy_cipher_agents · after Abadi & Andersen, Google Brain, 2016",
    medium: "2026 · three small neural networks trained against each other in numpy, the way the 2016 paper did it · they run here in JavaScript",
    created: "2026-12-07T10:07",
    art: "cipher",
    tag: "Trained agents, Canvas",
    label: [
      "Three cubes in three rooms. The pink one, Alice, is handed a secret message, four bits, and a key, four more, and lights four lamps on a wire that runs over the hallway to the room on the other side. There the blue one, Bob, has the same key and has to say what the message was. In the hallway the purple one, Eve, sees the lamps too, but not the key, and has to guess. Alice and Bob win when Bob is right and Eve does no better than a coin flip; Eve wins by being right. Nobody told any of them what a cipher is.",
      "It began as three agents trained by reward alone, like the others here, and never got going: to use the key, Alice and Bob would have to start at the same moment, and every half step toward it scored worse than talking in plain sight, which Eve could read, or saying nothing at all, which they tried. So they were trained the way the paper that inspired them did it, with Bob's and Eve's mistakes flowing straight back through the lamps into Alice. In about twelve thousand steps of training they went from babbling, through a silence, to a code. Bob reads 98% of the bits (92% of whole messages) and Eve 53% (11%), where a coin flip gets 50% (6%); a new Eve, trained afterwards against the finished Alice, did about the same. It isn't the one-time pad, the textbook answer: each lamp mixes all four bits of the message with all four of the key.",
      "A second trio kept each key for eight rounds, with an Eve who remembers the last one. A reused key is fatal to the one-time pad, since one round of message and lamps gives the key away; Alice's code leaks less, and a new Eve reads 83% of the bits once a key comes round again. All three networks run here in plain JavaScript, with their weights copied out: Key switches between the two trios, Brain steps back through training, and You're Eve hands you the hallway.",
    ],
    links: [
      { label: "The 2016 paper: Learning to Protect Communications with Adversarial Neural Cryptography (arXiv)", href: "https://arxiv.org/abs/1610.06918" },
      { label: "Training code (numpy)", href: "https://github.com/afewvowels/numpy_cipher_agents" },
      { label: "The Unity scene, and the ML-Agents runs that stalled", href: "https://github.com/afewvowels/unity_ml-agents_exhibits/tree/main/unity_ml-agents_exhibits/Assets/Exhibits/Cipher" },
    ],
    play: {
      src: "/games/cipher/index.html",
      title: "Cipher",
      needs: "Watch them pass messages; Key switches between a new key every round and one kept for eight, and Brain steps back through training. You're Eve hides the message and the key: guess from the lamps, then Guess. Code book shows Alice's whole code for the current key.",
    },
  },
  "capture-the-flag": {
    id: "capture-the-flag",
    title: "Capture the Flag",
    catalogue: "python_ctf_league",
    medium: "2026 · Python, numba and PyTorch, trained with PPO and self-play in a league spread over a dozen home computers · the trained network runs here in JavaScript",
    created: "2026-12-08T10:05",
    art: "ctf",
    tag: "Trained agents, Canvas",
    label: [
      "Two teams of cubes on a walled field, blue on the left and red on the right, each with a flag and a jail. Take the other team's flag and bring it back over the middle line to win. On their side of the line you can be tagged: get caught next to a defender and you go to their jail, and wait there until a teammate runs in and touches it, which frees everyone inside. Every player on both teams runs the same brain. Four times a second each one looks at the fifteen by fifteen squares around it, with anything behind a wall hidden, at a blurrier picture of the wider field, and at a compass to both flags and the enemy jail, and chooses one of seventeen moves: stand still, or step in one of eight directions, walking or starting a two-second sprint.",
      "It was trained in plain Python rather than a game engine, thousands of games at once, so that a fleet of mini PCs, an old tower with two graphics cards and a desktop could all help. They played as a league, each machine training its own brain against the others' older copies, with a few machines doing nothing but refereeing matches to keep an Elo score. The first try went 138 million steps without a single capture: a flag that pays only when it gets home is too rare a reward to find by accident. A small fee for getting closer to the flag, a pickup from the next square over and easy lessons first, three a side with few walls, fixed that. The next loophole was jail: freeing your teammates paid more than getting caught cost, so a team could profit from being tagged and rescued on purpose, until the rescue was paid less than the tag.",
      "In all the league played about fourteen billion steps. This brain, from the desktop's graphics card, was its champion: about 2.6 billion steps in, rated 2703, it beat the next best machines' brains six games in seven, though they had trained longer, because it reads its view through a small convolutional network rather than a flat one. Here it runs in plain JavaScript, its 99,000 numbers stored at half precision. It learned at eight a side, but it plays any size from four to thirty. Sure takes its top choice each time, Dice rolls its moves from its odds the way it played in training, and You play hands you a blue player.",
    ],
    links: [
      { label: "Training code (Python)", href: "https://github.com/afewvowels/python_ctf_league" },
    ],
    play: {
      src: "/games/capture-the-flag/index.html",
      title: "Capture the Flag",
      needs: "Watch them play; Teams sets the size, from four to thirty a side. You play takes Blue 1 (W/A/S/D or the arrows, two at once for diagonals, hold Shift to sprint). Click a player to see what it sees; View switches between 3D and flat, and Camera between orbiting, the stand, overhead and following. Drag to turn the orbit, scroll to zoom.",
    },
  },
  painter: {
    id: "painter",
    title: "Painter",
    catalogue: "torch_painter_agent · unity_ml-agents_exhibits · Painter",
    medium: "2026 · three brains for one job, all trained with PPO: two in plain PyTorch with the whole world on the graphics card, one in Unity ML-Agents · all run here in JavaScript",
    created: "2026-12-09T12:40",
    art: "painter",
    tag: "Trained agents, Canvas",
    label: [
      "A made-up landscape, sky, sun, mountains, hills, a lake, trees and houses, built from boxes, ovals and peaks in eight colours on a canvas 36 pixels wide and 64 tall, the shape of a phone screen. A trained brain copies it onto a blank canvas with a limited number of strokes. Each stroke is two choices: first it dips its brush in one of the colours it still needs, then it picks a shape and where the shape goes, on a grid two pixels square. It sees both pictures, which pixels are still wrong, and, for each colour, how much is still missing in every row and column. It's paid for how much closer each stroke brings the copy, half the credit for pixels and half for getting each colour right, so the little sun counts as much as the sky.",
      "It took a few tries. The first brains placed their boxes freely and got stuck painting everything sky; boxes on a grid fixed that. Three runs went by before anyone noticed the brain's eyes were plugged into nothing: a sensor saved in the wrong file, so it was painting blind. Then it found that one decision for paint and box together let it settle on a stroke that cost nothing, sky over sky, again and again. Choosing the paint first, and a small fee for a stroke that changes nothing, ended that. It learned in lessons, from a few plain blocks up to whole villages.",
      "There are three brains, and you can watch them side by side. The ML-Agents one (painter-05) learned in Unity, 60 million strokes over a day. PyTorch 2 (torch-02) learned the same rules rewritten in plain PyTorch, thousands of canvases on the graphics card at once, with a brain built for the job, one that lines its box up with the brush grid and picks the second edge knowing the first. It got through the same 60 million in under three hours and paints Village scenes 92% alike at 32 strokes, against 83%. Both still missed trunks and roofs: on a grid two pixels square they don't fit. PyTorch 3 (torch-03) paints on a grid one pixel square, and to begin with it had a teacher as well as its reward: the strokes each landscape was actually built from, which show how a tree goes together, trunk then leaves. It trained for 100 million steps overnight. Partway through, it turned out it had hurried through the early lessons and never learned what to paint first with only a few strokes, so it spent the rest of the night practising short paintings too. It paints Village scenes 92% alike at 16 strokes, against 90% for PyTorch 2 and 85% for ML-Agents, and 67% with only four. Here each brain takes its top choice. They were trained to spend every stroke they're given, so once one has painted all it can, it fills the rest with tiny marks that undo each other. So when its best stroke would make the copy worse, or only undo an earlier one, it rolls from its own odds, the way it did in training, and if nothing it rolls helps either, it puts the brush down and the painting is finished, however many strokes are left. Paintings are in colour slots, not colours, so Recolor repaints them in a new palette, and Save wallpaper draws them at 1080 by 1920.",
    ],
    links: [
      { label: "Training code (PyTorch)", href: "https://github.com/afewvowels/torch_painter_agent" },
      { label: "The Unity scene and its ML-Agents runs", href: "https://github.com/afewvowels/unity_ml-agents_exhibits/tree/main/unity_ml-agents_exhibits/Assets/Exhibits/Painter" },
    ],
    play: {
      src: "/games/painter/index.html",
      title: "Painter",
      needs: "Downloads each brain when it's first picked: 4.4 MB for PyTorch 3, 4 MB for PyTorch 2, 2.9 MB for ML-Agents. Brain switches between the three and all three side by side; Strokes sets how many they get, from 3 to 96; Scene runs from plain blocks to villages. Save wallpaper downloads the painting at phone size.",
    },
  },
  walker: {
    id: "walker",
    unity: "Walker",
    title: "Walker",
    catalogue: "unity_ml-agents_exhibits · Walker",
    medium: "2026 · Unity ML-Agents, C#, PhysX, trained with PPO · runs here as a Unity WebGL build",
    created: "2026-12-06T13:03",
    art: "walker",
    tag: "Trained agent, Unity WebGL",
    label: [
      "A plaster mannequin of fourteen jointed pieces, hips to forearms, with no animation at all. Fifteen times a second a network reads how every piece is moving and where the red marker is, and sets a target angle and a strength for each of thirteen joints; the physics does the rest. Click the floor to move the marker, and choose how fast it should go.",
      "It learned to walk in four tries, and each one found a way round the rules. The first was paid for heading at the marker with its head, so it shuffled sideways with its neck turned and its back leaning far back. The second had to face the marker with its hips and stand up straight, so it planted one foot and dragged itself along with the other. The third was paid for taking turns with its feet, so it took three tiny hitches a second and kept on dragging. The fourth only counted a step that moved the foot a quarter of a metre toward the marker. After thirty million steps it walked, but only ever at one pace; a fifth run kept changing the speed it was asked for, and taught it to pivot, hurry and slow down on command.",
      "The other agents here run in small JavaScript copies of their worlds. This one can't: its body lives in Unity's physics engine, so this is Unity itself, built for the web, brain and all.",
    ],
    play: {
      src: "/games/walker/index.html",
      title: "Walker",
      needs: "A 15 MB download. Click or tap the floor to move the red marker; Stroll, Walk and Run set its pace, and Reset stands it up again. It gets back up by itself a moment after a fall.",
    },
  },
  sailboat: {
    id: "sailboat",
    title: "Sailboat",
    catalogue: "jax_neat_sailboat_evolution",
    medium: "2026 · NEAT, written for it in Python and JAX, evolved on the desktop's graphics card · the physics and the evolved networks run here in JavaScript and WebGL",
    created: "2026-12-10T13:41",
    art: "sailboat",
    tag: "Evolved agent, WebGL",
    label: [
      "A small sailing dinghy on a block of open sea, sailed by a network nobody wrote. Ten times a second it reads eighteen numbers: the wind it feels and the true wind, where the next mark is and how far, its speed forward and sideways, how fast it's turning, how far it's heeled, and where its sheet, centreboard and crew are. It sets four controls: the helm, the sheet, the centreboard and where the crew sits. The sea is a small physics model of a dinghy. The sail, the board and the rudder are wings, the hull drags and then planes, gusts and shifts come and go, waves push it about, and it heels against its crew until, pushed too far, it capsizes.",
      "It wasn't trained like the other agents here; it was evolved. Two thousand tiny random networks race, the best breed, and now and then a mutation adds a neuron or a connection, so a brain grows only as much as helps (NEAT, written for this rather than borrowed, after the library meant for it vanished). The races ran on the desktop's graphics card, the whole population at once, about two seconds a generation: three-minute courses of four marks, the first straight upwind, where a boat can't point. The first random brains drifted backwards. By generation 100 one had found out how to zigzag up to the mark, tacking.",
      "Then it stalled. Moved to rougher seas, half the races in waves a metre or more, it barely improved, until the mutations were made gentler and the brains were allowed memory: links that feed back what a neuron was a tenth of a second earlier, so a skipper can stick to a plan through the waves. The best one now leans on 23 of them. Cut them and its score falls by more than half, and in big seas it barely reaches a mark. Generation steps along its single line of descent, from the first random brain to generation 1,518, about an hour and a half of evolving in all.",
    ],
    links: [
      { label: "Evolution code (Python and JAX)", href: "https://github.com/afewvowels/jax_neat_sailboat_evolution" },
    ],
    play: {
      src: "/games/sail/index.html",
      title: "Sailboat",
      needs: "Watch it sail; drag to turn the block, scroll to zoom. Generation steps along its evolution, and Skipper hands you the helm (arrow keys steer and trim, R and F raise and lower the board, Q and E move the crew). The wind dial, Wind, Shifts, Gusts and Waves set the weather; Course switches between free roam, where it picks its own targets (or click the water), and a buoy race.",
    },
  },
  "board-builders": {
    id: "board-builders",
    title: "Board Builders",
    catalogue: "python_board_builders",
    medium: "2026 · Python and PyTorch, two networks trained together with PPO, in stages · both run here in JavaScript",
    created: "2026-12-11T17:01",
    art: "boardbuilders",
    tag: "Trained agents, SVG",
    label: [
      "Two networks build a small computer together, and neither can do it alone. The Builder sees the board: up to six sockets on a three by two grid, the circuit traces joining some of them, the job the computer has to run, and how much power and heat it may use. The Parts Room sees the shelf: a dozen or so parts, each a rock, paper, scissors, lizard or Spock, each with its own power, heat and performance. A socket takes two of the five, a part that beats the job runs twice as well, and across a trace a part that beats its neighbour earns half as much again. Go over the power budget and the whole build browns out.",
      "All they can say to each other is eight symbols, three at a time, four turns in all, and nobody told them what any symbol means. Then the Builder orders a part for each socket and the Parts Room picks one from the shelf. They were trained together, paid only for how close each build came to the best one possible, so a language had to appear before they could beat guessing. The first pair talked one way: the Parts Room answered every message with the same two symbols. With the Builder ordering and the Parts Room filling, they began to talk both ways, the Builder mostly about the job and the Parts Room about what was in stock, but neither ever mentioned power, so they kept browning out. A lesson of puzzles where only the budget mattered gave them words for it.",
      "Most of what they say changes with every puzzle, but a few words are fixed. A Builder message that ends in Steps, Ring almost always means the power budget is tight; one that ends in Curl, Kite, that it's roomy. This pair, after about thirteen million puzzles and some fifteen hours on the desktop, builds about 80 percent of the best possible on average. Scramble their messages and that falls to about 65; working blind, with no conversation at all, it would be about 40. Here both networks, about 350,000 numbers at half precision, run in plain JavaScript.",
    ],
    links: [
      { label: "Training code (PyTorch)", href: "https://github.com/afewvowels/python_board_builders" },
    ],
    play: {
      src: "/games/board-builders/index.html",
      title: "Board Builders",
      needs: "Watch them talk and build, a new puzzle every few seconds. Scramble their messages swaps every symbol for a random one on the way; Show the best build puts the best possible build on the board after theirs; Notes points out the few messages we can read. Space pauses, N starts a new puzzle, S scrambles.",
    },
  },
  "utopia-galaxy": {
    id: "utopia-galaxy",
    title: "Utopia*",
    catalogue: "nextjs_utopia_galaxy_com · utopiagalaxy.com",
    medium: "2026 · Next.js on Vercel, a Markdown wiki, and a galaxy generated in Python",
    art: "utopia",
    tag: "Website, wiki and map",
    label: [
      "A shared universe for shows made by AI, and the website that keeps its records. The galaxy is ancient, and its map runs the other way round from the usual one: the outer rim is the settled paradise, crowded and calm, run by vast, patient minds that offer every being a perfect life, on their terms. The middle is the frontier. Near the black hole at the centre, its tides break warp travel, the minds lose their reach, and people still live, scrap, cheat and die the old way. The asterisk is the fine print: terms and conditions apply.",
      "utopiagalaxy.com has a front page, a map of the galaxy you can pan, zoom and search (click any star for its details; the picture and every charted system are generated by a Python script), and a wiki that grows as the setting is decided. Every fact on it carries a tag for how firm it is: setting, draft, canon once it has been shown in an episode, rumor if only a character said it, and retconned if a later episode contradicts it. The first show planned is a bounty-of-the-week space western. Nothing has aired yet.",
    ],
    play: { src: "https://utopiagalaxy.com", title: "Utopia*", needs: "The site, live.", site: true },
    links: [
      { label: "utopiagalaxy.com", href: "https://utopiagalaxy.com" },
      { label: "The galaxy map", href: "https://utopiagalaxy.com/map" },
      { label: "The wiki", href: "https://utopiagalaxy.com/wiki" },
    ],
  },
  "lower-pemmican": {
    id: "lower-pemmican",
    title: "Lower Pemmican",
    catalogue: "nextjs_lower_pemmican_com · lowerpemmican.com",
    medium: "2026 · Next.js on Vercel · a fictional town's own website, and the setting for AI-written news, radio and TV",
    art: "pemmican",
    tag: "Website, fiction",
    label: [
      "A river town that doesn't exist, with a website that insists it does. Lower Pemmican sits in old steel country, deliberately left off any map: the mills along the river built it, the Harrow family gave it its parks, a free library and a Civic Club, whose bell has been rung at six o'clock every evening since 1914 (nobody has ever heard it), and the fog still comes up off the river most mornings. lowerpemmican.com is the town's own site, earnest and a little dated, with town notices, places to visit and a short history. One door at the back, About this site, admits it's all made up.",
      "The town is the shared setting for a set of AI experiments being built around it: PemNet, the community board everyone calls Kook Net, where AI townspeople post; the Lower Pemmican Herald, a daily paper; 1313 AM, whose overnight call-in show is Dead Air with Delia Mercer; and a sitcom about the station. The people, businesses and history are invented, written from a town bible kept by hand, and much of what the town says will be written and performed by AI models.",
    ],
    play: { src: "https://lowerpemmican.com", title: "Lower Pemmican", needs: "The town's site, live.", site: true },
    links: [{ label: "lowerpemmican.com", href: "https://lowerpemmican.com" }],
  },
  "cats-dogs-frogs": {
    id: "cats-dogs-frogs",
    title: "Cats, Dogs & Frogs",
    catalogue: "nextjs_cats_dogs_frogs · catsdogsandfrogs.com",
    medium: "2021, rebuilt 2026 · Next.js on Vercel and TypeScript, card art drawn in code and dithered to black and white",
    art: "cards",
    tag: "Website, card game",
    label: [
      "A card game designed for cards with e-ink screens, the kind that keep their picture with the power off, tapped together to play. Each player has three cards, hand and table together, and 15 health. Once a turn you tap the deck in the middle of the table and it deals a fresh card from your own deck onto one of your three, swapping it or filling a blank. Creatures go from your face-up hand into play, block attacks on you, and attack together; a used ability goes blank until your next turn. There are three factions, cats, dogs and frogs, ten cards each.",
      "catsdogsandfrogs.com plays it in the browser, against the computer or with the computer playing both sides while you watch. The cards look like the hardware: pink, yellow and green shells around grey screens, art drawn in code and dithered to black and white, and the flash and faint ghost of an e-ink refresh. It began in 2021 as a card editor and has been rebuilt as a static site; a few rules are the demo's own so that it plays well, such as attacked creatures hitting back, and the cards are still being balanced.",
    ],
    play: { src: "https://www.catsdogsandfrogs.com", title: "Cats, Dogs & Frogs", needs: "The site, live: play the computer or watch it play itself.", site: true },
    links: [
      { label: "catsdogsandfrogs.com", href: "https://www.catsdogsandfrogs.com" },
      { label: "Every card", href: "https://www.catsdogsandfrogs.com/cards" },
      { label: "Code on GitHub", href: "https://github.com/afewvowels/nextjs_cats_dogs_frogs" },
    ],
  },
  "mayan-long-count": {
    id: "mayan-long-count",
    title: "Mayan Long Count",
    catalogue: "nextjs_mayan_long_count · mayanlongcount.com",
    medium: "2026 · Next.js on Vercel and TypeScript, the numerals drawn in code as SVG; dates by the GMT correlation (584283)",
    art: "longcount",
    tag: "Website, calendar and clock",
    label: [
      "Today's date in the Long Count, the running tally of days the Classic Maya carved on their monuments. December 23, 2026 is 13.0.14.3.15: thirteen baktuns, no katuns, fourteen tuns, three uinals and fifteen days since the count began in August 3114 BC. Each place is a stacked numeral, the highest on top, where a dot is one, a bar is five and a shell is zero, one of the earliest true zeros anywhere. Beside it are the day's names in the 260-day and 365-day calendars, with their signs traced from Sylvanus Morley's drawings of 1915.",
      "Under it runs a clock in the same numerals: the hours and minutes, the day cut into twentieths of twentieths, or the seconds since 1970 in pure base twenty, eight digits tall. When a digit passes nineteen it collapses into a shell and a dot drops onto the place above, so the clock teaches carrying just by running. It is all drawn to look like a pen-and-ink plate from an old textbook, wobbling a little like a cartoon, with captions for each number, a converter for any date, a chalkboard theme and a full-screen wall mode for a spare tablet or monitor. Calendar wheels and a mossy jungle version are still to come.",
    ],
    play: { src: "https://mayanlongcount.com", title: "Mayan Long Count", needs: "The site, live: today's date and the clock.", site: true },
    links: [
      { label: "mayanlongcount.com", href: "https://mayanlongcount.com" },
      { label: "Wall clock (Unix time)", href: "https://mayanlongcount.com/wall?show=unix" },
      { label: "Code on GitHub", href: "https://github.com/afewvowels/nextjs_mayan_long_count" },
    ],
  },
};

/** The galleries as hung by hand. GALLERIES, below, is what's on the walls today */
const HUNG: Gallery[] = [
  {
    slug: "ai-playground",
    number: "01",
    name: "AI Playground",
    summary: "Small agents, trained at home with Unity ML-Agents.",
    /* In the order they were made, oldest first; `rotation` rehangs them daily */
    works: ["chameleon", "cube-guy", "doom-clone", "infinite-road", "parking-lot", "biplane", "maze", "line-follower"],
    plinths: [2],
    floorPlinths: true,
    archive: ["fingerspell", "lightbulb", "soccer-twos", "frog", "walker", "cipher", "capture-the-flag", "painter", "sailboat", "board-builders"],
    rotation: { from: "2026-12-07" },
    plan: { x: 20, y: 20, w: 270, h: 132 },
  },
  {
    slug: "games-and-mods",
    number: "02",
    name: "Games & Mods",
    summary: "Factorio mods and small browser games.",
    works: ["weplay", "tiny-planets", "assignment-04", null, "beam-library", null, null, null],
    plinths: [3],
    floorPlinths: true,
    plan: { x: 310, y: 20, w: 270, h: 132 },
  },
  {
    slug: "3d-and-animation",
    number: "03",
    name: "3D & Animation",
    summary: "Modelling, rendering and medical animation.",
    works: ["bottle", "shatter", "swell", "cumulus", "ember", null],
    plinths: [1, 2, 3, 4],
    plan: { x: 20, y: 175, w: 270, h: 132 },
  },
  {
    slug: "web-projects",
    number: "04",
    name: "Web Projects",
    summary: "Experiments that live on the internet.",
    works: [null, null, "utopia-galaxy", "lower-pemmican", "cats-dogs-frogs", "mayan-long-count"],
    plan: { x: 310, y: 175, w: 270, h: 132 },
  },
];

/** Today, as "YYYY-MM-DD" in New York. next.config.mjs fixes it when the site is built (MUSEUM_DAY), so
    the server and the browser agree; the daily rebuild (.github/workflows/daily-rotation.yml) moves it on. */
export const MUSEUM_DAY: string | undefined = process.env.MUSEUM_DAY || undefined;

const byCreated = (a: string, b: string) => (WORKS[a]?.created ?? "").localeCompare(WORKS[b]?.created ?? "");
const dayNumber = (d: string) => Math.round(Date.parse(`${d}T00:00:00Z`) / 86_400_000);

/**
 * A rotating gallery as it hangs on `day`. Its works and archive are pooled and put in the order they
 * were made; on `rotation.from` the walls show the oldest, slot by slot clockwise, and each day after
 * the run moves on by one: the oldest on view goes into the archive and the next newer one comes out,
 * wrapping round to the oldest again after the newest. Works in progress (`wrapped`) stay in the
 * archive. A gallery without `rotation`, or with no more works than slots, keeps its hand hanging
 * (sorted, for a rotating one).
 */
export function rotate(g: Gallery, day: string | undefined = MUSEUM_DAY): Gallery {
  if (!g.rotation || !day) return g;
  const slots = g.floorPlinths ? 8 : 6; // slotCount, which is defined further down
  const ids = [...g.works, ...(g.archive ?? [])].filter((id): id is string => !!id && !!WORKS[id]);
  const held = ids.filter((id) => WORKS[id].wrapped);
  const pool = ids.filter((id) => !WORKS[id].wrapped).sort(byCreated);
  if (pool.length <= slots)
    return { ...g, works: [...pool, ...Array<null>(slots - pool.length).fill(null)], archive: held };
  const n = pool.length;
  const start = (((dayNumber(day) - dayNumber(g.rotation.from)) % n) + n) % n;
  const works = Array.from({ length: slots }, (_, i) => pool[(start + i) % n]);
  const archive = [...pool.filter((id) => !works.includes(id)), ...held];
  return { ...g, works, archive };
}

export const GALLERIES: Gallery[] = HUNG.map((g) => rotate(g));

export const ENTRANCE = GALLERIES[0];

export function getGallery(slug: string): Gallery | undefined {
  return GALLERIES.find((g) => g.slug === slug);
}

export const galleryHref = (g: Gallery) => (g === ENTRANCE ? "/" : `/galleries/${g.slug}`);

/** The site's own repo, and the Unity project the trained agents come from (both public) */
export const SITE_REPO = "https://github.com/afewvowels/nextjs_keithbsmithcom";
export const UNITY_REPO = "https://github.com/afewvowels/unity_ml-agents_exhibits";

/**
 * Links to a work's code on GitHub, straight to its folder: the browser version in this repo's
 * public/games/<folder> (from its `play.src`), and for a trained agent its training project in
 * the Unity repo's Assets/Exhibits/<unity>.
 */
export function sourceLinks(w: Work): Link[] {
  const out: Link[] = [];
  const web = w.play && /^\/games\/([^/]+)\//.exec(w.play.src);
  if (web) out.push({ label: w.unity ? "Web version" : "Code on GitHub", href: `${SITE_REPO}/tree/main/public/games/${web[1]}` });
  if (w.unity) {
    out.push({
      label: "Unity training project",
      href: `${UNITY_REPO}/tree/main/unity_ml-agents_exhibits/Assets/Exhibits/${w.unity}`,
    });
  }
  return out;
}

export const archiveHref = (g: Gallery) => `/galleries/${g.slug}/archive`;

/** Works kept in a gallery's archive */
export const archivedIn = (g: Gallery) => (g.archive ?? []).map((id) => WORKS[id]).filter(Boolean);

/** One row of an archive's list: a work, and whether it is out on the gallery's walls */
export type ArchiveItem = { work: Work; onView: boolean };

/** An archive's list: the gallery's works on view first, then the archived ones */
export const archiveItems = (g: Gallery): ArchiveItem[] => [
  ...worksIn(g).map((work) => ({ work, onView: true })),
  ...archivedIn(g).map((work) => ({ work, onView: false })),
];

export const slotCount = (g: Gallery) => (g.floorPlinths ? 8 : 6);

export const isPlinth = (g: Gallery, i: number) =>
  SLOTS[i].wall === "floor" || (g.plinths ?? []).includes(i);

export function workAt(g: Gallery, i: number): Work | null {
  const id = g.works[i];
  return id ? (WORKS[id] ?? null) : null;
}

/** Works hung in a gallery, in slot order */
export const worksIn = (g: Gallery) =>
  g.works.slice(0, slotCount(g)).filter((id): id is string => !!id).map((id) => WORKS[id]);

/** What the panel says about an empty spot */
export function reservedWork(g: Gallery, i: number): Work {
  const s = SLOTS[i];
  const where = { left: "left wall", right: "right wall", back: "back wall", floor: "middle of the room" }[s.wall];
  const plinth = isPlinth(g, i);
  const kind = s.wall === "floor" ? "Floor plinth" : plinth ? "Wall plinth" : "Frame";
  return {
    id: `spot-${i + 1}`,
    title: "Reserved",
    catalogue: `${kind}, ${where}`,
    medium: "Open spot",
    art: "",
    tag: plinth ? "For an object" : "",
    label: [plinth ? "An empty snowglobe, waiting for an object to seal inside." : "This frame is waiting for a work."],
  };
}

/** URL hash for a slot: the work's id, or spot-N for an empty one */
export const slotHash = (g: Gallery, i: number) => g.works[i] ?? `spot-${i + 1}`;

export function slotFromHash(g: Gallery, hash: string): number {
  const n = slotCount(g);
  const byWork = g.works.slice(0, n).indexOf(hash);
  if (byWork >= 0) return byWork;
  const m = /^spot-(\d+)$/.exec(hash);
  const i = m ? Number(m[1]) - 1 : -1;
  return i >= 0 && i < n ? i : -1;
}

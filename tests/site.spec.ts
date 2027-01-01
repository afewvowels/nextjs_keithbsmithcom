import { test, expect, type Page } from "@playwright/test";
import { GALLERIES, WORKS, rotate } from "../lib/museum";

/** Collects console errors and uncaught exceptions so a test can assert there were none. */
function watchForErrors(page: Page) {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(err.message));
  return errors;
}

/* Vercel Analytics loads its script from /_vercel/insights/, which only exists on Vercel. Served
   locally it would 404 and log a console error, so the tests answer it with an empty script. */
test.beforeEach(async ({ page }) => {
  await page.route("**/_vercel/insights/**", (route) =>
    route.fulfill({ status: 200, contentType: "application/javascript", body: "" }),
  );
  /* the note for phone visitors starts closed, so it never covers what a test taps
     (its own test opens a fresh browser) */
  await page.addInitScript(() => {
    try {
      localStorage.setItem("museum:phone-note", "seen");
    } catch {}
  });
});

const panel = (page: Page) => page.locator("aside.panel");

test("the entrance is Gallery 01, the AI Playground, with works on the walls", async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto("/");
  await expect(page.locator(".where")).toHaveText(/Gallery 01 · AI Playground/);
  await expect(page.locator(".room .work").first()).toBeAttached();

  /* Games & Mods is Gallery 02 */
  await page.goto("/galleries/games-and-mods");
  await expect(page.locator(".where")).toHaveText(/Gallery 02 · Games & Mods/);
  await expect(page.getByRole("button", { name: "WePlay" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Tiny Planets" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("clicking a work opens its label panel and catalogue", async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto("/galleries/games-and-mods");
  await page.getByRole("button", { name: "WePlay" }).click();
  await expect(panel(page)).toHaveClass(/open/);
  await expect(panel(page).getByRole("heading", { name: "WePlay", level: 2 })).toBeVisible();
  await expect(panel(page).locator(".feat li")).toHaveCount(10);
  await expect(page).toHaveURL(/#weplay$/);

  await page.keyboard.press("ArrowRight");
  await expect(panel(page).getByRole("heading", { name: "Tiny Planets", level: 2 })).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(panel(page)).not.toHaveClass(/open/);
  expect(errors).toEqual([]);
});

test("the map walks you to another gallery", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Map", exact: true }).click();
  await page.getByRole("button", { name: "Gallery 03, 3D & Animation" }).click();
  await expect(page).toHaveURL(/\/galleries\/3d-and-animation$/);
  await expect(page.locator(".where")).toHaveText(/Gallery 03/);
});

test("a link with a work's hash walks straight up to it", async ({ page }) => {
  await page.goto("/galleries/games-and-mods#tiny-planets");
  await expect(panel(page)).toHaveClass(/open/);
  await expect(panel(page).getByRole("heading", { name: "Tiny Planets", level: 2 })).toBeVisible();
});

test("phones get the flat gallery instead of the room", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.locator(".flat")).toBeVisible();
  await expect(page.locator(".museum")).toBeHidden();
  await expect(page.getByRole("heading", { name: "AI Playground", level: 1 })).toBeVisible();
});

test("a game keeps playing when the window crosses the phone breakpoint, both ways", async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto("/galleries/ai-playground#doom-clone");
  await panel(page).getByRole("button", { name: "▶ Play" }).click();
  const theatre = page.locator(".theatre");
  await expect(theatre).toHaveClass(/on/);

  // narrow: the room is hidden, but the screening room fills the screen with its Close bar
  await page.setViewportSize({ width: 390, height: 760 });
  await expect(page.locator(".museum")).toBeHidden();
  await expect(theatre).toBeVisible();
  await expect(theatre.getByRole("button", { name: "Close" })).toBeVisible();
  const phone = await page.locator(".theatre iframe").boundingBox();
  expect(phone?.width).toBe(390);

  // wide again: back in its window over the room
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(theatre).toHaveClass(/on/);
  await expect(page.locator(".museum")).toBeVisible();
  await theatre.getByRole("button", { name: "Close" }).click();
  await expect(theatre).not.toHaveClass(/on/);
  await expect(panel(page)).toHaveClass(/open/);
  expect(errors).toEqual([]);
});

test("phones play in the screening room too, with a way out", async ({ page }) => {
  const errors = watchForErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/galleries/ai-playground");
  await page.locator("#doom-clone").getByRole("button", { name: "▶ Play" }).click();
  const theatre = page.locator(".theatre");
  await expect(theatre).toHaveClass(/on/);
  await expect(page).toHaveURL(/\/galleries\/ai-playground$/);   // not off to the bare game page
  await theatre.getByRole("button", { name: "Close" }).click();
  await expect(theatre).not.toHaveClass(/on/);
  await expect(page.locator(".flat")).toBeVisible();
  expect(errors).toEqual([]);
});

test("on phones, a game's picture plays it too", async ({ page }) => {
  const errors = watchForErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/galleries/ai-playground");
  await page.locator("#doom-clone").getByRole("button", { name: "Play Doom Clone" }).click();
  const theatre = page.locator(".theatre");
  await expect(theatre).toHaveClass(/on/);
  await theatre.getByRole("button", { name: "Close" }).click();
  await expect(theatre).not.toHaveClass(/on/);
  // only games get a playable picture
  const rows = await page.locator(".flat-work").evaluateAll((els) =>
    els.map((e) => [!!e.querySelector(".fr.playable"), !!e.querySelector(".play-btn")]),
  );
  for (const [picture, button] of rows) expect(picture).toBe(button);
  expect(errors).toEqual([]);
});

test("unknown rooms are a 404 with the empty plinth", async ({ page }) => {
  const res = await page.goto("/galleries/inventory-system");
  expect(res?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
});

test("Assignment 04 plays in the screening room, and Escape closes it", async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto("/galleries/games-and-mods#assignment-04");
  await expect(panel(page).getByRole("heading", { name: "Assignment 04", level: 2 })).toBeVisible();
  await panel(page).getByRole("button", { name: "▶ Play" }).click();

  const theatre = page.locator(".theatre");
  await expect(theatre).toHaveClass(/on/);
  const game = page.frameLocator(".theatre iframe");
  await expect(game.locator("canvas#game")).toBeAttached();
  await expect(game.locator("#start")).toBeAttached();

  // the game has focus, and passes Escape up to the museum
  await game.locator("canvas#game").click();
  await page.keyboard.press("Escape");
  await expect(theatre).not.toHaveClass(/on/);
  await expect(panel(page)).toHaveClass(/open/);
  expect(errors).toEqual([]);
});

test("the AI Playground hangs the Chameleon, with a Play button", async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto("/galleries/ai-playground#chameleon");
  await expect(page.locator(".where")).toHaveText(/Gallery 01/);
  await expect(panel(page)).toHaveClass(/open/);
  await expect(panel(page).getByRole("heading", { name: "Chameleon", level: 2 })).toBeVisible();
  await expect(panel(page).getByRole("button", { name: "▶ Play" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("the Chameleon's Unity build is served as a static page", async ({ page }) => {
  const res = await page.goto("/games/chameleon/index.html");
  expect(res?.status()).toBe(200);
  await expect(page).toHaveTitle("Chameleon");
  await expect(page.getByRole("button", { name: "Randomize" })).toBeAttached();
});

test("Cube Guy plays in the screening room", async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto("/galleries/ai-playground#cube-guy");
  await expect(panel(page).getByRole("heading", { name: "Cube Guy", level: 2 })).toBeVisible();
  await panel(page).getByRole("button", { name: "▶ Play" }).click();
  await expect(page.locator(".theatre")).toHaveClass(/on/);
  const arena = page.frameLocator(".theatre iframe");
  await expect(arena.locator("canvas#gl")).toBeAttached();
  await expect(arena.getByRole("button", { name: "New game" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".theatre")).not.toHaveClass(/on/);
  expect(errors).toEqual([]);
});

test("the Doom Clone plays in the screening room", async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto("/galleries/ai-playground#doom-clone");
  await expect(panel(page).getByRole("heading", { name: "Doom Clone", level: 2 })).toBeVisible();
  await panel(page).getByRole("button", { name: "▶ Play" }).click();
  await expect(page.locator(".theatre")).toHaveClass(/on/);
  const game = page.frameLocator(".theatre iframe");
  await expect(game.locator("canvas#view")).toBeAttached();
  await expect(game.getByRole("button", { name: "New level" })).toBeVisible();
  // two agents: Level 2 brings the ammo readout
  await expect(game.getByRole("button", { name: "Level 1" })).toHaveAttribute("aria-pressed", "true");
  await game.getByRole("button", { name: "Level 2" }).click();
  await expect(game.getByRole("button", { name: "Level 2" })).toHaveAttribute("aria-pressed", "true");
  await expect(game.locator("#ammo")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".theatre")).not.toHaveClass(/on/);
  expect(errors).toEqual([]);
});

test("Infinite Road drives in the screening room", async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto("/galleries/ai-playground#infinite-road");
  await expect(panel(page).getByRole("heading", { name: "Infinite Road", level: 2 })).toBeVisible();
  await panel(page).getByRole("button", { name: "▶ Play" }).click();
  await expect(page.locator(".theatre")).toHaveClass(/on/);
  const game = page.frameLocator(".theatre iframe");
  await expect(game.locator("canvas#gl")).toBeAttached();
  await expect(game.getByRole("button", { name: "New road" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".theatre")).not.toHaveClass(/on/);
  expect(errors).toEqual([]);
});

test("the Biplane flies in the screening room", async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto("/galleries/ai-playground#biplane");
  await expect(panel(page).getByRole("heading", { name: "Biplane", level: 2 })).toBeVisible();
  await panel(page).getByRole("button", { name: "▶ Play" }).click();
  await expect(page.locator(".theatre")).toHaveClass(/on/);
  const game = page.frameLocator(".theatre iframe");
  await expect(game.locator("canvas#gl")).toBeAttached();
  await expect(game.getByRole("button", { name: "New sky" })).toBeVisible();
  await expect(game.locator("#score")).toContainText("rings");
  await page.keyboard.press("Escape");
  await expect(page.locator(".theatre")).not.toHaveClass(/on/);
  expect(errors).toEqual([]);
});

test("the Line Follower drives in the screening room, and you can draw it some tape", async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto("/galleries/ai-playground#line-follower");
  await expect(panel(page).getByRole("heading", { name: "Line Follower", level: 2 })).toBeVisible();
  await panel(page).getByRole("button", { name: "▶ Play" }).click();
  await expect(page.locator(".theatre")).toHaveClass(/on/);
  const game = page.frameLocator(".theatre iframe");
  await expect(game.locator("canvas#floor")).toBeAttached();
  await expect(game.locator("#score")).toContainText("along the tape");
  await game.getByRole("button", { name: "Clear" }).click();
  await expect(game.getByRole("button", { name: "Draw" })).toHaveAttribute("aria-pressed", "true");
  const box = await page.locator(".theatre iframe").boundingBox();
  if (!box) throw new Error("no screening room");
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  await page.mouse.move(cx - 150, cy);
  await page.mouse.down();
  for (let i = 1; i <= 24; i++) await page.mouse.move(cx - 150 + i * 12, cy + Math.sin(i / 4) * 40);
  await page.mouse.up();
  await expect(game.locator("#status")).toContainText("Your tape: 1 strip");
  await game.getByRole("button", { name: "Shapes" }).click();
  await expect(game.locator("#status")).toContainText("Figure 8");
  await page.keyboard.press("Escape");
  await expect(page.locator(".theatre")).not.toHaveClass(/on/);
  expect(errors).toEqual([]);
});

test("the Maze sits on a floor plinth and explores in the screening room", async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto("/galleries/ai-playground#maze");
  await expect(panel(page).getByRole("heading", { name: "Maze", level: 2 })).toBeVisible();
  /* every wall work here is framed: the only snowglobes are on the two floor plinths */
  await expect(page.locator(".room .globe")).toHaveCount(2);
  await panel(page).getByRole("button", { name: "▶ Play" }).click();
  await expect(page.locator(".theatre")).toHaveClass(/on/);
  const game = page.frameLocator(".theatre iframe");
  await expect(game.locator("canvas#maze")).toBeAttached();
  await expect(game.locator("#score")).toContainText("maze 1");
  await game.getByRole("button", { name: "Teacher" }).click();
  await expect(game.locator("#status")).toContainText("Teacher view");
  await game.getByRole("button", { name: "Size: 10 × 10" }).click();
  await expect(game.locator("#status")).toContainText("12 × 12");
  await page.keyboard.press("Escape");
  await expect(page.locator(".theatre")).not.toHaveClass(/on/);
  expect(errors).toEqual([]);
});

test("the game is served as a static page for phones", async ({ page }) => {
  const res = await page.goto("/games/assignment-04/index.html");
  expect(res?.status()).toBe(200);
  await expect(page).toHaveTitle("Assignment 04");
});

test("Tiny Planets opens in the screening room", async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto("/galleries/games-and-mods#tiny-planets");
  await panel(page).getByRole("button", { name: "▶ Play" }).click();
  await expect(page.locator(".theatre")).toHaveClass(/on/);
  const planet = page.frameLocator(".theatre iframe");
  await expect(planet.locator("canvas#gl")).toBeAttached();
  await expect(planet.getByRole("button", { name: "Randomize" })).toBeVisible();
  await page.locator(".theatre").getByRole("button", { name: "Close" }).click();
  await expect(page.locator(".theatre")).not.toHaveClass(/on/);
  expect(errors).toEqual([]);
});

test("Beam Library opens in the screening room", async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto("/galleries/games-and-mods#beam-library");
  await expect(panel(page).getByRole("heading", { name: "Beam Library", level: 2 })).toBeVisible();
  await panel(page).getByRole("button", { name: "▶ Play" }).click();
  await expect(page.locator(".theatre")).toHaveClass(/on/);
  const demo = page.frameLocator(".theatre iframe");
  await expect(demo.locator("canvas#gl")).toBeAttached();
  await demo.getByRole("button", { name: /void/ }).click();
  await expect(demo.locator("h1#name")).toHaveText("void");
  await page.keyboard.press("Escape");
  await expect(page.locator(".theatre")).not.toHaveClass(/on/);
  expect(errors).toEqual([]);
});

test("Shatter opens in the screening room and breaks when clicked", async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto("/galleries/3d-and-animation#shatter");
  await expect(panel(page).getByRole("heading", { name: "Shatter", level: 2 })).toBeVisible();
  await panel(page).getByRole("button", { name: "▶ Play" }).click();
  await expect(page.locator(".theatre")).toHaveClass(/on/);
  const piece = page.frameLocator(".theatre iframe");
  await expect(piece.locator("canvas#gl")).toBeAttached();
  await piece.getByRole("button", { name: /The Enemy/ }).click();
  await expect(piece.locator("h1#name")).toHaveText("The Enemy");
  // the form's centre hangs a little above the middle of the frame: click it and it comes apart
  const canvas = piece.locator("canvas#gl");
  const box = await canvas.boundingBox();
  // the new form scales in for about a second and ignores clicks until it has landed, so keep clicking
  await expect(async () => {
    await canvas.click({ position: { x: box!.width / 2, y: box!.height * 0.4 } });
    await expect(piece.locator("p#desc")).toContainText(/Broken into \d+ pieces/, { timeout: 2000 });
  }).toPass({ timeout: 15000 });
  await page.keyboard.press("Escape");
  await expect(page.locator(".theatre")).not.toHaveClass(/on/);
  expect(errors).toEqual([]);
});

test("Bottle hangs in 3D & Animation, and Play tumbles the real bottle", async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto("/galleries/3d-and-animation#bottle");
  await expect(panel(page).getByRole("heading", { name: "Bottle", level: 2 })).toBeVisible();
  await panel(page).getByRole("button", { name: "▶ Play" }).click();
  await expect(page.locator(".theatre")).toHaveClass(/on/);
  const piece = page.frameLocator(".theatre iframe");
  await expect(piece.locator("canvas#gl")).toBeAttached();
  await expect(piece.locator("button#liquid")).toHaveText("Wine");
  await piece.locator("button#liquid").click();
  await expect(piece.locator("button#liquid")).toHaveText("Whiskey");
  await page.keyboard.press("Escape");
  await expect(page.locator(".theatre")).not.toHaveClass(/on/);
  expect(errors).toEqual([]);
});

test("plinths hold snowglobes, and walking up to one gives it a shake", async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto("/galleries/games-and-mods");
  await expect(page.locator(".room .globe")).toHaveCount(3);

  // spot-7 is the left floor plinth, empty for now
  await page.goto("/galleries/games-and-mods#spot-7");
  await expect(panel(page)).toHaveClass(/open/);
  await expect(panel(page).getByRole("heading", { name: "Reserved", level: 2 })).toBeVisible();
  const close = page.locator(".crisp");
  await expect(close).toHaveClass(/snowglobe/);
  await expect(close).toHaveClass(/shake/);
  await expect(close.locator(".flake")).toHaveCount(16);
  expect(errors).toEqual([]);
});

test("snow falls only from November through February", async ({ page }) => {
  // snowglobes only: the water, cloud and flame drawings share the .globe-svg class
  const globes = page.locator(".room .globe-svg:has(.flake)"), snowing = page.locator(".room .globe-svg.snowing");
  await page.clock.setFixedTime(new Date("2027-07-04T12:00:00"));
  await page.goto("/galleries/games-and-mods");
  await expect(globes.first()).toBeAttached();
  await expect(snowing).toHaveCount(0);

  await page.clock.setFixedTime(new Date("2027-01-15T12:00:00"));
  await page.goto("/galleries/games-and-mods");
  await expect(globes.first()).toBeAttached();
  await expect(snowing).toHaveCount(await globes.count());

  // the URL can force it either way
  await page.goto("/galleries/games-and-mods?snow=0");
  await expect(globes.first()).toBeAttached();
  await expect(snowing).toHaveCount(0);
});

test("Ember burns on its plinth as a drawing, and Play lights the real fire", async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto("/galleries/3d-and-animation");
  // one plinth still holds a snowglobe (Shatter); Ember's holds the burning orb
  await expect(page.locator(".room .globe .flame-svg")).toHaveCount(1);
  await expect(page.locator(".room .globe .water-svg")).toHaveCount(1);
  await expect(page.locator(".room .globe .cloud-svg")).toHaveCount(1);
  await expect(page.locator(".room .globe .flame-svg animate").first()).toBeAttached();

  await page.goto("/galleries/3d-and-animation#ember");
  await expect(panel(page).getByRole("heading", { name: "Ember", level: 2 })).toBeVisible();
  const close = page.locator(".crisp");
  await expect(close.locator(".flame-svg")).toBeAttached();
  await expect(close).toHaveClass(/shake/);

  await panel(page).getByRole("button", { name: "▶ Play" }).click();
  await expect(page.locator(".theatre")).toHaveClass(/on/);
  const fire = page.frameLocator(".theatre iframe");
  await expect(fire.locator("canvas#gl")).toBeAttached();
  await expect(fire.getByRole("button", { name: /Stoke/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".theatre")).not.toHaveClass(/on/);
  expect(errors).toEqual([]);
});

test("Swell stands on its plinth as a block of sea, and Play sets the waves rolling", async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto("/galleries/3d-and-animation#swell");
  await expect(panel(page).getByRole("heading", { name: "Swell", level: 2 })).toBeVisible();
  const close = page.locator(".crisp");
  await expect(close.locator(".water-svg")).toBeAttached();
  await expect(close).toHaveClass(/shake/);

  await panel(page).getByRole("button", { name: "▶ Play" }).click();
  await expect(page.locator(".theatre")).toHaveClass(/on/);
  const sea = page.frameLocator(".theatre iframe");
  await expect(sea.locator("canvas#gl")).toBeAttached();
  await sea.locator("#k-sea").fill("4");
  await expect(sea.locator("h1#name")).toHaveText("Storm");
  await page.keyboard.press("Escape");
  await expect(page.locator(".theatre")).not.toHaveClass(/on/);
  expect(errors).toEqual([]);
});

test("Cumulus floats over its plinth as a drawing, and Play brings up the real cloud", async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto("/galleries/3d-and-animation#cumulus");
  await expect(panel(page).getByRole("heading", { name: "Cumulus", level: 2 })).toBeVisible();
  const close = page.locator(".crisp");
  await expect(close.locator(".cloud-svg")).toBeAttached();
  await expect(close).toHaveClass(/shake/);

  await panel(page).getByRole("button", { name: "▶ Play" }).click();
  await expect(page.locator(".theatre")).toHaveClass(/on/);
  const sky = page.frameLocator(".theatre iframe");
  await expect(sky.locator("canvas#gl")).toBeAttached();
  await sky.locator("#k-weather").fill("4");
  await expect(sky.locator("h1#name")).toHaveText("Thunderstorm");
  await page.keyboard.press("Escape");
  await expect(page.locator(".theatre")).not.toHaveClass(/on/);
  expect(errors).toEqual([]);
});

test("clicking a work you're looking at plays it", async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto("/galleries/ai-playground#cube-guy");
  await expect(panel(page).getByRole("heading", { name: "Cube Guy", level: 2 })).toBeVisible();
  await expect(page.locator(".crisp")).toHaveClass(/on/);
  await page.getByRole("button", { name: "Cube Guy" }).first().click({ force: true });
  await expect(page.locator(".theatre")).toHaveClass(/on/);
  await expect(page.locator(".theatre h2")).toHaveText("Cube Guy");
  expect(errors).toEqual([]);
});

test("one click on a work that plays starts it, and closing it leaves you at the work with its label", async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto("/galleries/ai-playground");
  await page.getByRole("button", { name: "Cube Guy" }).first().click({ force: true });
  await expect(page.locator(".theatre")).toHaveClass(/on/);
  await expect(page.locator(".theatre h2")).toHaveText("Cube Guy");
  await page.keyboard.press("Escape");
  await expect(page.locator(".theatre")).not.toHaveClass(/on/);
  await expect(panel(page).getByRole("heading", { name: "Cube Guy", level: 2 })).toBeVisible();
  /* Previous/Next only walk round the room, they don't start every game they pass */
  await panel(page).getByRole("button", { name: "Next work" }).click();
  await expect(page.locator(".theatre")).not.toHaveClass(/on/);
  expect(errors).toEqual([]);
});

test("one click on a work that doesn't play walks up to its label", async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto("/galleries/games-and-mods");
  await page.getByRole("button", { name: "WePlay" }).first().click({ force: true });
  await expect(panel(page).getByRole("heading", { name: "WePlay", level: 2 })).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(page.locator(".theatre")).not.toHaveClass(/on/);
  expect(errors).toEqual([]);
});

test("one click on a web project previews the site, with a link to open it in its own tab", async ({ page }) => {
  const errors = watchForErrors(page);
  await page.route(/lowerpemmican\.com/, (r) => r.fulfill({ contentType: "text/html", body: "<h1>Lower Pemmican</h1>" }));
  await page.goto("/galleries/web-projects");
  await page.getByRole("button", { name: "Lower Pemmican" }).first().click({ force: true });
  /* the camera walks up to it first, then the screening room opens */
  await expect(page.locator(".theatre")).not.toHaveClass(/on/);
  await expect(page.locator(".theatre")).toHaveClass(/on/);
  await expect(page.locator(".theatre iframe")).toHaveAttribute("src", "https://lowerpemmican.com");
  await expect(page.locator(".theatre").getByRole("link", { name: /Open in a new tab/ })).toHaveAttribute("href", "https://lowerpemmican.com");
  await page.locator(".theatre").getByRole("button", { name: "Close" }).click();
  await expect(panel(page).getByRole("button", { name: "▶ Preview site" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("the floor plan has the office, which is the About page with a contact form", async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto("/galleries/web-projects");
  await page.getByRole("button", { name: "Map", exact: true }).click();
  const office = page.getByRole("link", { name: /The office/ });
  await expect(office).toHaveAttribute("href", "/about");
  await office.click();
  await expect(page).toHaveURL(/\/about$/);
  await expect(page.getByRole("heading", { name: "Keith B. Smith", level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Contact", level: 2 })).toBeVisible();

  /* the message goes to the API (answered here, so a test never sends anything to Telegram) */
  let posted = "";
  await page.route("**/api/contact", async (route) => {
    posted = route.request().postData() ?? "";
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true }) });
  });
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByRole("status")).toHaveText("Write a message first.");
  await page.getByLabel("Your name").fill("A visitor");
  await page.getByLabel("Message").fill("Hello from the tests");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByRole("status")).toHaveText(/Sent\. Thank you/);
  expect(posted).toContain("Hello from the tests");
  await expect(page.getByLabel("Message")).toHaveValue("");
  expect(errors).toEqual([]);
});

test("the contact API turns away an empty message, and humours robots without sending", async ({ request }) => {
  const empty = await request.post("/api/contact", { headers: { Accept: "application/json" }, multipart: { message: "  " } });
  expect(empty.status()).toBe(400);
  expect(await empty.json()).toEqual({ ok: false, error: "empty" });
  /* the hidden field filled in: told it worked, but nothing is sent */
  const robot = await request.post("/api/contact", {
    headers: { Accept: "application/json" },
    multipart: { message: "buy now", website: "http://spam.example" },
  });
  expect(await robot.json()).toEqual({ ok: true });
  /* without JavaScript, the form post comes back to the About page */
  const plain = await request.post("/api/contact", { multipart: { message: "" }, maxRedirects: 0 });
  expect(plain.status()).toBe(303);
  expect(plain.headers()["location"]).toContain("/about?error=empty");
});

test("phones reach the About page from the gallery list", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/galleries/web-projects");
  await expect(page.locator(".flat-nav").getByRole("link", { name: /About & contact/ })).toHaveAttribute("href", "/about");
});

test("phones get a note that the museum is a building, and it stays closed once closed", async ({ browser }, info) => {
  const context = await browser.newContext({ baseURL: info.project.use.baseURL, viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await page.route("**/_vercel/insights/**", (route) => route.fulfill({ status: 200, contentType: "application/javascript", body: "" }));
  await page.goto("/galleries/web-projects");
  const note = page.getByRole("complementary", { name: "About visiting on a phone" });
  await expect(note).toBeVisible();
  await expect(note).toContainText("laptop or desktop");
  await note.getByRole("button", { name: "Got it" }).click();
  await expect(note).toHaveCount(0);
  await page.reload();
  await page.waitForTimeout(2000);
  await expect(note).toHaveCount(0);
  await context.close();
});

test("the phone note stays out of the way on a desktop, even in list view", async ({ page }) => {
  await page.addInitScript(() => localStorage.removeItem("museum:phone-note"));
  await page.goto("/galleries/web-projects");
  await page.waitForTimeout(2000);
  await expect(page.locator(".phone-note")).toBeHidden();
  await page.getByRole("button", { name: /Switch to list view/ }).click();
  await expect(page.locator(".phone-note")).toBeHidden();
});

test("doorways at either side lead to the next galleries, looping round", async ({ page }) => {
  const errors = watchForErrors(page);
  /* the doorways straddle the screen's edge, so they're reached the keyboard's way: focus, then Enter */
  const through = async (name: string) => {
    await page.getByRole("button", { name }).focus();
    await page.keyboard.press("Enter");
  };
  await page.goto("/");
  /* Gallery 01's left doorway loops round to 04, its right one leads to 02 */
  await expect(page.getByRole("button", { name: "Doorway to Gallery 04, Web Projects" })).toBeAttached();
  await through("Doorway to Gallery 02, Games & Mods");
  await expect(page).toHaveURL(/\/galleries\/games-and-mods$/);
  await expect(page.locator(".where")).toHaveText(/Gallery 02/);
  await through("Doorway to Gallery 01, AI Playground");
  await expect(page).toHaveURL(/\/$/);
  await page.goto("/galleries/web-projects");
  await through("Doorway to Gallery 01, AI Playground");
  await expect(page).toHaveURL(/\/$/);
  expect(errors).toEqual([]);
});

test("the archive has a closed door, which swings open on the way through", async ({ page }) => {
  await page.goto("/galleries/games-and-mods");
  const door = page.getByRole("button", { name: "Door to the archive of Gallery 02" });
  await expect(door.locator(".leaf")).toBeAttached();
  await door.click();
  await expect(door).toHaveClass(/open/);
  await expect(page).toHaveURL(/\/galleries\/games-and-mods\/archive$/);
});

/* ---------- the archives ---------- */

test("a gallery's back door leads to its archive, and its door leads back", async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto("/galleries/ai-playground");
  await page.getByRole("button", { name: "Door to the archive of Gallery 01" }).click();
  await expect(page).toHaveURL(/\/galleries\/ai-playground\/archive$/);
  await expect(page.locator(".where")).toHaveText(/Gallery 01 · AI Playground · Archive/);

  await page.getByRole("button", { name: "Doorway back into Gallery 01, AI Playground" }).click();
  /* Gallery 01 is the entrance, so its address is the home page */
  await expect(page).toHaveURL(/^https?:\/\/[^/]+\/$/);
  expect(errors).toEqual([]);
});

test("the archive's racks list the works on view, then the archived ones", async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto("/galleries/ai-playground/archive");
  /* the racks are one target; the keyboard reaches them through a stand-in button */
  await page.getByRole("button", { name: "The racks: browse this gallery's archive" }).focus();
  await page.keyboard.press("Enter");
  await expect(panel(page)).toHaveClass(/open/);
  await expect(panel(page).locator("h3")).toHaveText(["On view in Gallery 01", "Archived works"]);
  await expect(panel(page).locator(".list").first().locator("button")).toHaveCount(8);
  await expect(panel(page).locator(".list").nth(1).getByRole("button", { name: /Lightbulb/ })).toBeVisible();

  /* picking one shows it framed and switches the panel to it (On view starts folded while the
     archive holds works, so unfold it first) */
  await panel(page).locator("details.arc-list summary").first().click();
  await panel(page).getByRole("button", { name: /Parking Lot/ }).click();
  await expect(panel(page).getByRole("heading", { name: "Parking Lot", level: 2 })).toBeVisible();
  await expect(page).toHaveURL(/#parking-lot$/);
  await expect(page.locator(".preview")).toHaveClass(/playable/);

  await page.keyboard.press("Escape");
  await expect(panel(page).getByRole("heading", { name: "The Archive", level: 2 })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(panel(page)).not.toHaveClass(/open/);
  expect(errors).toEqual([]);
});

test("a work on view in the archive plays from its framed preview", async ({ page }) => {
  await page.goto("/galleries/ai-playground/archive#doom-clone");
  await expect(panel(page).getByRole("heading", { name: "Doom Clone", level: 2 })).toBeVisible();
  await expect(panel(page).getByRole("link", { name: /walk to it in Gallery 01/ })).toHaveAttribute(
    "href",
    "/#doom-clone",
  );
  await expect(page.locator(".preview")).toHaveClass(/on/);
  await page.locator(".preview").click();
  await expect(page.locator(".theatre")).toHaveClass(/on/);
});

test("the Parking Lot parks in the screening room, and its drivers can be swapped", async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto("/galleries/ai-playground#parking-lot");
  await expect(panel(page).getByRole("heading", { name: "Parking Lot", level: 2 })).toBeVisible();
  await expect(page.getByRole("button", { name: "Parking Lot" }).first()).toBeAttached();
  await panel(page).getByRole("button", { name: "▶ Play" }).click();
  await expect(page.locator(".theatre")).toHaveClass(/on/);
  const game = page.frameLocator(".theatre iframe");
  await expect(game.locator("canvas#gl")).toBeAttached();
  await expect(game.getByRole("button", { name: "New lot" })).toBeVisible();
  await game.getByRole("button", { name: "Maniac" }).click();
  await expect(game.getByRole("button", { name: "Maniac" })).toHaveAttribute("aria-pressed", "true");
  await expect(game.locator("#score")).toContainText("launched");
  await page.keyboard.press("Escape");
  await expect(page.locator(".theatre")).not.toHaveClass(/on/);
  expect(errors).toEqual([]);
});

test("the archive's title opens the map, which shows each gallery with its archive", async ({ page }) => {
  await page.goto("/galleries/ai-playground/archive");
  await page.getByRole("button", { name: /open the map/ }).click();
  await expect(page.locator(".map")).toHaveClass(/on/);
  await expect(page.locator(".plan .rm.arc")).toHaveCount(4);
  await expect(page.getByRole("button", { name: "Archive of Gallery 01 (AI Playground), you are here" })).toBeVisible();
  await page.getByRole("button", { name: "Archive of Gallery 02 (Games & Mods)" }).click();
  await expect(page).toHaveURL(/\/galleries\/games-and-mods\/archive$/);
});

test("narrow windows get one long rack and no door in the archive", async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 1000 });
  await page.goto("/galleries/ai-playground/archive");
  await expect(page.locator(".archive .parcel").first()).toBeAttached();
  await expect(page.locator(".archive .door")).toHaveCount(0);
});

test("phones get the archive as two lists, Gallery and Archived", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/galleries/ai-playground/archive");
  await expect(page.locator(".flat-archive")).toBeVisible();
  await expect(page.locator(".flat-h")).toHaveText(["Gallery", "Archived"]);
  await expect(page.locator(".arc-item")).toHaveCount(16);
  await page.locator(".arc-item summary", { hasText: "Biplane" }).click();
  await expect(page.locator("#biplane .plate")).toBeVisible();
});

test("unknown archives are a 404", async ({ page }) => {
  const res = await page.goto("/galleries/inventory-system/archive");
  expect(res?.status()).toBe(404);
});

test("the gallery's title over the doorway opens the map", async ({ page }) => {
  await page.goto("/galleries/ai-playground");
  await page.getByRole("button", { name: "Gallery 01, AI Playground: open the map" }).click();
  await expect(page.locator(".map")).toHaveClass(/on/);
  await expect(page.getByRole("button", { name: "Gallery 01, AI Playground, you are here" })).toBeVisible();
});

/* ---------- Lightbulb, and the AI Playground's daily rotation ---------- */

test("the Lightbulb waits in the archive, and its two agents play in the screening room", async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto("/galleries/ai-playground/archive#lightbulb");
  await expect(panel(page).getByRole("heading", { name: "Lightbulb", level: 2 })).toBeVisible();
  await expect(page.locator(".preview")).toHaveClass(/playable/);
  await page.locator(".preview").click();
  await expect(page.locator(".theatre")).toHaveClass(/on/);
  const game = page.frameLocator(".theatre iframe");
  await expect(game.locator("canvas#room")).toBeAttached();
  await expect(game.locator("#paper")).toContainText("99.9%");
  await game.getByRole("button", { name: "You speak" }).click();
  await expect(game.locator("#status")).toContainText("You're the Speaker");
  await game.getByRole("button", { name: "Blink 2: off" }).click();
  await game.getByRole("button", { name: "Send" }).click();
  await expect(game.locator("#score")).toContainText("round 1", { timeout: 10_000 });
  await game.getByRole("button", { name: "Brain: Fluent" }).click();
  await expect(game.locator("#paper")).toContainText("95.8%");
  await page.keyboard.press("Escape");
  await expect(page.locator(".theatre")).not.toHaveClass(/on/);
  expect(errors).toEqual([]);
});

test("Fingerspell waits in the archive, and the hand spells what you type", async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto("/galleries/ai-playground/archive#fingerspell");
  await expect(panel(page).getByRole("heading", { name: "Fingerspell", level: 2 })).toBeVisible();
  await expect(page.locator(".preview")).toHaveClass(/playable/);
  await page.locator(".preview").click();
  await expect(page.locator(".theatre")).toHaveClass(/on/);
  const game = page.frameLocator(".theatre iframe");
  await expect(game.locator("canvas#gl")).toBeAttached();
  await expect(game.locator("#status")).toContainText("Spelling HELLO");
  await game.getByRole("textbox", { name: "Message to spell" }).fill("ok");
  await game.getByRole("button", { name: "Spell" }).click();
  await expect(game.locator("#status")).toContainText("Spelling OK");
  await expect(game.locator("#letter")).toHaveText(/^[OK]$/, { timeout: 5_000 });
  await game.getByRole("button", { name: "Teacher" }).click();
  await expect(game.getByRole("button", { name: "Teacher" })).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");
  await expect(page.locator(".theatre")).not.toHaveClass(/on/);
  expect(errors).toEqual([]);
});

test("Soccer Twos waits in the archive, and its four players take the pitch in the screening room", async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto("/galleries/ai-playground/archive#soccer-twos");
  await expect(panel(page).getByRole("heading", { name: "Soccer Twos", level: 2 })).toBeVisible();
  await expect(page.locator(".preview")).toHaveClass(/playable/);
  await page.locator(".preview").click();
  await expect(page.locator(".theatre")).toHaveClass(/on/);
  const game = page.frameLocator(".theatre iframe");
  await expect(game.locator("canvas#pitch")).toBeAttached();
  await expect(game.locator("#score")).toContainText("Blue");
  await expect(game.locator("#brainlabel")).toContainText("from scratch");   // game version 4: a blank brain, not soccer-06's
  await game.getByRole("button", { name: "Its eyes" }).click();
  await expect(game.locator("#eyes .row")).toHaveCount(19);                   // run 3, sidestep 3, turn 3, kick 8, sprint 2
  await game.getByRole("button", { name: "You play" }).click();
  await expect(game.locator("#status")).toContainText("You're Blue A");
  await game.getByRole("button", { name: "Brain: sure" }).click();
  await expect(game.getByRole("button", { name: "Brain: dice" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".theatre")).not.toHaveClass(/on/);
  expect(errors).toEqual([]);
});

test("Capture the Flag waits in the archive, and both teams take the field in the screening room", async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto("/galleries/ai-playground/archive#capture-the-flag");
  await expect(panel(page).getByRole("heading", { name: "Capture the Flag", level: 2 })).toBeVisible();
  await expect(page.locator(".preview")).toHaveClass(/playable/);
  await page.locator(".preview").click();
  await expect(page.locator(".theatre")).toHaveClass(/on/);
  const game = page.frameLocator(".theatre iframe");
  await expect(game.locator("canvas#arena")).toBeAttached();
  await expect(game.locator("#score")).toContainText("Blue");
  await expect(game.locator("#brainlabel")).toContainText("gpu-main");
  await game.getByRole("button", { name: "Teams: 8 v 8" }).click();
  await expect(game.getByRole("button", { name: "Teams: 12 v 12" })).toBeVisible();
  await game.getByRole("button", { name: "View: 3D" }).click();
  await expect(game.getByRole("button", { name: "View: 2D" })).toBeVisible();
  await game.getByRole("button", { name: "You play" }).click();
  await expect(game.locator("#status")).toContainText("You're Blue 1");
  await page.keyboard.press("Escape");
  await expect(page.locator(".theatre")).not.toHaveClass(/on/);
  expect(errors).toEqual([]);
});

test("the Painter waits in the archive, and its three brains paint in the screening room", async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto("/galleries/ai-playground/archive#painter");
  await expect(panel(page).getByRole("heading", { name: "Painter", level: 2 })).toBeVisible();
  await expect(page.locator(".preview")).toHaveClass(/playable/);
  await page.locator(".preview").click();
  await expect(page.locator(".theatre")).toHaveClass(/on/);
  const game = page.frameLocator(".theatre iframe");
  await expect(game.getByRole("button", { name: "Brain: PyTorch 3" })).toBeVisible();
  /* the newest PyTorch brain loads (4.4 MB) and paints its first strokes */
  await expect(game.locator("figcaption").first()).toContainText(/PyTorch 3\s*\d+%\s*[1-9]\d* of 24 strokes/, { timeout: 30_000 });
  for (const next of ["PyTorch 2", "ML-Agents", "All three"]) {
    await game.locator("#brainbtn").click();
    await expect(game.getByRole("button", { name: `Brain: ${next}` })).toBeVisible();
  }
  /* all three side by side, each painting */
  for (const name of ["PyTorch 3", "PyTorch 2", "ML-Agents"])
    await expect(game.locator("figcaption", { hasText: name })).toContainText(new RegExp(`${name}\\s*\\d+%\\s*[1-9]\\d* of 24 strokes`), { timeout: 30_000 });
  await game.getByRole("button", { name: "Scene: Village" }).click();
  await expect(game.getByRole("button", { name: "Scene: Blocks" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".theatre")).not.toHaveClass(/on/);
  expect(errors).toEqual([]);
});

test("the Frog waits in the archive, and hunts flies in the screening room", async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto("/galleries/ai-playground/archive#frog");
  await expect(panel(page).getByRole("heading", { name: "Frog", level: 2 })).toBeVisible();
  await expect(page.locator(".preview")).toHaveClass(/playable/);
  await page.locator(".preview").click();
  await expect(page.locator(".theatre")).toHaveClass(/on/);
  const game = page.frameLocator(".theatre iframe");
  await expect(game.locator("canvas#gl")).toBeAttached();
  await expect(game.getByRole("button", { name: "Lesson: Drift" })).toBeVisible();
  await game.getByRole("button", { name: "Add a fly" }).click();
  /* it catches one on its own within a few seconds */
  await expect(game.locator("#score")).toContainText(/[1-9]\d* fl(y|ies) ·/, { timeout: 20_000 });
  await game.getByRole("button", { name: "Lesson: Drift" }).click();
  await expect(game.getByRole("button", { name: "Lesson: Buzz" })).toBeVisible();
  await game.getByRole("button", { name: "Lesson: Buzz" }).click();
  await expect(game.locator("#status")).toContainText("new to it: it trained up to Buzz");
  await page.keyboard.press("Escape");
  await expect(page.locator(".theatre")).not.toHaveClass(/on/);
  expect(errors).toEqual([]);
});

test("the Walker waits in the archive, and walks to the marker in the screening room", async ({ page }) => {
  /* a 15 MB Unity WebGL build, run on the CPU's software WebGL in headless Chrome: give it time */
  test.setTimeout(150_000);
  const errors = watchForErrors(page);
  await page.goto("/galleries/ai-playground/archive#walker");
  await expect(panel(page).getByRole("heading", { name: "Walker", level: 2 })).toBeVisible();
  await expect(page.locator(".preview")).toHaveClass(/playable/);
  await page.locator(".preview").click();
  await expect(page.locator(".theatre")).toHaveClass(/on/);
  const game = page.frameLocator(".theatre iframe");
  await expect(game.locator("canvas#unity-canvas")).toBeAttached();
  /* the page's buttons wake up once Unity has loaded */
  await expect(game.getByRole("button", { name: "Run" })).toBeEnabled({ timeout: 100_000 });
  await expect(game.locator("#status")).toContainText("m/s", { timeout: 20_000 });
  await game.getByRole("button", { name: "Run" }).click();
  /* (" · down!" while it's getting up after a fall, so allow a moment) */
  await expect(game.locator("#status")).toContainText("3.0 m/s", { timeout: 20_000 });
  await page.keyboard.press("Escape");
  await expect(page.locator(".theatre")).not.toHaveClass(/on/);
  expect(errors).toEqual([]);
});

test("Cipher waits in the archive, and Alice, Bob and Eve pass messages in the screening room", async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto("/galleries/ai-playground/archive#cipher");
  await expect(panel(page).getByRole("heading", { name: "Cipher", level: 2 })).toBeVisible();
  await expect(page.locator(".preview")).toHaveClass(/playable/);
  await page.locator(".preview").click();
  await expect(page.locator(".theatre")).toHaveClass(/on/);
  const game = page.frameLocator(".theatre iframe");
  await expect(game.locator("canvas#room")).toBeAttached();
  await expect(game.locator("#paper")).toContainText("98.0%");
  await game.getByRole("button", { name: "You're Eve" }).click();
  await expect(game.locator("#status")).toContainText("Your turn, Eve", { timeout: 10_000 });
  await game.getByRole("button", { name: "Bit 1: off" }).click();
  await expect(game.getByRole("button", { name: "Bit 1: on" })).toBeVisible();
  await game.getByRole("button", { name: "Guess" }).click();
  await expect(game.locator("#score")).toContainText("round 1");
  await expect(game.locator("#status")).toContainText("The message was");
  await game.getByRole("button", { name: "Key: new every round" }).click();
  await expect(game.locator("#paper")).toContainText("74.6%");
  await page.keyboard.press("Escape");
  await expect(page.locator(".theatre")).not.toHaveClass(/on/);
  expect(errors).toEqual([]);
});

/** Plays `n` rounds of the Cipher page's own round logic (its step() function) in one go, and tallies them.
    Each step(5) call finishes the stage it's in, so 800 rounds take a fraction of a second. */
async function playCipher(page: Page, n: number) {
  return page.evaluate(`(() => {
    resetScore();
    const keys = new Set();
    let newKey = 0, same = 0, eveNew = 0, eveSame = 0, eveSameExact = 0;
    for (let i = 0; i < 50 * ${n} && rounds < ${n}; i++) {
      const before = rounds;
      step(5);
      if (rounds === before) continue;
      keys.add(key);
      if (sameKey) { same++; eveSame += bitsRight(eveG, msg); eveSameExact += eveG === msg ? 1 : 0; }
      else { newKey++; eveNew += bitsRight(eveG, msg); }
    }
    return { rounds, bob: bobSum / (rounds * 4), eve: eveSum / (rounds * 4), distinctKeys: keys.size, newKey, same,
      eveOnNew: newKey ? eveNew / (newKey * 4) : 0, eveOnSame: same ? eveSame / (same * 4) : 0,
      eveExactOnSame: same ? eveSameExact / same : 0 };
  })()`) as Promise<{ rounds: number; bob: number; eve: number; distinctKeys: number; newKey: number; same: number;
    eveOnNew: number; eveOnSame: number; eveExactOnSame: number }>;
}

test("Cipher with a new key every round: Bob reads Alice, Eve is near a coin flip", async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto("/games/cipher/index.html");
  await expect(page.getByRole("button", { name: "Key: new every round" })).toBeVisible();
  const r = await playCipher(page, 800);
  expect(r.rounds).toBe(800);
  /* every round is a new key, so Eve never gets to use last round */
  expect(r.same).toBe(0);
  expect(r.distinctKeys).toBe(16);
  /* trained: Bob 98.0% of bits, Eve 52.7% (a coin flip: 50%) */
  expect(r.bob).toBeGreaterThan(0.95);
  expect(r.eve).toBeGreaterThan(0.44);
  expect(r.eve).toBeLessThan(0.6);
  expect(errors).toEqual([]);
});

test("Cipher's held key is really held: it changes every 8 rounds, and Eve reads the repeats", async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto("/games/cipher/index.html");
  await page.getByRole("button", { name: "Key: new every round" }).click();
  await expect(page.getByRole("button", { name: "Key: kept 8 rounds" })).toBeVisible();
  const r = await playCipher(page, 800);
  expect(r.rounds).toBe(800);
  /* a new key on rounds 1, 9, 17, ...: 100 new keys, 700 repeats (once, the key never moved on and Eve
     was never told it repeated, so she sat at a coin flip) */
  expect(r.newKey).toBe(100);
  expect(r.same).toBe(700);
  expect(r.distinctKeys).toBeGreaterThan(8);
  /* trained: Bob 93.8% of bits; Eve 52.2% on a key's first round, 74.6% (41.3% of whole messages) once it's reused */
  expect(r.bob).toBeGreaterThan(0.88);
  expect(r.eveOnNew).toBeLessThan(0.62);
  expect(r.eveOnSame).toBeGreaterThan(0.68);
  expect(r.eveExactOnSame).toBeGreaterThan(0.3);
  expect(errors).toEqual([]);
});

test("the Sailboat waits in the archive, and its evolved skipper sails in the screening room", async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto("/galleries/ai-playground/archive#sailboat");
  await expect(panel(page).getByRole("heading", { name: "Sailboat", level: 2 })).toBeVisible();
  await expect(page.locator(".preview")).toHaveClass(/playable/);
  await page.locator(".preview").click();
  await expect(page.locator(".theatre")).toHaveClass(/on/);
  const game = page.frameLocator(".theatre iframe");
  await expect(game.locator("canvas#gl")).toBeAttached();
  /* it opens with the newest skipper sailing */
  await expect(game.locator("#ainote")).toContainText("Generation 1518");
  await expect(game.locator("#k-ai")).toHaveAttribute("aria-pressed", "true");
  await expect(game.locator("#pos")).toContainText("AI gen 1518");
  /* the first random brain is in the picker too */
  await game.locator("#k-gen").selectOption({ index: 0 });
  await expect(game.locator("#ainote")).toContainText("Generation 1 ");
  await game.locator("#k-you").click();
  await expect(game.locator("#k-you")).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");
  await expect(page.locator(".theatre")).not.toHaveClass(/on/);
  expect(errors).toEqual([]);
});

test("Board Builders waits in the archive, and the Builder and the Parts Room talk in the screening room", async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto("/galleries/ai-playground/archive#board-builders");
  await expect(panel(page).getByRole("heading", { name: "Board Builders", level: 2 })).toBeVisible();
  await expect(page.locator(".preview")).toHaveClass(/playable/);
  await page.locator(".preview").click();
  await expect(page.locator(".theatre")).toHaveClass(/on/);
  const game = page.frameLocator(".theatre iframe");
  await expect(game.locator("svg#board")).toBeAttached();
  await expect(game.locator("#brainlabel")).toContainText("bb-05");
  await expect(game.locator("#shelf .part").first()).toBeVisible();
  /* the Builder speaks first: three symbols */
  await expect(game.locator("#glyphs0 .g")).toHaveCount(3);
  await game.getByRole("button", { name: "Speed: 1×" }).click();
  await expect(game.getByRole("button", { name: "Speed: 2×" })).toBeVisible();
  await game.getByRole("button", { name: "Scramble their messages" }).click();
  await expect(game.getByRole("button", { name: "Scramble their messages" })).toHaveAttribute("aria-pressed", "true");
  await game.getByRole("button", { name: "New puzzle" }).click();
  await expect(game.locator("#glyphs0 .heard")).toBeAttached();
  await page.keyboard.press("Escape");
  await expect(page.locator(".theatre")).not.toHaveClass(/on/);
  expect(errors).toEqual([]);
});

test("the AI Playground rehangs itself daily, in the order the works were made", () => {
  const g = GALLERIES.find((x) => x.slug === "ai-playground")!;
  const day0 = rotate(g, "2026-12-07");
  expect(day0.works).toEqual(["chameleon", "cube-guy", "doom-clone", "infinite-road", "parking-lot", "biplane", "maze", "line-follower"]);
  expect(day0.archive).toEqual(["walker", "soccer-twos", "fingerspell", "lightbulb", "frog", "cipher", "capture-the-flag", "painter", "sailboat", "board-builders"]);
  /* each day the oldest on view goes into the archive and the next newer one comes out */
  const day1 = rotate(g, "2026-12-08");
  expect(day1.works[0]).toBe("cube-guy");
  expect(day1.works[7]).toBe("walker");
  expect(day1.archive).toEqual(["chameleon", "soccer-twos", "fingerspell", "lightbulb", "frog", "cipher", "capture-the-flag", "painter", "sailboat", "board-builders"]);
  /* eighteen works, so it comes round again every eighteen days */
  expect(rotate(g, "2026-12-25").works).toEqual(day0.works);
  /* every work on the walls or in the archive, never both, never twice */
  for (let d = 7; d < 30; d++) {
    const r = rotate(g, `2026-12-${String(d).padStart(2, "0")}`);
    const all = [...r.works, ...(r.archive ?? [])];
    expect(new Set(all).size).toBe(18);
    expect(all.every((id) => id && WORKS[id])).toBe(true);
  }
  /* works in progress stay wrapped in the archive */
  WORKS["test-parcel"] = { ...WORKS.lightbulb, id: "test-parcel", created: "2026-12-01T00:00", wrapped: true };
  const withParcel = rotate({ ...g, archive: ["lightbulb", "test-parcel"] }, "2026-12-10");
  expect(withParcel.works).not.toContain("test-parcel");
  expect(withParcel.archive).toContain("test-parcel");
  delete WORKS["test-parcel"];
  /* the other galleries don't rotate */
  for (const other of GALLERIES.filter((x) => x !== g)) expect(rotate(other, "2026-12-10")).toBe(other);
});

/* ---------- search engines ---------- */

test("the sitemap lists every gallery and its archive, and robots.txt points to it", async ({ request }) => {
  const sitemap = await (await request.get("/sitemap.xml")).text();
  expect(sitemap).toContain("<loc>https://keithbsmith.com</loc>");
  expect(sitemap).toContain("<loc>https://keithbsmith.com/galleries/games-and-mods</loc>");
  expect(sitemap).toContain("<loc>https://keithbsmith.com/galleries/ai-playground/archive</loc>");
  expect(sitemap).toContain("<loc>https://keithbsmith.com/galleries/games-and-mods/archive</loc>");
  expect(sitemap).toContain("<loc>https://keithbsmith.com/about</loc>");
  const robots = await (await request.get("/robots.txt")).text();
  expect(robots).toContain("Sitemap: https://keithbsmith.com/sitemap.xml");
});

/* ---------- list view ---------- */

test("desktop visitors can switch to the list view and back, and it's remembered", async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto("/galleries/ai-playground");
  await page.getByRole("button", { name: /Switch to list view/ }).click();
  await expect(page.locator(".flat")).toBeVisible();
  await expect(page.locator(".museum")).toBeHidden();
  await expect(page.locator(".flat h1")).toBeFocused();

  /* remembered on the next page */
  await page.goto("/galleries/ai-playground/archive");
  await expect(page.locator(".flat-archive")).toBeVisible();
  await expect(page.locator(".archive")).toBeHidden();

  await page.getByRole("button", { name: "Switch back to the 3D room view" }).click();
  await expect(page.locator(".archive")).toBeVisible();
  await expect(page.locator(".archive .parcel").first()).toBeAttached();
  await expect(page.getByRole("button", { name: /Switch to list view/ })).toBeFocused();
  expect(errors).toEqual([]);
});

/* ---------- source links ---------- */

test("a trained agent's label links to its code on GitHub: the web version and the Unity project", async ({ page }) => {
  await page.goto("/galleries/ai-playground#chameleon");
  const p = panel(page);
  await expect(p.getByRole("link", { name: /Web version/ })).toHaveAttribute(
    "href",
    "https://github.com/afewvowels/nextjs_keithbsmithcom/tree/main/public/games/chameleon",
  );
  await expect(p.getByRole("link", { name: /Unity training project/ })).toHaveAttribute(
    "href",
    "https://github.com/afewvowels/unity_ml-agents_exhibits/tree/main/unity_ml-agents_exhibits/Assets/Exhibits/Chameleon",
  );
});

test("the plaque beside each doorway points through it: Archive from a gallery, Gallery from an archive", async ({ page }) => {
  await page.goto("/galleries/ai-playground");
  await expect(page.locator(".door-sign")).toHaveText("← ARCHIVE");
  await page.locator(".door-sign").click();
  await expect(page).toHaveURL(/\/galleries\/ai-playground\/archive$/);
  await expect(page.locator(".door-sign")).toHaveText("← GALLERY");
  await page.locator(".door-sign").click();
  await expect(page).toHaveURL(/^https?:\/\/[^/]+\/$/);
});

test("clicking a track light swings it round to face the other way", async ({ page }) => {
  await page.goto("/galleries/ai-playground");
  const light = page.locator(".can3").first();
  await expect(light).not.toHaveClass(/\br\b/);
  await light.click({ force: true });
  await expect(light).toHaveClass(/\br\b/);
  await expect(panel(page)).not.toHaveClass(/open/);
  await light.click({ force: true });
  await expect(light).not.toHaveClass(/\br\b/);
});

test("tabbing to a wall plinth's label lights up the plinth, like a floor plinth", async ({ page }) => {
  await page.goto("/galleries/3d-and-animation");
  for (let n = 0; n < 30; n++) {
    await page.keyboard.press("Tab");
    if (await page.evaluate(() => document.activeElement?.matches("button.tag[data-i]"))) break;
  }
  const i = await page.evaluate(() => (document.activeElement as HTMLElement).dataset.i);
  await expect(page.locator(`.ped.front.kfocus[data-i="${i}"]`)).toHaveCount(1);
  await expect(page.locator(`.ped.hot[data-i="${i}"]`).first()).toBeAttached();
});

test("the archive's two lists fold: On view starts folded when there are archived works, open when there are none", async ({ page }) => {
  await page.goto("/galleries/ai-playground/archive");
  await page.getByRole("button", { name: "The racks: browse this gallery's archive" }).focus();
  await page.keyboard.press("Enter");
  const lists = panel(page).locator("details.arc-list");
  await expect(lists.nth(0)).not.toHaveAttribute("open", "");
  await expect(lists.nth(1)).toHaveAttribute("open", "");
  await lists.nth(0).locator("summary").click();
  await expect(lists.nth(0).locator(".list button").first()).toBeVisible();

  await page.goto("/galleries/games-and-mods/archive");
  await page.getByRole("button", { name: "The racks: browse this gallery's archive" }).focus();
  await page.keyboard.press("Enter");
  await expect(panel(page).locator("details.arc-list").nth(0)).toHaveAttribute("open", "");
});

test("on phones, long labels fold to a few lines with Read more", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/galleries/ai-playground");
  const work = page.locator(".flat .flat-work").first();
  const text = work.locator(".clamp");
  const folded = await text.evaluate((e) => e.clientHeight);
  await work.getByRole("button", { name: "Read more" }).click();
  await expect(work.getByRole("button", { name: "Read less" })).toHaveAttribute("aria-expanded", "true");
  expect(await text.evaluate((e) => e.clientHeight)).toBeGreaterThan(folded);
});

test("Web Projects hangs Utopia*, Lower Pemmican, Cats, Dogs & Frogs and the Mayan Long Count, each linking to its site", async ({ page }) => {
  await page.goto("/galleries/web-projects#utopia-galaxy");
  await expect(panel(page).getByRole("heading", { name: "Utopia*", level: 2 })).toBeVisible();
  await expect(panel(page).getByRole("link", { name: /utopiagalaxy\.com/ })).toHaveAttribute("href", "https://utopiagalaxy.com");
  await page.goto("/galleries/web-projects#lower-pemmican");
  await expect(panel(page).getByRole("heading", { name: "Lower Pemmican", level: 2 })).toBeVisible();
  await expect(panel(page).getByRole("link", { name: /lowerpemmican\.com/ })).toHaveAttribute("href", "https://lowerpemmican.com");
  await page.goto("/galleries/web-projects#cats-dogs-frogs");
  await expect(panel(page).getByRole("heading", { name: "Cats, Dogs & Frogs", level: 2 })).toBeVisible();
  await expect(panel(page).getByRole("link", { name: /catsdogsandfrogs\.com/ })).toHaveAttribute("href", "https://www.catsdogsandfrogs.com");
  await expect(panel(page).getByRole("link", { name: "Code on GitHub" })).toHaveAttribute("href", "https://github.com/afewvowels/nextjs_cats_dogs_frogs");
  await page.goto("/galleries/web-projects#mayan-long-count");
  await expect(panel(page).getByRole("heading", { name: "Mayan Long Count", level: 2 })).toBeVisible();
  await expect(panel(page).getByRole("link", { name: /mayanlongcount\.com/ })).toHaveAttribute("href", "https://mayanlongcount.com");
  await expect(panel(page).getByRole("link", { name: "Code on GitHub" })).toHaveAttribute("href", "https://github.com/afewvowels/nextjs_mayan_long_count");
});

test("on phones, the Map button at the top jumps to the gallery and archive list", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/galleries/ai-playground");
  await page.locator(".flat").getByRole("link", { name: "Map" }).click();
  await expect(page).toHaveURL(/#galleries$/);
  await expect(page.locator("#galleries")).toBeInViewport();
});

test("every page has a meta description and a visible h1", async ({ page }) => {
  for (const path of ["/", "/galleries/games-and-mods", "/galleries/ai-playground/archive", "/about", "/games/maze/index.html"]) {
    await page.goto(path);
    await expect(page.locator('meta[name="description"]'), path).toHaveAttribute("content", /\w{3}.{20,}/);
    await expect(page.locator("h1:visible"), path).toHaveCount(1);
  }
});

test("home and About pages describe Keith as a Person for search engines", async ({ page }) => {
  for (const path of ["/", "/about"]) {
    await page.goto(path);
    const json = await page.locator('script[type="application/ld+json"]').textContent();
    const graph = JSON.parse(json ?? "{}")["@graph"];
    const person = graph.find((n: { "@type": string }) => n["@type"] === "Person");
    expect(person.name, path).toBe("Keith B. Smith");
    expect(person.sameAs, path).toContain("https://github.com/afewvowels");
  }
});

test("every page has exactly one main landmark", async ({ page }) => {
  for (const path of ["/", "/galleries/games-and-mods", "/galleries/ai-playground/archive", "/about"]) {
    await page.goto(path);
    await expect(page.getByRole("main"), path).toHaveCount(1);
  }
});

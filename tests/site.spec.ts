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
});

const panel = (page: Page) => page.locator("aside.panel");

test("the entrance is Gallery 01, with works on the walls", async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto("/");
  await expect(page.locator(".where")).toHaveText(/Gallery 01/);
  await expect(page.getByRole("button", { name: "WePlay" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Tiny Planets" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("clicking a work opens its label panel and catalogue", async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto("/");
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
  await page.getByRole("button", { name: "Gallery 02, 3D & Animation" }).click();
  await expect(page).toHaveURL(/\/galleries\/3d-and-animation$/);
  await expect(page.locator(".where")).toHaveText(/Gallery 02/);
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
  await expect(page.getByRole("heading", { name: "Games & Mods", level: 1 })).toBeVisible();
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
  await expect(page.locator(".where")).toHaveText(/Gallery 04/);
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
  await expect(page.locator(".room .globe")).toHaveCount(3);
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

test("plinths hold snowglobes, and walking up to one gives it a shake", async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto("/");
  await expect(page.locator(".room .globe")).toHaveCount(3);

  // spot-7 is the left floor plinth, empty for now
  await page.goto("/#spot-7");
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
  await page.goto("/");
  await expect(globes.first()).toBeAttached();
  await expect(snowing).toHaveCount(0);

  await page.clock.setFixedTime(new Date("2027-01-15T12:00:00"));
  await page.goto("/galleries/games-and-mods");
  await expect(globes.first()).toBeAttached();
  await expect(snowing).toHaveCount(await globes.count());

  // the URL can force it either way
  await page.goto("/?snow=0");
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

/* ---------- the archives ---------- */

test("a gallery's back door leads to its archive, and its door leads back", async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto("/galleries/ai-playground");
  await page.getByRole("button", { name: "Doorway to the archive of Gallery 04" }).click();
  await expect(page).toHaveURL(/\/galleries\/ai-playground\/archive$/);
  await expect(page.locator(".where")).toHaveText(/Gallery 04 · AI Playground · Archive/);

  await page.getByRole("button", { name: "Doorway back into Gallery 04, AI Playground" }).click();
  await expect(page).toHaveURL(/\/galleries\/ai-playground$/);
  expect(errors).toEqual([]);
});

test("the archive's racks list the works on view, then the archived ones", async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto("/galleries/ai-playground/archive");
  /* the racks are one target; the keyboard reaches them through a stand-in button */
  await page.getByRole("button", { name: "The racks: browse this gallery's archive" }).focus();
  await page.keyboard.press("Enter");
  await expect(panel(page)).toHaveClass(/open/);
  await expect(panel(page).locator("h3")).toHaveText(["On view in Gallery 04", "Archived works"]);
  await expect(panel(page).locator(".list").first().locator("button")).toHaveCount(8);
  await expect(panel(page).locator(".list").nth(1).getByRole("button", { name: /Lightbulb/ })).toBeVisible();

  /* picking one shows it framed and switches the panel to it */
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
  await expect(panel(page).getByRole("link", { name: /walk to it in Gallery 04/ })).toHaveAttribute(
    "href",
    "/galleries/ai-playground#doom-clone",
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
  await expect(page.getByRole("button", { name: "Archive of Gallery 04 (AI Playground), you are here" })).toBeVisible();
  await page.getByRole("button", { name: "Archive of Gallery 01 (Games & Mods)" }).click();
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
  await expect(page.locator(".arc-item")).toHaveCount(13);
  await page.locator(".arc-item summary", { hasText: "Biplane" }).click();
  await expect(page.locator("#biplane .plate")).toBeVisible();
});

test("unknown archives are a 404", async ({ page }) => {
  const res = await page.goto("/galleries/inventory-system/archive");
  expect(res?.status()).toBe(404);
});

test("the gallery's title over the doorway opens the map", async ({ page }) => {
  await page.goto("/galleries/ai-playground");
  await page.getByRole("button", { name: "Gallery 04, AI Playground: open the map" }).click();
  await expect(page.locator(".map")).toHaveClass(/on/);
  await expect(page.getByRole("button", { name: "Gallery 04, AI Playground, you are here" })).toBeVisible();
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
  await expect(game.locator("#brainlabel")).toContainText("soccer-05");
  await game.getByRole("button", { name: "You play" }).click();
  await expect(game.locator("#status")).toContainText("You're Blue A");
  await game.getByRole("button", { name: "Brain: sure" }).click();
  await expect(game.getByRole("button", { name: "Brain: dice" })).toBeVisible();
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
  await expect(game.locator("#status")).toContainText("new to it");
  await page.keyboard.press("Escape");
  await expect(page.locator(".theatre")).not.toHaveClass(/on/);
  expect(errors).toEqual([]);
});

test("the Walker waits in the archive, and walks to the marker in the screening room", async ({ page }) => {
  /* a 17 MB Unity WebGL build, run on the CPU's software WebGL in headless Chrome: give it time */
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

test("the AI Playground rehangs itself daily, in the order the works were made", () => {
  const g = GALLERIES.find((x) => x.slug === "ai-playground")!;
  const day0 = rotate(g, "2026-12-07");
  expect(day0.works).toEqual(["chameleon", "cube-guy", "doom-clone", "infinite-road", "parking-lot", "biplane", "maze", "line-follower"]);
  expect(day0.archive).toEqual(["walker", "soccer-twos", "fingerspell", "lightbulb", "frog"]);
  /* each day the oldest on view goes into the archive and the next newer one comes out */
  const day1 = rotate(g, "2026-12-08");
  expect(day1.works[0]).toBe("cube-guy");
  expect(day1.works[7]).toBe("walker");
  expect(day1.archive).toEqual(["chameleon", "soccer-twos", "fingerspell", "lightbulb", "frog"]);
  /* thirteen works, so it comes round again every thirteen days */
  expect(rotate(g, "2026-12-20").works).toEqual(day0.works);
  /* every work on the walls or in the archive, never both, never twice */
  for (let d = 7; d < 30; d++) {
    const r = rotate(g, `2026-12-${String(d).padStart(2, "0")}`);
    const all = [...r.works, ...(r.archive ?? [])];
    expect(new Set(all).size).toBe(13);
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
  expect(sitemap).toContain("<loc>https://keithbsmith.com/galleries/ai-playground</loc>");
  expect(sitemap).toContain("<loc>https://keithbsmith.com/galleries/ai-playground/archive</loc>");
  expect(sitemap).toContain("<loc>https://keithbsmith.com/galleries/games-and-mods/archive</loc>");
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

/**
 * The gallery room: a CSS 3D box (back wall, two side walls, floor, ceiling)
 * with framed works, plinths, track lights and a doorway. Plain DOM, no React:
 * components/Museum.tsx mounts it and listens for what the visitor clicks.
 *
 * Coordinates: origin at the centre of the room's open front, x right, y down,
 * z toward the visitor. The back wall is at z = -D.
 */

import { ART } from "./art";
import { cloudSvg } from "./cloud";
import { flameSvg } from "./flame";
import { globeSvg } from "./globe";
import { waterSvg } from "./water";
import { GALLERIES, SLOTS, isPlinth, slotCount, workAt, type Gallery } from "./museum";

export type RoomOptions = {
  /** Gets the "focused" class and data-fw (the wall being looked at) */
  root: HTMLElement;
  scene: HTMLElement;
  room: HTMLElement;
  /** A sharp 2D copy of a frame, shown once the camera arrives (3D layers go soft up close) */
  crisp: HTMLElement;
  fade: HTMLElement;
  gallery: Gallery;
  reduceMotion: boolean;
  onOpen: (slot: number) => void;
  onClose: () => void;
  onDoor: () => void;
  /** A side doorway: -1 the left one (the previous gallery), 1 the right one (the next) */
  onSide?: (dir: -1 | 1) => void;
  /** The gallery's title over the doorway: opens the map */
  onSign?: () => void;
  /** A work with a `play` was clicked and the camera has walked up to it: open it */
  onPlay?: (slot: number) => void;
};

export type RoomHandle = {
  open: (slot: number) => void;
  close: () => void;
  step: (dir: number) => void;
  walkOut: (done: () => void) => void;
  /** Turn to the doorway on that side and step through it */
  walkSide: (dir: -1 | 1, done: () => void) => void;
  destroy: () => void;
};

type Geo = { W: number; H: number; D: number; P: number; fs: number; y0: number; bx: number; fx: number; X: number };

/** Below this width the doorway (to the gallery's archive) is hidden; the Map button reaches it */
export const DOOR_MIN_WIDTH = 900;
const SHADE = "60,52,40";

/** The archive door's handle: a round rose and a plain straight lever pointing toward the hinge */
const LEVER = `<svg class="lever" viewBox="0 0 44 20" aria-hidden="true">
  <rect x="5" y="8" width="29" height="4" rx="2" fill="#fbfaf6" stroke="#2a2825" stroke-width="1.1"/>
  <circle cx="34" cy="10" r="5.6" fill="#fbfaf6" stroke="#2a2825" stroke-width="1.1"/>
</svg>`;

const px = (v: number) => v.toFixed(1) + "px";
const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);

/** Matches the panel widths in globals.css (.panel, .panel.wide) */
export function panelWidth(W: number, wide: boolean) {
  return wide ? Math.min(480, W * 0.4) : Math.min(400, W * 0.36);
}

export function createRoom(o: RoomOptions): RoomHandle {
  const { root, scene, room, crisp, fade, gallery: g, reduceMotion } = o;
  const n = slotCount(g);
  let G: Geo = geom();
  let focus = -1;
  /** a work clicked to play while the camera walks up to it: it plays on arrival */
  let pendingPlay = -1;
  let mx = 0, my = 0, ox = 0, oy = 0;
  /** Zoomed in: where the vanishing point goes (% from centre), so the work is seen head-on */
  let focusOx = 0;
  /** While the camera moves, the vanishing point animates on the same CSS curve (not the
      parallax loop), so the two arrive together; the parallax loop resumes after this time */
  let originPinnedUntil = 0;
  const MOVE = "1.1s cubic-bezier(0.65, 0, 0.25, 1)";
  let raf = 0;
  let crispTimer: number | undefined;
  let shakeTimer: number | undefined;
  let resizeTimer: number | undefined;
  const timers: number[] = [];

  function geom(): Geo {
    const W = window.innerWidth, H = window.innerHeight;
    /* X: how far the side walls, floor and ceiling carry on past the front of the view (z > 0).
       Out of sight at rest; there so the side doorways can sit half off the screen's edge, and
       so turning toward one shows wall, not the space outside the room. */
    const D = W * 0.95;
    return { W, H, D, P: W * 0.72, fs: Math.min(W * 0.15, H * 0.27), y0: -H * 0.06, bx: W * 0.27, fx: W * 0.33, X: D * 0.4 };
  }
  const PL = () => ({ pw: G.W * 0.1, ph: G.H * 0.46, gap: G.W * 0.025 });
  const FLOOR = () => ({ pw: G.W * 0.085, ph: G.H * 0.26, x: G.W * 0.15, z: -G.D * 0.45 });
  /** The object space above a plinth (the snowglobe's glass): diameter and centre height */
  const objectSpace = (pw: number, ph: number) => {
    const dia = pw * 0.8;
    return { dia, y: G.H / 2 - ph - dia / 2 - pw * 0.12 };
  };

  function face(cls: string, w: number, h: number, tf: string, inner = "", attr = "", css = "") {
    return `<div class="face ${cls}" ${attr} style="width:${px(w)};height:${px(h)};margin:${px(-h / 2)} 0 0 ${px(-w / 2)};transform:${tf};${css}">${inner}</div>`;
  }

  /** Ambient occlusion: soft darkening from the named edges of a face */
  function ao(edges: ("top" | "bottom" | "left" | "right")[], s: number) {
    const dir = { top: "to bottom", bottom: "to top", left: "to right", right: "to left" };
    const layers = edges.map(
      (e) => `linear-gradient(${dir[e]},rgba(${SHADE},.04),rgba(${SHADE},.0125) ${px(s * 0.35)},transparent ${px(s)})`,
    );
    return `<div class="ao" style="background:${layers.join(",")}"></div>`;
  }

  /** A frame (or a plinth's wall light and label), in a wall's local 2D coordinates */
  function hang(i: number, cx: number, cy: number) {
    const { fs, H } = G, w = workAt(g, i), fsz = fs * 0.055;
    if (isPlinth(g, i)) {
      const { pw, ph } = PL(), top = H - ph;
      /* the label hangs on the far side of the globe as you look down the wall, so the globe
         (which faces the doorway) never stands in front of it */
      const tagX = SLOTS[i].wall === "left" ? cx - pw * 0.75 - fs * 0.52 : cx + pw * 0.75;
      return `<div class="spot" style="left:${px(cx - fs * 1.1)};top:${px(top - fs * 1.3)};width:${px(fs * 2.2)};height:${px(fs * 1.9)};opacity:${w ? 0.8 : 0.5}"></div>
        <button class="tag" data-i="${i}" style="left:${px(tagX)};top:${px(top - fs * 0.35)};width:${px(fs * 0.46)};padding:${px(fs * 0.03)};font-size:${px(fsz)}"><b>${esc(w ? w.title : "Reserved")}</b><i>${esc(w ? w.tag : "For an object")}</i></button>`;
    }
    const spot = `<div class="spot" style="left:${px(cx - fs * 1.1)};top:${px(cy - fs * 1.2)};width:${px(fs * 2.2)};height:${px(fs * 1.9)};opacity:${w ? 0.8 : 0.35}"></div>`;
    const box = `left:${px(cx - fs / 2)};top:${px(cy - fs / 2)};width:${px(fs)};height:${px(fs)}`;
    if (!w) {
      return spot + `<button class="work empty" data-i="${i}" aria-label="Reserved frame" style="${box};font-size:${px(fsz)}"><span>Reserved</span></button>`;
    }
    const m = fs * 0.09;
    /* the label beside a painting opens it too, like a plinth's label. Mouse only: the frame is
       the keyboard's way in, so it isn't a second button to tab through */
    return spot + `<button class="work" data-i="${i}" aria-label="${esc(w.title)}" style="${box}">
      <svg viewBox="0 0 100 100" style="left:${px(m)};top:${px(m)};width:${px(fs - 2 * m)};height:${px(fs - 2 * m)}" aria-hidden="true">${ART[w.art] ?? ""}</svg></button>
      <div class="tag" data-i="${i}" style="left:${px(cx + fs * 0.58)};top:${px(cy + fs * 0.12)};width:${px(fs * 0.46)};padding:${px(fs * 0.03)};font-size:${px(fsz)}"><b>${esc(w.title)}</b><i>${esc(w.tag)}</i></div>`;
  }

  /** A plinth: five faces standing on the floor. grp = the wall it stands against, or "floor" */
  function plinth(x: number, z: number, pw: number, ph: number, grp: string, i: number, splitTop = false) {
    const { H } = G, y = H / 2 - ph / 2, a = pw / 2, c = `ped p-${grp}`;
    const at = `data-i="${i}"`;
    const front = grp === "floor" ? `${at} tabindex="0" role="button" aria-label="${esc(workAt(g, i)?.title ?? "Reserved floor plinth")}"` : at;
    const sideAO = `<div class="ao" style="background:linear-gradient(to top,rgba(${SHADE},.045),transparent ${px(ph * 0.22)})"></div>`;
    return (
      face(c + " front", pw, ph, `translate3d(${px(x)},${px(y)},${px(z + a)})`, sideAO, front) +
      face(c, pw, ph, `translate3d(${px(x)},${px(y)},${px(z - a)}) rotateY(180deg)`, sideAO, at) +
      face(c + " side", pw, ph, `translate3d(${px(x - a)},${px(y)},${px(z)}) rotateY(-90deg)`, sideAO, at) +
      face(c + " side", pw, ph, `translate3d(${px(x + a)},${px(y)},${px(z)}) rotateY(90deg)`, sideAO, at) +
      top(x, H / 2 - ph, z, pw, c, at, splitTop ? grp : "")
    );
  }

  /** A plinth's top. With a snowglobe standing across its middle, the top is drawn as two
      halves meeting under the globe: a plane slicing one face makes Chrome's 3D sorting draw
      the top doubled. The shared edge gets no border, so it still reads as one surface.
      (Top faces lie flat: local x = world x, local y = world z, top edge = far side.) */
  function top(x: number, y: number, z: number, pw: number, cls: string, attr: string, splitFor: string) {
    const flat = (cx: number, cz: number, w: number, h: number, openEdge = "") =>
      face(`${cls} top`, w, h, `translate3d(${px(cx)},${px(y)},${px(cz)}) rotateX(90deg)`, "", attr, openEdge ? `border-${openEdge}:0` : "");
    const q = pw / 4;
    if (splitFor === "left" || splitFor === "right") {
      /* the circle stands in an x = const plane: left and right halves */
      return flat(x - q, z, pw / 2, pw, "right") + flat(x + q, z, pw / 2, pw, "left");
    }
    if (splitFor) {
      /* the circle stands in a z = const plane: far and near halves */
      return flat(x, z - q, pw, pw / 2, "bottom") + flat(x, z + q, pw, pw / 2, "top");
    }
    return flat(x, z, pw, pw);
  }

  /** What stands on the plinth in slot i: a line-drawn flame for a work whose vessel is "flame",
      a block of sea for "water", a floating cloud for "cloud", otherwise the snowglobe, its work sealed inside, or empty with "Reserved" in the snow */
  const globeFor = (i: number, id: string) => {
    const w = workAt(g, i);
    if (w?.vessel === "flame") return flameSvg({ id, seed: i + 1, still: reduceMotion, orb: false });
    if (w?.vessel === "water") return waterSvg({ id, seed: i + 1, still: reduceMotion });
    if (w?.vessel === "cloud") return cloudSvg({ id, seed: i + 1, still: reduceMotion });
    return globeSvg({ id, seed: i + 1, art: w?.art, label: w ? undefined : "Reserved" });
  };

  /** A snowglobe standing in the middle of the plinth. A globe looks round from any side, so
      each one faces the visitor in the doorway, and one against a side wall turns (--turn) to
      face the camera as it walks up (see place). The glass fills the object space; the base
      reaches down to the plinth top, so the box is 1.16 globes tall and sits 0.08 lower. */
  function globe(x: number, z: number, pw: number, ph: number, grp: string, i: number) {
    const { dia, y } = objectSpace(pw, ph), h = dia * 1.16;
    return `<div class="face globe p-${grp}" data-i="${i}" style="width:${px(dia)};height:${px(h)};margin:${px(-h / 2)} 0 0 ${px(-dia / 2)};transform:translate3d(${px(x)},${px(y + dia * 0.08)},${px(z)}) rotateY(var(--turn, 0deg))">${globeFor(i, `${g.slug}-${i}`)}</div>`;
  }

  /** Track lights the visitor has clicked round to face the other way (kept across rebuilds) */
  const flipped = new Set<string>();

  /** A track-light can, inked on a plane that hangs from the ceiling and faces the visitor.
      Click it and it swings round to aim at the other wall (.r mirrors it). */
  function can(x: number, z: number, aimRight: boolean, key: string) {
    const s = G.H * 0.09, r = aimRight !== flipped.has(key);
    return `<div class="face can3${r ? " r" : ""}" data-can="${key}" aria-hidden="true" style="width:${px(s)};height:${px(s)};margin-left:${px(-s / 2)};transform:translate3d(${px(x)},${px(-G.H / 2)},${px(z)})">
      <svg viewBox="0 0 40 40" width="${px(s)}" height="${px(s)}" style="display:block;overflow:visible" aria-hidden="true">
      <rect x="13" y="0" width="14" height="3" fill="#2a2825"/><path d="M20 3 V12" stroke="#2a2825" stroke-width="1.8"/>
      <g transform="rotate(30 20 13)"><rect x="13" y="12" width="14" height="21" rx="2" fill="#fbfaf6" stroke="#2a2825" stroke-width="1.8"/>
      <path d="M13 17 H27" stroke="#2a2825" stroke-width="1"/>
      <ellipse cx="20" cy="33" rx="7" ry="2.4" fill="#fff4cf" stroke="#2a2825" stroke-width="1.5"/></g></svg></div>`;
  }

  /** The galleries either side, through the side doorways: the four rooms loop (01's left is 04) */
  const at = GALLERIES.indexOf(g);
  const beside = (dir: -1 | 1) => (at < 0 ? null : GALLERIES[(at + dir + GALLERIES.length) % GALLERIES.length]);

  /** An open doorway at the front end of a side wall, straddling the front of the view, so
      the screen's edge cuts it about in half. Its plaque sits over the half in view. On the
      left wall local x runs from the extension's front (0) to the back (X + D); on the right
      wall from the back (0) to the extension's front (D + X). The view's front is at X / D. */
  function sideDoor(dir: -1 | 1) {
    const to = beside(dir);
    if (!to) return "";
    const { H, D, X, fs } = G, dw = D * 0.15, dh = H * 0.6, out = dw * 0.45, seen = dw - out;
    const doorX = dir < 0 ? X - out : D - seen;
    const signX = dir < 0 ? X : D - seen;
    const label = `Doorway to Gallery ${esc(to.number)}, ${esc(to.name)}`;
    return `<button type="button" class="door side-door" data-side="${dir}" aria-label="${label}" style="left:${px(doorX)};top:${px(H - dh)};width:${px(dw)};height:${px(dh)}"></button>
      <button type="button" class="lintel" data-side="${dir}" aria-hidden="true" tabindex="-1" style="left:${px(signX)};width:${px(seen)};top:${px(H - dh - fs * 0.34)};font-size:${px(fs * 0.055)}"><small>GALLERY ${esc(to.number)}</small>${esc(to.name)}</button>`;
  }

  function build() {
    G = geom();
    const { W, H, D, P, fs, y0, bx, X } = G;
    scene.style.perspective = px(P);
    /* no line along the foot of the walls: it ran straight across the doorway. baseH still sets
       where the title sits. */
    const baseH = H * 0.03, base = "";

    let back = "", left = sideDoor(-1), right = sideDoor(1);
    SLOTS.slice(0, 6).forEach((s, i) => {
      if (s.wall === "back") back += hang(i, W / 2 + s.x * bx, H / 2 + y0);
      if (s.wall === "left") left += hang(i, X + s.f * D, H / 2 + y0);
      if (s.wall === "right") right += hang(i, (1 - s.f) * D, H / 2 + y0);
    });

    const dw = W * 0.15, dh = H * 0.6, door = W >= DOOR_MIN_WIDTH;
    /* the gallery's title over the doorway opens the map */
    back += `<button type="button" class="sign" data-sign aria-label="Gallery ${esc(g.number)}, ${esc(g.name)}: open the map" style="left:${px(W / 2 - dw)};width:${px(dw * 2)};top:${px(H - baseH - dh - fs * 0.42)};font-size:${px(fs * 0.1)}">
        <small style="font-size:${px(fs * 0.055)}">GALLERY ${esc(g.number)}</small>${esc(g.name)}</button>`;
    if (door) {
      /* a flat door, white like the walls, with an office lever handle: it swings away into the
         archive when clicked (see openDoor), and a crack on hover */
      back += `<button class="door archive-door" data-door aria-label="Door to the archive of Gallery ${esc(g.number)}" style="left:${px(W / 2 - dw / 2)};top:${px(H - dh)};width:${px(dw)};height:${px(dh)}"><span class="leaf" aria-hidden="true">${LEVER}</span></button>`;
      /* a room plaque beside the doorway, level with its top, pointing at it (also a way through) */
      back += `<button type="button" class="door-sign" data-door aria-hidden="true" tabindex="-1" style="left:${px(W / 2 + dw / 2 + fs * 0.1)};top:${px(H - dh)};font-size:${px(fs * 0.055)}">← ARCHIVE</button>`;
    }

    /* Tracks stop short of the far wall; cans hang from them, aimed at the nearer wall */
    const rails = [0.3, 0.7].map((f) => `<div class="rail" style="left:${px(W * f)};top:${px(X)};height:${px(D * 0.8)}"></div>`).join("");
    const cans = [0.3, 0.7].map((f) => [0.2, 0.44, 0.68].map((t) => can(W * f - W / 2, -D * t, f > 0.5, `${f}-${t}`)).join("")).join("");

    /* Plinths against walls, plus an optional pair on the floor, each with a snowglobe on top
       and a contact shadow */
    const { pw, ph, gap } = PL();
    let plin = "", shadows = "";
    const addPlinth = (x: number, z: number, w: number, h: number, grp: string, i: number) => {
      plin += plinth(x, z, w, h, grp, i, true) + globe(x, z, w, h, grp, i);
      shadows += `<div class="ao" style="left:${px(W / 2 + x - w * 1.1)};top:${px(z + D - w * 1.1)};width:${px(w * 2.2)};height:${px(w * 2.2)};border-radius:50%;background:radial-gradient(closest-side,rgba(${SHADE},.08),rgba(${SHADE},.025) 60%,transparent)"></div>`;
    };
    (g.plinths ?? []).forEach((i) => {
      const s = SLOTS[i];
      if (s.wall === "back") addPlinth(s.x * bx, -D + gap + pw / 2, pw, ph, "back", i);
      if (s.wall === "left") addPlinth(-W / 2 + gap + pw / 2, -s.f * D, pw, ph, "left", i);
      if (s.wall === "right") addPlinth(W / 2 - gap - pw / 2, -s.f * D, pw, ph, "right", i);
    });
    if (g.floorPlinths) {
      const f = FLOOR();
      [6, 7].forEach((i) => addPlinth(SLOTS[i].x * f.x, f.z, f.pw, f.ph, "floor", i));
    }

    /* Floorboards are separate lines: a repeating gradient here trips a Chrome tiling bug */
    const boards = Array.from({ length: 11 }, (_, k) => `<div class="board" style="left:${px((W * (k + 1)) / 12)}"></div>`).join("");
    const s = H * 0.32;

    room.innerHTML =
      face("back", W, H, `translateZ(${px(-D)})`, ao(["top", "bottom", "left", "right"], s) + back + base) +
      face("left", D + X, H, `translateX(${px(-W / 2)}) translateZ(${px((X - D) / 2)}) rotateY(90deg)`, ao(["top", "bottom", "right"], s) + left + base) +
      face("right", D + X, H, `translateX(${px(W / 2)}) translateZ(${px((X - D) / 2)}) rotateY(-90deg)`, ao(["top", "bottom", "left"], s) + right + base) +
      face("floor", W, D + X, `translateY(${px(H / 2)}) translateZ(${px((X - D) / 2)}) rotateX(90deg)`, boards + ao(["left", "right", "top"], s * 0.9) + shadows) +
      face("ceil", W, D + X, `translateY(${px(-H / 2)}) translateZ(${px((X - D) / 2)}) rotateX(-90deg)`, ao(["left", "right", "bottom"], s * 0.7) + rails) +
      cans +
      plin;
    place(true);
  }

  /* ---------- camera ---------- */

  /** Camera at eye E looking along angle a; sx slides the picture so the eye sits under a
      vanishing point moved sideways by sx (see focusOx) */
  const cam = (E: number[], a: number, sx = 0) =>
    `translateX(${px(sx)}) translateZ(${px(G.P)}) rotateY(${a}deg) translate3d(${px(-E[0])},${px(-E[1])},${px(-E[2])})`;

  function place(instant = false) {
    if (instant) {
      room.style.transition = "none";
      requestAnimationFrame(() => (room.style.transition = ""));
    }
    room.classList.remove("hide-left", "hide-right");
    root.dataset.fw = focus < 0 ? "" : SLOTS[focus].wall;
    /* the work being looked at: clicking it plays it, if it plays (otherwise its pointer goes
       back to an arrow, except on a snowglobe, which shakes) */
    root.dataset.play = focus >= 0 && workAt(g, focus)?.play ? "1" : "";
    room.querySelectorAll<HTMLElement>("[data-i]").forEach((el) => el.classList.toggle("here", Number(el.dataset.i) === focus));
    /* a side-wall snowglobe turns to face the camera coming up to it, and back again after */
    room.querySelectorAll<HTMLElement>(".globe").forEach((el) => {
      const w = focus < 0 || Number(el.dataset.i) !== focus ? "" : SLOTS[focus].wall;
      el.style.setProperty("--turn", w === "left" ? "90deg" : w === "right" ? "-90deg" : "0deg");
    });
    focusOx = 0;
    if (focus < 0) {
      room.style.transform = cam([0, 0, G.P], 0);
      aimOrigin(instant);
      return;
    }
    const { W, H, D, P, fs, y0, bx } = G, s = SLOTS[focus];
    const onPlinth = isPlinth(g, focus);
    /* Frames: the frame fills half the screen height, at eye level. Plinths: the same for the
       object space above the plinth (the dotted circle), so both close-ups share a scale.
       dObj = camera distance to the work; d = distance to the wall behind it. */
    const pl = s.wall === "floor" ? FLOOR() : PL();
    const space = objectSpace(pl.pw, pl.ph);
    const dObj = ((onPlinth ? space.dia : fs) * P) / (0.5 * H);
    /* how far the object space (the middle of the plinth) stands out from the wall */
    const inset = onPlinth && s.wall !== "floor" ? PL().gap + PL().pw / 2 : 0;
    const d = dObj + inset;
    const y = onPlinth ? space.y : y0;

    /* Centre the work in the open space left of the label panel (the panel stops growing at
       400px, 480 for catalogues, so that space is a different share of each window), and keep
       what you can see there on the wall: near a corner the camera slides along the wall
       rather than show past its edge. t = position along the wall, screen-right direction. */
    const kObj = dObj / P, kWall = d / P, Wp = W - panelWidth(W, !!workAt(g, focus)?.catalogueList);
    /* The camera stands straight in front of the work, and the vanishing point moves to the
       middle of the open space (target), so plinths are seen head-on rather than from the
       room's centre. Everything visible spans target on either side of it. */
    const target = Wp / 2;
    focusOx = (target / W - 0.5) * 100;
    const along = (tf: number, tmin: number, tmax: number) => {
      const lo = tmin + target * kWall, hi = tmax - target * kWall;
      const tc = lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, tf));
      G.fx = target + (tf - tc) / kObj;
      return tc;
    };

    let E: number[], a: number;
    if (s.wall === "floor") {
      E = [s.x * FLOOR().x, y, FLOOR().z + dObj];
      a = 0;
      G.fx = target;
    } else if (s.wall === "back") {
      E = [along(s.x * bx, -W / 2, W / 2), y, -D + d];
      a = 0;
    } else if (s.wall === "left") {
      E = [-W / 2 + d, y, -along(s.f * D, 0, D)];
      a = -90;
      room.classList.add("hide-right");
    } else {
      E = [W / 2 - d, y, along(-s.f * D, -D, 0)];
      a = 90;
      room.classList.add("hide-left");
    }
    room.style.transform = cam(E, a, target - W / 2);
    aimOrigin(instant);
  }

  /** Move the vanishing point with the camera: to the open space when zoomed in, centre when not */
  function aimOrigin(instant: boolean) {
    ox = focus < 0 ? 0 : focusOx;
    oy = 0;
    scene.style.transition = instant || reduceMotion ? "none" : `perspective-origin ${MOVE}`;
    scene.style.perspectiveOrigin = `${(50 + ox).toFixed(2)}% 50%`;
    originPinnedUntil = performance.now() + (instant || reduceMotion ? 0 : 1150);
  }

  /* ---------- visitor actions ---------- */

  /** Plinths: the sharp copy is the snowglobe, which hides the soft 3D one under it */
  function showCrisp(i: number) {
    window.clearTimeout(crispTimer);
    window.clearTimeout(shakeTimer);
    crisp.classList.remove("on", "shake");
    room.querySelectorAll(".globe.under").forEach((el) => el.classList.remove("under"));
    const w = workAt(g, i), onPlinth = isPlinth(g, i);
    if (!w && !onPlinth) return; /* sharp copy for framed works and for snowglobes */
    const sz = G.H * 0.5;
    Object.assign(crisp.style, { left: px(G.fx - sz / 2), top: px(G.H / 2 - sz / 2), width: px(sz), height: px(sz) });
    crisp.classList.toggle("snowglobe", onPlinth);
    crispTimer = window.setTimeout(() => {
      crisp.innerHTML = onPlinth ? globeFor(i, `crisp-${i}`) : `<svg viewBox="0 0 100 100" aria-hidden="true">${ART[w!.art] ?? ""}</svg>`;
      crisp.classList.add("on");
      /* the camera has arrived: a work clicked to play starts now */
      if (pendingPlay === i) {
        pendingPlay = -1;
        o.onPlay?.(i);
      }
      if (onPlinth) {
        room.querySelector(`.globe[data-i="${i}"]`)?.classList.add("under");
        shakeTimer = window.setTimeout(shake, 400);
      }
    }, reduceMotion ? 0 : 1100);
  }

  /** Give the globe a shake: it wobbles on its base and the snow flies up (a burning orb
      flares instead, see .shake .flame-svg in globals.css) */
  function shake() {
    crisp.classList.remove("shake");
    void crisp.offsetWidth; /* restart the animations */
    crisp.classList.add("shake");
  }

  /** Walk up to work i. clicked: the visitor clicked it (or pressed Enter on it), so a work
      that plays opens in the screening room as soon as the camera has walked up to it (at
      once if it's already there), leaving its label open behind it for when it's closed.
      Previous/Next and links only walk up. */
  function open(i: number, clicked = false) {
    if (i < 0 || i >= n) return;
    const plays = !!workAt(g, i)?.play && !!o.onPlay;
    const there = i === focus && crisp.classList.contains("on");
    if (clicked && plays) {
      if (there) {
        pendingPlay = -1;
        o.onPlay!(i);
        return;
      }
      pendingPlay = i;   /* played when the camera arrives (showCrisp) */
    } else if (i !== pendingPlay) pendingPlay = -1;
    if (there || (i === focus && clicked)) {
      /* already there (or on the way): a snowglobe that doesn't play shakes again */
      if (there && clicked && !plays && isPlinth(g, i)) shake();
      return;
    }
    focus = i;
    root.classList.add("focused");
    place();
    showCrisp(i);
    o.onOpen(i);
  }

  function close() {
    pendingPlay = -1;
    if (focus < 0) return;
    const el = room.querySelector<HTMLElement>(`button[data-i="${focus}"],[tabindex][data-i="${focus}"]`);
    window.clearTimeout(crispTimer);
    window.clearTimeout(shakeTimer);
    crisp.classList.remove("on", "shake");
    room.querySelectorAll(".globe.under").forEach((el) => el.classList.remove("under"));
    focus = -1;
    root.classList.remove("focused");
    place();
    el?.focus({ preventScroll: true });
    o.onClose();
  }

  const step = (dir: number) => open((((focus < 0 ? 0 : focus) + dir) % n + n) % n);

  function walkOut(done: () => void) {
    close();
    room.style.transform = cam([0, G.y0 * 0.3, -G.D * 0.5], 0);
    timers.push(window.setTimeout(() => fade.classList.add("on"), reduceMotion ? 0 : 650));
    timers.push(window.setTimeout(done, reduceMotion ? 50 : 1000));
  }

  /** Turn to face the doorway on that side, step up to it, and fade to the next room */
  function walkSide(dir: -1 | 1, done: () => void) {
    close();
    const { W, D, y0 } = G, mid = D * 0.15 * 0.05; /* the doorway's middle, just inside the view's front */
    scene.style.transition = reduceMotion ? "none" : `perspective-origin ${MOVE}`;
    scene.style.perspectiveOrigin = "50% 50%";
    originPinnedUntil = performance.now() + 5000;
    room.style.transform = cam([dir * W * 0.3, y0 * 0.3, -mid], dir * 90);
    /* the plaque sits over the half of the doorway in view; facing it, it slides to its middle */
    const door = room.querySelector<HTMLElement>(`.side-door[data-side="${dir}"]`);
    const sign = room.querySelector<HTMLElement>(`.lintel[data-side="${dir}"]`);
    if (door && sign) {
      sign.style.left = door.style.left;
      sign.style.width = door.style.width;
    }
    timers.push(window.setTimeout(() => fade.classList.add("on"), reduceMotion ? 0 : 600));
    timers.push(window.setTimeout(done, reduceMotion ? 50 : 950));
  }

  /** The archive door swings open, then the camera walks through it */
  let leaving = false;
  function openDoor() {
    if (leaving) return;
    leaving = true;
    room.querySelector(".archive-door")?.classList.add("open");
    timers.push(window.setTimeout(o.onDoor, reduceMotion ? 0 : 420));
  }

  /* ---------- events ---------- */

  const onRoomClick = (e: MouseEvent) => {
    const t = e.target as HTMLElement;
    /* a track light: swing it round to face the other way */
    const light = t.closest<HTMLElement>("[data-can]");
    if (light) {
      e.stopPropagation();
      const key = light.dataset.can ?? "";
      if (flipped.has(key)) flipped.delete(key);
      else flipped.add(key);
      light.classList.toggle("r");
      return;
    }
    if (t.closest("[data-sign]")) {
      e.stopPropagation();
      o.onSign?.();
      return;
    }
    if (t.closest("[data-door]")) {
      e.stopPropagation();
      openDoor();
      return;
    }
    const side = t.closest<HTMLElement>("[data-side]");
    if (side) {
      e.stopPropagation();
      if (leaving) return;
      leaving = true;
      o.onSide?.(Number(side.dataset.side) < 0 ? -1 : 1);
      return;
    }
    const slot = t.closest<HTMLElement>("[data-i]");
    if (slot) {
      e.stopPropagation();
      open(Number(slot.dataset.i), true);
    }
  };
  const onRoomKey = (e: KeyboardEvent) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>("[tabindex][data-i]");
    if (t && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      open(Number(t.dataset.i));
    }
  };
  /* A plinth and the snowglobe on it are one work: hovering either lights up both (.hot) */
  let hotSlot = -1;
  const setHot = (i: number) => {
    if (i === hotSlot) return;
    room.querySelectorAll(".ped.hot, .globe.hot").forEach((el) => el.classList.remove("hot"));
    hotSlot = i;
    if (i >= 0) room.querySelectorAll(`.ped[data-i="${i}"], .globe[data-i="${i}"]`).forEach((el) => el.classList.add("hot"));
  };
  const onRoomOver = (e: PointerEvent) => {
    const slot = (e.target as HTMLElement).closest<HTMLElement>(".ped[data-i], .globe[data-i]");
    setHot(slot ? Number(slot.dataset.i) : -1);
  };
  const onRoomLeave = () => setHot(-1);

  /* Tabbing to a plinth: a floor plinth takes focus itself, but one against a wall is reached
     through its label. Either way the plinth and its globe light up (.hot) and the plinth's
     front gets the focus ring (.kfocus), so a wall plinth shows focus as clearly as a floor one. */
  const clearKeyFocus = () => room.querySelectorAll(".kfocus").forEach((el) => el.classList.remove("kfocus"));
  const onFocusIn = (e: FocusEvent) => {
    clearKeyFocus();
    const t = e.target as HTMLElement;
    const i = Number(t.closest<HTMLElement>("[data-i]")?.dataset.i ?? -1);
    if (i < 0 || !isPlinth(g, i) || !t.matches(":focus-visible")) return;
    setHot(i);
    room.querySelectorAll(`.ped.front[data-i="${i}"], .globe[data-i="${i}"]`).forEach((el) => el.classList.add("kfocus"));
  };
  const onFocusOut = (e: FocusEvent) => {
    if (room.contains(e.relatedTarget as Node)) return;
    clearKeyFocus();
    setHot(-1);
  };
  const onSceneClick = (e: MouseEvent) => {
    if (focus >= 0 && !(e.target as HTMLElement).closest("[data-i]")) close();
  };
  const onPointer = (e: PointerEvent) => {
    mx = e.clientX / window.innerWidth - 0.5;
    my = e.clientY / window.innerHeight - 0.5;
  };
  const onResize = () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      build();
      if (focus >= 0) {
        place();
        showCrisp(focus);
      }
    }, 120);
  };

  /* Parallax: the mouse slides the vanishing point, like leaning your head in the doorway */
  function tick() {
    raf = requestAnimationFrame(tick);
    if (focus >= 0 || reduceMotion || performance.now() < originPinnedUntil) return;
    if (scene.style.transition) scene.style.transition = "";
    ox += (mx * -34 - ox) * 0.06;
    oy += (my * -22 - oy) * 0.06;
    scene.style.perspectiveOrigin = `${(50 + ox).toFixed(2)}% ${(50 + oy).toFixed(2)}%`;
  }

  room.addEventListener("click", onRoomClick);
  room.addEventListener("keydown", onRoomKey);
  room.addEventListener("pointerover", onRoomOver);
  room.addEventListener("pointerleave", onRoomLeave);
  room.addEventListener("focusin", onFocusIn);
  room.addEventListener("focusout", onFocusOut);
  scene.addEventListener("click", onSceneClick);
  window.addEventListener("pointermove", onPointer);
  window.addEventListener("resize", onResize);
  build();
  tick();
  /* fade in from the wall colour (covers the walk in from another gallery) */
  requestAnimationFrame(() => fade.classList.remove("on"));

  return {
    open,
    close,
    step,
    walkOut,
    walkSide,
    destroy() {
      cancelAnimationFrame(raf);
      window.clearTimeout(crispTimer);
      window.clearTimeout(shakeTimer);
      window.clearTimeout(resizeTimer);
      timers.forEach((t) => window.clearTimeout(t));
      room.removeEventListener("click", onRoomClick);
      room.removeEventListener("keydown", onRoomKey);
      room.removeEventListener("pointerover", onRoomOver);
      room.removeEventListener("pointerleave", onRoomLeave);
      room.removeEventListener("focusin", onFocusIn);
      room.removeEventListener("focusout", onFocusOut);
      scene.removeEventListener("click", onSceneClick);
      window.removeEventListener("pointermove", onPointer);
      window.removeEventListener("resize", onResize);
      room.innerHTML = "";
      room.style.transform = "";
      crisp.classList.remove("on", "shake", "snowglobe");
      root.classList.remove("focused");
      root.dataset.fw = "";
    },
  };
}

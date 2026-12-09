/**
 * A gallery's archive: the storeroom behind its back door. A CSS 3D box like the gallery
 * (lib/room.ts), in warm concrete, with a lower drop-tile ceiling and fluorescent troffers.
 * Archived works stand on edge in steel racks, wrapped in brown paper with their names on
 * both sides and up the spine: not neatly, but leaning, in uneven gaps, with a bare board or
 * two. Two racks stand either side of the doorway; below DOOR_MIN_WIDTH there is no door and
 * one long rack runs the whole back wall.
 *
 * Plain DOM, no React: components/Archive.tsx mounts it. The whole rack is one click target
 * (onRack); the component owns the list panel and the framed preview, and tells the room which
 * work is pulled out (`out`) or hovered in the list (`peek`) with show().
 *
 * Coordinates: as in lib/room.ts. Origin at the centre of the open front, x right, y down,
 * z toward the visitor; the back wall is at z = -D.
 */

import { DOOR_MIN_WIDTH, panelWidth } from "./room";
import type { ArchiveItem, Gallery } from "./museum";

export type ArchiveOptions = {
  root: HTMLElement;
  scene: HTMLElement;
  room: HTMLElement;
  fade: HTMLElement;
  gallery: Gallery;
  items: ArchiveItem[];
  reduceMotion: boolean;
  /** The rack was clicked (or Enter on it): open the list */
  onRack: () => void;
  /** The doorway back into the gallery */
  onDoor: () => void;
  /** The room's title over the door: opens the map */
  onSign: () => void;
};

export type ArchiveHandle = {
  /** panel: is the list/label panel open. out: the item pulled from the rack. peek: hovered in the list */
  show: (s: { panel: boolean; out: number; peek: number }) => void;
  walkOut: (done: () => void) => void;
  destroy: () => void;
};

const px = (v: number) => v.toFixed(1) + "px";
const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);

/** Small seeded random, so a gallery's racks land the same way on every visit */
function rng(seed: string) {
  let s = 0;
  for (const c of seed) s = (s * 31 + c.charCodeAt(0)) >>> 0;
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
}

/** How much tighter the archive is framed than the room's own view (see build) */
const ZOOM = 1.3;

type Extra = { attr?: string; front?: string; frontInner?: string; sideInner?: string };

export function createArchive(o: ArchiveOptions): ArchiveHandle {
  const { root, scene, room, fade, gallery: g, items, reduceMotion } = o;
  let W = 0, H = 0;
  let panel = false, out = -1, peek = -1, hot = false;
  let mx = 0, my = 0, ox = 0, oy = 0;
  let raf = 0;
  let resizeTimer: number | undefined;
  const timers: number[] = [];

  function face(cls: string, w: number, h: number, tf: string, inner = "", attr = "", css = "") {
    return `<div class="face ${cls}" ${attr} style="width:${px(w)};height:${px(h)};margin:${px(-h / 2)} 0 0 ${px(-w / 2)};transform:${tf};${css}">${inner}</div>`;
  }
  /** A box of five faces (no bottom), centred on its group's origin */
  function box(w: number, h: number, d: number, cls: string, x: Extra = {}) {
    const a = x.attr ?? "";
    return (
      face(`${cls} ${x.front ?? ""}`, w, h, `translateZ(${px(d / 2)})`, x.frontInner ?? "", a) +
      face(cls, w, h, `translateZ(${px(-d / 2)}) rotateY(180deg)`, "", a) +
      face(`${cls} side`, d, h, `translateX(${px(-w / 2)}) rotateY(-90deg)`, x.sideInner ?? "", a) +
      face(`${cls} side`, d, h, `translateX(${px(w / 2)}) rotateY(90deg)`, x.sideInner ?? "", a) +
      face(cls, w, d, `translateY(${px(-h / 2)}) rotateX(90deg)`, "", a)
    );
  }
  const grp = (x: number, y: number, z: number, inner: string) =>
    `<div class="grp" style="transform:translate3d(${px(x)},${px(y)},${px(z)})">${inner}</div>`;
  /** Corner shading, painted into the wall's own background (as background-image), so it is
      drawn with the wall. As a separate layer over the wall, Chrome on a real GPU left part of
      it undrawn once the panel opened and the view slid over: a light patch on the back wall. */
  function ao(edges: ("top" | "bottom" | "left" | "right")[], s: number) {
    const dir = { top: "to bottom", bottom: "to top", left: "to right", right: "to left" };
    const layers = edges.map(
      (e) => `linear-gradient(${dir[e]},rgba(20,16,12,.12),rgba(20,16,12,.04) ${px(s * 0.35)},transparent ${px(s)})`,
    );
    return `background-image:${layers.join(",")}`;
  }
  /** One work standing on edge, wrapped in brown paper: its name on both sides and up the
      spine. Without a work it is a bare board. */
  function parcel(t: number, h: number, d: number, it?: ArchiveItem) {
    const name = it ? esc(it.work.title) : "";
    const side = it
      ? `<div class="pname" style="font-size:${px(Math.max(11, Math.min(h * 0.11, d * 0.12)))}">${name}</div><div class="tape"></div>`
      : "";
    const spine = it ? `<span style="font-size:${px(Math.min(t * 0.5, 15))}">${name}</span>` : "";
    return box(t, h, d, it ? "pk" : "pk blank", { attr: "data-rack", front: "spine", frontInner: spine, sideInner: side });
  }

  /* The room always carries a 3D camera transform, and arrives with a short move: on the first
     build the camera starts a step inside the room and eases back to the framed view (starting
     outside it would show the walls' outer edges); on rebuilds, a hair's nudge. Built with no
     transform and nothing moving, browsers on the Mac could paint the first frame flat (just the
     back wall, the side walls edge-on) until the mouse moved the vanishing point. The move makes
     them composite the room in 3D. */
  let first = true;
  function settle(stepIn: boolean) {
    const from = stepIn && !reduceMotion ? W * 0.06 : 0.5;
    room.style.transition = "none";
    room.style.transform = `translateZ(${px(from)})`;
    void room.offsetWidth;
    requestAnimationFrame(() => {
      room.style.transition = stepIn && !reduceMotion ? "" : "none";
      room.style.transform = "translateZ(0px)";
    });
  }

  function build() {
    W = window.innerWidth;
    H = window.innerHeight;
    const D = W * 0.95, P = W * 0.72;
    scene.style.perspective = px(P);
    /* frame the racks tighter: zoom the whole view, like a longer lens, about the vanishing
       point (the tick keeps the two together). Zooming rather than moving the camera in keeps
       the room's proportions, so the ceiling lights and the doorway sit just as designed. */
    scene.style.transform = `scale(${ZOOM})`;
    const s = H * 0.32, baseH = H * 0.03, base = ""; /* no line along the foot of the walls (it crossed the doorway) */

    /* A lower ceiling than the gallery's: the wall above the door splits evenly into door,
       title, ceiling. Hr = wall height. The ceiling carries on forward (E) over the visitor's
       head, so it still fills the top of the view. */
    const dw = W * 0.15, dh = H * 0.6, fs = Math.min(W * 0.15, H * 0.27);
    const smallF = fs * 0.055, nameF = fs * 0.1, sh = smallF * 1.4 + nameF * 1.25, gapM = H * 0.055;
    const Hr = dh + sh + gapM * 2, yc = H / 2 - Hr, E = Math.max(0, P * (1 + (2 * yc) / H)) + W * 0.05;
    const wallY = H / 2 - Hr / 2;
    const seams =
      [1, 2, 3, 4, 5].map((k) => `<div class="seam" style="left:${px((W * k) / 6)};top:0;bottom:0;width:1px"></div>`).join("") +
      [1, 2, 3, 4].map((k) => `<div class="seam" style="top:${px((D * k) / 5)};left:0;right:0;height:1px"></div>`).join("");

    /* Drop ceiling, 5 tiles across. Troffers sit in columns 2 and 4, two tiles long: one set
       over the room and one nearer the visitor, a row of plain tiles between them. Rows count
       from the line overhead; ceiling-local y runs from its front edge, E in front of it. */
    /* the ceiling runs a few pixels past the back wall (lap), so no seam opens where they meet */
    const lap = 4, tile = W / 5, Dc = D + E + lap, rows = Math.ceil(Dc / tile);
    const rowY = (r: number) => E + tile * r;
    const grid =
      [1, 2, 3, 4].map((c) => `<div class="tile" style="left:${px(tile * c)};top:0;bottom:0;width:2px"></div>`).join("") +
      Array.from({ length: rows + 1 }, (_, r) => `<div class="tile" style="top:${px(rowY(r - Math.floor(E / tile)))};left:0;right:0;height:2px"></div>`).join("");
    const fixtures = [[1, 2], [3, 2], [1, -1], [3, -1]]
      .map(
        ([c, r]) =>
          `<div class="troffer" style="left:${px(tile * c + 4)};top:${px(rowY(r) + 4)};width:${px(tile - 8)};height:${px(tile * 2 - 8)}">${[0.2, 0.43, 0.66].map((f) => `<i style="left:${f * 100}%"></i>`).join("")}</div>`,
      )
      .join("");

    /* The doorway back into the gallery, with the room's title over it (the title opens the
       map). Narrow windows have no door. */
    const hasDoor = W >= DOOR_MIN_WIDTH;
    let door = `<button type="button" class="sign" data-sign aria-label="Archive, Gallery ${esc(g.number)}, ${esc(g.name)}: open the map" style="left:${px(W / 2 - dw)};width:${px(dw * 2)};top:${px(Hr - dh - gapM - sh)};font-size:${px(nameF)};line-height:1.25">
        <small style="font-size:${px(smallF)};line-height:1.4">GALLERY ${esc(g.number)} · ARCHIVE</small>${esc(g.name)}</button>`;
    if (hasDoor) {
      door += `<button type="button" class="door" data-door aria-label="Doorway back into Gallery ${esc(g.number)}, ${esc(g.name)}" style="left:${px(W / 2 - dw / 2)};top:${px(Hr - dh)};width:${px(dw)};height:${px(dh)}"></button>`;
      /* a room plaque beside the doorway, matching the gallery's, pointing back through it */
      door += `<button type="button" class="door-sign" data-door aria-hidden="true" tabindex="-1" style="left:${px(W / 2 + dw / 2 + fs * 0.1)};top:${px(Hr - dh)};font-size:${px(fs * 0.055)}">← GALLERY</button>`;
    }

    /* The racks: a base, a backing board, steel ends, a holder bar now and then */
    const r = rng(g.slug), pick = (lo: number, hi: number) => lo + (hi - lo) * r();
    const outer = W * 0.45, inner = W * 0.125;
    const racks = hasDoor ? [{ x0: -outer, x1: -inner }, { x0: inner, x1: outer }] : [{ x0: -outer, x1: outer }];
    const Dp = W * 0.26, Hp = Hr * 0.66, bh = Hr * 0.05, post = W * 0.01, frameH = Hp * 0.92;
    const back = -D + W * 0.02, zc = back + Dp / 2, t = W * 0.024;
    const stored = items.map((it, k) => ({ it, k })).filter(({ it }) => !it.onView);
    const widthTotal = racks.reduce((sum, rk) => sum + rk.x1 - rk.x0, 0);
    const R = "data-rack";
    let pile = "", shadows = "", si = 0;

    racks.forEach((rk, ri) => {
      const w = rk.x1 - rk.x0, cx = (rk.x0 + rk.x1) / 2;
      /* this rack's share of the archived works, plus a bare board or two */
      const share = ri === racks.length - 1 ? stored.length - si : Math.round((stored.length * w) / widthTotal);
      const entries: ({ it: ArchiveItem; k: number } | null)[] = stored.slice(si, si + share);
      si += share;
      for (let f = Math.max(1, 3 - entries.length); f > 0; f--) entries.splice(Math.floor(r() * (entries.length + 1)), 0, null);

      /* the base, in short sections: Chrome leaves parts of one long 3D face undrawn */
      const bw = w + post * 4, segs = Math.ceil(bw / (W * 0.18));
      for (let i = 0; i < segs; i++) {
        pile += grp(cx - bw / 2 + (bw * (i + 0.5)) / segs, H / 2 - bh / 2, zc, box(bw / segs + 1, bh, Dp + post * 2, "steel seg", { attr: R }));
      }
      pile += grp(cx, H / 2 - bh - frameH / 2, back - post / 2, box(w + post * 2, frameH, post, "backing", { attr: R }));
      [rk.x0 - post, rk.x1 + post].forEach(
        (x) => (pile += grp(x, H / 2 - bh - frameH / 2, zc, box(post, frameH, Dp + post * 2, "steel", { attr: R }))),
      );

      /* Lay the works out left to right with uneven gaps, then fit them to the rack */
      const gaps = entries.map(() => t * pick(0.25, 2.2));
      const span = entries.length * t + gaps.reduce((sum, gp) => sum + gp, 0);
      const fit = Math.min(1, (w - t) / span);
      /* boards get a little thinner if the rack is crowded, so their bases never overlap */
      const tt = t * Math.min(1, fit);
      const xs: number[] = [], hs: number[] = [], ds: number[] = [];
      let x = rk.x0 + t / 2 + pick(0, Math.max(0, w - span * fit) * 0.5);
      entries.forEach((_, n) => {
        if (n) x += (gaps[n] + t) * fit;
        xs.push(x);
        hs.push(Hp * pick(0.68, 1));
        ds.push(Dp * pick(0.62, 1));
      });
      /* free floor either side of each work */
      const slackL = xs.map((v, n) => (n ? v - xs[n - 1] - tt : v - rk.x0 - tt / 2));
      const slackR = xs.map((v, n) => (n < xs.length - 1 ? xs[n + 1] - v - tt : rk.x1 - v - tt / 2));
      /* a small turn, limited so the corners can't swing into a neighbour */
      const turns = xs.map((_, n) => {
        const room = Math.max(0, Math.min(slackL[n], slackR[n]) * 0.45);
        const lim = Math.min(6, (Math.asin(Math.min(1, room / (ds[n] / 2))) * 180) / Math.PI);
        return pick(-lim, lim);
      });
      const pen = (n: number) => (ds[n] / 2) * Math.abs(Math.sin((turns[n] * Math.PI) / 180));
      const T = (deg: number) => Math.tan((deg * Math.PI) / 180);
      let prevTan = 0;

      entries.forEach((en, n) => {
        const x = xs[n], h = hs[n], d = ds[n];
        /* Lean: random, but never through the work on its left. At the shorter one's top the
           gap between them stays at least a board thick, so close neighbours lean together,
           the tall one resting on the short one. */
        let lo = T(-8), hi = T(8);
        if (n) lo = Math.max(lo, prevTan - Math.max(0, slackL[n] - pen(n) - pen(n - 1)) / Math.min(h, hs[n - 1]));
        else lo = Math.max(lo, -(x - rk.x0) / h);
        hi = Math.min(hi, (rk.x1 - x - tt / 2) / h);
        const tn = lo > hi ? lo : slackL[n] < t * 0.7 && n ? lo + (hi - lo) * pick(0, 0.25) : lo + (hi - lo) * r();
        prevTan = tn;
        const lean = (Math.atan(tn) * 180) / Math.PI;
        const z = back + d / 2 + pick(0, W * 0.03);
        const tf = `rotateY(${turns[n].toFixed(1)}deg) rotateZ(${lean.toFixed(1)}deg) translateY(${px(-h / 2)})`;
        pile += `<div class="grp parcel" ${R} ${en ? `data-k="${en.k}"` : ""} data-home="${x},${H / 2 - bh},${z}" data-tf="${tf}"
          style="transform:translate3d(${px(x)},${px(H / 2 - bh)},${px(z)}) ${tf}">${parcel(tt, h, d, en?.it)}</div>`;
        if (n && n % 3 === 0) {
          pile += grp(x - ((gaps[n] + t) * fit) / 2, H / 2 - bh - Hp * 0.18, zc, box(post * 0.6, Hp * 0.36, Dp, "steel", { attr: R }));
        }
      });
      shadows += `<div class="ao" style="left:${px(W / 2 + rk.x0 - W * 0.02)};top:${px(D + back - W * 0.04)};width:${px(w + W * 0.04)};height:${px(Dp + W * 0.1)};border-radius:40%;background:radial-gradient(closest-side,rgba(20,16,12,.3),rgba(20,16,12,.08) 60%,transparent)"></div>`;
    });
    const pools = racks
      .map((rk) => `<div class="pool" style="left:${px(W / 2 + (rk.x0 + rk.x1) / 2 - W * 0.26)};top:${px(D + back - W * 0.06)};width:${px(W * 0.52)};height:${px(Dp + W * 0.2)}"></div>`)
      .join("");

    /* A focusable stand-in for the racks, so keyboards can open the list too */
    const rackBtn = `<button type="button" class="rack-key" data-rack aria-label="The racks: browse this gallery's archive"></button>`;

    room.innerHTML =
      face("back", W, Hr, `translate3d(0px,${px(wallY)},${px(-D)})`, rackBtn + door + base, "", ao(["top", "bottom", "left", "right"], s)) +
      face("left", D, Hr, `translate3d(${px(-W / 2)},${px(wallY)},${px(-D / 2)}) rotateY(90deg)`, base, "", ao(["top", "bottom", "right"], s)) +
      face("right", D, Hr, `translate3d(${px(W / 2)},${px(wallY)},${px(-D / 2)}) rotateY(-90deg)`, base, "", ao(["top", "bottom", "left"], s)) +
      face("floor", W, D, `translateY(${px(H / 2)}) translateZ(${px(-D / 2)}) rotateX(90deg)`, seams + pools + shadows, "", ao(["left", "right", "top"], s * 0.9)) +
      face("ceil", W, Dc, `translateY(${px(yc)}) translateZ(${px((E - D - lap) / 2)}) rotateX(-90deg)`, grid + fixtures, "", ao(["left", "right", "bottom"], s * 0.7)) +
      pile;
    mark();
    settle(first);
    first = false;

    /* With no door, the title sits midway between the ceiling and the top of the rack as you
       see it: measure the rack's projected top against the back wall (flat and face-on) */
    if (!hasDoor) {
      requestAnimationFrame(() => {
        const wall = room.querySelector<HTMLElement>(".back"), sign = room.querySelector<HTMLElement>(".sign");
        if (!wall || !sign) return;
        const wr = wall.getBoundingClientRect();
        if (!wr.height) return;
        let top = Infinity;
        room.querySelectorAll(".parcel .face").forEach((el) => {
          const b = el.getBoundingClientRect();
          if (b.height) top = Math.min(top, b.top);
        });
        if (!isFinite(top)) top = wr.top + ((Hr - bh - frameH) / Hr) * wr.height;
        const rackTop = ((top - wr.top) * Hr) / wr.height;
        sign.style.top = px(Math.max(0, rackTop / 2 - sign.offsetHeight / 2));
      });
    }
  }

  /** The work being looked at slides out toward the visitor and straightens up; one hovered in
      the list nudges forward */
  function mark() {
    room.querySelectorAll<HTMLElement>(".parcel").forEach((el) => {
      const k = el.dataset.k === undefined ? -1 : Number(el.dataset.k);
      const [x, y, z] = (el.dataset.home ?? "0,0,0").split(",").map(Number);
      const isOut = k >= 0 && k === out, isPeek = k >= 0 && k === peek && !isOut;
      el.classList.toggle("out", isOut);
      el.classList.toggle("peek", isPeek);
      const dz = isOut ? W * 0.3 : isPeek ? W * 0.04 : 0, dy = isOut ? -H * 0.02 : 0;
      const tf = el.dataset.tf ?? "";
      el.style.transform = `translate3d(${px(x)},${px(y + dy)},${px(z + dz)}) ${isOut ? tf.replace(/rotateZ\([^)]*\)/, "rotateZ(0deg)") : tf}`;
    });
    room.classList.toggle("rack-hot", hot);
  }

  /* ---------- events ---------- */

  const onRoomClick = (e: MouseEvent) => {
    const t = e.target as HTMLElement;
    if (t.closest("[data-sign]")) {
      e.stopPropagation();
      o.onSign();
    } else if (t.closest("[data-door]")) {
      e.stopPropagation();
      o.onDoor();
    } else if (t.closest("[data-rack]")) {
      e.stopPropagation();
      o.onRack();
    }
  };
  const onOver = (e: MouseEvent) => {
    const h = !!(e.target as HTMLElement).closest(".grp[data-rack], .face[data-rack]");
    if (h !== hot) {
      hot = h;
      room.classList.toggle("rack-hot", hot);
    }
  };
  const onPointer = (e: PointerEvent) => {
    mx = e.clientX / window.innerWidth - 0.5;
    my = e.clientY / window.innerHeight - 0.5;
  };
  const onResize = () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(build, 120);
  };

  /* Parallax. With the panel open, the vanishing point settles on the middle of the open space
     and the mouse moves it less. */
  function tick() {
    raf = requestAnimationFrame(tick);
    const side = panel ? panelWidth(window.innerWidth, false) : 0;
    const cx = ((window.innerWidth - side) / 2 / window.innerWidth) * 100 - 50;
    const k = panel ? 0.35 : 1;
    const tx = reduceMotion ? cx : cx + mx * -34 * k, ty = reduceMotion ? 0 : my * -22 * k;
    ox += (tx - ox) * (reduceMotion ? 1 : 0.06);
    oy += (ty - oy) * (reduceMotion ? 1 : 0.06);
    const origin = `${(50 + ox).toFixed(2)}% ${(50 + oy).toFixed(2)}%`;
    scene.style.perspectiveOrigin = origin;
    scene.style.transformOrigin = origin;
  }

  room.addEventListener("click", onRoomClick);
  room.addEventListener("mouseover", onOver);
  window.addEventListener("pointermove", onPointer);
  window.addEventListener("resize", onResize);
  build();
  tick();
  requestAnimationFrame(() => fade.classList.remove("on"));

  return {
    show(st) {
      panel = st.panel;
      out = st.out;
      peek = st.peek;
      root.classList.toggle("open", panel);
      mark();
    },
    walkOut(done) {
      out = -1;
      peek = -1;
      mark();
      room.style.transition = "";
      room.style.transform = `translateZ(${px(W * 0.5)})`;
      timers.push(window.setTimeout(() => fade.classList.add("on"), reduceMotion ? 0 : 650));
      timers.push(window.setTimeout(done, reduceMotion ? 50 : 1000));
    },
    destroy() {
      cancelAnimationFrame(raf);
      window.clearTimeout(resizeTimer);
      timers.forEach((t) => window.clearTimeout(t));
      room.removeEventListener("click", onRoomClick);
      room.removeEventListener("mouseover", onOver);
      window.removeEventListener("pointermove", onPointer);
      window.removeEventListener("resize", onResize);
      room.innerHTML = "";
      scene.style.transform = "";
    },
  };
}

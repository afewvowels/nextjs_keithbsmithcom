/* Shatter: fracture engine. Dependency-free.
   A mesh is { p: [x,y,z, ...], t: [a,b,c,flag, ...] } with welded, shared vertices:
   closed (watertight) and wound counter-clockwise seen from outside.
   flag 0 = original outer surface, 1 = fresh fracture face.

   clip()     cuts a closed mesh with a plane, keeps the side behind it and caps the cut,
              so the result is closed again. Cut points are keyed by edge, so the two
              triangles beside an edge share them and nothing cracks.
   voronoi()  carves one cell per seed with the bisector planes to the other seeds,
              then splits each cell into its connected pieces (an ear cut off on its own). */
"use strict";
const Fracture = (() => {
  const EPS = 1e-7;                     // a vertex this close to a cutting plane counts as beyond it

  /* ---------- plane clip with capping ---------- */
  function clip(m, nx, ny, nz, w, capFlag = 1) {
    const P = m.p, T = m.t, nv = P.length / 3;
    const d = new Float64Array(nv);
    let anyIn = false, anyOut = false;
    for (let i = 0; i < nv; i++) {
      let v = P[3 * i] * nx + P[3 * i + 1] * ny + P[3 * i + 2] * nz - w;
      if (v > -EPS && v < EPS) v = EPS;               // on the plane counts as outside
      d[i] = v;
      if (v < 0) anyIn = true; else anyOut = true;
    }
    if (!anyOut) return m;
    if (!anyIn) return null;

    const np = [], nt = [];
    const remap = new Int32Array(nv).fill(-1);
    const vid = (i) => {
      if (remap[i] < 0) { remap[i] = np.length / 3; np.push(P[3 * i], P[3 * i + 1], P[3 * i + 2]); }
      return remap[i];
    };
    const cut = new Map();
    const ev = (a, b) => {
      const key = a < b ? a * nv + b : b * nv + a;
      let r = cut.get(key);
      if (r === undefined) {
        const t = d[a] / (d[a] - d[b]);
        r = np.length / 3;
        np.push(P[3 * a] + (P[3 * b] - P[3 * a]) * t,
                P[3 * a + 1] + (P[3 * b + 1] - P[3 * a + 1]) * t,
                P[3 * a + 2] + (P[3 * b + 2] - P[3 * a + 2]) * t);
        cut.set(key, r);
      }
      return r;
    };
    const capNext = new Map();                        // cap boundary: from -> to

    for (let k = 0; k < T.length; k += 4) {
      let a = T[k], b = T[k + 1], c = T[k + 2]; const f = T[k + 3];
      const ia = d[a] < 0, ib = d[b] < 0, ic = d[c] < 0;
      const n = ia + ib + ic;
      if (n === 3) { nt.push(vid(a), vid(b), vid(c), f); continue; }
      if (n === 0) continue;
      if (n === 1) {                                   // rotate so a is the one inside
        if (ib) [a, b, c] = [b, c, a]; else if (ic) [a, b, c] = [c, a, b];
        const x = ev(a, b), y = ev(c, a);
        nt.push(vid(a), x, y, f);
        capNext.set(y, x);
      } else {                                         // rotate so c is the one outside
        if (!ia) [a, b, c] = [b, c, a]; else if (!ib) [a, b, c] = [c, a, b];
        const x = ev(b, c), y = ev(c, a);
        const va = vid(a), vb = vid(b);
        nt.push(va, vb, x, f, va, x, y, f);
        capNext.set(y, x);
      }
    }

    // Chain the cap edges into loops, flatten them onto the plane, triangulate.
    let ux, uy, uz;                                   // u ⟂ n, v = n × u, so CCW in (u,v) faces +n
    if (Math.abs(nx) < 0.9) { ux = 0; uy = nz; uz = -ny; } else { ux = -nz; uy = 0; uz = nx; }
    const ul = Math.hypot(ux, uy, uz); ux /= ul; uy /= ul; uz /= ul;
    const vx = ny * uz - nz * uy, vy = nz * ux - nx * uz, vz = nx * uy - ny * ux;
    const loops = [], used = new Set();
    for (const s of capNext.keys()) {
      if (used.has(s)) continue;
      const loop = [];
      let x = s, guard = 0;
      while (x !== undefined && !used.has(x) && guard++ < 1e6) {
        used.add(x);
        loop.push({ i: x, x: np[3 * x] * ux + np[3 * x + 1] * uy + np[3 * x + 2] * uz,
                          y: np[3 * x] * vx + np[3 * x + 1] * vy + np[3 * x + 2] * vz });
        x = capNext.get(x);
      }
      if (loop.length >= 3) loops.push(loop);
    }
    for (const [a, b, c] of triangulate(loops)) nt.push(a, b, c, capFlag);
    return nt.length ? { p: np, t: nt } : null;
  }

  /* ---------- polygon-with-holes triangulation (ear clipping, holes bridged in) ---------- */
  const area2 = (L) => { let s = 0; for (let i = 0, j = L.length - 1; i < L.length; j = i++) s += (L[j].x - L[i].x) * (L[j].y + L[i].y); return s; };
  const cross = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  function inPoly(pt, L) {
    let inside = false;
    for (let i = 0, j = L.length - 1; i < L.length; j = i++) {
      const a = L[i], b = L[j];
      if ((a.y > pt.y) !== (b.y > pt.y) && pt.x < (b.x - a.x) * (pt.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
    }
    return inside;
  }
  function triangulate(loops) {
    const outers = [], holes = [];
    for (const L of loops) {
      const A = area2(L);                               // area2 > 0 means CCW
      if (Math.abs(A) < 1e-14) continue;
      (A > 0 ? outers : holes).push({ L, A: Math.abs(A), holes: [] });
    }
    for (const h of holes) {
      let best = null;
      for (const o of outers) if ((!best || o.A < best.A) && inPoly(h.L[0], o.L)) best = o;
      if (best) best.holes.push(h.L);
    }
    const tris = [];
    for (const o of outers) earclip(bridge(o.L.slice(), o.holes), tris);
    return tris;
  }
  function bridge(poly, holes) {
    if (!holes.length) return poly;
    const hs = holes.map((L) => {
      let m = 0; for (let i = 1; i < L.length; i++) if (L[i].x > L[m].x) m = i;
      return { L, m };
    }).sort((a, b) => b.L[b.m].x - a.L[a.m].x);
    for (const { L, m } of hs) {
      const M = L[m];
      // nearest edge hit by a ray from M towards +x
      let bestX = Infinity, pi = -1;
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i], b = poly[(i + 1) % poly.length];
        if ((a.y <= M.y && b.y >= M.y) || (b.y <= M.y && a.y >= M.y)) {
          const x = a.y === b.y ? Math.max(a.x, b.x) : a.x + (M.y - a.y) * (b.x - a.x) / (b.y - a.y);
          if (x >= M.x - 1e-12 && x < bestX) { bestX = x; pi = a.x > b.x ? i : (i + 1) % poly.length; }
        }
      }
      if (pi < 0) continue;                              // hole outside? leave it
      // a vertex inside triangle (M, hit, P) blocks the view: take the one closest in angle
      const P0 = poly[pi], I = { x: bestX, y: M.y };
      let tanMin = Infinity;
      for (let i = 0; i < poly.length; i++) {
        const p = poly[i];
        if (p === P0 || p.x < M.x) continue;
        if (pointInTri(p, M, I, P0) || pointInTri(p, M, P0, I)) {
          const tan = Math.abs(M.y - p.y) / Math.max(p.x - M.x, 1e-15);
          if (tan < tanMin || (tan === tanMin && p.x > poly[pi].x)) { tanMin = tan; pi = i; }
        }
      }
      const P = poly[pi];
      const ring = [];
      for (let k = 0; k <= L.length; k++) ring.push(L[(m + k) % L.length]);   // M ... back to M
      poly.splice(pi + 1, 0, ...ring, P);
    }
    return poly;
  }
  function pointInTri(p, a, b, c) {
    return cross(a, b, p) >= 0 && cross(b, c, p) >= 0 && cross(c, a, p) >= 0;
  }
  function earclip(poly, out) {
    const pts = poly.slice();
    let guard = 0;
    while (pts.length > 3 && guard++ < 100000) {
      const n = pts.length;
      let clipped = false, bestI = -1, bestC = -Infinity;
      for (let i = 0; i < n; i++) {
        const a = pts[(i + n - 1) % n], b = pts[i], c = pts[(i + 1) % n];
        // A bridge leaves copies of the same vertex in the ring. Where two copies meet, or a
        // vertex sits between two copies of one point (a spike), drop it with no triangle:
        // a triangle with a repeated corner would use an edge twice and open a crack later.
        if (a.i === b.i || b.i === c.i) { pts.splice(i, 1); clipped = true; break; }
        if (a.i === c.i) { pts.splice(i, 1); pts.splice(i % pts.length, 1); clipped = true; break; }
        const cr = cross(a, b, c);
        if (cr > bestC) { bestC = cr; bestI = i; }
        if (Math.abs(cr) < 1e-18) {                     // collinear or spike: degenerate, drop it
          out.push([a.i, b.i, c.i]); pts.splice(i, 1); clipped = true; break;
        }
        if (cr < 0) continue;                           // reflex
        let ok = true;
        for (let j = 0; j < n && ok; j++) {
          const p = pts[j];
          if (p === a || p === b || p === c) continue;
          if ((p.x === a.x && p.y === a.y) || (p.x === b.x && p.y === b.y) || (p.x === c.x && p.y === c.y)) continue;
          const pa = pts[(j + n - 1) % n], pc = pts[(j + 1) % n];
          if (cross(pa, p, pc) > 0) continue;           // only reflex points can sit in an ear
          if (pointInTri(p, a, b, c)) ok = false;
        }
        if (ok) { out.push([a.i, b.i, c.i]); pts.splice(i, 1); clipped = true; break; }
      }
      if (!clipped) {
        // Stuck (it happens round bridge vertices that appear twice): split the ring along a
        // clean diagonal and clip the halves. Only if there is none, take the most convex corner.
        const parts = split(pts);
        if (parts) { earclip(parts[0], out); earclip(parts[1], out); return; }
        const i = bestI, a = pts[(i + n - 1) % n], b = pts[i], c = pts[(i + 1) % n];
        out.push([a.i, b.i, c.i]); pts.splice(i, 1);
      }
    }
    if (pts.length === 3 && pts[0].i !== pts[1].i && pts[1].i !== pts[2].i && pts[0].i !== pts[2].i) out.push([pts[0].i, pts[1].i, pts[2].i]);
  }

  function split(pts) {
    const n = pts.length;
    const same = (p, q) => p.i === q.i || (p.x === q.x && p.y === q.y);
    const inside = (k, b) => {                          // is b inside the corner at pts[k]?
      const a = pts[k], pv = pts[(k + n - 1) % n], nx = pts[(k + 1) % n];
      return cross(pv, a, nx) >= 0 ? cross(a, nx, b) > 0 && cross(pv, a, b) > 0 : cross(a, nx, b) > 0 || cross(pv, a, b) > 0;
    };
    for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const a = pts[i], b = pts[j];
      if (same(a, b) || !inside(i, b) || !inside(j, a)) continue;
      let ok = true;
      for (let k = 0; k < n && ok; k++) {
        const p = pts[k], q = pts[(k + 1) % n];
        if (same(p, a) || same(p, b) || same(q, a) || same(q, b)) continue;
        if (cross(a, b, p) * cross(a, b, q) < 0 && cross(p, q, a) * cross(p, q, b) < 0) ok = false;
      }
      if (ok && inPoly({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, pts)) return [pts.slice(i, j + 1), pts.slice(j).concat(pts.slice(0, i + 1))];
    }
    return null;
  }

  /* ---------- helpers ---------- */
  function components(m) {
    const nv = m.p.length / 3, par = new Int32Array(nv);
    for (let i = 0; i < nv; i++) par[i] = i;
    const f = (x) => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
    const T = m.t;
    for (let k = 0; k < T.length; k += 4) { par[f(T[k])] = f(T[k + 1]); par[f(T[k + 1])] = f(T[k + 2]); }
    const groups = new Map();
    for (let k = 0; k < T.length; k += 4) {
      const r = f(T[k]);
      let g = groups.get(r);
      if (!g) { g = { p: [], t: [], map: new Map() }; groups.set(r, g); }
      for (let q = 0; q < 3; q++) {
        const v = T[k + q];
        let j = g.map.get(v);
        if (j === undefined) { j = g.p.length / 3; g.map.set(v, j); g.p.push(m.p[3 * v], m.p[3 * v + 1], m.p[3 * v + 2]); }
        g.t.push(j);
      }
      g.t.push(T[k + 3]);
    }
    return [...groups.values()].map((g) => ({ p: g.p, t: g.t }));
  }
  function volume(m) {
    const P = m.p, T = m.t; let v = 0;
    for (let k = 0; k < T.length; k += 4) {
      const a = 3 * T[k], b = 3 * T[k + 1], c = 3 * T[k + 2];
      v += P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1])
         - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c])
         + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c]);
    }
    return v / 6;
  }
  function centroid(m) {                               // volume centroid
    const P = m.p, T = m.t; let V = 0, cx = 0, cy = 0, cz = 0;
    for (let k = 0; k < T.length; k += 4) {
      const a = 3 * T[k], b = 3 * T[k + 1], c = 3 * T[k + 2];
      const v = (P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1])
               - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c])
               + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c])) / 6;
      V += v; cx += v * (P[a] + P[b] + P[c]) / 4; cy += v * (P[a + 1] + P[b + 1] + P[c + 1]) / 4; cz += v * (P[a + 2] + P[b + 2] + P[c + 2]) / 4;
    }
    return Math.abs(V) > 1e-15 ? [cx / V, cy / V, cz / V, V] : [P[0], P[1], P[2], 0];
  }
  function bounds(m) {
    const P = m.p, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < P.length; i += 3) for (let q = 0; q < 3; q++) { lo[q] = Math.min(lo[q], P[i + q]); hi[q] = Math.max(hi[q], P[i + q]); }
    return { lo, hi };
  }
  // Ray hit (Möller–Trumbore): nearest t > 0, or null.
  function raycast(m, o, dir) {
    const P = m.p, T = m.t; let best = null;
    for (let k = 0; k < T.length; k += 4) {
      const a = 3 * T[k], b = 3 * T[k + 1], c = 3 * T[k + 2];
      const e1 = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]];
      const e2 = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]];
      const h = [dir[1] * e2[2] - dir[2] * e2[1], dir[2] * e2[0] - dir[0] * e2[2], dir[0] * e2[1] - dir[1] * e2[0]];
      const det = e1[0] * h[0] + e1[1] * h[1] + e1[2] * h[2];
      if (Math.abs(det) < 1e-14) continue;
      const inv = 1 / det, s = [o[0] - P[a], o[1] - P[a + 1], o[2] - P[a + 2]];
      const u = (s[0] * h[0] + s[1] * h[1] + s[2] * h[2]) * inv; if (u < 0 || u > 1) continue;
      const q = [s[1] * e1[2] - s[2] * e1[1], s[2] * e1[0] - s[0] * e1[2], s[0] * e1[1] - s[1] * e1[0]];
      const v = (dir[0] * q[0] + dir[1] * q[1] + dir[2] * q[2]) * inv; if (v < 0 || u + v > 1) continue;
      const t = (e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) * inv;
      if (t > 1e-9 && (!best || t < best.t)) best = { t, tri: k / 4 };
    }
    return best;
  }
  function inside(m, pt) {                             // crossing parity along a skewed ray
    const dir = [0.5773, 0.5774, 0.5776], P = m.p, T = m.t; let n = 0;
    for (let k = 0; k < T.length; k += 4) {
      const a = 3 * T[k], b = 3 * T[k + 1], c = 3 * T[k + 2];
      const e1 = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]];
      const e2 = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]];
      const h = [dir[1] * e2[2] - dir[2] * e2[1], dir[2] * e2[0] - dir[0] * e2[2], dir[0] * e2[1] - dir[1] * e2[0]];
      const det = e1[0] * h[0] + e1[1] * h[1] + e1[2] * h[2];
      if (Math.abs(det) < 1e-14) continue;
      const inv = 1 / det, s = [pt[0] - P[a], pt[1] - P[a + 1], pt[2] - P[a + 2]];
      const u = (s[0] * h[0] + s[1] * h[1] + s[2] * h[2]) * inv; if (u < 0 || u > 1) continue;
      const q = [s[1] * e1[2] - s[2] * e1[1], s[2] * e1[0] - s[0] * e1[2], s[0] * e1[1] - s[1] * e1[0]];
      const v = (dir[0] * q[0] + dir[1] * q[1] + dir[2] * q[2]) * inv; if (v < 0 || u + v > 1) continue;
      if ((e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) * inv > 0) n++;
    }
    return (n & 1) === 1;
  }

  /* ---------- Voronoi fracture ---------- */
  function voronoi(mesh, seeds, minVolume = 0) {
    const out = [];
    for (let i = 0; i < seeds.length; i++) {
      const s = seeds[i];
      const others = [];
      for (let j = 0; j < seeds.length; j++) if (j !== i) {
        const o = seeds[j], dx = o[0] - s[0], dy = o[1] - s[1], dz = o[2] - s[2];
        const dd = Math.hypot(dx, dy, dz);
        if (dd > 1e-9) others.push({ o, dd, dx, dy, dz });
      }
      others.sort((a, b) => a.dd - b.dd);
      let m = mesh, R = reach(mesh, s);
      for (const q of others) {
        if (q.dd / 2 > R) break;                         // no vertex is far enough to be cut
        const nx = q.dx / q.dd, ny = q.dy / q.dd, nz = q.dz / q.dd;
        const w = nx * (s[0] + q.o[0]) / 2 + ny * (s[1] + q.o[1]) / 2 + nz * (s[2] + q.o[2]) / 2;
        const c = clip(m, nx, ny, nz, w);
        if (!c) { m = null; break; }
        if (c !== m) { m = c; R = reach(m, s); }
      }
      if (m) for (const piece of components(m)) if (volume(piece) > minVolume) out.push(piece);
    }
    return out;
  }
  function reach(m, s) {
    let r = 0; const P = m.p;
    for (let i = 0; i < P.length; i += 3) r = Math.max(r, (P[i] - s[0]) ** 2 + (P[i + 1] - s[1]) ** 2 + (P[i + 2] - s[2]) ** 2);
    return Math.sqrt(r);
  }

  /* ---------- random polyhedra: the solid inside N planes ---------- */
  function polyhedron(faces, rnd = Math.random) {
    // Fibonacci directions, jittered and turned at random, each plane pushed in or out a little,
    // the whole thing stretched a touch: no two faces come out the same shape.
    const ga = Math.PI * (3 - Math.sqrt(5)), rot = randomRotation(rnd);
    const jitter = 0.9 / Math.sqrt(faces);
    const stretch = [0.8 + rnd() * 0.45, 0.8 + rnd() * 0.45, 0.8 + rnd() * 0.45];
    const planes = [];
    for (let k = 0; k < faces; k++) {
      const y = 1 - (2 * k + 1) / faces, r = Math.sqrt(1 - y * y), th = ga * k;
      let n = [Math.cos(th) * r + (rnd() - 0.5) * jitter, y + (rnd() - 0.5) * jitter, Math.sin(th) * r + (rnd() - 0.5) * jitter];
      n = mulMat(rot, n);
      n = [n[0] / stretch[0], n[1] / stretch[1], n[2] / stretch[2]];
      const l = Math.hypot(n[0], n[1], n[2]);
      planes.push([n[0] / l, n[1] / l, n[2] / l, 0.82 + rnd() * 0.3]);
    }
    return fromPlanes(planes);
  }
  // Each plane's face: a big square on the plane, cut down by every other plane.
  function fromPlanes(planes) {
    const p = [], t = [], cell = new Map(), TOL = 1e-6;
    faceCount = 0;
    const weld = (x, y, z) => {
      const cx = Math.round(x / TOL / 4), cy = Math.round(y / TOL / 4), cz = Math.round(z / TOL / 4);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
        const list = cell.get((cx + a) + "," + (cy + b) + "," + (cz + c));
        if (list) for (const i of list) if (Math.abs(p[3 * i] - x) < TOL && Math.abs(p[3 * i + 1] - y) < TOL && Math.abs(p[3 * i + 2] - z) < TOL) return i;
      }
      const i = p.length / 3; p.push(x, y, z);
      const key = cx + "," + cy + "," + cz; (cell.get(key) || cell.set(key, []).get(key)).push(i);
      return i;
    };
    for (let i = 0; i < planes.length; i++) {
      const [nx, ny, nz, w] = planes[i];
      let ux, uy, uz;
      if (Math.abs(nx) < 0.9) { ux = 0; uy = nz; uz = -ny; } else { ux = -nz; uy = 0; uz = nx; }
      const ul = Math.hypot(ux, uy, uz); ux /= ul; uy /= ul; uz /= ul;
      const vx = ny * uz - nz * uy, vy = nz * ux - nx * uz, vz = nx * uy - ny * ux;
      const S = 10, ox = nx * w, oy = ny * w, oz = nz * w;
      let poly = [[-S, -S], [S, -S], [S, S], [-S, S]].map(([a, b]) => [ox + ux * a + vx * b, oy + uy * a + vy * b, oz + uz * a + vz * b]);
      for (let j = 0; j < planes.length && poly.length; j++) {
        if (j === i) continue;
        const [mx, my, mz, mw] = planes[j], out = [];
        for (let k = 0; k < poly.length; k++) {
          const A = poly[k], B = poly[(k + 1) % poly.length];
          const da = A[0] * mx + A[1] * my + A[2] * mz - mw, db = B[0] * mx + B[1] * my + B[2] * mz - mw;
          if (da <= 0) out.push(A);
          if ((da < 0) !== (db < 0) && da !== db) { const s = da / (da - db); out.push([A[0] + (B[0] - A[0]) * s, A[1] + (B[1] - A[1]) * s, A[2] + (B[2] - A[2]) * s]); }
        }
        poly = out;
      }
      const ids = [];
      for (const q of poly) { const id = weld(q[0], q[1], q[2]); if (ids[ids.length - 1] !== id) ids.push(id); }
      while (ids.length > 1 && ids[0] === ids[ids.length - 1]) ids.pop();
      for (let k = 1; k + 1 < ids.length; k++) t.push(ids[0], ids[k], ids[k + 1], 0);   // CCW seen along +n
      if (ids.length >= 3) faceCount++;
    }
    return { p, t, faces: faceCount };
  }
  let faceCount = 0;

  /* ---------- one break, as the page (or its worker) asks for it ----------
     job = { p, t, hit:[x,y,z], normal:[x,y,z], count, size }, all in the mesh's own frame.
     Seeds crowd round the hit (small chips there, big slabs further off) and a few go anywhere.
     Each piece comes back centred on its own centre of mass, with that centre in c. */
  function job(j) {
    const mesh = { p: j.p, t: j.t }, hit = j.hit, n = j.normal, size = j.size, rnd = Math.random;
    const total = Math.abs(volume(mesh));
    const seeds = [];
    const chip = [hit[0] - n[0] * size * 0.05, hit[1] - n[1] * size * 0.05, hit[2] - n[2] * size * 0.05];
    if (inside(mesh, chip)) seeds.push(chip);
    const near = Math.round(j.count * 0.6);
    let tries = 0;
    while (seeds.length < near && tries++ < 3000) {
      const z = rnd() * 2 - 1, a = rnd() * Math.PI * 2, s = Math.sqrt(1 - z * z);
      const r = size * 0.8 * Math.pow(rnd(), 1.5);
      const q = [hit[0] + Math.cos(a) * s * r, hit[1] + Math.sin(a) * s * r, hit[2] + z * r];
      if (inside(mesh, q)) seeds.push(q);
    }
    const { lo, hi } = bounds(mesh);
    while (seeds.length < j.count && tries++ < 6000) {
      const q = [lo[0] + rnd() * (hi[0] - lo[0]), lo[1] + rnd() * (hi[1] - lo[1]), lo[2] + rnd() * (hi[2] - lo[2])];
      if (inside(mesh, q)) seeds.push(q);
    }
    const pieces = seeds.length >= 2 ? voronoi(mesh, seeds, total * 2e-5) : [{ p: Array.from(mesh.p), t: Array.from(mesh.t) }];
    return pieces.map((pc) => {
      const c = centroid(pc), p = new Float32Array(pc.p.length);
      for (let i = 0; i < p.length; i += 3) { p[i] = pc.p[i] - c[0]; p[i + 1] = pc.p[i + 1] - c[1]; p[i + 2] = pc.p[i + 2] - c[2]; }
      return { p, t: Int32Array.from(pc.t), c: [c[0], c[1], c[2]], v: c[3] };
    });
  }
  function randomRotation(rnd) {                       // uniform random rotation matrix (from a quaternion)
    const u1 = rnd(), u2 = rnd() * 2 * Math.PI, u3 = rnd() * 2 * Math.PI;
    const a = Math.sqrt(1 - u1), b = Math.sqrt(u1);
    const x = a * Math.sin(u2), y = a * Math.cos(u2), z = b * Math.sin(u3), w = b * Math.cos(u3);
    return [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w),
            2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w),
            2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)];
  }
  const mulMat = (M, v) => [M[0] * v[0] + M[1] * v[1] + M[2] * v[2], M[3] * v[0] + M[4] * v[1] + M[5] * v[2], M[6] * v[0] + M[7] * v[1] + M[8] * v[2]];

  return { clip, voronoi, components, volume, centroid, bounds, raycast, inside, polyhedron, randomRotation, triangulate, job };
})();
if (typeof module !== "undefined") module.exports = Fracture;

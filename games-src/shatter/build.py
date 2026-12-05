"""Build the Shatter gallery piece into one self-contained page.

Takes the Assignment 04 enemy (Blender's Suzanne) out of the built game page, welds it,
fills its four open holes (the eye sockets and the backs of the eyes) so it is watertight,
then inlines it and the fracture engine into src/template.html.

Usage (from this folder):  python build.py [../../public/games/assignment-04/index.html] [../../public/games/shatter/index.html]
"""
import base64, json, pathlib, re, struct, sys

here = pathlib.Path(__file__).parent
src = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else here / "../../public/games/assignment-04/index.html"
out = pathlib.Path(sys.argv[2]) if len(sys.argv) > 2 else here / "../../public/games/shatter/index.html"

# --- the enemy, out of the game page -----------------------------------------------------
glb = base64.b64decode(re.search(r"enemy: '([A-Za-z0-9+/=]+)'", src.read_text(encoding="utf-8")).group(1))
jlen = struct.unpack("<I", glb[12:16])[0]
gj = json.loads(glb[20:20 + jlen])
bin_ = glb[20 + jlen + 8:]

def accessor(i, fmt, n):
    a = gj["accessors"][i]
    bv = gj["bufferViews"][a["bufferView"]]
    off = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
    size = struct.calcsize("<" + fmt)
    return [struct.unpack_from("<" + fmt * n, bin_, off + k * size * n) for k in range(a["count"])]

prim = gj["meshes"][0]["primitives"][0]
pos = accessor(prim["attributes"]["POSITION"], "f", 3)
idx = [i[0] for i in accessor(prim["indices"], "H", 1)]

# weld: the export splits vertices along UV seams
verts, weld = [], {}
remap = []
for p in pos:
    key = tuple(round(c, 5) for c in p)
    if key not in weld:
        weld[key] = len(verts)
        x, y, z = key
        verts.append([x, -z, y])          # as stored, the head lies chin-up facing +y: stand it upright, facing +z
    remap.append(weld[key])
tris = [[remap[idx[k]], remap[idx[k + 1]], remap[idx[k + 2]]] for k in range(0, len(idx), 3)]

# fill every open loop with a fan round its centre
edges = {(t[k], t[(k + 1) % 3]) for t in tris for k in range(3)}
nxt = {c: a for (a, c) in edges if (c, a) not in edges}
seen = set()
for s in list(nxt):
    if s in seen:
        continue
    loop, x = [s], nxt[s]
    seen.add(s)
    while x != s:
        loop.append(x); seen.add(x); x = nxt[x]
    centre = [sum(verts[i][q] for i in loop) / len(loop) for q in range(3)]
    verts.append(centre)
    ci = len(verts) - 1
    for k in range(len(loop)):
        tris.append([ci, loop[k], loop[(k + 1) % len(loop)]])

# check: closed, each edge once each way
count = {}
for t in tris:
    for k in range(3):
        e = (t[k], t[(k + 1) % 3])
        count[e] = count.get(e, 0) + 1
bad = [e for e, c in count.items() if c != 1 or count.get((e[1], e[0])) != 1]
if bad:
    sys.exit(f"enemy mesh is not watertight after filling ({len(bad)} bad edges)")

# Split into its closed shells (the head and the two eyeballs). The eyes sit in their
# sockets, overlapping the head, so they must be cut as separate solids: a single mesh
# that passes through itself has cross-sections that cross, and those can't be capped.
edge_tris = {}
for k, t in enumerate(tris):
    for q in range(3):
        e = (min(t[q], t[(q + 1) % 3]), max(t[q], t[(q + 1) % 3]))
        edge_tris.setdefault(e, []).append(k)
parent = list(range(len(tris)))
def root(x):
    while parent[x] != x:
        parent[x] = parent[parent[x]]
        x = parent[x]
    return x
for ks in edge_tris.values():
    for k in ks[1:]:
        parent[root(k)] = root(ks[0])
shells = {}
for k, t in enumerate(tris):
    shells.setdefault(root(k), []).append(t)
out_shells = []
for group in sorted(shells.values(), key=len, reverse=True):     # head first
    local, v_out, t_out = {}, [], []
    for t in group:
        for i in t:
            if i not in local:
                local[i] = len(v_out) // 3
                v_out += [round(c, 4) for c in verts[i]]
            t_out.append(local[i])
    out_shells.append({"v": v_out, "t": t_out})

enemy = json.dumps(out_shells, separators=(",", ":"))

# --- the page ---------------------------------------------------------------------------
html = (here / "src/template.html").read_text(encoding="utf-8")
html = html.replace("%%FRACTURE%%", (here / "src/fracture.js").read_text(encoding="utf-8").strip())
html = html.replace("%%ENEMY%%", enemy)
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(html, encoding="utf-8")
print(out, len(html.encode()), "bytes; enemy shells:", ", ".join(f"{len(s['t']) // 3} triangles" for s in out_shells))

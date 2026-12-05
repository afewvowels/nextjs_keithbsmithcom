"""Bake the trained Chameleon brain and its mesh into one self-contained page.
Usage: python build.py <brain .onnx> <chameleon .glb> <out index.html>

  python games-src/chameleon/build.py ^
    ../unity_ml-agents_exhibits/unity_ml-agents_exhibits/Assets/Exhibits/Chameleon/Models/Chameleon-04.onnx ^
    ../unity_ml-agents_exhibits/unity_ml-agents_exhibits/Assets/Meshes/Chemeleon.glb ^
    public/games/chameleon/index.html

The brain is the ML-Agents policy (24 observations -> 128 -> 128 swish -> 21 three-way branches).
Its weights are copied out of the .onnx as float32. The mesh's first node is the branch; the
rest are the body parts the brain colours. Needs Python 3 and NumPy (no onnx package).
"""
import base64, json, pathlib, struct, sys

import numpy as np

sys.path.insert(0, str(pathlib.Path(__file__).parent))
import onnxlite  # noqa: E402

onnx_path, glb_path, out = (pathlib.Path(a) for a in sys.argv[1:4])

# ---- Brain ----
nodes, W, _, _ = onnxlite.load(str(onnx_path))
pre = "network_body._body_endoder.seq_layers."
w0, b0 = W[pre + "0.weight"], W[pre + "0.bias"]
w2, b2 = W[pre + "2.weight"], W[pre + "2.bias"]
n_branches = sum(1 for k in W if k.startswith("action_model._discrete_distribution.branches.") and k.endswith(".weight"))
bw = np.stack([W[f"action_model._discrete_distribution.branches.{k}.weight"] for k in range(n_branches)])
bb = np.stack([W[f"action_model._discrete_distribution.branches.{k}.bias"] for k in range(n_branches)])
n_obs, hidden = w0.shape[1], w0.shape[0]
brain = np.concatenate([a.astype(np.float32).ravel() for a in (w0, b0, w2, b2, bw, bb)])
brain_meta = {"obs": int(n_obs), "hidden": int(hidden), "branches": int(n_branches), "size": int(bw.shape[1])}

# ---- Mesh ----
b = glb_path.read_bytes()
jl = struct.unpack("<I", b[12:16])[0]
gj = json.loads(b[20:20 + jl])
o = 20 + jl
bl = struct.unpack("<I", b[o:o + 4])[0]
binc = b[o + 8:o + 8 + bl]
CT = {5126: np.float32, 5123: np.uint16, 5125: np.uint32, 5121: np.uint8}
NC = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}

def acc(i):
    a = gj["accessors"][i]
    v = gj["bufferViews"][a["bufferView"]]
    off = v.get("byteOffset", 0) + a.get("byteOffset", 0)
    n = NC[a["type"]]
    arr = np.frombuffer(binc, dtype=CT[a["componentType"]], count=a["count"] * n, offset=off)
    return arr.reshape(a["count"], n) if n > 1 else arr

# Mesh-local coordinates are already Y-up; the exporter's parent rotation is ignored.
parts = []
for node in gj["nodes"]:
    if "mesh" not in node:
        continue
    pr = gj["meshes"][node["mesh"]]["primitives"][0]
    P = acc(pr["attributes"]["POSITION"]).astype(np.float32)
    N = acc(pr["attributes"]["NORMAL"]).astype(np.float32)
    I = acc(pr["indices"]).astype(np.uint32)
    assert len(P) < 65536
    parts.append((node.get("name", ""), P, N, I))

allP = np.concatenate([p[1] for p in parts])
lo, hi = allP.min(0), allP.max(0)
center = (lo + hi) / 2
half = (hi - lo) / 2
chunks, meta_parts = [], []
for name, P, N, I in parts:
    q = np.round((P - center) / half * 32767).clip(-32767, 32767).astype(np.int16)
    n = np.round(N / np.linalg.norm(N, axis=1, keepdims=True).clip(1e-6) * 127).astype(np.int8)
    for arr in (q, n):
        chunks.append(arr.tobytes())
        if len(chunks[-1]) % 4:
            chunks[-1] += b"\0" * (4 - len(chunks[-1]) % 4)
    chunks.append(I.astype(np.uint16).tobytes())
    if len(chunks[-1]) % 4:
        chunks[-1] += b"\0" * (4 - len(chunks[-1]) % 4)
    meta_parts.append({"name": name, "verts": int(len(P)), "indices": int(len(I))})
mesh = b"".join(chunks)
mesh_meta = {"center": center.round(5).tolist(), "half": half.round(5).tolist(), "parts": meta_parts}

body_parts = len(parts) - 1
assert n_obs == 3 + 3 * body_parts and n_branches == 3 * body_parts, (n_obs, n_branches, body_parts)

html = (pathlib.Path(__file__).parent / "src/template.html").read_text(encoding="utf-8")
html = html.replace("%%BRAIN%%", base64.b64encode(brain.tobytes()).decode())
html = html.replace("%%MESH%%", base64.b64encode(mesh).decode())
html = html.replace("%%META%%", json.dumps({"brain": brain_meta, "mesh": mesh_meta}))
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(html, encoding="utf-8")
print(out, len(html.encode()), "bytes;", body_parts, "body parts;", len(brain), "weights")

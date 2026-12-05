"""Bake Cube Guy's trained brain and his 2019 face into one self-contained page.
Usage: python build.py <brain .onnx> <cubeface.png> <out index.html>

  python games-src/cubeguy/build.py ^
    ../unity_ml-agents_exhibits/results/cubeguy-05/CubeGuy.onnx ^
    ../unity_ml-agents_exhibits/unity_ml-agents_exhibits/Assets/Exhibits/CubeGuy/Textures/cubeface.png ^
    public/games/cubeguy/index.html

The brain is the ML-Agents policy (14 observations -> 128 -> 128 swish -> 3 three-way
branches: move, turn, strafe). The world it plays in is CubeGuyWorld.cs, copied into the
template line for line. Needs Python 3 and NumPy.
"""
import base64, json, pathlib, sys

import numpy as np

here = pathlib.Path(__file__).parent
sys.path.insert(0, str(here.parent / "chameleon"))
import onnxlite  # noqa: E402

onnx_path, face_png, out = (pathlib.Path(a) for a in sys.argv[1:4])

_, W, _, _ = onnxlite.load(str(onnx_path))
pre = "network_body._body_endoder.seq_layers."
w0, b0 = W[pre + "0.weight"], W[pre + "0.bias"]
w2, b2 = W[pre + "2.weight"], W[pre + "2.bias"]
n_branches = sum(1 for k in W if k.startswith("action_model._discrete_distribution.branches.") and k.endswith(".weight"))
bw = np.stack([W[f"action_model._discrete_distribution.branches.{k}.weight"] for k in range(n_branches)])
bb = np.stack([W[f"action_model._discrete_distribution.branches.{k}.bias"] for k in range(n_branches)])
brain = np.concatenate([a.astype(np.float32).ravel() for a in (w0, b0, w2, b2, bw, bb)])
meta = {"obs": int(w0.shape[1]), "hidden": int(w0.shape[0]), "branches": int(n_branches), "size": int(bw.shape[1])}
assert meta["obs"] == 14 and meta["branches"] == 3, meta

html = (here / "src/template.html").read_text(encoding="utf-8")
html = html.replace("%%BRAIN%%", base64.b64encode(brain.tobytes()).decode())
html = html.replace("%%META%%", json.dumps(meta))
html = html.replace("%%FACE%%", "data:image/png;base64," + base64.b64encode(face_png.read_bytes()).decode())
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(html, encoding="utf-8")
print(out, len(html.encode()), "bytes;", len(brain), "weights")

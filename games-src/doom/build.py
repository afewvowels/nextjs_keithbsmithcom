"""Bake the doom clone's trained brain into one self-contained page.
Usage: python build.py <brain .onnx> <out index.html>

  python games-src/doom/build.py ^
    ../unity_ml-agents_exhibits/results/doom-02/Doom.onnx ^
    public/games/doom/index.html

The brain is the ML-Agents policy (90 observations x 3 stacked frames = 270 -> 256 -> 256
swish -> four choices: move, turn, strafe, fire). Its weights are stored as float16 to keep
the page small. The world it plays in is DoomWorld.cs, copied into src/core.js line for line.
Needs Python 3 and NumPy.
"""
import base64, json, pathlib, sys

import numpy as np

here = pathlib.Path(__file__).parent
sys.path.insert(0, str(here.parent / "chameleon"))
import onnxlite  # noqa: E402

onnx_path, out = (pathlib.Path(a) for a in sys.argv[1:3])
_, W, _, _ = onnxlite.load(str(onnx_path))
pre = "network_body._body_endoder.seq_layers."
n_branches = sum(1 for k in W if k.startswith("action_model._discrete_distribution.branches.") and k.endswith(".weight"))
bw = [W[f"action_model._discrete_distribution.branches.{k}.weight"] for k in range(n_branches)]
bb = [W[f"action_model._discrete_distribution.branches.{k}.bias"] for k in range(n_branches)]
parts = [W[pre + "0.weight"], W[pre + "0.bias"], W[pre + "2.weight"], W[pre + "2.bias"], *bw, *bb]
flat = np.concatenate([p.astype(np.float32).ravel() for p in parts]).astype(np.float16)
meta = {"obs": int(parts[0].shape[1]), "hidden": int(parts[0].shape[0]), "sizes": [int(b.shape[0]) for b in bw]}
assert meta["obs"] == 270 and meta["sizes"] == [3, 3, 3, 2], meta

core = (here / "src/core.js").read_text(encoding="utf-8")
html = (here / "src/template.html").read_text(encoding="utf-8")
html = html.replace("%%CORE%%", core)
html = html.replace("%%BRAIN%%", base64.b64encode(flat.tobytes()).decode())
html = html.replace("%%META%%", json.dumps(meta))
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(html, encoding="utf-8")
print(out, len(html.encode()), "bytes;", flat.size, "weights")

"""Bake the doom clone's two trained brains into one self-contained page: Level 1 and Level 2.
Usage: python build.py <level 1 .onnx> <level 2 .onnx> <out index.html>

  python games-src/doom/build.py ^
    ../unity_ml-agents_exhibits/results/doom-02/Doom.onnx ^
    ../unity_ml-agents_exhibits/results/doomv2-02/DoomV2.onnx ^
    public/games/doom/index.html

Level 1 (doom-02): 90 observations x 3 stacked frames = 270 -> 256 -> 256 swish -> move, turn,
strafe, fire (3, 3, 3, 2). Its world is DoomWorld.cs, copied into src/core.js line for line.
Level 2 (doomv2-02, doomv2-01 fine-tuned with a shot cost): 165 x 3 = 495 -> 256 -> 256 swish -> move, turn, strafe, fire with a gun
(3, 3, 3, 4). Its world is DoomV2World.cs, copied into src/core-v2.js line for line.
Weights are stored as float16 to keep the page small. Needs Python 3 and NumPy.
"""
import base64, json, pathlib, sys

import numpy as np

here = pathlib.Path(__file__).parent
sys.path.insert(0, str(here.parent / "chameleon"))
import onnxlite  # noqa: E402


def brain(onnx_path, obs, sizes):
    _, W, _, _ = onnxlite.load(str(onnx_path))
    pre = "network_body._body_endoder.seq_layers."
    n = sum(1 for k in W if k.startswith("action_model._discrete_distribution.branches.") and k.endswith(".weight"))
    bw = [W[f"action_model._discrete_distribution.branches.{k}.weight"] for k in range(n)]
    bb = [W[f"action_model._discrete_distribution.branches.{k}.bias"] for k in range(n)]
    parts = [W[pre + "0.weight"], W[pre + "0.bias"], W[pre + "2.weight"], W[pre + "2.bias"], *bw, *bb]
    flat = np.concatenate([p.astype(np.float32).ravel() for p in parts]).astype(np.float16)
    meta = {"obs": int(parts[0].shape[1]), "hidden": int(parts[0].shape[0]), "sizes": [int(b.shape[0]) for b in bw]}
    assert meta["obs"] == obs and meta["sizes"] == sizes, (onnx_path, meta)
    return base64.b64encode(flat.tobytes()).decode(), meta, flat.size


l1, l2, out = (pathlib.Path(a) for a in sys.argv[1:4])
b1, m1, n1 = brain(l1, 270, [3, 3, 3, 2])
b2, m2, n2 = brain(l2, 495, [3, 3, 3, 4])

html = (here / "src/template.html").read_text(encoding="utf-8")
for key, val in [("%%CORE1%%", (here / "src/core.js").read_text(encoding="utf-8")),
                 ("%%CORE2%%", (here / "src/core-v2.js").read_text(encoding="utf-8")),
                 ("%%BRAIN1%%", b1), ("%%BRAIN2%%", b2),
                 ("%%META%%", json.dumps({"l1": m1, "l2": m2}))]:
    assert html.count(key) == 1, key
    html = html.replace(key, val)
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(html, encoding="utf-8")
print(out, len(html.encode()), "bytes;", n1, "+", n2, "weights")

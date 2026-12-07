"""Bake the Frog's trained brain into one self-contained page.
Usage: python build.py <brain .onnx> <out index.html> [run name]

  python games-src/frog/build.py ^
    ../unity_ml-agents_exhibits/results/frog-02/Frog/Frog-10000384.onnx ^
    public/games/frog/index.html "frog-02, 10M steps"

The brain is the ML-Agents policy with the "simple" visual encoder: two stacked 84 x 84 grey frames from the
frog's eye through two convolutions (16 @ 8x8 stride 4, 32 @ 4x4 stride 2) and a dense 256, joined by 3 numbers
(head pitch, tongue out, tongue length), then two layers of 256 (swish); out come turn and tilt and the flick
branch. 807,476 weights, stored as int8 with one float32 scale per row (per output channel); test.js checks it
catches flies the way it did in training. The world is FrogAgent.cs + FrogPond.cs + FrogSetup.cs, copied into
src/core.js (the same rules as sim/frog/frog_core.js in unity_ml-agents_exhibits).
Check it with:  node games-src/frog/test.js <out index.html>
Needs Python 3 and NumPy.
"""
import base64, json, pathlib, sys

import numpy as np

here = pathlib.Path(__file__).parent
sys.path.insert(0, str(here.parent / "chameleon"))
import onnxlite  # noqa: E402

onnx_path, out = (pathlib.Path(a) for a in sys.argv[1:3])
run = sys.argv[3] if len(sys.argv) > 3 else onnx_path.stem
_, W, _, _ = onnxlite.load(str(onnx_path))
enc = "network_body.observation_encoder.processors.0."
body = "network_body._body_endoder.seq_layers."
mu = "action_model._continuous_distribution.mu."
br = "action_model._discrete_distribution.branches.0."
names = [enc + "conv_layers.0.weight", enc + "conv_layers.0.bias", enc + "conv_layers.2.weight", enc + "conv_layers.2.bias",
         enc + "dense.0.weight", enc + "dense.0.bias", body + "0.weight", body + "0.bias", body + "2.weight", body + "2.bias",
         mu + "weight", mu + "bias", br + "weight", br + "bias"]
parts = [W[n].astype(np.float32) for n in names]
expect = [(16, 2, 8, 8), (16,), (32, 16, 4, 4), (32,), (256, 2592), (256,), (256, 259), (256,), (256, 256), (256,),
          (2, 256), (2,), (2, 256), (2,)]
got = [p.shape for p in parts]
assert got == expect, f"not the Frog brain (2 x 84 x 84 grey frames + 3 numbers): {got}"

q_all, scales = [], []
for p in parts:
    rows = p.reshape(p.shape[0], -1) if p.ndim > 1 else p.reshape(1, -1)
    s = np.abs(rows).max(axis=1) / 127.0
    s[s == 0] = 1.0
    q_all.append(np.round(rows / s[:, None]).astype(np.int8).ravel())
    scales.append(s.astype(np.float32))
q = np.concatenate(q_all)
sc = np.concatenate(scales)
assert q.size == 807476 and sc.size == 827, (q.size, sc.size)

core = (here / "src/core.js").read_text(encoding="utf-8")
html = (here / "src/template.html").read_text(encoding="utf-8")
html = html.replace("%%CORE%%", core)
html = html.replace("%%META%%", json.dumps({"run": run}))
html = html.replace("%%BRAIN%%", base64.b64encode(q.tobytes()).decode())
html = html.replace("%%SCALES%%", base64.b64encode(sc.tobytes()).decode())
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(html, encoding="utf-8")
print(out, len(html.encode()), "bytes;", q.size, "weights")

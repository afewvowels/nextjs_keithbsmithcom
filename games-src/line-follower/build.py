"""Bake the Line Follower's trained brain into one self-contained page.
Usage: python build.py <brain .onnx> <out index.html>

  python games-src/line-follower/build.py ^
    ../unity_ml-agents_exhibits/results/linefollower-02/LineFollower.onnx ^
    public/games/line-follower/index.html

The brain is the ML-Agents policy with the "simple" visual encoder: a 64 x 48 grey camera picture
through two convolutions (16 @ 8x8 stride 4, 32 @ 4x4 stride 2) and a dense 256, joined by its two
wheel speeds, then two layers of 256 (swish) and two numbers out: left and right wheel. 338,738
weights, stored as int8 with one float32 scale per row (per output channel), which drives the same as
float32 in test.js and keeps the page under half a megabyte. The world it drives is LineFollowerAgent.cs
+ LineTrack.cs, copied into src/core.js (the same as sim/line_follower/line_core.js in
unity_ml-agents_exhibits, plus drawn tape, shapes and the brain).
Check it with:  node games-src/line-follower/test.js <out index.html>
Needs Python 3 and NumPy.
"""
import base64, pathlib, sys

import numpy as np

here = pathlib.Path(__file__).parent
sys.path.insert(0, str(here.parent / "chameleon"))
import onnxlite  # noqa: E402

onnx_path, out = (pathlib.Path(a) for a in sys.argv[1:3])
_, W, _, _ = onnxlite.load(str(onnx_path))
enc = "network_body.observation_encoder.processors.0."
body = "network_body._body_endoder.seq_layers."
mu = "action_model._continuous_distribution.mu."
names = [enc + "conv_layers.0.weight", enc + "conv_layers.0.bias", enc + "conv_layers.2.weight", enc + "conv_layers.2.bias",
         enc + "dense.0.weight", enc + "dense.0.bias", body + "0.weight", body + "0.bias", body + "2.weight", body + "2.bias",
         mu + "weight", mu + "bias"]
parts = [W[n].astype(np.float32) for n in names]
expect = [(16, 1, 8, 8), (16,), (32, 16, 4, 4), (32,), (256, 768), (256,), (256, 258), (256,), (256, 256), (256,), (2, 256), (2,)]
got = [p.shape for p in parts]
assert got == expect, f"not the Line Follower brain (64 x 48 grey camera + 2 wheel speeds): {got}"

q_all, scales = [], []
for p in parts:
    rows = p.reshape(p.shape[0], -1) if p.ndim > 1 else p.reshape(1, -1)
    s = np.abs(rows).max(axis=1) / 127.0
    s[s == 0] = 1.0
    q_all.append(np.round(rows / s[:, None]).astype(np.int8).ravel())
    scales.append(s.astype(np.float32))
q = np.concatenate(q_all)
sc = np.concatenate(scales)
assert q.size == 338738 and sc.size == 824, (q.size, sc.size)

core = (here / "src/core.js").read_text(encoding="utf-8")
html = (here / "src/template.html").read_text(encoding="utf-8")
html = html.replace("%%CORE%%", core)
html = html.replace("%%BRAIN%%", base64.b64encode(q.tobytes()).decode())
html = html.replace("%%SCALES%%", base64.b64encode(sc.tobytes()).decode())
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(html, encoding="utf-8")
print(out, len(html.encode()), "bytes;", q.size, "weights")

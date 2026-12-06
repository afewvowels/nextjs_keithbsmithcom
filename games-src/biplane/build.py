"""Bake the Biplane's trained brain into one self-contained page.
Usage: python build.py <brain .onnx> <out index.html>

  python games-src/biplane/build.py ^
    ../unity_ml-agents_exhibits/unity_ml-agents_exhibits/Assets/Exhibits/Biplane/Models/Biplane.onnx ^
    public/games/biplane/index.html

The brain is the ML-Agents policy (27 observations -> 256 -> 256 swish -> three continuous
actions: pitch, roll, throttle). Its weights are stored as float16 to keep the page small. The world
it flies is BiplaneFlight.cs + RingCourse.cs + BiplaneAgent.cs, copied into src/core.js line for line
(the same file as sim/biplane/biplane_core.js in unity_ml-agents_exhibits, plus the brain).
Check it with:  node games-src/biplane/test.js <out index.html>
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
mu = "action_model._continuous_distribution.mu."
parts = [W[pre + "0.weight"], W[pre + "0.bias"], W[pre + "2.weight"], W[pre + "2.bias"], W[mu + "weight"], W[mu + "bias"]]
flat = np.concatenate([p.astype(np.float32).ravel() for p in parts]).astype(np.float16)
log_sigma = W["action_model._continuous_distribution.log_sigma"].astype(np.float32).ravel()
meta = {"obs": int(parts[0].shape[1]), "hidden": int(parts[0].shape[0]), "actions": int(parts[4].shape[0]),
        "logSigma": [round(float(v), 4) for v in log_sigma]}
assert meta["obs"] == 27 and meta["actions"] == 3, meta

core = (here / "src/core.js").read_text(encoding="utf-8")
html = (here / "src/template.html").read_text(encoding="utf-8")
html = html.replace("%%CORE%%", core)
html = html.replace("%%BRAIN%%", base64.b64encode(flat.tobytes()).decode())
html = html.replace("%%META%%", json.dumps(meta))
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(html, encoding="utf-8")
print(out, len(html.encode()), "bytes;", flat.size, "weights")

"""Bake the Lightbulb pair's brains into one self-contained page.
Usage: python build.py <results/lightbulb-01 folder> <out index.html>

  python games-src/lightbulb/build.py ^
    ../unity_ml-agents_exhibits/results/lightbulb-01 ^
    public/games/lightbulb/index.html

Three stages of the same training run, so the page can show the language forming:
  Mumbling  LightbulbSpeaker-299997 + LightbulbListener-99999   (about 61% right)
  Learning  LightbulbSpeaker-449997 + LightbulbListener-149999  (about 96%)
  Fluent    LightbulbSpeaker.onnx   + LightbulbListener.onnx    (the final brains, 99.9%)
Each brain is an ML-Agents policy: Speaker 6 -> 64 -> 64 swish -> 2, Listener 12 -> 64 -> 64 swish -> 3.
About 10,000 weights a pair, stored as float16. The round is LightbulbArea.cs, copied into src/core.js.
Check it with:  node games-src/lightbulb/test.js <out index.html>
Needs Python 3 and NumPy.
"""
import base64, pathlib, sys

import numpy as np

here = pathlib.Path(__file__).parent
sys.path.insert(0, str(here.parent / "chameleon"))
import onnxlite  # noqa: E402

run, out = (pathlib.Path(a) for a in sys.argv[1:3])
STAGES = [
    ("MUMBLING", "LightbulbSpeaker/LightbulbSpeaker-299997.onnx", "LightbulbListener/LightbulbListener-99999.onnx"),
    ("LEARNING", "LightbulbSpeaker/LightbulbSpeaker-449997.onnx", "LightbulbListener/LightbulbListener-149999.onnx"),
    ("FLUENT", "LightbulbSpeaker.onnx", "LightbulbListener.onnx"),
]
body = "network_body._body_endoder.seq_layers."
br = "action_model._discrete_distribution.branches.0."
names = [body + "0.weight", body + "0.bias", body + "2.weight", body + "2.bias", br + "weight", br + "bias"]


def brain(path, n_in, n_out):
    _, W, _, _ = onnxlite.load(str(run / path))
    parts = [W[n].astype(np.float32) for n in names]
    expect = [(64, n_in), (64,), (64, 64), (64,), (n_out, 64), (n_out,)]
    got = [p.shape for p in parts]
    assert got == expect, f"{path}: not a Lightbulb brain ({n_in} in, 2 x 64, {n_out} out): {got}"
    return np.concatenate([p.ravel() for p in parts])


core = (here / "src/core.js").read_text(encoding="utf-8")
html = (here / "src/template.html").read_text(encoding="utf-8").replace("%%CORE%%", core)
total = 0
for key, s, l in STAGES:
    flat = np.concatenate([brain(s, 6, 2), brain(l, 12, 3)]).astype(np.float16)
    total += flat.size
    html = html.replace(f"%%{key}%%", base64.b64encode(flat.tobytes()).decode())
assert "%%" not in html, "a placeholder was left in the template"
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(html, encoding="utf-8")
print(out, len(html.encode()), "bytes;", total, "weights in 3 pairs")

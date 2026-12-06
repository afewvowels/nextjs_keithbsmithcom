"""Bake the Maze agent's trained brain into one self-contained page.
Usage: python build.py <brain .onnx> <out index.html>

  python games-src/maze/build.py ^
    ../unity_ml-agents_exhibits/results/maze-03/Maze.onnx ^
    public/games/maze/index.html

The brain is the ML-Agents policy: 67 observations (16 rays with "goal seen", a compass, a 5 x 5
memory of its own visits, its heading and spot in the cell, and the frontier compass) -> 256 -> 256
swish -> two branches of three (move, turn). 84,742 weights, stored as float16. The world it explores is MazeWorld.cs +
MazeAgent.cs, copied into src/core.js (the same as sim/maze/maze_core.js in unity_ml-agents_exhibits,
plus the brain). Check it with:  node games-src/maze/test.js <out index.html>
Needs Python 3 and NumPy.
"""
import base64, pathlib, sys

import numpy as np

here = pathlib.Path(__file__).parent
sys.path.insert(0, str(here.parent / "chameleon"))
import onnxlite  # noqa: E402

onnx_path, out = (pathlib.Path(a) for a in sys.argv[1:3])
_, W, _, _ = onnxlite.load(str(onnx_path))
body = "network_body._body_endoder.seq_layers."
br = "action_model._discrete_distribution.branches."
names = [body + "0.weight", body + "0.bias", body + "2.weight", body + "2.bias",
         br + "0.weight", br + "0.bias", br + "1.weight", br + "1.bias"]
parts = [W[n].astype(np.float32) for n in names]
expect = [(256, 67), (256,), (256, 256), (256,), (3, 256), (3,), (3, 256), (3,)]
got = [p.shape for p in parts]
assert got == expect, f"not the maze-03 brain (67 observations, 2 x 256, branches of 3 and 3): {got}"
flat = np.concatenate([p.ravel() for p in parts]).astype(np.float16)

core = (here / "src/core.js").read_text(encoding="utf-8")
html = (here / "src/template.html").read_text(encoding="utf-8")
html = html.replace("%%CORE%%", core)
html = html.replace("%%BRAIN%%", base64.b64encode(flat.tobytes()).decode())
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(html, encoding="utf-8")
print(out, len(html.encode()), "bytes;", flat.size, "weights")

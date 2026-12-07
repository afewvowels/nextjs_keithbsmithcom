"""Bake the Soccer Twos brain into one self-contained page.
Usage: python build.py <brain .onnx> <out index.html> [label]

  python games-src/soccer-twos/build.py ^
    ../unity_ml-agents_exhibits/results/soccer-05/SoccerTwos/SoccerTwos-28999940.onnx ^
    public/games/soccer-twos/index.html "soccer-05, 29M steps"

The brain is the ML-Agents MA-POCA policy (all four players share it): 3 stacked frames of 121 observations
(14 rays, the ball's height and a ball compass) -> 512 -> 512 swish -> four branches (forward, sideways,
turn, kick: 3, 3, 3, 2). About 454,000 weights, stored as int8 with one float32 scale per row (about a
quarter of the size of float32; the test checks it chooses the same moves). The world is SoccerWorld.cs,
copied into src/core.js (the same as sim/soccer/soccer_core.js in unity_ml-agents_exhibits, plus the brain).
Check it with:  node games-src/soccer-twos/test.js <out index.html>
Needs Python 3 and NumPy.
"""
import base64, pathlib, sys

import numpy as np

here = pathlib.Path(__file__).parent
sys.path.insert(0, str(here.parent / "chameleon"))
import onnxlite  # noqa: E402

onnx_path, out = (pathlib.Path(a) for a in sys.argv[1:3])
label = sys.argv[3] if len(sys.argv) > 3 else onnx_path.stem
_, W, _, _ = onnxlite.load(str(onnx_path))
body = "network_body._body_endoder.seq_layers."
br = "action_model._discrete_distribution.branches."
layers = [(body + "0", (512, 363)), (body + "2", (512, 512))] + \
         [(br + str(k), (n, 512)) for k, n in enumerate([3, 3, 3, 2])]

q_parts, s_parts = [], []
for name, shape in layers:
    w, b = W[name + ".weight"].astype(np.float32), W[name + ".bias"].astype(np.float32)
    assert w.shape == shape, f"not the SoccerTwos brain (363 observations, 2 x 512, branches 3/3/3/2): {name} {w.shape}"
    scale = np.abs(w).max(axis=1) / 127
    scale[scale == 0] = 1
    q_parts.append(np.clip(np.round(w / scale[:, None]), -127, 127).astype(np.int8).ravel())
    s_parts += [scale.astype(np.float32), b]
q = np.concatenate(q_parts)
s = np.concatenate(s_parts).astype(np.float32)

core = (here / "src/core.js").read_text(encoding="utf-8")
html = (here / "src/template.html").read_text(encoding="utf-8")
html = html.replace("%%CORE%%", core)
html = html.replace("%%BRAIN_Q%%", base64.b64encode(q.tobytes()).decode())
html = html.replace("%%BRAIN_S%%", base64.b64encode(s.tobytes()).decode())
html = html.replace("%%BRAIN_LABEL%%", label)
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(html, encoding="utf-8")
print(out, len(html.encode()), "bytes;", q.size, "weights;", label)

# Keep a float32 copy beside the source for the test to compare against (not shipped).
if len(sys.argv) > 4 and sys.argv[4] == "--f32":
    f = np.concatenate([np.concatenate([W[n + ".weight"].astype(np.float32).ravel(), W[n + ".bias"].astype(np.float32)])
                        for n, _ in layers])
    (here / "brain-f32.bin").write_bytes(f.tobytes())
    print("wrote", here / "brain-f32.bin")

"""Bake Fingerspell's trained brain and handshapes into one self-contained page.
Usage: python build.py <brain .onnx> <Handshapes.json> <out index.html>

  python games-src/fingerspell/build.py ^
    ../unity_ml-agents_exhibits/results/fingerspell-03/Fingerspell.onnx ^
    ../unity_ml-agents_exhibits/unity_ml-agents_exhibits/Assets/Exhibits/Fingerspell/Handshapes.json ^
    public/games/fingerspell/index.html

The brain is the ML-Agents policy: 195 observations (up to fingerspell-05) or 270 (from fingerspell-06,
which also sees the target joint angles), normalized by the running mean and spread saved in the model,
-> 256 -> 256 -> 256 swish -> 25 joint targets, used deterministically (the mean). Its layers
are stored as float16, the normalizer as float32. The hand it moves is FingerspellHand.cs +
FingerspellShapes.cs + FingerspellAgent.cs, copied into src/core.js. Handshapes.json is the 26 letters
plus Rest; rebuild after tuning them in Unity's pose tuner (and after training on the new shapes).
Check it with:  node games-src/fingerspell/test.js <out index.html>
Needs Python 3 and NumPy.
"""
import base64, json, pathlib, sys

import numpy as np

here = pathlib.Path(__file__).parent
sys.path.insert(0, str(here.parent / "chameleon"))
import onnxlite  # noqa: E402

onnx_path, shapes_path, out = (pathlib.Path(a) for a in sys.argv[1:4])
nodes, W, _, _ = onnxlite.load(str(onnx_path))

mean = W["network_body.observation_encoder.processors.0.normalizer.running_mean"]
div_name = next(n["in"][1] for n in nodes if n["op"] == "Div" and "normalizer" in n["in"][0])
div = W[div_name]
pre = "network_body._body_endoder.seq_layers."
mu = "action_model._continuous_distribution.mu."
layers = [W[pre + "0.weight"], W[pre + "0.bias"], W[pre + "2.weight"], W[pre + "2.bias"],
          W[pre + "4.weight"], W[pre + "4.bias"], W[mu + "weight"], W[mu + "bias"]]
got = [l.shape for l in layers]
n_obs = mean.shape[0]
expect = [(256, n_obs), (256,), (256, 256), (256,), (256, 256), (256,), (25, 256), (25,)]
assert n_obs in (195, 270) and got == expect and div.shape == (n_obs,), f"not a Fingerspell brain: {got}"
norm = np.concatenate([mean, div]).astype(np.float32)
flat = np.concatenate([l.astype(np.float32).ravel() for l in layers]).astype(np.float16)

shapes = json.loads(shapes_path.read_text(encoding="utf-8"))
letters = [s["letter"] for s in shapes["shapes"]]
assert "Rest" in letters and all(chr(65 + i) in letters for i in range(26)), letters

core = (here / "src/core.js").read_text(encoding="utf-8")
html = (here / "src/template.html").read_text(encoding="utf-8")
html = html.replace("%%CORE%%", core)
html = html.replace("%%NORM%%", base64.b64encode(norm.tobytes()).decode())
html = html.replace("%%BRAIN%%", base64.b64encode(flat.tobytes()).decode())
html = html.replace("%%SHAPES%%", json.dumps(shapes, separators=(",", ":")))
html = html.replace("%%RUN%%", onnx_path.parent.name if onnx_path.parent.name.startswith("fingerspell") else onnx_path.stem)
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(html, encoding="utf-8")
print(out, len(html.encode()), "bytes;", flat.size, "weights;", n_obs, "observations")

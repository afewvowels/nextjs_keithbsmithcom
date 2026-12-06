"""Bake Parking Lot's three trained drivers into one self-contained page.
Usage: python build.py <student .onnx> <careful .onnx> <maniac .onnx> <out index.html>

  python games-src/parking-lot/build.py ^
    ../unity_ml-agents_exhibits/results/parking-08/ParkingLot/ParkingLot-6199953.onnx ^
    ../unity_ml-agents_exhibits/results/parking-08/ParkingLot.onnx ^
    ../unity_ml-agents_exhibits/results/parking-maniac-01/ParkingLot.onnx ^
    public/games/parking-lot/index.html

Student is parking-08 at 6.2M steps (parks ~68% of the fullest lots), Careful is parking-08's final
brain (~96%) and Maniac is parking-maniac-01's (trained reckless: 100%, launching ~0.6 cars a lot).
Each brain is the ML-Agents policy: 31 observations -> three layers of 256 (swish) -> two actions
(steer, throttle), 140,034 weights. They're stored as int8 with one float32 scale per row, which
moves the actions by about 0.2% on average against float32 (far less than the noise they drive
with; Careful still parks ~96% in test.js, as in training), plus each policy's own action spread
(log sigma), so the page can drive them the way they trained: with a little noise. The world they drive is ParkingWorld.cs +
ParkingAgent.cs, copied into src/core.js line for line.
Check it with:  node games-src/parking-lot/test.js <out index.html>
Needs Python 3 and NumPy.
"""
import base64, json, pathlib, sys

import numpy as np

here = pathlib.Path(__file__).parent
sys.path.insert(0, str(here.parent / "chameleon"))
import onnxlite  # noqa: E402

*brains, out = (pathlib.Path(a) for a in sys.argv[1:5])
body = "network_body._body_endoder.seq_layers."
mu = "action_model._continuous_distribution."
b64 = lambda a: base64.b64encode(a.tobytes()).decode()


def bake(path):
    _, W, _, _ = onnxlite.load(str(path))
    mats = [(W[body + f"{k}.weight"], W[body + f"{k}.bias"]) for k in (0, 2, 4)] + [(W[mu + "mu.weight"], W[mu + "mu.bias"])]
    layers = [list(m.shape) for m, _ in mats]
    assert layers == [[256, 31], [256, 256], [256, 256], [2, 256]], f"not a Parking Lot brain: {layers}"
    q, s, b = [], [], []
    for m, bias in mats:
        m = m.astype(np.float32)
        sc = np.abs(m).max(axis=1) / 127.0
        sc[sc == 0] = 1.0
        q.append(np.round(m / sc[:, None]).astype(np.int8).ravel())
        s.append(sc.astype(np.float32))
        b.append(bias.astype(np.float32))
    return {
        "meta": {"layers": layers, "logSigma": [float(x) for x in W[mu + "log_sigma"].ravel()]},
        "q": b64(np.concatenate(q)), "s": b64(np.concatenate(s)), "b": b64(np.concatenate(b)),
    }


baked = {name: bake(p) for name, p in zip(("student", "careful", "maniac"), brains)}
core = (here / "src/core.js").read_text(encoding="utf-8")
html = (here / "src/template.html").read_text(encoding="utf-8")
html = html.replace("%%CORE%%", core)
html = html.replace("%%BRAINS%%", json.dumps(baked, separators=(",", ":")))
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(html, encoding="utf-8")
print(out, len(html.encode()), "bytes")

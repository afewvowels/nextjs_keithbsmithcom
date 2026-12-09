"""Bake a Soccer Twos brain into one self-contained page.
Usage: python build.py <brain .pt or .onnx> <out index.html> [label] [--f32]

  python games-src/soccer-twos/build.py ^
    ../python_soccer_league/league/snapshots/beelinkser6-c998cf-000600.pt ^
    public/games/soccer-twos/index.html "beelinkser6, 19.7M steps on from soccer-06"

The brain is python_soccer_league's policy for game version 2 (all four players share it): 3 stacked
frames of 144 observations (14 rays, the ball's height, a ball compass, players per side, its sprint,
who has the ball, its teammates) -> 512 -> 512 swish -> five branches (forward, sideways, turn,
kick: ground / chip / 7 heel passes, sprint: 3, 3, 3, 9, 2). A .pt is a league snapshot or a run's
checkpoint (read without torch, by ptlite.py); an .onnx is an ML-Agents SoccerTwos brain (soccer-06),
mapped onto version 2's inputs the way python_soccer_league's brain.py does (the new inputs start
ignored, the heel passes and sprint start rare). About 460,000 weights, stored as int8 with one
float32 scale per row (about a quarter of the size of float32; the test checks it chooses the same
moves). The world is src/core.js (python_soccer_league's tests/reference/soccer_core.js, plus the
brain). Check it with:  node games-src/soccer-twos/test.js <out index.html>
Needs Python 3 and NumPy.
"""
import base64, pathlib, sys

import numpy as np

here = pathlib.Path(__file__).parent
sys.path.insert(0, str(here.parent / "chameleon"))
sys.path.insert(0, str(here))

FRAME, UNITY_FRAME, STACK, HID = 144, 121, 3, 512
BRANCHES = [3, 3, 3, 9, 2]


def from_pt(path):
    import ptlite
    ck = ptlite.load(str(path))
    if ck.get("game_version") != 2:
        sys.exit(f"{path} is game version {ck.get('game_version')}, this page plays version 2")
    m = ck["model"]
    return [m["actor.0.weight"], m["actor.0.bias"], m["actor.2.weight"], m["actor.2.bias"],
            m["heads.weight"], m["heads.bias"]]


def from_onnx(path):
    """soccer-06 (363 inputs, branches 3/3/3/2) mapped onto version 2, as python_soccer_league's brain.py does."""
    import onnxlite
    _, W, _, _ = onnxlite.load(str(path))
    body = "network_body._body_endoder.seq_layers."
    br = "action_model._discrete_distribution.branches."
    w0 = W[body + "0.weight"].astype(np.float32)
    assert w0.shape == (HID, STACK * UNITY_FRAME), f"not a SoccerTwos brain with the ball compass: {w0.shape}"
    wide = np.zeros((HID, STACK * FRAME), np.float32)
    for f in range(STACK):
        wide[:, f * FRAME:f * FRAME + UNITY_FRAME] = w0[:, f * UNITY_FRAME:(f + 1) * UNITY_FRAME]
    wh = np.concatenate([W[br + "%d.weight" % k] for k in range(4)]).astype(np.float32)
    bh = np.concatenate([W[br + "%d.bias" % k] for k in range(4)]).astype(np.float32)
    wh = np.concatenate([wh, np.repeat(wh[9:10], 7, 0), np.zeros((2, HID), np.float32)])
    bh = np.concatenate([bh, np.full(7, bh[9] - 5.0, np.float32), np.array([0.0, -4.0], np.float32)])
    return [wide, W[body + "0.bias"], W[body + "2.weight"], W[body + "2.bias"], wh, bh]


args = [a for a in sys.argv[1:] if not a.startswith("--")]
brain_path, out = pathlib.Path(args[0]), pathlib.Path(args[1])
label = args[2] if len(args) > 2 else brain_path.stem
w0, b0, w1, b1, wh, bh = (np.asarray(x, np.float32) for x in
                          (from_onnx(brain_path) if brain_path.suffix.lower() == ".onnx" else from_pt(brain_path)))
assert w0.shape == (HID, STACK * FRAME) and w1.shape == (HID, HID) and wh.shape == (sum(BRANCHES), HID), \
    f"not a version 2 Soccer brain: {w0.shape} {w1.shape} {wh.shape}"
heads, o = [], 0
for n in BRANCHES:
    heads.append((wh[o:o + n], bh[o:o + n]))
    o += n
layers = [(w0, b0), (w1, b1)] + heads

q_parts, s_parts = [], []
for w, b in layers:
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
if "--f32" in sys.argv:
    f = np.concatenate([np.concatenate([w.ravel(), b]) for w, b in layers]).astype(np.float32)
    (here / "brain-f32.bin").write_bytes(f.tobytes())
    print("wrote", here / "brain-f32.bin")

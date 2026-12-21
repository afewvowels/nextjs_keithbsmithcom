"""Bake a Soccer Twos brain into one self-contained page.
Usage: python build.py <brain .pt> <out index.html> [label] [--f32]

  python games-src/soccer-twos/build.py ^
    ../python_soccer_league/league/snapshots/desktop-adb30d-022050.pt ^
    public/games/soccer-twos/index.html "desktop-adb30d-022050, 3.17B steps from scratch (league Elo 2075)"

The brain is python_soccer_league's actor for game version 4 (every player shares it): an entity network.
Teammates and opponents each go through their own small network (20 -> 64 -> 64, SiLU), are pooled (mean and
max), joined with the self, ball and pitch numbers of two frames (76), then 2 x 256 (SiLU) -> five branches
(forward, sideways, turn: 3 each; kick: none, forward, chip, left 45, right 45, left 90, right 90, rear: 8;
sprint: 2). A .pt is a league snapshot or a run's checkpoint (read without torch, by ptlite.py); the critic in
it is left out. About 166,000 weights, stored as float16 (the biases as float32; the test checks it makes the
same choices as float32: int8 rows only managed about 94% here). Version 4 started from scratch, so older brains (soccer-06's .onnx, versions 1
to 3) can't play it. The world is src/core.js (a port of soccer/game.py). Check it with:
  node games-src/soccer-twos/test.js <out index.html>
Needs Python 3 and NumPy.
"""
import base64, json, pathlib, sys

import numpy as np

here = pathlib.Path(__file__).parent
sys.path.insert(0, str(here))

STACK, GLOBAL_F, ENT_F = 2, 38, 10
BRANCHES = [3, 3, 3, 8, 2]


def from_pt(path):
    import ptlite
    ck = ptlite.load(str(path))
    if ck.get("game_version") != 4:
        sys.exit(f"{path} is game version {ck.get('game_version')}, this page plays version 4")
    m = {k[len("net."):] if k.startswith("net.") else k: v for k, v in ck["model"].items()}
    names = ["mate_enc.0", "mate_enc.2", "opp_enc.0", "opp_enc.2", "body.0", "body.2"]
    layers = [(m[n + ".weight"], m[n + ".bias"]) for n in names]
    return layers, m["heads.weight"], m["heads.bias"], ck


args = [a for a in sys.argv[1:] if not a.startswith("--")]
brain_path, out = pathlib.Path(args[0]), pathlib.Path(args[1])
label = args[2] if len(args) > 2 else brain_path.stem
layers, wh, bh, ck = from_pt(brain_path)
layers = [(np.asarray(w, np.float32), np.asarray(b, np.float32)) for w, b in layers]
eh, hid = layers[0][0].shape[0], layers[4][0].shape[0]
ent_in, body_in = STACK * ENT_F, STACK * GLOBAL_F + 4 * eh
want = [(eh, ent_in), (eh, eh), (eh, ent_in), (eh, eh), (hid, body_in), (hid, hid)]
assert [w.shape for w, _ in layers] == want and wh.shape == (sum(BRANCHES), hid), \
    f"not a version 4 Soccer actor: {[w.shape for w, _ in layers]} {wh.shape}"
o = 0
for n in BRANCHES:
    layers.append((np.asarray(wh[o:o + n], np.float32), np.asarray(bh[o:o + n], np.float32)))
    o += n

q = np.concatenate([w.ravel() for w, _ in layers]).astype("<f2")     # weights as float16
s = np.concatenate([b for _, b in layers]).astype("<f4")              # biases as float32

core = (here / "src/core.js").read_text(encoding="utf-8")
html = (here / "src/template.html").read_text(encoding="utf-8")
html = html.replace("%%CORE%%", core)
html = html.replace("%%BRAIN_Q%%", base64.b64encode(q.tobytes()).decode())
html = html.replace("%%BRAIN_S%%", base64.b64encode(s.tobytes()).decode())
html = html.replace("%%BRAIN_DIMS%%", json.dumps({"hid": hid, "eh": eh}))
html = html.replace("%%BRAIN_LABEL%%", label)
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(html, encoding="utf-8")
print(out, len(html.encode()), "bytes;", q.size, "weights;", label)

# Keep a float32 copy beside the source for the test to compare against (not shipped): weights, then biases.
if "--f32" in sys.argv:
    f = np.concatenate([w.ravel() for w, _ in layers] + [b for _, b in layers]).astype("<f4")
    (here / "brain-f32.bin").write_bytes(f.tobytes())
    print("wrote", here / "brain-f32.bin")

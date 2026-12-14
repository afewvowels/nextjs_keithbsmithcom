"""Bake the Board Builders pair into one self-contained page.
Usage: python build.py <checkpoint .pt> <out index.html> [label] [--f32]

  python games-src/board-builders/build.py ^
    ../python_board_builders/runs/bb-05/latest.pt ^
    public/games/board-builders/index.html "bb-05, update 10,000"

The checkpoint comes from python_board_builders (train.py): the two-way "order" protocol with step-by-step
heads, 8 tokens, 3 per turn, 4 turns. Only the layers the page plays with are packed (the Builder's trunk,
message and order heads; the Parts Room's trunk, message and fill heads), about 350,000 numbers as float16.
Reading the checkpoint doesn't need torch (ptlite.py). src/core.js is the game and both brains in JavaScript.
Check it with:  node games-src/board-builders/test.js <out index.html>
(build with --f32 first to also write brain-f32.bin, which the test uses for an exact comparison; don't commit it).
Needs Python 3 and NumPy.
"""
import base64, pathlib, re, sys

import numpy as np

here = pathlib.Path(__file__).parent
sys.path.insert(0, str(here))
from ptlite import load  # noqa: E402

CFG = {"vocab_size": 8, "tokens_per_turn": 3, "turns": 4, "protocol": "order", "heads": "step"}
# Must match LAYOUT in src/core.js: (network, layer, out, in)
LAYOUT = [("builder", "trunk.0", 256, 153), ("builder", "trunk.2", 256, 256), ("builder", "msg", 24, 256),
          ("builder", "order_step.0", 128, 303), ("builder", "order_step.2", 3, 128),
          ("parts", "trunk.0", 256, 278), ("parts", "trunk.2", 256, 256), ("parts", "msg", 24, 256),
          ("parts", "fill_item.0", 128, 279), ("parts", "fill_item.2", 1, 128),
          ("parts", "fill_none.0", 64, 270), ("parts", "fill_none.2", 1, 64)]

ck_path, out = (pathlib.Path(a) for a in sys.argv[1:3])
args = [a for a in sys.argv[3:] if a != "--f32"]
ck = load(ck_path)
label = args[0] if args else f"{ck_path.parent.name}, update {ck['update']:,}"
cfg = ck["cfg"]
for k, v in CFG.items():
    assert cfg.get(k) == v, f"the page plays {k} = {v!r}; this checkpoint has {cfg.get(k)!r}"
assert ck["args"].get("rules", "v1") == "v2", "the page plays the v2 rules"

parts = []
for net, layer, o, i in LAYOUT:
    w = np.asarray(ck[net][layer + ".weight"], dtype=np.float32)
    b = np.asarray(ck[net][layer + ".bias"], dtype=np.float32)
    assert w.shape == (o, i), f"{net}.{layer}: {w.shape}, expected {(o, i)}"
    parts += [w.ravel(), b]
flat = np.concatenate(parts).astype(np.float32)
half = flat.astype("<f2")
assert np.isfinite(half).all(), "a weight doesn't fit in float16"

core = (here / "src/core.js").read_text(encoding="utf-8")
html = (here / "src/template.html").read_text(encoding="utf-8")
for key, val in (("%%CORE%%", core), ("%%BRAIN%%", base64.b64encode(half.tobytes()).decode()),
                 ("%%BRAIN_LABEL%%", label)):
    assert key in html, f"{key} missing from the template"
    html = html.replace(key, val)
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(html, encoding="utf-8")
print(out, len(html.encode()), "bytes;", flat.size, "numbers;", label)

if "--f32" in sys.argv:
    (here / "brain-f32.bin").write_bytes(flat.tobytes())
    print("wrote", here / "brain-f32.bin")

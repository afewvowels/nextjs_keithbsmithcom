"""Bake the Capture the Flag brain into one self-contained page.
Usage: python build.py <checkpoint .pt> <out index.html> [label] [--f32]

  python games-src/capture-the-flag/build.py ^
    ../python_ctf_league/league/snapshots/gpu-main-005305-019550.pt ^
    public/games/capture-the-flag/index.html "gpu-main, update 19,550 (2.56B steps), Elo 2703"

The checkpoint comes from python_ctf_league (ctf/model.py, arch "cnn"): the 12-channel 15x15 view through two
strided 3x3 convolutions (32 channels each), plus 12 compass and status numbers, then 128 -> 128 -> 17 action
logits and a value. About 100,000 weights, stored as float16 (about 270 KB of base64); the test checks it
chooses like the float32 ones (int8 was tried: this small network's moves are often close calls, and int8 changed
almost a quarter of them). Reading the checkpoint doesn't need torch.
src/core.js is ctf/game.py (game version 4) in JavaScript, plus the brain.
Check it with:  node games-src/capture-the-flag/test.js <out index.html>
Needs Python 3 and NumPy.
"""
import base64, collections, pathlib, pickle, sys, zipfile

import numpy as np

here = pathlib.Path(__file__).parent
GAME_VERSION = 4
LAYERS = [("vision.0", (32, 108)), ("vision.2", (32, 288)), ("trunk.0", (128, 524)),
          ("trunk.2", (128, 128)), ("pi", (17, 128)), ("v", (1, 128))]
DT = {"FloatStorage": np.float32, "DoubleStorage": np.float64, "LongStorage": np.int64, "IntStorage": np.int32,
      "HalfStorage": np.float16, "ByteStorage": np.uint8, "BoolStorage": np.bool_}


def load_checkpoint(path):
    """torch.save() output is a zip of pickles; read the tensors into NumPy without torch."""
    z = zipfile.ZipFile(path)
    root = z.namelist()[0].split("/")[0]

    class U(pickle.Unpickler):
        def find_class(self, mod, name):
            if mod == "torch._utils" and name == "_rebuild_tensor_v2":
                def rebuild(st, off, size, stride, *a):
                    arr = st[off:]
                    return np.lib.stride_tricks.as_strided(arr, shape=size, strides=[s * arr.itemsize for s in stride]).copy()
                return rebuild
            if mod == "torch._utils" and name == "_rebuild_parameter":
                return lambda t, *a: t
            if mod == "torch" and name in DT:
                return DT[name]
            if mod == "collections" and name == "OrderedDict":
                return collections.OrderedDict
            raise pickle.UnpicklingError(f"unexpected {mod}.{name} in the checkpoint")

        def persistent_load(self, pid):
            _, dtype, key, _, _ = pid
            return np.frombuffer(z.read(f"{root}/data/{key}"), dtype=dtype)

    return U(z.open(f"{root}/data.pkl")).load()


ck_path, out = (pathlib.Path(a) for a in sys.argv[1:3])
args = [a for a in sys.argv[3:] if a != "--f32"]
label = args[0] if args else ck_path.stem
ck = load_checkpoint(ck_path)
assert ck.get("game_version") == GAME_VERSION, f"trained on game version {ck.get('game_version')}, the page plays {GAME_VERSION}"
assert ck["config"]["arch"] == "cnn", "the page runs the cnn brain"
M = ck["model"]

parts = []
for name, shape in LAYERS:
    w = M[name + ".weight"].astype(np.float32).reshape(shape[0], -1)
    b = M[name + ".bias"].astype(np.float32)
    assert w.shape == shape, f"{name}: {w.shape}, expected {shape}"
    parts += [w.ravel(), b]
flat = np.concatenate(parts).astype(np.float32)
half = flat.astype("<f2")
assert np.isfinite(half).all(), "a weight doesn't fit in float16"

core = (here / "src/core.js").read_text(encoding="utf-8")
html = (here / "src/template.html").read_text(encoding="utf-8")
html = html.replace("%%CORE%%", core)
html = html.replace("%%BRAIN%%", base64.b64encode(half.tobytes()).decode())
html = html.replace("%%BRAIN_LABEL%%", label)
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(html, encoding="utf-8")
print(out, len(html.encode()), "bytes;", flat.size, "numbers;", label)

# A float32 copy beside the source for the test to compare against (not shipped).
if "--f32" in sys.argv:
    (here / "brain-f32.bin").write_bytes(flat.tobytes())
    print("wrote", here / "brain-f32.bin")

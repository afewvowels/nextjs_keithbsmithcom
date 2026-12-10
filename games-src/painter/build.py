"""Bake the Painter page and its three brains.
Usage: python build.py <torch-03 .pt> <torch-02 .pt> <ML-Agents brain .onnx> <out dir>

  python games-src/painter/build.py ^
    ../torch_painter_agent/runs/torch-03/Painter-24117248.pt ^
    ../torch_painter_agent/runs/torch-02/Painter-60030976.pt ^
    ../unity_ml-agents_exhibits/results/painter-05/Painter/Painter-60000026.onnx ^
    public/games/painter

Writes <out dir>/index.html (the page, with src/core.js inside) and one file per brain, fetched by the page only
when someone picks it:
  torch-03.bin   torch_painter_agent's PainterNet on the 1-pixel brush grid, 4.0M weights: the four big summary
                 layers (3.56M) as int8 (one scale per output row), the rest float16, ~4.4 MB. All int8 cost it
                 ~0.01 at 16 strokes (96% same choices); this mix paints like float32.
  torch-02.bin   the same network on the 2-pixel grid, 4.0M weights all int8, ~4 MB (98% same choices as
                 float32, the same score).
  painter-05.bin Unity ML-Agents' ResNet brain, 1.45M weights as float16 (exact choices), ~2.9 MB.
Biases stay float32. Reading the checkpoint needs neither torch nor onnx (both are zips / protobufs; see below).
Check it with:  node games-src/painter/test.js public/games/painter
Needs Python 3 and NumPy.
"""
import collections, json, pathlib, pickle, struct, sys, zipfile

import numpy as np

here = pathlib.Path(__file__).parent
DT = {"FloatStorage": np.float32, "DoubleStorage": np.float64, "LongStorage": np.int64, "IntStorage": np.int32,
      "HalfStorage": np.float16, "ByteStorage": np.uint8, "BoolStorage": np.bool_, "BFloat16Storage": None}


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
            if mod == "torch" and name in ("device", "Size"):
                return lambda *a: a
            raise pickle.UnpicklingError(f"unexpected {mod}.{name} in the checkpoint")

        def persistent_load(self, pid):
            _, dtype, key, _, _ = pid
            return np.frombuffer(z.read(f"{root}/data/{key}"), dtype=dtype)

    return U(z.open(f"{root}/data.pkl")).load()


# ---- a minimal ONNX reader: the graph's nodes and its initializers ----
def _varint(b, i):
    r = s = 0
    while True:
        c = b[i]; i += 1; r |= (c & 0x7F) << s; s += 7
        if c < 0x80:
            return r, i


def _fields(b):
    i = 0
    while i < len(b):
        k, i = _varint(b, i); f, t = k >> 3, k & 7
        if t == 0: v, i = _varint(b, i)
        elif t == 1: v = b[i:i + 8]; i += 8
        elif t == 5: v = b[i:i + 4]; i += 4
        elif t == 2: n, i = _varint(b, i); v = b[i:i + n]; i += n
        else: raise ValueError(f"wire type {t}")
        yield f, t, v


def load_onnx(path):
    """Returns [(op_type, inputs)] in graph order and {initializer name: float32 array}."""
    b = pathlib.Path(path).read_bytes()
    graph = [v for f, t, v in _fields(b) if f == 7][0]
    nodes, inits = [], {}
    for f, t, v in _fields(graph):
        if f == 1:
            op, ins = "", []
            for f2, t2, v2 in _fields(v):
                if f2 == 1: ins.append(v2.decode())
                elif f2 == 4: op = v2.decode()
            nodes.append((op, ins))
        elif f == 5:
            dims, raw, name, dtype, floats = [], None, "", 1, []
            for f2, t2, v2 in _fields(v):
                if f2 == 1:
                    if t2 == 0: dims.append(v2)
                    else:
                        j = 0
                        while j < len(v2): x, j = _varint(v2, j); dims.append(x)
                elif f2 == 2: dtype = v2
                elif f2 == 8: name = v2.decode()
                elif f2 == 9: raw = v2
                elif f2 == 4: floats += list(struct.unpack(f"<{len(v2) // 4}f", v2)) if t2 == 2 else [struct.unpack("<f", v2)[0]]
            if dtype != 1:
                continue
            a = np.frombuffer(raw, np.float32).copy() if raw is not None else np.array(floats, np.float32)
            inits[name] = a.reshape(dims) if dims else a
    return nodes, inits


# ---- packing ----
class Packer:
    def __init__(self):
        self.buf, self.tensors = bytearray(), []

    def _align(self):
        while len(self.buf) % 4: self.buf.append(0)

    def add(self, name, a, dtype):
        a = np.ascontiguousarray(a, np.float32)
        self._align()
        t = {"name": name, "shape": list(a.shape), "dtype": dtype, "offset": len(self.buf)}
        if dtype == "f32":
            self.buf += a.astype("<f4").tobytes()
        elif dtype == "f16":
            h = a.astype("<f2")
            assert np.isfinite(h).all(), f"{name} doesn't fit in float16"
            self.buf += h.tobytes()
        elif dtype == "i8":
            rows = a.reshape(a.shape[0], -1)
            sc = np.abs(rows).max(1) / 127
            sc[sc == 0] = 1
            q = np.round(rows / sc[:, None]).clip(-127, 127).astype(np.int8)
            self.buf += q.tobytes()
            self._align()
            t["scales"] = len(self.buf)
            self.buf += sc.astype("<f4").tobytes()
        self.tensors.append(t)


def pack_torch(pt, mixed):
    """mixed: weights over 100k numbers (the summary layers) as int8, the rest float16; otherwise all int8."""
    ck = load_checkpoint(pt)
    net = ck["net"]
    assert "cols.first.weight" in net, "expects torch_painter_agent's PainterNet with edges in order (torch-02 on)"
    p = Packer()
    for k, v in net.items():
        if k.startswith("value."):
            continue  # the value head isn't needed to paint
        p.add(k, v, "f32" if v.ndim < 2 else "i8" if (not mixed or v.size > 100_000) else "f16")
    cfg = ck["config"]
    info = {"step": int(ck["step"]), "lesson": int(ck["lesson"]), "run": cfg["run_id"], "cell": int(cfg.get("cell", 2))}
    return p, info


def pack_unity(onnx):
    nodes, inits = load_onnx(onnx)
    convs = [ins for op, ins in nodes if op == "Conv"]
    gemms = [ins for op, ins in nodes if op == "Gemm"]
    assert len(convs) == 15 and len(gemms) == 9, "expects ML-Agents' ResNet encoder (3 stages) and 6 action branches"
    p = Packer()
    for i, ins in enumerate(convs):
        p.add(f"conv{i}.weight", inits[ins[1]], "f16"); p.add(f"conv{i}.bias", inits[ins[2]], "f32")
    for i, ins in enumerate(gemms):
        p.add(f"gemm{i}.weight", inits[ins[1]], "f16"); p.add(f"gemm{i}.bias", inits[ins[2]], "f32")
    return p


def main():
    p3, p2, onnx, out = (pathlib.Path(a) for a in sys.argv[1:5])
    out.mkdir(parents=True, exist_ok=True)
    t3, i3 = pack_torch(p3, mixed=True)
    t2, i2 = pack_torch(p2, mixed=False)
    up = pack_unity(onnx)
    assert i3["cell"] == 1 and i2["cell"] == 2, "expects torch-03 (1-pixel grid) first, then torch-02 (2-pixel)"
    steps = lambda i: f"{i['step'] / 1e6:.0f}M steps"
    brains = {
        "torch3": {"kind": "torch", "cell": 1, "file": "torch-03.bin", "bytes": len(t3.buf), "tensors": t3.tensors,
                   "label": f"{i3['run']}, {steps(i3)}", "info": i3},
        "torch": {"kind": "torch", "cell": 2, "file": "torch-02.bin", "bytes": len(t2.buf), "tensors": t2.tensors,
                  "label": f"{i2['run']}, {steps(i2)}", "info": i2},
        "unity": {"kind": "unity", "cell": 2, "file": "painter-05.bin", "bytes": len(up.buf), "tensors": up.tensors,
                  "label": "painter-05, 60M steps"},
    }
    for b, pk in ((brains["torch3"], t3), (brains["torch"], t2), (brains["unity"], up)):
        (out / b["file"]).write_bytes(bytes(pk.buf))
        print(out / b["file"], len(pk.buf), "bytes;", b["label"])
    core = (here / "src/core.js").read_text(encoding="utf-8")
    html = (here / "src/template.html").read_text(encoding="utf-8")
    html = html.replace("%%CORE%%", core).replace("%%BRAINS%%", json.dumps(brains))
    (out / "index.html").write_text(html, encoding="utf-8")
    print(out / "index.html", len(html.encode()), "bytes")


if __name__ == "__main__":
    main()

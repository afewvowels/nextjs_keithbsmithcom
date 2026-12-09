"""
Read a PyTorch checkpoint (.pt) without torch: the zip of pickled metadata plus raw tensor bytes that
torch.save writes. Enough for python_soccer_league's brains: float32 tensors in a dict, with plain
Python values (numbers, strings, lists, dicts) around them.

    ck = load("beelinkser6-c998cf-000600.pt")   # {"model": {"actor.0.weight": ndarray, ...}, ...}
"""
import pickle
import zipfile

import numpy as np

DTYPES = {"FloatStorage": np.float32, "DoubleStorage": np.float64, "HalfStorage": np.float16,
          "LongStorage": np.int64, "IntStorage": np.int32, "ShortStorage": np.int16,
          "CharStorage": np.int8, "ByteStorage": np.uint8, "BoolStorage": np.bool_}


class _Storage:
    def __init__(self, name):
        self.name = name


def _rebuild_tensor(storage, offset, size, stride, *rest):
    data = storage[offset:]
    if not size:
        return data[:1].reshape(())
    return np.lib.stride_tricks.as_strided(
        data, shape=tuple(size), strides=tuple(s * data.itemsize for s in stride)).copy()


def load(path):
    z = zipfile.ZipFile(path)
    names = z.namelist()
    root = names[0].split("/")[0]
    cache = {}

    class Unpickler(pickle.Unpickler):
        def find_class(self, module, name):
            if module.startswith("torch") and name in ("_rebuild_tensor_v2", "_rebuild_tensor"):
                return _rebuild_tensor
            if module == "torch" and name in DTYPES:
                return _Storage(name)
            if module == "collections" and name == "OrderedDict":
                import collections
                return collections.OrderedDict
            if module == "torch._utils" and name == "_rebuild_parameter":
                return lambda data, requires_grad, hooks: data
            raise pickle.UnpicklingError("ptlite can't read %s.%s" % (module, name))

        def persistent_load(self, pid):
            kind, storage_type, key, location, numel = pid
            assert kind == "storage"
            if key not in cache:
                raw = z.read("%s/data/%s" % (root, key))
                cache[key] = np.frombuffer(raw, dtype=DTYPES[storage_type.name])
            return cache[key]

    with z.open(root + "/data.pkl") as f:
        return Unpickler(f).load()
